// ---------------------------------------------------------------------------
// Dernière version : numéro, taille et date, lus en direct dans les Releases du dépôt.
// Le téléchargement, lui, passe toujours par /telecharger et marche sans ce script.
// ---------------------------------------------------------------------------
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const I18N = window.FB_I18N;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const release = fetch('https://api.github.com/repos/Tromset/FreeBrush/releases/latest', {
  headers: { Accept: 'application/vnd.github+json' },
})
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`GitHub ${r.status}`))))
  .then((release) => I18N.ready.then(() => release))
  .then((release) => {
    const dmg = release.assets.find((a) => a.name.endsWith('-universal.dmg'));
    if (!dmg) return;
    const version = release.tag_name.replace(/^v/, '');
    const size = (dmg.size / 1e6).toLocaleString(I18N.locale, { maximumFractionDigits: 1 });
    const date = new Date(release.published_at).toLocaleDateString(I18N.locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    for (const el of $$('[data-release="label"]')) el.textContent = I18N.t('Télécharger FreeBrush {v}', { v: version });
    if (!reduced) for (const el of $$('[data-release]')) el.animate([{ opacity: 0.2 }, { opacity: 1 }], 300);
    $('[data-release="meta"]').textContent = I18N.t(
      'Gratuit, {size} Mo, publiée le {date}. macOS 12 et plus, Apple Silicon et Intel.',
      { size, date }
    );
  })
  .catch((err) => console.warn('Dernière version introuvable :', err));

// Appelle fn(visible) à chaque entrée et sortie d'écran.
function watch(el, threshold, fn) {
  new IntersectionObserver((es) => fn(es[es.length - 1].isIntersecting), { threshold }).observe(el);
}

// ---------------------------------------------------------------------------
// Entrées : chaque bloc sous l'accueil apparaît une fois, en arrivant à l'écran.
// ---------------------------------------------------------------------------
if (!reduced) {
  const io = new IntersectionObserver(
    (es) => {
      for (const { isIntersecting, target } of es) {
        if (!isIntersecting) continue;
        io.unobserve(target);
        target.classList.replace('wait', 'in');
      }
    },
    { rootMargin: '0px 0px -8% 0px' },
  );
  for (const n of $$('.head > *, .key, .dmg, .how h2, .steps li, .how details, .say > *, .page, .end h2')) {
    n.classList.add('wait');
    io.observe(n);
  }
  $$('.key').forEach((k, i) => k.style.setProperty('--i', i));
}
$$('.pots [data-color]').forEach((b, i) => b.style.setProperty('--i', i));

// ---------------------------------------------------------------------------
// Petits gestes : téléchargement, dépliants, copie
// ---------------------------------------------------------------------------
// Montre la coche, puis revient.
function showDone(node, ms, after) {
  clearTimeout(node.timer);
  node.classList.add('done');
  node.timer = setTimeout(() => {
    node.classList.remove('done');
    after?.();
  }, ms);
}

for (const b of $$('.download')) {
  b.addEventListener('click', () => showDone(b, 2600));
  if (reduced || !window.matchMedia('(hover: hover)').matches) continue;
  // La place du bouton est lue à l'entrée : ensuite, il bouge avec le curseur.
  let box = null;
  b.addEventListener('pointerenter', () => (box = b.getBoundingClientRect()));
  b.addEventListener('pointermove', (e) => {
    if (!box) return;
    const pull = (v, size) => `${Math.max(-1, Math.min(1, (v / size) * 2)) * 5}px`;
    b.style.setProperty('--mx', pull(e.clientX - box.left - box.width / 2, box.width));
    b.style.setProperty('--my', pull(e.clientY - box.top - box.height / 2, box.height));
  });
}

// Dépliants : la hauteur suit, et un second clic repart de là où elle en est.
if (!reduced) {
  for (const d of $$('details')) {
    const summary = d.querySelector('summary');
    let anim = null;
    summary.addEventListener('click', (e) => {
      e.preventDefault();
      const from = d.offsetHeight;
      const opening = !d.open || d.classList.contains('closing');
      anim?.cancel();
      d.open = true;
      d.classList.toggle('closing', !opening);
      d.style.overflow = 'hidden';
      const to = opening ? d.offsetHeight : summary.offsetHeight + d.offsetHeight - d.clientHeight;
      const a = (anim = d.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }));
      a.onfinish = () => {
        d.open = opening;
        d.classList.remove('closing');
        d.style.overflow = '';
      };
    });
  }
}

