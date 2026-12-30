import { pageTemplates, type TemplateId } from "./layout";
import { setIcon } from "obsidian";
import { NotePreview } from "./note-preview";

type SettingsPanel = "template" | "cover";

let workspaceCount = 0;

export class PreviewWorkspace {
  readonly templates: HTMLElement;
  readonly coverSettings: HTMLElement;
  readonly stage: HTMLElement;

  private readonly coverTab: HTMLButtonElement;
  private readonly image: HTMLImageElement;
  private readonly coverFeedback: HTMLElement;
  private readonly note: NotePreview;
  private readonly reading: HTMLElement;
  private readonly readingStatus: HTMLElement;
  private loadReading?: () => void;
  private readonly zoom: HTMLButtonElement;
  private readonly navigation: HTMLElement;
  private readonly thumbnails: HTMLElement;
  private readonly previous: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly previousPeek: HTMLButtonElement;
  private readonly nextPeek: HTMLButtonElement;
  private readonly previousPhoto: HTMLImageElement;
  private readonly nextPhoto: HTMLImageElement;
  private readonly metric: HTMLElement;
  private readonly showTemplateSettings: () => void;
  private pageButtons: HTMLButtonElement[] = [];
  private coverButton?: HTMLButtonElement;
  private urls: string[] = [];
  private coverEnabled = false;
  private coverURL?: string;
  private coverMessage?: string;
  private page = 0;
  private viewingCover = false;
  private longMode = false;
  private renderedLong = false;
  private fitWidth = false;
  private layoutMessage?: string = "正在排版…";

  constructor(host: HTMLElement, toolbar: HTMLElement) {
    const id = ++workspaceCount;
    const settingsId = "pp-settings-" + id;
    const opener = toolbar.createEl("button", {
      cls: "pp-settings-open", text: "设置",
      attr: { type: "button", "aria-controls": settingsId, "aria-expanded": "false" },
    });
    const workspace = host.createDiv({ cls: "pp-workspace" });
    const viewer = workspace.createDiv({ cls: "pp-viewer" });
    const tools = viewer.createDiv({ cls: "pp-view-tools" });
    const views = tools.createDiv({ cls: "pp-preview-views", attr: { role: "group", "aria-label": "预览方式" } });
    const imageView = views.createEl("button", {
      text: "图片预览", attr: { type: "button", "aria-pressed": "true" },
    });
    const readingView = views.createEl("button", {
      text: "公众号预览", attr: { type: "button", "aria-pressed": "false" },
    });
    const noteView = views.createEl("button", {
      text: "小红书预览", attr: { type: "button", "aria-pressed": "false" },
    });
    this.zoom = tools.createEl("button", {
      cls: "pp-preview-zoom", text: "适合宽度", attr: { type: "button" },
    });
    this.zoom.onclick = () => {
      this.fitWidth = !this.fitWidth;
      this.refreshImage(true);
    };
    this.stage = viewer.createDiv({ cls: "pp-stage", attr: { tabindex: "0", role: "region", "aria-label": "图片预览" } });
    const peek = (direction: number) => {
      const back = direction < 0;
      const control = this.stage.createEl("button", {
        cls: "pp-peek " + (back ? "pp-peek-left" : "pp-peek-right"),
        attr: { type: "button", "aria-label": back ? "查看上一页" : "查看下一页" },
      });
      const paper = control.createSpan({ cls: "pp-peek-sheet" });
      const img = paper.createEl("img", { attr: { alt: "", decoding: "async" } });
      paper.createSpan({ cls: "pp-peek-arrow", text: back ? "‹" : "›" });
      control.createSpan({ cls: "pp-peek-label" });
      control.onclick = () => this.step(direction);
      return { control, img };
    };
    const left = peek(-1);
    this.previousPeek = left.control;
    this.previousPhoto = left.img;
    this.image = this.stage.createEl("img", { cls: "pp-preview-image", attr: { alt: "" } });
    this.image.hidden = true;
    const right = peek(1);
    this.nextPeek = right.control;
    this.nextPhoto = right.img;
    this.coverFeedback = this.stage.createDiv({ cls: "pp-cover-feedback" });

    this.reading = viewer.createDiv({
      cls: "pp-reading-stage", attr: { role: "region", "aria-label": "公众号文章", tabindex: "0" },
    });
    this.reading.hidden = true;
    this.readingStatus = this.reading.createDiv({
      cls: "pp-note-status", text: "正在读取笔记…", attr: { role: "status" },
    });
    this.metric = this.reading.createDiv({ cls: "pp-reading-meta" });
    this.metric.hidden = true;
    this.note = new NotePreview(viewer);

    const showView = (active: HTMLButtonElement) => {
      for (const button of [imageView, readingView, noteView]) {
        button.setAttribute("aria-pressed", String(button === active));
      }
      this.stage.hidden = active !== imageView;
      this.reading.hidden = active !== readingView;
      if (!this.reading.hidden) this.loadReading?.();
      this.note.element.hidden = active !== noteView;
      if (active === noteView) this.note.showFeed();
      this.zoom.hidden = this.stage.hidden || this.longMode || this.renderedLong;
      this.refreshNavigation();
    };
    for (const button of [imageView, readingView, noteView]) button.onclick = () => showView(button);

    const navigation = this.navigation = viewer.createDiv({ cls: "pp-navigation", attr: { role: "group", "aria-label": "分页导航" } });
    const steps = navigation.createDiv({ cls: "pp-page-steps" });
    this.previous = steps.createEl("button", { text: "‹", attr: { type: "button", "aria-label": "上一页" } });

    this.next = steps.createEl("button", { text: "›", attr: { type: "button", "aria-label": "下一页" } });
    this.thumbnails = navigation.createDiv({ cls: "pp-thumbnails", attr: { role: "group", "aria-label": "页面缩略图" } });
    steps.insertBefore(this.thumbnails, this.next);
    this.previous.onclick = () => this.step(-1);
    this.next.onclick = () => this.step(1);
    this.thumbnails.onwheel = event => {
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && this.thumbnails.scrollWidth > this.thumbnails.clientWidth) {
        this.thumbnails.scrollLeft += event.deltaY;
        event.preventDefault();
      }
    };
    const keyboard = (event: KeyboardEvent) => {
      if (this.longMode || this.renderedLong || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      this.step(event.key === "ArrowLeft" ? -1 : 1);
      if (this.thumbnails.contains(event.target as Node)) this.currentButton()?.focus({ preventScroll: true });
    };
    this.stage.onkeydown = this.thumbnails.onkeydown = keyboard;
    let start: { id: number; x: number; y: number } | undefined;
    this.stage.onpointerdown = event => {
      if (event.pointerType === "touch" && event.isPrimary && !this.renderedLong) {
        start = { id: event.pointerId, x: event.clientX, y: event.clientY };
      }
    };
    this.stage.onpointercancel = () => { start = undefined; };
    this.stage.onpointerup = event => {
      if (event.pointerId !== start?.id) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      start = undefined;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) this.step(dx > 0 ? -1 : 1);
    };

