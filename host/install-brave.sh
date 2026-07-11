#!/bin/sh
# Optional: install Brave from the official apt repo. The kiosk run script
# picks Brave automatically when present (its built-in Shields adblocker
# removes YouTube ads, which plain Chromium cannot; it also ships Widevine
# for DRM sites).
#   sudo ./host/install-brave.sh && sudo systemctl restart tv-kiosk
set -eu

[ "$(id -u)" -eq 0 ] || { echo "Run me with sudo"; exit 1; }

curl -fsSLo /usr/share/keyrings/brave-browser-archive-keyring.gpg \
    https://brave-browser-apt-release.s3.brave.com/brave-browser-archive-keyring.gpg

cat > /etc/apt/sources.list.d/brave-browser-release.sources <<'EOF'
Types: deb
URIs: https://brave-browser-apt-release.s3.brave.com/
Suites: stable
Components: main
Signed-By: /usr/share/keyrings/brave-browser-archive-keyring.gpg
EOF

apt-get update -qq
apt-get install -y brave-browser

cat <<'EOF'

Brave installed. Restart the kiosk:  sudo systemctl restart tv-kiosk

Note: Brave gets its own browser profile -> redo the YouTube/Emby logins
once on the TV (and re-pair the phone with "Link with TV code" if used).
EOF
