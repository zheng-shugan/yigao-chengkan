import { fontPicker, Preferences } from "./fonts";
import { coverAuthorLimit, CoverContent, CoverCrop, CoverPaletteIndex, coverTemplates, CoverTemplateId, defaultCoverTemplate, renderCover } from "./cover";

export class CoverEditor {
  private revision = 0;
  private timer?: number;
  private blob?: Blob;
  private url?: string;
  private template = defaultCoverTemplate;
  private readonly fieldset: HTMLFieldSetElement;
  private readonly toggle: HTMLInputElement;

  private refreshFont?: () => void;
  bodyFontChanged() { this.refreshFont?.(); }

  constructor(
    host: HTMLElement, measurementHost: HTMLElement, article: { title: string; wordCount: number },
    sources: string[], pictureURL: (source: string) => Promise<string>,
    prepareLocalPicture: (file: File) => Promise<string>, changed: (feedback?: string) => void,
    settings: Preferences, fonts: Promise<string[]>, bodyFamily: () => string | undefined,
    persist: () => void,
  ) {
    const view = host.ownerDocument.defaultView!;
    const fieldset = this.fieldset = host.createEl("fieldset", { cls: "pp-cover-editor" });
    const enableLabel = fieldset.createEl("label", { cls: "pp-cover-toggle" });
    const enabled = this.toggle = enableLabel.createEl("input", { type: "checkbox" });
    enableLabel.createSpan({ text: "添加封面" });
    const controls = fieldset.createDiv({ cls: "pp-cover-controls" });
    controls.hidden = true;
    const picker = controls.createDiv({ cls: "pp-cover-templates", attr: { role: "group", "aria-label": "封面模板" } });
    const cards = new Map<CoverTemplateId, HTMLButtonElement>();
    for (const id of Object.keys(coverTemplates) as CoverTemplateId[]) {
      const card = picker.createEl("button", {
        cls: "pp-template", attr: { type: "button", "aria-pressed": String(id === this.template) },
      });
      const scheme = coverTemplates[id].palettes[0];
      card.style.setProperty("--pp-card-paper", scheme.paper);
      card.style.setProperty("--pp-card-ink", scheme.ink);
      card.style.setProperty("--pp-card-accent", scheme.accent);
      const sample = card.createSpan({ cls: "pp-cover-sample", attr: { "aria-hidden": "true", "data-cover": id } });
      sample.createSpan();
      card.createSpan({ text: coverTemplates[id].label });
      cards.set(id, card);
    }
    const fields = controls.createDiv({ cls: "pp-cover-fields" });
    const titleLabel = fields.createEl("label", { text: "封面标题" });
    const title = titleLabel.createEl("textarea", { attr: { rows: "2" } });
    title.value = article.title;
    const subtitleLabel = fields.createEl("label", { text: "副标题（可选）" });
    const subtitle = subtitleLabel.createEl("textarea", { attr: { rows: "2" } });
    const authorLabel = fields.createEl("label", { text: "作者（可选）" });
    const author = authorLabel.createEl("input", { type: "text", attr: { placeholder: `最多 ${coverAuthorLimit} 个字符` } });
    const readingLabel = fields.createEl("label", { cls: "pp-cover-reading" });
    const reading = readingLabel.createEl("input", { type: "checkbox" });
    readingLabel.createSpan({ text: "显示字数与预计阅读时间" });
    readingLabel.createSpan({ cls: "pp-cover-estimate", attr: { "aria-hidden": "true" },
      text: article.wordCount.toLocaleString("zh-CN") + " 字 · " + Math.ceil(article.wordCount / 400) + " 分钟" });
    const palettePicker = controls.createDiv({ cls: "pp-cover-palettes", attr: { role: "group", "aria-label": "封面配色" } });
    const selectedPalettes = new Map<CoverTemplateId, CoverPaletteIndex>();
    const imageControls = controls.createDiv({ cls: "pp-cover-images" });
    imageControls.hidden = true;
    const imageLabel = imageControls.createEl("label", { text: "封面配图" });
    const imageChoice = imageLabel.createEl("select", { cls: "dropdown" });
    imageChoice.createEl("option", { text: "选择笔记配图…", value: "", attr: { disabled: "" } });
    for (const [i, source] of sources.entries()) {
      imageChoice.createEl("option", { text: source, value: String(i) });
    }
    imageChoice.value = sources.length ? "0" : "";
    const local = imageControls.createEl("input", { type: "file", attr: { accept: "image/*", hidden: "" } });
    const browse = imageControls.createEl("button", { text: "选择本地图片…", attr: { type: "button" } });
    const cropControls = controls.createDiv({ cls: "pp-cover-crop", attr: { role: "group", "aria-label": "裁切位置" } });
    cropControls.hidden = true;
    const cropSelect = (label: string, options: [string, string][]) => {
      const field = cropControls.createEl("label", { text: label });
      const select = field.createEl("select", { cls: "dropdown" });
      for (const [value, text] of options) select.createEl("option", { value, text });
      select.value = "center";
      return select;
    };
    const horizontal = cropSelect("水平裁切", [["left", "靠左"], ["center", "居中"], ["right", "靠右"]]);
    const vertical = cropSelect("垂直裁切", [["top", "靠上"], ["center", "居中"], ["bottom", "靠下"]]);
    const status = controls.createDiv({ cls: "pp-cover-status", attr: { role: "status" } });
    const frame = measurementHost.createEl("iframe", { cls: "pp-measure pp-cover-measure", attr: { "aria-hidden": "true", tabindex: "-1" } });

    let localFile: File | undefined;
    let localOption: HTMLOptionElement | undefined;
    let localImage: Promise<string> | undefined;
    const update = () => {
      const revision = ++this.revision;
      view.clearTimeout(this.timer);
      this.blob = undefined;
      if (!enabled.checked) {
        this.clearPreview();
        status.setText("");
        changed();
        return;
      }
      const template = this.template;
      const hasImage = coverTemplates[template].image;
      const selection = imageChoice.value;
      const file = selection === "local" ? localFile : undefined;
      const content: CoverContent = {
        fontFamily: font.followsBody() ? bodyFamily() : font.current(),
        template, title: title.value, subtitle: subtitle.value,
        author: author.value,
        wordCount: reading.checked ? article.wordCount : undefined,
        palette: selectedPalettes.get(template),
        crop: template === "photo" ? {
          horizontal: horizontal.value as CoverCrop["horizontal"],
          vertical: vertical.value as CoverCrop["vertical"],
        } : undefined,
      };
      status.setText("正在生成封面…");
      changed("正在生成封面…");
      this.timer = view.setTimeout(async () => {
        try {
          if (hasImage && selection && !file) content.image = await pictureURL(sources[Number(selection)]);
          if (hasImage && file) {
            try {
              localImage ??= prepareLocalPicture(file);
              content.image = await localImage;
            } catch {
              throw new Error("无法读取这张封面配图，请重新选图。");
            }
          }
          if (revision !== this.revision) return;
          const blob = await renderCover(frame.contentDocument!, content);
          if (revision !== this.revision) return;
          this.clearPreview();
          this.url = URL.createObjectURL(blob);
          this.blob = blob;
          status.setText("");
        } catch (error) {
          if (revision !== this.revision) return;
          this.clearPreview();
          const feedback = error instanceof Error ? error.message : "封面生成失败，请重新选择模板。";
          status.setText(feedback);
          changed(feedback);
          return;
        }
        changed();
      }, 120);
    };

    const renderPalettes = () => {
      palettePicker.replaceChildren();
      const palette = coverTemplates[this.template].palettes[selectedPalettes.get(this.template) ?? 0];
      const current = cards.get(this.template)!;
      current.style.setProperty("--pp-card-paper", palette.paper);
      current.style.setProperty("--pp-card-ink", palette.ink);
      current.style.setProperty("--pp-card-accent", palette.accent);
      palettePicker.createSpan({ text: "配色" });
      const selected = selectedPalettes.get(this.template) ?? 0;
      for (const index of [0, 1, 2] as const) {
        const { label, paper, accent } = coverTemplates[this.template].palettes[index];
        const swatch = palettePicker.createEl("button", {
          cls: "pp-cover-palette", attr: { type: "button", "aria-pressed": String(index === selected) },
        });
        const dot = swatch.createSpan({ attr: { "aria-hidden": "true" } });
        dot.style.background = `linear-gradient(135deg,${paper} 50%,${accent} 50%)`;
        swatch.createSpan({ text: label });
        swatch.onclick = () => {
          if (swatch.getAttribute("aria-pressed") === "true") return;
          selectedPalettes.set(this.template, index);
          const picked = cards.get(this.template)!;
          picked.style.setProperty("--pp-card-paper", paper);
          picked.style.setProperty("--pp-card-accent", accent);
          palettePicker.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
          swatch.setAttribute("aria-pressed", "true");
          update();
        };
      }
    };
    controls.insertBefore(palettePicker, fields);
    const font = fontPicker(controls, true, settings.coverFont, fonts, key => {
      settings.coverFont = key;
      persist();
      if (enabled.checked) update();
    });
    controls.insertBefore(font.field, fields);
    this.refreshFont = () => {
      if (enabled.checked && font.followsBody()) update();
    };
    renderPalettes();

    enabled.onchange = () => {
      controls.hidden = !enabled.checked;
      update();
    };
    for (const [id, card] of cards) {
      card.onclick = () => {
        if (id === this.template) return;
        this.template = id;
        for (const [key, option] of cards) option.setAttribute("aria-pressed", String(key === id));
        imageControls.hidden = !coverTemplates[id].image;
        cropControls.hidden = id !== "photo";
        renderPalettes();
        update();
      };
    }
    title.oninput = subtitle.oninput = author.oninput = reading.onchange = imageChoice.onchange = update;
    horizontal.onchange = vertical.onchange = update;
    browse.onclick = () => local.click();
    local.onchange = () => {
      const file = local.files?.[0];
      if (!file) return;
      local.value = "";
      localFile = file;
      localImage = undefined;
      localOption ??= imageChoice.createEl("option", { value: "local" });
      localOption.setText(file.name);
      imageChoice.value = "local";
      update();
    };
  }

  get ready() { return !this.toggle.checked || !!this.blob; }
  get enabled() { return this.toggle.checked; }
  get previewURL() { return this.url; }
  get image() { return this.blob; }

  setLocked(locked: boolean) {
    this.fieldset.disabled = locked;
  }

  dispose() {
    this.revision++;
    this.fieldset.ownerDocument.defaultView?.clearTimeout(this.timer);
    this.clearPreview();
  }

  private clearPreview() {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = undefined;
    this.blob = undefined;
  }
}