    const settings = workspace.createEl("aside", {
      cls: "pp-settings", attr: { id: settingsId, "aria-label": "导出设置" },
    });
    const header = settings.createDiv({ cls: "pp-settings-header" });
    const tabs = header.createDiv({ cls: "pp-settings-tabs", attr: { role: "tablist", "aria-label": "格式设置" } });
    const templateTab = tabs.createEl("button", { text: "正文模板", attr: { type: "button", role: "tab" } });
    const coverTab = this.coverTab = tabs.createEl("button", { text: "封面设置", attr: { type: "button", role: "tab" } });
    const close = header.createEl("button", { cls: "pp-settings-close", text: "关闭", attr: { type: "button", "aria-label": "关闭设置" } });
    const panels = settings.createDiv({ cls: "pp-settings-panels" });
    this.templates = panels.createDiv();
    this.coverSettings = panels.createDiv();
    const sections = {
      template: { tab: templateTab, content: this.templates },
      cover: { tab: coverTab, content: this.coverSettings },
    };
    const show = (name: SettingsPanel, jumpToCover = false) => {
      for (const [key, { tab, content }] of Object.entries(sections)) {
        const active = name === key;
        tab.setAttribute("aria-selected", String(active));
        tab.tabIndex = active ? 0 : -1;
        content.hidden = !active;
      }
      panels.scrollTop = 0;
      if (jumpToCover && this.coverEnabled && !this.stage.hidden) this.selectCover();
    };
    for (const name of ["template", "cover"] as const) {
      const { tab, content } = sections[name];
      tab.id = settingsId + "-" + name + "-tab";
      content.id = settingsId + "-" + name;
      tab.setAttribute("aria-controls", content.id);
      content.setAttribute("role", "tabpanel");
      content.setAttribute("aria-labelledby", tab.id);
      tab.onclick = () => show(name, name === "cover");
      tab.onkeydown = event => {
        if ((event.key !== "ArrowLeft" && event.key !== "ArrowRight") || coverTab.hidden) return;
        event.preventDefault();
        const other = name === "template" ? coverTab : templateTab;
        other.click();
        other.focus();
      };
    }
    this.showTemplateSettings = () => show("template");
    this.showTemplateSettings();
    const setDrawer = (open: boolean) => {
      settings.classList.toggle("is-open", open);
      opener.setAttribute("aria-expanded", String(open));
      if (open) tabs.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
      else opener.focus();
    };
    opener.onclick = () => setDrawer(!settings.classList.contains("is-open"));
    close.onclick = () => setDrawer(false);
    settings.onkeydown = event => {
      if (event.key === "Escape" && close.getClientRects().length) {
        event.stopPropagation();
        setDrawer(false);
      }
    };
    this.refreshImage();
  }

  setMode(long: boolean) {
    this.longMode = long;
    this.coverTab.hidden = long;
    if (long) this.showTemplateSettings();
    this.refreshImage();
    this.refreshNote();
  }

  setImages(urls: string[], long: boolean) {
    this.urls = urls;
    this.renderedLong = long;
    if (!long && urls.length) this.page = Math.min(this.page, urls.length - 1);
    this.buildThumbnails();
    this.refreshImage(true);
    this.refreshNote();
  }

  setCover(enabled: boolean, url?: string, feedback?: string, author = "") {
    this.setByline(author);
    const toggled = enabled !== this.coverEnabled;
    this.coverEnabled = enabled;
    this.coverURL = url;
    this.coverMessage = feedback;
    if (toggled) {
      if (enabled && !this.stage.hidden) this.viewingCover = true;
      if (!enabled && this.viewingCover) {
        this.viewingCover = false;
        this.page = 0;
      }
      this.buildThumbnails();
    } else if (this.coverButton) {
      this.setSource(this.coverButton.querySelector("img")!, url);
    }
    this.refreshImage(toggled);
    this.refreshNote();
  }

  showReadingWordCount(visible: boolean) {
    this.metric.hidden = !visible;
  }

  setNoteTitle(title: string, wordCount: number) {
    this.note.setTitle(title);
    this.metric.setText(wordCount.toLocaleString("zh-CN") + " 字");
  }

  setByline(author: string) {
    this.note.setAuthor(author);
  }


  setReadingTemplate(id: TemplateId) {
    const stage = this.reading;
    if (stage.dataset.template === id) return;
    const paper = stage.querySelector<HTMLElement>(".pp-reading-paper");
    const top = stage.getBoundingClientRect().top;
    const anchor = stage.scrollTop > 0 && !stage.hidden && paper
      ? Array.from(paper.children).find(block => block.getBoundingClientRect().bottom > top)
      : undefined;
    const offset = anchor?.getBoundingClientRect().top;
    const theme = pageTemplates[id];
    stage.dataset.template = id;
    const variables = {
      paper: theme.paper, ink: theme.ink, accent: theme.accent,
      highlight: theme.highlight, code: theme.codeBg,
      size: (16 * theme.fontSize / 36) + "px", leading: String(theme.lineHeight),
      gap: (theme.gap / theme.fontSize) + "em",
    };
    for (const [key, value] of Object.entries(variables)) {
      stage.style.setProperty("--pp-read-" + key, value);
    }
    if (anchor && offset !== undefined) {
      const delta = anchor.getBoundingClientRect().top - offset;
      stage.scrollTop += delta;
    }
  }

  setReading(content: DocumentFragment, sourceURL: (image: HTMLImageElement) => Promise<string>) {
    this.readingStatus.hidden = true;
    const paper = this.reading.createEl("article", { cls: "pp-reading-paper" });
    paper.append(content);
    const heading = paper.querySelector("h1");
    if (heading) heading.after(this.metric);
    this.loadReading = () => {
      for (const img of paper.querySelectorAll("img")) {
        sourceURL(img).then(url => {
          if (img.isConnected) img.src = url;
        }).catch(() => { img.replaceWith("无法读取配图：" + img.alt); });
      }
      this.loadReading = undefined;
    };
    if (!this.reading.hidden) this.loadReading();
  }

  setReadingError(error: string) {
    if (!this.readingStatus.hidden) this.readingStatus.setText(error);
  }

  setLayoutState(busy: boolean, error?: string) {
    this.stage.setAttribute("aria-busy", String(busy));
    this.layoutMessage = busy ? "正在排版…" : error;
    this.refreshNote();
  }

  private refreshNote() {
    const coverFirst = !this.longMode && this.coverEnabled;
    const feedback = this.layoutMessage ?? (coverFirst ? this.coverMessage : undefined);
    const ready = !feedback && this.longMode === this.renderedLong && this.urls.length
      && (!coverFirst || this.coverURL);
    const urls = ready ? (coverFirst ? [this.coverURL!, ...this.urls] : this.urls) : [];
    this.note.setImages(urls, this.longMode, feedback ?? (coverFirst ? "封面尚未就绪" : "正在排版…"));
  }

  private buildThumbnails() {
    this.thumbnails.replaceChildren();
    this.coverButton = undefined;
    this.pageButtons = [];
    if (this.renderedLong || !this.urls.length) return;
    if (this.coverEnabled) {
      this.coverButton = this.thumbnail("封面", this.coverURL, () => this.selectCover());
    }
    this.pageButtons = this.urls.map((url, i) => this.thumbnail("第 " + (i + 1) + " 页", url, () => this.selectPage(i)));
  }

  private thumbnail(label: string, url: string | undefined, select: () => void) {
    const thumb = this.thumbnails.createEl("button", {
      cls: "pp-thumbnail", attr: { type: "button", "aria-label": label },
    });
    const preview = thumb.createSpan({ cls: "pp-thumbnail-image" });
    this.setSource(preview.createEl("img", { attr: { alt: "", loading: "lazy", decoding: "async" } }), url);
    thumb.createSpan({ cls: "pp-thumbnail-label", text: label === "封面" ? label : label.split(" ")[1].padStart(2, "0") });
    thumb.onclick = select;
    return thumb;
  }

  private setSource(image: HTMLImageElement, url?: string) {
    if (url && image.getAttribute("src") !== url) image.src = url;
    if (!url) image.removeAttribute("src");
    image.hidden = !url;
  }

  private currentButton() { return this.viewingCover ? this.coverButton : this.pageButtons[this.page]; }

  private refreshNavigation() {
    this.navigation.hidden = this.stage.hidden || this.longMode || this.renderedLong || !this.urls.length;
    const current = this.currentButton();
    for (const button of this.thumbnails.querySelectorAll("button")) {
      button.setAttribute("aria-current", String(button === current));
      button.tabIndex = button === current ? 0 : -1;
    }
    this.previous.disabled = this.viewingCover || (!this.coverEnabled && this.page === 0);
    this.next.disabled = !this.viewingCover && this.page >= this.urls.length - 1;
    const peeks = !this.navigation.hidden && !this.fitWidth;
    const previousCover = !this.viewingCover && this.page === 0 && this.coverEnabled;
    const before = previousCover ? this.coverURL : this.urls[this.page - 1];
    const after = this.urls[this.viewingCover ? 0 : this.page + 1];
    this.previousPeek.hidden = !peeks || this.previous.disabled || !before;
    this.nextPeek.hidden = !peeks || this.next.disabled || !after;
    this.setSource(this.previousPhoto, this.previousPeek.hidden ? undefined : before);
    this.setSource(this.nextPhoto, this.nextPeek.hidden ? undefined : after);
    this.previousPeek.lastElementChild!.setText("上一页 · " + (previousCover ? "封面" : "第 " + this.page + " 页"));
    this.nextPeek.lastElementChild!.setText("下一页 · 第 " + (this.viewingCover ? 1 : this.page + 2) + " 页");
    if (!this.navigation.hidden && current) {
      const strip = this.thumbnails.getBoundingClientRect();
      const bounds = current.getBoundingClientRect();
      if (bounds.left < strip.left) this.thumbnails.scrollLeft += bounds.left - strip.left;
      else if (bounds.right > strip.right) this.thumbnails.scrollLeft += bounds.right - strip.right;
    }
  }

  private refreshImage(reset = false) {
    const isCover = !this.renderedLong && this.viewingCover;
    const url = isCover ? (this.urls.length ? this.coverURL : undefined) : this.urls[this.renderedLong ? 0 : this.page];
    this.image.alt = this.renderedLong ? "文章长图" : isCover ? "封面" : "第 " + (this.page + 1) + " 页";
    this.setSource(this.image, url);
    this.coverFeedback.hidden = !isCover || !!url || !this.coverMessage;
    this.coverFeedback.setText(this.coverMessage ?? "");
    this.stage.classList.toggle("pp-fit-width", this.renderedLong || this.fitWidth);
    this.stage.classList.toggle("pp-continuous", this.renderedLong);
    this.zoom.setText(this.fitWidth ? "适合窗口" : "适合宽度");
    this.zoom.hidden = this.stage.hidden || this.longMode || this.renderedLong;
    setIcon(this.zoom.createSpan({ cls: "pp-zoom-icon" }), this.fitWidth ? "minimize" : "maximize");
    this.zoom.disabled = !url;
    if (reset) this.stage.scrollTop = 0;
    this.refreshNavigation();
  }

  private selectCover() {
    this.viewingCover = true;
    this.refreshImage(true);
  }

  private selectPage(page: number) {
    this.viewingCover = false;
    this.page = page;
    this.refreshImage(true);
  }

  private step(direction: number) {
    if (this.navigation.hidden || (direction < 0 ? this.previous.disabled : this.next.disabled)) return;
    if (this.viewingCover) this.selectPage(0);
    else if (this.page === 0 && direction < 0) this.selectCover();
    else this.selectPage(this.page + direction);
  }
}
