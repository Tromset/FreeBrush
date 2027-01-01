const api = window.freebrush;
const ICONS = window.FB_ICONS;
const FONTS = window.FB_FONTS;
const COLORS = window.FB_COLORS;
const I18N = window.FB_I18N;
const isMac = api.platform === 'darwin';
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

const MOD = isMac ? '⌘' : 'Ctrl';

let settings = {};

// ---------------------------------------------------------------------------
// Icônes + navigation
// ---------------------------------------------------------------------------
$('#logo').innerHTML = window.FB_LOGO(30);
$('#about-logo').innerHTML = window.FB_LOGO(56);
for (const el of $$('[data-icon]')) {
  el.innerHTML = ICONS[el.dataset.icon];
}

// Pastille décorative qui glisse jusqu'au bouton actif (menu et contrôles segmentés).
function movePill(box, instant) {
  const pill = box.querySelector(':scope > .pill');
  const b = box.querySelector('button.active');
  // Masqué ou sans choix actif : le prochain placement se fera sans glissement.
  if (!box.offsetWidth || !b) return pill.classList.remove('on', 'ready');
  if (instant) pill.classList.remove('ready');
  pill.style.width = `${b.offsetWidth}px`;
  pill.style.height = `${b.offsetHeight}px`;
  pill.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
  pill.classList.add('on');
  if (!pill.classList.contains('ready')) {
    pill.offsetWidth; // fige la position avant d'activer la transition
    pill.classList.add('ready');
  }
}
// Se déclenche aussi quand une section masquée redevient visible.
const pillSizes = new ResizeObserver((entries) => entries.forEach((e) => movePill(e.target, true)));
for (const box of $$('#nav, .segmented[data-setting]')) {
  const pill = document.createElement('i');
  pill.className = 'pill';
  pill.setAttribute('aria-hidden', 'true');
  box.prepend(pill);
  pillSizes.observe(box);
}

function showSection(id) {
  const next = document.getElementById(id);
  if (!next) return;
  // Sens du glissement : vers le bas de la liste, la section arrive d'en bas.
  const all = [...$$('section')];
  const prev = all.findIndex((s) => s.classList.contains('active'));
  if (all[prev] !== next) {
    next.classList.toggle('from-above', all.indexOf(next) < prev);
    $('.content').scrollTop = 0;
    if (id === 'tuto') window.FB_TUTO.replay();
  }
  for (const b of $$('#nav button')) b.classList.toggle('active', b.dataset.section === id);
  for (const s of $$('section')) s.classList.toggle('active', s.id === id);
  movePill($('#nav'));
}
for (const btn of $$('#nav button')) {
  btn.addEventListener('click', () => showSection(btn.dataset.section));
}
api.onSection(showSection);

// ---------------------------------------------------------------------------
// Raccourci
// ---------------------------------------------------------------------------
function pretty(accel) {
  if (!accel) return 'Aucun';
  const map = isMac
    ? { Control: '⌃', Alt: '⌥', Option: '⌥', Shift: '⇧', Command: '⌘', CommandOrControl: '⌘', Super: '⌘' }
    : { Control: 'Ctrl + ', Alt: 'Alt + ', Shift: 'Maj + ', Super: 'Win + ', CommandOrControl: 'Ctrl + ' };
  const parts = accel.split('+');
  return parts.map((k) => map[k] ?? (k === 'Space' ? I18N.t('Espace') : k)).join(isMac ? ' ' : '');
}

const CODE_MAP = {
  Space: 'Space',
  Enter: 'Return',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  Backslash: '\\',
  Comma: ',',
  Period: '.',
  Slash: '/',
};

// On lit e.code (touche physique), comme le raccourci global du cœur Rust.
function keyFromCode(code) {
  let m;
  if ((m = /^Key([A-Z])$/.exec(code))) return m[1];
  if ((m = /^Digit([0-9])$/.exec(code))) return m[1];
  if ((m = /^Numpad([0-9])$/.exec(code))) return `num${m[1]}`;
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  return CODE_MAP[code] || null;
}

const shortcutBtn = $('#shortcut');
const shortcutErr = $('#shortcut-error');
let recording = false;

function renderShortcut() {
  shortcutBtn.classList.toggle('recording', recording);
  shortcutBtn.textContent = recording ? 'Appuie sur une combinaison…' : pretty(settings.shortcut);
}

