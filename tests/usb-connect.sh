#!/usr/bin/env bash
# Set up USB port forwarding for Expo Go testing over adb.
# Plug the phone in (USB debugging on) and run:  bash tests/usb-connect.sh
# Then in Expo Go open http://localhost:8082 (manual URL) — see PHONE_TESTING.md.
set -euo pipefail

ADB="${ADB:-adb}"
BACKEND_PORT=8081
METRO_PORT=8082

echo "==> adb devices"
"$ADB" devices -l

# Wait briefly for a device to be authorized/online.
for i in $(seq 1 15); do
  state=$("$ADB" get-state 2>/dev/null || true)
  [ "$state" = "device" ] && break
  [ "$i" = "15" ] && {
    echo "ERROR: no device in 'device' state. Check USB debugging + 'Allow USB debugging' prompt." >&2
    exit 1
  }
  sleep 1
done

echo "==> clearing old forwards"
"$ADB" reverse --remove-all >/dev/null 2>&1 || true

echo "==> forwarding tcp:$BACKEND_PORT (backend) and tcp:$METRO_PORT (Metro)"
"$ADB" reverse "tcp:$BACKEND_PORT" "tcp:$BACKEND_PORT"
"$ADB" reverse "tcp:$METRO_PORT" "tcp:$METRO_PORT"

echo "==> active forwards"
"$ADB" reverse --list

echo
echo "USB forwarding ready. Next steps:"
echo "  1. Restart Metro with the localhost API URL:"
echo "       cd client && EXPO_PUBLIC_API_URL=http://localhost:$BACKEND_PORT npx expo start --port $METRO_PORT"
echo "  2. Expo Go -> Enter URL manually -> http://localhost:$METRO_PORT"
echo "  3. Log in +254700000001; OTP: grep 'otp issued' /tmp/opencode/tracparc-phone-server.log | tail -1"
