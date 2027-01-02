// Mode sticky dans un navigateur : les dessins sont remis à la page elle-même.
//
// L'overlay garde la liste des dessins (sélection, gomme, annulation…), mais ne les peint
// plus : le module page-module.js, exécuté dans l'onglet par le cœur Rust, les pose dans le
// document. Ici, on compare ce que la page dit avoir à ce qu'elle devrait avoir, et on lui
// envoie la différence. En retour elle donne la place de chaque dessin, que l'overlay
// reprend pour que la sélection et la gomme tombent juste après un défilement.
//
// Ce fichier est chargé avant overlay.js et se sert de ses variables (strokes, windows…).
const LINK_SESSION = Math.random().toString(36).slice(2, 8);
const LINK_POLL_MS = 1200; // en mode dessin ; trois fois moins souvent en dehors
const LINK_MAX = 300000; // taille d'un envoi, en caractères
const link = {
  busy: false,
  again: new Set(), // fenêtres à resynchroniser dès que possible
  placed: new Map(), // dessin → { key, hash, x, y, doc, lost } : ce que la page a, et où
  keys: new Map(), // fenêtre → adresse de sa page
  wids: new Set(), // fenêtres dont la page a (ou a eu) des dessins
  prime: false, // module à poser dès que la liste des fenêtres arrive
  used: false, // des dessins sont peut-être encore dans des pages
  next: 0,
  hinted: new Set(),
  allowed: new Set(), // navigateurs que macOS laisse FreeBrush piloter
};

const pageId = (s) => `${LINK_SESSION}-${s.id}`;
const onPage = (s) => !!(s.pin && s.pin.page);
// Dessins que l'overlay peint lui-même le temps d'une retouche.
const isLifted = (id) => selected.has(id) || cutting.has(id) || !!(drag && drag.snap && drag.orig.id === id) || !!(edit && edit.orig && edit.orig.id === id);

// ---------------------------------------------------------------------------
// Rendu : drawStroke rejoué sur un faux contexte, qui note les appels
// ---------------------------------------------------------------------------
const OP_SHORT = { moveTo: 'M', lineTo: 'L', quadraticCurveTo: 'Q', beginPath: 'B', stroke: 'S' };
function recorder() {
  const ops = [];
  const num = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
  const ctx = {};
  for (const name of [
    'beginPath', 'closePath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'arcTo', 'rect', 'fill', 'stroke',
    'fillRect', 'fillText', 'strokeText', 'translate', 'setLineDash',
  ]) {
    ctx[name] = (...args) => void ops.push([OP_SHORT[name] || name, ...args.map(num)]);
  }
  // Angles : gardés entiers, un arrondi se verrait.
  for (const name of ['arc', 'ellipse', 'rotate']) ctx[name] = (...args) => void ops.push([name, ...args]);
  ctx.roundRect = roundRectPath;
  let alpha = 1;
  const alphas = [];
  ctx.save = () => (alphas.push(alpha), void ops.push(['save']));
  ctx.restore = () => ((alpha = alphas.pop() ?? 1), void ops.push(['restore']));
  Object.defineProperty(ctx, 'globalAlpha', { get: () => alpha, set: (v) => ops.push(['=globalAlpha', (alpha = v)]) });
  for (const k of ['lineCap', 'lineJoin', 'strokeStyle', 'fillStyle', 'lineWidth', 'font', 'textBaseline', 'globalCompositeOperation']) {
    Object.defineProperty(ctx, k, { set: (v) => ops.push([`=${k}`, num(v)]), get: () => undefined });
  }
  return { ctx, ops };
}

const payloads = new WeakMap();
function payloadOf(s) {
  let d = payloads.get(s);
  if (d) return d;
  const b = bboxOf(s);
  // La pointe d'une flèche, l'épaisseur et le contour d'un texte dépassent du cadre.
  const pad = Math.ceil(s.tool === 'text' ? s.size * 0.4 + 8 : Math.max(14, s.size * 3.2) + s.size + 4);
  const { ctx, ops } = recorder();
  drawStroke(ctx, { ...translated(s, pad - b.x0, pad - b.y0), opacity: 1 });
  const json = JSON.stringify(ops);
  let h = 2166136261;
  for (let i = 0; i < json.length; i++) h = Math.imul(h ^ json.charCodeAt(i), 16777619);
  const alpha = opacityOf(s);
  d = { ops, pad, alpha, w: b.x1 - b.x0, h: b.y1 - b.y0, hash: `${(h >>> 0).toString(36)}.${alpha}`, size: json.length };
  payloads.set(s, d);
  return d;
}

