const api = window.freebrush;
const ICONS = window.FB_ICONS;
const FONTS = window.FB_FONTS;
const COLORS = window.FB_COLORS;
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

// Couleurs des touches 1 à 8 : celles de Handy par défaut, modifiables depuis la palette.
let palette = COLORS.DEFAULT_PALETTE.slice();
let recentColors = [];
const SIZES = [3, 6, 12];
const TOOLS = [
  { id: 'mouse', label: 'Souris : cliquer et écrire dans les autres apps', key: 'M' },
  { id: 'select', label: 'Sélection', key: 'V' },
  { id: 'pen', label: 'Stylo', key: 'P' },
  { id: 'text', label: 'Texte', key: 'T' },
  { id: 'eraser', label: 'Gomme', key: 'E' },
];

// Signet Formes : toutes les formes derrière un seul bouton (F). Les lignes sont des
// flèches sans pointe ou à deux pointes ; les autres formes tiennent dans un cadre.
const SHAPES = [
  { id: 'line', tool: 'arrow', heads: 'none', label: 'Ligne', key: 'L' },
  { id: 'arrow', tool: 'arrow', heads: 'end', label: 'Flèche', key: 'A' },
  { id: 'arrow2', tool: 'arrow', heads: 'both', label: 'Double flèche' },
  { id: 'rect', tool: 'rect', label: 'Rectangle', key: 'R' },
  { id: 'ellipse', tool: 'ellipse', label: 'Ellipse', key: 'O' },
  { id: 'triangle', tool: 'triangle', label: 'Triangle' },
  { id: 'diamond', tool: 'diamond', label: 'Losange' },
  { id: 'star', tool: 'star', label: 'Étoile' },
];
const SHAPE_BY_ID = Object.fromEntries(SHAPES.map((k) => [k.id, k]));
const SHAPE_TOOLS = new Set(SHAPES.map((k) => k.tool));
const isShapeTool = (t) => SHAPE_TOOLS.has(t);
const SHAPE_DASHES = [
  { id: 'solid', label: 'Plein' },
  { id: 'dash', label: 'Tirets' },
  { id: 'dot', label: 'Pointillés' },
];
const SHAPE_FILLS = [
  { id: 'none', label: 'Aucun' },
  { id: 'soft', label: 'Léger' },
  { id: 'solid', label: 'Plein' },
];
const ERASER_MODES = [
  { id: 'object', label: 'Forme entière', desc: 'Un passage retire toute la forme' },
  { id: 'partial', label: 'Au passage', desc: 'N’efface que l’endroit touché' },
];
const SHAPE_SIZES = [2, 3, 6, 9, 12, 18];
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
  color: palette[0],
  opacity: 1,
  size: 6,
  eraserMode: 'object',
  shape: { kind: 'arrow', dash: 'solid', fill: 'none', round: false },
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
let eraseFrom = null; // dernier point de la gomme dans ce geste
const cutting = new Set(); // éléments entamés par la gomme pendant ce geste
let pointer = { x: -100, y: -100 };
let overUI = false;
let edit = null; // texte en cours de frappe
let drag = null; // texte en cours de déplacement
let selected = new Set(); // identifiants des éléments sélectionnés
let gesture = null; // rectangle de sélection, déplacement, redimensionnement ou rotation en cours
let selAngle = 0; // orientation du cadre de la sélection (radians)
let mods = { shift: false, alt: false };
let hoverCur = ''; // curseur système au survol de la sélection ('' : anneau du pinceau)
let lastDrawTool = 'pen'; // outil à reprendre en quittant le mode souris
let overBar = false; // pointeur au-dessus d'une barre (utile en mode souris)
let selHintShown = false;
let lastId = 0;
const newId = () => ++lastId;

let W = 0;
let H = 0;

// ---------------------------------------------------------------------------
// Canvas
// ---------------------------------------------------------------------------
// Le moteur web de macOS 12 (Safari 15) n'a pas roundRect : sans lui, le rectangle arrondi
// et les poignées de la sélection levaient une erreur et le dessin s'arrêtait.
function roundRectPath(x, y, w, h, radius = 0) {
  if (w < 0) [x, w] = [x + w, -w];
  if (h < 0) [y, h] = [y + h, -h];
  const r0 = Array.isArray(radius) ? radius[0] || 0 : radius;
  const r = Math.max(0, Math.min(Number(r0) || 0, w / 2, h / 2));
  this.moveTo(x + r, y);
  this.arcTo(x + w, y, x + w, y + h, r);
  this.arcTo(x + w, y + h, x, y + h, r);
  this.arcTo(x, y + h, x, y, r);
  this.arcTo(x, y, x + w, y, r);
  this.closePath();
}
if (typeof CanvasRenderingContext2D.prototype.roundRect !== 'function') {
  CanvasRenderingContext2D.prototype.roundRect = roundRectPath;
}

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

// Tailles gardées à 100 % ; à l'écran, les éléments de la toile suivent son zoom.
const zoomOf = (s) => (s.board ? board.zoom : 1);
const lineWidthOf = (s) => s.size * zoomOf(s);
// Place que prennent une pointe de flèche, un halo… autour des points de l'élément.
const marginOf = (s) => zoomOf(s) * (s.tool === 'text' ? s.size * 0.4 + 8 : Math.max(14, s.size * 3.2) + s.size + 4);
const eraserRadius = () => Math.max(8, state.size * 2);

// Trait de stylet sensible à la pression : chaque point garde son facteur d'épaisseur
// (w, 1 = épaisseur choisie), et chaque morceau de courbe prend celui de son point.
const hasPressure = (s) => s.tool === 'pen' && s.points.some((q) => q.w !== undefined);
const widthAt = (s, q) => lineWidthOf(s) * (q.w ?? 1);

function drawPressurePath(ctx, s) {
  const pts = s.points;
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, widthAt(s, pts[0]) / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  let from = pts[0];
  let prevW = widthAt(s, pts[0]);
  for (let i = 1; i < pts.length; i++) {
    const q = pts[i];
    const last = i === pts.length - 1;
    const to = last ? q : { x: (q.x + pts[i + 1].x) / 2, y: (q.y + pts[i + 1].y) / 2 };
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    if (last) ctx.lineTo(to.x, to.y);
    else ctx.quadraticCurveTo(q.x, q.y, to.x, to.y);
    // Moyenne avec le point d'avant : l'épaisseur change sans à-coups.
    const w = widthAt(s, q);
    ctx.lineWidth = (prevW + w) / 2;
    ctx.stroke();
    prevW = w;
    from = to;
  }
}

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

const opacityOf = (s) => s.opacity ?? 1;

// Calque de travail : une flèche ou un texte semi-transparent est dessiné opaque puis posé
// d'un coup, sinon les morceaux qui se chevauchent (pointe, contour, fond) se verraient.
const flat = document.createElement('canvas');
const fctx = flat.getContext('2d');
function drawFlattened(ctx, s) {
  const c = ctx.canvas;
  // Il sert à plusieurs calques (l'écran, la toile) : il ne fait que grandir.
  if (flat.width < c.width) flat.width = c.width;
  if (flat.height < c.height) flat.height = c.height;
  if (s.tool === 'text') layoutOf(s); // mise en page gardée en cache sur l'élément
  const T = ctx.getTransform();
  // Pas de cache ici : la flèche en cours de tracé change à chaque mouvement.
  let pts = [s.from, s.to];
  if (s.tool === 'pen') pts = s.points;
  if (isBox(s)) pts = (s.outline || outlineOf(s)).pts;
  if (s.tool === 'text') {
    const r = textBox(s);
    const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    pts = [
      { x: r.x, y: r.y },
      { x: r.x + r.w, y: r.y },
      { x: r.x + r.w, y: r.y + r.h },
      { x: r.x, y: r.y + r.h },
    ].map((p) => rotatePoint(p, s.angle || 0, c));
  }
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const b = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  const m = marginOf(s);
  const x = Math.max(0, Math.floor((b.x0 - m) * T.a + T.e));
  const y = Math.max(0, Math.floor((b.y0 - m) * T.d + T.f));
  const w = Math.min(c.width, Math.ceil((b.x1 + m) * T.a + T.e)) - x;
  const h = Math.min(c.height, Math.ceil((b.y1 + m) * T.d + T.f)) - y;
  if (w <= 0 || h <= 0) return;
  fctx.setTransform(1, 0, 0, 1, 0, 0);
  fctx.clearRect(x, y, w, h);
  fctx.setTransform(T);
  drawStroke(fctx, { ...s, opacity: 1 });
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = opacityOf(s);
  ctx.drawImage(flat, x, y, w, h, x, y, w, h);
  ctx.restore();
}

// Formes : tirets ou pointillés, proportionnés à l'épaisseur.
function dashOf(s) {
  const w = s.size;
  const z = zoomOf(s);
  if (s.dash === 'dash') return [Math.max(8, w * 3) * z, Math.max(6, w * 2.2) * z];
  if (s.dash === 'dot') return [0.01, Math.max(5, w * 2.2) * z];
  return [];
}
const hasFill = (s) => isBox(s) && (s.fill === 'soft' || s.fill === 'solid');

