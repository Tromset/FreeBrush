const api = window.freebrush;
const ICONS = window.FB_ICONS;
const FONTS = window.FB_FONTS;
const isMac = api.platform === 'darwin';
const $ = (s) => document.querySelector(s);

const base = $('#base');
const live = $('#live');
const bctx = base.getContext('2d');
const lctx = live.getContext('2d');
const cursorEl = $('#cursor');
const stage = $('#stage');
const hintEl = $('#hint');
const toastEl = $('#toast');

// Palette tirée des couleurs de Handy (+ un bleu, utile pour annoter).
const PALETTE = ['#da5893', '#faa2ca', '#dc2626', '#d97706', '#2f7d5b', '#3b82f6', '#0f0f0f', '#fbfbfb'];
const SIZES = [3, 6, 12];
const TOOLS = [
  { id: 'pen', label: 'Stylo', key: 'P' },
  { id: 'highlighter', label: 'Surligneur', key: 'H' },
  { id: 'arrow', label: 'Flèche', key: 'A' },
  { id: 'rect', label: 'Rectangle', key: 'R' },
  { id: 'ellipse', label: 'Ellipse', key: 'O' },
  { id: 'text', label: 'Texte', key: 'T' },
  { id: 'eraser', label: 'Gomme', key: 'E' },
];
const MOD = isMac ? '⌘' : 'Ctrl+';

// Style du texte. Chaque champ correspond à un réglage `text…` enregistré.
const TEXT_KEYS = {
  font: 'textFont',
  size: 'textSize',
  bold: 'textBold',
  italic: 'textItalic',
  underline: 'textUnderline',
  align: 'textAlign',
  bg: 'textBg',
};
const TEXT_MIN = 8;
const TEXT_MAX = 200;
const TEXT_BGS = [
  { id: 'none', label: 'Sans fond' },
  { id: 'halo', label: 'Contour (lisible sur tout fond)' },
  { id: 'soft', label: 'Fond léger' },
  { id: 'fill', label: 'Fond plein' },
];

let state = {
  tool: 'pen',
  color: PALETTE[0],
  size: 6,
  text: { font: 'system', size: 32, bold: false, italic: false, underline: false, align: 'left', bg: 'none' },
};
let settings = {};
let mode = 'off';

let strokes = [];
let undoStack = [];
let redoStack = [];
let current = null;
let erasing = false;
let erasedThisGesture = false;
let pointer = { x: -100, y: -100 };
let overUI = false;
let edit = null; // texte en cours de frappe
let drag = null; // texte en cours de déplacement

let W = 0;
let H = 0;