if (navigator.clipboard) {
  const copy = $('#copy');
  const label = copy.querySelector('span');
  copy.hidden = false;
  copy.addEventListener('click', () =>
    navigator.clipboard.writeText($('#cmd').textContent).then(
      () => {
        label.textContent = 'Copié';
        showDone(copy, 2000, () => (label.textContent = 'Copier'));
      },
      (err) => console.warn('Copie refusée :', err),
    ),
  );
}

// ---------------------------------------------------------------------------
// Peinture : le trait d'ouverture, puis la page est à la personne (paint.js).
// ---------------------------------------------------------------------------
const hero = $('#hero');
const paint = window.FB_PAINT?.mount({ canvas: $('#hero-paint'), host: hero, reduced });

// Souligne « ton écran », fait une boucle à droite du titre et sort de la page.
function heroStroke(instant) {
  const box = hero.getBoundingClientRect();
  const m = $('#mark').getBoundingClientRect();
  const line = document.createRange();
  line.selectNodeContents($('h1').firstChild);
  const W = box.width;
  const x = m.left - box.left;
  const right = x + m.width;
  const fs = parseFloat(getComputedStyle($('h1')).fontSize);
  const y = m.bottom - box.top + fs * 0.12;
  const size = fs * 0.32;
  const points = [
    { x: x - fs * 0.02, y: y + fs * 0.04, p: 0.85 },
    { x: x + m.width * 0.35, y: y - fs * 0.01, p: 1 },
    { x: x + m.width * 0.7, y: y + fs * 0.04, p: 1 },
  ];
  // La plus grande boucle qui tient entre le titre, le menu et le bord.
  const left = line.getBoundingClientRect().right - box.left + size * 0.75;
  const top = $('header').getBoundingClientRect().bottom - box.top + size * 0.6;
  const R = Math.min((W - left - size * 0.9) / 2, (y - top) / 2);
  const loops = R > size * 1.25;
  if (loops) {
    const cx = (left + W - size * 0.9) / 2;
    const cy = y - R;
    if (cx - R * 0.5 - right > size) points.push({ x: (right + cx) / 2, y: y + fs * 0.03, p: 1 });
    for (let a = 0; a <= 360; a += 30) {
      const t = (a * Math.PI) / 180;
      points.push({ x: cx + R * Math.sin(t), y: cy + R * Math.cos(t) + (a / 360) * size * 0.35, p: 1 + 0.08 * Math.sin(t * 2) });
    }
    points.push({ x: cx + R * 0.9, y: y + size * 0.75, p: 1 }, { x: W + size * 1.5, y: y + size * 0.5, p: 0.9 });
  } else {
    points.push({ x: right, y: y - fs * 0.02, p: 0.8 });
  }
  paint.stroke(points, { color: '#2563eb', size, duration: instant ? 0 : loops ? 2300 : 1100, delay: 250, seed: 7 });
}

if (paint) {
  const root = document.documentElement;
  let wiped = false;
  let spot = null;
  const start = (instant) => {
    const m = $('#mark').getBoundingClientRect();
    spot = m.top - hero.getBoundingClientRect().top;
    if (!wiped) heroStroke(instant);
  };
  root.classList.add('has-paint');
  paint.onresize = () => start(true);
  paint.onlost = (lost) => root.classList.toggle('has-paint', !lost);
  // Le numéro de version peut allonger le texte : on lui laisse une chance d'arriver avant le trait.
  Promise.all([I18N.ready, document.fonts.ready, Promise.race([release, new Promise((r) => setTimeout(r, 600))])]).then(() => {
    start(reduced);
    // Le titre a bougé sans que la largeur change : le trait le suit.
    let timer = 0;
    const follow = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const y = $('#mark').getBoundingClientRect().top - hero.getBoundingClientRect().top;
        if (Math.abs(y - spot) > 1) paint.refit();
      }, 240);
    };
    const ro = new ResizeObserver(follow);
    ro.observe(hero);
    ro.observe($('.pitch'));
  });
  if (window.matchMedia('(any-pointer: fine)').matches) {
    hero.classList.add('can-paint');
    $('#pots').hidden = false;
    for (const b of $$('.pots [data-color]')) {
      b.style.setProperty('--c', b.dataset.color);
      b.addEventListener('click', () => {
        paint.color = b.dataset.color;
        for (const o of $$('.pots [data-color]')) o.setAttribute('aria-pressed', String(o === b));
      });
    }
    $('#wipe').addEventListener('click', () => {
      wiped = true;
      paint.clear({ animate: !reduced });
    });
  }
}