// Pointe de flèche posée en b, dans la direction ang.
function arrowHead(ctx, b, ang, head) {
  ctx.beginPath();
  ctx.moveTo(b.x, b.y);
  ctx.lineTo(b.x - head * Math.cos(ang - 0.45), b.y - head * Math.sin(ang - 0.45));
  ctx.lineTo(b.x - head * Math.cos(ang + 0.45), b.y - head * Math.sin(ang + 0.45));
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

// Remplit (léger ou plein) puis trace le chemin courant.
function fillAndStroke(ctx, s) {
  if (hasFill(s)) {
    ctx.save();
    ctx.setLineDash([]);
    if (s.fill === 'soft') ctx.globalAlpha *= 0.22;
    ctx.fill();
    ctx.restore();
  }
  ctx.stroke();
}

// Gomme « au passage » : chaque élément garde ses coups de gomme (cuts : rayon r, points pts),
// percés dans son propre dessin. L'élément reste entier : il se déplace, se recolore, s'annule.
function punchCuts(ctx, s) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#000';
  ctx.fillStyle = '#000';
  for (const c of s.cuts) {
    ctx.beginPath();
    if (c.pts.length === 1) {
      ctx.arc(c.pts[0].x, c.pts[0].y, c.r, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.lineWidth = c.r * 2;
    c.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  }
  ctx.restore();
}

function drawStroke(ctx, s) {
  const ink = inkOf(s);
  if (ink !== s.color) s = { ...s, color: ink };
  if (s.cuts) {
    // À l'écran, le calque de travail isole l'élément : la gomme ne perce pas ses voisins.
    // Dans une page (page-link.js), chaque dessin a déjà son propre canvas.
    if (ctx.canvas && ctx !== fctx) return drawFlattened(ctx, s);
    drawStroke(ctx, { ...s, cuts: undefined });
    return punchCuts(ctx, s);
  }
  const heads = s.heads || 'end';
  // Les morceaux d'un trait à pression se chevauchent aussi : même calque opaque.
  const layered = s.tool === 'text' || (s.tool === 'arrow' && heads !== 'none') || hasFill(s) || hasPressure(s);
  if (opacityOf(s) < 1 && layered) return drawFlattened(ctx, s);
  if (s.tool === 'text') return drawText(ctx, s);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = lineWidthOf(s);
  ctx.globalAlpha = opacityOf(s);

  switch (s.tool) {
    case 'pen':
      if (hasPressure(s)) drawPressurePath(ctx, s);
      else drawSmoothPath(ctx, s.points);
      break;
    case 'arrow': {
      // Ligne (sans pointe), flèche, ou double flèche.
      const { from: a, to: b } = s;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const head = heads === 'none' ? 0 : Math.min(Math.max(14, s.size * 3.2) * zoomOf(s), len * (heads === 'both' ? 0.4 : 0.6));
      const back = head * 0.7;
      const start = heads === 'both' ? { x: a.x + Math.cos(ang) * back, y: a.y + Math.sin(ang) * back } : a;
      ctx.setLineDash(dashOf(s));
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(b.x - Math.cos(ang) * back, b.y - Math.sin(ang) * back);
      ctx.stroke();
      ctx.setLineDash([]);
      if (heads === 'none') break;
      ctx.lineWidth = Math.min(s.size, 4) * zoomOf(s);
      arrowHead(ctx, b, ang, head);
      if (heads === 'both') arrowHead(ctx, a, ang + Math.PI, head);
      break;
    }
    case 'image': {
      const r = rectOf(s.from, s.to);
      ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
      ctx.rotate(s.angle || 0);
      ctx.drawImage(s.img, -r.w / 2, -r.h / 2, r.w, r.h);
      break;
    }
    case 'rect': {
      // from / to : rectangle avant rotation ; angle : rotation autour de son centre.
      const r = rectOf(s.from, s.to);
      ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
      ctx.rotate(s.angle || 0);
      ctx.setLineDash(dashOf(s));
      ctx.beginPath();
      if (s.round) ctx.roundRect(-r.w / 2, -r.h / 2, r.w, r.h, Math.min(r.w / 2, r.h / 2, Math.max(8 * zoomOf(s), Math.min(r.w, r.h) * 0.18)));
      else ctx.rect(-r.w / 2, -r.h / 2, r.w, r.h);
      fillAndStroke(ctx, s);
      break;
    }
    case 'ellipse': {
      const r = rectOf(s.from, s.to);
      ctx.setLineDash(dashOf(s));
      ctx.beginPath();
      ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, s.angle || 0, 0, Math.PI * 2);
      fillAndStroke(ctx, s);
      break;
    }
    case 'triangle':
    case 'diamond':
    case 'star': {
      const { pts } = s.outline || outlineOf(s);
      ctx.setLineDash(dashOf(s));
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      fillAndStroke(ctx, s);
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

const contrastOf = COLORS.contrastOf;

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

function textBox(s, z = zoomOf(s)) {
  const L = layoutOf(s);
  const pad = padOf(s.size);
  return { x: s.x - pad * z, y: s.y - pad * z, w: (L.w + pad * 2) * z, h: (L.h + pad * 2) * z };
}

function drawText(ctx, s) {
  const L = layoutOf(s);
  const pad = padOf(s.size);
  ctx.save();
  if (s.angle) {
    // Rotation autour du centre du bloc, comme l'éditeur (transform-origin au centre).
    const b = textBox(s);
    ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
    ctx.rotate(s.angle);
    ctx.translate(-(b.x + b.w / 2), -(b.y + b.h / 2));
  }
  const z = zoomOf(s);
  if (z !== 1) {
    // Toile zoomée : le bloc garde sa mise en page, agrandie depuis son coin.
    ctx.translate(s.x, s.y);
    ctx.scale(z, z);
    ctx.translate(-s.x, -s.y);
  }
  if (s.bg === 'soft' || s.bg === 'fill') {
    const b = textBox(s, 1);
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

// Point p ramené dans le repère d'un texte tourné (même repère que textBox).
function unrotateText(s, p) {
  if (!s.angle) return p;
  const b = textBox(s);
  return rotatePoint(p, -s.angle, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
}

function inTextBox(s, p, margin = 0) {
  const q = unrotateText(s, p);
  const b = textBox(s);
  return q.x >= b.x - margin && q.x <= b.x + b.w + margin && q.y >= b.y - margin && q.y <= b.y + b.h + margin;
}

function textAt(p) {
  for (let i = strokes.length - 1; i >= 0; i--) {
    if (strokes[i].tool === 'text' && sameSide(strokes[i], p) && inTextBox(strokes[i], p)) return i;
  }
  return -1;
}

function redraw() {
  bctx.clearRect(0, 0, W, H);
  // Les dessins accrochés passent par un calque par fenêtre, découpé à sa partie visible.
  let run = [];
  let runWid = null;
  const flush = () => {
    if (run.length) drawPinnedRun(runWid, run);
    run = [];
  };
  for (const s of strokes) {
    if (s.board) continue; // sur son propre calque (board.js)
    if (!s.pin) {
      flush();
      drawStroke(bctx, s);
    } else if (shown(s) && !(onPage(s) && paintedByPage(s))) {
      if (s.pin.wid !== runWid) flush();
      runWid = s.pin.wid;
      run.push(s);
    }
  }
  flush();
  drawBoard();
}

function renderLive() {
  lctx.clearRect(0, 0, W, H);
  markBlank();
  if (current) {
    lctx.save();
    clipToBoard(lctx, current.board);
    drawStroke(lctx, current);
    lctx.restore();
  }
  lctx.save();
  if (boardOnly(selItems())) clipToBoard(lctx, true, 8);
  drawSelection(lctx);
  lctx.restore();
  placeSelbar();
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
  pruneSelection();
  syncFromSelection();
  redraw();
  renderLive();
  // La toile ne compte pas : elle se masque en quittant et garde son contenu.
  api.reportCount(strokes.filter((s) => !s.board).length, strokes.filter((s) => s.pin).length);
  if (stickyTimer || strokes.some((s) => s.pin)) stickyChanged();
  if (strokes.some(onPage)) requestPageSync();
  else clearPages();
  syncFollow();
  updateBar();
}

function pushHistory(prev) {
  undoStack.push(prev);
  if (undoStack.length > 300) undoStack.shift();
  redoStack = [];
}

function undo() {
  commitEditor();
  if (gesture) cancelGesture();
  if (!undoStack.length) return;
  const prev = strokes;
  redoStack.push(strokes);
  strokes = undoStack.pop();
  revealBoard(prev);
  selAngle = frameAngleFor(selItems());
  commit();
}

function redo() {
  commitEditor();
  if (gesture) cancelGesture();
  if (!redoStack.length) return;
  const prev = strokes;
  undoStack.push(strokes);
  strokes = redoStack.pop();
  revealBoard(prev);
  selAngle = frameAngleFor(selItems());
  commit();
}

// Une toile masquée garde son contenu : on n'efface pas ce qu'on ne voit pas.
function clearAll() {
  commitEditor();
  const kept = strokes.filter((s) => s.board && !boardOn());
  if (strokes.length === kept.length) return;
  snapshot();
  strokes = kept;
  commit();
}

// Vide l'écran et l'historique. Le contenu de la toile reste, sauf si elle est affichée.
function resetAll() {
  const kept = boardOn() ? [] : strokes.filter((s) => s.board);
  cancelEditor();
  drag = null;
  gesture = null;
  selAngle = 0;
  strokes = kept;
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

function rotatePoint(p, a, c) {
  if (!a) return p;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

// Sommets d'une forme à cadre, avant rotation (l'étoile remplit tout son cadre).
function polyOf(tool, r) {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  switch (tool) {
    case 'triangle':
      return [
        { x: cx, y: r.y },
        { x: r.x + r.w, y: r.y + r.h },
        { x: r.x, y: r.y + r.h },
      ];
    case 'diamond':
      return [
        { x: cx, y: r.y },
        { x: r.x + r.w, y: cy },
        { x: cx, y: r.y + r.h },
        { x: r.x, y: cy },
      ];
    case 'star': {
      const pts = [];
      const top = 1;
      const bottom = Math.sin((54 * Math.PI) / 180);
      const side = Math.cos((18 * Math.PI) / 180);
      for (let i = 0; i < 10; i++) {
        const t = -Math.PI / 2 + (i * Math.PI) / 5;
        const k = i % 2 ? 0.45 : 1;
        pts.push({
          x: cx + ((Math.cos(t) * k) / side) * (r.w / 2),
          y: r.y + ((Math.sin(t) * k + top) / (top + bottom)) * r.h,
        });
      }
      return pts;
    }
    default:
      return [
        { x: r.x, y: r.y },
        { x: r.x + r.w, y: r.y },
        { x: r.x + r.w, y: r.y + r.h },
        { x: r.x, y: r.y + r.h },
      ];
  }
}

function inPolygon(p, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function outlineOf(s) {
  switch (s.tool) {
    case 'arrow':
      return { pts: [s.from, s.to], closed: false };
    case 'image':
    case 'rect':
    case 'triangle':
    case 'diamond':
    case 'star':
    case 'ellipse': {
      const r = rectOf(s.from, s.to);
      const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
      let pts;
      if (s.tool !== 'ellipse') {
        pts = polyOf(s.tool, r);
      } else {
        pts = [];
        for (let i = 0; i < 48; i++) {
          const t = (i / 48) * Math.PI * 2;
          pts.push({ x: c.x + Math.cos(t) * (r.w / 2), y: c.y + Math.sin(t) * (r.h / 2) });
        }
      }
      return { pts: pts.map((p) => rotatePoint(p, s.angle, c)), closed: true };
    }
    default:
      return { pts: s.points, closed: false };
  }
}

// Le point p, avec une marge autour de lui, est-il déjà parti sous la gomme ?
function isCut(s, p, margin = 0) {
  return s.cuts.some((c) => {
    if (c.pts.length === 1) return Math.hypot(p.x - c.pts[0].x, p.y - c.pts[0].y) <= c.r - margin;
    for (let i = 1; i < c.pts.length; i++) if (segDist(p, c.pts[i - 1], c.pts[i]) <= c.r - margin) return true;
    return false;
  });
}

// Reste-t-il du trait [a, b] à portée de p, hors des coups de gomme ?
function segLeft(s, p, a, b, reach) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3));
  for (let i = 0; i <= n; i++) {
    const q = { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n };
    if (Math.hypot(p.x - q.x, p.y - q.y) <= reach && !isCut(s, q, lineWidthOf(s) / 2)) return true;
  }
  return false;
}

// whole : ignore les trous laissés par la gomme (elle-même doit pouvoir y repasser).
function hits(s, p, radius, whole = false) {
  if (!shown(s) || !sameSide(s, p)) return false;
  const holes = s.cuts && !whole;
  if (s.tool === 'text') return inTextBox(s, p, radius) && !(holes && isCut(s, p));
  const { pts, closed } = s.outline;
  if (hasFill(s) && inPolygon(p, pts) && !(holes && isCut(s, p))) return true;
  const reach = radius + lineWidthOf(s) / 2;
  if (pts.length === 1) return Math.hypot(p.x - pts[0].x, p.y - pts[0].y) <= reach && !(holes && isCut(s, pts[0], lineWidthOf(s) / 2));
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (segDist(p, a, b) <= reach && (!holes || segLeft(s, p, a, b, reach))) return true;
  }
  return false;
}

function beginErase(p) {
  erasing = true;
  erasedThisGesture = false;
  eraseFrom = null;
  eraseAt(p);
}

// Fin du geste : ce qui n'a plus rien de visible disparaît pour de bon.
function endErase() {
  erasing = false;
  eraseFrom = null;
  if (!cutting.size) return;
  strokes = strokes.filter((s) => !cutting.has(s.id) || !isBlank(s));
  cutting.clear();
  commit();
}

// Dessine l'élément à part et compte ce qu'il en reste (quelques miettes ne comptent pas).
function isBlank(s) {
  const b = bboxOf(s);
  const m = marginOf(s);
  const w = b.x1 - b.x0 + 2 * m;
  const h = b.y1 - b.y0 + 2 * m;
  const k = Math.min(1, 1600 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * k);
  c.height = Math.ceil(h * k);
  const ctx = c.getContext('2d');
  ctx.scale(k, k);
  ctx.translate(m - b.x0, m - b.y0);
  drawStroke(ctx, { ...s, cuts: undefined, opacity: 1 });
  punchCuts(ctx, s);
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  let left = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 40 && ++left > 8) return false;
  return true;
}

// Gomme « au passage » : perce les éléments touchés entre le dernier point et celui-ci.
function cutAt(p) {
  const r = eraserRadius();
  const from = eraseFrom;
  if (from && Math.hypot(p.x - from.x, p.y - from.y) < 1.5) return;
  eraseFrom = p;
  const steps = from ? Math.max(1, Math.ceil(Math.hypot(p.x - from.x, p.y - from.y) / (r / 2))) : 1;
  const touched = (s) => {
    for (let i = from ? 0 : 1; i <= steps; i++) {
      const t = i / steps;
      const q = from ? { x: from.x + (p.x - from.x) * t, y: from.y + (p.y - from.y) * t } : p;
      if (hits(s, q, r, true)) return true;
    }
    return false;
  };
  const next = strokes.map((s) => {
    if (s.tool === 'image' || !touched(s)) return s;
    const cuts = s.cuts || [];
    const last = cuts[cuts.length - 1];
    // Même geste, sans interruption : le coup de gomme se prolonge.
    const goes = from && last && last.pts[last.pts.length - 1] === from;
    if (!cutting.has(s.id)) {
      cutting.add(s.id);
      if (onPage(s)) requestPageSync(s.pin.wid);
    }
    return {
      ...s,
      cuts: goes ? [...cuts.slice(0, -1), { r, pts: [...last.pts, p] }] : [...cuts, { r, pts: from ? [from, p] : [p] }],
    };
  });
  if (!next.some((s, i) => s !== strokes[i])) return;
  if (!erasedThisGesture) {
    snapshot();
    erasedThisGesture = true;
  }
  strokes = next;
  redraw();
}

function eraseAt(p) {
  if (state.eraserMode === 'partial') return cutAt(p);
  const r = eraserRadius();
  let changed = false;
  for (let i = strokes.length - 1; i >= 0; i--) {
    // On gomme le schéma, jamais l'image dessous : elle se supprime par la sélection.
    if (strokes[i].tool !== 'image' && hits(strokes[i], p, r)) {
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
// Sélection : choisir des éléments, les déplacer, les redimensionner, les supprimer
// et leur appliquer couleur, épaisseur ou style de texte d'un coup.
//   · outil Sélection (V) : clic sur un élément, ou glisser dans le vide ;
//   · depuis n'importe quel outil : ⇧ + glisser trace un rectangle de sélection,
//     ⇧ + clic ajoute ou retire un élément.
// ---------------------------------------------------------------------------
const ACCENT = '#2563eb';
const HANDLE = 9; // côté d'une poignée (px)
const GRAB = 9; // tolérance autour d'une poignée
const ROT_GAP = 26; // distance entre le cadre et la poignée de rotation
const ROT_SNAP = Math.PI / 12; // ⇧ en tournant : pas de 15°
const ROTATE_CURSOR = 'url(rotate-cursor.svg) 12 12, grab';
const RESIZE_CURSORS = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
// Direction de chaque poignée depuis le centre du cadre (repère du cadre, y vers le bas).
const HANDLE_DIRS = { e: 0, se: 1, s: 2, sw: 3, w: 4, nw: -3, n: -2, ne: -1 }; // en huitièmes de tour
const ORIGIN = { x: 0, y: 0 };

const isPath = (s) => s.tool === 'pen';
const BOX_TOOLS = new Set(['rect', 'ellipse', 'triangle', 'diamond', 'star', 'image']);
const isBox = (s) => BOX_TOOLS.has(s.tool);
const selItems = () => strokes.filter((s) => selected.has(s.id));
const selHasText = () => strokes.some((s) => s.tool === 'text' && selected.has(s.id));
// Une flèche seule se règle par ses deux extrémités plutôt que par un cadre.
const isLoneArrow = (items) => items.length === 1 && items[0].tool === 'arrow';

// --- Angles et transformations affines ---
function normAngle(a) {
  a %= Math.PI * 2;
  if (a <= -Math.PI) a += Math.PI * 2;
  else if (a > Math.PI) a -= Math.PI * 2;
  return a;
}
// Rectangles et ellipses sont symétriques : parmi a et a + 180°, garde le plus proche de ref.
function nearHalfTurn(a, ref) {
  let d = normAngle(a - ref);
  if (d > Math.PI / 2) d -= Math.PI;
  else if (d < -Math.PI / 2) d += Math.PI;
  return normAngle(ref + d);
}
const deg = (a) => Math.round((a * 180) / Math.PI);

// Matrice [a, b, c, d, e, f] : (x, y) → (a·x + c·y + e, b·x + d·y + f), comme le canvas.
const apply = (M, p) => ({ x: M[0] * p.x + M[2] * p.y + M[4], y: M[1] * p.x + M[3] * p.y + M[5] });
const applyVec = (M, v) => ({ x: M[0] * v.x + M[2] * v.y, y: M[1] * v.x + M[3] * v.y });
// compose(A, B) : B d'abord, puis A.
const compose = (A, B) => [
  A[0] * B[0] + A[2] * B[1],
  A[1] * B[0] + A[3] * B[1],
  A[0] * B[2] + A[2] * B[3],
  A[1] * B[2] + A[3] * B[3],
  A[0] * B[4] + A[2] * B[5] + A[4],
  A[1] * B[4] + A[3] * B[5] + A[5],
];
const translation = (dx, dy) => [1, 0, 0, 1, dx, dy];
function rotationAround(a, c) {
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return [cos, sin, -sin, cos, c.x - cos * c.x + sin * c.y, c.y - sin * c.x - cos * c.y];
}
const scalingAround = (sx, sy, c) => [sx, 0, 0, sy, c.x - sx * c.x, c.y - sy * c.y];

// Le cadre de la sélection peut être tourné de selAngle : « local » = repère du cadre.
const toLocal = (p, a = selAngle) => rotatePoint(p, -a, ORIGIN);
const toWorld = (p, a = selAngle) => rotatePoint(p, a, ORIGIN);

// --- Géométrie des éléments ---
// Points qui enveloppent un élément (coins d'un texte ou d'un rectangle tournés, etc.).
// Les éléments ne sont jamais modifiés sur place : chaque changement crée un nouvel objet,
// les caches restent donc justes.
const hullCache = new WeakMap();
function hullOf(s) {
  let h = hullCache.get(s);
  if (h) return h;
  if (s.tool === 'text') {
    const b = textBox(s);
    const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    h = [
      { x: b.x, y: b.y },
      { x: b.x + b.w, y: b.y },
      { x: b.x + b.w, y: b.y + b.h },
      { x: b.x, y: b.y + b.h },
    ].map((p) => rotatePoint(p, s.angle, c));
  } else if (isPath(s)) {
    h = s.points;
  } else if (s.tool === 'arrow') {
    h = [s.from, s.to];
  } else {
    h = (s.outline || outlineOf(s)).pts;
  }
  hullCache.set(s, h);
  return h;
}

// Boîte d'un élément dans un repère tourné de a (sans l'épaisseur du trait).
const boxCache = new WeakMap();
function boxIn(s, a = 0) {
  let byAngle = boxCache.get(s);
  if (!byAngle) boxCache.set(s, (byAngle = new Map()));
  let b = byAngle.get(a);
  if (b) return b;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of hullOf(s)) {
    const x = p.x * cos + p.y * sin;
    const y = -p.x * sin + p.y * cos;
    b.x0 = Math.min(b.x0, x);
    b.y0 = Math.min(b.y0, y);
    b.x1 = Math.max(b.x1, x);
    b.y1 = Math.max(b.y1, y);
  }
  byAngle.set(a, b);
  return b;
}
const bboxOf = (s) => boxIn(s, 0);

// Dans le repère du cadre : G = boîte des éléments ; F = cadre affiché, G élargi de la
// moitié du trait le plus épais.
function frameOf(items, a = selAngle) {
  const G = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  let m = 0;
  for (const s of items) {
    const b = boxIn(s, a);
    G.x0 = Math.min(G.x0, b.x0);
    G.y0 = Math.min(G.y0, b.y0);
    G.x1 = Math.max(G.x1, b.x1);
    G.y1 = Math.max(G.y1, b.y1);
    if (s.tool !== 'text') m = Math.max(m, lineWidthOf(s) / 2);
  }
  m += 4;
  return { G, m, F: { x: G.x0 - m, y: G.y0 - m, w: G.x1 - G.x0 + 2 * m, h: G.y1 - G.y0 + 2 * m } };
}

// Orientation du cadre quand la sélection change : celle de la forme si elle est seule.
function frameAngleFor(items) {
  return items.length === 1 && (isBox(items[0]) || items[0].tool === 'text') ? items[0].angle || 0 : 0;
}

// Poignées : x / y à l'écran, lx / ly dans le repère du cadre.
function handlesOf(items) {
  if (!items.length) return [];
  if (isLoneArrow(items)) {
    const a = items[0];
    return [
      { id: 'from', x: a.from.x, y: a.from.y },
      { id: 'to', x: a.to.x, y: a.to.y },
    ];
  }
  const { F } = frameOf(items);
  const [l, c, r] = [F.x, F.x + F.w / 2, F.x + F.w];
  const [t, m, b] = [F.y, F.y + F.h / 2, F.y + F.h];
  // Les coins d'abord : ils gagnent quand les poignées se chevauchent.
  const hs = [
    { id: 'nw', lx: l, ly: t },
    { id: 'ne', lx: r, ly: t },
    { id: 'se', lx: r, ly: b },
    { id: 'sw', lx: l, ly: b },
  ];
  // Une image garde ses proportions : seulement les coins.
  const sides = !items.every((s) => s.tool === 'image');
  if (sides && F.w >= 40) hs.push({ id: 'n', lx: c, ly: t }, { id: 's', lx: c, ly: b });
  if (sides && F.h >= 40) hs.push({ id: 'e', lx: r, ly: m }, { id: 'w', lx: l, ly: m });
  // Poignée de rotation au-dessus du cadre, ou en dessous si elle sortirait de l'écran (ou de la toile).
  let rot = { id: 'rot', lx: c, ly: t - ROT_GAP, bx: c, by: t };
  const w = toWorld({ x: rot.lx, y: rot.ly });
  const view = boardOnly(items) && boardOn() ? boardArea() : { x: 0, y: 0, w: W, h: H };
  if (!inArea(view, w, -8)) rot = { id: 'rot', lx: c, ly: b + ROT_GAP, bx: c, by: b };
  hs.push(rot);
  return hs.map((h) => ({ ...h, ...toWorld({ x: h.lx, y: h.ly }) }));
}

function handleAt(p) {
  const items = selItems();
  if (!inReach(items, p)) return null;
  return handlesOf(items).find((h) => Math.hypot(p.x - h.x, p.y - h.y) <= GRAB) || null;
}

function handleCursor(id) {
  if (id === 'from' || id === 'to') return 'crosshair';
  if (id === 'rot') return ROTATE_CURSOR;
  // Le curseur suit l'orientation du cadre.
  const i = Math.round(HANDLE_DIRS[id] + selAngle / (Math.PI / 4));
  return RESIZE_CURSORS[((i % 4) + 4) % 4];
}

// Le point tombe-t-il dans le cadre de la sélection ?
function onSelection(p) {
  const items = selItems();
  if (!items.length || !inReach(items, p)) return false;
  if (isLoneArrow(items)) return hits(items[0], p, 8);
  const { F } = frameOf(items);
  const q = toLocal(p);
  return q.x >= F.x && q.x <= F.x + F.w && q.y >= F.y && q.y <= F.y + F.h;
}

// Élément sous le pointeur : d'abord les traits (le plus récent gagne), puis l'intérieur
// des rectangles et ellipses (le plus petit gagne), pour les attraper facilement.
function itemAt(p) {
  for (let i = strokes.length - 1; i >= 0; i--) if (hits(strokes[i], p, 6)) return strokes[i];
  let best = null;
  let area = Infinity;
  for (const s of strokes) {
    if (!isBox(s) || !shown(s) || !sameSide(s, p)) continue;
    const r = rectOf(s.from, s.to);
    const q = rotatePoint(p, -(s.angle || 0), { x: r.x + r.w / 2, y: r.y + r.h / 2 });
    let inside = q.x >= r.x && q.x <= r.x + r.w && q.y >= r.y && q.y <= r.y + r.h;
    if (inside && s.tool !== 'rect' && s.tool !== 'ellipse') inside = inPolygon(p, s.outline.pts);
    if (inside && s.tool === 'ellipse') {
      const rx = r.w / 2;
      const ry = r.h / 2;
      inside = rx > 0 && ry > 0 && ((q.x - r.x - rx) / rx) ** 2 + ((q.y - r.y - ry) / ry) ** 2 <= 1;
    }
    if (inside && r.w * r.h < area) {
      best = s;
      area = r.w * r.h;
    }
  }
  return best;
}

// Le segment [a, b] traverse-t-il le rectangle r ? (Liang-Barsky)
function segHitsRect(a, b, r) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [
    [-dx, a.x - r.x],
    [dx, r.x + r.w - a.x],
    [-dy, a.y - r.y],
    [dy, r.y + r.h - a.y],
  ]) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      t0 = Math.max(t0, t);
    } else {
      if (t < t0) return false;
      t1 = Math.min(t1, t);
    }
  }
  return true;
}

// Un élément est pris dès que le rectangle touche son tracé (un rectangle tracé à
// l'intérieur d'une grande forme vide ne la prend pas ; un texte, si).
function inMarquee(s, r) {
  if (!shown(s)) return false;
  const pad = s.tool === 'text' ? 0 : lineWidthOf(s) / 2;
  const R = { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 };
  const b = bboxOf(s);
  if (b.x1 < R.x || b.x0 > R.x + R.w || b.y1 < R.y || b.y0 > R.y + R.h) return false;
  if (s.tool === 'text') {
    if (!s.angle || inTextBox(s, { x: r.x + r.w / 2, y: r.y + r.h / 2 })) return true;
    const h = hullOf(s);
    return h.some((p, i) => segHitsRect(p, h[(i + 1) % 4], R));
  }
  const { pts, closed } = s.outline;
  if (pts.length === 1) return true;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) if (segHitsRect(pts[i], pts[(i + 1) % pts.length], R)) return true;
  return false;
}

// --- Transformations (toujours vers un nouvel objet) ---
// M : matrice affine. k : facteur appliqué à la taille d'un texte. turn : rotation exacte
// (en radians) quand M est une rotation, pour que l'angle des formes reste propre.
// L'épaisseur des traits ne change jamais.
function transformed(s, M, opts = {}) {
  const n = reshaped(s, M, opts);
  if (s.cuts) {
    // Un texte ne se déforme pas : ses trous suivent sa taille, son angle et son centre.
    const mid = (t) => {
      const b = textBox(t);
      return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    };
    n.cuts = movedCuts(s.cuts, s.tool === 'text' ? similarity(mid(s), mid(n), n.size / s.size, opts.turn || 0) : M);
  }
  return n;
}

// Amène c en d, avec un agrandissement k et une rotation a.
const similarity = (c, d, k, a) =>
  compose(translation(d.x - c.x, d.y - c.y), compose(rotationAround(a, c), scalingAround(k, k, c)));
function movedCuts(cuts, M) {
  const k = Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2]));
  return cuts.map((c) => ({ r: Math.max(1, c.r * k), pts: c.pts.map((p) => apply(M, p)) }));
}

