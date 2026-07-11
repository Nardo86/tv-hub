const CHECK_MS = 15000;

// Server-side idle tracking: the TV has no local input, so "activity" is
// any command coming from a remote. A playing video postpones the
// screensaver (nobody presses buttons during a 2h movie).
export class IdleEngine {
  #tv;
  #timeoutMs;
  #screensaverUrl;
  #homeUrl;
  #getCurrent;
  #onChange;
  #last = Date.now();
  #active = false;
  #saved = null;

  constructor({ tv, timeoutMinutes, screensaverUrl, homeUrl, getCurrent, onChange }) {
    this.#tv = tv;
    this.#timeoutMs = Math.max(0, Number(timeoutMinutes) || 0) * 60000;
    this.#screensaverUrl = screensaverUrl; // () => url
    this.#homeUrl = homeUrl; // () => url
    this.#getCurrent = getCurrent; // () => { url, userAgent }
    this.#onChange = onChange;
  }

  get active() {
    return this.#active;
  }

  touch() {
    this.#last = Date.now();
  }

  // The server navigated somewhere on purpose: the screensaver is no longer
  // in charge and there is nothing to restore.
  notifyNavigation() {
    this.#active = false;
    this.#saved = null;
  }

  // URL changed underneath us (e.g. a site redirected): if we thought the
  // screensaver was showing but it is not, drop the flag.
  onUrlChange(url) {
    if (this.#active && url && !url.startsWith(this.#screensaverUrl())) {
      this.notifyNavigation();
    }
  }

  async wake() {
    if (!this.#active) return;
    const saved = this.#saved;
    this.#active = false;
    this.#saved = null;
    this.touch();
    if (saved?.url) {
      await this.#tv.navigate(saved.url, { userAgent: saved.userAgent });
    } else {
      await this.#tv.navigate(this.#homeUrl());
    }
    this.#onChange?.();
  }

  start() {
    if (!this.#timeoutMs) return;
    setInterval(() => this.#check().catch(() => {}), CHECK_MS).unref?.();
  }

  async #check() {
    if (this.#active || !this.#tv.connected) return;
    if (Date.now() - this.#last < this.#timeoutMs) return;

    const current = this.#getCurrent();
    // Already on the screensaver (opened by hand via the Foto tile).
    if (current?.url && current.url.startsWith(this.#screensaverUrl())) {
      this.touch();
      return;
    }
    if (await this.#tv.isVideoPlaying().catch(() => false)) {
      this.touch();
      return;
    }
    this.#saved = current?.url ? current : null;
    this.#active = true;
    await this.#tv.navigate(this.#screensaverUrl());
    this.#onChange?.();
  }
}
