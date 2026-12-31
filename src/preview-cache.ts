import type { PreparedPicture } from "./layout";

const pngBudget = 96 * 1024 * 1024;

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

  dispose() {
    for (const picture of this.pictures.values()) {
      if (picture instanceof HTMLCanvasElement) {
        picture.width = picture.height = 0;
      } else {
        URL.revokeObjectURL(picture.src);
        picture.removeAttribute("src");
      }
    }
    this.pictures.clear();
    this.results.clear();
    this.bytes = 0;
  }
}
