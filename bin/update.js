// `freebrush update` : récupère la dernière version du code, réinstalle les dépendances
// si besoin, recompile FreeBrush.app, la réinstalle dans /Applications et la relance.
//   freebrush update            met tout à jour
//   freebrush update --check    dit seulement s'il y a une mise à jour
//   freebrush update --force    recompile l'app même si elle semble à jour
//   freebrush update --no-app   met à jour le code sans recompiler l'app
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.join(__dirname, '..');
const INSTALLED_APP = '/Applications/FreeBrush.app';
const STAMP = path.join(INSTALLED_APP, 'Contents', 'Resources', 'freebrush-commit');
const APP_PROCESS = 'FreeBrush.app/Contents/MacOS/FreeBrush';

const say = (msg) => console.log(`✦ ${msg}`);
const fail = (msg) => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};

// Lance une commande en affichant sa sortie ; renvoie true si elle a réussi.
function run(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });
  return !r.error && r.status === 0;
}

// Lance une commande sans rien afficher ; renvoie sa sortie, ou null en cas d'échec.
function read(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' });
  return !r.error && r.status === 0 ? r.stdout.trim() : null;
}

const short = (sha) => (sha ? sha.slice(0, 7) : '?');

// Révision du code local, telle que build-mac.sh l'inscrit dans l'app.
function currentRevision() {
  const head = read('git', ['rev-parse', 'HEAD']);
  const dirty = read('git', ['status', '--porcelain', '--untracked-files=no']);
  return dirty ? `${head}+dirty` : head;
}

function installedRevision() {
  try {
    return fs.readFileSync(STAMP, 'utf8').trim();
  } catch {
    return null;
  }
}

function binField(rev) {
  try {
    return JSON.stringify(JSON.parse(read('git', ['show', `${rev}:package.json`]) || '{}').bin);
  } catch {
    return null;
  }
}

module.exports = function update(args) {
  const checkOnly = args.includes('--check');
  const force = args.includes('--force');
  const skipApp = args.includes('--no-app') || process.platform !== 'darwin';

  if (read('git', ['rev-parse', '--is-inside-work-tree']) !== 'true') {
    fail(`${ROOT} n'est pas un dépôt git : impossible de récupérer les mises à jour.`);
  }
  const upstream = read('git', ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
  if (!upstream) {
    const branch = read('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
    fail(
      `La branche « ${branch} » ne suit aucune branche distante.\n` +
        `  Lance : git -C "${ROOT}" branch --set-upstream-to=origin/main`,
    );
  }

  say(`Recherche des mises à jour (${upstream})…`);
  if (!run('git', ['fetch', '--quiet'])) fail('Impossible de joindre le dépôt distant (connexion ?).');

  const before = read('git', ['rev-parse', 'HEAD']);
  const behind = Number(read('git', ['rev-list', '--count', 'HEAD..@{u}']) || 0);
  const ahead = Number(read('git', ['rev-list', '--count', '@{u}..HEAD']) || 0);

  if (checkOnly) {
    if (behind > 0) {
      say(`${behind} mise(s) à jour disponible(s) :`);
      run('git', ['--no-pager', 'log', '--oneline', '--no-decorate', 'HEAD..@{u}']);
      say('Lance `freebrush update` pour les installer.');
    } else {
      say(`Le code est à jour (${short(before)}).`);
    }
    if (process.platform === 'darwin') {
      const app = installedRevision();
      if (!fs.existsSync(INSTALLED_APP)) say("FreeBrush.app n'est pas installée.");
      else if (app !== currentRevision()) say(`FreeBrush.app est en retard sur le code (${short(app)}).`);
      else say('FreeBrush.app est à jour.');
    }
    return;
  }

  // 1. Code
  if (behind > 0) {
    if (ahead > 0) {
      fail(
        `Ta copie locale a ${ahead} commit(s) que le dépôt distant n'a pas : ` +
          'mise à jour automatique impossible.\n  Fusionne à la main avec `git pull`.',
      );
    }
    say(`Téléchargement de ${behind} mise(s) à jour…`);
    if (!run('git', ['pull', '--ff-only', '--autostash', '--quiet'])) {
      fail('`git pull` a échoué : regarde le message ci-dessus.');
    }
    run('git', ['--no-pager', 'log', '--oneline', '--no-decorate', `${before}..HEAD`]);
  } else {
    say(`Le code est déjà à jour (${short(before)}).`);
  }
  const after = read('git', ['rev-parse', 'HEAD']);

  // 2. Dépendances
  const changed = (read('git', ['diff', '--name-only', before, after]) || '').split('\n');
  const depsChanged = changed.includes('package.json') || changed.includes('package-lock.json');
  if (depsChanged || !fs.existsSync(path.join(ROOT, 'node_modules'))) {
    say('Installation des dépendances…');
    if (!run('npm', ['install', '--no-audit', '--no-fund'])) fail('`npm install` a échoué.');
  }

  // 3. Commandes terminal (si package.json en ajoute ou en renomme)
  if (before !== after && binField(before) !== binField(after)) {
    say('Mise à jour des commandes terminal…');
    if (!run('npm', ['link', '--no-audit', '--no-fund'])) {
      console.warn(`  ⚠ \`npm link\` a échoué : relance-le à la main dans ${ROOT}`);
    }
  }

  // 4. Application macOS
  if (skipApp) {
    if (process.platform !== 'darwin') say('Compilation de FreeBrush.app ignorée (macOS uniquement).');
    say('Mise à jour terminée.');
    return;
  }

  const target = currentRevision();
  const appRev = installedRevision();
  if (!force && fs.existsSync(INSTALLED_APP) && appRev === target) {
    say('FreeBrush.app est déjà à jour.');
    return;
  }

  const wasRunning = spawnSync('pgrep', ['-f', APP_PROCESS]).status === 0;
  say('Compilation et installation de FreeBrush.app…');
  if (!run('bash', [path.join('scripts', 'build-mac.sh'), '--install'])) {
    fail('La compilation a échoué : ton ancienne app est restée en place.');
  }

  if (wasRunning) {
    say('Relance de FreeBrush…');
    run('open', [INSTALLED_APP]);
  }
  say(`FreeBrush est à jour (${short(after)}).`);
};

module.exports.currentRevision = currentRevision;
module.exports.installedRevision = installedRevision;
