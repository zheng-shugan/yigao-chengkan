import type { App, TFile } from "obsidian";
import type { PreparedPicture } from "./layout";
import { resolvePicture } from "./pictures";

const pngBudget = 96 * 1024 * 1024;
const idleLifetime = 2 * 60_000;

export interface BodyImages {
  blobs: Blob[];
  layoutHeight?: number;
}

// One snapshot of the editor. A cover is independently editable and is never
// part of a cached body. Object URLs belong to the active modal, not the cache.
export class PreviewData {
  readonly pictures = new Map<string, PreparedPicture>();
  private readonly results = new Map<string, BodyImages>();
  private bytes = 0;

  get(key: string) {
    const hit = this.results.get(key);
    if (hit) {
      this.results.delete(key);
      this.results.set(key, hit);
    }
    return hit;
  }

  put(key: string, result: BodyImages) {
    const { blobs } = result;
    const previous = this.results.get(key);
    if (previous) this.drop(key, previous);
    const size = blobs.reduce((total, blob) => total + blob.size, 0);
    if (!size || size > pngBudget) return;
    while (this.bytes + size > pngBudget) {
      const oldest = this.results.keys().next().value!;
      this.drop(oldest, this.results.get(oldest)!);
    }
    this.results.set(key, result);
    this.bytes += size;
  }

  private drop(key: string, result: BodyImages) {
    this.results.delete(key);
    for (const blob of result.blobs) this.bytes -= blob.size;
  }

  clearResults() {
    this.results.clear();
    this.bytes = 0;
  }

  dispose() {
    for (const picture of this.pictures.values()) {
      if (picture instanceof HTMLCanvasElement) picture.width = picture.height = 0;
    }
    this.pictures.clear();
    this.clearResults();
  }
}

// Only local attachments with known revisions qualify for cross-window reuse.
// Resolve links again: two vault files may have the same basename.
export function revision(app: App, file: TFile, sources: Set<string>) {
  const entries = [];
  for (const source of sources) {
    if (/^https?:\/\//i.test(source)) return;
    const attachment = resolvePicture(app, file, source);
    if (!attachment?.stat) return;
    const { mtime, ctime, size } = attachment.stat;
    if (!Number.isFinite(mtime) || !Number.isFinite(size)) return;
    entries.push([source, attachment.path, mtime, ctime, size]);
  }
  return JSON.stringify([file.path, file.basename, entries]);
}

export class RecentPreview {
  generation = 0;

  invalidate() {
    this.generation++;
    this.clear();
  }

  private last?: { source: string; revision: string; data: PreviewData };
  private timer?: number;

  // Move ownership to the new window, never share mutable canvases between modals.
  take(source: string, revision?: string) {
    const last = this.last;
    if (last && last.revision === revision) {
      if (last.source !== source) last.data.clearResults();
      this.last = undefined;
      window.clearTimeout(this.timer);
      return last.data;
    }
    this.clear();
    return new PreviewData();
  }

  save(source: string, revision: string, data: PreviewData) {
    this.clear();
    this.last = { source, revision, data };
    this.timer = window.setTimeout(() => this.clear(), idleLifetime);
  }

  private clear() {
    window.clearTimeout(this.timer);
    this.last?.data.dispose();
    this.last = undefined;
  }
}
