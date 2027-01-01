// ---------------------------------------------------------------------------
// Toile (bouton à côté de Sticky, touche B) : une feuille, claire ou sombre, posée sur l'écran, avec
// son propre contenu (dessins, textes, images).
//   · la feuille se déplace par sa barre de titre et se redimensionne par ses bords ;
//   · la molette déplace la vue : chaque élément reste à sa place sur la toile ;
//   · pincer, ⌘ + molette ou ⌘+ / ⌘− zooment, autour du pointeur ou du milieu ;
//   · les images arrivent par glisser-déposer, ⌘V ou le bouton Image.
// Ses éléments portent `board: true` et sont stockés à leur place actuelle à l'écran, comme
// les dessins accrochés : on les décale (historique compris) quand la vue ou la feuille
// bouge. Sélection, gomme, formes et annulation marchent donc sans rien savoir d'elle.
// Ce fichier est chargé avant overlay.js : rien ne s'exécute ici avant buildBoard().
// ---------------------------------------------------------------------------
const BOARD_HEAD = 38; // hauteur de la barre de titre
const BOARD_MIN = { w: 300, h: 200 };
const BOARD_GRID = 24;
const ZOOM_MIN = 0.1;
const ZOOM_MAX = 8;
const ZOOM_STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
const IMAGE_MAX = 2400; // plus grand côté gardé en mémoire (px)

const board = {
  open: false,
  rect: null, // { x, y, w, h } à l'écran, barre de titre comprise
  grid: { x: 0, y: 0 }, // origine du quadrillage, à l'écran : elle suit le contenu
  zoom: 1, // zoom des éléments tels qu'ils sont stockés
  // Défilement et zoom déjà affichés, pas encore reportés : un point p se voit en p·k + (x, y).
  lag: { x: 0, y: 0, k: 1 },
  dark: false, // feuille sombre (réglage boardTheme)
  before: null, // cadre d'avant le plein écran
};
let boardEl = null; // barre de titre et poignées, au-dessus des calques
let sheetEl = null; // feuille, entre le calque des dessins et celui du tracé en cours
let boardCanvas = null;
let boardCtx = null;
let boardBtn = null;
let overBoard = false; // pointeur sur la toile en mode souris
let boardFrame = 0;
let boardSettle = null;
let boardGlide = 0;
let zoomGoal = 1; // zoom visé par l'animation en cours
let zoomLabel = null;
let darkBtn = null;

const liveZoom = () => board.zoom * board.lag.k;
const boardOn = () => board.open && mode === 'draw' && !!board.rect;
const boardArea = () => {
  const r = board.rect;
  return { x: r.x, y: r.y + BOARD_HEAD, w: r.w, h: r.h - BOARD_HEAD };
};
const inArea = (r, p, m = 0) => p.x >= r.x - m && p.x <= r.x + r.w + m && p.y >= r.y - m && p.y <= r.y + r.h + m;
const onBoard = (p) => boardOn() && inArea(boardArea(), p);
// Un point de la toile n'atteint que ses éléments ; ailleurs, seulement les autres dessins.
const sameSide = (s, p) => !!s.board === onBoard(p);
// La sélection est-elle tout entière sur la toile ?
const boardOnly = (items) => items.length > 0 && items.every((s) => s.board);
const inReach = (items, p) => !boardOnly(items) || (boardOn() && inArea(boardArea(), p, 8));

// --- Rendu ---
function drawBoard() {
  if (!boardOn()) return;
  const dpr = window.devicePixelRatio || 1;
  const a = boardArea();
  const w = Math.round(a.w * dpr);
  const h = Math.round(a.h * dpr);
  if (boardCanvas.width !== w || boardCanvas.height !== h) {
    boardCanvas.width = w;
    boardCanvas.height = h;
    boardCanvas.style.width = `${a.w}px`;
    boardCanvas.style.height = `${a.h}px`;
  }
  const { lag } = board;
  boardCtx.setTransform(1, 0, 0, 1, 0, 0);
  boardCtx.clearRect(0, 0, w, h);
  boardCtx.setTransform(dpr * lag.k, 0, 0, dpr * lag.k, (lag.x - a.x) * dpr, (lag.y - a.y) * dpr);
  for (const s of strokes) {
    if (s.board) drawStroke(boardCtx, s);
  }
  markBlank();
}