// ---------------------------------------------------------------------------
// Canvas
// ---------------------------------------------------------------------------
function resize() {
  const dpr = window.devicePixelRatio || 1;
  W = window.innerWidth;
  H = window.innerHeight;
  for (const [c, ctx] of [
    [base, bctx],
    [live, lctx],
  ]) {
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    c.style.width = `${W}px`;
    c.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  redraw();
  renderLive();
}
window.addEventListener('resize', resize);

const lineWidthOf = (s) => (s.tool === 'highlighter' ? s.size * 3 : s.size);
const eraserRadius = () => Math.max(8, state.size * 2);

function drawSmoothPath(ctx, pts) {
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2;
    const my = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

function rectOf(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}

function drawStroke(ctx, s) {
  if (s.tool === 'text') return drawText(ctx, s);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = lineWidthOf(s);
  if (s.tool === 'highlighter') ctx.globalAlpha = 0.35;

  switch (s.tool) {
    case 'pen':
    case 'highlighter':
      drawSmoothPath(ctx, s.points);
      break;
    case 'arrow': {
      const { from: a, to: b } = s;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const head = Math.min(Math.max(14, s.size * 3.2), len * 0.6);
      const sx = b.x - Math.cos(ang) * head * 0.7;
      const sy = b.y - Math.sin(ang) * head * 0.7;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - head * Math.cos(ang - 0.45), b.y - head * Math.sin(ang - 0.45));
      ctx.lineTo(b.x - head * Math.cos(ang + 0.45), b.y - head * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.lineWidth = Math.min(s.size, 4);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'rect': {
      const r = rectOf(s.from, s.to);
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.stroke();
      break;
    }
    case 'ellipse': {
      const r = rectOf(s.from, s.to);
      ctx.beginPath();
      ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Texte : mise en page partagée entre le canvas et l'éditeur (mêmes mesures)
// ---------------------------------------------------------------------------
const fontOf = (t) => `${t.italic ? 'italic ' : ''}${t.bold ? 700 : 400} ${t.size}px ${FONTS.stackOf(t.font)}`;
const lineHeightOf = (size) => Math.round(size * 1.25);
const padOf = (size) => Math.round(size * 0.3);
const clampTextSize = (n) => Math.max(TEXT_MIN, Math.min(TEXT_MAX, Math.round(Number(n) || 0)));

function contrastOf(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex));
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16);
  const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return lum > 0.6 ? '#0f0f0f' : '#ffffff';
}

function layoutText(s) {
  bctx.save();
  bctx.font = fontOf(s);
  const lines = s.text.split('\n');
  const widths = lines.map((l) => bctx.measureText(l).width);
  const m = bctx.measureText('Hg');
  bctx.restore();
  const lh = lineHeightOf(s.size);
  const asc = m.fontBoundingBoxAscent ?? s.size * 0.8;
  const desc = m.fontBoundingBoxDescent ?? s.size * 0.2;
  // Même position de ligne de base que le CSS : le texte est centré dans la hauteur de ligne.
  const baseline = (lh - (asc + desc)) / 2 + asc;
  return { lines, widths, w: Math.max(0, ...widths), h: lines.length * lh, lh, baseline };
}

const layoutOf = (s) => s.layout || (s.layout = layoutText(s));

function textBox(s) {
  const L = layoutOf(s);
  const pad = padOf(s.size);
  return { x: s.x - pad, y: s.y - pad, w: L.w + pad * 2, h: L.h + pad * 2 };
}

function drawText(ctx, s) {
  const L = layoutOf(s);
  const pad = padOf(s.size);
  ctx.save();
  if (s.bg === 'soft' || s.bg === 'fill') {
    const b = textBox(s);
    ctx.globalAlpha = s.bg === 'soft' ? 0.22 : 1;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, Math.max(4, pad * 0.8));
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.font = fontOf(s);
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  const ink = s.bg === 'fill' ? contrastOf(s.color) : s.color;
  L.lines.forEach((line, i) => {
    const dx = s.align === 'center' ? (L.w - L.widths[i]) / 2 : s.align === 'right' ? L.w - L.widths[i] : 0;
    const x = s.x + dx;
    const y = s.y + i * L.lh + L.baseline;
    if (s.bg === 'halo') {
      ctx.strokeStyle = contrastOf(s.color);
      ctx.lineWidth = Math.max(2, s.size * 0.14);
      ctx.strokeText(line, x, y);
    }
    ctx.fillStyle = ink;
    ctx.fillText(line, x, y);
    if (s.underline && L.widths[i] > 0) {
      ctx.fillRect(x, y + Math.max(2, s.size * 0.1), L.widths[i], Math.max(1, s.size / 16));
    }
  });
  ctx.restore();
}

function textAt(p) {
  for (let i = strokes.length - 1; i >= 0; i--) {
    const s = strokes[i];
    if (s.tool !== 'text') continue;
    const b = textBox(s);
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return i;
  }
  return -1;
}

function redraw() {
  bctx.clearRect(0, 0, W, H);
  for (const s of strokes) drawStroke(bctx, s);
}

function renderLive() {
  lctx.clearRect(0, 0, W, H);
  if (current) drawStroke(lctx, current);
}

// ---------------------------------------------------------------------------
// Historique
// ---------------------------------------------------------------------------
function snapshot() {
  undoStack.push(strokes.slice());
  if (undoStack.length > 300) undoStack.shift();
  redoStack = [];
}

function commit() {
  redraw();
  api.reportCount(strokes.length);
  updateBar();
}

function pushHistory(prev) {
  undoStack.push(prev);
  if (undoStack.length > 300) undoStack.shift();
  redoStack = [];
}

function undo() {
  commitEditor();
  if (!undoStack.length) return;
  redoStack.push(strokes);
  strokes = undoStack.pop();
  commit();
}

function redo() {
  commitEditor();
  if (!redoStack.length) return;
  undoStack.push(strokes);
  strokes = redoStack.pop();
  commit();
}

function clearAll() {
  commitEditor();
  if (!strokes.length) return;
  snapshot();
  strokes = [];
  commit();
}

function resetAll() {
  cancelEditor();
  drag = null;
  strokes = [];
  undoStack = [];
  redoStack = [];
  current = null;
  renderLive();
  commit();
}

// ---------------------------------------------------------------------------
// Géométrie (gomme + contraintes)
// ---------------------------------------------------------------------------
function segDist(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function outlineOf(s) {
  switch (s.tool) {
    case 'arrow':
      return { pts: [s.from, s.to], closed: false };
    case 'rect': {
      const r = rectOf(s.from, s.to);
      return {
        pts: [
          { x: r.x, y: r.y },
          { x: r.x + r.w, y: r.y },
          { x: r.x + r.w, y: r.y + r.h },
          { x: r.x, y: r.y + r.h },
        ],
        closed: true,
      };
    }
    case 'ellipse': {
      const r = rectOf(s.from, s.to);
      const pts = [];
      for (let i = 0; i < 48; i++) {
        const t = (i / 48) * Math.PI * 2;
        pts.push({ x: r.x + r.w / 2 + Math.cos(t) * (r.w / 2), y: r.y + r.h / 2 + Math.sin(t) * (r.h / 2) });
      }
      return { pts, closed: true };
    }
    default:
      return { pts: s.points, closed: false };
  }
}

function hits(s, p, radius) {
  if (s.tool === 'text') {
    const b = textBox(s);
    return p.x >= b.x - radius && p.x <= b.x + b.w + radius && p.y >= b.y - radius && p.y <= b.y + b.h + radius;
  }
  const { pts, closed } = s.outline;
  const reach = radius + lineWidthOf(s) / 2;
  if (pts.length === 1) return Math.hypot(p.x - pts[0].x, p.y - pts[0].y) <= reach;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    if (segDist(p, pts[i], pts[(i + 1) % pts.length]) <= reach) return true;
  }
  return false;
}

function eraseAt(p) {
  const r = eraserRadius();
  let changed = false;
  for (let i = strokes.length - 1; i >= 0; i--) {
    if (hits(strokes[i], p, r)) {
      if (!erasedThisGesture) {
        snapshot();
        erasedThisGesture = true;
      }
      strokes.splice(i, 1);
      changed = true;
    }
  }
  if (changed) commit();
}

function constrain(a, b, shift, tool) {
  if (!shift) return b;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (tool === 'arrow') {
    const step = Math.PI / 12;
    const ang = Math.round(Math.atan2(dy, dx) / step) * step;
    const len = Math.hypot(dx, dy);
    return { x: a.x + Math.cos(ang) * len, y: a.y + Math.sin(ang) * len };
  }
  const m = Math.max(Math.abs(dx), Math.abs(dy));
  return { x: a.x + Math.sign(dx || 1) * m, y: a.y + Math.sign(dy || 1) * m };
}

// ---------------------------------------------------------------------------
// Pointeur
// ---------------------------------------------------------------------------
function point(e) {
  return { x: e.clientX, y: e.clientY };
}

live.addEventListener('pointerdown', (e) => {
  if (mode !== 'draw' || e.button !== 0) return;
  const p = point(e);
  closeFontPop();
  if (edit) {
    // Un clic hors de l'éditeur valide le texte en cours.
    commitEditor();
    return;
  }
  if (state.tool === 'text') {
    const i = textAt(p);
    if (i >= 0) {
      live.setPointerCapture(e.pointerId);
      drag = { index: i, orig: strokes[i], start: p, snap: null };
    } else {
      openEditor(p);
    }
    return;
  }
  live.setPointerCapture(e.pointerId);
  if (state.tool === 'eraser') {
    erasing = true;
    erasedThisGesture = false;
    eraseAt(p);
    return;
  }
  current = { tool: state.tool, color: state.color, size: state.size, points: [p], from: p, to: p };
  renderLive();
});

live.addEventListener('pointermove', (e) => {
  pointer = point(e);
  moveCursor();
  if (drag) {
    const dx = pointer.x - drag.start.x;
    const dy = pointer.y - drag.start.y;
    if (!drag.snap && Math.hypot(dx, dy) < 4) return;
    if (!drag.snap) drag.snap = strokes.slice();
    const o = drag.orig;
    strokes[drag.index] = { ...o, x: o.x + dx, y: o.y + dy, layout: o.layout };
    redraw();
    return;
  }
  if (state.tool === 'text') {
    document.body.classList.toggle('over-text', !edit && textAt(pointer) >= 0);
    return;
  }
  const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  if (erasing) {
    for (const ev of events.length ? events : [e]) eraseAt(point(ev));
    return;
  }
  if (!current) return;
  if (current.tool === 'pen' || current.tool === 'highlighter') {
    for (const ev of events.length ? events : [e]) {
      const q = point(ev);
      const last = current.points[current.points.length - 1];
      if (Math.hypot(q.x - last.x, q.y - last.y) >= 1) current.points.push(q);
    }
  } else {
    current.to = constrain(current.from, pointer, e.shiftKey, current.tool);
  }
  renderLive();
});

function endGesture() {
  if (drag) {
    const d = drag;
    drag = null;
    if (d.snap) {
      // Le texte a été déplacé.
      pushHistory(d.snap);
      commit();
    } else {
      // Simple clic sur un texte : on le rouvre pour le modifier.
      openEditor(null, d.index);
    }
    return;
  }
  if (erasing) {
    erasing = false;
    return;
  }
  if (!current) return;
  const s = current;
  current = null;
  renderLive();
  const isShape = s.tool !== 'pen' && s.tool !== 'highlighter';
  if (isShape && Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y) < 3) return;
  s.outline = outlineOf(s);
  snapshot();
  strokes.push(s);
  commit();
}
live.addEventListener('pointerup', endGesture);
live.addEventListener('pointercancel', endGesture);

// Curseur personnalisé
function moveCursor() {
  let d;
  if (state.tool === 'eraser') d = eraserRadius() * 2;
  else if (state.tool === 'highlighter') d = state.size * 3;
  else d = Math.max(state.size, 6);
  cursorEl.style.width = `${d}px`;
  cursorEl.style.height = `${d}px`;
  cursorEl.style.transform = `translate(${pointer.x - d / 2}px, ${pointer.y - d / 2}px)`;
}

function updateCursorStyle() {
  cursorEl.className = '';
  if (state.tool === 'eraser') cursorEl.classList.add('eraser');
  if (state.tool === 'highlighter') cursorEl.classList.add('highlighter');
  cursorEl.style.setProperty('--cursor-color', state.color);
  cursorEl.classList.toggle('visible', !overUI && state.tool !== 'text');
  document.body.classList.toggle('text-tool', state.tool === 'text');
  if (state.tool !== 'text') document.body.classList.remove('over-text');
  moveCursor();
}

// ---------------------------------------------------------------------------
// Barre d'outils
// ---------------------------------------------------------------------------
const bar = $('#bar');
const textbar = $('#textbar');
for (const el of [bar, textbar]) {
  el.addEventListener('pointerenter', () => {
    overUI = true;
    updateCursorStyle();
  });
  el.addEventListener('pointerleave', () => {
    overUI = false;
    updateCursorStyle();
  });
  // Cliquer sur un bouton ne doit pas retirer le focus du texte en cours de frappe.
  el.addEventListener('mousedown', (e) => {
    if (!e.target.closest('input')) e.preventDefault();
  });
}
document.addEventListener('pointermove', (e) => {
  if (e.target !== live) return;
  pointer = point(e);
  moveCursor();
});

function button(cls, html, title, onClick) {
  const b = document.createElement('button');
  b.className = cls;
  b.innerHTML = html;
  b.title = title;
  b.addEventListener('click', onClick);
  return b;
}

function buildBar() {
  const tools = $('#tools');
  for (const t of TOOLS) {
    const b = button('tbtn', ICONS[t.id], `${t.label} (${t.key})`, () => setState({ tool: t.id }));
    b.dataset.tool = t.id;
    tools.append(b);
  }

  const colors = $('#colors');
  PALETTE.forEach((c, i) => {
    const b = button('swatch', '<i></i>', `Couleur ${i + 1}`, () => setState({ color: c }));
    b.style.setProperty('--c', c);
    b.dataset.color = c;
    colors.append(b);
  });

  const sizes = $('#sizes');
  SIZES.forEach((sz, i) => {
    const d = [5, 8, 12][i];
    const b = button('size', `<i style="width:${d}px;height:${d}px"></i>`, `Épaisseur ${sz} px`, () =>
      setState({ size: sz })
    );
    b.dataset.size = sz;
    sizes.append(b);
  });

  const actions = $('#actions');
  actions.append(
    button('tbtn', ICONS.undo, `Annuler (${MOD}Z)`, undo),
    button('tbtn', ICONS.redo, `Rétablir (${MOD}⇧Z)`, redo),
    button('tbtn', ICONS.trash, 'Tout effacer (C)', clearAll)
  );
  actions.children[0].id = 'undo';
  actions.children[1].id = 'redo';
  actions.children[2].id = 'clear';

  const close = $('#close');
  close.innerHTML = ICONS.x;
  close.addEventListener('click', () => api.exit());
}

function updateBar() {
  for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('active', b.dataset.tool === state.tool);
  for (const b of document.querySelectorAll('[data-color]'))
    b.classList.toggle('active', b.dataset.color.toLowerCase() === String(state.color).toLowerCase());
  for (const b of document.querySelectorAll('[data-size]')) b.classList.toggle('active', Number(b.dataset.size) === state.size);
  $('#undo').disabled = !undoStack.length;
  $('#redo').disabled = !redoStack.length;
  $('#clear').disabled = !strokes.length;
  updateTextBar();
}

function setState(patch, { persist = true } = {}) {
  const prevTool = state.tool;
  state = { ...state, ...patch };
  if (state.tool !== 'text') {
    commitEditor();
    closeFontPop();
  }
  if (edit) styleEditor();
  updateBar();
  updateCursorStyle();
  if (state.tool === 'text' && prevTool !== 'text' && mode === 'draw' && settings.showHints) showTextHint();
  if (persist) api.setSettings({ tool: state.tool, color: state.color, size: state.size });
}

// ---------------------------------------------------------------------------
// Éditeur de texte : un bloc éditable posé à l'endroit du clic, rendu à l'identique
// sur le canvas une fois validé.
// ---------------------------------------------------------------------------
const editor = $('#text-editor');

function styleEditor() {
  if (!edit) return;
  const t = state.text;
  const pad = padOf(t.size);
  const ink = t.bg === 'fill' ? contrastOf(state.color) : state.color;
  editor.style.font = fontOf(t);
  editor.style.lineHeight = `${lineHeightOf(t.size)}px`;
  editor.style.padding = `${pad}px`;
  editor.style.left = `${edit.x - pad}px`;
  editor.style.top = `${edit.y - pad}px`;
  editor.style.textAlign = t.align;
  editor.style.textDecoration = t.underline ? 'underline' : 'none';
  editor.style.setProperty('--pad', `${pad}px`);
  editor.style.setProperty('--c', state.color);
  editor.style.setProperty('--ink', ink);
  editor.style.setProperty('--halo', contrastOf(state.color));
  editor.style.setProperty('--halo-w', `${Math.max(2, t.size * 0.14)}px`);
  editor.style.setProperty('--ul', `${Math.max(1, t.size / 16)}px`);
  editor.style.setProperty('--ul-off', `${Math.max(2, t.size * 0.1)}px`);
  editor.style.setProperty('--r', `${Math.max(4, pad * 0.8)}px`);
  editor.dataset.bg = t.bg;
}

function caretToEnd() {
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function focusEditor() {
  if (!edit) return;
  editor.focus();
}

const textOfEditor = () => editor.innerText.replace(/\u00a0/g, ' ').replace(/\n+$/, '');
const syncEmpty = () => editor.classList.toggle('empty', !editor.textContent);

// p : point cliqué (nouveau texte) ; index : texte existant à modifier.
function openEditor(p, index = -1, initial = '') {
  commitEditor();
  const snap = strokes.slice();
  if (index >= 0) {
    const s = strokes[index];
    // On reprend le style du texte modifié, sans toucher aux réglages par défaut.
    state.color = s.color;
    state.text = { font: s.font, size: s.size, bold: s.bold, italic: s.italic, underline: s.underline, align: s.align, bg: s.bg };
    strokes = strokes.filter((_, j) => j !== index);
    redraw();
    edit = { x: s.x, y: s.y, orig: s, index, snap };
    editor.textContent = s.text;
  } else {
    // Le clic tombe au milieu de la première ligne.
    edit = { x: p.x, y: p.y - lineHeightOf(state.text.size) / 2, orig: null, index: strokes.length, snap };
    editor.textContent = initial;
  }
  document.body.classList.add('editing');
  document.body.classList.remove('over-text');
  editor.hidden = false;
  styleEditor();
  syncEmpty();
  updateBar();
  updateTextBar();
  editor.focus();
  caretToEnd();
}

function closeEditorUI() {
  editor.hidden = true;
  editor.textContent = '';
  document.body.classList.remove('editing');
  if (document.activeElement === editor) editor.blur();
}

function cancelEditor() {
  if (!edit) return;
  edit = null;
  closeEditorUI();
}

function commitEditor() {
  if (!edit) return;
  const e = edit;
  const text = textOfEditor();
  edit = null;
  closeEditorUI();

  if (!text.trim()) {
    // Texte vidé : s'il existait, c'est une suppression.
    if (e.orig) {
      pushHistory(e.snap);
      commit();
    }
    return;
  }
  const s = { tool: 'text', text, x: e.x, y: e.y, color: state.color, ...state.text };
  const o = e.orig;
  const unchanged =
    o && o.text === s.text && o.color === s.color && Object.keys(TEXT_KEYS).every((k) => o[k] === s[k]);
  if (unchanged) {
    strokes = e.snap;
    commit();
    return;
  }
  strokes.splice(Math.min(e.index, strokes.length), 0, s);
  pushHistory(e.snap);
  commit();
}

editor.addEventListener('input', syncEmpty);
editor.addEventListener('keydown', (e) => {
  e.stopPropagation(); // les raccourcis d'outils ne s'appliquent pas pendant la frappe
  const mod = e.metaKey || e.ctrlKey;
  const key = e.key.toLowerCase();
  if (e.key === 'Escape' || (mod && e.key === 'Enter')) {
    e.preventDefault();
    commitEditor();
    return;
  }
  if (!mod) return;
  const toggle = { b: 'bold', i: 'italic', u: 'underline' }[key];
  if (toggle) {
    e.preventDefault();
    setText({ [toggle]: !state.text[toggle] });
  } else if (key === '=' || key === '+' || key === '-') {
    e.preventDefault();
    bumpTextSize(key === '-' ? -1 : 1);
  }
});

// ---------------------------------------------------------------------------
// Barre Texte : police, taille, gras / italique / souligné, alignement, fond
// ---------------------------------------------------------------------------
function setText(patch, { persist = true } = {}) {
  if ('size' in patch) patch.size = clampTextSize(patch.size);
  state.text = { ...state.text, ...patch };
  styleEditor();
  updateTextBar();
  if (persist) {
    api.setSettings(Object.fromEntries(Object.entries(patch).map(([k, v]) => [TEXT_KEYS[k], v])));
  }
}

function bumpTextSize(dir) {
  const n = state.text.size;
  const step = n >= 64 ? 8 : n >= 32 ? 4 : n >= 16 ? 2 : 1;
  setText({ size: n + dir * step });
  if (!edit) toast(`Texte <kbd>${state.text.size} px</kbd>`);
}

const fontBtn = $('#font-btn');
const fontPop = $('#font-pop');
const fontList = $('#font-list');
const fontSearch = $('#font-search');
const tsize = $('#tsize');
let localFonts = [];

function fontItem(id) {
  const b = document.createElement('button');
  b.className = 'fitem';
  b.dataset.font = id;
  b.textContent = FONTS.labelOf(id);
  b.style.fontFamily = FONTS.stackOf(id);
  b.addEventListener('click', () => {
    setText({ font: id });
    closeFontPop();
    focusEditor();
  });
  return b;
}

function renderFontList() {
  const q = fontSearch.value.trim().toLowerCase();
  const match = (id) => !q || FONTS.labelOf(id).toLowerCase().includes(q);
  const presets = FONTS.PRESETS.map((f) => f.id).filter(match);
  const locals = localFonts.map(FONTS.localId).filter(match);
  fontList.replaceChildren();
  const head = (txt) => {
    const h = document.createElement('div');
    h.className = 'fhead';
    h.textContent = txt;
    fontList.append(h);
  };
  if (presets.length) {
    head('FreeBrush');
    presets.forEach((id) => fontList.append(fontItem(id)));
  }
  if (locals.length) {
    head('Polices installées');
    locals.forEach((id) => fontList.append(fontItem(id)));
  }
  if (!presets.length && !locals.length) head('Aucune police trouvée');
  for (const b of fontList.querySelectorAll('.fitem')) b.classList.toggle('active', b.dataset.font === state.text.font);
}

async function openFontPop() {
  fontPop.hidden = false;
  fontSearch.value = '';
  renderFontList();
  fontList.querySelector('.fitem.active')?.scrollIntoView({ block: 'nearest' });
  // Chargées au premier clic : l'API des polices locales exige une action de l'utilisateur.
  if (!localFonts.length) {
    localFonts = await FONTS.loadLocal();
    if (!fontPop.hidden) renderFontList();
  }
}

function closeFontPop() {
  fontPop.hidden = true;
}

fontBtn.addEventListener('click', () => (fontPop.hidden ? openFontPop() : closeFontPop()));
fontSearch.addEventListener('input', renderFontList);
fontSearch.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Escape') {
    e.preventDefault();
    closeFontPop();
    focusEditor();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    fontList.querySelector('.fitem')?.click();
  }
});