function reshaped(s, M, { k = 1, turn = null } = {}) {
  if (s.tool === 'text') {
    const b = textBox(s);
    const c = apply(M, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
    const n = { ...s };
    if (turn !== null) n.angle = normAngle((s.angle || 0) + turn);
    if (k !== 1) {
      n.size = clampTextSize(s.size * k);
      n.layout = undefined;
    }
    // Le texte garde son centre : il grandit et tourne autour de lui.
    const nb = textBox(n);
    const pad = padOf(n.size) * zoomOf(n);
    n.x = c.x - nb.w / 2 + pad;
    n.y = c.y - nb.h / 2 + pad;
    return n;
  }
  if (isBox(s)) {
    // Rectangle / ellipse : centre, deux demi-axes et un angle. Les axes passent par M ;
    // si M les déforme (forme tournée étirée de biais), la surface est conservée.
    const r = rectOf(s.from, s.to);
    const a = s.angle || 0;
    const c = apply(M, { x: r.x + r.w / 2, y: r.y + r.h / 2 });
    const u = applyVec(M, { x: (Math.cos(a) * r.w) / 2, y: (Math.sin(a) * r.w) / 2 });
    const v = applyVec(M, { x: (-Math.sin(a) * r.h) / 2, y: (Math.cos(a) * r.h) / 2 });
    const hw = Math.hypot(u.x, u.y);
    const hh = hw > 1e-9 ? Math.abs(u.x * v.y - u.y * v.x) / hw : Math.hypot(v.x, v.y);
    let angle = a;
    if (turn !== null) angle = normAngle(a + turn);
    else if (hw > 1e-9) angle = nearHalfTurn(Math.atan2(u.y, u.x), a);
    const n = { ...s, from: { x: c.x - hw, y: c.y - hh }, to: { x: c.x + hw, y: c.y + hh }, angle };
    n.outline = outlineOf(n);
    return n;
  }
  const moved = (p) => (p.w === undefined ? apply(M, p) : { ...apply(M, p), w: p.w });
  const n = { ...s, points: s.points && s.points.map(moved), from: apply(M, s.from), to: apply(M, s.to) };
  n.outline = outlineOf(n);
  return n;
}

const translated = (s, dx, dy) => transformed(s, translation(dx, dy));

function textPatched(s, patch) {
  if (s.tool !== 'text' || Object.keys(patch).every((k) => s[k] === patch[k])) return s;
  return { ...s, ...patch, layout: undefined };
}

// --- État de la sélection ---
function syncFromSelection() {
  const texts = selItems().filter((s) => s.tool === 'text');
  const hadText = document.body.classList.contains('sel-text');
  document.body.classList.toggle('has-sel', selected.size > 0);
  document.body.classList.toggle('sel-text', texts.length > 0);
  if (texts.length) {
    // La barre Texte montre le style du premier texte sélectionné.
    const t = texts[0];
    state.text = { font: t.font, size: t.size, bold: t.bold, italic: t.italic, underline: t.underline, align: t.align, bg: t.bg };
  } else if (hadText && !edit) {
    loadTextDefaults();
  }
}

function selectionChanged() {
  syncFromSelection();
  if (selected.size && !selHintShown && mode === 'draw' && settings.showHints && state.tool !== 'select') {
    selHintShown = true;
    showSelectionHint();
  }
  updateBar();
  renderLive();
}

function setSelection(ids) {
  const next = new Set(ids);
  if (next.size === selected.size && [...next].every((id) => selected.has(id))) return;
  selected = next;
  selAngle = frameAngleFor(selItems());
  selectionChanged();
  // La page cache les dessins sélectionnés : l'overlay les montre pendant la retouche.
  if (strokes.some(onPage)) {
    redraw();
    requestPageSync();
  }
}

function toggleSelected(id) {
  const next = new Set(selected);
  if (!next.delete(id)) next.add(id);
  setSelection(next);
}

function pruneSelection() {
  if (!selected.size) return;
  const alive = new Set(strokes.map((s) => s.id));
  const next = [...selected].filter((id) => alive.has(id));
  if (next.length !== selected.size) setSelection(next);
}

const clampTo = (r, p) => ({ x: Math.max(r.x, Math.min(r.x + r.w, p.x)), y: Math.max(r.y, Math.min(r.y + r.h, p.y)) });

// Applique fn à chaque élément sélectionné, en une seule étape d'annulation.
function applyToSelection(fn) {
  if (!selected.size) return false;
  const prev = strokes;
  let changed = false;
  strokes = strokes.map((s) => {
    if (!selected.has(s.id)) return s;
    const n = fn(s);
    if (n !== s) changed = true;
    return n;
  });
  if (!changed) {
    strokes = prev;
    return false;
  }
  pushHistory(prev);
  commit();
  return true;
}

function deleteSelection() {
  if (!selected.size) return;
  const n = selected.size;
  const prev = strokes;
  strokes = strokes.filter((s) => !selected.has(s.id));
  pushHistory(prev);
  setSelection([]);
  commit();
  toast(n === 1 ? 'Élément supprimé' : `<kbd>${n}</kbd> éléments supprimés`);
}

function duplicateSelection() {
  const items = selItems();
  if (!items.length) return;
  const prev = strokes;
  const a = selAngle;
  const copies = items.map((s) => ({ ...translated(s, 16, 16), id: newId() }));
  strokes = strokes.concat(copies);
  pushHistory(prev);
  setSelection(copies.map((s) => s.id));
  selAngle = a; // les copies gardent l'orientation du cadre
  commit();
}

function selectAll() {
  commitEditor();
  // Toile affichée : ⌘A prend son contenu, et seulement lui.
  const items = strokes.filter((s) => shown(s) && !!s.board === boardOn());
  if (!items.length) return;
  setSelection(items.map((s) => s.id));
  updateHover();
}

// Centre de rotation : celui du cadre (le milieu d'une flèche seule).
function selectionPivot(items) {
  if (isLoneArrow(items)) return { x: (items[0].from.x + items[0].to.x) / 2, y: (items[0].from.y + items[0].to.y) / 2 };
  const { F } = frameOf(items);
  return toWorld({ x: F.x + F.w / 2, y: F.y + F.h / 2 });
}

// Pivote la sélection d'un angle donné (bouton de la pilule, ⇧R).
function rotateSelection(turn) {
  const items = selItems();
  if (!items.length) return;
  const M = rotationAround(turn, selectionPivot(items));
  const a = selAngle;
  selAngle = normAngle(a + turn);
  if (!applyToSelection((s) => transformed(s, M, { turn }))) selAngle = a;
  toast(`Rotation <kbd>${deg(selAngle)}°</kbd>`);
}

// --- Gestes : rectangle de sélection, déplacement, redimensionnement, rotation ---
function gestureBase(type, p) {
  const items = selItems();
  return { type, start: p, items, idx: items.map((s) => strokes.indexOf(s)), snap: strokes.slice(), moved: false };
}

// clickItem : l'élément sélectionné sous le pointeur ; shiftClick : ⇧ + clic le retire ;
// fresh : l'élément vient d'être choisi par ce même clic.
function beginMove(p, opts) {
  gesture = { ...gestureBase('move', p), ...opts };
  setHoverCursor('move');
}

function beginHandle(h, p) {
  if (h.id === 'rot') return beginRotate(p);
  const g = gestureBase('resize', p);
  const { G, m } = frameOf(g.items);
  Object.assign(g, { handle: h.id, G, m, a: selAngle, keepRatio: g.items.every((s) => s.tool === 'text' || s.tool === 'image') });
  if (h.id === 'from' || h.id === 'to') {
    const end = g.items[0][h.id];
    g.off = { x: p.x - end.x, y: p.y - end.y };
  } else {
    // Écart entre le pointeur et le bord saisi (repère du cadre), pour que le bord suive
    // la souris sans sauter.
    const q = toLocal(p);
    const ex = h.id.includes('w') ? G.x0 - m : h.id.includes('e') ? G.x1 + m : q.x;
    const ey = h.id.includes('n') ? G.y0 - m : h.id.includes('s') ? G.y1 + m : q.y;
    g.off = { x: q.x - ex, y: q.y - ey };
  }
  gesture = g;
  setHoverCursor(handleCursor(h.id));
}

function beginRotate(p) {
  const g = gestureBase('rotate', p);
  const pivot = selectionPivot(g.items);
  Object.assign(g, { pivot, a0: selAngle, from: Math.atan2(p.y - pivot.y, p.x - pivot.x) });
  gesture = g;
  setHoverCursor(ROTATE_CURSOR);
}

function beginMarquee(p, additive) {
  gesture = { type: 'marquee', start: p, end: p, additive, base: additive ? new Set(selected) : new Set() };
  if (!additive) setSelection([]);
  setHoverCursor('crosshair');
}

// Décide au moment du clic si la sélection prend la main. Sinon, l'outil courant dessine.
function startSelectGesture(p, e) {
  const shift = e.shiftKey;
  const selTool = state.tool === 'select';
  if (selected.size) {
    const h = handleAt(p);
    if (h) {
      beginHandle(h, p);
      return true;
    }
    const it = itemAt(p);
    const itSel = !!it && selected.has(it.id);
    // ⇧ + glisser sélectionne toujours, sauf en partant d'un élément déjà sélectionné.
    if (itSel || (!shift && onSelection(p) && !(selTool && it))) {
      beginMove(p, { clickItem: itSel ? it : null, shiftClick: shift });
      return true;
    }
  }
  if (selTool && !shift) {
    const it = itemAt(p);
    if (it) {
      setSelection([it.id]);
      beginMove(p, { clickItem: it, fresh: true });
      return true;
    }
  }
  if (selTool || shift) {
    beginMarquee(p, shift);
    return true;
  }
  return false;
}

function resizeTo(g, p) {
  const h = g.handle;
  if (h === 'from' || h === 'to') {
    const s = g.items[0];
    let q = { x: p.x - g.off.x, y: p.y - g.off.y };
    if (mods.shift) q = constrain(s[h === 'from' ? 'to' : 'from'], q, true, 'arrow');
    const n = { ...s, [h]: q };
    n.outline = outlineOf(n);
    if (s.cuts) {
      const v = { x: s.to.x - s.from.x, y: s.to.y - s.from.y };
      const u = { x: n.to.x - n.from.x, y: n.to.y - n.from.y };
      const k = Math.hypot(u.x, u.y) / Math.max(1, Math.hypot(v.x, v.y));
      n.cuts = movedCuts(s.cuts, similarity(s.from, n.from, k, Math.atan2(u.y, u.x) - Math.atan2(v.y, v.x)));
    }
    strokes[g.idx[0]] = n;
    return;
  }
  // Tout se calcule dans le repère du cadre, puis revient à l'écran.
  const q = toLocal(p, g.a);
  const { G, m } = g;
  const gw = G.x1 - G.x0;
  const gh = G.y1 - G.y0;
  const cx = (G.x0 + G.x1) / 2;
  const cy = (G.y0 + G.y1) / 2;
  const L = h.includes('w');
  const R = h.includes('e');
  const T = h.includes('n');
  const B = h.includes('s');
  let [sx, sy, ax, ay] = [1, 1, G.x0, G.y0];
  // ⌥ : redimensionne depuis le centre.
  if ((L || R) && gw > 0.5) {
    ax = mods.alt ? cx : L ? G.x1 : G.x0;
    const pos = q.x - g.off.x + (L ? m : -m);
    sx = (pos - ax) / ((L ? G.x0 : G.x1) - ax);
  }
  if ((T || B) && gh > 0.5) {
    ay = mods.alt ? cy : T ? G.y1 : G.y0;
    const pos = q.y - g.off.y + (T ? m : -m);
    sy = (pos - ay) / ((T ? G.y0 : G.y1) - ay);
  }
  const corner = h.length === 2;
  const sign = (v) => (v < 0 ? -1 : 1);
  // ⇧ sur un coin (ou une sélection de textes et d'images) : garde les proportions.
  if (corner && (mods.shift || g.keepRatio)) {
    const k = gw > 0.5 && gh > 0.5 ? Math.max(Math.abs(sx), Math.abs(sy)) : gw > 0.5 ? Math.abs(sx) : Math.abs(sy);
    sx = sign(sx) * k;
    sy = sign(sy) * k;
  }
  // Jamais plus petit que 2 px : la forme ne s'écrase pas.
  if (gw > 0.5 && Math.abs(sx * gw) < 2) sx = (sign(sx) * 2) / gw;
  if (gh > 0.5 && Math.abs(sy * gh) < 2) sy = (sign(sy) * 2) / gh;
  const k = corner ? Math.sqrt(Math.abs(sx * sy)) : L || R ? Math.abs(sx) : Math.abs(sy);
  const M = compose(rotationAround(g.a, ORIGIN), compose(scalingAround(sx, sy, { x: ax, y: ay }), rotationAround(-g.a, ORIGIN)));
  g.items.forEach((s, i) => (strokes[g.idx[i]] = transformed(s, M, { k })));
}

function rotateTo(g, p) {
  let d = Math.atan2(p.y - g.pivot.y, p.x - g.pivot.x) - g.from;
  // ⇧ : l'orientation du cadre tombe sur un multiple de 15°.
  if (mods.shift) d = Math.round((g.a0 + d) / ROT_SNAP) * ROT_SNAP - g.a0;
  d = normAngle(d);
  const M = rotationAround(d, g.pivot);
  g.items.forEach((s, i) => (strokes[g.idx[i]] = transformed(s, M, { turn: d })));
  selAngle = normAngle(g.a0 + d);
  toast(`<kbd>${deg(selAngle)}°</kbd>`);
}

function updateGesture() {
  const g = gesture;
  const p = pointer;
  if (g.type === 'marquee') {
    g.end = p;
    // Sur la toile, rien de ce qui dépasse de la feuille n'est pris.
    const end = onBoard(g.start) ? clampTo(boardArea(), p) : p;
    const r = rectOf(g.start, end);
    const ids = new Set(g.base);
    if (r.w > 2 || r.h > 2) for (const s of strokes) if (sameSide(s, g.start) && inMarquee(s, r)) ids.add(s.id);
    setSelection(ids);
    renderLive();
    return;
  }
  let dx = p.x - g.start.x;
  let dy = p.y - g.start.y;
  if (!g.moved && Math.hypot(dx, dy) < 3) return;
  g.moved = true;
  if (g.type === 'move') {
    // ⇧ pendant le déplacement : horizontal ou vertical seulement.
    if (mods.shift) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    g.items.forEach((s, i) => (strokes[g.idx[i]] = translated(s, dx, dy)));
  } else if (g.type === 'rotate') {
    rotateTo(g, p);
  } else {
    resizeTo(g, p);
  }
  redraw();
  renderLive();
}

function endSelectGesture() {
  const g = gesture;
  gesture = null;
  if (g.type === 'marquee') {
    const r = rectOf(g.start, g.end);
    if (r.w <= 2 && r.h <= 2 && g.additive) {
      // ⇧ + clic sur un élément : il rejoint la sélection.
      const it = itemAt(g.start);
      if (it) toggleSelected(it.id);
    }
  } else if (g.moved) {
    pushHistory(g.snap);
    commit();
  } else if (g.type === 'move') {
    // Simple clic, sans glisser.
    const it = g.clickItem;
    if (g.shiftClick) {
      if (it) toggleSelected(it.id);
    } else if (!g.fresh) {
      setSelection(state.tool === 'select' && it ? [it.id] : []);
    }
  }
  renderLive();
}

function cancelGesture() {
  const g = gesture;
  gesture = null;
  if (!g) return;
  if (g.type === 'marquee') {
    setSelection(g.base);
  } else if (g.moved) {
    if (g.type === 'rotate') selAngle = g.a0;
    strokes = g.snap;
    commit();
  }
  renderLive();
  updateHover();
}

// --- Rendu de la sélection (sur le calque « live ») ---
function drawHandle(ctx, x, y, round) {
  ctx.beginPath();
  if (round) ctx.arc(x, y, 6, 0, Math.PI * 2);
  else ctx.roundRect(x - HANDLE / 2, y - HANDLE / 2, HANDLE, HANDLE, 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = ACCENT;
  ctx.stroke();
}

function drawSelection(ctx) {
  if (gesture && gesture.type === 'marquee') {
    const r = rectOf(gesture.start, gesture.end);
    ctx.save();
    ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1;
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w, r.h);
    ctx.restore();
  }
  const items = selItems();
  if (!items.length) return;
  const hs = handlesOf(items);
  ctx.save();
  if (isLoneArrow(items)) {
    for (const h of hs) drawHandle(ctx, h.x, h.y, true);
    ctx.restore();
    return;
  }
  // On dessine dans le repère du cadre : il tourne avec la sélection.
  ctx.rotate(selAngle);
  if (items.length > 1) {
    // Chaque élément d'une sélection multiple est entouré d'un fin pointillé.
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = ACCENT;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1;
    for (const s of items) {
      const b = boxIn(s, selAngle);
      const m = (s.tool === 'text' ? 0 : lineWidthOf(s) / 2) + 2;
      ctx.strokeRect(b.x0 - m, b.y0 - m, b.x1 - b.x0 + m * 2, b.y1 - b.y0 + m * 2);
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
  const { F } = frameOf(items);
  const rot = hs.find((h) => h.id === 'rot');
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 3;
  ctx.strokeRect(F.x, F.y, F.w, F.h);
  ctx.beginPath();
  ctx.moveTo(rot.bx, rot.by);
  ctx.lineTo(rot.lx, rot.ly);
  ctx.stroke();
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(F.x, F.y, F.w, F.h);
  ctx.stroke();
  for (const h of hs) {
    if (h.id !== 'rot') drawHandle(ctx, h.lx, h.ly, false);
  }
  // Poignée de rotation : rond avec un point au centre.
  drawHandle(ctx, rot.lx, rot.ly, true);
  ctx.beginPath();
  ctx.arc(rot.lx, rot.ly, 2, 0, Math.PI * 2);
  ctx.fillStyle = ACCENT;
  ctx.fill();
  ctx.restore();
}

// Petite pilule sous la sélection : nombre d'éléments, pivoter, dupliquer, supprimer.
function placeSelbar() {
  let items = mode === 'draw' && !edit ? selItems() : [];
  // Sélection sortie de la feuille en défilant : plus de pilule.
  if (boardOnly(items) && boardOn() && !items.some((s) => inMarquee(s, boardArea()))) items = [];
  selbar.hidden = !items.length;
  if (!items.length) return;
  selbar.classList.toggle('busy', !!gesture);
  selCount.textContent = items.length === 1 ? '1 élément' : `${items.length} éléments`;
  // Boîte à l'écran du cadre et de ses poignées, pour ne rien recouvrir.
  const pts = handlesOf(items).map((h) => ({ x: h.x, y: h.y }));
  if (!isLoneArrow(items)) {
    const { F } = frameOf(items);
    for (const [x, y] of [
      [F.x, F.y],
      [F.x + F.w, F.y],
      [F.x + F.w, F.y + F.h],
      [F.x, F.y + F.h],
    ])
      pts.push(toWorld({ x, y }));
  }
  const x0 = Math.min(...pts.map((p) => p.x)) - 8;
  const x1 = Math.max(...pts.map((p) => p.x)) + 8;
  const y0 = Math.min(...pts.map((p) => p.y)) - 8;
  const y1 = Math.max(...pts.map((p) => p.y)) + 8;
  const bw = selbar.offsetWidth;
  const bh = selbar.offsetHeight;
  const x = Math.max(8, Math.min(W - bw - 8, (x0 + x1) / 2 - bw / 2));
  // Sous la sélection de préférence, sinon au-dessus : jamais hors de l'écran ni sous
  // la barre d'outils ou la barre Texte.
  const bars = [bar, textbar].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
  const free = (y) =>
    y >= 8 &&
    y + bh <= H - 8 &&
    bars.every((r) => x + bw <= r.left || x >= r.right || y + bh <= r.top - 6 || y >= r.bottom + 6);
  const below = y1 + 8;
  const above = y0 - 8 - bh;
  let y = [below, above].find(free);
  if (y === undefined) y = Math.max(8, Math.min(H - bh - 8, above));
  selbar.style.left = `${Math.round(x)}px`;
  selbar.style.top = `${Math.round(y)}px`;
}

// Curseur système au survol : poignées, cadre de la sélection, outil Sélection.
function updateHover() {
  let c = '';
  if (mode === 'draw' && !overUI && !edit) {
    if (selected.size) {
      const h = handleAt(pointer);
      if (h) c = handleCursor(h.id);
      else if (onSelection(pointer)) c = 'move';
    }
    if (!c && state.tool === 'select') c = itemAt(pointer) ? 'move' : 'crosshair';
  }
  setHoverCursor(c);
}

function setHoverCursor(c) {
  if (c === hoverCur) return;
  hoverCur = c;
  document.body.style.cursor = c;
  updateCursorStyle();
}

// ---------------------------------------------------------------------------
// Pointeur
// ---------------------------------------------------------------------------
function point(e) {
  return { x: e.clientX, y: e.clientY };
}

// ---------------------------------------------------------------------------
// Tablette graphique
// ---------------------------------------------------------------------------
// Deux sources de pression : le PointerEvent quand le moteur web reconnaît un stylet
// (pointerType « pen », Windows), sinon les échantillons natifs que le cœur lit sur macOS
// (le moteur web de macOS présente le stylet comme une souris, sans pression).
const tablet = {
  pressure: null, // dernière pression native (0 à 1)
  at: 0, // moment de cet échantillon
  eraserTip: false, // le stylet est retourné : son bout gomme est près de la tablette
  smooth: null, // pression lissée du trait en cours
};
const TABLET_FRESH_MS = 200;
// Réponse du stylet : « douce » épaissit dès qu'on effleure, « ferme » demande d'appuyer.
const TABLET_CURVES = { soft: 0.55, normal: 1, firm: 1.7 };

api.onTablet((t) => {
  if (t.kind === 'point') {
    tablet.pressure = t.pressure;
    tablet.at = performance.now();
  } else if (t.kind === 'proximity') {
    tablet.eraserTip = t.entering && t.eraser;
    if (!t.entering) tablet.pressure = null;
    updateCursorStyle();
  }
});
// État de la tablette, envoyé aussi hors du mode dessin : le stylet peut être déjà
// retourné quand on entre en mode dessin.
const tabletStatus = (t) => {
  if (!t) return;
  tablet.eraserTip = !!t.eraser;
  if (!t.near) tablet.pressure = null;
  updateCursorStyle();
};
api.onTabletStatus(tabletStatus);

// Pression brute de l'événement (0 à 1), ou null si l'appareil n'en donne pas.
function rawPressure(e) {
  if (e.pointerType === 'pen' && e.pressure > 0) return e.pressure;
  if (tablet.pressure !== null && performance.now() - tablet.at < TABLET_FRESH_MS) return tablet.pressure;
  return null;
}

// Facteur d'épaisseur du point (1 = épaisseur choisie, de 0,2 à 1,8), ou undefined sans pression.
function pressureWidth(e, first = false) {
  if (settings.tabletPressure === false) return undefined;
  let p = rawPressure(e);
  if (p === null) return undefined;
  // Au premier contact, la tablette n'a souvent pas encore mesuré la pression.
  if (first && p < 0.05) p = 0.3;
  tablet.smooth = first || tablet.smooth === null ? p : tablet.smooth * 0.6 + p * 0.4;
  const c = Math.pow(Math.max(0, Math.min(1, tablet.smooth)), TABLET_CURVES[settings.tabletCurve] || 1);
  return Math.round((0.2 + 1.6 * c) * 1000) / 1000;
}

// Le bout gomme du stylet efface, quel que soit l'outil choisi.
function penErases(e) {
  if (settings.tabletEraser === false) return false;
  if (tablet.eraserTip) return true;
  return !!e && e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) !== 0);
}
const eraserShown = () => state.tool === 'eraser' || (settings.tabletEraser !== false && tablet.eraserTip);

live.addEventListener('pointerdown', (e) => {
  const rubber = mode === 'draw' && !edit && penErases(e);
  if (mode !== 'draw' || (e.button !== 0 && !rubber)) return;
  const p = point(e);
  pointer = p;
  mods = { shift: e.shiftKey, alt: e.altKey };
  closeFontPop();
  closeColorPop();
  closeShapePop();
  closeEraserPop();
  if (edit) {
    // Un clic hors de l'éditeur valide le texte en cours.
    commitEditor();
    return;
  }
  if (state.tool === 'mouse') {
    // Mode souris : cliquer sur la toile reprend le dessin.
    setState({ tool: lastDrawTool });
    return;
  }
  if (rubber) {
    live.setPointerCapture(e.pointerId);
    beginErase(p);
    return;
  }
  if (startSelectGesture(p, e)) {
    live.setPointerCapture(e.pointerId);
    renderLive();
    return;
  }
  // Un clic hors de la sélection la retire, puis l'outil reprend la main.
  const deselected = selected.size > 0;
  if (deselected) setSelection([]);
  if (state.tool === 'text') {
    if (deselected) return;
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
    beginErase(p);
    return;
  }
  current = {
    id: newId(),
    tool: state.tool,
    color: state.color,
    ...(state.opacity < 1 && { opacity: state.opacity }),
    size: state.size,
    ...(isShapeTool(state.tool) && shapeProps(state.tool)),
    ...(onBoard(p) && { board: true }),
    points: [p],
    from: p,
    to: p,
  };
  if (current.tool === 'pen') {
    const w = pressureWidth(e, true);
    if (w !== undefined) current.points[0] = { ...p, w };
  }
  if (deselected) current.afterDeselect = true;
  renderLive();
});

live.addEventListener('pointermove', (e) => {
  pointer = point(e);
  mods = { shift: e.shiftKey, alt: e.altKey };
  moveCursor();
  if (gesture) {
    updateGesture();
    return;
  }
  if (!drag && !current && !erasing) updateHover();
  if (drag) {
    const dx = pointer.x - drag.start.x;
    const dy = pointer.y - drag.start.y;
    if (!drag.snap && Math.hypot(dx, dy) < 4) return;
    if (!drag.snap) {
      drag.snap = strokes.slice();
      if (onPage(drag.orig)) requestPageSync(drag.orig.pin.wid);
    }
    const o = drag.orig;
    strokes[drag.index] = { ...o, x: o.x + dx, y: o.y + dy, layout: o.layout };
    redraw();
    return;
  }
  if (state.tool === 'text' && !erasing) {
    document.body.classList.toggle('over-text', !edit && textAt(pointer) >= 0);
    return;
  }
  const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  if (erasing) {
    for (const ev of events.length ? events : [e]) eraseAt(point(ev));
    return;
  }
  if (!current) return;
  if (current.tool === 'pen') {
    for (const ev of events.length ? events : [e]) {
      const q = point(ev);
      const last = current.points[current.points.length - 1];
      if (Math.hypot(q.x - last.x, q.y - last.y) < 1) continue;
      const w = pressureWidth(ev);
      current.points.push(w === undefined ? q : { ...q, w });
    }
  } else {
    current.to = constrain(current.from, pointer, e.shiftKey, current.tool);
  }
  renderLive();
});

function endGesture() {
  if (gesture) {
    endSelectGesture();
    updateHover();
    return;
  }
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
    endErase();
    return;
  }
  if (!current) return;
  const s = current;
  current = null;
  renderLive();
  const isShape = s.tool !== 'pen';
  if (isShape && Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y) < 3) return;
  if (s.afterDeselect) {
    // Le clic servait seulement à retirer la sélection : pas de point parasite.
    delete s.afterDeselect;
    const o = s.points[0];
    if (!isShape && s.points.every((q) => Math.hypot(q.x - o.x, q.y - o.y) < 3)) return;
  }
  s.outline = outlineOf(s);
  pinNew(s);
  snapshot();
  strokes.push(s);
  commit();
  noteColorUsed(s.color);
}
live.addEventListener('pointerup', endGesture);
live.addEventListener('pointercancel', endGesture);