// --- Claire ou sombre ---
// Sur la feuille sombre, un trait presque noir s'affiche en blanc, sauf s'il commence sur une
// image : là, c'est l'image qui fait le fond. Sa vraie couleur n'est pas touchée.
function inkOf(s) {
  if (!board.dark || !s.board || !s.color || COLORS.luminance(s.color) > 0.12) return s.color;
  const p = s.from || s;
  const onImage = strokes.some((i) => i.tool === 'image' && i.board && inPolygon(p, i.outline.pts));
  return onImage ? s.color : '#fbfbfb';
}

function applyBoardTheme() {
  const dark = settings.boardTheme === 'dark';
  if (dark === board.dark) return;
  board.dark = dark;
  renderBoardTheme();
  drawBoard();
  renderLive();
  styleEditor();
  updateCursorStyle();
}

function renderBoardTheme() {
  boardEl.classList.toggle('dark', board.dark);
  sheetEl.classList.toggle('dark', board.dark);
  darkBtn.innerHTML = board.dark ? ICONS.sun : ICONS.moon;
  darkBtn.title = board.dark ? 'Toile claire' : 'Toile sombre';
}

function toggleBoardTheme() {
  const boardTheme = board.dark ? 'light' : 'dark';
  settings = { ...settings, boardTheme };
  applyBoardTheme();
  api.setSettings({ boardTheme });
}

// Le mode d'emploi s'affiche tant que la feuille est vide.
function markBlank() {
  sheetEl.classList.toggle('blank', !edit && !current && !strokes.some((s) => s.board));
}

// Découpe le calque du tracé en cours : la toile cache ce qui est dessous, et garde le sien.
function clipToBoard(ctx, inside, margin = 0) {
  if (!boardOn()) return;
  const a = inside ? boardArea() : board.rect;
  ctx.beginPath();
  if (!inside) ctx.rect(0, 0, W, H);
  ctx.rect(a.x - margin, a.y - margin, a.w + margin * 2, a.h + margin * 2);
  ctx.clip(inside ? 'nonzero' : 'evenodd');
}