tsize.addEventListener('input', () => {
  if (tsize.value !== '') setText({ size: tsize.value });
});
tsize.addEventListener('blur', updateTextBar);
tsize.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Enter' || e.key === 'Escape') {
    e.preventDefault();
    updateTextBar();
    focusEditor();
  }
});

function buildTextBar() {
  $('#font-search-icon').innerHTML = ICONS.search;
  fontBtn.insertAdjacentHTML('beforeend', ICONS.chevron);

  const dn = $('#tsize-dn');
  const up = $('#tsize-up');
  dn.innerHTML = ICONS.minus;
  up.innerHTML = ICONS.plus;
  dn.addEventListener('click', () => bumpTextSize(-1));
  up.addEventListener('click', () => bumpTextSize(1));

  const styles = [
    ['bold', '<b>B</b>', `Gras (${MOD}B)`],
    ['italic', '<i>I</i>', `Italique (${MOD}I)`],
    ['underline', '<u>U</u>', `Souligné (${MOD}U)`],
  ];
  for (const [k, html, title] of styles) {
    const b = button('tbtn glyph', html, title, () => setText({ [k]: !state.text[k] }));
    b.dataset.tstyle = k;
    $('#tstyle').append(b);
  }

  const aligns = [
    ['left', ICONS.alignLeft, 'Aligner à gauche'],
    ['center', ICONS.alignCenter, 'Centrer'],
    ['right', ICONS.alignRight, 'Aligner à droite'],
  ];
  for (const [k, icon, title] of aligns) {
    const b = button('tbtn', icon, title, () => setText({ align: k }));
    b.dataset.talign = k;
    $('#talign').append(b);
  }

  for (const bg of TEXT_BGS) {
    const b = button('tbtn bgbtn', `<span class="bgprev" data-bg="${bg.id}">A</span>`, bg.label, () =>
      setText({ bg: bg.id })
    );
    b.dataset.tbg = bg.id;
    $('#tbg').append(b);
  }
}