// Coin du dessin, depuis le coin de sa fenêtre (là où ses dessins ont été recalés).
function relOf(s) {
  const b = bboxOf(s);
  const at = pinAt.get(s.pin.wid) || winById.get(s.pin.wid) || { x: 0, y: 0 };
  return { x: b.x0 - at.x, y: b.y0 - at.y };
}
const near = (p, q) => Math.abs(p.x - q.x) <= 0.6 && Math.abs(p.y - q.y) <= 0.6;

// Visible (et saisissable) : sa page est à l'écran.
function pageShown(s) {
  const p = link.placed.get(s.id);
  if (!p) return true; // pas encore remis à la page
  return !p.lost && link.keys.get(s.pin.wid) === p.key;
}
// La page le montre déjà tel quel : l'overlay n'a rien à peindre.
function paintedByPage(s) {
  const p = link.placed.get(s.id);
  return !!p && !isLifted(s.id) && p.hash === payloadOf(s).hash && near(p, relOf(s));
}

// ---------------------------------------------------------------------------
// Synchronisation
// ---------------------------------------------------------------------------
function requestPageSync(wid) {
  if (wid !== undefined) link.again.add(wid);
  else {
    for (const s of strokes) if (onPage(s)) link.again.add(s.pin.wid);
    for (const w of link.wids) link.again.add(w);
  }
  if (!link.busy) runPageSync();
}

async function runPageSync() {
  if (link.busy) return;
  link.busy = true;
  try {
    await null; // plusieurs demandes d'affilée n'en font qu'une
    for (let turn = 0; link.again.size && turn < 12; turn++) {
      const wid = link.again.values().next().value;
      link.again.delete(wid);
      await syncPage(wid);
    }
  } catch (err) {
    console.error('[FreeBrush] Sticky : page non synchronisée.', err);
  } finally {
    link.busy = false;
  }
}

async function syncPage(wid) {
  const win = winById.get(wid);
  if (!win || !win.browser || !link.allowed.has(win.bundle)) return;
  // Geste en cours : on retire seulement de la page ce qu'il efface ou déplace.
  const busy = stickyBusy();
  if (!busy) syncPins();
  const items = strokes.filter((s) => onPage(s) && s.pin.wid === wid);
  const known = link.keys.get(wid);
  const alive = new Set(strokes.map((s) => s.id));
  for (const [id, p] of link.placed) if (!alive.has(id) && !isLifted(id)) p.lost = true;

  const put = [];
  const sent = new Map();
  let size = 0;
  if (!busy) {
    for (const s of items) {
      const p = link.placed.get(s.id);
      if (p && p.key !== known) continue;
      const at = relOf(s);
      const d = payloadOf(s);
      if (p && !p.lost && p.hash === d.hash && near(p, at)) continue;
      if (size && size + d.size > LINK_MAX) {
        link.again.add(wid);
        break;
      }
      size += d.size;
      const { size: _, ...draw } = d;
      put.push({
        id: pageId(s), key: p ? p.key : null, ...draw, ...at,
        ...(p && !p.lost && { dx: at.x - p.x, dy: at.y - p.y }),
        ...(p && p.lost && p.doc && { doc: p.doc }),
      });
      sent.set(s.id, at);
    }
  }
  const lifted = strokes.filter((s) => isLifted(s.id)).map(pageId);
  if (edit && edit.orig) lifted.push(pageId(edit.orig));
  const want = strokes.filter(onPage).map(pageId);
  if (edit && edit.orig) want.push(pageId(edit.orig));
  const request = {
    win: { w: win.w, h: win.h },
    scale: window.devicePixelRatio || 1,
    chromium: win.browser.chromium,
    sidebar: win.browser.sidebar,
    want, lift: lifted, put,
  };
  if (put.length) {
    link.used = true;
    link.wids.add(wid);
  }
  const res = await api.pageRun(win.bundle, [win.sx, win.sy, win.w, win.h], `(${window.FB_PAGE})(${JSON.stringify(request)})`, !put.length);
  if (res.error) return pageFailed(win, res, new Set(sent.keys()));

  // Un geste commencé pendant l'échange garde ses repères : le décalage attendra.
  const hold = stickyBusy();
  let changed = link.keys.get(wid) !== res.key;
  link.keys.set(wid, res.key);
  const got = new Map(res.items.map((i) => [i.id, i]));
  const deltas = new Map();
  for (const s of strokes) {
    if (!onPage(s) || s.pin.wid !== wid) continue;
    const i = got.get(pageId(s));
    const p = link.placed.get(s.id);
    if (!i) {
      // Page rechargée : le dessin n'y est plus, on le remet à la même place du document.
      if (p && p.key === res.key && !p.lost) {
        p.lost = true;
        changed = true;
        link.again.add(wid);
      }
      continue;
    }
    const from = sent.get(s.id) || (p && !p.lost ? p : null);
    const pos = hold && from ? from : i;
    if (from && !near(from, pos)) deltas.set(s.id, { dx: pos.x - from.x, dy: pos.y - from.y });
    if (!p || p.lost || p.hash !== i.hash) changed = true;
    link.placed.set(s.id, { key: res.key, hash: i.hash, x: pos.x, y: pos.y, doc: i.doc, lost: false });
  }
  if (deltas.size) changed = shiftStrokes((s) => deltas.get(s.id)) || changed;
  const outside = new Set(res.out);
  if (outside.size) unpage((s) => outside.has(pageId(s)));
  if (!res.items.length && !items.length) link.wids.delete(wid);
  // Tout effacé pendant l'échange : ce qu'on vient d'envoyer doit partir aussi.
  if (put.length && !strokes.some(onPage)) clearPages();
  if (changed) {
    redraw();
    renderLive();
  }
}