function placeBoard() {
  const on = boardOn();
  boardEl.hidden = !on;
  sheetEl.hidden = !on;
  boardBtn.classList.toggle('on', board.open);
  boardBtn.setAttribute('aria-checked', String(board.open));
  boardBtn.title = board.open ? 'Masquer la toile (B) : son contenu est gardé' : 'Toile (B) : dessiner sur une feuille, avec des images';
  if (!on) return;
  const r = board.rect;
  const a = boardArea();
  const put = (el, b) => Object.assign(el.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
  put(boardEl, r);
  put(sheetEl, a);
  // Le quadrillage suit le zoom, en doublant ou divisant son pas pour rester lisible.
  let step = BOARD_GRID * liveZoom();
  while (step < 16) step *= 2;
  while (step > 64) step /= 2;
  sheetEl.style.backgroundSize = `${step}px ${step}px`;
  zoomLabel.textContent = `${Math.round(liveZoom() * 100)} %`;
  sheetEl.style.backgroundPosition = `${board.grid.x - a.x}px ${board.grid.y - a.y}px`;
}

// --- Contenu : décalage et défilement ---
// Toute la géométrie d'un élément passe par p·k + (x, y) ; ses tailles suivent board.zoom.
function viewed(s, { x, y, k }) {
  const f = (p) => ({ ...p, x: p.x * k + x, y: p.y * k + y });
  const n = { ...s };
  if (s.cuts) n.cuts = s.cuts.map((c) => ({ r: c.r * k, pts: c.pts.map(f) }));
  if (s.tool === 'text') return Object.assign(n, { x: s.x * k + x, y: s.y * k + y });
  if (s.points) n.points = s.points.map(f);
  n.from = f(s.from);
  n.to = f(s.to);
  n.outline = outlineOf(n);
  return n;
}

// Reporte sur les éléments la vue affichée. Appelé avant toute autre action.
function settleBoard() {
  clearTimeout(boardSettle);
  boardSettle = null;
  const { lag } = board;
  if (!lag.x && !lag.y && lag.k === 1) return;
  board.lag = { x: 0, y: 0, k: 1 };
  board.zoom *= lag.k;
  if (Math.abs(board.zoom - 1) < 1e-9) board.zoom = 1;
  mapPins((s) => (s.board ? viewed(s, lag) : s));
  drawBoard();
}

// Agrandit la vue de k depuis le coin de l'écran, puis la décale.
function moveView(dx, dy, k = 1) {
  const { lag, grid } = board;
  board.lag = { x: lag.x * k + dx, y: lag.y * k + dy, k: lag.k * k };
  board.grid = { x: grid.x * k + dx, y: grid.y * k + dy };
  clearTimeout(boardSettle);
  boardSettle = setTimeout(settleBoard, 120);
  if (boardFrame) return;
  boardFrame = requestAnimationFrame(() => {
    boardFrame = 0;
    if (!boardOn()) return;
    // Avec une sélection, son cadre et ses poignées suivent à chaque image.
    if (selected.size) settleBoard();
    placeBoard();
    drawBoard();
    renderLive();
    moveCursor();
  });
}

const clampZoom = (z) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
// Zoome de k en gardant sous le point c ce qui y est.
function zoomAt(c, k) {
  const f = clampZoom(liveZoom() * k) / liveZoom();
  if (f !== 1) moveView(c.x * (1 - f), c.y * (1 - f), f);
}

const boardMid = () => {
  const a = boardArea();
  return { x: a.x + a.w / 2, y: a.y + a.h / 2 };
};

function stopGlide() {
  cancelAnimationFrame(boardGlide);
  boardGlide = 0;
}

// Amène en douceur le point `from` au milieu de la feuille, au zoom demandé.
function glideTo(from, zoom) {
  if (stickyBusy()) return;
  stopGlide();
  zoomGoal = clampZoom(zoom);
  const ratio = zoomGoal / liveZoom();
  const mid = boardMid();
  let at = from; // où se trouve ce point à l'écran
  let [done, scale] = [0, 1];
  const step = (t) => {
    const e = 1 - (1 - t) ** 3;
    const k = t < 1 ? ratio ** e / scale : zoomGoal / liveZoom();
    const left = done < 1 ? (1 - e) / (1 - done) : 0;
    const to = { x: mid.x + (at.x - mid.x) * left, y: mid.y + (at.y - mid.y) * left };
    moveView(to.x - at.x * k, to.y - at.y * k, k);
    at = to;
    done = e;
    scale *= k;
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return step(1);
  const t0 = performance.now();
  const frame = (now) => {
    boardGlide = 0;
    if (!boardOn() || stickyBusy()) return; // un geste a commencé : la vue ne bouge plus
    const t = Math.min(1, Math.max(0, now - t0) / 220);
    step(t);
    if (t < 1) boardGlide = requestAnimationFrame(frame);
  };
  boardGlide = requestAnimationFrame(frame);
}

const zoomTo = (z) => glideTo(boardMid(), z);
// Cran suivant, compté depuis le zoom visé : deux appuis rapides font bien deux crans.
function stepZoom(dir) {
  const z = boardGlide ? zoomGoal : liveZoom();
  const next = dir > 0 ? ZOOM_STEPS.find((n) => n > z * 1.01) : [...ZOOM_STEPS].reverse().find((n) => n < z * 0.99);
  if (next) zoomTo(next);
}

// Ramène le contenu au milieu de la feuille, en dézoomant s'il n'y tient pas.
function centerBoard() {
  settleBoard();
  const items = strokes.filter((s) => s.board);
  if (!items.length) return zoomTo(1);
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const s of items) {
    const o = bboxOf(s);
    const m = lineWidthOf(s) / 2;
    b.x0 = Math.min(b.x0, o.x0 - m);
    b.y0 = Math.min(b.y0, o.y0 - m);
    b.x1 = Math.max(b.x1, o.x1 + m);
    b.y1 = Math.max(b.y1, o.y1 + m);
  }
  const a = boardArea();
  const fit = Math.min(1, (a.w - 40) / (b.x1 - b.x0), (a.h - 40) / (b.y1 - b.y0));
  glideTo({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, board.zoom * fit);
}

function wheelOnBoard(e) {
  if (!boardOn() || !inArea(board.rect, point(e))) return false;
  e.preventDefault();
  // Pendant un tracé ou une frappe, la vue ne bouge pas.
  if (stickyBusy()) return true;
  stopGlide();
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
  if (e.ctrlKey || e.metaKey) {
    // ⌘ + molette ; un pincement arrive aussi comme ça dans certains moteurs (ctrlKey).
    const d = Math.max(-40, Math.min(40, e.deltaY * unit));
    zoomAt(point(e), Math.exp(-d * 0.01));
  } else {
    moveView(-e.deltaX * unit, -e.deltaY * unit);
  }
  return true;
}

// Pincement au trackpad dans le moteur web de macOS : événements « gesture », où scale est
// compté depuis le début du geste.
let pinch = 0;
function onPinch(e) {
  if (mode !== 'draw') return;
  e.preventDefault(); // la page entière ne doit pas zoomer
  if (e.type === 'gesturestart') {
    pinch = boardOn() && inArea(board.rect, point(e)) ? 1 : 0;
    stopGlide();
  } else if (pinch && !stickyBusy()) {
    zoomAt(point(e), e.scale / pinch);
    pinch = e.scale;
  }
  if (e.type === 'gestureend') pinch = 0;
}

// --- Cadre de la feuille ---
function fitRect(r) {
  const w = Math.round(Math.max(BOARD_MIN.w, Math.min(W, r.w)));
  const h = Math.round(Math.max(BOARD_MIN.h, Math.min(H, r.h)));
  // La barre de titre reste toujours attrapable.
  const x = Math.round(Math.max(100 - w, Math.min(W - 100, r.x)));
  const y = Math.round(Math.max(0, Math.min(H - BOARD_HEAD, r.y)));
  return { x, y, w, h };
}

// move : le contenu suit la feuille ; sinon (redimensionnement) il ne bouge pas à l'écran.
function setBoardRect(r, move) {
  const old = board.rect;
  board.rect = fitRect(r);
  const dx = board.rect.x - old.x;
  const dy = board.rect.y - old.y;
  if (move) {
    board.grid.x += dx;
    board.grid.y += dy;
    board.lag.x += dx;
    board.lag.y += dy;
  }
  placeBoard();
  drawBoard();
}

function saveBoardRect() {
  const { x, y, w, h } = board.rect;
  settings = { ...settings, boardRect: [x, y, w, h] };
  api.setSettings({ boardRect: [x, y, w, h] });
}

function firstBoardRect() {
  const v = settings.boardRect;
  if (Array.isArray(v) && v.length === 4 && v.every(Number.isFinite)) return fitRect({ x: v[0], y: v[1], w: v[2], h: v[3] });
  const w = Math.min(W - 48, Math.max(560, W * 0.62));
  const h = Math.min(H - 160, Math.max(400, H * 0.66));
  return fitRect({ x: (W - w) / 2, y: Math.max(40, (H - h) / 2 - 30), w, h });
}

// L'écran a changé de taille, ou ce n'est plus le même.
function refitBoard() {
  if (!boardOn()) return;
  setBoardRect(board.rect, true);
  settleBoard();
}

function zoomBoard() {
  settleBoard();
  const full = { x: 0, y: 0, w: W, h: H };
  const r = board.rect;
  const isFull = r.w === W && r.h === H;
  const back = board.before || { x: W * 0.19, y: H * 0.14, w: W * 0.62, h: H * 0.66 };
  board.before = isFull ? null : r;
  setBoardRect(isFull ? back : full, true);
  settleBoard();
  saveBoardRect();
}

// Glissé de la barre de titre (edge vide) ou d'un bord (« n », « se »…).
function dragBoard(el, edge) {
  let from = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    commitEditor();
    settleBoard();
    stopGlide();
    from = { x: e.clientX, y: e.clientY, r: board.rect };
    el.setPointerCapture(e.pointerId);
    document.body.classList.toggle('moving-board', !edge);
    setSelection([]);
  });
  el.addEventListener('pointermove', (e) => {
    if (!from) return;
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    const r = { ...from.r };
    if (!edge) return setBoardRect({ ...r, x: r.x + dx, y: r.y + dy }, true);
    if (edge.includes('e')) r.w = Math.max(BOARD_MIN.w, r.w + dx);
    if (edge.includes('s')) r.h = Math.max(BOARD_MIN.h, r.h + dy);
    if (edge.includes('w')) {
      const x = Math.max(0, Math.min(r.x + r.w - BOARD_MIN.w, r.x + dx));
      r.w += r.x - x;
      r.x = x;
    }
    if (edge.includes('n')) {
      const y = Math.max(0, Math.min(r.y + r.h - BOARD_MIN.h, r.y + dy));
      r.h += r.y - y;
      r.y = y;
    }
    setBoardRect(r, false);
  });
  const end = () => {
    if (!from) return;
    const moved = board.rect !== from.r;
    from = null;
    document.body.classList.remove('moving-board');
    settleBoard();
    if (!moved) return;
    board.before = null;
    saveBoardRect();
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('lostpointercapture', end);
}

// --- Ouvrir, masquer ---
function showBoard(on) {
  if (on === board.open) return;
  commitEditor();
  settleBoard();
  stopGlide();
  if (gesture) cancelGesture();
  if (on && !board.rect) {
    board.rect = firstBoardRect();
    const a = boardArea();
    board.grid = { x: a.x, y: a.y };
  }
  board.open = on;
  setSelection([]);
  placeBoard();
  if (on) {
    refitBoard();
  } else if (overUI) {
    // La croix de la toile disparaît sous le pointeur : on rend la main au pinceau.
    overUI = false;
    updateCursorStyle();
  }
  redraw();
  renderLive();
  updateBar();
  updateHover();
}

function toggleBoard() {
  showBoard(!board.open);
  if (!board.open && strokes.some((s) => s.board)) toast('Toile masquée · <kbd>B</kbd> la ramène telle quelle', 1800);
}

// Annuler ou rétablir touche au contenu d'une toile masquée : on la montre.
function revealBoard(prev) {
  const now = new Set(strokes.filter((s) => s.board));
  const old = prev.filter((s) => s.board);
  if (!board.open && (now.size !== old.length || old.some((s) => !now.has(s)))) showBoard(true);
}

// --- Images ---
// L'image est décodée puis gardée dans un canvas, à une taille raisonnable. WebKit lit
// ainsi PNG, JPEG, WebP, GIF (première image), SVG et HEIC.
async function readImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((done, fail) => {
      img.onload = done;
      img.onerror = () => fail(new Error('image illisible'));
      img.src = url;
    });
    const w = img.naturalWidth || 600; // un SVG peut ne pas annoncer de taille
    const h = img.naturalHeight || 400;
    const k = Math.min(1, IMAGE_MAX / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return { img: c, w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const imagesOf = (data) => [...((data && data.files) || [])].filter((f) => /^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|svg|heic|avif|bmp|tiff?)$/i.test(f.name));

// Pose des images sur la toile (ouverte au besoin), centrées sur p ou au milieu.
async function addImages(files, p = null) {
  const read = await Promise.all(files.map((f) => readImage(f).catch(() => null)));
  const ready = read.filter(Boolean);
  if (ready.length < files.length) toast('Image illisible : essaie en PNG ou en JPEG', 2400);
  if (!ready.length || mode !== 'draw') return;
  // Un tracé ou une frappe en cours se termine d'abord : il garde sa place dans l'historique.
  commitEditor();
  if (gesture) cancelGesture();
  showBoard(true);
  settleBoard();
  // Le mode souris a servi à attraper le fichier : on reprend l'outil pour annoter.
  if (state.tool === 'mouse') setState({ tool: lastDrawTool });
  const a = boardArea();
  const c = p && inArea(a, p) ? p : { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const items = ready.map(({ img, w, h }, i) => {
    const k = Math.min(board.zoom, (a.w * 0.8) / w, (a.h * 0.8) / h);
    const x = c.x + i * 24 - (w * k) / 2;
    const y = c.y + i * 24 - (h * k) / 2;
    const s = { id: newId(), tool: 'image', board: true, img, color: '#000000', size: 0, from: { x, y }, to: { x: x + w * k, y: y + h * k } };
    s.outline = outlineOf(s);
    return s;
  });
  pushHistory(strokes);
  strokes = strokes.concat(items);
  if (state.tool === 'select') setSelection(items.map((s) => s.id));
  commit();
}

// La fenêtre de choix s'ouvrirait sous le calque : il passe derrière le temps du choix.
let picking = false;
function endPicking() {
  if (!picking) return;
  picking = false;
  api.overlayBehind(false);
}

// --- Construction et événements ---
function buildBoard() {
  boardEl = $('#board');
  sheetEl = $('#board-sheet');
  boardCanvas = $('#board-canvas');
  boardCtx = boardCanvas.getContext('2d');
  boardBtn = $('#board-btn');
  boardBtn.innerHTML = ICONS.board;
  boardBtn.addEventListener('click', toggleBoard);
  const head = $('#board-head');
  dragBoard(head, '');
  head.addEventListener('dblclick', (e) => e.target.closest('button') || zoomBoard());
  for (const edge of ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se']) {
    const i = document.createElement('i');
    i.className = 'bedge';
    i.dataset.edge = edge;
    dragBoard(i, edge);
    boardEl.append(i);
  }

  const file = $('#board-file');
  const pick = () => {
    picking = true;
    api.overlayBehind(true);
    file.click(); // tout de suite : le moteur web l'exige dans le clic même
  };
  file.addEventListener('change', () => {
    endPicking();
    const files = imagesOf(file);
    file.value = ''; // pour pouvoir rechoisir la même image
    if (files.length) addImages(files);
  });
  file.addEventListener('cancel', endPicking);
  window.addEventListener('focus', endPicking);
  zoomLabel = button('bzoom', '100 %', `Revenir à 100 % (${MOD}0)`, () => zoomTo(1));
  darkBtn = button('tbtn', '', '', toggleBoardTheme);
  renderBoardTheme();
  $('#board-tools').append(
    button('tbtn', ICONS.minus, `Dézoomer (${MOD}−)`, () => stepZoom(-1)),
    zoomLabel,
    button('tbtn', ICONS.plus, `Zoomer (${MOD}+)`, () => stepZoom(1)),
    button('tbtn', ICONS.image, 'Ajouter une image', pick),
    button('tbtn', ICONS.focus, 'Recentrer la vue sur le contenu', centerBoard),
    darkBtn,
    button('tbtn', ICONS.x, 'Masquer la toile (B) : son contenu est gardé', () => showBoard(false))
  );

  // Le défilement en attente est reporté avant que quoi que ce soit lise les éléments.
  for (const ev of ['pointerdown', 'pointermove', 'keydown', 'dblclick', 'click']) window.addEventListener(ev, settleBoard, true);
  boardEl.addEventListener('wheel', wheelOnBoard, { passive: false });
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) window.addEventListener(ev, onPinch, { passive: false });
  window.addEventListener('resize', refitBoard);

  // Mode souris : la toile entière reprend les clics (voir bridge.js).
  boardEl.addEventListener('hotenter', () => {
    overBoard = true;
    if (state.tool === 'mouse') api.setPointerThrough(false);
  });
  boardEl.addEventListener('hotleave', () => {
    overBoard = false;
    if (state.tool === 'mouse' && !overBar) api.setPointerThrough(true);
  });

  // Glisser-déposer. Sans preventDefault, lâcher un fichier remplacerait la page.
  const dropping = (on) => sheetEl.classList.toggle('dropping', on);
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (mode !== 'draw') return;
    e.dataTransfer.dropEffect = 'copy';
    dropping(onBoard(point(e)));
  });
  window.addEventListener('dragleave', (e) => e.relatedTarget || dropping(false));
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dropping(false);
    if (mode !== 'draw') return;
    const files = imagesOf(e.dataTransfer);
    if (files.length) addImages(files, point(e));
    else toast('Ce n’est pas une image · pour une image du web : copie-la, puis <kbd>⌘V</kbd> ici', 2800);
  });
  document.addEventListener('paste', (e) => {
    if (mode !== 'draw' || edit) return;
    const files = imagesOf(e.clipboardData);
    if (!files.length) return;
    e.preventDefault();
    addImages(files, pointer);
  });
}