function showError(msg) {
  shortcutErr.hidden = !msg;
  shortcutErr.textContent = msg || '';
}

async function startRecording() {
  if (recording) return;
  recording = true;
  showError('');
  renderShortcut();
  await api.suspendShortcut();
}

async function stopRecording(accel) {
  if (!recording) return;
  recording = false;
  if (accel && accel !== settings.shortcut) {
    const res = await api.setSettings({ shortcut: accel });
    settings = res.settings;
    if (!res.ok) showError(res.error);
  }
  await api.resumeShortcut();
  renderShortcut();
}

shortcutBtn.addEventListener('click', startRecording);
shortcutBtn.addEventListener('blur', () => stopRecording(null));

window.addEventListener('keydown', (e) => {
  if (!recording) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.key === 'Escape') return stopRecording(null);

  const key = keyFromCode(e.code);
  if (!key) return; // seulement des modificateurs pour l'instant

  const mods = [];
  if (e.ctrlKey) mods.push('Control');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push(isMac ? 'Command' : 'Super');

  const isFn = /^F\d+$/.test(key);
  if (!mods.length && !isFn) {
    showError('Ajoute au moins un modificateur (⌃ ⌥ ⇧ ⌘) pour ne pas bloquer une touche normale.');
    return;
  }
  if (mods.length === 1 && mods[0] === 'Shift' && !isFn) {
    showError('Maj seule taperait une majuscule : ajoute ⌃, ⌥ ou ⌘.');
    return;
  }
  stopRecording([...mods, key].join('+'));
});

$('#try').addEventListener('click', () => api.toggleDraw());

// ---------------------------------------------------------------------------
// Contrôles génériques
// ---------------------------------------------------------------------------
async function set(patch) {
  const res = await api.setSettings(patch);
  settings = res.settings;
  render();
}

for (const seg of $$('.segmented[data-setting]')) {
  for (const b of seg.querySelectorAll('button')) {
    b.addEventListener('click', () => {
      const patch = { [seg.dataset.setting]: b.dataset.value };
      // Choisir « En bas » ou « En haut » ramène aussi une barre déplacée à la main.
      if (seg.dataset.setting === 'toolbarPosition') patch.toolbarSpot = null;
      set(patch);
    });
  }
}

for (const input of $$('input[type=checkbox][data-setting]')) {
  input.addEventListener('change', () => set({ [input.dataset.setting]: input.checked }));
}

const language = $('#language');
language.addEventListener('change', () => set({ language: language.value }));
// Les boutons changent de largeur avec la langue : les pastilles se recalent.
I18N.onChange(() => settings.shortcut !== undefined && render());

// Les 8 couleurs de la palette, la couleur actuelle si elle n'en fait pas partie, et
// « Autre » : le sélecteur de couleurs du système.
const swatches = $('#swatches');
function swatch(c, title) {
  const b = document.createElement('button');
  b.innerHTML = '<i></i>';
  b.style.setProperty('--c', c);
  b.dataset.color = c;
  b.title = title;
  b.addEventListener('click', () => set({ color: c }));
  return b;
}
const otherColor = document.createElement('label');
otherColor.className = 'other-color';
otherColor.title = 'Autre couleur…';
otherColor.innerHTML = `${ICONS.plus}<input type="color" />`;
const otherInput = otherColor.querySelector('input');
otherInput.addEventListener('change', () => set({ color: otherInput.value }));

function renderSwatches() {
  const palette = COLORS.sanitizePalette(settings.palette);
  const list = palette.map((c, i) => swatch(c, `Couleur ${i + 1} · #${c.slice(1).toUpperCase()}`));
  const color = COLORS.normalize(settings.color);
  if (color && !palette.some((c) => COLORS.same(c, color))) {
    list.push(swatch(color, `Couleur personnalisée · #${color.slice(1).toUpperCase()}`));
  }
  // On ne reconstruit que si les couleurs changent : l'anneau peut ainsi faire sa transition.
  const old = [...swatches.querySelectorAll('button')];
  if (old.map((b) => b.dataset.color).join() !== list.map((b) => b.dataset.color).join()) {
    swatches.replaceChildren(...list, otherColor);
  }
  for (const b of swatches.querySelectorAll('button')) b.classList.toggle('active', COLORS.same(b.dataset.color, color));
  if (color) otherInput.value = color;
  $('#palette-reset').disabled = palette.every((c, i) => COLORS.same(c, COLORS.DEFAULT_PALETTE[i]));
}
$('#palette-reset').addEventListener('click', () => set({ palette: COLORS.DEFAULT_PALETTE.slice() }));

