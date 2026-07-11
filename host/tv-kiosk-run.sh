#!/bin/sh
# tv-hub kiosk launcher — every hardware-facing knob lives in this file.
# Porting to another box (e.g. a Raspberry Pi) should only touch this
# script and config/config.yaml.

HUB_URL="http://127.0.0.1:8077"
ALSA_DEVICE="hdmi:CARD=Generic,DEV=0"

# Brave if installed (native Shields adblock kills YouTube ads), else
# Chromium. Separate profile per browser: they are not interchangeable,
# and logins (YouTube/Emby) live in the profile.
BROWSER_BIN="$(command -v brave-browser || command -v chromium)"
PROFILE_DIR="$HOME/.local/share/tv-hub/$(basename "$BROWSER_BIN")"

mkdir -p "$PROFILE_DIR"

# Browser-UI bubbles are unreachable by the virtual pointer and never time
# out on a TV. Pre-answer them in the profile before launch (safe: the
# browser is not running yet): Brave's P3A analytics notice, Brave's
# Widevine opt-in (so DRM sites just work), save-password offers and
# notification permission prompts for every profile.
python3 - "$PROFILE_DIR" <<'PY'
import json, sys
from pathlib import Path

base = Path(sys.argv[1])

def patch(path, mutate):
    try:
        data = json.loads(path.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        data = {}
    mutate(data)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data))

def local_state(data):
    brave = data.setdefault('brave', {})
    p3a = brave.setdefault('p3a', {})
    p3a['enabled'] = False
    p3a['notice_acknowledged'] = True
    brave.setdefault('stats', {})['reporting_enabled'] = False
    data.setdefault('widevine', {})['opted_in'] = True

def prefs(data):
    data['credentials_enable_service'] = False
    profile = data.setdefault('profile', {})
    profile['password_manager_enabled'] = False
    profile.setdefault('default_content_setting_values', {})['notifications'] = 2

patch(base / 'Local State', local_state)
for p in base.glob('*/Preferences'):
    patch(p, prefs)
PY

# Wait for the control server (max 30s), then start anyway: the server
# self-heals via CDP and navigates us to the launcher once it is up.
for _ in $(seq 30); do
    curl -fsS -m1 "$HUB_URL/healthz" >/dev/null 2>&1 && break
    sleep 1
done

# Multi-profile: the server owns which browser profile (= whose logins) to
# load. Cache the answer for boots where the server is still down.
PROFILE_CACHE="$HOME/.local/share/tv-hub/active-profile"
PROFILE="$(curl -fsS -m2 "$HUB_URL/api/active-profile" 2>/dev/null || true)"
if [ -n "$PROFILE" ]; then
    printf '%s' "$PROFILE" > "$PROFILE_CACHE"
else
    PROFILE="$(cat "$PROFILE_CACHE" 2>/dev/null || echo Default)"
fi
# belt and braces: the server already returns a sanitized directory name
PROFILE="$(printf '%s' "$PROFILE" | tr -c 'A-Za-z0-9_-' '_')"

# NB: no --incognito, so Emby/YouTube logins persist in PROFILE_DIR.
# VAAPI flags proven on an AMD iGPU (radeonsi); adjust for Intel/RPi.
exec /usr/bin/cage -d -- "$BROWSER_BIN" \
    --kiosk "$HUB_URL/" \
    --ozone-platform=wayland \
    --user-data-dir="$PROFILE_DIR" \
    --profile-directory="$PROFILE" \
    --remote-debugging-port=9222 \
    --alsa-output-device="$ALSA_DEVICE" \
    --autoplay-policy=no-user-gesture-required \
    --no-first-run \
    --noerrdialogs \
    --disable-infobars \
    --disable-session-crashed-bubble \
    --disable-features=Translate \
    --check-for-update-interval=31536000 \
    --password-store=basic \
    --use-gl=egl \
    --enable-features=VaapiVideoDecoder,VaapiVideoDecodeLinuxGL \
    --ignore-gpu-blocklist
