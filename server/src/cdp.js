import { EventEmitter } from 'node:events';
import CDP from 'chrome-remote-interface';

import { t } from './i18n.js';

const POLL_MS = 2000;

// Empty client-hint metadata: sites like YouTube check Sec-CH-UA and would
// otherwise see the real Chromium brand despite the spoofed UA string.
const TV_UA_METADATA = {
  brands: [],
  fullVersionList: [],
  platform: '',
  platformVersion: '',
  architecture: '',
  model: '',
  mobile: false,
};

function offline() {
  return Object.assign(new Error(t('kioskOffline')), { statusCode: 503 });
}

// Injected into every document: CDP mouse events fire regular DOM
// mousemove listeners, so the page draws its own pointer (there is no
// native cursor to show — no physical pointer device is attached).
const CURSOR_SCRIPT = `(() => {
  if (window.__tvhubCursor) return;
  window.__tvhubCursor = true;
  let el = null, hideTimer = null;
  function ensure() {
    if (!el) {
      el = document.createElement('div');
      el.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;' +
        'pointer-events:none;display:none;width:22px;height:22px;';
      el.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22">' +
        '<path d="M4 2 L4 19 L8.5 15.5 L11.5 22 L14.5 20.5 L11.5 14 L17 14 Z"' +
        ' fill="#fff" stroke="#000" stroke-width="1.5"/></svg>';
    }
    const parent = document.fullscreenElement || document.documentElement;
    if (el.parentNode !== parent) parent.appendChild(el);
    return el;
  }
  document.addEventListener('mousemove', (e) => {
    const c = ensure();
    c.style.left = e.clientX + 'px';
    c.style.top = e.clientY + 'px';
    c.style.display = 'block';
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { c.style.display = 'none'; }, 3000);
  }, true);
})();`;

// Attach/reconnect state machine around the kiosk Chromium's single page
// target. Chromium may restart at any time (systemd Restart=always): on
// disconnect we fall back to polling /json/list until a page reappears.
export class TvBrowser extends EventEmitter {
  #host;
  #port;
  #client = null;
  #defaultUA = null;
  #pollTimer = null;
  #stopped = false;
  #viewport = { w: 1920, h: 1080 };

  constructor({ host = '127.0.0.1', port = 9222 } = {}) {
    super();
    this.#host = host;
    this.#port = port;
  }

  get connected() {
    return this.#client !== null;
  }

  start() {
    this.#schedule(0);
  }

