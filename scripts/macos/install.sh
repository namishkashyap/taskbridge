#!/bin/bash
# TaskBridge - macOS setup: start at login (LaunchAgent) and open today's tasks once a day.
# Tip: keep the taskbridge folder in your home folder (e.g. ~/taskbridge), NOT in Desktop,
# Documents or Downloads - macOS blocks background apps from reading those folders.
set -e
APP_DIR="$(cd "$(dirname "$0")/../.." && pwd)"   # project root (scripts/<os> -> ../..)
PY="$(command -v python3 || true)"
if [ -z "$PY" ]; then
  echo "Python 3 not found. Install it from https://www.python.org/downloads/ and run this again."
  exit 1
fi
"$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)' || { echo "Python 3.8 or newer is needed."; exit 1; }

case "$APP_DIR" in
  "$HOME/Desktop"*|"$HOME/Documents"*|"$HOME/Downloads"*)
    echo "Note: move the taskbridge folder to $HOME/taskbridge first; macOS may block it from starting at login here." ;;
esac

PLIST="$HOME/Library/LaunchAgents/com.taskbridge.hub.plist"
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.taskbridge.hub</string>
  <key>ProgramArguments</key>
  <array><string>$PY</string><string>$APP_DIR/hub/server.py</string></array>
  <key>WorkingDirectory</key><string>$APP_DIR</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
</dict>
</plist>
EOF
launchctl unload "$PLIST" 2>/dev/null || true
launchctl load -w "$PLIST"
echo "[ok] TaskBridge starts when you log in and shows today's tasks once a day."
sleep 3
"$PY" "$APP_DIR/hub/server.py" --detach --open
"$PY" "$APP_DIR/hub/server.py" --info
echo
echo "Optional - show tasks when the Mac wakes up (opening the lid):"
echo "  brew install sleepwatcher && brew services start sleepwatcher"
echo "  printf '#!/bin/sh\n\"$PY\" \"$APP_DIR/hub/server.py\" --detach\n' > ~/.wakeup && chmod +x ~/.wakeup"
echo
echo "To remove: launchctl unload \"$PLIST\" && rm \"$PLIST\""
