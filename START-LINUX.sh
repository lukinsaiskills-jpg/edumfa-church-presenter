#!/bin/sh
# Church presenter - start the full app on this computer at http://localhost:8765
# (microphone, output screens, camera, OBS and AI work there).
# Keep this terminal open while you use the app; close it when done.
cd "$(dirname "$0")" || exit 1
PORT=8765
URL="http://localhost:$PORT/"
echo ""
echo "Church presenter"
echo "================"
echo ""
echo "Starting the app on this computer at $URL"
echo "Keep this window open while you use the app."
echo "Close this window (or press Ctrl+C) when you are finished."
echo ""
if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 was not found. Install it with your package manager"
  echo "(for example: sudo apt install python3), then run this file again."
  echo "Or use the published https website instead."
  exit 1
fi
if ! python3 -c 'import socket,sys; s=socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); s.bind(("127.0.0.1", 8765)); s.close()' 2>/dev/null; then
  echo "Port $PORT is already in use - another copy may already be running."
  echo "Try opening $URL in Chrome or Edge; if the Church presenter"
  echo "appears, just use that tab. Otherwise close the other program"
  echo "and run this file again."
  exit 1
fi
# Open the browser a moment after the server starts.
(sleep 1; xdg-open "$URL" >/dev/null 2>&1) &
python3 -m http.server "$PORT" --bind 127.0.0.1
status=$?
if [ $status -ne 0 ]; then
  echo ""
  echo "The app could not start. Port $PORT may already be in use -"
  echo "another copy may already be running. Try opening $URL"
  echo "in Chrome or Edge; if the Church presenter appears, use that tab."
  echo "Otherwise close the other program and run this file again."
fi
exit $status
