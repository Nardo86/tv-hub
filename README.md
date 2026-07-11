# tv-hub

**Your TV, your rules.** tv-hub turns a small Linux box plugged into a TV
into a fully self-hosted smart TV: a big-tiles launcher, your phone as the
remote, a casting substitute, user profiles and a photo screensaver — built
from nothing but a browser in kiosk mode, ~1000 lines of dependency-free
JavaScript and one YAML file.

<p align="center"><img src="docs/launcher.png" alt="tv-hub launcher" width="800"></p>

It was born as a Chromecast replacement, after trying Kodi (fragile addons)
and a plain HTPC desktop (clunky to drive from the couch). The insight:
everything a living-room TV plays today is already a website — YouTube even
ships its full TV interface at `youtube.com/tv`. It just needs to be driven
well.

## Why self-host your TV

- **No ads on the home screen, no telemetry, no mandatory accounts.** Your
  launcher shows what you configured, full stop. (With Brave, YouTube's
  in-player ads are gone too.)
- **Anything with a URL is an app.** YouTube's real TV UI, Emby/Jellyfin,
  Immich, Home Assistant, a weather dashboard, a web game — one YAML entry
  per tile. No app store, no addon ecosystem to babysit.
- **Casting still works.** YouTube's own *Link with TV code* pairs your
  phone exactly like a Chromecast (queue, control, autoplay); Emby's app
  can "Play On" the TV; anything else can be shared/pasted from the remote.
- **Privacy by construction.** Photo-library API keys never reach the
  browser — a tiny server-side proxy fetches the images. No cloud account
  anywhere in the stack.
- **No forced obsolescence.** It's your hardware and a git repo, not a
  dongle that gets discontinued.

## What you get

- **10-foot launcher** — big distance-readable tiles, clock, ambient photo
  background, fully D-pad navigable.
- **Phone remote** (plain web page, nothing to install): D-pad, **trackpad
  mode** driving a virtual pointer (for mouse-oriented sites like Netflix),
  tile shortcuts, paste-a-link-to-the-TV, type-on-TV.
- **User profiles** ("who's watching?"): each person gets their own browser
  profile — separate YouTube/Google login and phone pairing, own Netflix
  profile, own Emby user — plus optionally their own tiles and photo album.
- **Photo screensaver** with pluggable sources: Immich, a public Google
  Photos shared album, or a local folder. A playing video always postpones
  it. The same photos can glow behind the launcher tiles.
- **Self-healing**: the control server and the kiosk browser can restart in
  any order; the session reattaches by itself.

<p align="center"><img src="docs/remote.png" alt="phone remote" width="260">&nbsp;&nbsp;<img src="docs/profiles.png" alt="profiles" width="500"></p>

## How it works

```
[phone remote] ──ws──► [tv-hub server (Docker, host net, :8077)]
                        │  serves launcher / remote / screensaver
                        │  proxies photo sources (keys stay server-side)
                        └─CDP (127.0.0.1:9222)─► [Chromium/Brave --kiosk]
                                                 [cage on tty1, DRM/KMS]
                                                        │ HDMI → TV
```