// Outil Sélection : double-clic sur un texte pour le modifier.
live.addEventListener('dblclick', (e) => {
  if (mode !== 'draw' || state.tool !== 'select' || edit) return;
  const it = itemAt(point(e));
  if (it && it.tool === 'text') openEditor(null, strokes.indexOf(it));
});

// Curseur personnalisé
function moveCursor() {
  let d;
  if (eraserShown()) d = eraserRadius() * 2;
  else d = Math.max(state.size * (onBoard(pointer) ? liveZoom() : 1), 6);
  cursorEl.style.width = `${d}px`;
  cursorEl.style.height = `${d}px`;
  cursorEl.style.transform = `translate(${pointer.x - d / 2}px, ${pointer.y - d / 2}px)`;
}

function updateCursorStyle() {
  cursorEl.className = '';
  if (eraserShown()) cursorEl.classList.add('eraser');
  cursorEl.style.setProperty('--cursor-color', state.color);
  const ring = eraserShown() || !['text', 'select', 'mouse'].includes(state.tool);
  cursorEl.classList.toggle('visible', !overUI && !hoverCur && ring && state.tool !== 'mouse');
  document.body.classList.toggle('text-tool', state.tool === 'text');
  document.body.classList.toggle('select-tool', state.tool === 'select');
  document.body.classList.toggle('mouse-tool', state.tool === 'mouse');
  if (state.tool !== 'text') document.body.classList.remove('over-text');
  moveCursor();
}

// ---------------------------------------------------------------------------
// Barre d'outils
// ---------------------------------------------------------------------------
const bar = $('#bar');
const textbar = $('#textbar');
const selbar = $('#selbar');
const selCount = $('#selcount');
// Au-dessus d'un élément d'interface, le pinceau laisse la place au curseur habituel.
function overUIOn(el) {
  el.addEventListener('pointerenter', () => {
    overUI = true;
    setHoverCursor('');
    updateCursorStyle();
  });
  el.addEventListener('pointerleave', () => {
    overUI = false;
    updateCursorStyle();
  });
}
overUIOn($('#board'));
for (const el of [bar, textbar, selbar]) {
  // mouseenter / mouseleave : seuls événements transmis quand les clics traversent la fenêtre.
  el.addEventListener('mouseenter', () => {
    overBar = true;
    if (state.tool === 'mouse') api.setPointerThrough(false);
  });
  el.addEventListener('mouseleave', () => {
    if (barMove) return; // la barre suit le pointeur : elle garde les clics jusqu'au relâché
    overBar = false;
    if (state.tool === 'mouse') api.setPointerThrough(!overBoard);
  });
  overUIOn(el);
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
    if (t.id === 'eraser') {
      tools.append($('#eraserpick'));
      continue;
    }
    const b = button('tbtn', ICONS[t.id], `${t.label} (${t.key})`, () => setState({ tool: t.id }));
    b.dataset.tool = t.id;
    tools.append(b);
    // Le signet Formes prend la place des anciens boutons flèche, rectangle et ellipse.
    if (t.id === 'pen') tools.append($('#shapepick'));
  }
  buildShapePop();
  buildEraserPop();
  buildSticky();
  buildBoard();
  tools.prepend(toolPill);
  // La barre apparaît ou change de taille : la pastille se recale.
  new ResizeObserver(() => movePill(true)).observe(tools);

  const sizes = $('#sizes');
  SIZES.forEach((sz, i) => {
    const d = [5, 8, 12][i];
    const b = button('size', `<i style="width:${d}px;height:${d}px"></i>`, `Épaisseur ${sz} px`, () =>
      pickSize(sz)
    );
    b.dataset.size = sz;
    sizes.append(b);
  });

  const actions = $('#actions');
  actions.append(
    button('tbtn', ICONS.undo, `Annuler (${MOD}Z)`, undo),
    button('tbtn', ICONS.redo, `Rétablir (${MOD}⇧Z)`, redo),
    button('tbtn', ICONS.trash, 'Tout effacer (C)', () => (selected.size ? deleteSelection() : clearAll()))
  );
  actions.children[0].id = 'undo';
  actions.children[1].id = 'redo';
  actions.children[2].id = 'clear';

  grip.innerHTML = ICONS.grip;
  buildColorPop();
  renderPalette();

  const close = $('#close');
  close.innerHTML = ICONS.x;
  close.addEventListener('click', () => api.exit());

  const rot = $('#sel-rot');
  const dup = $('#sel-dup');
  const del = $('#sel-del');
  rot.innerHTML = ICONS.rotate;
  rot.addEventListener('click', (e) => rotateSelection(e.altKey ? -Math.PI / 2 : Math.PI / 2));
  dup.innerHTML = ICONS.copy;
  del.innerHTML = ICONS.trash;
  dup.title = `Dupliquer (${MOD}D)`;
  dup.addEventListener('click', duplicateSelection);
  del.addEventListener('click', () => {
    deleteSelection();
    // La pilule disparaît sous le pointeur : on rend la main au pinceau.
    overUI = false;
    updateCursorStyle();
  });
}

