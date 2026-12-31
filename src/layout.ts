export const pageWidth = 1080;
export const pageHeight = 1440;

export const pageTemplates = {
  classic: {
    label: "经典白底", paper: "#ffffff", ink: "#18181b", accent: "#3f3f46", highlight: "#dfeef8", codeBg: "#f4f4f5",
    top: 78, bottom: 78, side: 80, fontSize: 36, lineHeight: 1.72, gap: 25,
  },
  warm: {
    label: "暖纸便签", paper: "#faf6ef", ink: "#332a22", accent: "#9e7e5c", highlight: "#f3dfc4", codeBg: "#f0e9dd",
    top: 128, bottom: 92, side: 104, fontSize: 38, lineHeight: 1.80, gap: 28,
  },
  column: {
    label: "色块专栏", paper: "#f6f6f4", ink: "#1a1d24", accent: "#1e2a4a", highlight: "#dde4f5", codeBg: "#eaedf4",
    top: 82, bottom: 82, side: 80, fontSize: 36, lineHeight: 1.70, gap: 29,
  },
  grid: {
    label: "方格手记", paper: "#f9f6ec", ink: "#1f2b24", accent: "#24543c", highlight: "#d8ead8", codeBg: "#eeeae0",
    top: 91, bottom: 90, side: 88, fontSize: 36, lineHeight: 1.74, gap: 26,
  },
  outline: {
    label: "章节提纲", paper: "#f5f8fb", ink: "#1c2d3d", accent: "#1f5f8b", highlight: "#d4e9f7", codeBg: "#e7f0f7",
    top: 82, bottom: 82, side: 84, fontSize: 35, lineHeight: 1.66, gap: 22,
  },
};
export type TemplateId = keyof typeof pageTemplates;
export const defaultTemplate: TemplateId = "classic";

const fontFamily = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",Arial,sans-serif';
export function pictureBounds(id: TemplateId) {
  const { top, bottom, side } = pageTemplates[id];
  return { width: pageWidth - 2 * side, height: pageHeight - top - bottom };
}

const templateCSS = Object.entries(pageTemplates).map(([key, template]) => {
  const page = `.page[data-template="${key}"]`;
  const { top, bottom, side, paper, ink, accent, highlight, codeBg, fontSize, lineHeight, gap } = template;
  return `
${page}{padding:${top}px ${side}px ${bottom}px;background:${paper};color:${ink};font:calc(${fontSize}px * var(--body-scale,1))/${lineHeight} var(--body-family,${fontFamily})}
${page}>*+*{margin-top:${gap}px}
${page} .quoted{border-left-color:${accent}}
${page} mark{background:${highlight};color:inherit}
${page} figure img{max-height:${pageHeight - top - bottom}px}
`;
}).join("");