// La page n'a pas pu être modifiée : ces dessins restent sur l'overlay, accrochés à la fenêtre.
function unpage(match) {
  mapPins((s) => (onPage(s) && match(s) ? { ...s, pin: { ...s.pin, page: false, follow: follow.ok } } : s));
  if (follow.ok) syncFollow(); // le suivi par l'Accessibilité prend le relais
  redraw();
  renderLive();
  pickTracked();
}

function pageFailed(win, res, ids) {
  if (res.error === 'window') {
    // Fenêtre en train de bouger ou de changer de taille : la prochaine fois.
    if (ids.size) setTimeout(() => requestPageSync(win.id), 300);
    return;
  }
  const blocked = res.error === 'js-off' || res.error === 'denied';
  console.warn(`[FreeBrush] Sticky : page de ${win.app} non modifiable (${res.error}) ${res.message || ''}`);
  // Ce que la page a déjà y reste ; le reste revient à l'overlay.
  const waiting = (id) => !link.placed.has(id) || link.placed.get(id).lost;
  unpage((s) => ids.has(s.id) || (blocked && s.pin.wid === win.id && waiting(s.id)));
  if (res.error === 'denied') {
    link.allowed.delete(win.bundle);
    accessAsked.delete(win.bundle);
  }
  if (blocked && !follow.ok) pageHint(win, res.error);
}

function pageHint(win, why) {
  const id = `${win.bundle} ${why}`;
  if (mode !== 'draw' || link.hinted.has(id)) return;
  link.hinted.add(id);
  const name = `<span class="notranslate">${escapeHtml(win.app)}</span>`;
  const how =
    why === 'denied'
      ? `Pour coller les dessins dans la page : <b>Réglages Système → Confidentialité → Automatisation → FreeBrush</b>, coche ${name}`
      : win.browser.chromium
        ? `Pour coller les dessins dans la page : menu de ${name}, <b>Afficher → Options pour les développeurs → Autoriser JavaScript dans les événements Apple</b> (une seule fois)`
        : `Pour coller les dessins dans la page : <b>Safari → Réglages → Développeur → Autoriser JavaScript dans les événements Apple</b> (une seule fois)`;
  hint(how, 12000);
}