  stop() {
    this.#stopped = true;
    clearTimeout(this.#pollTimer);
    this.#client?.close().catch(() => {});
    this.#client = null;
  }

  #schedule(ms = POLL_MS) {
    if (this.#stopped) return;
    clearTimeout(this.#pollTimer);
    this.#pollTimer = setTimeout(() => this.#tryAttach(), ms);
  }

  async #tryAttach() {
    try {
      const targets = await CDP.List({ host: this.#host, port: this.#port });
      const page = targets.find(
        (t) => t.type === 'page' && !t.url.startsWith('devtools://')
      );
      if (!page) return this.#schedule();

      const client = await CDP({ host: this.#host, port: this.#port, target: page });
      client.on('disconnect', () => {
        if (this.#client === client) {
          this.#client = null;
          this.emit('disconnected');
          this.#schedule();
        }
      });
      await client.Page.enable();
      await client.Runtime.enable();
      const version = await client.Browser.getVersion();
      this.#defaultUA = version.userAgent;
      // virtual cursor: auto-inject on future documents + current one
      await client.Page.addScriptToEvaluateOnNewDocument({ source: CURSOR_SCRIPT });
      await client.Runtime.evaluate({ expression: CURSOR_SCRIPT }).catch(() => {});
      this.#client = client;
      await this.refreshViewport();

      // Single-window policy: under cage a popup window shrinks/steals the
      // screen and the remote keeps driving the (now tiny) main window.
      // Adopt the popup's URL into the main page and close the extra.
      await client.Target.setDiscoverTargets({ discover: true });
      client.on('Target.targetCreated', ({ targetInfo }) => {
        if (targetInfo.type !== 'page') return;
        if (targetInfo.targetId === page.id) return;
        if (targetInfo.url.startsWith('devtools://')) return;
        // give the popup a moment to land on its real URL
        setTimeout(() => this.#adoptPopup(targetInfo.targetId), 800);
      });
      // heal pre-existing extras (e.g. a popup opened before a restart)
      for (const extra of targets) {
        if (extra.type === 'page' && extra.id !== page.id && !extra.url.startsWith('devtools://')) {
          setTimeout(() => this.#adoptPopup(extra.id), 800);
        }
      }

      this.emit('connected');
    } catch {
      this.#schedule();
    }
  }

  #mustClient() {
    if (!this.#client) throw offline();
    return this.#client;
  }

  // Navigate applying the per-site UA before the load; passing no userAgent
  // re-applies the browser's real UA (there is no "clear override" in CDP).
  async navigate(url, { userAgent = null } = {}) {
    const c = this.#mustClient();
    const override = { userAgent: userAgent || this.#defaultUA };
    if (userAgent) override.userAgentMetadata = TV_UA_METADATA;
    await c.Emulation.setUserAgentOverride(override);
    await c.Page.navigate({ url });
  }

  async currentUrl() {
    const c = this.#client;
    if (!c) return null;
    const { currentIndex, entries } = await c.Page.getNavigationHistory();
    return entries[currentIndex]?.url ?? null;
  }

  async sendKey(def) {
    const c = this.#mustClient();
    const base = {
      key: def.key,
      code: def.code,
      windowsVirtualKeyCode: def.keyCode,
      nativeVirtualKeyCode: def.keyCode,
    };
    if (def.text) {
      await c.Input.dispatchKeyEvent({ type: 'keyDown', text: def.text, ...base });
    } else {
      await c.Input.dispatchKeyEvent({ type: 'rawKeyDown', ...base });
    }
    await c.Input.dispatchKeyEvent({ type: 'keyUp', ...base });
  }

  async insertText(text) {
    const c = this.#mustClient();
    await c.Input.insertText({ text });
  }

  get viewport() {
    return this.#viewport;
  }

  // The window can be resized under us (popup tiling, mode changes):
  // re-read the real layout viewport; ignore degenerate transient sizes.
  async refreshViewport() {
    const c = this.#client;
    if (!c) return;
    try {
      const { cssLayoutViewport } = await c.Page.getLayoutMetrics();
      const w = cssLayoutViewport?.clientWidth;
      const h = cssLayoutViewport?.clientHeight;
      if (w >= 320 && h >= 240) this.#viewport = { w, h };
    } catch {
      /* transient CDP hiccup */
    }
  }

  async #adoptPopup(id) {
    try {
      const targets = await CDP.List({ host: this.#host, port: this.#port });
      const popup = targets.find((x) => x.id === id && x.type === 'page');
      if (!popup) return;
      const url =
        popup.url && !popup.url.startsWith('about:') && !popup.url.startsWith('chrome')
          ? popup.url
          : null;
      await CDP.Close({ host: this.#host, port: this.#port, id });
      if (url) this.emit('popup', url);
      await this.refreshViewport();
    } catch {
      /* popup already gone */
    }
  }

  async mouseMove(x, y) {
    const c = this.#mustClient();
    await c.Input.dispatchMouseEvent({ type: 'mouseMoved', x, y });
  }

  async mouseClick(x, y) {
    const c = this.#mustClient();
    const base = { x, y, button: 'left', clickCount: 1 };
    await c.Input.dispatchMouseEvent({ type: 'mousePressed', ...base });
    await c.Input.dispatchMouseEvent({ type: 'mouseReleased', ...base });
  }

  async mouseWheel(x, y, deltaY) {
    const c = this.#mustClient();
    await c.Input.dispatchMouseEvent({ type: 'mouseWheel', x, y, deltaX: 0, deltaY });
  }

  // Profile switch: the browser cannot change --profile-directory while
  // running, so we close it and let systemd relaunch it (the run script
  // asks the server which profile to load).
  async closeBrowser() {
    const c = this.#mustClient();
    await c.Browser.close();
  }

  async evaluate(expression) {
    const c = this.#mustClient();
    const { result, exceptionDetails } = await c.Runtime.evaluate({
      expression,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.text || 'evaluate failed');
    return result?.value;
  }

  async isVideoPlaying() {
    const c = this.#client;
    if (!c) return false;
    const { result } = await c.Runtime.evaluate({
      expression:
        "[...document.querySelectorAll('video')].some(v => !v.paused && !v.ended && v.readyState > 2)",
      returnByValue: true,
    });
    return result?.value === true;
  }
}
