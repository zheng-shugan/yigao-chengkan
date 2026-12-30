import { App, requestUrl, TFile } from "obsidian";

export function resolvePicture(app: App, file: TFile, source: string) {
  let path = source;
  try { path = decodeURIComponent(path); } catch { /* Literal percent in a vault filename. */ }
  return app.metadataCache.getFirstLinkpathDest(path, file.path);
}

export async function readPicture(app: App, file: TFile, source: string) {
  let bytes: ArrayBuffer;
  let type = "";
  if (/^https?:\/\//i.test(source)) {
    const response = await requestUrl(source);
    bytes = response.arrayBuffer;
    type = response.headers["content-type"]?.split(";")[0] || "";
  } else {
    const attachment = resolvePicture(app, file, source);
    if (!attachment) throw new Error("找不到本地附件");
    bytes = await app.vault.readBinary(attachment);
    type = attachment.extension.toLowerCase() === "svg" ? "image/svg+xml" : "";
  }
  return new Blob([bytes], { type });
}
