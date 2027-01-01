#!/usr/bin/env bash
# Compile FreeBrush en vraie application macOS : dist/FreeBrush-darwin-<arch>/FreeBrush.app
#   npm run build            compile
#   npm run build:install    compile puis installe dans /Applications
#   npm run build:dmg        compile puis crée dist/FreeBrush-<version>-<arch>.dmg à partager
# Options combinables : --install, --dmg, --universal (une seule app pour Mac Apple Silicon et Intel)
#
# Le cœur de l'app est en Rust (Tauri, dossier src-tauri) : il faut Rust sur le Mac.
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

# Rust : rustup l'installe dans ~/.cargo, que le shell n'a pas toujours dans son PATH.
[ -d "$HOME/.cargo/bin" ] && export PATH="$HOME/.cargo/bin:$PATH"
if ! command -v cargo >/dev/null 2>&1; then
  echo "✖ Rust est introuvable : FreeBrush se compile désormais avec Rust (Tauri)." >&2
  echo "  Installe-le une fois avec :" >&2
  echo "    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y" >&2
  echo "  puis relance cette commande dans un nouveau terminal." >&2
  exit 1
fi
[ -d node_modules/@tauri-apps/cli ] || npm install --no-audit --no-fund

TARGET_ARGS=()
BUNDLE_DIR="src-tauri/target/release/bundle/macos"
if [ "$UNIVERSAL" = 1 ]; then
  if command -v rustup >/dev/null 2>&1; then
    rustup target add aarch64-apple-darwin x86_64-apple-darwin >/dev/null
  fi
  TARGET_ARGS=(--target universal-apple-darwin)
  BUNDLE_DIR="src-tauri/target/universal-apple-darwin/release/bundle/macos"
fi

echo "✦ Compilation ($ARCH)"
# (forme compatible avec le bash 3.2 de macOS quand le tableau est vide)
npx tauri build --bundles app ${TARGET_ARGS[@]+"${TARGET_ARGS[@]}"} --ci

rm -rf "$OUT" && mkdir -p "$OUT"
ditto --norsrc --noextattr "$BUNDLE_DIR/FreeBrush.app" "$APP"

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
  [ "$ARCH" = universal ] && echo "  Tag de la Release, à recopier tel quel : v$VERSION" || true
fi