// Cases de couleur du panneau Palette (touches 1 à 8, harmonies, récentes).
// Clic droit sur une case de la palette : on y range la couleur actuelle.
function swatchButton(c, title, onPick, onStore) {
  const b = button('swatch', '<i></i>', title, () => onPick(c));
  b.style.setProperty('--c', c);
  b.dataset.color = c;
  if (onStore) {
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      onStore();
    });
  }
  return b;
}

function renderPalette() {
  const slot = (c, i) =>
    swatchButton(c, `Couleur ${i + 1} · clic droit : y ranger la couleur actuelle`, pickColor, () => storeInPalette(i));
  $('#cp-palette').replaceChildren(...palette.map(slot));
  $('#cp-reset').hidden = palette.every((c, i) => COLORS.same(c, COLORS.DEFAULT_PALETTE[i]));
  updateBar();
}

function storeInPalette(i) {
  const c = COLORS.normalize(state.color);
  if (!c) return;
  palette = palette.map((p, j) => (j === i ? c : p));
  api.setSettings({ palette });
  renderPalette();
  toast(`Couleur rangée sur la touche <kbd>${i + 1}</kbd>`, 1400);
}

function resetPalette() {
  palette = COLORS.DEFAULT_PALETTE.slice();
  api.setSettings({ palette });
  renderPalette();
  toast('Palette d’origine rétablie', 1400);
}

// Couleurs récentes : celles avec lesquelles on a dessiné, hors palette.
function noteColorUsed(c) {
  c = COLORS.normalize(c);
  if (!c || palette.some((p) => COLORS.same(p, c)) || COLORS.same(recentColors[0], c)) return;
  recentColors = [c, ...recentColors.filter((r) => !COLORS.same(r, c))].slice(0, COLORS.RECENT_MAX);
  api.setSettings({ recentColors });
  if (!colorPop.hidden) renderColorPop();
}

// Couleur et opacité. Pendant un glissé (roue, curseurs, saisie), previewStyle montre le
// résultat en direct, sélection comprise ; commitStyle l'enregistre en une seule étape
// d'annulation.
let styleDraft = null;

function previewStyle(patch) {
  if (!styleDraft) styleDraft = { prev: strokes };
  setState(patch, { persist: false });
  if (!selected.size) return;
  const prev = styleDraft.prev;
  const next = prev.map((s) => {
    if (!selected.has(s.id)) return s;
    const n = { ...s };
    if ('color' in patch) n.color = patch.color;
    if ('opacity' in patch) {
      if (patch.opacity < 1) n.opacity = patch.opacity;
      else delete n.opacity;
    }
    return n.color === s.color && opacityOf(n) === opacityOf(s) ? s : n;
  });
  strokes = next.some((s, i) => s !== prev[i]) ? next : prev;
  redraw();
  renderLive();
}

function commitStyle() {
  const d = styleDraft;
  if (!d) return;
  styleDraft = null;
  if (strokes !== d.prev) {
    pushHistory(d.prev);
    commit();
    noteColorUsed(state.color);
  }
  api.setSettings({ color: state.color, opacity: state.opacity });
}

// Avec une sélection, la couleur, l'opacité et l'épaisseur choisies s'appliquent aussi à elle.
function pickColor(c) {
  previewStyle({ color: c });
  commitStyle();
}

function pickOpacity(o) {
  previewStyle({ opacity: COLORS.clampOpacity(o) });
  commitStyle();
}

function pickSize(sz) {
  setState({ size: sz });
  applyToSelection((s) => (s.tool === 'text' || s.tool === 'image' || s.size === sz ? s : { ...s, size: sz }));
}

// Pastille de l'outil actif. Elle glisse d'un bouton à l'autre (transition CSS,
// interruptible) ; à sa première apparition elle est posée directement.
const toolPill = document.createElement('i');
toolPill.className = 'tool-pill';
let pillTarget = null;

function movePill(force = false) {
  const tools = $('#tools');
  const b = tools.querySelector(':scope > .active, :scope > .shapepick > .active');
  const shown = toolPill.classList.contains('on');
  // Rien à mesurer si la cible n'a pas changé (updateBar passe souvent).
  if (!force && shown && b === pillTarget) return;
  pillTarget = b;
  if (!b || !tools.offsetWidth) return toolPill.classList.remove('on');
  // offsetLeft ignore les transform ; le bouton Formes est dans son propre bloc.
  const x = b.parentElement === tools ? b.offsetLeft : b.parentElement.offsetLeft;
  toolPill.style.transform = `translateX(${x}px)`;
  if (shown) return;
  void toolPill.offsetWidth;
  toolPill.classList.add('on');
}

function updateBar() {
  for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('active', b.dataset.tool === state.tool);
  updateShapeButton();
  movePill();
  updateStickyButton();
  for (const b of document.querySelectorAll('[data-color]')) b.classList.toggle('active', COLORS.same(b.dataset.color, state.color));
  updatePaletteButton();
  if (!colorPop.hidden) renderColorPop();
  for (const b of document.querySelectorAll('[data-size]')) b.classList.toggle('active', Number(b.dataset.size) === state.size);
  $('#undo').disabled = !undoStack.length;
  $('#redo').disabled = !redoStack.length;
  const clear = $('#clear');
  clear.disabled = !strokes.some((s) => !s.board || boardOn());
  clear.title = selected.size ? 'Supprimer la sélection (⌫)' : 'Tout effacer (C)';
  updateTextBar();
}

function setState(patch, { persist = true } = {}) {
  const prevTool = state.tool;
  state = { ...state, ...patch };
  if (state.tool !== prevTool) {
    // Un texte peut être en cours de frappe avec l'outil Sélection (double-clic) :
    // il n'est validé qu'au changement d'outil.
    if (state.tool !== 'text') {
      commitEditor();
      closeFontPop();
    }
    if (gesture) cancelGesture();
    closeEraserPop();
    // Les outils de dessin repartent d'une feuille sans sélection ; l'outil Sélection la garde.
    if (state.tool !== 'select') setSelection([]);
    if (state.tool === 'mouse' || prevTool === 'mouse') {
      api.setMouseMode(state.tool === 'mouse');
      // Le clic qui a choisi le mode souris vient de la barre : elle doit rester cliquable.
      if (state.tool === 'mouse' && overBar) api.setPointerThrough(false);
      else if (prevTool === 'mouse') requestPageSync(); // la page a pu défiler
    }
  }
  if (state.tool !== 'mouse') lastDrawTool = state.tool;
  if (edit) styleEditor();
  updateBar();
  updateCursorStyle();
  updateHover();
  if (state.tool !== prevTool && mode === 'draw' && settings.showHints) {
    if (state.tool === 'text') showTextHint();
    else if (state.tool === 'select') showSelectHint();
    else if (state.tool === 'mouse') showMouseHint();
  }
  // Le mode souris n'est jamais mémorisé : le mode dessin rouvre toujours sur un outil de dessin.
  if (persist) {
    api.setSettings({
      ...(state.tool !== 'mouse' && { tool: state.tool }),
      color: state.color,
      opacity: state.opacity,
      size: state.size,
      eraserMode: state.eraserMode,
      shapeKind: state.shape.kind,
      shapeDash: state.shape.dash,
      shapeFill: state.shape.fill,
      shapeRound: state.shape.round,
    });
  }
  if (!shapePop.hidden) renderShapePop();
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
  const z = zoomOf(edit);
  // Même couleur que sur la toile, qui peut être sombre.
  const color = inkOf({ color: state.color, board: edit.board, x: edit.x, y: edit.y });
  const ink = t.bg === 'fill' ? contrastOf(color) : color;
  editor.style.font = fontOf(t);
  editor.style.lineHeight = `${lineHeightOf(t.size)}px`;
  editor.style.padding = `${pad}px`;
  editor.style.left = `${edit.x - pad * z}px`;
  editor.style.top = `${edit.y - pad * z}px`;
  // Un texte tourné se modifie tourné (rotation autour du centre, comme sur le canvas).
  // Sur une toile zoomée, il grandit depuis son coin haut gauche, comme sur le canvas.
  const grow = z === 1 ? '' : `translate(${(z - 1) * 50}%, ${(z - 1) * 50}%) `;
  editor.style.transform = `${grow}${edit.angle ? `rotate(${edit.angle}rad) ` : ''}${z === 1 ? '' : `scale(${z})`}`;
  editor.style.textAlign = t.align;
  editor.style.textDecoration = t.underline ? 'underline' : 'none';
  editor.style.setProperty('--pad', `${pad}px`);
  editor.style.setProperty('--c', color);
  editor.style.setProperty('--c-soft', COLORS.withAlpha(color, 0.22));
  editor.style.setProperty('--ink', ink);
  editor.style.setProperty('--halo', contrastOf(color));
  editor.style.setProperty('--halo-w', `${Math.max(2, t.size * 0.14)}px`);
  editor.style.setProperty('--ul', `${Math.max(1, t.size / 16)}px`);
  editor.style.setProperty('--ul-off', `${Math.max(2, t.size * 0.1)}px`);
  editor.style.setProperty('--r', `${Math.max(4, pad * 0.8)}px`);
  editor.style.opacity = state.opacity;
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
  if (gesture) cancelGesture();
  setSelection([]);
  setHoverCursor('');
  const snap = strokes.slice();
  if (index >= 0) {
    const s = strokes[index];
    // On reprend le style du texte modifié, sans toucher aux réglages par défaut.
    state.color = s.color;
    state.opacity = opacityOf(s);
    state.text = { font: s.font, size: s.size, bold: s.bold, italic: s.italic, underline: s.underline, align: s.align, bg: s.bg };
    strokes = strokes.filter((_, j) => j !== index);
    redraw();
    edit = { x: s.x, y: s.y, angle: s.angle || 0, orig: s, index, snap, board: s.board };
    if (onPage(s)) requestPageSync(s.pin.wid);
    editor.textContent = s.text;
  } else {
    // Le clic tombe au milieu de la première ligne.
    const on = onBoard(p);
    edit = { x: p.x, y: p.y - (lineHeightOf(state.text.size) / 2) * zoomOf({ board: on }), angle: 0, orig: null, index: strokes.length, snap, board: on };
    editor.textContent = initial;
  }
  document.body.classList.add('editing');
  document.body.classList.remove('over-text');
  editor.hidden = false;
  styleEditor();
  syncEmpty();
  markBlank();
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
  const s = { id: e.orig ? e.orig.id : newId(), tool: 'text', text, x: e.x, y: e.y, color: state.color, ...state.text };
  if (state.opacity < 1) s.opacity = state.opacity;
  if (e.angle) s.angle = e.angle;
  if (e.board) s.board = true;
  const o = e.orig;
  if (o && o.pin) s.pin = o.pin;
  else if (!o) pinNew(s);
  const unchanged =
    o &&
    o.text === s.text &&
    o.color === s.color &&
    opacityOf(o) === opacityOf(s) &&
    Object.keys(TEXT_KEYS).every((k) => o[k] === s[k]);
  if (unchanged) {
    strokes = e.snap;
    commit();
    return;
  }
  strokes.splice(Math.min(e.index, strokes.length), 0, s);
  pushHistory(e.snap);
  commit();
  noteColorUsed(s.color);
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
  // Textes sélectionnés : le changement s'applique à tous d'un coup.
  if (!edit) applyToSelection((s) => textPatched(s, patch));
  styleEditor();
  updateTextBar();
  if (persist) {
    api.setSettings(Object.fromEntries(Object.entries(patch).map(([k, v]) => [TEXT_KEYS[k], v])));
  }
}

const textStep = (n) => (n >= 64 ? 8 : n >= 32 ? 4 : n >= 16 ? 2 : 1);

function bumpTextSize(dir) {
  if (!edit && selHasText()) {
    // Chaque texte sélectionné grandit (ou rapetisse) à partir de sa propre taille.
    applyToSelection((s) => textPatched(s, { size: clampTextSize(s.size + dir * textStep(s.size)) }));
    toast(`Texte <kbd>${state.text.size} px</kbd>`);
    return;
  }
  const n = state.text.size;
  setText({ size: n + dir * textStep(n) });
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
  b.classList.toggle('notranslate', FONTS.isLocal(id));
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
  const match = (id) => !q || window.FB_I18N.t(FONTS.labelOf(id)).toLowerCase().includes(q);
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
  closeColorPop();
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
  // Le panneau s'attarde le temps du fondu : il ne doit pas garder le clavier.
  if (fontPop.contains(document.activeElement)) document.activeElement.blur();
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
  name.classList.toggle('notranslate', FONTS.isLocal(t.font));
  name.style.fontFamily = FONTS.stackOf(t.font);
  if (document.activeElement !== tsize) tsize.value = t.size;
  for (const b of document.querySelectorAll('[data-tstyle]')) b.classList.toggle('active', !!t[b.dataset.tstyle]);
  for (const b of document.querySelectorAll('[data-talign]')) b.classList.toggle('active', b.dataset.talign === t.align);
  for (const b of document.querySelectorAll('[data-tbg]')) b.classList.toggle('active', b.dataset.tbg === t.bg);
  textbar.style.setProperty('--c', state.color);
  textbar.style.setProperty('--c-soft', COLORS.withAlpha(state.color, 0.22));
  textbar.style.setProperty('--halo', contrastOf(state.color));
  textbar.style.setProperty('--ink', contrastOf(state.color));
}

document.addEventListener('pointerdown', (e) => {
  if (!fontPop.hidden && !e.target.closest('.fontpick')) closeFontPop();
});

// ---------------------------------------------------------------------------
// Position de la barre : en haut ou en bas (réglages), ou là où on l'a glissée par sa
// poignée (ou par un espace vide de la barre). toolbarSpot garde le centre de la barre
// en fraction de l'écran, pour qu'elle retombe au même endroit sur un autre écran.
// Dans la moitié haute, la barre Texte et les puces passent dessous, et les panneaux
// s'ouvrent vers le bas.
// ---------------------------------------------------------------------------
const column = $('.ov-column');
const grip = $('#grip');
let barSpot = null; // { x, y } entre 0 et 1, ou null : position choisie dans les réglages
let barMove = null; // glissé en cours

function validSpot(v) {
  if (!v || typeof v !== 'object') return null;
  const x = Number(v.x);
  const y = Number(v.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
}

function placeToolbar() {
  stage.classList.toggle('free', !!barSpot);
  if (!barSpot) {
    stage.classList.toggle('top', settings.toolbarPosition === 'top');
    column.style.left = column.style.top = column.style.bottom = '';
    return;
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  const insetTop = parseFloat(stage.style.getPropertyValue('--inset-top')) || 0;
  const insetBottom = parseFloat(stage.style.getPropertyValue('--inset-bottom')) || 0;
  const bh = bar.offsetHeight || 46;
  // La barre, et la barre Texte quand elle est là, restent entières à l'écran.
  const half = Math.max(bar.offsetWidth, textbar.offsetWidth) / 2;
  const fit = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
  const cx = fit(barSpot.x * w, half + 8, w - half - 8);
  const cy = fit(barSpot.y * h, insetTop + 8 + bh / 2, h - insetBottom - 8 - bh / 2);
  const top = cy < h / 2;
  stage.classList.toggle('top', top);
  column.style.left = `${Math.round(cx)}px`;
  column.style.top = top ? `${Math.round(cy - bh / 2)}px` : '';
  column.style.bottom = top ? '' : `${Math.round(h - cy - bh / 2)}px`;
}

function barCenter() {
  const r = bar.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

// Une prise sur la poignée, le bord de la barre ou un séparateur ; jamais sur un bouton.
function isBarHandle(t) {
  return t === bar || !!t.closest('.grip') || t.classList.contains('sep') || t.classList.contains('group');
}

bar.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || mode !== 'draw' || !isBarHandle(e.target)) return;
  e.preventDefault();
  closeFontPop();
  closeColorPop();
  closeShapePop();
  closeEraserPop();
  const c = barCenter();
  barMove = { id: e.pointerId, dx: e.clientX - c.x, dy: e.clientY - c.y, moved: false };
  bar.setPointerCapture(e.pointerId);
  document.body.classList.add('moving-bar');
});

bar.addEventListener('pointermove', (e) => {
  if (!barMove || e.pointerId !== barMove.id) return;
  barMove.moved = true;
  barSpot = {
    x: (e.clientX - barMove.dx) / window.innerWidth,
    y: (e.clientY - barMove.dy) / window.innerHeight,
  };
  placeToolbar();
  placeSelbar();
});