function updateTextBar() {
  const t = state.text;
  const name = $('#font-name');
  name.textContent = FONTS.labelOf(t.font);
  name.style.fontFamily = FONTS.stackOf(t.font);
  if (document.activeElement !== tsize) tsize.value = t.size;
  for (const b of document.querySelectorAll('[data-tstyle]')) b.classList.toggle('active', !!t[b.dataset.tstyle]);
  for (const b of document.querySelectorAll('[data-talign]')) b.classList.toggle('active', b.dataset.talign === t.align);
  for (const b of document.querySelectorAll('[data-tbg]')) b.classList.toggle('active', b.dataset.tbg === t.bg);
  textbar.style.setProperty('--c', state.color);
  textbar.style.setProperty('--halo', contrastOf(state.color));
  textbar.style.setProperty('--ink', contrastOf(state.color));
}

document.addEventListener('pointerdown', (e) => {
  if (!fontPop.hidden && !e.target.closest('.fontpick')) closeFontPop();
});

// ---------------------------------------------------------------------------
// Puces d'info
// ---------------------------------------------------------------------------
let toastTimer = null;
function toast(html) {
  toastEl.innerHTML = html;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 900);
}

let hintTimer = null;
function showHint() {
  hintEl.innerHTML = `<kbd>Échap</kbd> quitter · <kbd>${MOD}Z</kbd> annuler · <kbd>⇧</kbd> contraindre · <kbd>[ ]</kbd> épaisseur`;
  hintEl.classList.add('show');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => hintEl.classList.remove('show'), 3200);
}

