import { defaults, discoverFonts, fontPicker, Preferences, scales } from "./fonts";
import { App, setIcon, MarkdownView, Modal, Notice, Plugin, TFile, getFrontMatterInfo } from "obsidian";
import { article } from "./article";
import { attachmentsFolderName, prepareArticleExport } from "./article-export";
import { type Typography, defaultTemplate, exportScale, pageHeight, pageTemplates, pageWidth, paginate, pictureBounds, renderLongPNG, renderPNG, sizePicture, TemplateId } from "./layout";
import { CoverEditor } from "./cover-editor";
import { PreviewWorkspace } from "./preview-workspace";
import { readPicture } from "./pictures";
import { BodyImages, PreviewData } from "./preview-cache";
import { safeFileName, saveFile, writeArticlePackage, writePages } from "./output";

// Bound the extra memory held between template changes. Each active page
// also needs a 2160 × 2880 RGBA canvas (about 24 MiB).
const pictureBudget = 96 * 1024 * 1024;
const brandName = "一稿成刊";
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

async function preparePicture(blob: Blob, width: number, height: number) {
  const url = URL.createObjectURL(blob);
  try {
    // Decode large raster files without blocking the UI. Use the normal image
    // decoder for SVG and when the bitmap decoder is unavailable.
    const readImage = async () => {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    };
    const photo = blob.size > 256 * 1024 && blob.type !== "image/svg+xml" && typeof createImageBitmap === "function"
      ? await createImageBitmap(blob).catch(readImage) : await readImage();
    const w = photo instanceof HTMLImageElement ? photo.naturalWidth : photo.width;
    const h = photo instanceof HTMLImageElement ? photo.naturalHeight : photo.height;
    const scale = Math.min(1, width * exportScale / w, height * exportScale / h);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    try {
      canvas.getContext("2d")!.drawImage(photo, 0, 0, canvas.width, canvas.height);
    } finally {
      if ("close" in photo) photo.close();
    }
    return canvas;
  } finally { URL.revokeObjectURL(url); }
}

function pictureBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("配图转换失败")), "image/png");
  });
}

