import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

import { loadConfig, loadState, saveState } from './config.js';
import { setLanguage, t } from './i18n.js';
import { TvBrowser } from './cdp.js';
import { KEY_DEFS, backKeyFor } from './keys.js';
import { createCarousels } from './sources/index.js';
import { IdleEngine } from './idle.js';
import { qrSvg } from './qr.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(__dirname, '../web');

const cfg = loadConfig();
setLanguage(cfg.language === 'auto' ? 'en' : cfg.language);
const PORT = cfg.server.port;
// The kiosk browser runs on the same machine: this is how *it* reaches us.
const LOCAL_BASE = `http://127.0.0.1:${PORT}`;

const log = (msg) => console.log(`[tv-hub] ${msg}`);

const tv = new TvBrowser(cfg.cdp);
const carousels = createCarousels(cfg);

let currentTile = null; // tile of the last server-driven navigation
let lastUrl = null;

// ---------------------------------------------------------------- profiles
// Each profile maps to a browser --profile-directory (separate cookies and
// logins). No profiles configured = single-user, browser default profile.

const HAS_PROFILES = cfg.profiles.length > 0;

let activeProfile = (() => {
  if (!HAS_PROFILES) return null;
  const saved = loadState().activeProfile;
  const found = cfg.profiles.find((p) => p.name === saved);
  return (found || cfg.profiles[0]).name;
})();

function activeProfileDef() {
  return HAS_PROFILES ? cfg.profiles.find((p) => p.name === activeProfile) : null;
}

function activeTiles() {
  const p = activeProfileDef();
  return p?.tiles?.length ? p.tiles : cfg.tiles;
}

function activeCarousel() {
  return carousels.for(activeProfile);
}

// The browser profile directory the run script must launch with. "Default"
// (no profiles) is Chromium's own default dir — existing logins stay there.
function profileDirectory() {
  if (!HAS_PROFILES) return 'Default';
  const p = activeProfileDef();
  if (p.directory) return p.directory;
  return `Profile-${p.name.replace(/[^A-Za-z0-9_-]/g, '_')}`;
}

async function switchProfile(name) {
  if (!HAS_PROFILES) throw httpError(400, t('noProfiles'));
  const p = cfg.profiles.find((x) => x.name === name);
  if (!p) throw httpError(404, `${t('unknownProfile')}: ${name}`);
  if (p.name === activeProfile) return;
  activeProfile = p.name;
  saveState({ ...loadState(), activeProfile: p.name });
  currentTile = null;
  idle.notifyNavigation();
  idle.touch();
  broadcastState();
  log(`profilo attivo: ${p.name} — riavvio il kiosk`);
  try {
    // systemd relaunches the kiosk; the run script asks us for the profile
    await tv.closeBrowser();
  } catch {
    /* kiosk giù: il prossimo avvio leggerà comunque il profilo giusto */
  }
}

const idle = new IdleEngine({
  tv,
  timeoutMinutes: cfg.idle.timeoutMinutes,
  screensaverUrl: () => cfg.screensaver.url || `${LOCAL_BASE}/screensaver`,
  homeUrl: () => `${LOCAL_BASE}/`,
  getCurrent: () => ({ url: lastUrl, userAgent: currentTile?.userAgent }),
  onChange: () => broadcastState(),
});

// ---------------------------------------------------------------- commands

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

async function openTile(name) {
  const tile = activeTiles().find((x) => x.name === name);
  if (!tile) throw httpError(404, `${t('unknownTile')}: ${name}`);
  await tv.navigate(tile.url, { userAgent: tile.userAgent });
  currentTile = tile;
  lastUrl = tile.url;
  idle.notifyNavigation();
  idle.touch();
  broadcastState();
}

// Shared YouTube links open in the TV UI so the leanback player (and the
// phone pairing) is used instead of the desktop site.
function rewriteYouTube(raw) {
  try {
    const u = new URL(raw);
    let vid = null;
    if (u.hostname === 'youtu.be') vid = u.pathname.slice(1).split('/')[0];
    else if (u.hostname.endsWith('youtube.com')) {
      if (u.pathname === '/watch') vid = u.searchParams.get('v');
      else if (u.pathname.startsWith('/shorts/')) vid = u.pathname.split('/')[2];
      else if (u.pathname.startsWith('/live/')) vid = u.pathname.split('/')[2];
    }
    return vid ? `https://www.youtube.com/tv#/watch?v=${vid}` : null;
  } catch {
    return null;
  }
}

function youTubeTile() {
  return activeTiles().find((t) => {
    try {
      const u = new URL(t.url);
      return u.hostname.endsWith('youtube.com') && u.pathname === '/tv';
    } catch {
      return false;
    }
  });
}

