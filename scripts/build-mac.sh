#!/usr/bin/env bash
# Compile FreeBrush en vraie application macOS : dist/FreeBrush-darwin-<arch>/FreeBrush.app
#   npm run build            compile
#   npm run build:install    compile puis installe dans /Applications
#   npm run build:dmg        compile puis crée dist/FreeBrush-<version>-<arch>.dmg à partager
# Options combinables : --install, --dmg, --universal (une seule app pour Mac Apple Silicon et Intel)
set -euo pipefail
cd "$(dirname "$0")/.."

INSTALL=0 DMG=0 UNIVERSAL=0
for arg in "$@"; do
  case "$arg" in
    --install) INSTALL=1 ;;
    --dmg) DMG=1 ;;
    --universal) UNIVERSAL=1 ;;
    *) echo "Option inconnue : $arg (attendu : --install, --dmg, --universal)" >&2; exit 1 ;;
  esac
done

ARCH="$(uname -m)"
[ "$ARCH" = "x86_64" ] && ARCH="x64"
[ "$UNIVERSAL" = 1 ] && ARCH="universal"
OUT="dist/FreeBrush-darwin-$ARCH"
APP="$OUT/FreeBrush.app"

# FreeBrush doit tourner sur macOS 12.7.8 (Monterey) : Electron 44 et plus exige macOS 13.
# On refuse de compiler une app qui ne s'ouvrirait pas sur Monterey.
ELECTRON_MAJOR="$(node -p "require('electron/package.json').version.split('.')[0]")"
if [ "$ELECTRON_MAJOR" -ge 44 ]; then
  echo "✖ Electron $ELECTRON_MAJOR exige macOS 13 : FreeBrush ne s'ouvrirait plus sur Monterey." >&2
  echo "  Garde Electron 43 dans package.json (\"electron\": \"~43.9.1\") puis relance npm install." >&2
  exit 1
fi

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
# Retire les attributs étendus (FinderInfo, provenance…) que macOS ou iCloud Drive
# posent sur les fichiers : codesign les refuse (« resource fork, Finder information,
# or similar detritus not allowed »), ce qui arrive quand le dossier est sur un Bureau synchronisé.
xattr -cr "$APP"
codesign --force --deep --sign - "$APP"
codesign --verify --deep "$APP"

MIN_OS="$(/usr/libexec/PlistBuddy -c 'Print :LSMinimumSystemVersion' "$APP/Contents/Info.plist" 2>/dev/null || echo '?')"
echo "✦ Prêt : $APP ($(du -sh "$APP" | cut -f1), macOS $MIN_OS minimum)"

if [ "$INSTALL" = 1 ]; then
  pkill -f "FreeBrush.app/Contents/MacOS/FreeBrush" 2>/dev/null || true
  rm -rf /Applications/FreeBrush.app
  ditto --norsrc --noextattr "$APP" /Applications/FreeBrush.app
  echo "✦ Installé dans /Applications/FreeBrush.app"
fi

if [ "$DMG" = 1 ]; then
  VERSION="$(node -p "require('./package.json').version")"
  DMG_PATH="dist/FreeBrush-$VERSION-$ARCH.dmg"
  STAGE="build/dmg"
  echo "✦ Image disque"
  rm -rf "$STAGE" && mkdir -p "$STAGE"
  ditto --norsrc --noextattr "$APP" "$STAGE/FreeBrush.app"
  ln -s /Applications "$STAGE/Applications"
  cp scripts/dmg-lisez-moi.txt "$STAGE/Si macOS bloque l’ouverture.txt"
  rm -f "$DMG_PATH"
  # macOS (antivirus XProtect, Spotlight) bloque parfois l'image en cours d'écriture :
  # hdiutil échoue alors avec « Resource busy ». Fréquent sur les Mac de GitHub.
  # On réessaie un peu plus tard.
  TRIES=5
  for TRY in $(seq 1 "$TRIES"); do
    hdiutil create -volname "FreeBrush" -srcfolder "$STAGE" -fs HFS+ -format UDZO -ov "$DMG_PATH" >/dev/null && break
    if [ "$TRY" -eq "$TRIES" ]; then
      echo "✦ hdiutil échoue toujours après $TRIES essais" >&2
      exit 1
    fi
    echo "✦ hdiutil occupé, nouvel essai dans $((TRY * 5)) s ($TRY/$TRIES)"
    rm -f "$DMG_PATH"
    sleep $((TRY * 5))
  done
  rm -rf "$STAGE"
  echo "✦ Prêt à partager : $DMG_PATH ($(du -sh "$DMG_PATH" | cut -f1))"
fi
