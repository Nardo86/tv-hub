import { Readable } from 'node:stream';

const REFRESH_MS = 6 * 3600 * 1000;

// Thin proxy over the Immich REST API (v3): the API key stays server-side
// and the kiosk fetches images same-origin, so no CORS and no credentials
// in the browser profile.
export class ImmichSource {
  #cfg;
  #assetIds = [];
  #fetchedAt = 0;
  #albumId = null;

  constructor(cfg) {
    this.#cfg = cfg || {};
  }

  get configured() {
    return Boolean(
      this.#cfg.url && this.#cfg.apiKey && (this.#cfg.albumId || this.#cfg.albumName)
    );
  }

  #headers() {
    return { 'x-api-key': this.#cfg.apiKey, accept: 'application/json' };
  }

  // The album can be given by id or, friendlier, by name (resolved once).
  async #resolveAlbumId() {
    if (this.#albumId) return this.#albumId;
    if (this.#cfg.albumId) {
      this.#albumId = this.#cfg.albumId;
      return this.#albumId;
    }
    const base = this.#cfg.url.replace(/\/+$/, '');
    const res = await fetch(`${base}/api/albums`, { headers: this.#headers() });
    if (!res.ok) throw new Error(`immich albums: HTTP ${res.status}`);
    const albums = await res.json();
    const wanted = String(this.#cfg.albumName).toLowerCase();
    const found = albums.find((a) => a.albumName?.toLowerCase() === wanted);
    if (!found) {
      throw new Error(
        `immich: album "${this.#cfg.albumName}" non trovato (disponibili: ${albums
          .map((a) => a.albumName)
          .join(', ')})`
      );
    }
    this.#albumId = found.id;
    return this.#albumId;
  }

  async #refresh() {
    if (this.#assetIds.length && Date.now() - this.#fetchedAt < REFRESH_MS) return;
    const base = this.#cfg.url.replace(/\/+$/, '');
    const albumId = await this.#resolveAlbumId();
    const res = await fetch(`${base}/api/albums/${albumId}`, {
      headers: this.#headers(),
    });
    if (!res.ok) throw new Error(`immich album: HTTP ${res.status}`);
    const album = await res.json();
    this.#assetIds = (album.assets || [])
      .filter((a) => a.type === 'IMAGE')
      .map((a) => a.id);
    this.#fetchedAt = Date.now();
  }

  // Returns { stream, contentType } for a random album image (preview
  // size), or null when unconfigured / album empty.
  async randomImage() {
    if (!this.configured) return null;
    await this.#refresh();
    if (!this.#assetIds.length) return null;
    const id = this.#assetIds[Math.floor(Math.random() * this.#assetIds.length)];
    const base = this.#cfg.url.replace(/\/+$/, '');
    const res = await fetch(`${base}/api/assets/${id}/thumbnail?size=preview`, {
      headers: { 'x-api-key': this.#cfg.apiKey },
    });
    if (!res.ok) return null;
    return {
      stream: Readable.fromWeb(res.body),
      contentType: res.headers.get('content-type') || 'image/jpeg',
    };
  }
}