async function openUrl(raw) {
  let target = String(raw || '').trim();
  if (!target) throw httpError(400, t('missingUrl'));
  // brave:// e chrome:// servono per pagine interne (es. il toggle Widevine)
  if (!/^(https?|chrome|brave):\/\//i.test(target)) target = `https://${target}`;

  const yt = rewriteYouTube(target);
  if (yt) {
    const tile = youTubeTile();
    await tv.navigate(yt, { userAgent: tile?.userAgent });
    currentTile = tile || null;
    lastUrl = yt;
  } else {
    const tile = activeTiles().find((t) => target.startsWith(t.url)) || null;
    await tv.navigate(target, { userAgent: tile?.userAgent });
    currentTile = tile;
    lastUrl = target;
  }
  idle.notifyNavigation();
  idle.touch();
  broadcastState();
}

async function goHome() {
  await tv.navigate(`${LOCAL_BASE}/`);
  currentTile = null;
  lastUrl = `${LOCAL_BASE}/`;
  idle.notifyNavigation();
  idle.touch();
  broadcastState();
}

async function pressKey(name) {
  // While the screensaver is up, the first key only wakes the TV.
  if (idle.active) return idle.wake();
  const def = name === 'back' ? backKeyFor(currentTile) : KEY_DEFS[name];
  if (!def) throw httpError(400, `${t('unknownKey')}: ${name}`);
  await tv.sendKey(def);
  idle.touch();
}

// Virtual pointer: the phone trackpad sends relative deltas; the server
// owns the absolute position, clamped to the kiosk viewport.
const cursor = { x: 960, y: 540 };

async function handleMouse(msg) {
  if (idle.active) return idle.wake();
  const vp = tv.viewport;
  switch (msg.action) {
    case 'move':
      cursor.x = Math.max(0, Math.min(vp.w - 1, cursor.x + (Number(msg.dx) || 0)));
      cursor.y = Math.max(0, Math.min(vp.h - 1, cursor.y + (Number(msg.dy) || 0)));
      await tv.mouseMove(cursor.x, cursor.y);
      break;
    case 'click':
      await tv.mouseClick(cursor.x, cursor.y);
      break;
    case 'scroll':
      await tv.mouseWheel(cursor.x, cursor.y, Number(msg.dy) || 0);
      break;
    default:
      throw httpError(400, `${t('unknownMouse')}: ${msg.action}`);
  }
  idle.touch();
}

// Media controls drive the page's <video> element directly — the same
// gesture works on YouTube, Emby and Netflix regardless of their own
// keyboard shortcuts. Volume here is the player's software volume; the
// TV remote still owns the real output volume.
const MEDIA_JS = {
  playpause: 'v.paused ? v.play() : v.pause()',
  back: 'v.currentTime = Math.max(0, v.currentTime - 10)',
  forward: 'v.currentTime += 10',
  volup: 'v.muted = false; v.volume = Math.min(1, Math.round((v.volume + 0.1) * 10) / 10)',
  voldown: 'v.volume = Math.max(0, Math.round((v.volume - 0.1) * 10) / 10)',
  mute: 'v.muted = !v.muted',
};

async function mediaCommand(action) {
  if (idle.active) return idle.wake();
  const body = MEDIA_JS[action];
  if (!body) throw httpError(400, `${t('unknownCommand')}: media/${action}`);
  const outcome = await tv.evaluate(`(() => {
    const vids = [...document.querySelectorAll('video')];
    const v = vids.find((x) => !x.paused && !x.ended) || vids[0];
    if (!v) return 'novideo';
    ${body};
    return 'ok';
  })()`);
  idle.touch();
  if (outcome === 'novideo') throw httpError(409, t('noVideo'));
}

async function typeText(text) {
  const t = String(text ?? '');
  if (!t) return;
  if (idle.active) await idle.wake();
  await tv.insertText(t);
  idle.touch();
}

async function handleCommand(msg) {
  switch (msg?.type) {
    case 'key':
      return pressKey(msg.key);
    case 'open':
      return msg.tile != null ? openTile(msg.tile) : openUrl(msg.url);
    case 'home':
      return goHome();
    case 'text':
      return typeText(msg.text);
    case 'mouse':
      return handleMouse(msg);
    case 'media':
      return mediaCommand(msg.action);
    case 'profile':
      return switchProfile(msg.name);
    default:
      throw httpError(400, `${t('unknownCommand')}: ${msg?.type}`);
  }
}

// ------------------------------------------------------------------- state

function lanIp() {
  if (cfg.server.lanHost) return cfg.server.lanHost;
  const all = Object.values(os.networkInterfaces()).flat().filter(Boolean);
  const v4 = all.filter((i) => i.family === 'IPv4' && !i.internal);
  const pick =
    v4.find((i) => i.address.startsWith('192.168.')) ||
    v4.find((i) => i.address.startsWith('10.')) ||
    v4.find((i) => !/^172\.(1[6-9]|2\d|3[01])\./.test(i.address)) ||
    v4[0];
  return pick?.address || '127.0.0.1';
}

function remoteUrl() {
  return `http://${lanIp()}:${PORT}/remote`;
}

function stateSnapshot() {
  return {
    type: 'state',
    tvConnected: tv.connected,
    url: lastUrl,
    tile: currentTile?.name ?? null,
    screensaver: idle.active,
    profile: activeProfile,
  };
}

let wss = null;
function broadcastState() {
  if (!wss) return;
  const data = JSON.stringify(stateSnapshot());
  for (const c of wss.clients) {
    if (c.readyState === WebSocket.OPEN) c.send(data);
  }
}

tv.on('connected', async () => {
  log('kiosk collegato (CDP)');
  try {
    const url = await tv.currentUrl();
    lastUrl = url;
    // Chromium may have started before us and be stuck on an error page.
    if (!url || url === 'about:blank' || url.startsWith('chrome-error://')) {
      await goHome();
    }
  } catch (err) {
    log(`post-attach: ${err.message}`);
  }
  broadcastState();
});
tv.on('disconnected', () => {
  log('kiosk scollegato, riprovo…');
  broadcastState();
});
// popup adopted by the single-window policy: reopen its URL in the main
// page so the right per-site user agent gets applied too
tv.on('popup', (url) => {
  log(`popup adottato: ${url}`);
  openUrl(url).catch((err) => log(`popup: ${err.message}`));
});
tv.start();
idle.start();

// Keep lastUrl in sync with in-site navigation the server didn't drive,
// and the pointer clamp in sync with the real window size.
setInterval(async () => {
  if (!tv.connected) return;
  try {
    await tv.refreshViewport();
    const url = await tv.currentUrl();
    if (url && url !== lastUrl) {
      lastUrl = url;
      idle.onUrlChange(url);
      broadcastState();
    }
  } catch {
    /* transient CDP hiccup: the reconnect machine handles real drops */
  }
}, 5000).unref?.();

// -------------------------------------------------------------------- http

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

const PAGE_ROUTES = {
  '/': 'launcher/index.html',
  '/remote': 'remote/index.html',
  '/screensaver': 'screensaver/index.html',
};

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

function serveStatic(pathname, res) {
  const rel = PAGE_ROUTES[pathname] ?? pathname.replace(/^\/+/, '');
  const file = path.resolve(WEB_ROOT, rel);
  if (!file.startsWith(WEB_ROOT + path.sep)) return sendJson(res, 404, { error: 'not found' });
  fs.readFile(file, (err, data) => {
    if (err) return sendJson(res, 404, { error: 'not found' });
    res.writeHead(200, {
      'content-type': MIME[path.extname(file)] || 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(data);
  });
}

function publicConfig() {
  return {
    tiles: activeTiles().map(({ name, sub, color, icon, url }) => ({ name, sub, color, icon, url })),
    profiles: cfg.profiles.map(({ name, icon, color }) => ({ name, icon, color })),
    activeProfile,
    language: cfg.language,
    remoteUrl: remoteUrl(),
    remoteQr: qrSvg(remoteUrl()),
    carouselConfigured: activeCarousel().configured,
    screensaver: { intervalSeconds: cfg.screensaver.intervalSeconds },
  };
}

async function serveCarousel(res) {
  const img = await activeCarousel().randomImage();
  if (!img) return sendJson(res, 404, { error: t('noPhotoSource') });
  res.writeHead(200, {
    'content-type': img.contentType,
    'cache-control': 'no-store',
  });
  img.stream.pipe(res);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 65536) reject(httpError(413, 'body troppo grande'));
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(httpError(400, 'JSON non valido'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, LOCAL_BASE);
    const p = u.pathname;

    if (req.method === 'GET') {
      if (p === '/healthz') return sendJson(res, 200, { ok: true, tvConnected: tv.connected });
      // plain text: consumed by host/tv-kiosk-run.sh before launching
      if (p === '/api/active-profile') {
        res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
        return res.end(profileDirectory());
      }
      if (p === '/api/state')
        return sendJson(res, 200, { ...stateSnapshot(), remoteUrl: remoteUrl() });
      if (p === '/api/config') return sendJson(res, 200, publicConfig());
      if (p === '/carousel/image') return serveCarousel(res);
      // Web Share Target (needs the PWA installed over HTTPS, wired for M2):
      // the Android share sheet sends url/text as query params.
      if (p === '/share') {
        const shared = u.searchParams.get('url') || u.searchParams.get('text') || '';
        const m = shared.match(/https?:\/\/\S+/);
        if (m) await openUrl(m[0]);
        res.writeHead(303, { location: '/remote' });
        return res.end();
      }
      return serveStatic(p, res);
    }

    if (req.method === 'POST' && p.startsWith('/api/')) {
      const body = await readJson(req);
      const type = p.slice('/api/'.length);
      const msg = type === 'command' ? body : { type, ...body };
      await handleCommand(msg);
      return sendJson(res, 200, { ok: true, ...stateSnapshot() });
    }

    sendJson(res, 405, { error: 'method not allowed' });
  } catch (err) {
    const code = err.statusCode || 500;
    if (code >= 500) log(`errore: ${err.stack || err}`);
    sendJson(res, code, { error: err.message });
  }
});

wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ ...stateSnapshot(), remoteUrl: remoteUrl() }));
  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    try {
      await handleCommand(msg);
    } catch (err) {
      ws.send(JSON.stringify({ type: 'error', error: err.message }));
    }
  });
});

server.listen(PORT, () => log(`in ascolto su :${PORT} — telecomando: ${remoteUrl()}`));
