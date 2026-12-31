#!/usr/bin/env bash
# Essai de la vraie app dans la VM macOS (temporaire).
set -uo pipefail
O="$PWD/vm-out"; mkdir -p "$O"; ev="$O/ev"; swiftc -O vm/ev.swift -o "$ev" || exit 1
"$ev" access; sw_vers
if [ -n "${APP_SRC:-}" ]; then ditto "$APP_SRC" /Applications/FreeBrush.app; else
gh release download v1.9.0 -p '*.dmg' -D "$O/d" && hdiutil attach -nobrowse -mountpoint /tmp/fb "$O"/d/*.dmg >/dev/null && ditto /tmp/fb/FreeBrush.app /Applications/FreeBrush.app; hdiutil detach /tmp/fb >/dev/null; rm -rf "$O/d"; fi
xattr -cr /Applications/FreeBrush.app
for DB in "$HOME/Library/Application Support/com.apple.TCC/TCC.db" "/Library/Application Support/com.apple.TCC/TCC.db"; do
 for T in com.google.Chrome com.apple.Safari; do sudo sqlite3 "$DB" "
  CREATE TEMP TABLE t AS SELECT * FROM access WHERE service='kTCCServiceAppleEvents' AND auth_value=2;
  UPDATE t SET indirect_object_identifier_type=0, indirect_object_identifier='$T', indirect_object_code_identity=NULL;
  INSERT OR IGNORE INTO access SELECT DISTINCT * FROM t;
  UPDATE t SET client='com.freebrush.app', client_type=0, csreq=NULL;
  INSERT OR REPLACE INTO access SELECT * FROM t LIMIT 1;"; done; done; sudo killall tccd
mkdir -p "$HOME/Library/Application Support/FreeBrush"
echo '{"sticky":true,"tool":"pen","size":9,"showHints":false}' > "$HOME/Library/Application Support/FreeBrush/settings.json"
P="$O/profil/Default"; mkdir -p "$P"; echo '{"browser":{"allow_javascript_apple_events":true}}' > "$P/Preferences"
python3 - > "$O/essai.html" <<'PY'
print('<!doctype html><title>Essai</title><body style="font:20px sans-serif;margin:30px">'+''.join(f'<p>Ligne {i} de la page</p>' for i in range(200)))
PY
FB=/Applications/FreeBrush.app/Contents/MacOS/FreeBrush
shot(){ screencapture -x "$O/$1.png"; }
rm -rf "$O/essai.txt"; seq 1 400 > "$O/essai.txt"
Q='JSON.stringify({y:Math.round(scrollY),n:document.querySelectorAll("freebrush-layer canvas").length+(window.__freebrushPage?100:0),top:(e=>e&&Math.round(e.getBoundingClientRect().top))((document.querySelector("freebrush-layer")||{shadowRoot:null}).shadowRoot?.querySelector("canvas")||document.querySelector("freebrush-layer canvas"))})'
essai(){ # navigateur, préfixe
 js(){ if [ "$1" = Safari ]; then osascript -e "tell application \"Safari\" to do JavaScript \"${Q//\"/\\\"}\" in current tab of front window"; else osascript -e "tell application \"Google Chrome\" to execute active tab of front window javascript \"${Q//\"/\\\"}\""; fi 2>&1; }
 B="$1"; N="$2"; say(){ echo "[$N] $1 : $(js "$B")"; }
 osascript -e "tell application \"$B\" to activate" -e "tell application \"$B\" to set bounds of front window to {60, 60, 960, 720}"; sleep 2
 "$ev" move 500 400; say "départ"; "$ev" wheel 3 60; sleep 1; say "molette sans FreeBrush"
 "$FB" draw; sleep 3; "$ev" wins; shot "$N-1-dessin"
 "$ev" drag 300 350 600 420; sleep 2.5; say "trait posé"; shot "$N-2-trait"
 "$ev" wheel 10 60; sleep .3; say "10 crans"; shot "$N-3-molette"; sleep 1.5
 "$ev" wheel 1 10; sleep 1.5; say "1 cran seul"; "$ev" wheel 1 10; sleep 1.5; say "1 cran seul"
 "$ev" pad 40; sleep 1.5; say "geste trackpad"; "$ev" pad 40; sleep .1; "$ev" pad 40; sleep 1.5; say "deux gestes rapprochés"; shot "$N-4-trackpad"
 "$ev" wheel 4 60; "$ev" drag 300 500 600 560; sleep 2.5; say "trait juste après la molette"; shot "$N-5-second"
 "$ev" wheel 5 60; sleep 1.5; say "molette encore"; shot "$N-6-fin"
 "$FB" draw; sleep 2; say "sortie du mode dessin"; }
open -a /Applications/FreeBrush.app --stdout "$O/app.log" --stderr "$O/app.log"; sleep 5; shot 0-app
osascript -e 'tell application "System Events" to tell process "FreeBrush" to click button 1 of window 1' 2>&1 | head -1
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --user-data-dir="$O/profil" --no-first-run --no-default-browser-check "file://$O/essai.html" >/dev/null 2>&1 &
C=$!; sleep 7; essai "Google Chrome" chrome; kill $C; sleep 2
defaults write com.apple.Safari AllowJavaScriptFromAppleEvents -bool true; defaults write com.apple.Safari IncludeDevelopMenu -bool true
defaults write -g WebKitDeveloperExtras -bool true
open -a Safari "file://$O/essai.html"; sleep 8; essai Safari safari
osascript -e 'tell application "Safari" to quit'; open -a TextEdit "$O/essai.txt"; sleep 4
osascript -e 'tell application "TextEdit" to set bounds of front window to {60, 60, 960, 720}'; "$ev" move 500 400
pos(){ echo "[textedit] $1 : $(osascript -e 'tell application "System Events" to tell process "TextEdit" to get value of scroll bar 1 of scroll area 1 of window 1' 2>&1)"; }
pos départ; "$FB" draw; sleep 2; "$ev" drag 300 350 600 420; sleep 1.5; "$ev" wheel 5 60; sleep 1.5; pos "5 crans"; "$ev" pad 40; sleep 1.5; pos "geste"; "$ev" pad 40; sleep .2; "$ev" pad 40; sleep 1.5; pos "deux gestes"; shot textedit
echo "--- journal de l'app"; cat "$O/app.log"; rm -rf "$O/profil" "$ev"
