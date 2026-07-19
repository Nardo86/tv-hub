import { createRequire } from 'node:module';

// The vendored generator is CommonJS; pull it in without touching the file.
const require = createRequire(import.meta.url);
const qrcode = require('./vendor/qrcode-generator.cjs');

const cache = new Map();

// Renders `text` as a self-contained SVG string (QR code, error-correction
// level M ~15%). Type number 0 = auto-pick the smallest version that fits.
// Memoized: the only caller passes the stable remote URL, so this runs once.
export function qrSvg(text) {
  if (cache.has(text)) return cache.get(text);
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  // scalable => no fixed px, sized by the CSS box around it in the launcher.
  const svg = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  cache.set(text, svg);
  return svg;
}
