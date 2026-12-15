#!/bin/bash
# TaskBridge - Linux desktop setup: start at login and add an app-menu entry.
set -e
APP_DIR="$(cd "$(dirname "$0")/../.." && pwd)"   # project root (scripts/<os> -> ../..)
PY="$(command -v python3 || true)"
[ -z "$PY" ] && { echo "Python 3 not found (install it with your package manager)."; exit 1; }
"$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)' || { echo "Python 3.8 or newer is needed."; exit 1; }

mkdir -p "$HOME/.config/autostart" "$HOME/.local/share/applications"
cat > "$HOME/.config/autostart/taskbridge.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=TaskBridge hub
Comment=Syncs your tasks and shows today's list
Exec="$PY" "$APP_DIR/hub/server.py" --detach
Icon=$APP_DIR/web/icons/icon-192.png
X-GNOME-Autostart-enabled=true
EOF
cat > "$HOME/.local/share/applications/taskbridge.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=TaskBridge
Comment=Your tasks on PC and phone
Exec="$PY" "$APP_DIR/hub/server.py" --detach --open
Icon=$APP_DIR/web/icons/icon-192.png
Categories=Office;Utility;
EOF
echo "[ok] TaskBridge starts when you log in, and is in your app menu."
"$PY" "$APP_DIR/hub/server.py" --detach --open
"$PY" "$APP_DIR/hub/server.py" --info
echo "To remove: rm ~/.config/autostart/taskbridge.desktop ~/.local/share/applications/taskbridge.desktop"
