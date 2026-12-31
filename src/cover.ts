import { pageHeight, pageWidth, renderPNG } from "./layout";

interface CoverPalette {
  label: string;
  paper: string;
  ink: string;
  accent: string;
  muted: string;
  surface?: string;
}

export const coverTemplates = {
  statement: { label: "大字标题", image: false, titleSize: 144, minTitleSize: 80, palettes: [
    { label: "钴蓝", paper: "#f6f4ee", ink: "#18181b", accent: "#1e3a8a", muted: "#43507a" },
    { label: "柿红", paper: "#fbf4ec", ink: "#2c1f1a", accent: "#b8402a", muted: "#7c4134" },
    { label: "松绿", paper: "#f1f4ec", ink: "#1d2b23", accent: "#1f4f3c", muted: "#3c5a4c" },
  ] },
  screenshot: { label: "截图导读", image: true, titleSize: 100, minTitleSize: 66, palettes: [
    { label: "湖蓝", paper: "#edf3f7", ink: "#17232c", accent: "#165d82", muted: "#456173" },
    { label: "苔绿", paper: "#edf2ec", ink: "#1d2c22", accent: "#2e5c45", muted: "#466152" },
    { label: "雾紫", paper: "#f2f0f7", ink: "#262036", accent: "#584785", muted: "#5a4f73" },
  ] },
  magazine: { label: "杂志图封", image: true, titleSize: 108, minTitleSize: 68, palettes: [
    { label: "暖纸", paper: "#f3eadb", ink: "#2a1f18", accent: "#96684f", muted: "#664d3e", surface: "#383029" },
    { label: "灰蓝", paper: "#e8eff2", ink: "#1c2f38", accent: "#4d7285", muted: "#415c6b", surface: "#263942" },
    { label: "茶红", paper: "#f3e7e5", ink: "#382226", accent: "#8c505a", muted: "#694148", surface: "#422c30" },
  ] },
  photo: { label: "全幅照片", image: true, titleSize: 117, minTitleSize: 67, palettes: [
    { label: "岩灰", paper: "#1c1f22", ink: "#ffffff", accent: "#d6e1eb", muted: "#e5e9ed" },
    { label: "暮蓝", paper: "#121b38", ink: "#ffffff", accent: "#cbd7ff", muted: "#e6ecff" },
    { label: "棕影", paper: "#2e1f17", ink: "#fffaf2", accent: "#ffd8b0", muted: "#f7ead9" },
  ] },
} satisfies Record<string, {
  label: string; image: boolean; titleSize: number; minTitleSize: number;
  palettes: [CoverPalette, CoverPalette, CoverPalette];
}>;
export type CoverTemplateId = keyof typeof coverTemplates;
export const defaultCoverTemplate: CoverTemplateId = "statement";
export type CoverPaletteIndex = 0 | 1 | 2;
export interface CoverCrop {
  horizontal: "left" | "center" | "right";
  vertical: "top" | "center" | "bottom";
}

const coverCSS = `
*{box-sizing:border-box}
.cover{display:grid;position:relative;width:${pageWidth}px;height:${pageHeight}px;overflow:hidden;
  background:var(--paper);color:var(--ink);font-family:"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",Arial,sans-serif}
.cover-copy{min-width:0;min-height:0;display:flex;flex-direction:column;justify-content:center;
  overflow-wrap:anywhere;line-break:strict;white-space:pre-wrap}
.cover h1,.cover p{margin:0;font-weight:inherit}
.cover h1{line-height:1.12;text-wrap:balance}
.cover p{margin-top:26px;font-size:40px;line-height:1.35;color:var(--muted)}
.cover-meta{display:flex;flex-wrap:wrap;gap:8px 24px;margin-top:22px;color:var(--muted);font-size:31px;line-height:1.3}
.cover-meta span{min-width:0}
.cover-image{display:block;width:100%;height:100%;min-height:0;object-fit:contain}
.cover[data-cover="statement"]{grid-template-rows:minmax(0,1fr) 188px;padding:103px 100px 0}
.cover[data-cover="statement"]::before{content:"DRAFT TO PAGES";position:absolute;inset:99px 100px auto;
  border-top:6px solid var(--accent);padding-top:27px;font-size:27px;font-weight:650;letter-spacing:.09em;color:var(--muted)}
.cover[data-cover="statement"]::after{content:"";position:absolute;width:18px;height:18px;top:139px;right:100px;border-radius:50%;background:var(--accent)}
.cover[data-cover="statement"] .cover-copy{grid-row:1;padding-top:66px}
.cover[data-cover="statement"] .cover-meta{grid-row:2;margin:0 -100px;background:var(--accent);padding:0 100px;align-items:center;justify-content:space-between;color:white}
.cover[data-cover="statement"] h1{font-weight:750;letter-spacing:-.02em;line-height:1.18}
.cover[data-cover="screenshot"]{grid-template-rows:365px minmax(0,1fr);gap:36px;padding:70px 76px 76px}
.cover[data-cover="screenshot"] .cover-copy{border-top:8px solid var(--accent);padding-top:16px}
.cover[data-cover="screenshot"] h1{font-weight:750;letter-spacing:-.025em}
.cover[data-cover="screenshot"] .cover-image{padding:24px;background:#fff;border:2px solid #c9dce7;border-radius:22px}
.cover[data-cover="magazine"]{grid-template-rows:62% minmax(0,1fr)}
.cover[data-cover="magazine"] .cover-image{grid-row:1;object-fit:cover;background:var(--surface)}
.cover[data-cover="magazine"] .cover-copy{grid-row:2;margin:38px 86px 48px}
.cover[data-cover="magazine"] h1{font-family:"Songti SC","Noto Serif CJK SC",SimSun,serif;font-weight:700}
.cover[data-cover="photo"]{grid-template-rows:minmax(0,1fr) 518px}
.cover[data-cover="photo"] .cover-image{position:absolute;inset:0;object-fit:cover}
.cover[data-cover="photo"]::after{content:"";position:absolute;inset:0;
  background:linear-gradient(180deg,transparent 28%,color-mix(in srgb,var(--paper) 68%,transparent) 62%,var(--paper) 100%)}
.cover[data-cover="photo"] .cover-copy{position:relative;z-index:1;grid-row:2;margin:0 88px 70px;justify-content:end}
.cover[data-cover="photo"] h1{font-weight:750;letter-spacing:-.025em}
.cover[data-cover="photo"] .cover-copy::before{content:"";display:block;width:96px;height:6px;margin-bottom:32px;background:var(--accent)}
.cover[data-cover="photo"] .cover-meta{color:var(--accent)}
.cover[data-cover="screenshot"] .cover-image{padding:76px 18px 18px;border-color:#0001;border-radius:34px;background:radial-gradient(circle at 41px 36px,#e4e4e7 8px,transparent 9px),radial-gradient(circle at 70px 36px,#e4e4e7 8px,transparent 9px),radial-gradient(circle at 99px 36px,#e4e4e7 8px,transparent 9px),#fff;box-shadow:0 18px 42px #0f172a14}
`;

