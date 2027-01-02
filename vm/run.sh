#!/usr/bin/env bash
set -uo pipefail
O="$PWD/vm-out"; mkdir -p "$O"; swiftc -O vm/probe.swift -o /tmp/probe || exit 1
ls /Applications | tr '\n' ' '
P=/tmp/profil/Default; mkdir -p "$P"; echo '{"browser":{"allow_javascript_apple_events":true}}' > "$P/Preferences"
defaults write com.apple.Safari AllowJavaScriptFromAppleEvents -bool true; defaults write com.apple.Safari IncludeDevelopMenu -bool true
python3 - <<'PY'
t=''.join(f'<p>Ligne {i} de la page</p>' for i in range(300))
open('/tmp/essai.html','w').write('<!doctype html><title>Essai</title><body style="font:20px sans-serif;margin:30px">'+t)
open('/tmp/essai.txt','w').write('\n'.join(f'Ligne {i} du texte' for i in range(600)))
PY
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --user-data-dir=/tmp/profil --no-first-run --no-default-browser-check --window-position=60,60 --window-size=900,660 file:///tmp/essai.html >/dev/null 2>&1 &
open -a Safari file:///tmp/essai.html; open -a TextEdit /tmp/essai.txt; open /usr/bin; open -a "Visual Studio Code" /tmp/essai.txt 2>/dev/null
sleep 25; (osascript -e 'tell application "Finder" to set current view of front window to list view' 2>&1 & p=$!; sleep 5; kill $p 2>/dev/null)
/tmp/probe & B=$!; ( sleep 100; kill $B 2>/dev/null ) & wait $B
screencapture -x "$O/fin.png"
