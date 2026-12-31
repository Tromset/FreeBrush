#!/usr/bin/env bash
# Mode sticky, sur un vrai Mac : ouvre Chrome sur une page d'essai, y pose un dessin par le
# même chemin que l'app (src-tauri/src/pages.rs), fait défiler et vérifie qu'il suit.
# Chrome tourne avec un profil jetable : le tien n'est pas touché. Il doit être fermé.
set -euo pipefail
cd "$(dirname "$0")/.."

CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
[ -x "$CHROME" ] || { echo "✖ Google Chrome est introuvable." >&2; exit 1; }
if pgrep -x "Google Chrome" >/dev/null; then
  echo "✖ Ferme d'abord Google Chrome." >&2
  exit 1
fi

DIR="$(mktemp -d)"
PID=""
cleanup() {
  [ -n "$PID" ] && kill "$PID" 2>/dev/null || true
  sleep 1
  rm -rf "$DIR" 2>/dev/null || true
}
trap cleanup EXIT

# « Autoriser JavaScript dans les événements Apple », coché d'avance.
mkdir -p "$DIR/profil/Default"
echo '{"browser":{"allow_javascript_apple_events":true}}' > "$DIR/profil/Default/Preferences"
printf '<!doctype html><title>Essai FreeBrush</title><body style="height:4000px">Essai' > "$DIR/essai.html"

"$CHROME" --user-data-dir="$DIR/profil" --no-first-run --no-default-browser-check \
  --window-position=40,60 --window-size=900,700 "file://$DIR/essai.html" >/dev/null 2>&1 &
PID=$!
sleep 6

FB_BUNDLE=com.google.Chrome cargo test --manifest-path src-tauri/Cargo.toml -- --ignored --nocapture pose_un_dessin