function endBarMove(e) {
  if (!barMove || e.pointerId !== barMove.id) return;
  const { moved } = barMove;
  barMove = null;
  document.body.classList.remove('moving-bar');
  if (moved) {
    // On garde la place réelle (déjà ramenée dans l'écran), arrondie.
    const c = barCenter();
    const r4 = (n) => Math.round(n * 10000) / 10000;
    barSpot = { x: r4(c.x / window.innerWidth), y: r4(c.y / window.innerHeight) };
    api.setSettings({ toolbarSpot: barSpot });
  }
  // Mode souris : relâchée hors de la barre, les clics retraversent l'overlay.
  if (!bar.matches(':hover')) {
    overBar = false;
    if (state.tool === 'mouse') api.setPointerThrough(true);
  }
}
bar.addEventListener('pointerup', endBarMove);
bar.addEventListener('pointercancel', endBarMove);
bar.addEventListener('lostpointercapture', endBarMove);

// Double-clic sur la poignée (ou un espace vide) : retour à la position des réglages.
// Le pointeur étant capturé par la barre, c'est elle qui reçoit le double-clic.
bar.addEventListener('dblclick', (e) => {
  if (!barSpot || !isBarHandle(e.target)) return;
  barSpot = null;
  api.setSettings({ toolbarSpot: null });
  placeToolbar();
  placeSelbar();
  toast('Barre remise à sa place', 1200);
});

// La barre Texte apparaît, une barre change de largeur : on reste dans l'écran.
const keepBarOnScreen = new ResizeObserver(() => {
  if (barSpot && !barMove) placeToolbar();
});
keepBarOnScreen.observe(bar);
keepBarOnScreen.observe(textbar);
window.addEventListener('resize', placeToolbar);

// ---------------------------------------------------------------------------
// Palette de couleurs (bouton palette, touche K) : roue chromatique, luminosité,
// saturation, opacité, hex / RVB, pipette, harmonies, récentes et palette 1 à 8.
// ---------------------------------------------------------------------------
const paletteBtn = $('#palette-btn');
const colorPop = $('#color-pop');
const wheelWrap = $('#cp-wheel-wrap');
const wheel = $('#cp-wheel');
const knob = $('#cp-knob');
const hexIn = $('#cp-hex');
const rgbIn = { r: $('#cp-r'), g: $('#cp-g'), b: $('#cp-b') };
const vIn = $('#cp-v');
const sIn = $('#cp-s');
const aIn = $('#cp-a');
const WHEEL = 168; // diamètre de la roue (px)

// hsv : position sur la roue. Gardée à part pour que le noir ou un gris ne fassent pas
// perdre la teinte choisie. base : couleur d'où partent les harmonies.
const picker = { hsv: { h: 220, s: 0.84, v: 0.92 }, color: null, kind: 'complement', base: null, pick: null, before: null };

function drawWheel() {
  const dpr = window.devicePixelRatio || 1;
  const px = Math.round(WHEEL * dpr);
  if (wheel.width === px) return;
  wheel.width = wheel.height = px;
  const ctx = wheel.getContext('2d');
  const img = ctx.createImageData(px, px);
  const R = px / 2;
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const dx = x + 0.5 - R;
      const dy = y + 0.5 - R;
      const r = Math.hypot(dx, dy);
      if (r > R) continue;
      const h = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
      const c = COLORS.hsvToRgb({ h, s: r / R, v: 1 });
      const i = (y * px + x) * 4;
      img.data[i] = c.r;
      img.data[i + 1] = c.g;
      img.data[i + 2] = c.b;
      img.data[i + 3] = Math.round(Math.min(1, R - r) * 255); // bord lissé
    }
  }
  ctx.putImageData(img, 0, 0);
}

// La couleur a changé ailleurs (touches, barre, réglages) : la roue la rejoint.
function syncPicker() {
  if (COLORS.same(state.color, picker.color)) return;
  const hsv = COLORS.toHsv(state.color);
  if (hsv.v === 0) {
    hsv.h = picker.hsv.h;
    hsv.s = picker.hsv.s;
  } else if (hsv.s === 0) {
    hsv.h = picker.hsv.h;
  }
  picker.hsv = hsv;
  picker.color = state.color;
}

// Modifie la position sur la roue ; live : pendant un glissé (enregistré au relâché).
function setHsv(patch, live = true) {
  picker.hsv = { ...picker.hsv, ...patch };
  const c = COLORS.fromHsv(picker.hsv);
  picker.color = c;
  previewStyle({ color: c });
  if (!live) commitStyle();
}

function setFromPopover(c) {
  picker.color = null; // la roue se recale sur la couleur choisie
  pickColor(c);
}

function updatePaletteButton() {
  const custom = !palette.some((c) => COLORS.same(c, state.color));
  paletteBtn.classList.toggle('custom', custom);
  paletteBtn.classList.toggle('open', !colorPop.hidden);
  paletteBtn.style.setProperty('--c', COLORS.withAlpha(state.color, state.opacity));
  paletteBtn.title = `Palette de couleurs (K)${custom ? ` · couleur actuelle #${state.color.slice(1).toUpperCase()}` : ''}`;
}

const pct = (n) => `${Math.round(n * 100)} %`;

function paintSwatches(el, list, onPick) {
  el.replaceChildren(
    ...list.map((c) => {
      const b = swatchButton(c, `#${c.slice(1).toUpperCase()}`, onPick);
      b.classList.toggle('active', COLORS.same(c, state.color));
      return b;
    })
  );
}

function renderColorPop() {
  syncPicker();
  drawWheel();
  const { h, s, v } = picker.hsv;
  const color = state.color;
  const rgb = COLORS.toRgb(color);
  const pure = COLORS.fromHsv({ h, s: 1, v: 1 });
  const bright = COLORS.fromHsv({ h, s, v: 1 });

  // Roue : le point suit la teinte et la saturation ; un voile suit la luminosité.
  const rad = (h * Math.PI) / 180;
  const r = (s * WHEEL) / 2;
  knob.style.transform = `translate(${WHEEL / 2 + Math.cos(rad) * r}px, ${WHEEL / 2 + Math.sin(rad) * r}px)`;
  knob.style.setProperty('--c', color);
  $('#cp-shade').style.opacity = Math.min(0.72, 1 - v);

  // Aperçu avant / après, champs hex et RVB (sauf celui en cours de frappe).
  $('#cp-before').style.setProperty('--c', COLORS.withAlpha(picker.before || color, picker.beforeOpacity ?? 1));
  $('#cp-now').style.setProperty('--c', COLORS.withAlpha(color, state.opacity));
  if (document.activeElement !== hexIn) hexIn.value = color.slice(1).toUpperCase();
  for (const k of ['r', 'g', 'b']) if (document.activeElement !== rgbIn[k]) rgbIn[k].value = rgb[k];

  // Curseurs : chacun montre la plage de couleurs qu'il parcourt.
  vIn.value = Math.round(v * 100);
  vIn.style.setProperty('--track', `linear-gradient(to right, #000, ${bright})`);
  $('#cp-v-val').textContent = pct(v);
  sIn.value = Math.round(s * 100);
  sIn.style.setProperty('--track', `linear-gradient(to right, ${COLORS.fromHsv({ h, s: 0, v })}, ${COLORS.fromHsv({ h, s: 1, v })})`);
  $('#cp-s-val').textContent = pct(s);
  aIn.value = Math.round(state.opacity * 100);
  aIn.style.setProperty('--c', color);
  $('#cp-a-val').textContent = pct(state.opacity);
  for (const el of [vIn, sIn, aIn]) el.style.setProperty('--thumb', pure);

  // Harmonies : calculées depuis la dernière couleur choisie hors harmonies, pour qu'un
  // clic dans la rangée ne la fasse pas changer sous le pointeur.
  if (!COLORS.same(color, picker.pick)) {
    picker.base = color;
    picker.pick = null;
  }
  for (const b of $('#cp-harm-kinds').children) b.classList.toggle('active', b.dataset.kind === picker.kind);
  paintSwatches($('#cp-harm'), COLORS.harmony(picker.base, picker.kind), (c) => {
    picker.pick = c;
    setFromPopover(c);
  });

  $('#cp-recent-row').hidden = !recentColors.length;
  paintSwatches($('#cp-recent'), recentColors, setFromPopover);
  for (const b of $('#cp-palette').children) b.classList.toggle('active', COLORS.same(b.dataset.color, color));
}

// Le panneau reste dans l'écran, même si la barre est près d'un bord.
function placeColorPop() {
  colorPop.style.setProperty('--dx', '0px');
  // Mesure sans l'animation d'entrée, qui réduit et décale le panneau.
  colorPop.style.animation = 'none';
  const r = colorPop.getBoundingClientRect();
  colorPop.style.animation = '';
  const dx = Math.max(8 - r.left, Math.min(0, window.innerWidth - 8 - r.right));
  colorPop.style.setProperty('--dx', `${dx}px`);
}

function openColorPop() {
  closeFontPop();
  closeShapePop();
  closeEraserPop();
  picker.before = state.color;
  picker.beforeOpacity = state.opacity;
  picker.color = null;
  colorPop.hidden = false;
  renderColorPop();
  placeColorPop();
  updatePaletteButton();
}

function closeColorPop() {
  if (colorPop.hidden) return;
  commitStyle();
  if (document.activeElement && colorPop.contains(document.activeElement)) document.activeElement.blur();
  colorPop.hidden = true;
  // La couleur choisie dans la palette rejoint les récentes.
  if (!COLORS.same(state.color, picker.before)) noteColorUsed(state.color);
  updatePaletteButton();
}

function toggleColorPop() {
  if (colorPop.hidden) openColorPop();
  else {
    closeColorPop();
    focusEditor();
  }
}

function buildColorPop() {
  paletteBtn.innerHTML = `${ICONS.palette}<span class="pdot"></span>`;
  paletteBtn.addEventListener('click', toggleColorPop);
  $('#cp-reset').addEventListener('click', resetPalette);
  $('#cp-before').addEventListener('click', () => {
    if (!picker.before) return;
    picker.color = null;
    previewStyle({ color: picker.before, opacity: picker.beforeOpacity ?? 1 });
    commitStyle();
  });

  // Roue : clic ou glissé. Depuis le noir, la luminosité remonte pour montrer la teinte.
  const fromWheel = (e) => {
    const r = wheelWrap.getBoundingClientRect();
    const dx = e.clientX - r.left - WHEEL / 2;
    const dy = e.clientY - r.top - WHEEL / 2;
    const h = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    const s = Math.min(1, Math.hypot(dx, dy) / (WHEEL / 2));
    setHsv({ h, s, v: picker.hsv.v < 0.1 ? 1 : picker.hsv.v });
  };
  wheelWrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    wheelWrap.setPointerCapture(e.pointerId);
    wheelWrap.classList.add('dragging');
    fromWheel(e);
  });
  wheelWrap.addEventListener('pointermove', (e) => {
    if (wheelWrap.hasPointerCapture(e.pointerId)) fromWheel(e);
  });
  const endWheel = () => {
    wheelWrap.classList.remove('dragging');
    commitStyle();
  };
  wheelWrap.addEventListener('pointerup', endWheel);
  wheelWrap.addEventListener('pointercancel', endWheel);

  vIn.addEventListener('input', () => setHsv({ v: vIn.value / 100 }));
  sIn.addEventListener('input', () => setHsv({ s: sIn.value / 100 }));
  aIn.addEventListener('input', () => previewStyle({ opacity: COLORS.clampOpacity(aIn.value / 100) }));
  for (const el of [vIn, sIn, aIn]) el.addEventListener('change', commitStyle);

  // Hex : la couleur suit la frappe dès que le code est lisible (3 ou 6 chiffres).
  hexIn.addEventListener('input', () => {
    const c = COLORS.normalize(hexIn.value);
    if (!c) return;
    picker.color = null;
    previewStyle({ color: c });
  });
  const rgbChanged = () => {
    const v = (k) => Math.max(0, Math.min(255, Math.round(Number(rgbIn[k].value) || 0)));
    picker.color = null;
    previewStyle({ color: COLORS.fromRgb({ r: v('r'), g: v('g'), b: v('b') }) });
  };
  for (const k of ['r', 'g', 'b']) rgbIn[k].addEventListener('input', rgbChanged);
  for (const el of [hexIn, rgbIn.r, rgbIn.g, rgbIn.b]) {
    el.addEventListener('change', () => {
      commitStyle();
      renderColorPop();
    });
    el.addEventListener('blur', () => renderColorPop());
  }

  // Les touches tapées dans le panneau ne changent ni d'outil ni de couleur.
  colorPop.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      closeColorPop();
      focusEditor();
    } else if (e.key === 'Enter' && e.target.matches('input')) {
      e.preventDefault();
      e.target.blur();
      commitStyle();
    }
  });

  for (const k of COLORS.HARMONIES) {
    const b = button('cp-segbtn', k.label, k.title, () => {
      picker.kind = k.id;
      renderColorPop();
    });
    b.dataset.kind = k.id;
    $('#cp-harm-kinds').append(b);
  }

  // Pipette : prend n'importe quel pixel de l'écran. Sur Mac, la loupe du système (le
  // moteur web de macOS n'a pas l'API EyeDropper) ; ailleurs, celle de Chromium.
  const drop = $('#cp-eyedrop');
  drop.innerHTML = ICONS.pipette;
  const native = api.platform === 'darwin' && typeof api.pickColor === 'function';
  if (!native && !('EyeDropper' in window)) drop.hidden = true;
  drop.addEventListener('click', async () => {
    try {
      const hex = native ? await api.pickColor() : (await new window.EyeDropper().open()).sRGBHex;
      if (!hex) return; // Échap
      const c = COLORS.normalize(hex) || cssToHex(hex);
      if (c) setFromPopover(c);
    } catch (err) {
      // Échap pendant la pipette : rien à signaler.
      if (err && err.name !== 'AbortError') toast('Pipette indisponible sur ce système', 1800);
    }
  });
}

// La pipette peut rendre « rgb(…) » selon le système.
function cssToHex(css) {
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(String(css));
  return m ? COLORS.fromRgb({ r: +m[1], g: +m[2], b: +m[3] }) : null;
}

document.addEventListener('pointerdown', (e) => {
  if (!colorPop.hidden && !e.target.closest('.colorpick') && !e.target.closest('#bar')) closeColorPop();
  if (!eraserPop.hidden && !e.target.closest('#bar')) closeEraserPop();
  if (!shapePop.hidden && !e.target.closest('.shapepick') && !e.target.closest('#bar')) closeShapePop();
});

// ---------------------------------------------------------------------------
// Signet Formes (bouton de la barre, touche F) : ligne, flèche, double flèche, rectangle,
// ellipse, triangle, losange, étoile ; trait plein, tirets ou pointillés ; remplissage ;
// coins arrondis ; épaisseur. Avec une sélection, tout s'applique aux formes choisies.
// ---------------------------------------------------------------------------
const shapeBtn = $('#shape-btn');
const shapePop = $('#shape-pop');
const spPreview = $('#sp-preview');

const shapeOf = (kind) => SHAPE_BY_ID[kind] || SHAPE_BY_ID.arrow;
// Forme active : celle de l'outil choisi (A, R, O… gardent leur forme exacte).
function activeShape() {
  const k = shapeOf(state.shape.kind);
  return isShapeTool(state.tool) && k.tool !== state.tool ? SHAPES.find((x) => x.tool === state.tool) : k;
}

// Style posé sur une nouvelle forme (seulement ce qui diffère du style par défaut).
function shapeProps(tool) {
  const k = activeShape();
  const st = state.shape;
  return {
    ...(st.dash !== 'solid' && { dash: st.dash }),
    ...(tool === 'arrow' && k.heads && k.heads !== 'end' && { heads: k.heads }),
    ...(BOX_TOOLS.has(tool) && st.fill !== 'none' && { fill: st.fill }),
    ...(tool === 'rect' && st.round && { round: true }),
  };
}

const isShapeItem = (s) => s.tool === 'arrow' || (isBox(s) && s.tool !== 'image');

// Applique une forme ou un style à un élément existant (une ligne reste une ligne,
// une forme à cadre reste une forme à cadre).
function restyled(s, patch) {
  if (!isShapeItem(s)) return s;
  const n = { ...s };
  const set = (key, value, keep) => {
    if (keep) n[key] = value;
    else delete n[key];
  };
  if ('kind' in patch) {
    const k = shapeOf(patch.kind);
    if (k.tool === 'arrow' && s.tool === 'arrow') set('heads', k.heads, k.heads !== 'end');
    else if (k.tool !== 'arrow' && isBox(s)) n.tool = k.tool;
  }
  if ('dash' in patch) set('dash', patch.dash, patch.dash !== 'solid');
  if ('fill' in patch && isBox(n)) set('fill', patch.fill, patch.fill !== 'none');
  if ('round' in patch && n.tool === 'rect') set('round', true, !!patch.round);
  if (n.tool !== 'rect') delete n.round;
  const same = ['tool', 'heads', 'dash', 'fill', 'round'].every((key) => n[key] === s[key]);
  if (same) return s;
  n.outline = outlineOf(n);
  return n;
}

function setShape(patch) {
  state.shape = { ...state.shape, ...patch };
  const items = selItems().filter(isShapeItem);
  if (items.length) applyToSelection((s) => restyled(s, patch));
  if ('kind' in patch && !items.length) {
    setState({ tool: shapeOf(patch.kind).tool });
  } else {
    setState({}, { persist: true });
  }
  renderShapePop();
}

// Raccourcis A, L, R, O et cases du signet.
function pickShape(kind) {
  setShape({ kind });
  const k = shapeOf(kind);
  toast(`${k.label}${k.key ? ` <kbd>${k.key}</kbd>` : ''}`);
}

