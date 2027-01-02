#!/usr/bin/env bash
set -uo pipefail
O="$PWD/vm-out"; mkdir -p "$O"
lim(){ perl -e 'alarm shift; exec @ARGV' "$@"; }
swiftc -O vm/probe.swift -o /tmp/probe || exit 1
ls /Applications | tr '\n' ' '
P=/tmp/profil/Default; mkdir -p "$P" /tmp/ff; echo '{"browser":{"allow_javascript_apple_events":true}}' > "$P/Preferences"
defaults write com.apple.Safari AllowJavaScriptFromAppleEvents -bool true; defaults write com.apple.Safari IncludeDevelopMenu -bool true
python3 - <<'PY'
t=''.join(f'<p>Ligne {i} de la page</p>' for i in range(300))
open('/tmp/essai.html','w').write('<!doctype html><title>Essai</title><body style="font:20px sans-serif;margin:30px">'+t)
open('/tmp/essai.txt','w').write('\n'.join(f'Ligne {i} du texte' for i in range(600)))
PY
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --user-data-dir=/tmp/profil --no-first-run --no-default-browser-check file:///tmp/essai.html >/dev/null 2>&1 &
for a in Safari; do f=/tmp/essai.txt; [ $a = Safari ] && f=/tmp/essai.html; lim 15 open -a $a $f; done
/Applications/Firefox.app/Contents/MacOS/firefox -no-remote -profile /tmp/ff /tmp/essai.html >/dev/null 2>&1 &
sleep 20; echo prêt
lim 130 /tmp/probe
lim 10 screencapture -x "$O/fin.png"
pkill -9 -f "Google Chrome"; pkill -9 Safari; pkill -9 firefox; exit 0