const pageCSS = `
*{box-sizing:border-box}
body{margin:0}
.page{display:flow-root;width:${pageWidth}px;height:${pageHeight}px;overflow-wrap:anywhere;line-break:strict}
.page.pp-long-page{height:auto}
.page>*{position:relative;margin:0}
h1,h2,h3,h4,h5,h6{line-height:1.3;font-weight:700}
h1{font-size:calc(62px * var(--body-scale,1));line-height:1.24;text-wrap:balance;letter-spacing:-.01em}h2{font-size:calc(49px * var(--body-scale,1))}h3{font-size:calc(43px * var(--body-scale,1))}h4{font-size:calc(39px * var(--body-scale,1))}h5{font-size:calc(37px * var(--body-scale,1))}h6{font-size:calc(36px * var(--body-scale,1))}
a{color:#244e65;text-decoration:underline}
.quoted{border-left:5px solid;padding-left:25px;color:#49515a}
[data-marker]::before{content:attr(data-marker);position:absolute;right:calc(100% + 8px);top:0}
pre,code{font-family:ui-monospace,monospace;font-size:.86em;background:#f2f3f4;white-space:pre-wrap}
figure img{display:block;max-width:100%;height:auto;margin:auto}
figure img.pp-picture-placeholder{visibility:hidden}
hr{height:2px;border:0;background:#d0d0d0}
table{border-collapse:collapse;width:100%;font-size:calc(30px * var(--body-scale,1))}td,th{border:1px solid #bbb;padding:6px}
${templateCSS}
.page{position:relative;text-autospace:normal;font-kerning:normal}
.page .quoted{color:#52525b;border-left-color:#a1a1aa;padding-block:5px}
.page[data-template="warm"]::before{content:"";position:absolute;inset:48px 34px;border:2px solid #e6dccd;pointer-events:none}
.page[data-template="warm"]>h1{font:700 calc(54px * var(--body-scale,1))/1.24 var(--body-family,"Songti SC","Noto Serif CJK SC",SimSun,serif);color:#2a2018}
.page[data-template="warm"]>[data-article-title]+[data-prose]{margin-top:52px}
.page[data-template="warm"]>[data-prose]+[data-prose]{margin-top:40px}
.page[data-template="warm"] a{color:#71533d}
.page[data-template="warm"] .quoted{color:#665341;border-left-color:#c4ae92}
.page[data-template="warm"] :is(h2,h3){color:#5c4632}
.page[data-template="warm"] :is(td,th){border-color:#e6dccd}
.page[data-template="column"][data-first]>[data-article-title]{
  background:#1e2a4a;color:#fafaf9;padding:68px 72px;font-size:calc(64px * var(--body-scale,1));line-height:1.24;
  margin:-\${pageTemplates.column.top}px -\${pageTemplates.column.side}px 0}
.page[data-template="column"][data-first]>[data-article-title] mark{background:#45577d}
.page[data-template="column"]:not([data-first])::before{
  content:"";position:absolute;inset:0 0 auto;height:15px;background:#1e2a4a}
.page[data-template="column"]>h2{color:#1e2a4a}
.page[data-template="column"] .quoted{background:#eceef4;color:#36415c;border-left-color:#1e2a4a}
.page[data-template="grid"]{
  background-image:linear-gradient(#9a907626 1px,transparent 1px),linear-gradient(90deg,#9a907626 1px,transparent 1px);
  background-size:46px 46px;background-position:center top}
.page[data-template="grid"]>h1{color:#1a3f2d;font-family:var(--body-family,"Songti SC","Noto Serif CJK SC",SimSun,serif)}
.page[data-template="grid"]>h2{width:fit-content;max-width:100%;color:#1a3f2d;border-bottom:5px solid #24543c;padding-bottom:7px}
.page[data-template="grid"] .quoted{background:rgba(36,84,60,.06);color:#314c3e;border-left-color:#24543c}
.page[data-template="outline"]>h1{color:#14334a;font-size:calc(66px * var(--body-scale,1))}
.page[data-template="outline"]>h2{border-left:7px solid #1f5f8b;padding-left:24px;color:#18496b}
.page[data-template="outline"]>h3{font-size:calc(39px * var(--body-scale,1));color:#385e77}
.page[data-template="outline"] .quoted{background:#eaf2f8;color:#2c4a63;border-left-color:#1f5f8b}
.page[data-template="outline"] [data-marker]::before{color:#1f5f8b;font-weight:650}
.page:is([data-template="grid"],[data-template="column"],[data-template="outline"]) .quoted{padding:20px 30px;border-radius:8px}
/* Keep the heading with the text below it, including after a size change. */
.page[data-template] > * + :is(h1,h2,h3,h4,h5,h6) { margin-top:calc(51px * var(--body-scale,1)); }
.page[data-template] > :is(h1,h2,h3,h4,h5,h6) + :not(h1,h2,h3,h4,h5,h6) { margin-top:calc(15px * var(--body-scale,1)); }
`;

export type PreparedPicture = HTMLCanvasElement | HTMLImageElement;
type Pictures = ReadonlyMap<string, PreparedPicture>;

export function sizePicture(img: HTMLImageElement, id: TemplateId, source?: PreparedPicture) {
  const { width, height } = pictureBounds(id);
  const widthPx = source?.width ?? img.naturalWidth;
  const heightPx = source?.height ?? img.naturalHeight;
  const preferred = Number(img.dataset.width) || widthPx;
  img.style.width = Math.min(preferred, width, height * widthPx / heightPx) + "px";
  img.height = heightPx;
  if (source) {
    // Keep the intrinsic ratio during pagination, including fitFigure's width changes.
    img.width = widthPx;
    img.style.aspectRatio = widthPx + " / " + heightPx;
    img.classList.add("pp-picture-placeholder");
  }
}
const heading = (el: Element) => /^H[1-6]$/.test(el.tagName);

const minImageScale = 0.85;

function shortParagraph(block: Element | null | undefined, lines: number) {
  if (block?.tagName !== "P") return false;
  const lineHeight = parseFloat(block.ownerDocument.defaultView!.getComputedStyle(block).lineHeight);
  return block.getBoundingClientRect().height <= lines * lineHeight + 0.1;
}