export interface CoverContent {
  fontFamily?: string;
  template: CoverTemplateId;
  title: string;
  subtitle: string;
  image?: string;
  author?: string;
  wordCount?: number;
  palette?: CoverPaletteIndex;
  crop?: CoverCrop;
}

const authorCharacters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
export const coverAuthorLimit = 20;

export async function renderCover(doc: Document, {
  template, title, subtitle, image, fontFamily, author = "", wordCount, palette = 0, crop,
}: CoverContent): Promise<Blob> {
  const design = coverTemplates[template];
  if (!title.trim()) throw new Error("请输入封面标题。");
  if (design.image && !image) throw new Error("请选择一张封面配图。");
  const byline = author.trim();
  if (Array.from(authorCharacters.segment(byline)).length > coverAuthorLimit) {
    throw new Error(`作者最多输入 ${coverAuthorLimit} 个字符。`);
  }

  if (!doc.head.querySelector("style[data-pp-cover]")) {
    const style = doc.createElement("style");
    style.dataset.ppCover = "";
    style.textContent = coverCSS;
    doc.head.append(style);
  }
  const page = doc.createElement("article");
  page.className = "cover";
  page.dataset.cover = template;
  const colors: CoverPalette = design.palettes[palette];
  const { paper, ink, accent, muted, surface } = colors;
  page.style.setProperty("--paper", paper);
  page.style.setProperty("--ink", ink);
  page.style.setProperty("--accent", accent);
  page.style.setProperty("--muted", muted);
  if (surface) page.style.setProperty("--surface", surface);
  const copy = doc.createElement("div");
  copy.className = "cover-copy";
  const heading = doc.createElement("h1");
  heading.textContent = title.trim();
  copy.append(heading);
  const subheading = doc.createElement("p");
  if (subtitle.trim()) {
    subheading.textContent = subtitle.trim();
    copy.append(subheading);
  }
  if (byline || wordCount !== undefined) {
    const meta = doc.createElement("div");
    meta.className = "cover-meta";
    if (byline) {
      const name = doc.createElement("span");
      name.textContent = byline;
      meta.append(name);
    }
    if (wordCount !== undefined) {
      const reading = doc.createElement("span");
      reading.textContent = `${wordCount} 字 · 预计 ${Math.ceil(wordCount / 400)} 分钟`;
      meta.append(reading);
    }
    copy.append(meta);
  }
  if (template === "statement") {
    const footer = copy.querySelector(".cover-meta") ?? doc.createElement("div");
    footer.className = "cover-meta";
    page.append(footer);
  }
  page.append(copy);
  const photo = doc.createElement("img");
  if (design.image && image) {
    photo.className = "cover-image";
    if (template === "photo" && crop) photo.style.objectPosition = `${crop.horizontal} ${crop.vertical}`;
    photo.src = image;
    page.append(photo);
    await photo.decode();
  }

  if (fontFamily) {
    page.style.fontFamily = fontFamily;
    heading.style.fontFamily = fontFamily;
    await doc.fonts.load("700 48px " + fontFamily, title);
  }
  heading.style.fontSize = design.titleSize + "px";
  doc.body.append(page);
  try {
    await doc.fonts.ready;
    const top = copy.getBoundingClientRect().top + copy.clientTop
      + parseFloat(doc.defaultView!.getComputedStyle(copy).paddingTop);
    const bottom = copy.getBoundingClientRect().bottom;
    const subtitleBounds = subheading.getBoundingClientRect();
    if (subtitleBounds.height > 109) throw new Error("副标题太长，请缩短到两行以内。");
    for (let size = design.titleSize; size >= design.minTitleSize; size -= 2) {
      heading.style.fontSize = size + "px";
      const bounds = heading.getBoundingClientRect();
      const textBottom = copy.lastElementChild!.getBoundingClientRect().bottom;
      if (bounds.height <= parseFloat(doc.defaultView!.getComputedStyle(heading).lineHeight) * 3 + 1 && bounds.top >= top - 1 && textBottom <= bottom + 1) {
        return await renderPNG(page, { css: coverCSS });
      }
    }
    throw new Error("标题太长，请缩短到三行以内。");
  } finally {
    page.remove();
  }
}
