// ---------------------------------------------------------------------------
// Dernière version : lue en direct dans les Releases du dépôt. Sans réponse de GitHub,
// le bouton garde son lien vers la page de la dernière Release.
// ---------------------------------------------------------------------------
const $ = (s) => document.querySelector(s);

fetch('https://api.github.com/repos/Tromset/FreeBrush/releases/latest', {
  headers: { Accept: 'application/vnd.github+json' },
})
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`GitHub ${r.status}`))))
  .then((release) => {
    const dmg = release.assets.find((a) => a.name.endsWith('-universal.dmg'));
    if (!dmg) return;
    const version = release.tag_name.replace(/^v/, '');
    const size = (dmg.size / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    const date = new Date(release.published_at).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    $('#download').href = dmg.browser_download_url;
    $('#download-label').textContent = `Télécharger FreeBrush ${version}`;
    $('#meta').textContent = `${size} Mo, publiée le ${date}. macOS 12 et plus, Apple Silicon et Intel.`;
  })
  .catch((err) => console.warn('Dernière version introuvable :', err));

// ---------------------------------------------------------------------------
// Essai : dessiner sur la page. Réservé à la souris et au stylet : au doigt, on défile.
// ---------------------------------------------------------------------------
const hero = $('#hero');
const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
const shapes = [];
let tool = 'pen';
let color = '#2563eb';
let current = null;

function draw({ tool, color, points }) {
  const [a] = points;
  const b = points[points.length - 1];
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  if (tool === 'ellipse') {
    ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
  } else if (tool === 'arrow') {
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const head = Math.min(24, Math.hypot(b.x - a.x, b.y - a.y) / 2);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    for (const side of [-0.5, 0.5]) {
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - head * Math.cos(angle + side), b.y - head * Math.sin(angle + side));
    }
  } else {
    ctx.moveTo(a.x, a.y);
    // Courbes passant par les milieux : le trait reste lisse même avec peu de points.
    for (let i = 1; i < points.length - 1; i++) {
      const p = points[i];
      const n = points[i + 1];
      ctx.quadraticCurveTo(p.x, p.y, (p.x + n.x) / 2, (p.y + n.y) / 2);
    }
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();
}

function redraw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  shapes.forEach(draw);
}

function resize() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = canvas.clientWidth * dpr;
  canvas.height = canvas.clientHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  redraw();
}

function press(selector, active) {
  for (const b of document.querySelectorAll(selector)) b.setAttribute('aria-pressed', String(b === active));
}

if (window.matchMedia('(any-pointer: fine)').matches) {
  hero.classList.add('can-draw');
  new ResizeObserver(resize).observe(hero);

  const at = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    current = { tool, color, points: [at(e)] };
    shapes.push(current);
    redraw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!current) return;
    current.points.push(at(e));
    redraw();
  });
  const end = () => (current = null);
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  for (const b of document.querySelectorAll('[data-tool]')) {
    b.addEventListener('click', () => {
      tool = b.dataset.tool;
      press('[data-tool]', b);
    });
  }
  for (const b of document.querySelectorAll('[data-color]')) {
    b.style.setProperty('--c', b.dataset.color);
    b.addEventListener('click', () => {
      color = b.dataset.color;
      press('[data-color]', b);
    });
  }
  $('#clear').addEventListener('click', () => {
    shapes.length = 0;
    redraw();
  });
}
