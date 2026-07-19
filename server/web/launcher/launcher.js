/* Launcher: renders tiles from the server config and is driven by the
   injected D-pad keys (arrows to move focus, Enter opens the tile). */
(function () {
  'use strict';

  var tiles = [];
  var focusIdx = 0;
  var chips = [];
  var chipIdx = 0;
  var zone = 'tiles'; // 'profiles' | 'tiles'
  var t = TVHUB_I18N.make(); // re-resolved once the config arrives

  function tick() {
    var d = new Date();
    document.getElementById('clock').textContent =
      String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    document.getElementById('date').textContent =
      d.toLocaleDateString(t.lang, { weekday: 'long', day: 'numeric', month: 'long' });
  }
  tick();
  setInterval(tick, 15000);

  function open(name) {
    fetch('/api/open', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tile: name }),
    }).catch(function () {});
  }

  function switchProfile(name) {
    document.getElementById('switching').hidden = false;
    fetch('/api/profile', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: name }),
    }).catch(function () {
      document.getElementById('switching').hidden = true;
    });
    // the browser is about to be restarted by the server; the overlay
    // simply covers the wait
  }

  function renderProfiles(cfg) {
    var nav = document.getElementById('profiles');
    nav.innerHTML = '';
    if (!cfg.profiles || !cfg.profiles.length) {
      nav.hidden = true;
      chips = [];
      return;
    }
    cfg.profiles.forEach(function (p) {
      var b = document.createElement('button');
      b.className = 'profile' + (p.name === cfg.activeProfile ? ' active' : '');
      if (p.color) b.style.setProperty('--accent', p.color);
      b.innerHTML = '<span class="picon"></span><span class="pname"></span>';
      b.querySelector('.picon').textContent = p.icon || '👤';
      b.querySelector('.pname').textContent = p.name;
      b.addEventListener('click', function () {
        if (p.name !== cfg.activeProfile) switchProfile(p.name);
      });
      nav.appendChild(b);
    });
    nav.hidden = false;
    chips = Array.prototype.slice.call(nav.querySelectorAll('button.profile'));
    chipIdx = Math.max(0, cfg.profiles.findIndex(function (p) { return p.name === cfg.activeProfile; }));
  }

  function focusChip(n) {
    if (!chips.length) return;
    chipIdx = ((n % chips.length) + chips.length) % chips.length;
    chips[chipIdx].focus();
  }

  function render(cfg) {
    t = TVHUB_I18N.make(cfg.language);
    TVHUB_I18N.apply(t);
    tick();
    renderProfiles(cfg);
    var grid = document.getElementById('grid');
    grid.innerHTML = '';
    cfg.tiles.forEach(function (t) {
      var b = document.createElement('button');
      b.className = 'tile';
      if (t.color) b.style.setProperty('--accent', t.color);
      b.innerHTML =
        '<div class="icon"></div><div class="label"></div><div class="sub"></div>';
      b.querySelector('.icon').textContent = t.icon || t.name.charAt(0);
      b.querySelector('.label').textContent = t.name;
      b.querySelector('.sub').textContent = t.sub || '';
      b.addEventListener('click', function () { open(t.name); });
      grid.appendChild(b);
    });
    var n = cfg.tiles.length;
    var cols = Math.min(n, 3) || 1;
    var rows = Math.ceil(n / cols) || 1;
    grid.style.setProperty('--cols', cols);
    // scale the grid so it always fits between clock and footer: narrower
    // columns when a second row appears, never wider than the tile count
    var colVw = rows > 1 ? 20 : 27;
    grid.style.width = 'min(82vw, ' + cols * colVw + 'vw)';
    tiles = Array.prototype.slice.call(grid.querySelectorAll('button.tile'));
    focusTile(0);

    var qr = document.getElementById('qr');
    document.getElementById('hint').textContent =
      cfg.remoteUrl ? t('remoteHint') + cfg.remoteUrl : '';
    if (cfg.remoteUrl && cfg.remoteQr) {
      qr.innerHTML = cfg.remoteQr;
      qr.hidden = false;
    } else {
      qr.innerHTML = '';
      qr.hidden = true;
    }

    if (cfg.carouselConfigured) startBackground();
  }

  function focusTile(n) {
    if (!tiles.length) return;
    zone = 'tiles';
    focusIdx = ((n % tiles.length) + tiles.length) % tiles.length;
    tiles[focusIdx].focus();
  }

  function cols() {
    var v = getComputedStyle(document.getElementById('grid')).getPropertyValue('--cols');
    return parseInt(v, 10) || 3;
  }

  document.addEventListener('keydown', function (e) {
    if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].indexOf(e.key) === -1) return;
    e.preventDefault();
    if (zone === 'profiles') {
      if (e.key === 'ArrowRight') focusChip(chipIdx + 1);
      else if (e.key === 'ArrowLeft') focusChip(chipIdx - 1);
      else if (e.key === 'ArrowDown') focusTile(focusIdx);
      return;
    }
    if (e.key === 'ArrowRight') focusTile(focusIdx + 1);
    else if (e.key === 'ArrowLeft') focusTile(focusIdx - 1);
    else if (e.key === 'ArrowDown') focusTile(focusIdx + cols());
    else if (e.key === 'ArrowUp') {
      // from the top row of tiles, up goes to the profile chips
      if (chips.length && focusIdx - cols() < 0) {
        zone = 'profiles';
        focusChip(chipIdx);
      } else {
        focusTile(focusIdx - cols());
      }
    }
  });

  /* Ambient background: slow crossfade of Immich images behind the tiles. */
  function startBackground() {
    var layers = [document.getElementById('bgA'), document.getElementById('bgB')];
    var current = 0;
    var n = 0;
    document.getElementById('bg').hidden = false;

    function next() {
      n += 1;
      var img = new Image();
      img.onload = function () {
        var back = 1 - current;
        layers[back].style.backgroundImage = 'url("' + img.src + '")';
        layers[back].classList.add('show');
        layers[current].classList.remove('show');
        current = back;
      };
      img.src = '/carousel/image?n=' + n;
    }
    next();
    setInterval(next, 20000);
  }

  function boot() {
    fetch('/api/config')
      .then(function (r) { return r.json(); })
      .then(render)
      .catch(function () { setTimeout(boot, 2000); });
  }
  boot();
})();