function updateShapeButton() {
  const on = isShapeTool(state.tool);
  const k = on ? activeShape() : shapeOf(state.shape.kind);
  shapeBtn.innerHTML = `${ICONS[k.id]}<span class="smark"></span>`;
  shapeBtn.classList.toggle('active', on);
  shapeBtn.classList.toggle('open', !shapePop.hidden);
}

function segButtons(el, list, current, onPick) {
  el.replaceChildren(
    ...list.map((o) => {
      const b = button('cp-segbtn', o.html || o.label, o.title || o.label, () => onPick(o.id));
      b.classList.toggle('active', o.id === current);
      return b;
    })
  );
}

function renderShapePop() {
  const k = activeShape();
  const st = state.shape;
  for (const b of $('#sp-kinds').children) b.classList.toggle('active', b.dataset.kind === k.id);
  segButtons($('#sp-dash'), SHAPE_DASHES, st.dash, (dash) => setShape({ dash }));
  segButtons($('#sp-fill'), SHAPE_FILLS, st.fill, (fill) => setShape({ fill }));
  segButtons(
    $('#sp-round'),
    [
      { id: false, label: 'Droits' },
      { id: true, label: 'Arrondis' },
    ],
    !!st.round,
    (round) => setShape({ round })
  );
  segButtons(
    $('#sp-size'),
    SHAPE_SIZES.map((n) => ({ id: n, label: `${n}`, title: `${n} px` })),
    state.size,
    pickSize
  );
  $('#sp-fill-row').classList.toggle('off', k.tool === 'arrow');
  $('#sp-round-row').classList.toggle('off', k.tool !== 'rect');
  drawShapePreview(k);
}

// Aperçu : la forme active, à la couleur, l'opacité et l'épaisseur actuelles.
function drawShapePreview(k) {
  const dpr = window.devicePixelRatio || 1;
  const w = 112;
  const h = 64;
  if (spPreview.width !== w * dpr) {
    spPreview.width = w * dpr;
    spPreview.height = h * dpr;
  }
  const ctx = spPreview.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, spPreview.width, spPreview.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const size = Math.min(state.size, 9);
  const m = 10 + size;
  const s = {
    tool: k.tool,
    color: state.color,
    ...(state.opacity < 1 && { opacity: state.opacity }),
    size,
    from: k.tool === 'arrow' ? { x: m, y: h - m } : { x: w / 2 - (h - 2 * m) * 0.8, y: m },
    to: k.tool === 'arrow' ? { x: w - m, y: m } : { x: w / 2 + (h - 2 * m) * 0.8, y: h - m },
  };
  Object.assign(s, shapeProps(k.tool));
  if (k.tool === 'arrow') {
    if (k.heads !== 'end') s.heads = k.heads;
    else delete s.heads;
  }
  s.outline = outlineOf(s);
  drawStroke(ctx, s);
}

function placePop(el) {
  el.style.setProperty('--dx', '0px');
  // Mesure sans l'animation d'entrée, qui réduit et décale le panneau.
  el.style.animation = 'none';
  const r = el.getBoundingClientRect();
  el.style.animation = '';
  const dx = Math.max(8 - r.left, Math.min(0, window.innerWidth - 8 - r.right));
  el.style.setProperty('--dx', `${dx}px`);
}

function openShapePop() {
  closeEraserPop();
  closeFontPop();
  closeColorPop();
  shapePop.hidden = false;
  renderShapePop();
  placePop(shapePop);
  updateShapeButton();
}

function closeShapePop() {
  if (shapePop.hidden) return;
  shapePop.hidden = true;
  updateShapeButton();
}

function toggleShapePop() {
  if (shapePop.hidden) openShapePop();
  else closeShapePop();
}

function buildShapePop() {
  shapeBtn.addEventListener('click', () => {
    // Premier clic : on reprend la dernière forme ; le panneau s'ouvre ou se ferme.
    if (!isShapeTool(state.tool) && !selected.size) setState({ tool: shapeOf(state.shape.kind).tool });
    toggleShapePop();
  });
  const kinds = $('#sp-kinds');
  for (const k of SHAPES) {
    const b = button('tbtn', ICONS[k.id], `${k.label}${k.key ? ` (${k.key})` : ''}`, () => setShape({ kind: k.id }));
    b.dataset.kind = k.id;
    kinds.append(b);
  }
}

// ---------------------------------------------------------------------------
// Signet Gomme (E) : retirer la forme entière, ou seulement l'endroit où la gomme passe
// ---------------------------------------------------------------------------
const eraserBtn = $('#eraser-btn');
const eraserPop = $('#eraser-pop');

const ERASER_ART = {
  object: '<svg viewBox="0 0 96 40" aria-hidden="true"><path class="gone" d="M8 28C22 6 34 34 48 20S74 10 88 22"/><circle cx="48" cy="20" r="9"/></svg>',
  partial: '<svg viewBox="0 0 96 40" aria-hidden="true"><path d="M8 28C18 12 26 21 34 25"/><path d="M62 15C70 11 80 14 88 22"/><circle cx="48" cy="20" r="9"/></svg>',
};

function renderEraser() {
  const m = ERASER_MODES.find((o) => o.id === state.eraserMode);
  eraserBtn.title = `Gomme (E) · ${m.label.toLowerCase()}`;
  for (const b of $('#ep-modes').children) {
    const on = b.dataset.mode === m.id;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  }
}

function setEraserMode(id) {
  setState({ eraserMode: id });
  renderEraser();
}

function openEraserPop() {
  closeFontPop();
  closeColorPop();
  closeShapePop();
  eraserPop.hidden = false;
  placePop(eraserPop);
  eraserBtn.classList.add('open');
}

function closeEraserPop() {
  if (eraserPop.hidden) return;
  eraserPop.hidden = true;
  eraserBtn.classList.remove('open');
}

// E : prend la gomme ; encore E : change de mode.
function eraserKey() {
  if (state.tool !== 'eraser') return setState({ tool: 'eraser' });
  const m = ERASER_MODES.find((o) => o.id !== state.eraserMode);
  setEraserMode(m.id);
  toast(`Gomme · ${m.label.toLowerCase()}`, 1400);
}

function buildEraserPop() {
  eraserBtn.innerHTML = `${ICONS.eraser}<span class="smark"></span>`;
  eraserBtn.addEventListener('click', () => {
    if (state.tool !== 'eraser') setState({ tool: 'eraser' });
    if (eraserPop.hidden) openEraserPop();
    else closeEraserPop();
  });
  for (const m of ERASER_MODES) {
    const b = button('ep-mode', `${ERASER_ART[m.id]}<b>${m.label}</b><span>${m.desc}</span>`, '', () => setEraserMode(m.id));
    b.dataset.mode = m.id;
    $('#ep-modes').append(b);
  }
  renderEraser();
}

// ---------------------------------------------------------------------------
// Mode sticky (bouton éclaboussure, touche S) : chaque nouveau dessin s'accroche à la
// fenêtre qui est dessous, à l'endroit précis de sa page.
//   · la fenêtre est celle que macOS donnerait au clic (stickyHit), pas seulement la
//     première de la liste : une fenêtre invisible posée devant ne compte plus ;
//   · dans un navigateur, le dessin est remis à la page elle-même (page-link.js) ;
//   · ailleurs, l'overlay garde le dessin. Il suit la fenêtre, passe sous celles de devant, et
//     suit le contenu de l'app lu par l'API Accessibilité (app-link.js) ;
//   · sans cet accord, son défilement est mesuré image par image (scroll-match.js) pour la
//     fenêtre au premier plan qui porte des dessins, et il se cache quand le titre change.
// Les dessins accrochés sont stockés à leur place actuelle à l'écran : on les décale
// quand la fenêtre bouge ou défile, ce qui garde la sélection, la gomme, l'annulation…
// ---------------------------------------------------------------------------
const stickyBtn = $('#sticky-btn');
let windows = []; // [{ id, x, y, w, h, app, title }] en coordonnées de l'overlay
let winById = new Map();
const pinAt = new Map(); // fenêtre → position où ses dessins ont été décalés pour la dernière fois
const scrollDue = new Map(); // fenêtre → { dy, title } défilement pas encore appliqué
let stickyTimer = null;
let permissionHinted = false;

// Le titre identifie la page. On retire ce qui change sans changer de page : le compteur
// de notifications « (3) Titre », et le témoin de son (« YouTube 🔊 », « - Audio playing »)
// qui apparaît et disparaît quand une vidéo joue ou se met en pause.
const SOUND_MARKS = /[\u{1F507}-\u{1F50A}]\uFE0F?/gu;
const SOUND_SUFFIX = /\s*[-–—]\s*(audio playing|audio muted|playing audio|lecture audio en cours|lecture du son en cours|son coupé|audio coupé)\s*$/i;
const normTitle = (t) =>
  String(t || '')
    .replace(SOUND_MARKS, '')
    .replace(/^\s*\(\d+\+?\)\s*/, '')
    .replace(SOUND_SUFFIX, '')
    .replace(/\s+/g, ' ')
    .trim();

function titleMatches(pin, win) {
  return !pin.title || !win.title || normTitle(win.title) === pin.title;
}

// Un dessin accroché ne se voit (et ne s'attrape) que si sa fenêtre et sa page sont là.
function shown(s) {
  if (s.board) return boardOn();
  if (!s.pin) return true;
  const win = winById.get(s.pin.wid);
  if (!win) return false;
  return onPage(s) ? pageShown(s) : isFollowed(s) ? followShown(s) : titleMatches(s.pin, win);
}

const inWindow = (w, p) => p.x >= w.x && p.x <= w.x + w.w && p.y >= w.y && p.y <= w.y + w.h;
const windowAt = (p) => windows.find((w) => inWindow(w, p)) || null;
// Fenêtres invisibles de certaines apps, posées devant tout : le clic les traverse, on les ignore.
const ghosts = new Set();
function useWindows(list) {
  windows = list.filter((w) => !ghosts.has(w.id));
  winById = new Map(windows.map((w) => [w.id, w]));
}

// Accroche un nouvel élément à la fenêtre sous son centre (rien sous lui : il reste libre).
// Une première réponse tout de suite avec la liste connue, puis la bonne, demandée à macOS.
const pinTo = (win) => ({ wid: win.id, title: normTitle(win.title), app: win.app, page: !!win.browser });
function pinNew(s) {
  if (!settings.sticky || s.board) return;
  syncPins();
  const b = bboxOf(s);
  const c = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  const win = windowAt(c);
  if (win) {
    s.pin = pinTo(win);
    if (!pinAt.has(win.id)) pinAt.set(win.id, { x: win.x, y: win.y });
  }
  resolvePin(s.id, c).catch((err) => console.error('[FreeBrush] Sticky :', err));
}

async function resolvePin(id, c) {
  const hit = await api.stickyHit(c.x, c.y).catch(() => null);
  if (hit) {
    useWindows(hit.windows);
    syncPins();
  }
  const s = strokes.find((o) => o.id === id);
  if (!s) return;
  let win = hit && hit.id ? winById.get(hit.id) : null;
  if (win) {
    for (const w of windows) {
      if (w === win) break;
      if (inWindow(w, c)) ghosts.add(w.id);
    }
    useWindows(windows);
  } else if (!hit || !hit.desktop) {
    win = windowAt(c);
  }
  if (!win) {
    console.warn('[FreeBrush] Sticky : aucune fenêtre sous le dessin, il reste libre.');
    if (s.pin) mapPins((o) => (o.id === id ? { ...o, pin: undefined } : o));
    toast('Aucune fenêtre sous ce dessin · il reste libre', 1800);
    commit();
    return;
  }
  if (!pinAt.has(win.id)) pinAt.set(win.id, { x: win.x, y: win.y });
  if (!s.pin || s.pin.wid !== win.id) {
    const pin = pinTo(win);
    mapPins((o) => (o.id === id ? { ...o, pin } : o));
    commit();
  }
  console.log(`[FreeBrush] Sticky : accroché à ${win.app} « ${normTitle(win.title)} » (fenêtre ${win.id}).`);
  if (!pinnedBefore) {
    pinnedBefore = true;
    toast(win.app ? `Accroché à <kbd class="notranslate">${escapeHtml(win.app)}</kbd>` : 'Accroché à la fenêtre', 1600);
  }
  // Un navigateur déjà autorisé reçoit le dessin dans sa page ; ailleurs, on suit le contenu
  // de l'app. Sans l'accord Accessibilité : les anciens moyens.
  if (await followReady()) {
    if (win.browser && (await api.pageAccess(win.bundle, false)) === 'ok') return adoptByPage(id, win);
    return followStroke(id);
  }
  if (!follow.asked) return askFollow();
  if (win.browser) return adoptByPage(id, win);
  askCapture();
}

// Hors d'un navigateur, suivre le défilement demande de voir la fenêtre : macOS pose la
// question une seule fois, sinon il faut passer par les Réglages.
async function askCapture() {
  if (permissionHinted) return;
  permissionHinted = true;
  if (await api.screenAccess(false)) return;
  hint(
    '<kbd>Échap</kbd>, puis autorise FreeBrush dans <b>Réglages Système → Confidentialité → Enregistrement de l’écran</b> : les dessins suivront aussi le défilement de cette app',
    9000
  );
  api.screenAccess(true);
}
let pinnedBefore = false;
const escapeHtml = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Calque d'une fenêtre : ses dessins, moins ce que cachent les fenêtres placées devant.
const pinLayer = document.createElement('canvas');
const pctx = pinLayer.getContext('2d');
function drawPinnedRun(wid, run) {
  const win = winById.get(wid);
  if (!win) return;
  if (pinLayer.width !== base.width || pinLayer.height !== base.height) {
    pinLayer.width = base.width;
    pinLayer.height = base.height;
  }
  const T = bctx.getTransform();
  pctx.setTransform(1, 0, 0, 1, 0, 0);
  pctx.clearRect(0, 0, pinLayer.width, pinLayer.height);
  pctx.setTransform(T);
  for (const s of run) {
    const clip = followClip(s);
    if (!clip) {
      drawStroke(pctx, s);
      continue;
    }
    pctx.save();
    pctx.beginPath();
    pctx.rect(win.x + clip[0], win.y + clip[1], clip[2], clip[3]);
    pctx.clip();
    drawStroke(pctx, s);
    pctx.restore();
  }
  // Hors de la fenêtre : rien. Puis les fenêtres de devant découpent le calque.
  pctx.save();
  pctx.globalCompositeOperation = 'destination-in';
  pctx.fillStyle = '#000';
  pctx.fillRect(win.x, win.y, win.w, win.h);
  pctx.restore();
  for (const o of windows) {
    if (o.id === wid) break;
    pctx.clearRect(o.x, o.y, o.w, o.h);
  }
  bctx.save();
  bctx.setTransform(1, 0, 0, 1, 0, 0);
  bctx.drawImage(pinLayer, 0, 0);
  bctx.restore();
}

// Remplace des dessins jusque dans l'historique : annuler ramène un dessin au bon endroit
// de la page, pas à l'ancien endroit de l'écran. fn rend le même objet s'il ne change pas.
function mapPins(fn) {
  const memo = new Map();
  let any = false;
  const map = (s) => {
    let n = memo.get(s);
    if (!n) {
      n = fn(s);
      memo.set(s, n);
      if (n !== s) any = true;
    }
    return n;
  };
  const mapList = (list) => {
    const out = list.map(map);
    return out.some((n, i) => n !== list[i]) ? out : list;
  };
  strokes = mapList(strokes);
  undoStack = undoStack.map(mapList);
  redoStack = redoStack.map(mapList);
  return any;
}

// Décale les dessins accrochés pour lesquels by rend { dx, dy }.
function shiftStrokes(by) {
  return mapPins((s) => {
    const d = s.pin && by(s);
    if (!d || (!d.dx && !d.dy)) return s;
    const n = translated(s, d.dx, d.dy);
    if (payloads.has(s)) payloads.set(n, payloads.get(s)); // le tracé, lui, n'a pas changé
    return n;
  });
}

// Pendant un geste (tracé, déplacement, frappe…), on attend : le décalage sera appliqué
// d'un coup juste après.
const stickyBusy = () => !!(gesture || drag || edit || current || erasing || styleDraft);

// Vrai si des dessins ont bougé (et ont été repeints).
function syncPins() {
  if (stickyBusy()) return false;
  let moved = false;
  for (const [wid, at] of pinAt) {
    const win = winById.get(wid);
    if (win && (win.x !== at.x || win.y !== at.y)) {
      const d = { dx: win.x - at.x, dy: win.y - at.y };
      moved = shiftStrokes((s) => s.pin.wid === wid && d) || moved;
      pinAt.set(wid, { x: win.x, y: win.y });
    }
  }
  for (const [wid, due] of scrollDue) {
    const d = { dx: 0, dy: due.dy };
    const same = (pin) => pin.wid === wid && !pin.page && !pin.follow && (!pin.title || !due.title || pin.title === due.title);
    moved = shiftStrokes((s) => same(s.pin) && d) || moved;
  }
  scrollDue.clear();
  moved = applyFollow() || moved;
  if (moved) {
    redraw();
    renderLive();
  }
  return moved;
}

api.onWindows((list) => {
  const titles = new Map(windows.map((w) => [w.id, w.title]));
  useWindows(list);
  syncPins();
  redraw();
  renderLive();
  pickTracked();
  if (link.prime) primePage();
  // Titre changé : autre onglet ou autre page, on regarde sans attendre.
  for (const w of windows) if (link.wids.has(w.id) && titles.get(w.id) !== w.title) requestPageSync(w.id);
});

