import fs from 'node:fs';
import path from 'node:path';

const REFRESH_MS = 6 * 3600 * 1000;

const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
};

// Local directory of images (bind-mount it into the container). The
// universal escape hatch: anything that can sync photos to disk —
// Syncthing, rclone, a NAS export — becomes a carousel source.
export class FolderSource {
  #cfg;
  #files = [];
  #fetchedAt = 0;

  constructor(cfg) {
    this.#cfg = cfg || {};
  }

  get configured() {
    return Boolean(this.#cfg.path);
  }

  async #refresh() {
    if (this.#files.length && Date.now() - this.#fetchedAt < REFRESH_MS) return;
    const root = this.#cfg.path;
    const entries = await fs.promises.readdir(root, { recursive: true });
    this.#files = entries.filter((f) => MIME[path.extname(f).toLowerCase()]);
    this.#fetchedAt = Date.now();
  }

  async randomImage() {
    if (!this.configured) return null;
    await this.#refresh();
    if (!this.#files.length) return null;
    const rel = this.#files[Math.floor(Math.random() * this.#files.length)];
    const file = path.join(this.#cfg.path, rel);
    return {
      stream: fs.createReadStream(file),
      contentType: MIME[path.extname(file).toLowerCase()],
    };
  }
}
