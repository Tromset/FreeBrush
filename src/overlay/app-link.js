// Mode sticky dans n'importe quelle app : elle se comporte comme la toile. Le calque garde le
// dessin ; le cœur Rust (src-tauri/src/follow.rs) suit le contenu qui est dessous, par l'API
// Accessibilité de macOS, et dit de combien chaque dessin s'est déplacé.
//
// Un dessin suivi ainsi porte `pin.follow`. Comme les autres dessins accrochés, il est stocké à sa place actuelle à l'écran et décalé, historique compris.
//
// Ce fichier est chargé avant overlay.js et se sert de ses variables (strokes, windows…).
const follow = {
  ok: false, // accord Accessibilité donné
  asked: false,
  rev: 0,
  // dessin → { rev, home, seen, done, show, clip, failed } :
  //   home : centre à l'accroche, depuis le coin de la fenêtre ;
  //   seen : déplacement annoncé par le cœur ; done : celui déjà appliqué au dessin.
  items: new Map(),
  frame: 0,
};
const isFollowed = (s) => !!(s.pin && s.pin.follow);

const centerOf = (s) => {
  const b = bboxOf(s);
  return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
};
// Place du centre dans la fenêtre, défilement déduit : elle ne change que si on déplace le dessin.
function homeOf(s, done) {
  const c = centerOf(s);
  const at = pinAt.get(s.pin.wid) || winById.get(s.pin.wid) || { x: 0, y: 0 };
  return { x: c.x - at.x - done.x, y: c.y - at.y - done.y };
}

async function followReady() {
  if (!follow.ok) follow.ok = await api.followAccess(false).catch(() => false);
  return follow.ok;
}

// Première fois : macOS demande l'accord. Le calque laisse passer les clics le temps de
// répondre, puis tout ce qui est déjà dessiné s'accroche.
async function askFollow() {
  if (follow.asked) return;
  follow.asked = true;
  const tool = state.tool;
  if (mode === 'draw' && tool !== 'mouse') setState({ tool: 'mouse' }, { persist: false });
  hint(
    'Pour que les dessins suivent le défilement de tes apps : <b>Réglages Système → Confidentialité et sécurité → Accessibilité</b>, active <b class="notranslate">FreeBrush</b>',
    20000
  );
  await api.followAccess(true).catch(() => false);
  for (let i = 0; i < 180; i++) {
    if (await followReady()) {
      hintEl.classList.remove('show');
      if (mode === 'draw' && state.tool === 'mouse' && tool !== 'mouse') setState({ tool }, { persist: false });
      toast('C’est bon : tes dessins suivent maintenant tes apps', 2600);
      for (const s of strokes) if (s.pin && !onPage(s)) followStroke(s.id);
      primePage();
      return;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

// Accroche un dessin à ce qui est sous lui.
async function followStroke(id) {
  let s = strokes.find((o) => o.id === id);
  const win = s && s.pin && winById.get(s.pin.wid);
  if (!win) return;
  const zero = { x: 0, y: 0 };
  const item = { rev: ++follow.rev, home: homeOf(s, zero), seen: zero, done: zero, show: true, clip: null, failed: false };
  follow.items.set(id, item);
  if (!isFollowed(s)) mapPins((o) => (o.id === id && o.pin ? { ...o, pin: { ...o.pin, page: false, follow: true } } : o));
  const c = centerOf(s);
  const ok = await api.followAdd(id, item.rev, win.id, c.x, c.y).catch((err) => {
    console.error('[FreeBrush] Sticky : suivi impossible.', err);
    return false;
  });
  // Rien qui défile ici : le dessin suit la fenêtre, et c'est tout.
  if (follow.items.get(id) === item) item.failed = !ok;
}

// Après chaque action : un dessin copié ou déplacé s'accroche là où il est maintenant ; ceux
// qui ont disparu, même de l'historique, ne sont plus suivis.
function syncFollow() {
  if (!follow.items.size && !strokes.some(isFollowed)) return;
  for (const s of strokes) {
    if (!isFollowed(s) || isLifted(s.id)) continue;
    const item = follow.items.get(s.id);
    const home = item && homeOf(s, item.done);
    if (!item || Math.hypot(home.x - item.home.x, home.y - item.home.y) > 1.5) followStroke(s.id);
  }
  const alive = new Set();
  for (const list of [strokes, ...undoStack, ...redoStack]) for (const s of list) alive.add(s.id);
  if (edit && edit.orig) alive.add(edit.orig.id);
  const gone = [...follow.items.keys()].filter((id) => !alive.has(id));
  for (const id of gone) follow.items.delete(id);
  if (gone.length) api.followDrop(gone);
}

// Décalages annoncés, pas encore appliqués. Appelé par syncPins, hors de tout geste.
function applyFollow() {
  const due = new Map();
  for (const [id, item] of follow.items) {
    const dx = item.seen.x - item.done.x;
    const dy = item.seen.y - item.done.y;
    if (!dx && !dy) continue;
    due.set(id, { dx, dy });
    item.done = item.seen;
  }
  return due.size > 0 && shiftStrokes((s) => isFollowed(s) && due.get(s.id));
}

const followShown = (s) => {
  const item = follow.items.get(s.id);
  return !item || item.show;
};
// Découpe d'un dessin qui a défilé : il passe sous la barre d'outils de l'app, pas dessus.
const followClip = (s) => {
  const item = isFollowed(s) && follow.items.get(s.id);
  return item && item.clip && (item.done.x || item.done.y) ? item.clip : null;
};

window.freebrush.onFollow((moves) => {
  let changed = false;
  for (const m of moves) {
    const item = follow.items.get(m.id);
    if (!item || item.rev !== m.rev) continue;
    Object.assign(item, { seen: { x: m.x, y: m.y }, show: m.show, clip: m.clip });
    changed = true;
  }
  if (!changed || follow.frame) return;
  follow.frame = requestAnimationFrame(() => {
    follow.frame = 0;
    if (!syncPins()) {
      redraw();
      renderLive();
    }
  });
});