// Premier dessin (ou activation de sticky) sur un navigateur : macOS demande si FreeBrush
// peut le piloter. L'overlay laisse passer les clics le temps de répondre.
const accessAsked = new Map();
function pageAccess(win) {
  let p = accessAsked.get(win.bundle);
  if (!p) {
    p = (async () => {
      let access = await api.pageAccess(win.bundle, false);
      if (access !== 'ask') return access;
      const tool = state.tool;
      if (mode === 'draw' && tool !== 'mouse') setState({ tool: 'mouse' }, { persist: false });
      hint(`Accepte la demande de macOS : FreeBrush pose alors les dessins dans la page de <b class="notranslate">${escapeHtml(win.app)}</b>`, 60000);
      access = await api.pageAccess(win.bundle, true);
      hintEl.classList.remove('show');
      if (mode === 'draw' && state.tool === 'mouse' && tool !== 'mouse') setState({ tool }, { persist: false });
      return access;
    })();
    accessAsked.set(win.bundle, p);
    // Un refus peut être levé dans les Réglages : on redemandera au dessin suivant.
    p.then(
      (a) => (a === 'ok' ? link.allowed.add(win.bundle) : accessAsked.delete(win.bundle)),
      () => accessAsked.delete(win.bundle)
    );
  }
  return p;
}

// Remet un dessin accroché à la page de son navigateur.
async function adoptByPage(id, win) {
  const access = await pageAccess(win);
  const failed = (s) => s.id === id;
  if (access !== 'ok') {
    unpage(failed);
    if (access === 'denied') pageHint(win, 'denied');
    return;
  }
  requestPageSync(win.id);
}

// À l'activation de sticky : le module entre tout de suite dans la page au premier plan,
// et il a le temps d'apprendre où elle se trouve avant le premier dessin.
async function primePage() {
  if (!settings.sticky || mode !== 'draw') return;
  link.prime = !windows.length;
  if (!(await followReady())) return void askFollow();
  const at = pointer.x >= 0 ? pointer : { x: W / 2, y: H / 2 };
  const hit = await api.stickyHit(at.x, at.y).catch(() => null);
  const win = (hit && winById.get(hit.id)) || windowAt(at);
  if (!win) return;
  api.followWake(win.id);
  if (!win.browser || (await api.pageAccess(win.bundle, false)) !== 'ok') return;
  link.allowed.add(win.bundle);
  requestPageSync(win.id);
}

// Molette sur l'overlay. macOS lui laisse le premier cran d'une souris et, sur un trackpad,
// le geste entier, même une fois qu'il laisse passer les clics : la page n'en voit rien.
// Tout ce que l'overlay reçoit est donc rendu à la page par son module.
const wheelDue = { win: null, x: 0, y: 0, dx: 0, dy: 0, frame: 0 };
function wheelToPage(e) {
  const at = { x: e.clientX, y: e.clientY };
  const win = windowAt(at);
  if (!win || !win.browser || !link.allowed.has(win.bundle)) return;
  if (wheelDue.win !== win.id) Object.assign(wheelDue, { win: win.id, dx: 0, dy: 0 });
  wheelDue.x = at.x - win.x;
  wheelDue.y = at.y - win.y;
  wheelDue.dx += e.deltaX;
  wheelDue.dy += e.deltaY;
  if (!wheelDue.frame) wheelDue.frame = requestAnimationFrame(flushWheel);
}
function flushWheel() {
  wheelDue.frame = 0;
  const win = winById.get(wheelDue.win);
  const { x, y, dx, dy } = wheelDue;
  wheelDue.dx = wheelDue.dy = 0;
  if (!win || (!dx && !dy)) return;
  const request = {
    win: { w: win.w, h: win.h },
    scale: window.devicePixelRatio || 1,
    chromium: win.browser.chromium,
    sidebar: win.browser.sidebar,
    frame: [win.sx, win.sy],
    at: [x, y],
    by: [dx, dy],
  };
  // Rang de la fenêtre parmi celles du navigateur, de l'avant vers l'arrière.
  const index = windows.filter((w) => w.bundle === win.bundle).indexOf(win) + 1;
  api.pageSend(win.bundle, index, `window.__freebrushPage&&window.__freebrushPage.scroll&&window.__freebrushPage.scroll(${JSON.stringify(request)});''`);
}

// Suivi régulier : défilement, onglet changé, page rechargée.
function pollPages() {
  if (Date.now() < link.next || link.busy) return;
  link.next = Date.now() + LINK_POLL_MS * (mode === 'draw' ? 1 : 3);
  requestPageSync();
}

// Plus aucun dessin : on nettoie aussi les onglets qui ne sont pas au premier plan.
function clearPages() {
  for (const p of link.placed.values()) p.lost = true;
  if (!link.used) return;
  link.used = false;
  link.wids.clear();
  api.pageClear();
}
