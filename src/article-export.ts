import { App, TFile, getFrontMatterInfo } from "obsidian";
import { articleTitle } from "./article";

export const attachmentsFolderName = "Attachments";

const imageExtensions = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "bmp", "svg",
  "avif", "heic", "heif", "tif", "tiff", "ico",
]);

export interface ExportedAttachment {
  fileName: string;
  data: Uint8Array;
}

export interface PreparedArticleExport {
  title: string;
  markdown: string;
  attachments: ExportedAttachment[];
}

interface PendingReplacement {
  start: number;
  end: number;
  kind: "wikilink" | "markdown";
  rawTarget: string;
  alt: string;
  titlePart: string;
}

function isRemoteOrData(target: string): boolean {
  return /^(https?:\/\/|data:)/i.test(target.trim());
}

function fileExtension(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function isImageExtension(ext: string): boolean {
  return imageExtensions.has(ext.toLowerCase());
}

function decodePath(path: string): string {
  try { return decodeURIComponent(path); }
  catch { return path; }
}

function encodeAttachmentUrl(fileName: string): string {
  const encoded = fileName.replace(/[% \t\r\n()<>]/g, ch =>
    "%" + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")
  );
  return attachmentsFolderName + "/" + encoded;
}

function parseWikilinkAlt(parts: string[]): string {
  if (!parts.length) return "";
  const filtered = [...parts];
  const last = filtered[filtered.length - 1].trim();
  if (/^\d+(x\d+)?$/i.test(last)) filtered.pop();
  return filtered.join("|").trim().replace(/([[\]])/g, "\\$1");
}

function matchFenceOpen(source: string, lineStart: number): { char: string; length: number; lineEnd: number } | null {
  let pos = lineStart;
  let spaces = 0;
  while (pos < source.length && source[pos] === " " && spaces < 3) { pos++; spaces++; }
  const char = source[pos];
  if (char !== "`" && char !== "~") return null;
  let end = pos;
  while (end < source.length && source[end] === char) end++;
  const length = end - pos;
  if (length < 3) return null;
  let lineEnd = source.indexOf("\n", end);
  if (lineEnd === -1) lineEnd = source.length;
  const info = source.slice(end, lineEnd);
  if (char === "`" && info.includes("`")) return null;
  return { char, length, lineEnd: lineEnd < source.length ? lineEnd + 1 : lineEnd };
}

function findFenceEnd(source: string, start: number, char: string, minLength: number): number {
  let pos = start;
  while (pos < source.length) {
    let lineEnd = source.indexOf("\n", pos);
    const nextLine = lineEnd === -1 ? source.length : lineEnd + 1;
    if (lineEnd === -1) lineEnd = source.length;
    let p = pos;
    let spaces = 0;
    while (p < lineEnd && source[p] === " " && spaces < 3) { p++; spaces++; }
    let run = p;
    while (run < lineEnd && source[run] === char) run++;
    if (run - p >= minLength) {
      let tail = run;
      while (tail < lineEnd && (source[tail] === " " || source[tail] === "\t" || source[tail] === "\r")) tail++;
      if (tail === lineEnd) return nextLine;
    }
    pos = nextLine;
  }
  return source.length;
}

function parseMarkdownImage(source: string, start: number): PendingReplacement | null {
  // Assumes source.startsWith("![", start) and not "![["
  let pos = start + 2;
  let bracketDepth = 1;
  while (pos < source.length && bracketDepth > 0) {
    const ch = source[pos];
    if (ch === "\\" && pos + 1 < source.length) { pos += 2; continue; }
    if (ch === "`") {
      let ticks = pos;
      while (ticks < source.length && source[ticks] === "`") ticks++;
      const count = ticks - pos;
      const close = findClosingBackticks(source, ticks, count);
      pos = close === -1 ? ticks : close;
      continue;
    }
    if (ch === "[") bracketDepth++;
    else if (ch === "]") bracketDepth--;
    pos++;
  }
  if (bracketDepth !== 0) return null;
  const altEnd = pos - 1;
  if (source[pos] !== "(") return null;
  pos++; // skip '('

  while (pos < source.length && /[ \t\r\n]/.test(source[pos])) pos++;
  if (pos >= source.length) return null;

  let rawTarget = "";
  if (source[pos] === "<") {
    pos++;
    const destStart = pos;
    while (pos < source.length && source[pos] !== ">" && source[pos] !== "\n") {
      if (source[pos] === "\\" && pos + 1 < source.length) { pos += 2; continue; }
      pos++;
    }
    if (source[pos] !== ">") return null;
    rawTarget = source.slice(destStart, pos).trim();
    pos++;
  } else {
    const destStart = pos;
    let parenDepth = 0;
    while (pos < source.length) {
      const ch = source[pos];
      if (ch === "\\" && pos + 1 < source.length) { pos += 2; continue; }
      if (/[ \t\r\n]/.test(ch)) break;
      if (ch === "(") { parenDepth++; pos++; continue; }
      if (ch === ")") {
        if (parenDepth === 0) break;
        parenDepth--;
        pos++;
        continue;
      }
      pos++;
    }
    rawTarget = source.slice(destStart, pos).trim();
  }

  const afterDest = pos;
  while (pos < source.length && /[ \t\r\n]/.test(source[pos])) pos++;

  let titlePart = "";
  if (pos < source.length && source[pos] !== ")") {
    const quote = source[pos];
    if (quote !== '"' && quote !== "'" && quote !== "(") return null;
    const closeQuote = quote === "(" ? ")" : quote;
    pos++;
    while (pos < source.length && source[pos] !== closeQuote) {
      if (source[pos] === "\\" && pos + 1 < source.length) { pos += 2; continue; }
      pos++;
    }
    if (pos >= source.length) return null;
    pos++; // consume closeQuote
    titlePart = source.slice(afterDest, pos);
    while (pos < source.length && /[ \t\r\n]/.test(source[pos])) pos++;
  }

  if (source[pos] !== ")") return null;
  pos++; // consume ')'

  return {
    start,
    end: pos,
    kind: "markdown",
    rawTarget,
    alt: source.slice(start + 2, altEnd),
    titlePart,
  };
}

function findClosingBackticks(source: string, from: number, count: number): number {
  let pos = from;
  while (pos < source.length) {
    const idx = source.indexOf("`", pos);
    if (idx === -1) return -1;
    let end = idx;
    while (end < source.length && source[end] === "`") end++;
    if (end - idx === count) return end;
    pos = end;
  }
  return -1;
}

function scanImageReferences(body: string): PendingReplacement[] {
  const found: PendingReplacement[] = [];
  let i = 0;
  while (i < body.length) {
    if (i === 0 || body[i - 1] === "\n") {
      const fence = matchFenceOpen(body, i);
      if (fence) {
        i = findFenceEnd(body, fence.lineEnd, fence.char, fence.length);
        continue;
      }
    }
    const ch = body[i];
    if (ch === "\\" && i + 1 < body.length) {
      i += 2;
      continue;
    }
    if (ch === "`") {
      let end = i;
      while (end < body.length && body[end] === "`") end++;
      const close = findClosingBackticks(body, end, end - i);
      i = close === -1 ? end : close;
      continue;
    }
    if (ch === "!" && body[i + 1] === "[") {
      if (body[i + 2] === "[") {
        const lineEnd = body.indexOf("\n", i + 3);
        const close = body.indexOf("]]", i + 3);
        if (close !== -1 && (lineEnd === -1 || close < lineEnd)) {
          const inner = body.slice(i + 3, close);
          if (!inner.includes("[") && !inner.includes("]")) {
            const [rawLink, ...rest] = inner.split("|");
            const rawTarget = rawLink.split("#")[0].trim();
            if (rawTarget) {
              found.push({
                start: i,
                end: close + 2,
                kind: "wikilink",
                rawTarget,
                alt: parseWikilinkAlt(rest),
                titlePart: "",
              });
            }
            i = close + 2;
            continue;
          }
        }
      } else {
        const parsed = parseMarkdownImage(body, i);
        if (parsed) {
          if (parsed.rawTarget) found.push(parsed);
          i = parsed.end;
          continue;
        }
      }
    }
    i++;
  }
  return found;
}

function resolveAttachment(app: App, file: TFile, rawTarget: string): TFile | null {
  const decoded = decodePath(rawTarget);
  const direct = app.metadataCache.getFirstLinkpathDest(decoded, file.path);
  if (direct) return direct;
  const hash = decoded.indexOf("#");
  if (hash > 0) {
    return app.metadataCache.getFirstLinkpathDest(decoded.slice(0, hash), file.path);
  }
  return null;
}

function allocateFileName(attachment: TFile, usedLowerNames: Set<string>): string {
  const original = attachment.name || attachment.path.split(/[\\/]/).pop() || ("image." + (attachment.extension || "png"));
  if (!usedLowerNames.has(original.toLowerCase())) {
    usedLowerNames.add(original.toLowerCase());
    return original;
  }
  const dot = original.lastIndexOf(".");
  const stem = dot > 0 ? original.slice(0, dot) : original;
  const ext = dot > 0 ? original.slice(dot) : "";
  for (let n = 2; ; n++) {
    const candidate = `${stem} (${n})${ext}`;
    if (!usedLowerNames.has(candidate.toLowerCase())) {
      usedLowerNames.add(candidate.toLowerCase());
      return candidate;
    }
  }
}

export async function prepareArticleExport(
  app: App,
  file: TFile,
  rawSource: string,
): Promise<PreparedArticleExport> {
  const { contentStart } = getFrontMatterInfo(rawSource);
  const frontmatter = rawSource.slice(0, contentStart);
  const body = rawSource.slice(contentStart);
  const title = articleTitle(body, file.basename);

  const refs = scanImageReferences(body);
  const byVaultPath = new Map<string, string>();
  const usedLowerNames = new Set<string>();
  const attachments: ExportedAttachment[] = [];
  const failures: string[] = [];
  const edits: { start: number; end: number; text: string }[] = [];

  for (const ref of refs) {
    if (isRemoteOrData(ref.rawTarget)) continue;

    const target = resolveAttachment(app, file, ref.rawTarget);
    if (!target) {
      if (ref.kind === "markdown" || isImageExtension(fileExtension(ref.rawTarget))) {
        failures.push(`${ref.rawTarget}（找不到本地附件）`);
      }
      continue;
    }

    const ext = target.extension || fileExtension(target.path);
    if (!isImageExtension(ext)) continue;

    let fileName = byVaultPath.get(target.path);
    if (!fileName) {
      try {
        const bytes = await app.vault.readBinary(target);
        fileName = allocateFileName(target, usedLowerNames);
        byVaultPath.set(target.path, fileName);
        attachments.push({ fileName, data: new Uint8Array(bytes) });
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        failures.push(`${ref.rawTarget}（${detail}）`);
        continue;
      }
    }

    edits.push({
      start: ref.start,
      end: ref.end,
      text: `![${ref.alt}](${encodeAttachmentUrl(fileName)}${ref.titlePart})`,
    });
  }

  if (failures.length) {
    const uniqueFailures = Array.from(new Set(failures));
    throw new Error("以下本地图片无法导出：" + uniqueFailures.join("、"));
  }

  let rewrittenBody = "";
  let cursor = 0;
  for (const edit of edits) {
    rewrittenBody += body.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  rewrittenBody += body.slice(cursor);

  return {
    title,
    markdown: frontmatter + rewrittenBody,
    attachments,
  };
}