// A cover's SVG must embed its selected picture. Body pages composite directly
// and never need a base64 copy of the note's other pictures.
async function encodePicture(picture: HTMLCanvasElement | HTMLImageElement): Promise<string> {
  const blob = picture instanceof HTMLCanvasElement
    ? await pictureBlob(picture) : await (await fetch(picture.src)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function chooseFolder() {
  const electron = require("electron");
  const remote = electron.remote ?? require("@electron/remote");
  return remote.dialog.showOpenDialog(remote.getCurrentWindow(), {
    title: "选择导出文件夹", properties: ["openDirectory", "createDirectory"]
  });
}

async function chooseLongImage(basename: string) {
  const electron = require("electron");
  const remote = electron.remote ?? require("@electron/remote");
  return remote.dialog.showSaveDialog(remote.getCurrentWindow(), {
    title: "保存整篇长图", defaultPath: safeFileName(basename) + "-长图.png",
    filters: [{ name: "PNG 图片", extensions: ["png"] }],
  });
}

async function openFolderPath(target: string) {
  const reason = await require("electron").shell.openPath(target);
  if (reason) new Notice(reason);
}

function showArticleExportNotice(title: string, imageCount: number, folder: string) {
  const fragment = document.createDocumentFragment();
  const row = document.createElement("div");
  row.className = "pp-notice-row";
  const text = document.createElement("span");
  text.textContent = imageCount
    ? `已导出文章「${title}」（${imageCount} 张图片）`
    : `已导出文章「${title}」`;
  const open = document.createElement("button");
  open.type = "button";
  open.className = "pp-notice-open";
  open.textContent = "打开文件夹";
  open.onclick = () => { void openFolderPath(folder); };
  row.append(text, open);
  fragment.append(row);
  new Notice(fragment, 8000);
}

async function exportArticleFolder(app: App, file: TFile, rawSource: string) {
  const prepared = await prepareArticleExport(app, file, rawSource);
  const result = await chooseFolder();
  if (result.canceled || !result.filePaths.length) return null;
  const written = await writeArticlePackage(
    result.filePaths[0],
    prepared.title,
    prepared.markdown,
    prepared.attachments,
    attachmentsFolderName,
  );
  return { ...written, title: prepared.title, imageCount: prepared.attachments.length };
}

const exportModes = { pages: "分页图片", long: "整篇长图" };
type ExportMode = keyof typeof exportModes;

class Preview extends Modal {
  private closed = false;
  private cancelStyle?: () => void;
  private urls: string[] = [];
  private blobs: Blob[] = [];
  private cover?: CoverEditor;
  private data = new PreviewData();
  constructor(
    app: App, private file: TFile, private source: string, private prefs: Preferences, private persist: () => void, private dispose: () => void,
  ) { super(app); }

  async onOpen() {
    this.modalEl.classList.add("pp-modal", "pp-workspace-modal");
    this.titleEl.setText(brandName + "（Draft to Pages）");
    const bar = this.contentEl.createDiv({ cls: "pp-toolbar" });
    this.titleEl.classList.add("pp-window-title");
    const logo = bar.createDiv({ cls: "pp-brand" });
    const symbol = logo.createSpan({ cls: "pp-brand-icon", attr: { "aria-hidden": "true" } });
    setIcon(symbol, "files");
    logo.createSpan({ text: brandName });
    const middle = bar.createDiv({ cls: "pp-mode-bar" });
    const modePicker = middle.createDiv({ cls: "pp-export-modes", attr: { role: "group", "aria-label": "导出模式" } });
    const modeButtons = new Map<ExportMode, HTMLButtonElement>();
    for (const mode of Object.keys(exportModes) as ExportMode[]) {
      const control = modePicker.createEl("button", {
        text: exportModes[mode], attr: { type: "button", "aria-pressed": String(mode === "pages") },
      });
      modeButtons.set(mode, control);
    }
    const status = middle.createDiv({ cls: "pp-status", text: "正在排版…" });
    status.setAttribute("role", "status");
    const actions = bar.createDiv({ cls: "pp-actions" });
    const theme = actions.createEl("button", {
      cls: "pp-theme", attr: { type: "button", "aria-label": "切换明暗主题" },
    });
    const dark = () => this.modalEl.dataset.appearance
      ? this.modalEl.dataset.appearance === "dark"
      : this.modalEl.ownerDocument.body.classList.contains("theme-dark");
    const showTheme = () => {
      setIcon(theme, dark() ? "sun" : "moon");
      theme.setAttribute("aria-pressed", String(dark()));
      theme.title = dark() ? "切换到浅色" : "切换到深色";
    };
    showTheme();
    theme.onclick = () => {
      this.modalEl.dataset.appearance = dark() ? "light" : "dark";
      showTheme();
    };
    const articleButton = actions.createEl("button", {
      cls: "pp-export-article", text: "导出文章", attr: { type: "button" },
    });
    const button = actions.createEl("button", { cls: "mod-cta", attr: { type: "button" } });
    const iconButton = (control: HTMLButtonElement, icon: string, label: string) => {
      control.replaceChildren();
      setIcon(control.createSpan({ attr: { "aria-hidden": "true" } }), icon);
      control.createSpan({ text: label });
    };
    iconButton(articleButton, "file-text", "导出文章");
    iconButton(button, "download", "导出全部");
    const workspace = new PreviewWorkspace(this.contentEl, actions);
    const picker = workspace.templates.createDiv({ cls: "pp-templates", attr: { role: "group", "aria-label": "正文模板" } });
    const cards = new Map<TemplateId, HTMLButtonElement>();
    for (const id of Object.keys(pageTemplates) as TemplateId[]) {
      const template = pageTemplates[id];
      const card = picker.createEl("button", {
        cls: "pp-template",
        attr: { type: "button", "aria-pressed": String(id === defaultTemplate) },
      });
      const samples = card.createSpan({ cls: "pp-template-samples", attr: { "aria-hidden": "true" } });
      samples.style.setProperty("--pp-paper", template.paper);
      samples.style.setProperty("--pp-ink", template.ink);
      samples.style.setProperty("--pp-accent", template.accent);
      for (const page of ["first", "next"]) {
        samples.createSpan({ cls: "pp-template-sample", attr: { "data-template": id, "data-page": page } });
      }
      card.createSpan({ text: template.label });
      cards.set(id, card);
    }
    const frame = this.contentEl.createEl("iframe", { cls: "pp-measure" });
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    let busy = false;
    let exportingImages = false;
    let exportingArticle = false;
    let template = defaultTemplate;
    let mode: ExportMode = "pages";
    const fonts = discoverFonts(this.contentEl.ownerDocument);
    const prefs = this.prefs;
    const typography = workspace.templates.createDiv({cls:"pp-typography"});
    let redraw = (_debounce = false) => {};
    const bodyFont = fontPicker(typography, false, prefs.bodyFont, fonts, key => {
      prefs.bodyFont = key;
      this.persist();
      this.cover?.bodyFontChanged();
      redraw(key.startsWith("custom:"));
    });
    const sizes = typography.createDiv({cls:"pp-font-field"});
    sizes.createSpan({text:"字号"});
    const options = sizes.createDiv({cls:"pp-sizes", attr:{role:"group","aria-label":"字号"}});
    const sizeButtons = new Map<string, HTMLButtonElement>();
    const labels = { compact:"紧凑", standard:"标准", large:"偏大" };
    for (const id of Object.keys(scales) as Array<keyof typeof scales>) {
      const control = options.createEl("button", {text:labels[id],attr:{type:"button","aria-pressed":String(prefs.fontSize === id)}});
      sizeButtons.set(id, control);
      control.onclick = () => {
        if (id === prefs.fontSize) return;
        prefs.fontSize = id;
        for (const [key, el] of sizeButtons) el.setAttribute("aria-pressed", String(key === id));
        this.persist();
        redraw();
      };
    }
    let longSize = "";
    const showOpenFolder = (target: string, revealFile: boolean) => {
      bar.querySelector(".pp-open")?.remove();
      const open = actions.createEl("button", { cls: "pp-open", text: "打开文件夹", attr: { type: "button" } });
      open.onclick = async () => {
        if (revealFile) {
          require("electron").shell.showItemInFolder(target);
          return;
        }
        await openFolderPath(target);
      };
    };
    const refreshExport = () => {
      button.disabled = busy || exportingArticle || !this.blobs.length || (mode === "pages" && this.cover?.ready === false);
      articleButton.disabled = exportingArticle || exportingImages;
    };
    const setBusy = (value: boolean) => {
      busy = value;
      typography.inert = exportingImages || exportingArticle;
      refreshExport();
      for (const control of modeButtons.values()) control.disabled = value;
      for (const card of cards.values()) card.setAttribute("aria-disabled", String(busy));
    };
    articleButton.onclick = async () => {
      if (articleButton.disabled) return;
      const previousStatus = status.textContent ?? "";
      exportingArticle = true;
      typography.inert = true;
      refreshExport();
      this.cover?.setLocked(true);
      try {
        status.setText("正在读取配图…");
        const prepared = await prepareArticleExport(this.app, this.file, this.source);
        if (this.closed) return;
        const result = await chooseFolder();
        if (result.canceled || !result.filePaths.length || this.closed) {
          if (!this.closed) status.setText(previousStatus);
          return;
        }
        status.setText("正在导出文章…");
        const written = await writeArticlePackage(
          result.filePaths[0],
          prepared.title,
          prepared.markdown,
          prepared.attachments,
          attachmentsFolderName,
        );
        if (this.closed) return;
        status.setText(prepared.attachments.length
          ? "已导出文章 · " + prepared.attachments.length + " 张图片"
          : "已导出文章");
        showOpenFolder(written.folder, false);
      } catch (e) {
        if (!this.closed) status.setText("导出失败：" + message(e));
      } finally {
        exportingArticle = false;
        typography.inert = false;
        if (!this.closed) {
          this.cover?.setLocked(false);
          refreshExport();
        }
      }
    };
    const doc = frame.contentDocument!;
    setBusy(true);
    try {
      const bodySource = this.source.slice(getFrontMatterInfo(this.source).contentStart);
      const { title, blocks, wordCount } = article(doc, bodySource, this.file.basename);
      const sources = new Set<string>();
      for (const block of blocks) {
        for (const image of block.querySelectorAll("img")) sources.add(image.dataset.source!);
      }
      const pictures = this.data.pictures;
      let encoded: { source: string; url: Promise<string> } | undefined;
      const pictureURL = (source: string) => {
        if (encoded?.source === source) return encoded.url;
        const picture = pictures.get(source)!;
        const url = encodePicture(picture);
        encoded = { source, url };
        return url;
      };
      const failures = new Map<string, string>();
      const { width, height } = pictureBounds(defaultTemplate);
      const started = performance.now();
      let remaining = pictureBudget;
      const pending = Array.from(sources);
      // Bound simultaneous full-size decodes and commit in note order for cover choices.
      for (let i = 0; i < pending.length; i += 2) {
        const batch = pending.slice(i, i + 2);
        status.setText("正在读取配图 " + (i + 1) + " / " + pending.length + "…");
        const results = await Promise.allSettled(batch.map(async source => {
          const file = await readPicture(this.app, this.file, source);
          if (!this.closed) return preparePicture(file, width, height);
        }));
        for (const [index, result] of results.entries()) {
          if (this.closed) {
            if (result.status === "fulfilled" && result.value) {
              result.value.width = result.value.height = 0;
            }
            continue;
          }
          const source = batch[index];
          if (result.status === "rejected") {
            failures.set(source, message(result.reason));
            continue;
          }
          if (!result.value) return;
          const canvas = result.value;
          try {
            const bytes = canvas.width * canvas.height * 4;
            if (bytes <= remaining) {
              remaining -= bytes;
              pictures.set(source, canvas);
            } else {
              // The browser can evict and re-decode compressed pictures on demand.
              const compressed = await pictureBlob(canvas);
              canvas.width = canvas.height = 0;
              if (this.closed) continue;
              const image = new Image();
              image.src = URL.createObjectURL(compressed);
              pictures.set(source, image);
              await image.decode();
            }
          } catch (e) {
            canvas.width = canvas.height = 0;
            failures.set(source, message(e));
          }
        }
        if (this.closed) return;
      }
      const preparedAt = performance.now();
      if (failures.size) {
        this.data.dispose();
        const error = "配图读取失败，请修复后重新生成。";
        status.setText(error);
        workspace.setLayoutState(false);
        const list = workspace.stage.createEl("ul", { cls: "pp-preview-errors" });
        for (const [src, why] of failures) list.createEl("li", { text: src + " · " + why });
        return;
      }
      const cover = this.cover = new CoverEditor(
        workspace.coverSettings, this.contentEl, { title, wordCount }, Array.from(pictures.keys()), pictureURL,
        async file => {
          const canvas = await preparePicture(file, pageWidth, pageHeight);
          try { return await encodePicture(canvas); }
          finally { canvas.width = canvas.height = 0; }
        }, feedback => {
          workspace.setCover(cover.enabled, cover.previewURL, feedback);
          if (mode === "long") return;
          if (this.blobs.length && !busy) status.setText(bodyStatus());
          const open = bar.querySelector(".pp-open");
          if (open) {
            open.remove();
            status.setText(bodyStatus());
          }
          refreshExport();
        }, prefs, fonts, bodyFont.current, this.persist,
      );
      const bodyStatus = () => (cover.enabled ? "封面 + " : "共 ") + this.blobs.length + " 页正文";
      const generate = async (type: Typography, cached?: BodyImages) => {
        const layoutStart = performance.now();
        const copies = blocks.map(block => doc.importNode(block, true));
        for (const block of copies) {
          for (const img of block.querySelectorAll("img")) sizePicture(img, template, pictures.get(img.dataset.source!));
        }
        if (type.fontFamily) {
          await Promise.all([400,700].map(weight => doc.fonts.load(weight + " 36px " + type.fontFamily, "中文ABC")));
        }
        await doc.fonts.ready;
        if (this.closed) return;
        const blobs: Blob[] = [];
        let renderStart = 0;
        let layoutHeight: number | undefined;
        if (mode === "long") {
          const result = await renderLongPNG(doc, copies, template, pictures, () => {
            renderStart = performance.now();
            status.setText("正在生成高清长图…");
          }, cached?.layoutHeight ? { blob: cached.blobs[0], height: cached.layoutHeight } : undefined, type);
          layoutHeight = result.layoutHeight;
          blobs.push(result.blob);
          longSize = result.width + " × " + result.height + " px";
        } else {
          const pages = paginate(doc, copies, template, type);
          renderStart = performance.now();
          const concurrency = navigator.hardwareConcurrency >= 8 ? 3 : 2;
          // The backing store is about 24 MiB per page. Reuse each slot only
          // after its PNG has finished encoding, including on cancelled renders.
          const surfaces = Array.from({ length: Math.min(concurrency, pages.length) }, () => doc.createElement("canvas"));
          try {
            for (let i = 0; i < pages.length; i += concurrency) {
              const end = Math.min(i + concurrency, pages.length);
              const range = end === i + 1 ? String(end) : (i + 1) + "–" + end;
              status.setText("正在生成高清图片 " + range + " / " + pages.length + "…");
              // Wait for all encoders before dismantling the measuring document.
              const batch = await Promise.allSettled(pages.slice(i, end).map((page, slot) =>
                renderPNG(page, { pictures, surface: surfaces[slot] })));
              if (this.closed || pendingStyle) return;
              for (const result of batch) {
                if (result.status === "rejected") throw result.reason;
                blobs.push(result.value);
              }
            }
          } finally {
            for (const canvas of surfaces) canvas.width = canvas.height = 0;
          }
        }
        console.debug("一稿成刊 · 耗时（毫秒）", {
          排版: Math.round(renderStart - layoutStart),
          高清生成: Math.round(performance.now() - renderStart),
        });
        return { blobs, layoutHeight };
      };
      let pendingStyle = false;
      let styleTimer: number | undefined;
      const view = typography.ownerDocument.defaultView!;
      this.cancelStyle = () => view.clearTimeout(styleTimer);
      const render = async (): Promise<void> => {
        styleTimer = undefined;
        pendingStyle = false;
        setBusy(true);
        workspace.setLayoutState(true);
        bar.querySelector(".pp-open")?.remove();
        status.setText("正在排版…");
        const nextUrls: string[] = [];
        let error: string | undefined;
        try {
          const type = { fontFamily: bodyFont.current(), fontScale: scales[prefs.fontSize] };
          const key = JSON.stringify([mode, template, type.fontFamily, prefs.fontSize]);
          const hit = this.data.get(key);
          const result = mode === "pages" && hit ? hit : await generate(type, hit);
          if (this.closed || !result || pendingStyle) return;
          const { blobs } = result;
          if (!hit || hit.layoutHeight !== result.layoutHeight) this.data.put(key, result);
          for (const blob of blobs) nextUrls.push(URL.createObjectURL(blob));
          workspace.setImages(nextUrls, mode === "long");
          this.clearPages();
          this.urls = nextUrls;
          this.blobs = blobs;
          status.setText(mode === "long" ? longSize : bodyStatus());
        } catch (e) {
          nextUrls.forEach(url => URL.revokeObjectURL(url));
          workspace.setImages([], mode === "long");
          this.clearPages();
          error = "排版失败：" + message(e);
          if (!this.closed) status.setText(error);
        } finally {
          doc.body.replaceChildren();
          if (pendingStyle && !this.closed) return render();
          if (!this.closed) {
            workspace.setLayoutState(false);
            setBusy(false);
          }
        }
      };
      redraw = debounce => {
        if (this.closed) return;
        if (styleTimer !== undefined) {
          view.clearTimeout(styleTimer);
          styleTimer = undefined;
        } else if (busy) {
          pendingStyle = true;
          return;
        }
        if (debounce) {
          setBusy(true);
          styleTimer = view.setTimeout(() => {
            if (!this.closed) void render();
          }, 300);
        } else void render();
      };
      for (const [id, card] of cards) {
        card.onclick = () => {
          if (busy || (id === template && this.blobs.length)) return;
          template = id;
          for (const [key, option] of cards) option.setAttribute("aria-pressed", String(key === id));
          void render();
        };
      }
      for (const [id, control] of modeButtons) {
        control.onclick = () => {
          if (busy || id === mode) return;
          mode = id;
          if (mode === "long") longSize = "";
          workspace.setMode(id === "long");
          iconButton(button, "download", id === "long" ? "导出长图" : "导出全部");
          for (const [key, option] of modeButtons) option.setAttribute("aria-pressed", String(key === id));
          void render();
        };
      }
      button.onclick = async () => {
        if (button.disabled) return;
        exportingImages = true;
        setBusy(true);
        cover.setLocked(true);
        try {
          let target: string;
          if (mode === "long") {
            const result = await chooseLongImage(this.file.basename);
            if (result.canceled || !result.filePath || this.closed) return;
            target = result.filePath;
            status.setText("正在导出…");
            await saveFile(target, this.blobs[0]);
            if (this.closed) return;
            status.setText("已导出长图 · " + longSize);
          } else {
            const pages = cover.image ? [cover.image, ...this.blobs] : this.blobs;
            const result = await chooseFolder();
            if (result.canceled || !result.filePaths.length || this.closed) return;
            status.setText("正在导出…");
            target = await writePages(result.filePaths[0], this.file.basename, pages);
            if (this.closed) return;
            status.setText("已导出 " + pages.length + " 张图片");
          }
          showOpenFolder(target, mode === "long");
        } catch (e) {
          if (!this.closed) status.setText("导出失败：" + message(e));
        } finally {
          exportingImages = false;
          if (!this.closed) {
            cover.setLocked(false);
            setBusy(false);
          }
        }
      };
      if (pending.length) console.debug("一稿成刊 · 读取与缩放配图（毫秒）", Math.round(preparedAt - started));
      await render();
    } catch (e) {
      if (!this.closed) {
        const error = "排版失败：" + message(e);
        status.setText(error);
        workspace.setLayoutState(false);
      }
    }
  }

  onClose() {
    this.closed = true;
    this.cancelStyle?.();
    this.cancelStyle = undefined;
    this.cover?.dispose();
    this.data.dispose();
    this.cover = undefined;
    this.source = "";
    for (const img of this.contentEl.querySelectorAll("img")) img.removeAttribute("src");
    this.clearPages();
    this.contentEl.empty();
    this.dispose();
  }

  private clearPages() {
    this.urls.forEach(url => URL.revokeObjectURL(url));
    this.urls = [];
    this.blobs = [];
  }
}

export default class YigaoChengkan extends Plugin {
  private previews = new Set<Modal>();
  private prefs = { ...defaults };
  private saving = Promise.resolve();
  private persist = () => {
    const snapshot = { ...this.prefs };
    this.saving = this.saving.then(() => this.saveData(snapshot)).catch(e => {
      new Notice("字体偏好保存失败：" + message(e));
    });
  };
  onload() {
    const loaded = this.loadData().then((saved: Partial<Preferences> | null) => {
      if (!saved) return;
      for (const key of ["bodyFont","coverFont"] as const) {
        const value = saved[key];
        if (typeof value === "string" && /^(template$|obsidian$|local:|custom:)/.test(value)) this.prefs[key] = value;
      }
      if (saved.fontSize && Object.hasOwn(scales,saved.fontSize)) this.prefs.fontSize = saved.fontSize;
    }).catch(e => new Notice("字体偏好读取失败：" + message(e)));
    const readNoteSource = async (file: TFile, view?: MarkdownView | null) => {
      if (view && view.file === file && view.getMode() === "source") return view.editor.getValue();
      return this.app.vault.cachedRead(file);
    };
    const show = async (view: MarkdownView) => {
      const file = view.file;
      if (!file) return;
      try {
        const source = await readNoteSource(file, view);
        await loaded;
        const prefs = { ...this.prefs };
        const modal: Modal = new Preview(this.app, file, source, prefs, () => {
          this.prefs = { ...prefs };
          this.persist();
        }, () => this.previews.delete(modal));
        this.previews.add(modal);
        modal.open();
      } catch (e) { new Notice(message(e)); }
    };
    const exportArticle = async (file: TFile, view?: MarkdownView | null) => {
      try {
        const source = await readNoteSource(file, view);
        const result = await exportArticleFolder(this.app, file, source);
        if (!result) return;
        showArticleExportNotice(result.title, result.imageCount, result.folder);
      } catch (e) { new Notice("导出文章失败：" + message(e)); }
    };
    this.addCommand({ id: "export-note", name: "打开预览", checkCallback: checking => {
      const view = this.app.workspace.getActiveViewOfType(MarkdownView);
      if (!view?.file) return false;
      if (!checking) void show(view);
      return true;
    } });
    this.addCommand({ id: "export-article", name: "导出文章", checkCallback: checking => {
      const view = this.app.workspace.getActiveViewOfType(MarkdownView);
      if (!view?.file) return false;
      if (!checking) void exportArticle(view.file, view);
      return true;
    } });
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file, _source, leaf) => {
      const view = leaf?.view ?? this.app.workspace.getActiveViewOfType(MarkdownView);
      const isCurrentMarkdown = view instanceof MarkdownView && file === view.file;
      const isMarkdownFile = typeof TFile === "function" && file instanceof TFile && file.extension === "md";
      if (isCurrentMarkdown) {
        menu.addItem(item => item.setTitle(brandName).setIcon("images").onClick(() => void show(view)));
        menu.addItem(item => item.setTitle("导出文章").setIcon("folder-output").onClick(() => void exportArticle(view.file!, view)));
      } else if (isMarkdownFile) {
        const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
        menu.addItem(item => item.setTitle("导出文章").setIcon("folder-output").onClick(() => void exportArticle(file, activeView)));
      }
    }));
  }
  onunload() {
    for (const preview of this.previews) preview.close();
  }
}
