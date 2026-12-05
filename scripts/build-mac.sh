#!/usr/bin/env bash
# Compile FreeBrush en vraie application macOS : dist/FreeBrush-darwin-<arch>/FreeBrush.app
#   npm run build            compile
#   npm run build:install    compile puis installe dans /Applications
set -euo pipefail
cd "$(dirname "$0")/.."

ARCH="$(uname -m)"
[ "$ARCH" = "x86_64" ] && ARCH="x64"
OUT="dist/FreeBrush-darwin-$ARCH"
APP="$OUT/FreeBrush.app"

echo "✦ Icône"
npx electron scripts/make-icon.js >/dev/null
ICONSET="build/FreeBrush.iconset"
rm -rf "$ICONSET" && mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s build/icon.png --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  d=$((s * 2))
  sips -z $d $d build/icon.png --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o build/icon.icns

echo "✦ Packaging ($ARCH)"
npx electron-packager . FreeBrush \
  --platform=darwin \
  --arch="$ARCH" \
  --icon=build/icon.icns \
  --out=dist \
  --overwrite \
  --app-bundle-id=com.freebrush.app \
  --app-category-type=public.app-category.productivity \
  --app-copyright="FreeBrush" \
  --ignore='^/(dist|build|scripts|bin|node_modules)(/|$)' \
  --ignore='^/(README\.md|\.gitignore)$' \
  >/dev/null

# Révision du code compilé : `freebrush update` s'en sert pour savoir si l'app est à jour.
REV="$(git rev-parse HEAD 2>/dev/null || echo unknown)"
[ -n "$(git status --porcelain --untracked-files=no 2>/dev/null)" ] && REV="$REV+dirty"
echo "$REV" > "$APP/Contents/Resources/freebrush-commit"

echo "✦ Signature locale (ad hoc)"
codesign --force --deep --sign - "$APP" 2>/dev/null
codesign --verify --deep "$APP"

echo "✦ Prêt : $APP ($(du -sh "$APP" | cut -f1))"

if [ "${1:-}" = "--install" ]; then
  pkill -f "FreeBrush.app/Contents/MacOS/FreeBrush" 2>/dev/null || true
  rm -rf /Applications/FreeBrush.app
  ditto "$APP" /Applications/FreeBrush.app
  echo "✦ Installé dans /Applications/FreeBrush.app"
fi
