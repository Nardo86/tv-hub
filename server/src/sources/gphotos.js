import { Readable } from 'node:stream';

const REFRESH_MS = 6 * 3600 * 1000;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

// Google Photos via a PUBLIC shared-album link (https://photos.app.goo.gl/…).
// The Library API stopped allowing third-party reads of user albums in
// March 2025, so scraping the share page's embedded data is the only
// key-less path left. EXPERIMENTAL: Google can change the page markup.
export class GPhotosSource {
  #cfg;
  #urls = [];
  #fetchedAt = 0;

  constructor(cfg) {
    this.#cfg = cfg || {};
  }

  get configured() {
    return Boolean(this.#cfg.sharedAlbumUrl);
  }

  async #refresh() {
    if (this.#urls.length && Date.now() - this.#fetchedAt < REFRESH_MS) return;
    const res = await fetch(this.#cfg.sharedAlbumUrl, {
      headers: { 'user-agent': UA, cookie: 'CONSENT=YES+cb' },
    });
    if (!res.ok) throw new Error(`gphotos: HTTP ${res.status} sul link condiviso`);
    const html = await res.text();
    // Photo base URLs live in the embedded AF_initDataCallback JSON.
    // Avatars use the /a/ path — excluded. Strip any =w…-h… size suffix.
    const found = new Set();
    for (const m of html.matchAll(/https:\/\/lh3\.googleusercontent\.com\/[a-zA-Z0-9\-_/]+/g)) {
      const url = m[0].split('=')[0];
      if (!url.includes('/a/') && url.length > 60) found.add(url);
    }
    if (!found.size) {
      throw new Error(
        'gphotos: nessuna foto trovata nel link condiviso (markup cambiato o link non pubblico?)'
      );
    }
    this.#urls = [...found];
    this.#fetchedAt = Date.now();
  }

  async randomImage() {
    if (!this.configured) return null;
    await this.#refresh();
    if (!this.#urls.length) return null;
    const base = this.#urls[Math.floor(Math.random() * this.#urls.length)];
    const res = await fetch(`${base}=w1920-h1080`, { headers: { 'user-agent': UA } });
    if (!res.ok) return null;
    return {
      stream: Readable.fromWeb(res.body),
      contentType: res.headers.get('content-type') || 'image/jpeg',
    };
  }
}
