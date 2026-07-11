import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

export const CONFIG_PATH =
  process.env.CONFIG_PATH || path.resolve(process.cwd(), 'config/config.yaml');

const DEFAULTS = {
  language: 'auto', // auto = per-device browser language; or en|it|es|de|fr|pt
  server: { port: 8077 },
  cdp: { host: '127.0.0.1', port: 9222 },
  tiles: [],
  profiles: [],
  idle: { timeoutMinutes: 10 },
  screensaver: { url: '', intervalSeconds: 12, source: 'immich' },
  sources: {},
};

function validateTiles(tiles, label) {
  if (!Array.isArray(tiles)) throw new Error(`config: "${label}" deve essere una lista`);
  const seen = new Set();
  for (const t of tiles) {
    if (!t?.name || !t?.url)
      throw new Error(`config: ogni tile di "${label}" richiede "name" e "url"`);
    if (seen.has(t.name)) throw new Error(`config: tile duplicata "${t.name}" in "${label}"`);
    seen.add(t.name);
  }
}

export function loadConfig() {
  let raw;
  try {
    raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  } catch {
    throw new Error(
      `config non trovata: ${CONFIG_PATH} — copia config.example.yaml in config/config.yaml`
    );
  }
  const parsed = YAML.parse(raw) || {};
  const cfg = {
    ...DEFAULTS,
    ...parsed,
    server: { ...DEFAULTS.server, ...parsed.server },
    cdp: { ...DEFAULTS.cdp, ...parsed.cdp },
    idle: { ...DEFAULTS.idle, ...parsed.idle },
    screensaver: { ...DEFAULTS.screensaver, ...parsed.screensaver },
    sources: { ...parsed.sources },
  };
  validateTiles(cfg.tiles, 'tiles');

  cfg.profiles = Array.isArray(parsed.profiles) ? parsed.profiles : [];
  const names = new Set();
  for (const p of cfg.profiles) {
    if (!p?.name) throw new Error('config: ogni profilo richiede "name"');
    if (names.has(p.name)) throw new Error(`config: profilo duplicato "${p.name}"`);
    names.add(p.name);
    if (p.tiles != null) validateTiles(p.tiles, `profiles.${p.name}.tiles`);
  }
  return cfg;
}

// ------------------------------------------------------------------ state
// Runtime state (e.g. the active profile) lives next to the config, in the
// rw-mounted directory, but in its own file so we never rewrite the user's
// hand-edited config.yaml.

const STATE_PATH = path.join(path.dirname(CONFIG_PATH), 'state.json');

export function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  } catch {
    return {};
  }
}

export function saveState(state) {
  const tmp = `${STATE_PATH}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(state), 'utf8');
  fs.renameSync(tmp, STATE_PATH);
}

// Atomic write in the same directory (tmp + rename), used by the future
// tile-editing UI. The config volume must be mounted as a directory for
// the rename to survive the bind mount.
export function saveConfig(cfg) {
  const dir = path.dirname(CONFIG_PATH);
  const tmp = path.join(dir, `.config.yaml.tmp-${process.pid}`);
  fs.writeFileSync(tmp, YAML.stringify(cfg), 'utf8');
  fs.renameSync(tmp, CONFIG_PATH);
}
