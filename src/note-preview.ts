export class NotePreview {
  readonly element: HTMLElement;
  private readonly feed: HTMLElement;
  private readonly card: HTMLButtonElement;
  private readonly feedImage: HTMLImageElement;
  private readonly feedTitle: HTMLElement;
  private readonly status: HTMLElement;
  private readonly crop: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly back: HTMLButtonElement;
  private readonly detailMedia: HTMLElement;
  private readonly detailImage: HTMLImageElement;
  private readonly detailTitle: HTMLElement;
  private readonly detailStatus: HTMLElement;
  private readonly controls: HTMLElement;
  private readonly previous: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly count: HTMLElement;
  private readonly byline: HTMLElement;
  private index = 0;
  private urls: string[] = [];
  private long = false;
  private feedback = "";

  constructor(viewer: HTMLElement) {
    this.element = viewer.createDiv({ cls: "pp-note-preview" });
    this.element.hidden = true;
    this.feed = this.element.createDiv({
      cls: "pp-feed", attr: { role: "region", "aria-label": "双列信息流", tabindex: "0" },
    });
    const frame = this.feed.createDiv({ cls: "pp-feed-frame" });
    const top = frame.createDiv({ cls: "pp-feed-heading", attr: { "aria-hidden": "true" } });
    for (const label of ["关注", "发现", "附近"]) top.createSpan({ text: label });
    const grid = frame.createDiv({ cls: "pp-feed-grid" });
    const left = grid.createDiv({ cls: "pp-feed-column" });
    const card = this.card = left.createEl("button", {
      cls: "pp-feed-card", attr: { type: "button", "aria-label": "打开笔记详情", "aria-disabled": "true" },
    });
    const media = card.createSpan({ cls: "pp-feed-media" });
    this.feedImage = media.createEl("img", { attr: { alt: "信息流首图" } });
    this.feedImage.hidden = true;
    this.status = media.createSpan({ cls: "pp-feed-status", text: "正在排版…" });
    this.feedTitle = card.createSpan({ cls: "pp-feed-title" });
    this.byline = card.createSpan({ cls: "pp-feed-byline" });
    this.setAuthor("");
    left.createDiv({ cls: "pp-feed-placeholder", attr: { "aria-hidden": "true" } });
    const right = grid.createDiv({ cls: "pp-feed-column", attr: { "aria-hidden": "true" } });
    right.createDiv({ cls: "pp-feed-placeholder pp-feed-placeholder-short" });
    right.createDiv({ cls: "pp-feed-placeholder" });
    this.crop = frame.createDiv({ cls: "pp-feed-crop", text: "长图仅展示顶部 3:4 区域" });
    this.crop.hidden = true;

    this.detail = this.element.createDiv({ cls: "pp-note-detail", attr: { role: "region", "aria-label": "笔记详情" } });
    this.detail.hidden = true;
    const paper = this.detail.createDiv({ cls: "pp-note-paper" });
    const toolbar = paper.createDiv({ cls: "pp-note-toolbar" });
    this.back = toolbar.createEl("button", { text: "‹ 返回信息流", attr: { type: "button" } });
    this.controls = toolbar.createDiv({ cls: "pp-note-controls", attr: { role: "group", "aria-label": "笔记翻图" } });
    this.previous = this.controls.createEl("button", { text: "‹", attr: { type: "button", "aria-label": "上一张" } });
    this.count = this.controls.createSpan({ attr: { "aria-live": "polite" } });
    this.next = this.controls.createEl("button", { text: "›", attr: { type: "button", "aria-label": "下一张" } });
    this.detailStatus = paper.createDiv({ cls: "pp-note-status", attr: { role: "status" } });
    this.detailMedia = paper.createDiv({ cls: "pp-note-media" });
    this.detailImage = this.detailMedia.createEl("img", { attr: { draggable: "false", alt: "" } });
    this.detailTitle = paper.createEl("h2", { cls: "pp-note-title" });
    this.previous.onclick = () => this.step(-1);
    this.next.onclick = () => this.step(1);
    this.detail.onkeydown = event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (this.long || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
      event.preventDefault();
      this.step(event.key === "ArrowLeft" ? -1 : 1);
    };
    let touch: { id: number; x: number; y: number } | undefined;
    this.detailMedia.onpointerdown = event => {
      if (event.pointerType !== "touch" || !event.isPrimary) return;
      touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
    };
    this.detailMedia.onpointercancel = () => { touch = undefined; };
    this.detailMedia.onpointerup = event => {
      if (event.pointerId !== touch?.id) return;
      const dx = event.clientX - touch.x;
      const dy = event.clientY - touch.y;
      touch = undefined;
      if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) this.step(dx > 0 ? -1 : 1);
    };
    card.onclick = () => {
      if (!this.urls.length) return;
      this.index = 0;
      this.feed.hidden = true;
      this.detail.hidden = false;
      this.detail.scrollTop = 0;
      this.refreshDetail();
      this.back.focus({ preventScroll: true });
    };
    this.back.onclick = () => {
      this.showFeed();
      this.card.focus({ preventScroll: true });
    };
  }

  showFeed() {
    this.feed.hidden = false;
    this.detail.hidden = true;
    this.refreshFeed();
  }

  setAuthor(name: string) {
    this.byline.setText(name || "作者");
  }

  setTitle(title: string) {
    this.feedTitle.setText(title);
    this.detailTitle.setText(title);
    this.card.setAttribute("aria-label", "打开笔记详情：" + title);
  }

  setImages(urls: string[], long: boolean, feedback: string) {
    if (this.long !== long) this.index = 0;
    this.urls = urls;
    this.long = long;
    this.feedback = feedback;
    if (urls.length) this.index = Math.min(this.index, urls.length - 1);
    this.refreshFeed();
    if (!this.detail.hidden) this.refreshDetail();
  }

  private setSource(image: HTMLImageElement, url?: string) {
    if (url && image.getAttribute("src") !== url) image.src = url;
    if (!url) image.removeAttribute("src");
    image.hidden = !url;
  }

  private refreshFeed() {
    if (this.feed.hidden) return;
    const url = this.urls[0];
    this.setSource(this.feedImage, url);
    this.card.setAttribute("aria-disabled", String(!url));
    this.status.hidden = !!url;
    this.status.setText(this.feedback);
    this.crop.hidden = !this.long || !url;
  }

  private refreshDetail() {
    const url = this.urls[this.index];
    this.detailImage.alt = this.long ? "笔记长图" : "第 " + (this.index + 1) + " 张导出图片";
    this.setSource(this.detailImage, url);
    this.detailStatus.hidden = !!url;
    this.detailStatus.setText(this.feedback);
    this.detail.classList.toggle("is-paged", !this.long && !!url);
    this.detailMedia.classList.toggle("is-long", this.long);
    this.controls.hidden = this.long;
    this.count.setText(url ? (this.index + 1) + " / " + this.urls.length : "–");
    this.previous.setAttribute("aria-disabled", String(!url || this.index === 0));
    this.next.setAttribute("aria-disabled", String(!url || this.index >= this.urls.length - 1));
  }

  private step(offset: number) {
    const index = this.index + offset;
    if (this.long || index < 0 || index >= this.urls.length) return;
    this.index = index;
    this.refreshDetail();
  }
}
