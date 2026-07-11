/* Shared UI strings. `language: auto` in the config resolves to the
   browser language per device (guests get their own language on the
   remote); an explicit language pins everything, TV launcher included.
   Adding a language = one object here + the server-side twin in
   server/src/i18n.js. */
window.TVHUB_I18N = (function () {
  'use strict';

  var STRINGS = {
    en: {
      back: '⟵ Back',
      home: '⌂ Home',
      send: 'Send',
      type: 'Type',
      urlPlaceholder: 'Paste a link (YouTube, …)',
      textPlaceholder: 'Type on the TV (search fields)',
      trackpad: 'Trackpad',
      trackpadHint: 'drag to move · tap to click',
      profileToast: 'The TV is switching profile, give it a few seconds…',
      serverUnreachable: 'server unreachable',
      remoteHint: 'Remote: ',
      switching: 'Switching profile…',
      up: 'Up', down: 'Down', left: 'Left', right: 'Right', ok: 'OK',
      showAll: 'Show all', scroll: 'Scroll',
    },
    it: {
      back: '⟵ Indietro',
      home: '⌂ Home',
      send: 'Invia',
      type: 'Digita',
      urlPlaceholder: 'Incolla un link (YouTube, ecc.)',
      textPlaceholder: 'Scrivi sulla TV (campi di ricerca)',
      trackpad: 'Trackpad',
      trackpadHint: 'trascina per muovere · tocca per cliccare',
      profileToast: 'La TV cambia profilo, attendi qualche secondo…',
      serverUnreachable: 'server non raggiungibile',
      remoteHint: 'Telecomando: ',
      switching: 'Cambio profilo…',
      up: 'Su', down: 'Giù', left: 'Sinistra', right: 'Destra', ok: 'OK',
      showAll: 'Mostra tutte', scroll: 'Scorri',
    },
    es: {
      back: '⟵ Atrás',
      home: '⌂ Inicio',
      send: 'Enviar',
      type: 'Escribir',
      urlPlaceholder: 'Pega un enlace (YouTube, etc.)',
      textPlaceholder: 'Escribe en la TV (campos de búsqueda)',
      trackpad: 'Panel táctil',
      trackpadHint: 'arrastra para mover · toca para hacer clic',
      profileToast: 'La TV está cambiando de perfil, espera unos segundos…',
      serverUnreachable: 'servidor no disponible',
      remoteHint: 'Mando: ',
      switching: 'Cambiando de perfil…',
      up: 'Arriba', down: 'Abajo', left: 'Izquierda', right: 'Derecha', ok: 'OK',
      showAll: 'Mostrar todo', scroll: 'Desplazar',
    },
    de: {
      back: '⟵ Zurück',
      home: '⌂ Start',
      send: 'Senden',
      type: 'Tippen',
      urlPlaceholder: 'Link einfügen (YouTube usw.)',
      textPlaceholder: 'Auf dem TV tippen (Suchfelder)',
      trackpad: 'Touchpad',
      trackpadHint: 'ziehen zum Bewegen · tippen zum Klicken',
      profileToast: 'Der TV wechselt das Profil, einen Moment…',
      serverUnreachable: 'Server nicht erreichbar',
      remoteHint: 'Fernbedienung: ',
      switching: 'Profilwechsel…',
      up: 'Hoch', down: 'Runter', left: 'Links', right: 'Rechts', ok: 'OK',
      showAll: 'Alle anzeigen', scroll: 'Scrollen',
    },
    fr: {
      back: '⟵ Retour',
      home: '⌂ Accueil',
      send: 'Envoyer',
      type: 'Saisir',
      urlPlaceholder: 'Colle un lien (YouTube, etc.)',
      textPlaceholder: 'Écris sur la TV (champs de recherche)',
      trackpad: 'Pavé tactile',
      trackpadHint: 'glisse pour déplacer · touche pour cliquer',
      profileToast: 'La TV change de profil, patiente quelques secondes…',
      serverUnreachable: 'serveur injoignable',
      remoteHint: 'Télécommande : ',
      switching: 'Changement de profil…',
      up: 'Haut', down: 'Bas', left: 'Gauche', right: 'Droite', ok: 'OK',
      showAll: 'Tout afficher', scroll: 'Défiler',
    },
    pt: {
      back: '⟵ Voltar',
      home: '⌂ Início',
      send: 'Enviar',
      type: 'Digitar',
      urlPlaceholder: 'Cole um link (YouTube, etc.)',
      textPlaceholder: 'Digite na TV (campos de busca)',
      trackpad: 'Trackpad',
      trackpadHint: 'arraste para mover · toque para clicar',
      profileToast: 'A TV está trocando de perfil, aguarde alguns segundos…',
      serverUnreachable: 'servidor inacessível',
      remoteHint: 'Controle: ',
      switching: 'Trocando de perfil…',
      up: 'Cima', down: 'Baixo', left: 'Esquerda', right: 'Direita', ok: 'OK',
      showAll: 'Mostrar tudo', scroll: 'Rolar',
    },
  };

  function make(cfgLang) {
    var lang =
      cfgLang && cfgLang !== 'auto'
        ? cfgLang
        : (navigator.language || 'en').slice(0, 2).toLowerCase();
    if (!STRINGS[lang]) lang = 'en';
    var t = function (key) {
      return (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.en[key] || key;
    };
    t.lang = lang;
    return t;
  }

  /* Fill every element carrying data-i18n / data-i18n-placeholder /
     data-i18n-aria, and stamp the resolved language on <html>. */
  function apply(t) {
    document.documentElement.lang = t.lang;
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      el.placeholder = t(el.dataset.i18nPlaceholder);
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
      el.setAttribute('aria-label', t(el.dataset.i18nAria));
    });
  }

  return { make: make, apply: apply };
})();
