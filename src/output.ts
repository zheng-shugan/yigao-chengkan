import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink, rmdir, rename } from "node:fs/promises";
import { join } from "node:path";

export function safeFileName(title: string) {
  let name = title.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/g, "").trim() || "笔记";
  name = Array.from(name).slice(0, 60).join("");
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)) name = "_" + name;
  return name;
}

export async function writePages(parent: string, title: string, pages: Blob[]): Promise<string> {
  const name = safeFileName(title);
  let target: string;
  for (let n = 1; ; n++) {
    target = join(parent, n === 1 ? name : name + " (" + n + ")");
    try { await mkdir(target); break; }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; }
  }
  const files: string[] = [];
  try {
    for (const [i, blob] of pages.entries()) {
      const path = join(target, String(i + 1).padStart(Math.max(3, String(pages.length).length), "0") + ".png");
      files.push(path);
      await writeFile(path, Buffer.from(await blob.arrayBuffer()), { flag: "wx" });
    }
    return target;
  } catch (error) {
    await Promise.allSettled(files.map(file => unlink(file)));
    await rmdir(target).catch(() => {});
    throw error;
  }
}

export interface WrittenArticlePackage {
  folder: string;
  markdownFile: string;
  attachmentsDir: string;
}

export async function writeArticlePackage(
  parent: string,
  title: string,
  markdown: string,
  attachments: { fileName: string; data: Uint8Array }[],
  attachmentsFolder = "Attachments",
): Promise<WrittenArticlePackage> {
  const name = safeFileName(title);
  let target: string;
  for (let n = 1; ; n++) {
    target = join(parent, n === 1 ? name : name + " (" + n + ")");
    try { await mkdir(target); break; }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; }
  }
  const files: string[] = [];
  const attachmentsDir = join(target, attachmentsFolder);
  let createdAttachmentsDir = false;
  try {
    const markdownFile = join(target, name + ".md");
    files.push(markdownFile);
    await writeFile(markdownFile, new TextEncoder().encode(markdown), { flag: "wx" });
    await mkdir(attachmentsDir);
    createdAttachmentsDir = true;
    for (const attachment of attachments) {
      const path = join(attachmentsDir, attachment.fileName);
      files.push(path);
      await writeFile(path, attachment.data, { flag: "wx" });
    }
    return { folder: target, markdownFile, attachmentsDir };
  } catch (error) {
    await Promise.allSettled(files.map(file => unlink(file)));
    if (createdAttachmentsDir) await rmdir(attachmentsDir).catch(() => {});
    await rmdir(target).catch(() => {});
    throw error;
  }
}

export async function saveFile(path: string, blob: Blob) {
  const temp = path + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temp, new Uint8Array(await blob.arrayBuffer()), {flag: "wx"});
    await rename(temp, path);
  } finally { await unlink(temp).catch(() => {}); }
}
