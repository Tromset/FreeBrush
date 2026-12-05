#!/usr/bin/env node
// Commande `free-brush` : lance FreeBrush en arrière-plan (le terminal reste libre).
//   free-brush            lance l'app (ou ouvre les réglages si elle tourne déjà)
//   free-brush draw       bascule le mode dessin
//   free-brush write      ouvre le mode dessin sur l'outil Texte
//   free-brush clear      efface les dessins
//   free-brush quit       quitte l'app
//   free-brush --foreground   garde l'app attachée au terminal (logs)
//   free-brush --dev          lance les sources même si FreeBrush.app est installée
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const args = process.argv.slice(2);

if (args.includes('-h') || args.includes('--help')) {
  console.log(`FreeBrush — dessine directement sur ton écran

Usage :
  free-brush              lancer l'app (ou ouvrir les réglages)
  free-brush draw         activer / désactiver le mode dessin
  free-brush write        écrire sur l'écran (outil Texte)
  free-brush clear        effacer les dessins
  free-brush quit         quitter l'app
  free-brush --foreground rester attaché au terminal
  free-brush --dev        lancer les sources au lieu de l'app installée`);
  process.exit(0);
}

const foreground = args.includes('--foreground');
const forceDev = args.includes('--dev');
const appArgs = args.filter((a) => a !== '--foreground' && a !== '--dev');

// On préfère l'app compilée (npm run build:install) ; sinon on lance les sources avec Electron.
const INSTALLED = [
  '/Applications/FreeBrush.app',
  path.join(os.homedir(), 'Applications', 'FreeBrush.app'),
].map((p) => path.join(p, 'Contents', 'MacOS', 'FreeBrush'));

let command = !forceDev && INSTALLED.find((p) => fs.existsSync(p));
let commandArgs = appArgs;

if (!command) {
  try {
    command = require('electron'); // chemin vers le binaire Electron
  } catch {
    console.error("Electron est introuvable. Lance d'abord `npm install` dans le dossier FreeBrush.");
    process.exit(1);
  }
  commandArgs = [path.join(__dirname, '..'), ...appArgs];
}

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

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