// Fin de page : un coup de peinture blanche sous le titre, quand on y arrive.
let endPaint = null;
watch($('#end'), 0.35, (visible) => {
  if (!visible || endPaint || !window.FB_PAINT) return;
  endPaint = window.FB_PAINT.mount({ canvas: $('#end-paint'), host: $('#end'), reduced });
  if (!endPaint) return;
  endPaint.color = '#ffffff';
  const stroke = (instant) => {
    const box = $('#end').getBoundingClientRect();
    const h = $('#end h2').getBoundingClientRect();
    const b = $('#end .download').getBoundingClientRect();
    const top = h.bottom - box.top;
    const gap = b.top - h.bottom;
    const w = Math.min(h.width * 0.92, box.width * 0.86);
    const x = (box.width - w) / 2;
    const points = [
      { x, y: top + gap * 0.42, p: 0.8 },
      { x: x + w * 0.25, y: top + gap * 0.32, p: 1 },
      { x: x + w * 0.6, y: top + gap * 0.52, p: 1.05 },
      { x: x + w, y: top + gap * 0.36, p: 0.8 },
    ];
    endPaint.stroke(points, { color: '#ffffff', size: gap * 0.42, duration: instant ? 0 : 1200, delay: 100, seed: 21 });
  };
  stroke(reduced);
  endPaint.onresize = () => stroke(true);
  if (window.matchMedia('(any-pointer: fine)').matches) $('#end').classList.add('can-paint');
});

// ---------------------------------------------------------------------------
// Clavier : chaque touche rejoue son outil sur la feuille.
// ---------------------------------------------------------------------------
const NS = 'http://www.w3.org/2000/svg';
const ink = $('#ink');
const BLUE = '#2563eb';
const RED = '#dc2626';
const ORANGE = '#d97706';
const GREEN = '#2f7d5b';
const OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
let running = [];

function el(name, attrs, parent = ink) {
  const n = document.createElementNS(NS, name);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  parent.appendChild(n);
  return n;
}
// Sans animation, on saute directement à l'état final.
function move(node, frames, options) {
  const a = node.animate(frames, { fill: 'both', easing: OUT, ...options });
  if (reduced) a.finish();
  running.push(a);
  return a;
}
function trace(d, color, delay = 0, duration = 700, width = 9, parent = ink) {
  const p = el('path', { d, stroke: color, 'stroke-width': width }, parent);
  const n = p.getTotalLength() + 1;
  p.style.strokeDasharray = n;
  // L'opacité cache le point que les bouts ronds laissent avant le départ.
  move(p, [{ opacity: 0 }, { opacity: 1 }], { delay, duration: 1 });
  move(p, [{ strokeDashoffset: n }, { strokeDashoffset: 0 }], { delay, duration, easing: 'cubic-bezier(0.5, 0, 0.2, 1)' });
  return p;
}
function letters(text, x, y, size, color, delay) {
  const t = el('text', { x, y, fill: color, stroke: 'none', 'font-size': size, 'font-weight': 700, 'text-anchor': 'middle' });
  t.style.fontFamily = 'var(--display)';
  [...text].forEach((c, i) => {
    const s = el('tspan', {}, t);
    s.textContent = c;
    move(s, [{ fillOpacity: 0 }, { fillOpacity: 1 }], { delay: delay + i * 55, duration: 1 });
  });
  return t;
}

