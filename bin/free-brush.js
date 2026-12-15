#!/usr/bin/env node
// Commande `freebrush` (alias `free-brush`) : lance FreeBrush en arrière-plan (le terminal reste libre).
//   freebrush            lance l'app (ou ouvre les réglages si elle tourne déjà)
//   freebrush draw       bascule le mode dessin
//   freebrush write      ouvre le mode dessin sur l'outil Texte
//   freebrush clear      efface les dessins
//   freebrush quit       quitte l'app
//   freebrush update     met à jour le code et FreeBrush.app (voir bin/update.js)
//   freebrush dmg        crée un .dmg à partager et l'affiche dans le Finder
//   freebrush dir        affiche le dossier du code (cd "$(freebrush dir)")
//   freebrush --version  affiche la version du code et de l'app installée
//   freebrush --foreground   garde l'app attachée au terminal (logs)
//   freebrush --dev          lance les sources même si FreeBrush.app est installée
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const args = process.argv.slice(2);

if (args.includes('-h') || args.includes('--help')) {
  console.log(`FreeBrush — dessine directement sur ton écran

Usage :
  freebrush                 lancer l'app (ou ouvrir les réglages)
  freebrush draw            activer / désactiver le mode dessin
  freebrush write           écrire sur l'écran (outil Texte)
  freebrush clear           effacer les dessins
  freebrush quit            quitter l'app
  freebrush update          mettre à jour le code et FreeBrush.app
  freebrush update --check  voir s'il y a une mise à jour, sans l'installer
  freebrush update --force  recompiler l'app même si elle semble à jour
  freebrush update --no-app mettre à jour le code sans recompiler l'app
  freebrush dmg             créer un .dmg à partager (tous les Mac)
  freebrush dmg --native    .dmg pour ce type de Mac seulement (plus léger)
  freebrush dir             afficher le dossier du code
  freebrush --version       afficher la version installée
  freebrush --foreground    rester attaché au terminal
  freebrush --dev           lancer les sources au lieu de l'app installée`);
  process.exit(0);
}

if (args[0] === 'update') {
  require('./update')(args.slice(1));
  process.exit(0);
}

if (args[0] === 'dir') {
  console.log(path.join(__dirname, '..'));
  process.exit(0);
}

if (args[0] === 'dmg') {
  if (process.platform !== 'darwin') {
    console.error('✖ Le .dmg ne peut être créé que sur un Mac.');
    process.exit(1);
  }
  const { spawnSync } = require('node:child_process');
  const root = path.join(__dirname, '..');
  const native = args.includes('--native');
  const buildArgs = [path.join(root, 'scripts', 'build-mac.sh'), '--dmg'];
  if (!native) buildArgs.push('--universal');
  const r = spawnSync('bash', buildArgs, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error('✖ La création du .dmg a échoué : envoie le message ci-dessus à Jarvis.');
    process.exit(1);
  }
  const arch = native ? (process.arch === 'arm64' ? 'arm64' : 'x64') : 'universal';
  const dmg = path.join(root, 'dist', `FreeBrush-${require('../package.json').version}-${arch}.dmg`);
  if (fs.existsSync(dmg)) spawnSync('open', ['-R', dmg]); // le montre dans le Finder
  process.exit(0);
}

if (args.includes('-v') || args.includes('--version')) {
  const { version } = require('../package.json');
  const { currentRevision, installedRevision } = require('./update');
  const short = (rev) => (rev ? rev.slice(0, 7) + (rev.endsWith('+dirty') ? '+modifs' : '') : null);
  console.log(`FreeBrush ${version}`);
  console.log(`  code           ${short(currentRevision()) || 'hors git'}`);
  if (process.platform === 'darwin') {
    console.log(`  FreeBrush.app  ${short(installedRevision()) || 'non installée (ou compilée avant le suivi de version)'}`);
  }
  process.exit(0);
}

const foreground = args.includes('--foreground');
const forceDev = args.includes('--dev');
const appArgs = args.filter((a) => a !== '--foreground' && a !== '--dev');

// On préfère l'app compilée (npm run build:install) ; sinon on compile et lance les sources.
const INSTALLED = [
  '/Applications/FreeBrush.app',
  path.join(os.homedir(), 'Applications', 'FreeBrush.app'),
].map((p) => path.join(p, 'Contents', 'MacOS', 'FreeBrush'));

let command = !forceDev && INSTALLED.find((p) => fs.existsSync(p));
const commandArgs = appArgs;

if (!command) {
  // Sources : le cœur Rust (src-tauri) se compile en mode debug, les pages sont intégrées.
  const { spawnSync } = require('node:child_process');
  const root = path.join(__dirname, '..');
  const cargoBin = path.join(os.homedir(), '.cargo', 'bin');
  const env = { ...process.env, PATH: `${cargoBin}${path.delimiter}${process.env.PATH || ''}` };
  console.log('✦ Compilation des sources (Rust)…');
  const r = spawnSync(
    'cargo',
    ['build', '--quiet', '--manifest-path', path.join(root, 'src-tauri', 'Cargo.toml'), '--features', 'tauri/custom-protocol'],
    { stdio: 'inherit', env }
  );
  if (r.error || r.status !== 0) {
    console.error(
      r.error && r.error.code === 'ENOENT'
        ? "✖ Rust est introuvable. Installe-le avec : curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y"
        : '✖ La compilation a échoué : regarde le message ci-dessus.'
    );
    process.exit(1);
  }
  command = path.join(root, 'src-tauri', 'target', 'debug', process.platform === 'win32' ? 'FreeBrush.exe' : 'FreeBrush');
}

const env = { ...process.env };

const child = spawn(command, commandArgs, {
  detached: !foreground,
  stdio: foreground ? 'inherit' : 'ignore',
  env,
});

if (foreground) {
  child.on('exit', (code) => process.exit(code ?? 0));
} else {
  child.unref();
  const cmd = appArgs[0];
  const msg =
    cmd === 'draw'
      ? 'mode dessin basculé'
      : cmd === 'write'
        ? 'outil Texte prêt, tape ton texte'
        : cmd === 'clear'
        ? 'dessins effacés'
        : cmd === 'quit'
          ? 'fermeture'
          : 'lancé — l’icône pinceau est dans la barre de menus';
  console.log(`✦ FreeBrush : ${msg}`);
}
