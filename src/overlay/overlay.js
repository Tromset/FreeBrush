const api = window.freebrush;
const ICONS = window.FB_ICONS;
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
  { id: 'eraser', label: 'Gomme', key: 'E' },
];
const MOD = isMac ? '⌘' : 'Ctrl+';

let state = { tool: 'pen', color: PALETTE[0], size: 6 };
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

function undo() {
  if (!undoStack.length) return;
  redoStack.push(strokes);
  strokes = undoStack.pop();
  commit();
}

function redo() {
  if (!redoStack.length) return;
  undoStack.push(strokes);
  strokes = redoStack.pop();
  commit();
}

function clearAll() {
  if (!strokes.length) return;
  snapshot();
  strokes = [];
  commit();
}

function resetAll() {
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
  live.setPointerCapture(e.pointerId);
  const p = point(e);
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
  cursorEl.classList.toggle('visible', !overUI);
  moveCursor();
}

// ---------------------------------------------------------------------------
// Barre d'outils
// ---------------------------------------------------------------------------
const bar = $('#bar');
bar.addEventListener('pointerenter', () => {
  overUI = true;
  updateCursorStyle();
});
bar.addEventListener('pointerleave', () => {
  overUI = false;
  updateCursorStyle();
});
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
}

function setState(patch, { persist = true } = {}) {
  state = { ...state, ...patch };
  updateBar();
  updateCursorStyle();
  if (persist) api.setSettings({ tool: state.tool, color: state.color, size: state.size });
}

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

// ---------------------------------------------------------------------------
// Clavier
// ---------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (mode !== 'draw') return;
  const mod = e.metaKey || e.ctrlKey;
  const key = e.key.toLowerCase();

  if (e.key === 'Escape') return api.exit();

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

api.onMode((m, s, insets) => {
  mode = m;
  if (s) applySettings(s);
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
    if (settings.showHints) showHint();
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
resize();
api.getSettings().then(applySettings);
