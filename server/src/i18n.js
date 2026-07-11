// Server-side twin of web/shared/i18n.js, limited to the user-facing
// error messages (they surface as toasts on the phone remote). Startup /
// config errors stay English: they are for whoever reads the logs.
// With `language: auto` the server speaks English.

const STRINGS = {
  en: {
    kioskOffline: 'kiosk not connected (CDP down)',
    unknownTile: 'unknown tile',
    unknownKey: 'unknown key',
    unknownCommand: 'unknown command',
    unknownMouse: 'unknown mouse action',
    unknownProfile: 'unknown profile',
    noProfiles: 'no profiles configured',
    missingUrl: 'missing url',
    noPhotoSource: 'no photo source configured (or empty)',
    noVideo: 'no video playing',
  },
  it: {
    kioskOffline: 'kiosk non collegato (CDP giù)',
    unknownTile: 'tile sconosciuta',
    unknownKey: 'tasto sconosciuto',
    unknownCommand: 'comando sconosciuto',
    unknownMouse: 'azione mouse sconosciuta',
    unknownProfile: 'profilo sconosciuto',
    noProfiles: 'nessun profilo configurato',
    missingUrl: 'url mancante',
    noPhotoSource: 'nessuna sorgente foto configurata (o vuota)',
    noVideo: 'nessun video in riproduzione',
  },
  es: {
    kioskOffline: 'kiosko no conectado (CDP caído)',
    unknownTile: 'app desconocida',
    unknownKey: 'tecla desconocida',
    unknownCommand: 'comando desconocido',
    unknownMouse: 'acción de ratón desconocida',
    unknownProfile: 'perfil desconocido',
    noProfiles: 'ningún perfil configurado',
    missingUrl: 'falta la url',
    noPhotoSource: 'ninguna fuente de fotos configurada (o vacía)',
    noVideo: 'no hay ningún vídeo en reproducción',
  },
  de: {
    kioskOffline: 'Kiosk nicht verbunden (CDP down)',
    unknownTile: 'unbekannte Kachel',
    unknownKey: 'unbekannte Taste',
    unknownCommand: 'unbekannter Befehl',
    unknownMouse: 'unbekannte Mausaktion',
    unknownProfile: 'unbekanntes Profil',
    noProfiles: 'keine Profile konfiguriert',
    missingUrl: 'URL fehlt',
    noPhotoSource: 'keine Fotoquelle konfiguriert (oder leer)',
    noVideo: 'kein Video läuft',
  },
  fr: {
    kioskOffline: 'kiosque non connecté (CDP down)',
    unknownTile: 'tuile inconnue',
    unknownKey: 'touche inconnue',
    unknownCommand: 'commande inconnue',
    unknownMouse: 'action souris inconnue',
    unknownProfile: 'profil inconnu',
    noProfiles: 'aucun profil configuré',
    missingUrl: 'url manquante',
    noPhotoSource: 'aucune source de photos configurée (ou vide)',
    noVideo: 'aucune vidéo en cours',
  },
  pt: {
    kioskOffline: 'kiosk não conectado (CDP fora)',
    unknownTile: 'app desconhecido',
    unknownKey: 'tecla desconhecida',
    unknownCommand: 'comando desconhecido',
    unknownMouse: 'ação de mouse desconhecida',
    unknownProfile: 'perfil desconhecido',
    noProfiles: 'nenhum perfil configurado',
    missingUrl: 'falta a url',
    noPhotoSource: 'nenhuma fonte de fotos configurada (ou vazia)',
    noVideo: 'nenhum vídeo em reprodução',
  },
};

let lang = 'en';

export function setLanguage(l) {
  lang = STRINGS[l] ? l : 'en';
}

export function t(key) {
  return STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
}