// --- Suivi du défilement : la fenêtre au premier plan qui porte des dessins visibles ---
// Le cœur Rust capture la fenêtre suivie toutes les 70 ms, réduite à quelques colonnes
// en niveaux de gris ; on compare chaque image à la précédente (scroll-match.js).
const tracker = { wid: null, frame: null, prev: null, rows: 0, title: '', token: 0, sawScroll: false };

function pickTracked() {
  const byImage = (s) => s.pin && !onPage(s) && !isFollowed(s);
  const active = mode !== 'off' && strokes.some(byImage);
  const target = active ? windows.find((w) => strokes.some((s) => byImage(s) && s.pin.wid === w.id && shown(s))) : null;
  const wid = target ? target.id : null;
  if (wid !== tracker.wid) startTracking(wid);
}

function resetTracker() {
  tracker.token++;
  tracker.frame = null;
  tracker.prev = null;
  tracker.wid = null;
}

function stopTracking() {
  const was = tracker.wid;
  resetTracker();
  if (was !== null) api.stickyTrack(null);
}

async function startTracking(wid) {
  resetTracker();
  tracker.wid = wid;
  const token = tracker.token;
  const ok = await api.stickyTrack(wid);
  if (wid === null || token !== tracker.token) return;
  if (!ok) {
    console.warn(`[FreeBrush] Sticky : fenêtre ${wid} impossible à capturer (défilement non suivi).`);
    return;
  }
  console.log(`[FreeBrush] Sticky : suivi du défilement de la fenêtre ${wid}.`);
}

api.onStickyFrame((f) => {
  if (f.wid === tracker.wid) tracker.frame = f;
});

// Image en base64 (un octet de gris par pixel) → luminosité, comme FB_SCROLL.lumaOf.
function frameLuma(b64) {
  const bin = atob(b64);
  const out = new Float32Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function sampleFrame() {
  const f = tracker.frame;
  const win = winById.get(tracker.wid);
  if (!f || !win) return;
  tracker.frame = null;
  const SCROLL = window.FB_SCROLL;
  const rows = f.rows;
  if (f.cols !== SCROLL.COLS) return;
  if (tracker.rows !== rows) {
    tracker.rows = rows;
    tracker.prev = null;
  }
  const cur = frameLuma(f.luma);
  const title = normTitle(win.title);
  // Un autre onglet ou une autre page : on repart de zéro, sans comparer.
  if (tracker.prev && tracker.title === title) {
    const px = SCROLL.findShift(tracker.prev, cur, rows);
    if (px && !tracker.sawScroll) {
      tracker.sawScroll = true;
      console.log('[FreeBrush] Sticky : premier défilement détecté.');
    }
    if (px) {
      const dy = -px * (win.h / rows); // pixels de l'image → points de l'écran
      const due = scrollDue.get(tracker.wid);
      if (due && due.title === title) due.dy += dy;
      else scrollDue.set(tracker.wid, { dy, title });
      syncPins();
    }
  }
  tracker.prev = cur;
  tracker.title = title;
}

// --- Bouton et réglage ---
function updateStickyButton() {
  const on = !!settings.sticky;
  stickyBtn.classList.toggle('on', on);
  stickyBtn.setAttribute('aria-checked', String(on));
  stickyBtn.title = on
    ? 'Sticky activé (S) : les dessins collent à la fenêtre et suivent son défilement · clic pour désactiver'
    : 'Sticky (S) : coller les dessins à la fenêtre et à l’endroit de la page';
}

function toggleSticky() {
  const on = !settings.sticky;
  settings = { ...settings, sticky: on };
  api.setSettings({ sticky: on });
  stickyChanged();
  updateStickyButton();
  if (on) {
    link.prime = true;
    primePage();
  }
  toast(
    on
      ? 'Sticky activé · fais défiler quand tu veux, les dessins restent sur la page'
      : 'Sticky désactivé · les nouveaux dessins restent libres',
    on ? 2600 : 1600
  );
}

function buildSticky() {
  stickyBtn.innerHTML = `${ICONS.splash}<span class="scheck"></span>`;
  stickyBtn.addEventListener('click', toggleSticky);
}

// Le suivi tourne tant que l'overlay est là et qu'il y a quelque chose à suivre.
function stickyChanged() {
  const want = mode !== 'off' && (settings.sticky || strokes.some((s) => s.pin));
  if (want && !stickyTimer) {
    stickyTimer = setInterval(() => {
      syncPins();
      sampleFrame();
      pollPages();
    }, 33);
  } else if (!want && stickyTimer) {
    clearInterval(stickyTimer);
    stickyTimer = null;
  }
  if (!want) {
    stopTracking();
    if (!strokes.some((s) => s.pin)) pinAt.clear();
  } else {
    pickTracked();
  }
}

// Molette en mode dessin avec Sticky : l'overlay s'efface sous le pointeur le temps que l'app
// défile, puis reprend la main dès que la souris bouge. L'outil ne change pas. Ce que
// l'overlay reçoit quand même est rendu à l'app par le cœur ou, sans l'accord Accessibilité,
// à la page du navigateur (wheelToPage).
let scrollAsked = 0;
live.addEventListener(
  'wheel',
  (e) => {
    if (wheelOnBoard(e)) return;
    if (mode !== 'draw' || !settings.sticky || state.tool === 'mouse' || edit || stickyBusy() || e.ctrlKey) return;
    cursorEl.classList.remove('visible');
    if (follow.ok) {
      // Comme sur la toile : tout ce que reçoit le calque fait défiler l'app, au point près.
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      api.scrollThrough(e.deltaX * unit, e.deltaY * unit);
      return;
    }
    wheelToPage(e);
    if (Date.now() - scrollAsked < 60) return;
    scrollAsked = Date.now();
    api.scrollThrough(0, 0);
  },
  { passive: false }
);
api.onScrolled(() => {
  updateCursorStyle();
  requestPageSync();
});

// ---------------------------------------------------------------------------
// Puces d'info
// ---------------------------------------------------------------------------
let toastTimer = null;
function toast(html, ms = 900) {
  toastEl.innerHTML = html;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

let hintTimer = null;
function hint(html, ms) {
  hintEl.innerHTML = html;
  hintEl.classList.add('show');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => hintEl.classList.remove('show'), ms);
}

function showHint() {
  hint(
    `<kbd>Échap</kbd> quitter · <kbd>${MOD}Z</kbd> annuler · <kbd>⇧</kbd> + glisser sélectionner · <kbd>[ ]</kbd> épaisseur · <kbd>K</kbd> palette`,
    3200
  );
}

function showTextHint() {
  hint(
    `Clique ou tape pour écrire · glisse un texte pour le déplacer · <kbd>Échap</kbd> valider · <kbd>${MOD}B</kbd> <kbd>${MOD}I</kbd> <kbd>${MOD}U</kbd>`,
    3600
  );
}

function showSelectHint() {
  hint(
    `Clique ou entoure pour sélectionner · poignées : redimensionner · poignée ronde : pivoter · <kbd>⌫</kbd> supprimer`,
    3600
  );
}

// « Control+Shift+D » → « ⌃⇧D »
function prettyAccel(acc) {
  const map = { control: '⌃', ctrl: '⌃', shift: '⇧', alt: '⌥', option: '⌥', command: '⌘', cmd: '⌘', commandorcontrol: '⌘', cmdorctrl: '⌘', super: '⌘', meta: '⌘' };
  return String(acc || '')
    .split('+')
    .map((k) => map[k.toLowerCase()] || k.toUpperCase())
    .join('');
}

function showMouseHint() {
  const sc = settings.shortcut ? ` ou <kbd>${prettyAccel(settings.shortcut)}</kbd>` : '';
  hint(`Mode souris : clique et écris dans tes apps · choisis un outil${sc} pour reprendre le dessin`, 4200);
}

function showSelectionHint() {
  hint(
    `Glisse pour déplacer · poignées : redimensionner · poignée ronde : pivoter · <kbd>⌫</kbd> supprimer · <kbd>Échap</kbd> désélectionner`,
    3600
  );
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
    if (!shapePop.hidden) return closeShapePop();
    if (!eraserPop.hidden) return closeEraserPop();
    if (!colorPop.hidden) {
      closeColorPop();
      return focusEditor();
    }
    if (gesture) return cancelGesture();
    if (selected.size) {
      setSelection([]);
      return updateHover();
    }
    return api.exit();
  }

  // ⇧ / ⌥ pressées ou relâchées en plein geste : proportions, axe, centre, pas de 15°.
  if ((e.key === 'Shift' || e.key === 'Alt') && gesture) {
    mods = { shift: e.shiftKey, alt: e.altKey };
    updateGesture();
    return;
  }

  // ⇧R : pivote la sélection d'un quart de tour (⌥⇧R : dans l'autre sens).
  if (selected.size && !mod && e.shiftKey && e.code === 'KeyR') {
    e.preventDefault();
    if (!gesture) rotateSelection(e.altKey ? -Math.PI / 2 : Math.PI / 2);
    return;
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

  // ⌘+ ⌘− ⌘0 : zoom de la toile. Une touche AZERTY donne « à » pour 0 : on lit aussi e.code.
  if (mod && boardOn()) {
    const dir = key === '+' || key === '=' ? 1 : key === '-' ? -1 : key === '0' || e.code === 'Digit0' || e.code === 'Numpad0' ? 0 : null;
    if (dir !== null) {
      e.preventDefault();
      return dir ? stepZoom(dir) : zoomTo(1);
    }
  }

  if (mod && (key === 'z' || key === 'y')) {
    e.preventDefault();
    if (key === 'y' || e.shiftKey) redo();
    else undo();
    return;
  }
  if (mod && key === 'a') {
    e.preventDefault();
    return selectAll();
  }
  if (mod && key === 'd') {
    e.preventDefault();
    return duplicateSelection();
  }
  if (mod) return;

  // Flèches : déplace la sélection de 1 px (10 px avec ⇧).
  const nudge = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (nudge && selected.size) {
    e.preventDefault();
    if (gesture) return;
    const d = e.shiftKey ? 10 : 1;
    applyToSelection((s) => translated(s, nudge[0] * d, nudge[1] * d));
    return;
  }

  if (e.key === 'Shift' && current && current.tool !== 'pen') {
    current.to = constrain(current.from, pointer, true, current.tool);
    renderLive();
    return;
  }

  const tool = TOOLS.find((t) => t.key.toLowerCase() === key);
  if (tool) return tool.id === 'eraser' ? !e.repeat && eraserKey() : setState({ tool: tool.id });
  const shape = SHAPES.find((k) => k.key && k.key.toLowerCase() === key);
  if (shape) return pickShape(shape.id);
  // F : signet Formes. S : mode sticky.
  if (key === 'f') return toggleShapePop();
  if (key === 's') return toggleSticky();
  // B : toile blanche.
  if (key === 'b') return e.repeat ? undefined : toggleBoard();

  // Chiffres 1-8 : couleurs (on lit e.code pour que ça marche aussi en AZERTY).
  const digit = /^Digit([1-8])$/.exec(e.code) || /^Numpad([1-8])$/.exec(e.code);
  if (digit) return pickColor(palette[Number(digit[1]) - 1]);

  // K : palette de couleurs (roue chromatique, opacité, pipette, harmonies…).
  if (key === 'k') return toggleColorPop();

  // ⌫ / Suppr : supprime la sélection. Tout effacer reste sur C.
  if (e.key === 'Backspace' || e.key === 'Delete') {
    if (gesture) return;
    if (selected.size) return deleteSelection();
    return toast('Rien de sélectionné · <kbd>⇧</kbd> + glisser pour sélectionner · <kbd>C</kbd> tout effacer', 2200);
  }
  if (key === 'c') return clearAll();

  if (e.key === '[' || e.key === ']' || e.key === '-' || e.key === '+' || e.key === '=') {
    const up = e.key === ']' || e.key === '+' || e.key === '=';
    const next = (n) => Math.max(1, Math.min(40, n + (up ? (n >= 10 ? 2 : 1) : n > 10 ? -2 : -1)));
    if (selected.size) {
      // Sélection : chaque trait s'épaissit à partir du sien, chaque texte change de taille.
      applyToSelection((s) =>
        s.tool === 'text'
          ? textPatched(s, { size: clampTextSize(s.size + (up ? 1 : -1) * textStep(s.size)) })
          : s.tool === 'image'
            ? s
            : { ...s, size: next(s.size) }
      );
      return toast(up ? 'Sélection plus épaisse' : 'Sélection plus fine');
    }
    const size = next(state.size);
    setState({ size });
    toast(`Épaisseur <kbd>${size} px</kbd>`);
  }
});

window.addEventListener('keyup', (e) => {
  if ((e.key === 'Shift' || e.key === 'Alt') && gesture) {
    mods = { shift: e.shiftKey, alt: e.altKey };
    updateGesture();
    return;
  }
  if (e.key === 'Shift' && current && current.tool !== 'pen') {
    current.to = pointer;
    renderLive();
  }
});

// ---------------------------------------------------------------------------
// Modes envoyés par le process principal
// ---------------------------------------------------------------------------
function loadTextDefaults() {
  state.text = Object.fromEntries(
    Object.entries(TEXT_KEYS).map(([k, sk]) => [k, settings[sk] ?? state.text[k]])
  );
  state.text.size = clampTextSize(state.text.size);
}

function applySettings(s) {
  settings = s || settings;
  if (!barMove) barSpot = validSpot(settings.toolbarSpot);
  placeToolbar();
  applyBoardTheme();
  const nextPalette = COLORS.sanitizePalette(settings.palette);
  if (nextPalette.join() !== palette.join()) {
    palette = nextPalette;
    renderPalette();
  }
  recentColors = (Array.isArray(settings.recentColors) ? settings.recentColors : [])
    .map(COLORS.normalize)
    .filter(Boolean)
    .slice(0, COLORS.RECENT_MAX);
  if (!colorPop.hidden) renderColorPop();
  // Un réglage de couleur en cours (glissé dans la palette) n'est pas écrasé.
  if (styleDraft) return;
  // Pendant la frappe, le style affiché peut être celui du texte modifié : on n'y touche pas.
  if (edit) return;
  // Idem quand des textes sont sélectionnés : la barre Texte montre leur style.
  if (!selHasText()) loadTextDefaults();
  state.shape = {
    kind: SHAPE_BY_ID[settings.shapeKind] ? settings.shapeKind : state.shape.kind,
    dash: SHAPE_DASHES.some((d) => d.id === settings.shapeDash) ? settings.shapeDash : state.shape.dash,
    fill: SHAPE_FILLS.some((f) => f.id === settings.shapeFill) ? settings.shapeFill : state.shape.fill,
    round: settings.shapeRound ?? state.shape.round,
  };
  stickyChanged();
  setState(
    {
      // L'ancien surligneur a disparu : un réglage qui le désigne encore revient au stylo.
      tool: state.tool === 'mouse' ? 'mouse' : settings.tool === 'highlighter' ? 'pen' : settings.tool || state.tool,
      color: COLORS.normalize(settings.color) || state.color,
      opacity: COLORS.clampOpacity(settings.opacity ?? state.opacity),
      size: Number(settings.size) || state.size,
      eraserMode: settings.eraserMode === 'partial' ? 'partial' : 'object',
    },
    { persist: false }
  );
  renderEraser();
}

api.onSettings(applySettings);

api.onMode((m, s, insets, opts) => {
  if (m !== 'draw') {
    if (erasing) endErase();
    commitEditor();
    closeFontPop();
    closeColorPop();
    drag = null;
    if (gesture) cancelGesture();
    closeShapePop();
    closeEraserPop();
    setSelection([]);
    setHoverCursor('');
    if (state.tool === 'mouse') setState({ tool: lastDrawTool }, { persist: false });
  }
  settleBoard();
  // En sortant, seuls les dessins accrochés restent, sauf si on garde tout. La toile se
  // masque avec son contenu, et revient telle quelle au prochain mode dessin.
  if (m === 'persist' && opts && !opts.keepLoose && strokes.some((s) => !s.pin && !s.board)) {
    strokes = strokes.filter((s) => s.pin || s.board);
    undoStack = [];
    redoStack = [];
    commit();
  }
  mode = m;
  if (s) applySettings(s);
  if (m === 'draw' && opts && opts.tool) setState({ tool: opts.tool });
  if (insets) {
    stage.style.setProperty('--inset-top', `${insets.top}px`);
    stage.style.setProperty('--inset-bottom', `${insets.bottom}px`);
  }
  document.body.classList.toggle('drawing', m === 'draw');
  endPicking();
  placeBoard();
  refitBoard();
  redraw();
  placeToolbar();
  if (m === 'draw') {
    // relance l'animation "pop"
    bar.style.animation = 'none';
    void bar.offsetWidth;
    bar.style.animation = '';
    overUI = false;
    selHintShown = false;
    updateCursorStyle();
    api.getTabletStatus().then(tabletStatus, () => {});
    link.hinted.clear();
    link.prime = !!settings.sticky;
    requestPageSync();
    if (settings.showHints) {
      const show = { text: showTextHint, select: showSelectHint, mouse: showMouseHint }[state.tool] || showHint;
      show();
    }
    window.focus();
  } else {
    current = null;
    erasing = false;
    renderLive();
    hintEl.classList.remove('show');
    toastEl.classList.remove('show');
    if (m === 'off') resetAll();
  }
  stickyChanged();
});

api.onClear(resetAll);
// Raccourci global pendant le mode souris : on reprend le dernier outil de dessin.
api.onResume(() => {
  if (mode === 'draw' && state.tool === 'mouse') setState({ tool: lastDrawTool });
});

buildBar();
buildTextBar();
resize();
api.getSettings().then(applySettings);