function showTextHint() {
  hintEl.innerHTML = `Clique ou tape pour écrire · glisse un texte pour le déplacer · <kbd>Échap</kbd> valider · <kbd>${MOD}B</kbd> <kbd>${MOD}I</kbd> <kbd>${MOD}U</kbd>`;
  hintEl.classList.add('show');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => hintEl.classList.remove('show'), 3600);
}

// ---------------------------------------------------------------------------
// Clavier
// ---------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (mode !== 'draw') return;
  const mod = e.metaKey || e.ctrlKey;
  const key = e.key.toLowerCase();

  if (e.key === 'Escape') {
    if (!fontPop.hidden) return closeFontPop();
    return api.exit();
  }

  if (state.tool === 'text') {
    if (mod && (key === '=' || key === '+' || key === '-')) {
      e.preventDefault();
      return bumpTextSize(key === '-' ? -1 : 1);
    }
    // Outil Texte : taper une lettre commence un texte sous le pointeur.
    if (!mod && !e.altKey && e.key.length === 1) {
      e.preventDefault();
      if (edit) {
        // Le focus avait quitté l'éditeur : on y renvoie la frappe.
        focusEditor();
        caretToEnd();
        document.execCommand('insertText', false, e.key);
        return;
      }
      const onScreen = pointer.x >= 0 && pointer.y >= 0 && pointer.x < W && pointer.y < H;
      openEditor(onScreen ? pointer : { x: W / 2 - 120, y: H / 3 }, -1, e.key);
      return;
    }
  }

  if (mod && (key === 'z' || key === 'y')) {
    e.preventDefault();
    if (key === 'y' || e.shiftKey) redo();
    else undo();
    return;
  }
  if (mod) return;

  if (e.key === 'Shift' && current && current.tool !== 'pen' && current.tool !== 'highlighter') {
    current.to = constrain(current.from, pointer, true, current.tool);
    renderLive();
    return;
  }

  const tool = TOOLS.find((t) => t.key.toLowerCase() === key);
  if (tool) return setState({ tool: tool.id });

  // Chiffres 1-8 : couleurs (on lit e.code pour que ça marche aussi en AZERTY).
  const digit = /^Digit([1-8])$/.exec(e.code) || /^Numpad([1-8])$/.exec(e.code);
  if (digit) return setState({ color: PALETTE[Number(digit[1]) - 1] });

  if (key === 'c' || e.key === 'Backspace' || e.key === 'Delete') return clearAll();

  if (e.key === '[' || e.key === ']' || e.key === '-' || e.key === '+' || e.key === '=') {
    const up = e.key === ']' || e.key === '+' || e.key === '=';
    const size = Math.max(1, Math.min(40, state.size + (up ? (state.size >= 10 ? 2 : 1) : state.size > 10 ? -2 : -1)));
    setState({ size });
    toast(`Épaisseur <kbd>${size} px</kbd>`);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'Shift' && current && current.tool !== 'pen' && current.tool !== 'highlighter') {
    current.to = pointer;
    renderLive();
  }
});