const opacity = $('#opacity');
opacity.addEventListener('input', () => {
  $('#opacity-value').textContent = opacity.value;
  paintRange(opacity);
});
opacity.addEventListener('change', () => set({ opacity: COLORS.clampOpacity(opacity.value / 100) }));

const size = $('#size');
size.addEventListener('input', () => {
  $('#size-value').textContent = size.value;
  paintRange(size);
});
size.addEventListener('change', () => set({ size: Number(size.value) }));
function paintRange(input) {
  const pct = ((input.value - input.min) / (input.max - input.min)) * 100;
  input.style.setProperty('--fill', `${pct}%`);
}

// ---------------------------------------------------------------------------
// Texte
// ---------------------------------------------------------------------------
const textFont = $('#text-font');
const textSize = $('#text-size');
const textPreview = $('#text-preview');

function renderFontOptions() {
  const ids = FONTS.PRESETS.map((f) => f.id);
  // Une police installée choisie depuis l'overlay reste sélectionnable ici.
  if (FONTS.isLocal(settings.textFont)) ids.push(settings.textFont);
  textFont.replaceChildren(
    ...ids.map((id) => {
      const o = document.createElement('option');
      o.value = id;
      o.textContent = FONTS.labelOf(id);
      o.classList.toggle('notranslate', FONTS.isLocal(id));
      return o;
    })
  );
  textFont.value = settings.textFont;
}
textFont.addEventListener('change', () => set({ textFont: textFont.value }));

textSize.addEventListener('input', () => {
  $('#text-size-value').textContent = textSize.value;
  paintRange(textSize);
  renderTextPreview(Number(textSize.value));
});
textSize.addEventListener('change', () => set({ textSize: Number(textSize.value) }));

for (const b of $$('[data-toggle]')) {
  b.addEventListener('click', () => set({ [b.dataset.toggle]: !settings[b.dataset.toggle] }));
}

const contrastOf = COLORS.contrastOf;

function renderTextPreview(sizePx = settings.textSize) {
  const p = textPreview.style;
  const shown = Math.min(sizePx, 56); // l'aperçu reste dans la carte
  p.fontFamily = FONTS.stackOf(settings.textFont);
  p.fontSize = `${shown}px`;
  p.fontWeight = settings.textBold ? 700 : 400;
  p.fontStyle = settings.textItalic ? 'italic' : 'normal';
  p.textDecoration = settings.textUnderline ? 'underline' : 'none';
  p.textAlign = settings.textAlign;
  p.opacity = COLORS.clampOpacity(settings.opacity ?? 1);
  p.setProperty('--c', settings.color);
  p.setProperty('--c-soft', COLORS.withAlpha(settings.color, 0.22));
  p.setProperty('--ink', contrastOf(settings.color));
  p.setProperty('--halo', contrastOf(settings.color));
  p.setProperty('--halo-w', `${Math.max(2, shown * 0.14)}px`);
  textPreview.dataset.bg = settings.textBg;
}

