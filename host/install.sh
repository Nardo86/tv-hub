#!/bin/sh
# tv-hub host layer installer — run with sudo from the repo:
#   sudo ./host/install.sh
set -eu

[ "$(id -u)" -eq 0 ] || { echo "Run me with sudo"; exit 1; }
HERE="$(CDPATH= cd "$(dirname "$0")" && pwd)"

# The kiosk session runs as the regular user invoking sudo (its browser
# profile keeps the YouTube/Emby logins).
KIOSK_USER="${SUDO_USER:-}"
if [ -z "$KIOSK_USER" ] || [ "$KIOSK_USER" = "root" ]; then
    echo "Run me via sudo from the regular user that should own the kiosk session"
    exit 1
fi

echo "== Packages (cage compositor, curl, emoji font for the tiles) =="
apt-get update -qq
apt-get install -y cage curl python3 fonts-noto-color-emoji

echo "== Groups for $KIOSK_USER (DRM / input / audio access) =="
usermod -aG video,render,input,audio "$KIOSK_USER"

echo "== systemd unit =="
sed -e "s|@TVHUB_USER@|$KIOSK_USER|g" \
    -e "s|@TVHUB_RUN@|$HERE/tv-kiosk-run.sh|g" \
    "$HERE/tv-kiosk.service" > /etc/systemd/system/tv-kiosk.service
chmod 644 /etc/systemd/system/tv-kiosk.service
install -m755 "$HERE/tv" /usr/local/bin/tv

systemctl daemon-reload
systemctl enable tv-kiosk.service

cat <<'EOF'

Done. Commands:
  tv on       # start the kiosk on the TV
  tv off      # HDMI silence
  tv status

Start now with:  sudo systemctl start tv-kiosk
(the control server must be running: docker compose up -d in the repo)
EOF