const WAVE = 'M60 205C130 190 215 130 205 80s-75-20-60 60 95 95 150 20 75-130 40-130-40 175 40 170 95-175 60-175-35 165 40 165 95-165 60-165-30 150 45 150 95-140 60-140-20 120 50 118 90-50 140-95';
const TOOLS = {
  p: {
    name: 'Stylo',
    text: 'Le trait suit ta main, et la pression de ta tablette.',
    play: () => trace(WAVE, BLUE, 0, 1700, 12, el('g', { transform: 'translate(18 22) scale(1.12)' })),
  },
  f: {
    name: 'Formes',
    text: 'Ligne, flèche, rectangle, ellipse, triangle, losange, étoile. Trait plein, en tirets ou en pointillés.',
    play: () => {
      trace('M55 90h150a14 14 0 0 1 14 14v100a14 14 0 0 1-14 14H55a14 14 0 0 1-14-14V104a14 14 0 0 1 14-14z', BLUE, 0);
      trace('M420 154a78 66 0 1 1-156 0a78 66 0 1 1 156 0z', RED, 160);
      trace('M540 84 625 220H455z', ORANGE, 320);
      trace('M740 66l26 56 61 7-45 42 12 61-54-30-54 30 12-61-45-42 61-7z', GREEN, 480);
      trace('M868 214 962 98M962 98l-44 8M962 98l2 45', BLUE, 640);
    },
  },
  t: {
    name: 'Texte',
    text: 'Clique, tape, change de police et de taille.',
    play: () => letters(I18N.t('Rends-le pour lundi !'), 500, 178, 92, RED, 100),
  },
  s: {
    name: 'Sticky',
    text: 'Le dessin colle à la page : fais défiler ou déplace la fenêtre, il suit.',
    play: () => {
      const g = el('g', {});
      const line = { stroke: 'currentColor', 'stroke-opacity': 0.45, 'stroke-width': 3 };
      el('rect', { x: 130, y: 30, width: 380, height: 240, rx: 14, ...line }, g);
      el('path', { d: 'M130 72h380', ...line }, g);
      for (const [i, c] of ['#ff5f57', '#febc2e', '#28c840'].entries()) el('circle', { cx: 154 + i * 20, cy: 51, r: 6, fill: c }, g);
      el('path', { d: 'M165 112h200M165 142h150M165 172h180M165 202h110', ...line, 'stroke-width': 8, 'stroke-opacity': 0.2 }, g);
      trace('M330 172a92 42 0 1 1-184-2a92 40 0 1 1 188-8', RED, 150, 700, 8, g);
      trace('M462 226C440 200 410 180 356 174M382 160l-28 13 22 22', RED, 750, 450, 8, g);
      move(g, [{ transform: 'none' }, { transform: 'translate(360px, 0)' }], { delay: 1350, duration: 1300, easing: 'cubic-bezier(0.65, 0, 0.2, 1)' });
    },
  },
  e: {
    name: 'Gomme',
    text: 'Un trait entier d’un coup, ou seulement là où elle passe.',
    play: () => {
      const cols = [BLUE, RED, ORANGE, GREEN, BLUE, RED];
      // À gauche, chaque trait part en entier ; à droite, la gomme perce son chemin.
      const mask = el('mask', { id: 'rub', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 1000, height: 300 });
      el('rect', { width: 1000, height: 300, fill: '#fff' }, mask);
      const path = el('rect', { x: 530, y: 120, width: 430, height: 60, rx: 30, fill: '#000' }, mask);
      const part = el('g', { mask: 'url(#rub)' });
      const traits = cols.map((c, i) => {
        const x = 110 + i * 150;
        return trace(`M${x} 230C${x + 10} 170 ${x + 20} 120 ${x + 60} 70`, c, i * 60, 350, 12, i < 3 ? ink : part);
      });
      const ring = el('circle', { cx: 0, cy: 150, r: 30, stroke: 'currentColor', 'stroke-width': 3 });
      move(ring, [{ transform: 'translateX(20px)', opacity: 0 }, { transform: 'translateX(60px)', opacity: 1, offset: 0.08 }, { transform: 'translateX(930px)', opacity: 1, offset: 0.94 }, { transform: 'translateX(950px)', opacity: 0 }], { delay: 900, duration: 1500, easing: 'linear' });
      path.style.transformOrigin = '530px 150px';
      move(path, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { delay: 1660, duration: 660, easing: 'linear' });
      traits.slice(0, 3).forEach((t, i) => {
        t.style.transformBox = 'fill-box';
        t.style.transformOrigin = 'center';
        move(t, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.86)' }], { delay: 1060 + i * 220, duration: 220 });
      });
    },
  },
  b: {
    name: 'Toile',
    text: 'Une feuille claire ou sombre, avec tes images. Elle défile et zoome sans fin.',
    play: () => {
      const line = { stroke: 'currentColor', 'stroke-opacity': 0.45, 'stroke-width': 3 };
      const clip = el('clipPath', { id: 'leaf' });
      el('rect', { x: 180, y: 66, width: 640, height: 208 }, clip);
      const board = el('g', {});
      el('rect', { x: 180, y: 24, width: 640, height: 250, rx: 14, ...line }, board);
      el('path', { d: 'M180 66h640', ...line }, board);
      el('path', { d: 'M748 45h20M784 35l20 20M804 35l-20 20', ...line }, board);
      const view = el('g', {}, el('g', { 'clip-path': 'url(#leaf)' }, board));
      const photo = el('g', {}, view);
      el('rect', { x: 260, y: 104, width: 210, height: 136, rx: 8, fill: '#8db9ff' }, photo);
      el('path', { d: 'M260 232l58-62 36 34 44-58 72 80v6a8 8 0 0 1-8 8H268a8 8 0 0 1-8-8z', fill: '#1c2a48' }, photo);
      el('circle', { cx: 430, cy: 138, r: 13, fill: '#fff' }, photo);
      board.style.transformBox = photo.style.transformBox = 'fill-box';
      board.style.transformOrigin = photo.style.transformOrigin = 'center';
      move(board, [{ opacity: 0, transform: 'translateY(16px) scale(0.95)' }, { opacity: 1, transform: 'none' }], { duration: 450 });
      move(photo, [{ opacity: 0, transform: 'scale(0.8)' }, { opacity: 1, transform: 'none' }], { delay: 420, duration: 420 });
      trace('M640 120C580 104 520 108 478 128M500 108l-24 21 31 8', RED, 900, 600, 8, view);
      move(view, [{ transform: 'none' }, { transform: 'translate(-70px, 24px)', offset: 0.45 }, { transform: 'translate(90px, -14px)' }], { delay: 1650, duration: 1700, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' });
    },
  },
  k: {
    name: 'Couleurs',
    text: 'Huit couleurs sous les touches 1 à 8, une roue, et une pipette pour tout l’écran.',
    play: () => {
      ['#2563eb', '#8db9ff', '#dc2626', '#d97706', '#2f7d5b', '#da5893', '#0f0f0f', '#fbfbfb'].forEach((c, i) => {
        const o = el('circle', { cx: 115 + i * 110, cy: 150, r: 42, fill: c, stroke: 'currentColor', 'stroke-opacity': i > 5 ? 0.35 : 0, 'stroke-width': 2 });
        o.style.transformBox = 'fill-box';
        o.style.transformOrigin = 'center';
        move(o, [{ transform: 'translateY(70px) scale(0)' }, { transform: 'none' }], { delay: i * 60, duration: 750, easing: 'cubic-bezier(0.2, 1.5, 0.4, 1)' });
      });
    },
  },
};

let current = 'p';
function playTool(k) {
  running.forEach((a) => a.cancel());
  running = [];
  ink.textContent = '';
  const { name, text, play } = TOOLS[k];
  const b = document.createElement('b');
  b.textContent = name;
  $('#tool').replaceChildren(b, ` ${text}`);
  // Le texte arrive du côté de la touche choisie.
  const order = Object.keys(TOOLS);
  const side = Math.sign(order.indexOf(k) - order.indexOf(current));
  current = k;
  keysStarted = true;
  if (!reduced && side) {
    $('#tool').animate([{ opacity: 0, transform: `translateX(${side * 16}px)` }, { opacity: 1, transform: 'none' }], { duration: 280, easing: OUT });
  }
  for (const key of $$('.key')) key.setAttribute('aria-pressed', String(key.dataset.key === k));
  play();
}

let keysVisible = false;
let keysStarted = false;
watch($('#sheet'), 0.5, (visible) => {
  if (visible && !keysStarted) {
    keysStarted = true;
    playTool('p');
  }
});
watch($('#board'), 0.5, (visible) => (keysVisible = visible));
for (const b of $$('.key')) b.addEventListener('click', () => playTool(b.dataset.key));

const keyOf = (e) => $(`.key[data-key="${CSS.escape(e.key.toLowerCase())}"]`);
document.addEventListener('keydown', (e) => {
  if (!keysVisible || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  // La démo garde ses propres raccourcis ; elle rend le focus en sortant de l'écran.
  if (e.target.closest?.('#demo, input, textarea, [contenteditable]')) return;
  const b = keyOf(e);
  if (!b) return;
  b.classList.add('down');
  playTool(b.dataset.key);
});
document.addEventListener('keyup', (e) => keyOf(e)?.classList.remove('down'));
window.addEventListener('blur', () => $$('.key.down').forEach((k) => k.classList.remove('down')));

// ---------------------------------------------------------------------------
// Toile : claire ou sombre d'un clic, et un raccourci vers sa scène dans la démo.
// ---------------------------------------------------------------------------
const lamp = $('#lamp');
function setLamp(dark) {
  $('#page').classList.toggle('dark', dark);
  lamp.setAttribute('aria-pressed', String(dark));
  lamp.title = dark ? 'Toile claire' : 'Toile sombre';
}
let lampUsed = false;
lamp.addEventListener('click', () => {
  lampUsed = true;
  setLamp(lamp.getAttribute('aria-pressed') !== 'true');
});
let pageTimer = 0;
watch($('#page'), 0.5, (visible) => {
  clearTimeout(pageTimer);
  if (!visible) return;
  $('#page').classList.add('drawn');
  // Une fois dessinée, la feuille passe d'elle-même en sombre, si personne n'y a touché.
  if (!lampUsed) pageTimer = setTimeout(() => lampUsed || ((lampUsed = true), setLamp(true)), 3400);
});
if (window.FB_DEMO) {
  $('#see').hidden = false;
  $('#see').addEventListener('click', () => {
    $('#demo').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    window.FB_DEMO.play('toile');
  });
}

// ---------------------------------------------------------------------------
// Installer : l'icône glisse dans Applications, en boucle tant que c'est à l'écran.
// ---------------------------------------------------------------------------
if (!reduced) {
  const app = $('.dmg-app');
  const folder = $('.folder');
  const arrows = $$('.dmg-arrow path');
  let timer = 0;

  const drop = () => {
    const a = app.getBoundingClientRect();
    const f = folder.getBoundingClientRect();
    const dx = f.left - a.left;
    arrows.forEach((p, i) =>
      p.animate([{ strokeDashoffset: 1, opacity: 0 }, { opacity: 1, offset: 0.02 }, { strokeDashoffset: 0, opacity: 1 }], {
        duration: i ? 260 : 600,
        delay: i ? 560 : 0,
        easing: 'ease-out',
        fill: 'backwards',
      }),
    );
    app.animate(
      [
        { transform: 'none', easing: OUT },
        { transform: 'scale(1.1) rotate(-3deg)', offset: 0.14, easing: 'cubic-bezier(0.6, 0, 0.2, 1)' },
        { transform: `translate(${dx * 0.5}px, -26px) scale(1.06) rotate(4deg)`, offset: 0.36, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
        { transform: `translate(${dx}px, 0) scale(0.9)`, opacity: 1, offset: 0.6, easing: 'ease-in' },
        { transform: `translate(${dx}px, 10px) scale(0.1)`, opacity: 0, offset: 0.72 },
        { transform: 'scale(0.6)', opacity: 0, offset: 0.86, easing: OUT },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 2400, delay: 700 },
    );
    folder.animate(
      [{ transform: 'none' }, { transform: 'scale(1.08, 0.94)' }, { transform: 'scale(0.97, 1.05)' }, { transform: 'none' }],
      { duration: 480, delay: 700 + 2400 * 0.68, easing: 'ease-out' },
    );
  };
  watch($('#dmg'), 0.5, (visible) => {
    clearInterval(timer);
    if (!visible) return;
    drop();
    timer = setInterval(drop, 5200);
  });
}