// ---------------------------------------------------------------------------
// Liste des raccourcis
// ---------------------------------------------------------------------------
const KEYS = [
  ['mouse', 'Souris : cliquer et écrire dans les autres apps sans quitter le mode dessin', ['M']],
  ['select', 'Sélection : clic, ou glisser dans le vide', ['V']],
  ['pen', 'Stylo', ['P']],
  ['shapes', 'Formes : ligne, flèches, rectangle, ellipse, triangle, losange, étoile, trait et remplissage', ['F']],
  ['line', 'Ligne', ['L']],
  ['arrow', 'Flèche', ['A']],
  ['rect', 'Rectangle', ['R']],
  ['ellipse', 'Ellipse', ['O']],
  ['splash', 'Mode sticky : les dessins collent à la fenêtre et à sa page', ['S']],
  ['board', 'Toile : dessiner sur une feuille, avec des images', ['B']],
  ['board', 'Toile : zoomer, dézoomer', [MOD, '+', '−']],
  ['board', 'Toile : revenir à 100 %', [MOD, '0']],
  ['text', 'Texte : clique ou tape pour écrire', ['T']],
  ['eraser', 'Gomme ; encore E : forme entière ou seulement au passage', ['E']],
  ['palette', 'Couleurs de la palette', ['1', '…', '8']],
  ['palette', 'Palette : roue chromatique, opacité, pipette, harmonies', ['K']],
  ['pen', 'Épaisseur', ['[', ']']],
  ['arrow', 'Contraindre pendant le tracé (angle 15°, carré, cercle)', ['⇧']],
  ['undo', 'Annuler', [MOD, 'Z']],
  ['redo', 'Rétablir', [MOD, '⇧', 'Z']],
  ['trash', 'Tout effacer', ['C']],
  ['x', 'Quitter le mode dessin', ['Échap']],
];
const SELECT_KEYS_LIST = [
  ['select', 'Sélectionner au rectangle, depuis n’importe quel outil', ['⇧', 'glisser']],
  ['select', 'Ajouter ou retirer un élément', ['⇧', 'clic']],
  ['select', 'Tout sélectionner', [MOD, 'A']],
  ['move', 'Déplacer : glisser la sélection (⇧ : à l’horizontale ou à la verticale)', []],
  ['move', 'Déplacer au clavier (⇧ : 10 px)', ['←', '↑', '→', '↓']],
  ['scale', 'Redimensionner : tirer une poignée (⇧ : proportions, ⌥ : depuis le centre)', []],
  ['rotate', 'Pivoter : tirer le rond au-dessus du cadre (⇧ : par pas de 15°)', []],
  ['rotate', 'Pivoter d’un quart de tour (⌥ : dans l’autre sens)', ['⇧', 'R']],
  ['trash', 'Supprimer la sélection', ['⌫']],
  ['copy', 'Dupliquer la sélection', [MOD, 'D']],
  ['palette', 'Couleur, épaisseur, style de texte : s’appliquent à toute la sélection', []],
  ['x', 'Désélectionner', ['Échap']],
];
const TEXT_KEYS_LIST = [
  ['text', 'Valider le texte', ['Échap']],
  ['text', 'Nouvelle ligne', ['↩']],
  ['text', 'Gras · Italique · Souligné', [MOD, 'B', 'I', 'U']],
  ['text', 'Taille du texte', [MOD, '−', '+']],
  ['arrow', 'Déplacer un texte : le glisser avec l’outil Texte', []],
  ['pen', 'Modifier un texte : cliquer dessus avec l’outil Texte', []],
];
const keyRows = (list) =>
  list
    .map(
      ([icon, label, combo]) => `
  <div class="row">
    <div class="label">${ICONS[icon]}<span>${label}</span></div>
    <div class="combo">${combo.map((k) => `<kbd>${k}</kbd>`).join('')}</div>
  </div>`
    )
    .join('');
$('#keys-list').innerHTML = keyRows(KEYS);
$('#select-keys-list').innerHTML = keyRows(SELECT_KEYS_LIST);
$('#text-keys-list').innerHTML = keyRows(TEXT_KEYS_LIST);

// ---------------------------------------------------------------------------
// Rendu
// ---------------------------------------------------------------------------
function render() {
  renderShortcut();
  for (const seg of $$('.segmented[data-setting]')) {
    for (const b of seg.querySelectorAll('button')) {
      const free = seg.dataset.setting === 'toolbarPosition' && settings.toolbarSpot;
      b.classList.toggle('active', !free && settings[seg.dataset.setting] === b.dataset.value);
    }
    movePill(seg);
  }
  for (const input of $$('input[type=checkbox][data-setting]')) input.checked = !!settings[input.dataset.setting];
  language.value = settings.language;
  renderSwatches();
  const op = Math.round(COLORS.clampOpacity(settings.opacity ?? 1) * 100);
  opacity.value = op;
  $('#opacity-value').textContent = op;
  paintRange(opacity);
  size.value = settings.size;
  $('#size-value').textContent = settings.size;
  paintRange(size);
  renderFontOptions();
  textSize.value = settings.textSize;
  $('#text-size-value').textContent = settings.textSize;
  paintRange(textSize);
  for (const b of $$('[data-toggle]')) b.classList.toggle('active', !!settings[b.dataset.toggle]);
  renderTextPreview();
}