// Measure at the preferred width. A failed trial must leave the next page at that width.
function fitFigure(figure: HTMLElement, floor: number) {
  if (figure.getBoundingClientRect().bottom <= floor + 0.01) return true;
  const img = figure.querySelector("img")!;
  const bounds = img.getBoundingClientRect();
  const scale = (floor - bounds.top) / bounds.height;
  if (img.dataset.width || scale < minImageScale) return false;
  const preferred = img.style.width;
  img.style.width = bounds.width * scale + "px";
  if (figure.getBoundingClientRect().bottom <= floor + 0.02) return true;
  img.style.width = preferred;
  return false;
}

// Find the last complete rendered line that fits, retaining nested inline markup.
function split(block: HTMLElement, floor: number): HTMLElement | null {
  const doc = block.ownerDocument;
  const walker = doc.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let last: { node: Text; offset: number } | undefined;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const ends = Array.from(segmenter.segment(node.data), s => s.index + s.segment.length);
    let low = 0, high = ends.length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      range.setStart(node, mid === 1 ? 0 : ends[mid - 2]);
      range.setEnd(node, ends[mid - 1]);
      if (range.getBoundingClientRect().bottom <= floor) low = mid;
      else high = mid - 1;
    }
    if (low) last = { node, offset: ends[low - 1] };
    if (low < ends.length) break;
  }
  if (!last) return null;
  range.selectNodeContents(block);
  range.setStart(last.node, last.offset);
  const tail = block.cloneNode(false) as HTMLElement;
  tail.removeAttribute("data-marker");
  tail.append(range.extractContents());
  return tail;
}

export interface Typography {
  fontFamily?: string;
  fontScale?: number;
}

function createPage(doc: Document, id: TemplateId, first: boolean, typography: Typography) {
  if (first && !doc.head.querySelector("style[data-pp-layout]")) {
    const style = doc.createElement("style");
    style.dataset.ppLayout = "";
    style.textContent = pageCSS;
    doc.head.append(style);
  }
  const page = doc.createElement("article");
  page.className = "page";
  page.dataset.template = id;
  if (typography.fontFamily) page.style.setProperty("--body-family", typography.fontFamily);
  if (typography.fontScale) page.style.setProperty("--body-scale", String(typography.fontScale));
  if (first) page.dataset.first = "";
  doc.body.append(page);
  return page;
}

export function paginate(doc: Document, blocks: HTMLElement[], id = defaultTemplate, typography: Typography = {}): HTMLElement[] {
  const pages: HTMLElement[] = [];
  function nextPage() {
    const page = createPage(doc, id, !pages.length, typography);
    pages.push(page);
    return page;
  }
  let page = nextPage();
  const floor = () => page.getBoundingClientRect().bottom - pageTemplates[id].bottom;
  for (let index = 0; index < blocks.length; index++) {
    let block = blocks[index];
    if (block.tagName === "FIGURE") {
      page.append(block);
      if (!fitFigure(block, floor())) {
        const prev = block.previousElementSibling;
        const previousHeading = prev?.previousElementSibling;
        const title = previousHeading && heading(previousHeading) ? previousHeading : null;
        const carry = prev && prev === blocks[index - 1] && shortParagraph(prev, 3) &&
          (title ?? prev).previousElementSibling;
        const oldPage = page;
        page = nextPage();
        if (carry) {
          if (title) page.append(title);
          page.append(prev);
        }
        page.append(block);
        if (carry && !fitFigure(block, floor())) {
          if (title) oldPage.append(title);
          oldPage.append(prev);
        }
      }
      const next = blocks[index + 1];
      if (!block.previousElementSibling && next?.tagName === "P") {
        page.append(next);
        if (shortParagraph(next, 5)) {
          const reserve = next.getBoundingClientRect().bottom - block.getBoundingClientRect().bottom;
          fitFigure(block, floor() - reserve);
        }
        next.remove();
      }
      continue;
    }
    while (true) {
      page.append(block);
      const hasEarlier = !!block.previousElementSibling;
      if (heading(block) && hasEarlier && blocks[index + 1]) {
        const next = blocks[index + 1];
        page.append(next);
        const bounds = next.getBoundingClientRect();
        const fitsOpening = next.tagName === "FIGURE"
          ? fitFigure(next, floor())
          : bounds.top + Math.min(bounds.height, parseFloat(doc.defaultView!.getComputedStyle(next).lineHeight)) <= floor();
        next.remove();
        if (!fitsOpening) { block.remove(); page = nextPage(); continue; }
      }
      if (block.getBoundingClientRect().bottom <= floor() + 0.01) break;
      if (block.matches("table") || (heading(block) && hasEarlier)) {
        if (!hasEarlier) throw new Error("此内容超过单页高度，请拆分表格或调整配图后重试。");
        block.remove(); page = nextPage(); continue;
      }
      const full = block;
      const lineHeight = parseFloat(doc.defaultView!.getComputedStyle(full).lineHeight);
      let remainder: HTMLElement | null = null;
      // The glyph bounds can fit while the line box still crosses the margin.
      for (const limit of [floor(), floor() - lineHeight / 2]) {
        const prefix = full.cloneNode(true) as HTMLElement;
        full.replaceWith(prefix);
        const tail = split(prefix, limit);
        if (tail?.hasChildNodes() && prefix.hasChildNodes() &&
            prefix.getBoundingClientRect().bottom <= floor() + 0.01) {
          remainder = tail;
          break;
        }
        prefix.replaceWith(full);
      }
      if (remainder) block = remainder;
      else {
        if (!hasEarlier) throw new Error("无法完整排入此段内容，请检查格式后重试。");
        full.remove();
      }
      page = nextPage();
    }
  }
  return pages;
}

