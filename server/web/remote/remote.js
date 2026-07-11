/* Phone remote: talks to the server over WebSocket (HTTP fallback).
   Arrow buttons auto-repeat while held, for scrolling long lists. */
(function () {
  'use strict';

  var ws = null;
  var state = { tvConnected: false, tile: null, screensaver: false };
  // browser language first; re-resolved once the config arrives
  var t = TVHUB_I18N.make();
  TVHUB_I18N.apply(t);

  function send(msg, quiet) {
    if (!quiet && navigator.vibrate) navigator.vibrate(12);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    } else {
      fetch('/api/command', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(msg),
      })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (j.error) toast(j.error); })
        .catch(function () { toast(t('serverUnreachable')); });
    }
  }

  var toastTimer = null;
  function toast(text) {
    var el = document.getElementById('toast');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2500);
  }

  function updateHeader() {
    document.getElementById('dot').className = 'dot ' + (state.tvConnected ? 'on' : 'off');
    var now = state.screensaver ? 'screensaver' : (state.tile || '');
    if (state.profile) now = state.profile + (now ? ' · ' + now : '');
    document.getElementById('now').textContent = now;
    document.querySelectorAll('#profilesBar button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.profile === state.profile);
    });
  }

  function connect() {
    var proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(proto + '://' + location.host + '/ws');
    ws.onmessage = function (ev) {
      var msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.type === 'state') {
        state = msg;
        updateHeader();
        if (state.profile !== undefined && renderedProfile !== undefined &&
            state.profile !== renderedProfile) {
          loadUi(); // profilo cambiato: le tile del telefono vanno aggiornate
        }
      } else if (msg.type === 'error') {
        toast(msg.error);
      }
    };
    ws.onclose = function () {
      state.tvConnected = false;
      updateHeader();
      setTimeout(connect, 2000);
    };
  }
  connect();

  /* D-pad + bar buttons ------------------------------------------------ */
  var repeatTimer = null;
  document.querySelectorAll('button[data-key]').forEach(function (b) {
    var key = b.dataset.key;
    var isArrow = ['up', 'down', 'left', 'right'].indexOf(key) !== -1;

    b.addEventListener('click', function () { send({ type: 'key', key: key }); });

    if (isArrow) {
      b.addEventListener('pointerdown', function () {
        clearInterval(repeatTimer);
        repeatTimer = setInterval(function () { send({ type: 'key', key: key }); }, 280);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
        b.addEventListener(ev, function () { clearInterval(repeatTimer); });
      });
    }
  });

  document.getElementById('home').addEventListener('click', function () {
    send({ type: 'home' });
  });

  /* D-pad / Trackpad / Media --------------------------------------------- */
  var PANELS = {
    dpad: document.getElementById('dpadPanel'),
    track: document.getElementById('trackPanel'),
    media: document.getElementById('mediaPanel'),
  };

  function setMode(mode) {
    if (!PANELS[mode]) mode = 'dpad';
    Object.keys(PANELS).forEach(function (k) { PANELS[k].hidden = k !== mode; });
    document.querySelectorAll('.modes .mode').forEach(function (b) {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
    try { localStorage.setItem('tvhub-mode', mode); } catch (e) {}
  }
  document.querySelectorAll('.modes .mode').forEach(function (b) {
    b.addEventListener('click', function () { setMode(b.dataset.mode); });
  });
  try {
    setMode(location.hash.slice(1) || localStorage.getItem('tvhub-mode') || 'dpad');
  } catch (e) {}

  /* Media buttons: <video> control server-side; hold repeats seek/volume */
  var mediaRepeat = null;
  document.querySelectorAll('button[data-media]').forEach(function (b) {
    var action = b.dataset.media;
    b.addEventListener('click', function () { send({ type: 'media', action: action }); });
    if (action !== 'playpause' && action !== 'mute') {
      b.addEventListener('pointerdown', function () {
        clearInterval(mediaRepeat);
        mediaRepeat = setInterval(function () { send({ type: 'media', action: action }, true); }, 350);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
        b.addEventListener(ev, function () { clearInterval(mediaRepeat); });
      });
    }
  });

  /* Trackpad: relative deltas, coalesced at ~30Hz; a tap is a click. ----- */
  var SENS = 2.2;
  var tp = document.getElementById('touchpad');
  var last = null;
  var travelled = 0;
  var dx = 0, dy = 0, flushTimer = null;

  function flushMove() {
    flushTimer = null;
    if (dx || dy) {
      send({ type: 'mouse', action: 'move', dx: dx, dy: dy }, true);
      dx = 0; dy = 0;
    }
  }
  tp.addEventListener('pointerdown', function (e) {
    tp.setPointerCapture(e.pointerId);
    last = { x: e.clientX, y: e.clientY };
    travelled = 0;
  });
  tp.addEventListener('pointermove', function (e) {
    if (!last) return;
    dx += (e.clientX - last.x) * SENS;
    dy += (e.clientY - last.y) * SENS;
    travelled += Math.abs(e.clientX - last.x) + Math.abs(e.clientY - last.y);
    last = { x: e.clientX, y: e.clientY };
    if (!flushTimer) flushTimer = setTimeout(flushMove, 33);
  });
  ['pointerup', 'pointercancel'].forEach(function (ev) {
    tp.addEventListener(ev, function () {
      if (last && travelled < 8 && ev === 'pointerup') {
        send({ type: 'mouse', action: 'click' });
      }
      last = null;
    });
  });

  var strip = document.getElementById('scrollStrip');
  var stripLast = null;
  strip.addEventListener('pointerdown', function (e) {
    strip.setPointerCapture(e.pointerId);
    stripLast = e.clientY;
  });
  strip.addEventListener('pointermove', function (e) {
    if (stripLast === null) return;
    var d = e.clientY - stripLast;
    if (Math.abs(d) >= 4) {
      send({ type: 'mouse', action: 'scroll', dy: d * 4 }, true);
      stripLast = e.clientY;
    }
  });
  ['pointerup', 'pointercancel'].forEach(function (ev) {
    strip.addEventListener(ev, function () { stripLast = null; });
  });

  document.getElementById('sendUrl').addEventListener('click', function () {
    var el = document.getElementById('url');
    var v = el.value.trim();
    if (!v) return;
    send({ type: 'open', url: v });
    el.value = '';
    el.blur();
  });

  document.getElementById('sendText').addEventListener('click', function () {
    var el = document.getElementById('text');
    if (!el.value) return;
    send({ type: 'text', text: el.value });
    el.value = '';
  });

  /* Tiles + profili (ri-renderizzati dopo un cambio profilo) ------------- */
  var renderedProfile;
  function loadUi() {
  fetch('/api/config')
    .then(function (r) { return r.json(); })
    .then(function (cfg) {
      renderedProfile = cfg.activeProfile;
      t = TVHUB_I18N.make(cfg.language);
      TVHUB_I18N.apply(t);
      if (cfg.profiles && cfg.profiles.length) {
        var bar = document.getElementById('profilesBar');
        bar.innerHTML = '';
        cfg.profiles.forEach(function (p) {
          var b = document.createElement('button');
          b.dataset.profile = p.name;
          if (p.color) b.style.setProperty('--accent', p.color);
          b.textContent = (p.icon ? p.icon + ' ' : '') + p.name;
          if (p.name === cfg.activeProfile) b.classList.add('active');
          b.addEventListener('click', function () {
            if (b.classList.contains('active')) return;
            send({ type: 'profile', name: p.name });
            toast(t('profileToast'));
          });
          bar.appendChild(b);
        });
        bar.hidden = false;
      }

      var box = document.getElementById('tiles');
      box.innerHTML = '';
      box.classList.add('collapsed');
      cfg.tiles.forEach(function (t) {
        var b = document.createElement('button');
        if (t.color) b.style.setProperty('--accent', t.color);
        b.textContent = (t.icon ? t.icon + ' ' : '') + t.name;
        b.addEventListener('click', function () { send({ type: 'open', tile: t.name }); });
        box.appendChild(b);
      });

      // Collapsed to one row by default; the chevron appears only when
      // there actually is a hidden second row.
      var more = document.getElementById('tilesMore');
      more.textContent = '▾';
      function refreshMore() {
        var overflowing = box.scrollHeight > box.clientHeight + 4;
        more.hidden = !overflowing && box.classList.contains('collapsed');
      }
      // onclick (not addEventListener): loadUi can run again after a
      // profile switch and must not stack handlers
      more.onclick = function () {
        var collapsed = box.classList.toggle('collapsed');
        more.textContent = collapsed ? '▾' : '▴';
        refreshMore();
      };
      refreshMore();
    })
    .catch(function () {});
  }
  loadUi();
})();
