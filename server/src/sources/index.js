import { ImmichSource } from './immich.js';
import { GPhotosSource } from './gphotos.js';
import { FolderSource } from './folder.js';

const TYPES = { immich: ImmichSource, gphotos: GPhotosSource, folder: FolderSource };

// sources: entries can use any name with an explicit `type:`; an entry
// simply named immich/gphotos/folder keeps working without one (legacy).
function buildRegistry(cfg) {
  const entries = { ...(cfg.sources || {}) };
  if (cfg.immich && !entries.immich) entries.immich = cfg.immich; // pre-sources configs
  const registry = {};
  for (const [name, sourceCfg] of Object.entries(entries)) {
    const type = sourceCfg?.type || name;
    const Ctor = TYPES[type];
    if (!Ctor) {
      throw new Error(
        `config: sorgente "${name}" con type sconosciuto "${type}" (disponibili: ${Object.keys(TYPES).join(', ')})`
      );
    }
    registry[name] = new Ctor(sourceCfg);
  }
  return registry;
}

// A carousel view picks a random image from its selected sources, in
// random order so a broken source doesn't blank the show.
function makeView(registry, selection) {
  const wanted = [selection ?? 'immich'].flat().filter(Boolean);
  const unknown = wanted.filter((n) => !registry[n]);
  // A missing 'immich' is just the implicit default with nothing set up;
  // any other unknown name is a typo worth failing loudly on.
  if (unknown.length && !(unknown.length === 1 && unknown[0] === 'immich')) {
    throw new Error(
      `config: sorgente screensaver sconosciuta "${unknown.join(', ')}" (configurate: ${Object.keys(registry).join(', ') || 'nessuna'})`
    );
  }
  const active = wanted
    .filter((n) => registry[n])
    .map((n) => registry[n])
    .filter((s) => s.configured);

  return {
    get configured() {
      return active.length > 0;
    },
    async randomImage() {
      if (!active.length) return null;
      const order = [...active].sort(() => Math.random() - 0.5);
      let lastError = null;
      for (const source of order) {
        try {
          const img = await source.randomImage();
          if (img) return img;
        } catch (err) {
          lastError = err;
        }
      }
      if (lastError) throw lastError;
      return null;
    },
  };
}

// One shared source registry (caches shared across profiles that show the
// same album), one carousel view per profile that overrides the source.
export function createCarousels(cfg) {
  const registry = buildRegistry(cfg);
  const base = makeView(registry, cfg.screensaver.source);
  const byProfile = new Map();
  for (const p of cfg.profiles || []) {
    byProfile.set(
      p.name,
      p.screensaver?.source ? makeView(registry, p.screensaver.source) : base
    );
  }
  return {
    for(profileName) {
      return byProfile.get(profileName) || base;
    },
  };
}