// ---------------------------------------------------------------------------
// Modes envoyés par le process principal
// ---------------------------------------------------------------------------
function applySettings(s) {
  settings = s || settings;
  stage.classList.toggle('top', settings.toolbarPosition === 'top');
  // Pendant la frappe, le style affiché peut être celui du texte modifié : on n'y touche pas.
  if (edit) return;
  state.text = Object.fromEntries(
    Object.entries(TEXT_KEYS).map(([k, sk]) => [k, settings[sk] ?? state.text[k]])
  );
  state.text.size = clampTextSize(state.text.size);
  setState(
    {
      tool: settings.tool || state.tool,
      color: settings.color || state.color,
      size: Number(settings.size) || state.size,
    },
    { persist: false }
  );
}

api.onSettings(applySettings);

api.onMode((m, s, insets, opts) => {
  if (m !== 'draw') {
    commitEditor();
    closeFontPop();
    drag = null;
  }
  mode = m;
  if (s) applySettings(s);
  if (m === 'draw' && opts && opts.tool) setState({ tool: opts.tool });
  if (insets) {
    stage.style.setProperty('--inset-top', `${insets.top}px`);
    stage.style.setProperty('--inset-bottom', `${insets.bottom}px`);
  }
  document.body.classList.toggle('drawing', m === 'draw');
  if (m === 'draw') {
    // relance l'animation "pop"
    bar.style.animation = 'none';
    void bar.offsetWidth;
    bar.style.animation = '';
    overUI = false;
    updateCursorStyle();
    if (settings.showHints) (state.tool === 'text' ? showTextHint : showHint)();
    window.focus();
  } else {
    current = null;
    erasing = false;
    renderLive();
    hintEl.classList.remove('show');
    toastEl.classList.remove('show');
    if (m === 'off') resetAll();
  }
});

api.onClear(resetAll);

buildBar();
buildTextBar();
resize();
api.getSettings().then(applySettings);