No desktop environment: [cage](https://github.com/cage-kiosk/cage) is a
Wayland compositor that runs exactly one fullscreen app straight on
KMS/DRM. The Node server drives the browser over the Chrome DevTools
Protocol — navigation, per-site user-agent spoofing (that's how the YouTube
TV UI loads), key/mouse injection from the remote, idle detection.

## Requirements

- A Linux box with HDMI out (developed on Debian 13, AMD iGPU; anything
  with a browser and KMS should do)
- Chromium installed on the host — or Brave, auto-detected (recommended:
  its built-in adblocker removes YouTube ads and it ships Widevine for DRM
  sites)
- `cage` from the distro repos (the installer apt-gets it)
- Docker + compose for the control server

## Install

```sh
git clone https://github.com/Nardo86/tv-hub.git && cd tv-hub

# 1. control server (Docker)
mkdir -p config && cp config.example.yaml config/config.yaml   # then edit
docker compose up -d --build

# 2. host kiosk layer (systemd unit for cage+browser, `tv` helper)
sudo ./host/install.sh
sudo systemctl start tv-kiosk
```

The phone remote lives at `http://<server-ip>:8077/remote` — the launcher
footer shows the exact URL. Optional: `sudo ./host/install-brave.sh` to
switch the kiosk to Brave.

## Configuration

Everything is in `config/config.yaml`; `config.example.yaml` is the
commented reference. Highlights:

- **Language**: `language: auto` (default) gives every device its own
  browser language — guests included; set `en|it|es|de|fr|pt` to pin one
  everywhere. Adding a language is one object in `server/web/shared/i18n.js`
  (plus its server twin) — PRs welcome.
- **Tiles** are just `{name, url}` plus optional accents: a spoofed
  `userAgent` (YouTube's TV UI needs one — the working string is in the
  example, tracked from [VacuumTube](https://github.com/shy1132/VacuumTube)
  if Google ever changes the gating), a `keys.back` override, color, icon,
  subtitle.
- **Profiles**: add a `profiles:` list and a "who's watching?" row appears
  on launcher and remote. Switching restarts the kiosk browser (~8s) into
  that person's browser profile. Pre-existing logins live in the profile
  named `Default` — give `directory: Default` to whoever should inherit
  them.
- **Photo sources** (`screensaver.source` + the `sources:` block, one name
  or a list):
  - `immich` — REST API via server-side proxy; album by name or UUID.
  - `gphotos` — a *public* Google Photos shared-album link, no API key.
    Experimental: it scrapes the share page (Google closed library reads
    of the Photos API in 2025) and may break when the markup changes.
  - `folder` — a local directory bind-mounted into the container; anything
    that syncs photos to disk (Syncthing, rclone, a NAS export) works.
  - …or set `screensaver.url` to any page, e.g. an
    [immich-kiosk](https://github.com/damongolding/immich-kiosk) instance.

## Day-to-day

```
tv on        # kiosk on the TV
tv off       # HDMI silence
tv status    # unit + current page
```

## DRM sites (Netflix & co.)

They work with Brave, which installs Widevine on first use — accept the
prompt from `brave://settings/extensions` (paste that into the remote's
link box and use the trackpad). Honest expectations: Linux browsers get
Widevine L3, so Netflix tops out around 720p. Fine on a 1080p living-room
TV, not the native-app experience.

## Troubleshooting & fallbacks

- **No audio** — the kiosk uses the browser's direct ALSA output
  (`--alsa-output-device` in `host/tv-kiosk-run.sh`; `aplay -L` lists
  devices). If your build misbehaves: install
  `pipewire pipewire-pulse wireplumber`, enable them as user units with
  lingering, pick the sink with `wpctl set-default`, drop the ALSA flag.
- **cage trouble** — any kiosk compositor works; the choice is isolated in
  `host/tv-kiosk-run.sh` (X11 + openbox + xinit is a proven fallback).
- **YouTube TV UI rejects the user agent** — update `tiles[].userAgent`
  in the config; VacuumTube's strings are a reliable reference.
- **Start order never matters** — the run script waits briefly for the
  server, and the server rescues `chrome-error://` pages via CDP.

## Raspberry Pi (untested)

Server image and web UIs are arch-neutral. Adapt `host/tv-kiosk-run.sh`
(browser binary name, V4L2/VAAPI flags, ALSA device). A Pi 5 should be
comfortable; a Pi 4 will struggle with 1080p60 VP9 software decode.

## Roadmap

- HTTPS behind a reverse proxy → installable PWA remote + Android share
  sheet ("share to TV"; the `/share` endpoint is already in place)
- Tile editor on the phone remote (config write-back is already atomic)
- More languages (en/it/es/de/fr/pt built in — one object per language)

## Contributing & support

Found a bug, got an idea, ported it to a Pi? Open an issue or a PR.

⭐ Star the repo • 🐛 [Issue](https://github.com/Nardo86/tv-hub/issues) • 🔧 PR • ☕ **[Buy me a coffee](https://paypal.me/ErosNardi)** — if this freed your TV from someone else's cloud.

## License

[MIT](LICENSE)
