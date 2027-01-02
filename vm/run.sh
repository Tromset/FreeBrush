#!/usr/bin/env bash
set -uo pipefail
O="$PWD/vm-out"; mkdir -p "$O"
lim(){ perl -e 'alarm shift; exec @ARGV' "$@"; }
swiftc -O vm/probe.swift -o /tmp/probe || exit 1
FB="$PWD/src-tauri/target/debug/FreeBrush"
mkdir -p /tmp/profil "$HOME/Library/Application Support/FreeBrush"
echo '{"sticky":false,"showHints":false,"size":9}' > "$HOME/Library/Application Support/FreeBrush/settings.json"
python3 - <<'PY'
t=''.join(f'<p>Ligne {i} de la page, avec assez de texte pour remplir toute la largeur de la fenetre ouverte a cet endroit precis</p>' for i in range(300))
open('/tmp/essai.html','w').write('<!doctype html><title>Essai</title><body style="font:20px sans-serif;margin:30px">'+t)
open('/tmp/essai.txt','w').write('\n'.join(f'Ligne {i} du texte avec assez de mots pour remplir toute la ligne de la fenetre du document ouvert' for i in range(600)))
PY
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --user-data-dir=/tmp/profil --no-first-run --no-default-browser-check file:///tmp/essai.html >/dev/null 2>&1 &
"$FB" > "$O/app.log" 2>&1 &
sleep 12
osascript -e 'tell application "System Events" to keystroke "w" using command down' >/dev/null 2>&1 & 
sleep 3
lim 200 /tmp/probe "$O" "$FB"
echo "--- journal"; head -c 90000 "$O/app.log"
pkill -9 -f "Google Chrome"; pkill -9 Safari; pkill -9 FreeBrush; exit 0
