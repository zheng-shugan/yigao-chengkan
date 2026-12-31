export type Preferences = { bodyFont: string; coverFont: string; fontSize: keyof typeof scales };
export const scales = { compact: 0.90, standard: 1, large: 1.12 };
export const defaults: Preferences = { bodyFont: "template", coverFont: "body", fontSize: "standard" };

const common = [
  "PingFang SC", "Songti SC", "Kaiti SC", "STFangsong", "Hiragino Sans GB", "Microsoft YaHei",
  "SimSun", "KaiTi", "Noto Sans CJK SC", "Noto Serif CJK SC", "Source Han Sans SC",
  "Source Han Serif SC", "LXGW WenKai", "Smiley Sans", "HarmonyOS Sans SC", "MiSans",
  "Inter", "Georgia", "Arial", "Times New Roman", "Courier New", "DejaVu Sans", "Liberation Serif",
];
const fallback = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

function quoted(name: string) {
  return '"' + name.replace(/[\x00-\x1f\x7f]/g, " ").replace(/["\\]/g, c => "\\" + c) + '"';
}

function installed(doc: Document, name: string) {
  const ctx = doc.createElement("canvas").getContext("2d")!;
  const width = (family: string) => {
    ctx.font = "60px " + family;
    return ctx.measureText("一稿成刊 AaWwiI123 漢字").width;
  };
  return ["monospace", "serif", "sans-serif"].some(base => width(quoted(name) + "," + base) !== width(base));
}

export async function discoverFonts(doc: Document) {
  const view = doc.defaultView as Window & { queryLocalFonts?: () => Promise<{ family: string }[]> };
  let names: string[] = [];
  try {
    names = (await view.queryLocalFonts?.() ?? []).map(font => font.family).filter(Boolean);
  } catch {
    // The local font permission is optional. The picker also works offline without it.
  }
  if (!names.length) names = common.filter(name => installed(doc, name));
  const collator = new Intl.Collator("zh-CN");
  return [...new Set(names)].sort(collator.compare);
}

export function fontPicker(host: HTMLElement, cover: boolean, initial: string, fonts: Promise<string[]>, changed: (key:string) => void) {
  const doc = host.ownerDocument;
  const label = cover ? "封面字体" : "本地字体";
  const field = host.createDiv({ cls:"pp-font-field" });
  const caption = field.createEl("label", { text: label });
  const select = caption.createEl("select", {attr:{"aria-label":label}});
  const add = (value: string, title: string) => {
    const option = doc.createElement("option");
    option.value = value;
    option.textContent = title;
    return option;
  };
  if (cover) select.append(add("body","跟随正文"));
  select.append(add("template", cover ? "跟随封面模板" : "跟随模板"));
  select.append(add("obsidian","跟随 Obsidian 字体"));
  const custom = add("custom","自定义字体名…");
  select.append(custom);
  const input = field.createEl("input", {type:"text", attr:{"aria-label":"自定义" + label, placeholder:"输入本机字体名"}});
  const hint = field.createDiv({cls:"pp-font-hint", attr:{role:"status"}});
  let key = initial;
  let families: string[] = [];
  const manual = () => key.startsWith("custom:");
  if (manual()) input.value = key.slice(7);
  const current = () => {
    if (key === "body" || key === "template") return undefined;
    const obsidian = key === "obsidian";
    const name = key.slice(key.indexOf(":") + 1).trim();
    if (obsidian) {
      const style = doc.defaultView!.getComputedStyle(doc.body);
      return (style.getPropertyValue("--font-text").trim() || style.fontFamily) + ", " + fallback;
    }
    const available = !!name && (families.includes(name) || installed(doc, name));
    hint.setText(available ? "" : "字体不可用，已回退到系统字体，可继续导出。");
    return available ? quoted(name) + ", " + fallback : fallback;
  };
  function sync() {
    select.value = manual() ? "custom" : key;
    input.hidden = !manual();
    hint.setText("");
    current();
  }
  if (key.startsWith("local:")) select.append(add(key,key.slice(6)));
  sync();
  fonts.then(list => {
    families = list;
    const fragment = doc.createDocumentFragment();
    for (const name of list) {
      const value = "local:" + name;
      if (value !== initial) fragment.append(add(value,name));
    }
    select.insertBefore(fragment, custom);
    sync();
  });

  select.onchange = () => {
    key = select.value === "custom" ? "custom:" + input.value : select.value;
    sync();
    if (manual()) input.focus();
    changed(key);
  };
  input.oninput = () => {
    key = "custom:" + input.value;
    sync();
    changed(key);
  };
  return { field, current, followsBody: () => key === "body" };
}