api.onSettings((s) => {
  settings = s;
  render();
});

// Tablette graphique : le cœur signale le premier stylet vu, et son approche.
function renderTablet(t) {
  if (!t) return;
  let text = 'Aucun stylet vu pour l’instant : approche-le de la tablette.';
  if (t.near) text = t.eraser ? 'Stylet détecté, bout gomme près de la tablette.' : 'Stylet détecté, près de la tablette.';
  else if (t.seen) text = 'Tablette détectée. Le stylet est loin de la surface.';
  $('#tablet-state').textContent = text;
}
api.onTabletStatus(renderTablet);
api.getTabletStatus().then(renderTablet, () => {});

// ---------------------------------------------------------------------------
// Mise à jour : cherchée à l'ouverture de la fenêtre, installée d'un clic
// ---------------------------------------------------------------------------
const update = { state: 'idle', info: null }; // idle | checking | latest | available | installing | error
const updateBtn = $('#update-btn');
const updateBar = $('#update-bar');

function renderUpdate(state, desc, { title = 'Mise à jour', button = 'Rechercher', manual = false } = {}) {
  // Léger fondu quand le titre ou la description change.
  const setSoft = (el, text) => {
    if (el.textContent !== I18N.t(text)) el.animate([{ opacity: 0.2 }, { opacity: 1 }], 200);
    el.textContent = text;
  };
  update.state = state;
  const busy = state === 'checking' || state === 'installing';
  setSoft($('#update-title'), title);
  setSoft($('#update-desc'), desc);
  $('#update-page').hidden = !manual;
  $('#update-dot').hidden = !update.info?.available;
  updateBar.hidden = state !== 'installing';
  updateBtn.textContent = button;
  updateBtn.disabled = busy;
  updateBtn.classList.toggle('primary', !!update.info?.available);
}

function renderAvailable() {
  const mb = (update.info.size / 1e6).toLocaleString(I18N.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  renderUpdate('available', `${mb} Mo. FreeBrush se relance toute seule ; les dessins à l’écran sont effacés.`, {
    title: `FreeBrush ${update.info.latest} est disponible`,
    button: 'Installer',
  });
}
// « 5,4 » ou « 5.4 » selon la langue.
I18N.onChange(() => update.state === 'available' && renderAvailable());

async function checkUpdate() {
  if (update.state === 'checking' || update.state === 'installing') return;
  update.info = null;
  renderUpdate('checking', 'Recherche de la dernière version…');
  try {
    const info = await api.checkUpdate();
    update.info = info;
    if (!info.available) return renderUpdate('latest', `Tu as la dernière version (${info.current}).`);
    renderAvailable();
  } catch (err) {
    renderUpdate('error', String(err), { button: 'Réessayer' });
  }
}

async function installUpdate() {
  const title = `Installation de FreeBrush ${update.info.latest}`;
  updateBar.firstElementChild.style.transform = 'scaleX(0)';
  renderUpdate('installing', 'Téléchargement…', { title, button: 'Installer' });
  try {
    await api.installUpdate();
  } catch (err) {
    renderUpdate('error', String(err), { title: 'La mise à jour n’a pas abouti', button: 'Réessayer', manual: true });
  }
}

api.onUpdateProgress(({ step, percent }) => {
  if (update.state !== 'installing') return;
  updateBar.firstElementChild.style.transform = `scaleX(${percent / 100})`;
  $('#update-desc').textContent =
    step === 'download' ? `Téléchargement… ${percent} %` : step === 'install' ? 'Vérification et installation…' : 'Relance…';
});
// La pastille du menu ne rebondit qu'à sa première apparition.
$('#update-dot').addEventListener('animationend', (e) => e.target.classList.add('seen'));
updateBtn.addEventListener('click', () => (update.info?.available ? installUpdate() : checkUpdate()));
$('#update-page').addEventListener('click', () => api.openUpdatePage());
if (isMac) {
  api.onUpdateCheck(checkUpdate);
  checkUpdate();
} else {
  $('#update-row').hidden = true; // le .dmg des Releases ne sert que sur Mac
}

Promise.all([api.getSettings(), api.getInfo()]).then(([s, info]) => {
  settings = s;
  render();
  $('#version').textContent = `Version ${info.version} · Tauri ${info.tauri}`;
  $('#settings-path').textContent = info.settingsPath;
});
