// CDP Input.dispatchKeyEvent parameter sets for the remote's buttons.
// YouTube leanback and Emby's TV layout are both driven by arrows/Enter;
// "back" differs per site (Escape vs Backspace) and is tile-configurable.

export const KEY_DEFS = {
  up: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  down: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  left: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  right: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  ok: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  playpause: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
};

export function backKeyFor(tile) {
  const name = String(tile?.keys?.back || 'escape').toLowerCase();
  return KEY_DEFS[name] && (name === 'escape' || name === 'backspace')
    ? KEY_DEFS[name]
    : KEY_DEFS.escape;
}