export const exportScale = 2;

export async function renderLongPNG(
  doc: Document, blocks: HTMLElement[], id: TemplateId, pictures?: Pictures,
  onRender?: () => void, cached?: { blob: Blob; height: number }, typography: Typography = {},
) {
  const page = createPage(doc, id, true, typography);
  page.classList.add("pp-long-page");
  try {
    for (const block of blocks) page.append(block);
    await doc.fonts.ready;
    const height = Math.ceil(page.getBoundingClientRect().height);
    const scale = Math.min(exportScale, 30_000 / height, Math.sqrt(48_000_000 / (pageWidth * height)));
    if (scale < 1) throw new Error("文章太长，无法生成清晰的长图。请切回分页图片导出。");
    const size = {
      width: Math.floor(pageWidth * scale),
      height: Math.floor(height * scale),
    };
    onRender?.();
    const blob = cached?.height === height ? cached.blob : await renderPNG(page, { layoutHeight: height, size, pictures });
    return { blob, ...size, layoutHeight: height };
  } finally {
    page.remove();
  }
}

export async function renderPNG(
  page: HTMLElement,
  options: {
    surface?: HTMLCanvasElement;
    css?: string;
    layoutHeight?: number;
    size?: { width: number; height: number };
    pictures?: Pictures;
  } = {},
): Promise<Blob> {
  const { css = pageCSS, layoutHeight = pageHeight, pictures } = options;
  const size = options.size ?? { width: pageWidth * exportScale, height: pageHeight * exportScale };
  const doc = page.ownerDocument;
  const wrap = doc.createElement("div");
  const style = doc.createElement("style");
  style.textContent = css;
  wrap.append(style, page.cloneNode(true));
  const xml = new XMLSerializer().serializeToString(wrap);
  const { width, height } = size;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${pageWidth} ${layoutHeight}" preserveAspectRatio="none"><foreignObject width="${pageWidth}" height="${layoutHeight}">${xml}</foreignObject></svg>`;
  const image = doc.createElement("img");
  image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await image.decode();
  // Avoid a large readback on the UI thread when encoding a tall PNG.
  const canvas = layoutHeight > pageHeight && typeof OffscreenCanvas !== "undefined"
    ? new OffscreenCanvas(width, height) : options.surface ?? doc.createElement("canvas");
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  try {
    const settings = { alpha: !page.dataset.template };
    const context = canvas.getContext("2d", settings);
    if (!context || !("drawImage" in context)) throw new Error("无法创建图片画布。");
    if (options.surface) context.resetTransform();
    context.drawImage(image, 0, 0);
    image.removeAttribute("src");
    // Body figures occupy their own blocks. Composite their full-resolution pixels
    // directly so the SVG carries layout only, not another copy of every PNG.
    if (pictures?.size) {
      const origin = page.getBoundingClientRect();
      const sx = width / pageWidth;
      const sy = height / layoutHeight;
      // Blink snaps each edge to a layout pixel before applying the SVG scale.
      context.scale(sx, sy);
      if (sx < exportScale) context.imageSmoothingQuality = "medium";
      for (const img of page.querySelectorAll<HTMLImageElement>("figure img")) {
        const photo = pictures.get(img.dataset.source!);
        if (!photo) throw new Error("配图未准备好。");
        const rect = img.getBoundingClientRect();
        const x = Math.round(rect.left - origin.left);
        const y = Math.round(rect.top - origin.top);
        const right = Math.round(rect.right - origin.left);
        const bottom = Math.round(rect.bottom - origin.top);
        context.drawImage(photo, x, y, right - x, bottom - y);
      }
    }
    if ("convertToBlob" in canvas) return await canvas.convertToBlob({ type: "image/png" });
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG 生成失败")), "image/png"));
  } finally {
    if (!options.surface) canvas.width = canvas.height = 0;
  }
}
