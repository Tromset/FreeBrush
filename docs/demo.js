// ---------------------------------------------------------------------------
// Démo interactive : un écran de Mac, trois fenêtres, et FreeBrush par-dessus.
// Le rendu des traits, la barre et les raccourcis reprennent src/overlay/overlay.js.
// Se monte dans <div id="demo"></div>. Aucune dépendance.
// ---------------------------------------------------------------------------
(() => {
  const root = document.getElementById('demo');
  if (!root) return;
  const HERE = document.currentScript ? document.currentScript.src.replace(/[^/]*$/, '') : '';

  // -------------------------------------------------------------------------
  // Icônes (src/shared/icons.js)
  // -------------------------------------------------------------------------
  const svg = (body) => `<svg class="fbd-icon" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  const ICONS = {
    mouse: svg('<path d="M4.04 4.69a.5.5 0 0 1 .65-.65l16 6.5a.5.5 0 0 1-.06.95l-6.13 1.58a2 2 0 0 0-1.43 1.43l-1.58 6.13a.5.5 0 0 1-.95.06z"/>'),
    select: svg('<circle cx="12" cy="12" r="9"/><path d="M22 12h-4"/><path d="M6 12H2"/><path d="M12 6V2"/><path d="M12 22v-4"/>'),
    grip: svg('<circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/>'),
    pen: svg('<path d="M21.17 6.81a1 1 0 0 0-3.98-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>'),
    arrow: svg('<path d="M7 17 17 7"/><path d="M7 7h10v10"/>'),
    rect: svg('<rect x="3" y="3" width="18" height="18" rx="2"/>'),
    line: svg('<path d="M5 19 19 5"/>'),
    arrow2: svg('<path d="M6 18 18 6"/><path d="M10 6h8v8"/><path d="M14 18H6v-8"/>'),
    triangle: svg('<path d="M12 3.5 21.5 20h-19z"/>'),
    diamond: svg('<path d="M12 2.5 21.5 12 12 21.5 2.5 12z"/>'),
    star: svg('<path d="M11.53 2.3a.53.53 0 0 1 .94 0l2.31 4.68a2.12 2.12 0 0 0 1.6 1.16l5.16.75a.53.53 0 0 1 .3.9l-3.74 3.65a2.12 2.12 0 0 0-.61 1.87l.88 5.14a.53.53 0 0 1-.77.56l-4.62-2.43a2.12 2.12 0 0 0-1.97 0L6.4 21.01a.53.53 0 0 1-.77-.56l.88-5.14a2.12 2.12 0 0 0-.61-1.88L2.16 9.8a.53.53 0 0 1 .3-.9l5.16-.76a2.12 2.12 0 0 0 1.6-1.16z"/>'),
    splash: svg('<path d="M12.2 5.2c1 0 1.3 2 2.3 2.4 1 .4 2.4-1.1 3.2-.4.8.7-.5 2.4-.2 3.4.3 1 2.3 1.3 2.2 2.4-.1 1.1-2.2 1-2.8 1.9-.6.9.3 2.8-.7 3.4-1 .6-2.3-1.1-3.4-1.1-1.2 0-2.2 1.7-3.3 1.2-1.1-.5-.4-2.5-1.1-3.3-.7-.8-2.8-.6-3-1.7-.2-1.1 1.8-1.6 2-2.6.2-1-1.3-2.5-.6-3.3.8-.8 2.3.5 3.3 0 1-.5 1.1-2.3 2.1-2.3z"/><circle cx="4.2" cy="6.4" r=".9"/><circle cx="4.6" cy="19.4" r="1.4"/><circle cx="20.2" cy="20.2" r=".8"/>'),
    ellipse: svg('<circle cx="12" cy="12" r="9.5"/>'),
    text: svg('<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>'),
    eraser: svg('<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>'),
    undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    redo: svg('<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
    trash: svg('<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>'),
    minus: svg('<path d="M5 12h14"/>'),
    plus: svg('<path d="M5 12h14"/><path d="M12 5v14"/>'),
    x: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
    board: svg('<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 8.5h18"/><path d="M7 16.5c1.6-3 3-3 4.2-1.2s2.6 1.6 5.8-1.8"/>'),
    image: svg('<rect x="3" y="3" width="18" height="18" rx="2.5"/><circle cx="9" cy="9" r="1.8"/><path d="m21 15.5-4-4L6 21"/>'),
    center: svg('<path d="M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3"/><circle cx="12" cy="12" r="2.5"/>'),
    moon: svg('<path d="M12 3a6.4 6.4 0 0 0 9 9 9 9 0 1 1-9-9z"/>'),
    sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    palette: svg('<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.55-2.5 5.55-5.55C21.97 6.01 17.46 2 12 2z"/>'),
    pause: svg('<path d="M8.5 5.5v13M15.5 5.5v13"/>'),
    play: svg('<path d="M7 4.8v14.4a.6.6 0 0 0 .92.5l11.2-7.2a.6.6 0 0 0 0-1L7.92 4.3a.6.6 0 0 0-.92.5z"/>'),
    replay: svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
  };
  // Icône de la barre de menus : le « f » du logo, en une couleur.
  const BRUSH =
    '<svg class="fbd-art fbd-mb-brush" viewBox="8 8 48 48" aria-hidden="true"><path d="M46.5 16.5C40 11.5 34.5 14.5 33 23.5 31 35.5 30.5 50 21.5 50 12.5 50 12.5 38 25.3 34.4 34 32 42 33.5 49.5 30.2" fill="none" stroke="currentColor" stroke-width="6.2" stroke-linecap="round"/></svg>';

  // -------------------------------------------------------------------------
  // Réglages repris de l'app
  // -------------------------------------------------------------------------
  const PALETTE = ['#2563eb', '#8db9ff', '#dc2626', '#d97706', '#2f7d5b', '#da5893', '#0f0f0f', '#fbfbfb'];
  const COLOR_NAMES = ['Bleu', 'Bleu ciel', 'Rouge', 'Orange', 'Vert', 'Rose', 'Noir', 'Blanc'];
  const SIZES = [3, 6, 12];
  const TOOLS = [
    { id: 'mouse', label: 'Souris', key: 'M' },
    { id: 'select', label: 'Sélection', key: 'V' },
    { id: 'pen', label: 'Stylo', key: 'P' },
    { id: 'text', label: 'Texte', key: 'T' },
    { id: 'eraser', label: 'Gomme', key: 'E' },
  ];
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
  const shapeOf = (id) => SHAPES.find((k) => k.id === id);
  const isShapeTool = (t) => SHAPES.some((k) => k.tool === t);
  const isBox = (s) => isShapeTool(s.tool) && s.tool !== 'arrow';
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';
  const MOD = /Mac|iP(hone|ad|od)/.test(navigator.platform) ? '⌘' : 'Ctrl+';

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mq = (q) => window.matchMedia(q);
  const reduced = mq('(prefers-reduced-motion: reduce)');
  const hasFine = mq('(any-pointer: fine)').matches;

  // -------------------------------------------------------------------------
  // Contenu des fenêtres
  // -------------------------------------------------------------------------
  const cloud = (x, y, k, id) =>
    `<g transform="translate(${x} ${y}) scale(${k})" filter="url(#fbd-soft)"><g fill="url(#${id})"><ellipse cx="0" cy="16" rx="66" ry="17"/><circle cx="-34" cy="4" r="20"/><circle cx="-6" cy="-10" r="27"/><circle cx="26" cy="-2" r="22"/><circle cx="46" cy="9" r="14"/><circle cx="-52" cy="12" r="13"/></g><g fill="#fff" opacity=".75"><circle cx="-10" cy="-16" r="18"/><circle cx="22" cy="-8" r="13"/><circle cx="-36" cy="-1" r="12"/></g></g>`;
  const pine = (x, y, h) =>
    `<path d="M${x} ${y - h}l${h * 0.2} ${h * 0.4}h-${h * 0.08}l${h * 0.17} ${h * 0.33}h-${h * 0.1}l${h * 0.12} ${h * 0.27}h-${h * 0.62}l${h * 0.12}-${h * 0.27}h-${h * 0.1}l${h * 0.17}-${h * 0.33}h-${h * 0.08}z"/>`;
  const DIAGRAM = `
<svg class="fbd-art fbd-diagram" viewBox="0 0 640 344" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <linearGradient id="fbd-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9cc3e6"/><stop offset=".62" stop-color="#d9e8f3"/><stop offset="1" stop-color="#f3ede2"/></linearGradient>
    <radialGradient id="fbd-sun"><stop offset="0" stop-color="#fffbe8"/><stop offset=".22" stop-color="#ffefb8" stop-opacity=".95"/><stop offset=".3" stop-color="#ffe9a8" stop-opacity=".4"/><stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/></radialGradient>
    <linearGradient id="fbd-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ea9c2"/><stop offset="1" stop-color="#c3d3de"/></linearGradient>
    <linearGradient id="fbd-rockl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8d95a0"/><stop offset=".55" stop-color="#8a9a86"/><stop offset="1" stop-color="#7d9b63"/></linearGradient>
    <linearGradient id="fbd-rockd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5f6b7d"/><stop offset=".55" stop-color="#5f7566"/><stop offset="1" stop-color="#5b7c4b"/></linearGradient>
    <linearGradient id="fbd-land" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#86a765"/><stop offset="1" stop-color="#6d9152"/></linearGradient>
    <linearGradient id="fbd-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5fa3d0"/><stop offset=".25" stop-color="#3a7fb5"/><stop offset="1" stop-color="#1c4f82"/></linearGradient>
    <linearGradient id="fbd-soil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a98a63"/><stop offset="1" stop-color="#8b6f50"/></linearGradient>
    <linearGradient id="fbd-table" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fb3cf"/><stop offset="1" stop-color="#5b90b4"/></linearGradient>
    <linearGradient id="fbd-c1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9eef3"/><stop offset="1" stop-color="#8496a9"/></linearGradient>
    <linearGradient id="fbd-c2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#c2d2e0"/></linearGradient>
    <filter id="fbd-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.6"/></filter>
    <marker id="fbd-tip" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="#1f5f9c"/></marker>
  </defs>
  <rect width="640" height="344" fill="url(#fbd-sky)"/>
  <circle cx="566" cy="50" r="92" fill="url(#fbd-sun)"/>
  <path d="M0 176 46 138 82 156 140 112 196 150 262 118 322 158 372 136 430 172 492 158 560 184 640 176V230H0z" fill="url(#fbd-far)" opacity=".85"/>
  <path d="M10 232 88 146 118 116 150 74 170 92 196 124 232 162 262 184 318 232z" fill="url(#fbd-rockl)"/>
  <path d="M150 74 170 92 196 124 232 162 262 184 318 232H176l-14-36 10-30-20-34 8-28z" fill="url(#fbd-rockd)"/>
  <path d="M150 74 118 116l12 2 8 10 9-12 9 14 6-16-6-14 4-6 12 14 8-2-10-14z" fill="#fff"/><path d="M150 74l20 18 10 14-8 2-12-14-4-10z" fill="#d5e0ea"/>
  <path d="M0 214c40-14 84-16 126-8s88 12 134 8 98 2 146 24l10 10H0z" fill="url(#fbd-land)"/>
  <path d="M182 176c4 14-10 18-4 30s34 8 44 18 52 6 78 10 66 4 92 8l24 4-4 5c-34-2-86-4-122-10s-62 0-88-12-38-10-44-24 12-14 24-29z" fill="#5fa3d0"/><path d="M190 208c14 9 34 9 44 17s52 6 78 10 54 5 84 9" fill="none" stroke="#cfe6f5" stroke-width="1.4" opacity=".8"/>
  <g fill="#3f6a45">${pine(36, 214, 26)}${pine(54, 210, 32)}${pine(74, 212, 24)}${pine(270, 222, 24)}${pine(290, 224, 30)}${pine(310, 228, 22)}</g>
  <g fill="#2f5638">${pine(22, 222, 24)}${pine(94, 214, 28)}${pine(330, 232, 20)}</g>
  <path d="M0 238c90-6 180-2 262 0s112 4 148 12l36 34 40 34 30 26H0z" fill="url(#fbd-soil)"/>
  <path d="M0 238c90-6 180-2 262 0s112 4 148 12l-6 4c-60-8-150-9-250-10-60 0-110 2-154 4z" fill="#5f7a42"/>
  <path d="M0 290c80-10 190-8 280-4s130 2 172 4l22 18 14 12c-60 4-150 2-240 0S60 318 0 322z" fill="url(#fbd-table)"/>
  <path d="M0 322c60-4 158-4 248-2s180 4 240 0l28 24H0z" fill="#6f6a66"/>
  <g fill="#7c6247" opacity=".55"><circle cx="60" cy="262" r="3"/><circle cx="128" cy="272" r="2.4"/><circle cx="210" cy="258" r="3"/><circle cx="350" cy="266" r="2.6"/><circle cx="392" cy="276" r="3"/><circle cx="24" cy="276" r="2"/><circle cx="172" cy="280" r="2"/></g>
  <path d="M396 246H640V344H516l-30-26-40-34-36-34z" fill="url(#fbd-sea)"/>
  <path d="M396 246H640v3H400z" fill="#d3eaf6" opacity=".85"/><g fill="none" stroke="#a9d2ea" stroke-width="1.3" opacity=".7"><path d="M452 262q8-4 16 0t16 0 16 0"/><path d="M548 272q8-4 16 0t16 0 16 0"/><path d="M500 286q8-4 16 0t16 0"/></g>
  <g stroke="#6d93b8" stroke-width="1.5" opacity=".8">${Array.from({ length: 20 }, (_, i) => `<path d="M${74 + (i % 10) * 15 + (i > 9 ? 6 : 0)} ${i > 9 ? 126 : 102}l-4 13"/>`).join('')}</g>
  ${cloud(142, 66, 1.24, 'fbd-c1')}${cloud(392, 68, 0.86, 'fbd-c2')}
  <g fill="none" stroke="#1f5f9c" stroke-width="3" stroke-linecap="round" marker-end="url(#fbd-tip)"><path d="M438 234c-9-14 9-22 0-37s7-20 3-31"/><path d="M618 232c-9-14 9-22 0-37s7-20 3-31"/><path d="M322 62c-30-13-62-12-88-7"/><path d="M118 246v32"/><path d="M328 252v28"/></g>
</svg>`;

  const PAGE = `
<div class="fbd-page">
  <div class="fbd-nav">
    <div class="fbd-nav-t">Sciences de la Terre</div>
    <span>1. La planète bleue</span><span>2. Le climat</span><span class="is-on" data-go="top">3. Le cycle de l’eau</span>
    <span class="fbd-sub" data-go="schema">Le schéma</span><span class="fbd-sub" data-go="ou">Où est l’eau ?</span><span class="fbd-sub" data-go="mots">Les mots clés</span>
    <span>4. Les nuages</span><span>5. Les risques</span>
  </div>
  <div class="fbd-article">
    <div class="fbd-crumb">Chapitre 3</div>
    <div class="fbd-h1" data-t="titre">Le cycle de l’eau</div>
    <p class="fbd-lead">L’eau ne se perd pas&nbsp;: elle change d’état entre l’océan, l’air et le sol.</p>
    <div class="fbd-fig" data-t="schema">
      ${DIAGRAM}
      <span class="fbd-lb" style="left:58.5%;top:34%" data-t="condensation">Condensation</span>
      <span class="fbd-lb" style="left:3%;top:42%">Précipitations</span>
      <span class="fbd-lb" style="left:73.5%;top:59%" data-t="evaporation">Évaporation</span>
      <span class="fbd-lb" style="left:36%;top:60%" data-t="ruissellement">Ruissellement</span>
      <span class="fbd-lb" style="left:23%;top:77.5%">Infiltration</span>
    </div>
    <div class="fbd-cap">Fig. 1. Les étapes du cycle, de l’océan à la nappe souterraine.</div>
    <div class="fbd-h2" data-t="ou">Où est l’eau&nbsp;?</div>
    <p>Presque toute l’eau de la Terre est salée. L’eau douce, elle, est surtout prise dans les glaces.</p>
    <div class="fbd-bars">
      <div><span>Glaciers et calottes</span><i style="--v:.687"></i><b>68,7&nbsp;%</b></div>
      <div><span>Eaux souterraines</span><i style="--v:.301"></i><b>30,1&nbsp;%</b></div>
      <div><span>Lacs, rivières, air</span><i style="--v:.012"></i><b>1,2&nbsp;%</b></div>
    </div>
    <div class="fbd-h2" data-t="mots">Les mots clés</div>
    <p><b>Évaporation.</b> Le Soleil chauffe l’océan, l’eau liquide devient vapeur.</p>
    <p><b>Condensation.</b> En altitude, l’air refroidit&nbsp;: la vapeur forme de fines gouttes, les nuages.</p>
    <p><b>Infiltration.</b> Une partie de la pluie traverse le sol et recharge les nappes.</p>
    <div class="fbd-box"><b>À retenir</b>La quantité d’eau sur Terre reste presque la même. C’est son état et sa place qui changent.</div>
  </div>
</div>`;

  const todo = (t, on, id = '') => `<div class="fbd-todo${on ? ' is-done' : ''}"${id && ` data-t="${id}"`}><i></i><span>${t}</span></div>`;
  const NOTES = `
<div class="fbd-notes">
  <div class="fbd-note-d">Aujourd’hui</div>
  <div class="fbd-note-h">Contrôle de vendredi</div>
  ${todo('Relire le chapitre 3', 1)}${todo('Refaire le schéma de tête', 1)}${todo('Apprendre les 5 étapes', 0, 'etapes')}${todo('Exercice 4, page 62', 0)}
  <div class="fbd-note-s">Les 5 étapes</div>
  <p>Évaporation, condensation, précipitations, ruissellement, infiltration.</p>
  <div class="fbd-note-s">Chiffres à savoir</div>
  <p>97,5&nbsp;% de l’eau est salée.<br>2,5&nbsp;% est douce, dont plus des deux tiers en glace.</p>
  <div class="fbd-note-s">À demander en cours</div>
  <p>Pourquoi l’eau de mer s’évapore sans son sel&nbsp;?</p>
  <p>Combien de temps une goutte reste dans l’air&nbsp;? (environ 9 jours)</p>
</div>`;

  const VIDEO = `
<div class="fbd-video">
  <canvas class="fbd-film"></canvas>
  <div class="fbd-subt">La vapeur refroidit et devient nuage.</div>
  <div class="fbd-ctl"><span class="fbd-vplay">${ICONS.play}</span><span class="fbd-vt">2:14</span><span class="fbd-track"><i></i></span><span class="fbd-vr">-5:46</span></div>
</div>`;

  const lights = '<span class="fbd-lights"><i></i><i></i><i></i></span>';
  const chevron = (d) => svg(`<path d="${d}"/>`);
  const WINDOWS = {
    video: { app: 'Lecteur', html: `<div class="fbd-tb fbd-tb-dark" data-drag>${lights}<span class="fbd-tt">Formation des nuages</span></div>${VIDEO}` },
    page: {
      app: 'Navigateur',
      html: `<div class="fbd-tb fbd-tb-nav" data-drag>${lights}<span class="fbd-back">${chevron('m15 5-7 7 7 7')}${chevron('m9 5 7 7-7 7')}</span><span class="fbd-url">${svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>')}cours-svt.example</span><span class="fbd-back fbd-plus">${ICONS.plus}</span></div><div class="fbd-scroll" tabindex="-1">${PAGE}</div><b class="fbd-thumb"></b>`,
    },
    notes: { app: 'Notes', html: `<div class="fbd-tb fbd-tb-notes" data-drag>${lights}<span class="fbd-tt">Révisions</span></div><div class="fbd-scroll" tabindex="-1">${NOTES}</div><b class="fbd-thumb"></b>` },
  };

  const squircle = (g, body) => `<svg class="fbd-art" viewBox="0 0 48 48" aria-hidden="true"><rect x="3" y="3" width="42" height="42" rx="10.5" fill="url(#${g})"/>${body}</svg>`;
  const DOCK_DEFS = `<svg class="fbd-art fbd-defs" aria-hidden="true"><defs>
    <linearGradient id="fbd-d1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6cb6f7"/><stop offset="1" stop-color="#1f6fd6"/></linearGradient>
    <linearGradient id="fbd-d2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#ececea"/></linearGradient>
    <linearGradient id="fbd-d3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a4d55"/><stop offset="1" stop-color="#1d1f24"/></linearGradient>
    <linearGradient id="fbd-d4" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5cc987"/><stop offset="1" stop-color="#20894f"/></linearGradient>
    <linearGradient id="fbd-d5" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9dce1"/><stop offset="1" stop-color="#9ea4ae"/></linearGradient>
  </defs></svg>`;
  const DOCK = [
    ['page', 'Navigateur', squircle('fbd-d1', '<circle cx="24" cy="24" r="14" fill="none" stroke="#fff" stroke-width="2.4"/><path d="M10 24h28M24 10c5 4 7 9 7 14s-2 10-7 14c-5-4-7-9-7-14s2-10 7-14z" fill="none" stroke="#fff" stroke-width="2"/>')],
    ['notes', 'Notes', squircle('fbd-d2', '<path d="M3 13.5C3 7.7 7.7 3 13.5 3h21C40.3 3 45 7.7 45 13.500V15H3z" fill="#f4c13d"/><path d="M11 23h26M11 30h26M11 37h17" stroke="#b9b9b5" stroke-width="2.2" stroke-linecap="round"/>')],
    ['video', 'Lecteur', squircle('fbd-d3', '<path d="M19 15.500v17l14.500-8.500z" fill="#fff"/>')],
    ['', '', squircle('fbd-d4', '<path d="M12 14h24v20H12zM12 21h24M12 27.500h24M20 14v20" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/>')],
    ['', '', squircle('fbd-d5', '<circle cx="24" cy="24" r="10.500" fill="none" stroke="#4d525b" stroke-width="5" stroke-dasharray="4.600 3.650"/><circle cx="24" cy="24" r="8" fill="none" stroke="#4d525b" stroke-width="3"/><circle cx="24" cy="24" r="3" fill="#4d525b"/>')],
  ];

  // -------------------------------------------------------------------------
  // Structure
  // -------------------------------------------------------------------------
  const seg = (id) => `<div class="fbd-seg" data-seg="${id}"></div>`;
  root.innerHTML = `
<div class="fbd">
  <div class="fbd-mac">
    <div class="fbd-screen" tabindex="0" role="group" aria-label="Démo interactive de FreeBrush. Entrée pour prendre la main, puis P stylo, F formes, T texte, E gomme, S sticky, B toile, M souris, C tout effacer, Échap pour quitter.">
      <canvas class="fbd-wall"></canvas>
      <div class="fbd-desk" aria-hidden="true">
        ${Object.keys(WINDOWS).map((id) => `<div class="fbd-win fbd-win-${id}" data-win="${id}">${WINDOWS[id].html}</div>`).join('')}
        <div class="fbd-dock">${DOCK_DEFS}${DOCK.map(([id, t, s]) => `<span class="fbd-di${id ? ' is-open' : ''}"${id ? ` data-open="${id}" title="${t}"` : ''}>${s}</span>`).join('')}<span class="fbd-di is-open"><img src="${HERE}icon.png" alt="" draggable="false"></span></div>
        <div class="fbd-menubar"><b class="fbd-mb-app">Navigateur</b><span>Fichier</span><span>Édition</span><span>Présentation</span><span>Fenêtre</span><span>Aide</span>
          <div class="fbd-mb-r">${BRUSH}<svg class="fbd-art fbd-mb-bat" viewBox="0 0 28 14"><rect x=".75" y=".75" width="22.500" height="12.500" rx="3.600" fill="none" stroke="currentColor" stroke-opacity=".55" stroke-width="1.200"/><rect x="2.600" y="2.600" width="15.500" height="8.800" rx="2" fill="currentColor"/><path d="M25 4.800v4.400c1-.3 1.700-1.200 1.700-2.200S26 5.100 25 4.800z" fill="currentColor" fill-opacity=".55"/></svg><svg class="fbd-art fbd-mb-wifi" viewBox="0 0 20 14"><g fill="none" stroke="currentColor" stroke-width="2"><path d="M1.500 5.200a12.300 12.300 0 0 1 17 0"/><path d="M4.600 8.400a7.800 7.800 0 0 1 10.800 0"/></g><path d="M10 13.300 7.300 10.500a3.900 3.900 0 0 1 5.400 0z" fill="currentColor"/></svg><span class="fbd-clock"></span></div>
        </div>
      </div>
      <canvas class="fbd-cv fbd-base"></canvas>
      <div class="fbd-board" hidden>
        <div class="fbd-bhead"><span class="fbd-bname">Toile</span><div class="fbd-btools"></div></div>
        <div class="fbd-sheet"><canvas class="fbd-bcv"></canvas><p class="fbd-bhelp">Dessine ici, ou glisse une image</p></div>
        ${['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'].map((d) => `<i class="fbd-bedge" data-e="${d}"></i>`).join('')}
      </div>
      <input class="fbd-file" type="file" accept="image/*" multiple hidden>
      <canvas class="fbd-cv fbd-live"></canvas>
      <div class="fbd-edit" hidden><textarea rows="1" wrap="off" spellcheck="false" autocomplete="off" aria-label="Texte à écrire sur l’écran" placeholder="Tape ton texte…"></textarea><i class="fbd-caret"></i></div>
      <div class="fbd-ring"></div>
      <div class="fbd-stage">
        <div class="fbd-col">
          <div class="fbd-chip fbd-hint" aria-live="polite"></div>
          <div class="fbd-chip fbd-toast" aria-live="polite"></div>
          <div class="fbd-card fbd-textbar">
            <div class="fbd-group" data-g="tsize"></div><span class="fbd-sep"></span><div class="fbd-group" data-g="tstyle"></div><span class="fbd-sep"></span><div class="fbd-group" data-g="tbg"></div>
          </div>
          <div class="fbd-card fbd-bar" role="toolbar" aria-label="Barre d’outils FreeBrush">
            <div class="fbd-grip" title="Glisser pour déplacer la barre · double-clic : la remettre à sa place">${ICONS.grip}</div>
            <div class="fbd-group" data-g="tools"></div>
            <span class="fbd-sep"></span>
            <div class="fbd-pick" data-pick="color">
              <button type="button" class="fbd-tbtn fbd-pbtn" aria-expanded="false" aria-label="Palette de couleurs" title="Palette de couleurs">${ICONS.palette}<span class="fbd-pdot"></span></button>
              <div class="fbd-pop fbd-cpop" hidden><div class="fbd-row"><div class="fbd-lab">Palette <kbd>1</kbd>–<kbd>8</kbd></div><div class="fbd-sw"></div></div></div>
            </div>
            <span class="fbd-sep fbd-wide"></span>
            <div class="fbd-group fbd-wide" data-g="sizes"></div>
            <span class="fbd-sep"></span>
            <button type="button" class="fbd-tbtn fbd-sticky" role="switch" aria-checked="false" aria-label="Sticky : coller les dessins à la fenêtre" title="Sticky (S) : coller les dessins à la fenêtre et à l’endroit de la page">${ICONS.splash}<span class="fbd-check"></span></button>
            <button type="button" class="fbd-tbtn fbd-bbtn" aria-pressed="false" aria-label="Toile : dessiner sur une feuille, avec des images" title="Toile (B) : dessiner sur une feuille, avec des images">${ICONS.board}</button>
            <span class="fbd-sep"></span>
            <div class="fbd-group" data-g="actions"></div>
            <button type="button" class="fbd-x fbd-wide" aria-label="Quitter le mode dessin" title="Quitter le mode dessin (Échap)">${ICONS.x}</button>
          </div>
        </div>
      </div>
      <div class="fbd-keys" aria-hidden="true"></div>
      <div class="fbd-ghost"><i class="fbd-halo"></i><i class="fbd-gring"></i><svg class="fbd-art fbd-garrow" viewBox="0 0 24 30" aria-hidden="true"><path d="M3 2v20.300l4.900-4.500 3.200 7.700 3.900-1.700-3.200-7.500h6.700z" fill="#0b0b0b" stroke="#fff" stroke-width="1.700" stroke-linejoin="round"/></svg></div>
      <button type="button" class="fbd-pill"></button>
      <div class="fbd-glass"></div>
    </div>
  </div>
  <div class="fbd-controls">
    <button type="button" class="fbd-pp"></button>
    <div class="fbd-chaps" role="group" aria-label="Chapitres de la démo">${['Activer', 'Entourer', 'Annoter', 'Coller aux fenêtres', 'Ouvrir une toile'].map((t, i) => `<button type="button" class="fbd-chap" data-ch="${i}"><span>${t}</span><i><b></b></i></button>`).join('')}</div>
    <button type="button" class="fbd-main"></button>
  </div>
</div>`;

  const app = root.firstElementChild;
  const $ = (s) => app.querySelector(s);
  const $$ = (s) => [...app.querySelectorAll(s)];
  const mac = $('.fbd-mac');
  const screen = $('.fbd-screen');
  const base = $('.fbd-base');
  const live = $('.fbd-live');
  const bctx = base.getContext('2d');
  const lctx = live.getContext('2d');
  const ringEl = $('.fbd-ring');
  const stage = $('.fbd-stage');
  const bar = $('.fbd-bar');
  const textbar = $('.fbd-textbar');
  const hintEl = $('.fbd-hint');
  const toastEl = $('.fbd-toast');
  const editEl = $('.fbd-edit');
  const area = editEl.querySelector('textarea');
  const caret = $('.fbd-caret');
  const keysEl = $('.fbd-keys');
  const ghostEl = $('.fbd-ghost');
  const pill = $('.fbd-pill');
  const ppBtn = $('.fbd-pp');
  const mainBtn = $('.fbd-main');
  const chaps = $$('.fbd-chap');
  const paletteBtn = $('.fbd-pbtn');
  const stickyBtn = $('.fbd-sticky');
  const colorPop = $('.fbd-cpop');
  const boardBtn = $('.fbd-bbtn');
  const boardEl = $('.fbd-board');
  const boardHead = $('.fbd-bhead');
  const sheet = $('.fbd-sheet');
  const bcv = $('.fbd-bcv');
  const gctx = bcv.getContext('2d');
  const fileEl = $('.fbd-file');

  // -------------------------------------------------------------------------
  // État
  // -------------------------------------------------------------------------
  let W = 0;
  let H = 0;
  let narrow = false;
  let who = 'idle'; // idle (rien lancé), auto (la démo joue), user (la personne a la main)
  let armed = false; // au doigt : le dessin a été demandé, l'écran ne défile plus
  let visible = false;
  let userPaused = false;
  let skip = false; // état d'une scène posé d'un coup, sans animation
  let started = false;
  const state = {
    mode: 'off',
    tool: 'pen',
    color: PALETTE[0],
    size: 6,
    sticky: false,
    eraser: 'object', // forme entière, ou « partial » : seulement au passage
    shape: { kind: 'arrow', dash: 'solid', fill: 'none', round: false },
    text: { size: 32, bold: false, italic: false, underline: false, bg: 'none' },
  };
  let strokes = [];
  let undoStack = [];
  let redoStack = [];
  let current = null;
  let edit = null;
  let erasing = null;
  let gesture = null; // outil Sélection : rectangle ou déplacement
  let winDrag = null;
  let barDrag = null;
  let selected = new Set();
  let pointer = { x: 0, y: 0 };
  let lastId = 0;
  let pinnedBefore = false;
  // Toile : sa feuille (x, y, w, h dans l'écran) et sa vue (décalage et zoom dans la feuille).
  const board = { open: false, dark: false, x: 0, y: 0, w: 0, h: 0, before: null, view: { x: 0, y: 0, k: 1 } };
  let boardDrag = null;

  const wins = {};
  let order = ['video', 'page', 'notes']; // de l'arrière vers l'avant
  for (const el of $$('.fbd-win')) {
    const id = el.dataset.win;
    wins[id] = { id, el, app: WINDOWS[id].app, x: 0, y: 0, w: 0, h: 0, min: false, sc: el.querySelector('.fbd-scroll'), thumb: el.querySelector('.fbd-thumb') };
  }
  const scrollOf = (w) => (w.sc ? w.sc.scrollTop : 0);

  // Position d'un élément dans l'écran, même si la page met la démo à l'échelle.
  function box(el) {
    const s = screen.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const k = s.width / W || 1;
    return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
  }
  function point(e) {
    const s = screen.getBoundingClientRect();
    const k = s.width / W || 1;
    return { x: (e.clientX - s.left) / k, y: (e.clientY - s.top) / k };
  }
  const inBox = (b, p, m = 0) => p.x >= b.x - m && p.x <= b.x + b.w + m && p.y >= b.y - m && p.y <= b.y + b.h + m;

  // -------------------------------------------------------------------------
  // Rendu des traits : même géométrie que l'app
  // -------------------------------------------------------------------------
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  const rectOf = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) });

  function polyOf(tool, r) {
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    if (tool === 'triangle') return [{ x: cx, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
    if (tool === 'diamond') return [{ x: cx, y: r.y }, { x: r.x + r.w, y: cy }, { x: cx, y: r.y + r.h }, { x: r.x, y: cy }];
    if (tool === 'star') {
      return Array.from({ length: 10 }, (_, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const k = i % 2 ? 0.42 : 1;
        return { x: cx + (Math.cos(a) * k * r.w) / 2, y: cy + (Math.sin(a) * k * r.h) / 2 };
      });
    }
    if (tool === 'ellipse') {
      return Array.from({ length: 48 }, (_, i) => {
        const t = (i / 48) * Math.PI * 2;
        return { x: cx + (Math.cos(t) * r.w) / 2, y: cy + (Math.sin(t) * r.h) / 2 };
      });
    }
    return [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
  }

  const hasPressure = (s) => s.points.some((q) => q.w !== undefined);
  function drawPen(ctx, s) {
    const pts = s.points;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, (s.size * (pts[0].w || 1)) / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    // Courbes passant par les milieux ; avec un stylet, chaque morceau a son épaisseur.
    const press = hasPressure(s);
    let from = pts[0];
    let prev = pts[0].w || 1;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    for (let i = 1; i < pts.length; i++) {
      const q = pts[i];
      const last = i === pts.length - 1;
      const to = last ? q : { x: (q.x + pts[i + 1].x) / 2, y: (q.y + pts[i + 1].y) / 2 };
      if (press) {
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
      }
      if (last) ctx.lineTo(to.x, to.y);
      else ctx.quadraticCurveTo(q.x, q.y, to.x, to.y);
      if (press) {
        const w = q.w || 1;
        ctx.lineWidth = (s.size * (prev + w)) / 2;
        ctx.stroke();
        prev = w;
        from = to;
      }
    }
    if (!press) ctx.stroke();
  }

  // Posé sur une toile zoomée, un trait garde les proportions qu'il avait à l'écran (z = 1 / zoom).
  const zOf = (s) => s.z || 1;
  function dashOf(s) {
    if (s.dash === 'dash') return [Math.max(8 * zOf(s), s.size * 3), Math.max(6 * zOf(s), s.size * 2.2)];
    if (s.dash === 'dot') return [0.01, Math.max(5 * zOf(s), s.size * 2.2)];
    return [];
  }

  function arrowHead(ctx, b, ang, head) {
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - head * Math.cos(ang - 0.45), b.y - head * Math.sin(ang - 0.45));
    ctx.lineTo(b.x - head * Math.cos(ang + 0.45), b.y - head * Math.sin(ang + 0.45));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Sur la toile sombre, l'encre noire s'affiche en blanc, sauf si elle part d'une image.
  const BLACK = '#0f0f0f';
  function inkOf(s) {
    if (!board.dark || !s.board || s.color !== BLACK) return s.color;
    const p = s.raw ? toBoard(s.from || s) : s.from || s;
    return strokes.some((i) => i.tool === 'image' && inBox(rectOf(i.from, i.to), p)) ? BLACK : '#fbfbfb';
  }

  // Coups de gomme « au passage » : percés dans l'élément seul, sur un calque à part.
  const cutCv = document.createElement('canvas');
  const cutCtx = cutCv.getContext('2d');
  function drawCut(ctx, s) {
    const c = ctx.canvas;
    if (cutCv.width < c.width) cutCv.width = c.width;
    if (cutCv.height < c.height) cutCv.height = c.height;
    cutCtx.setTransform(1, 0, 0, 1, 0, 0);
    cutCtx.clearRect(0, 0, c.width, c.height);
    cutCtx.setTransform(ctx.getTransform());
    if (s.tool === 'text') layoutOf(s);
    drawStroke(cutCtx, { ...s, cuts: null });
    cutCtx.save();
    cutCtx.globalCompositeOperation = 'destination-out';
    cutCtx.lineCap = cutCtx.lineJoin = 'round';
    for (const k of s.cuts) {
      cutCtx.lineWidth = k.r * 2;
      cutCtx.beginPath();
      k.pts.forEach((p, i) => (i ? cutCtx.lineTo(p.x, p.y) : cutCtx.moveTo(p.x, p.y)));
      cutCtx.stroke();
    }
    cutCtx.restore();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(cutCv, 0, 0, c.width, c.height, 0, 0, c.width, c.height);
    ctx.restore();
  }

  function drawStroke(ctx, s) {
    if (s.cuts) return drawCut(ctx, s);
    if (s.tool === 'image') {
      const r = rectOf(s.from, s.to);
      return ctx.drawImage(s.img, r.x, r.y, r.w, r.h);
    }
    const ink = inkOf(s);
    if (ink !== s.color) s = { ...s, color: ink };
    if (s.tool === 'text') return drawText(ctx, s);
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = ctx.fillStyle = s.color;
    ctx.lineWidth = s.size;
    if (s.tool === 'pen') drawPen(ctx, s);
    else if (s.tool === 'arrow') {
      const { from: a, to: b, heads = 'end' } = s;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const len = dist(a, b);
      const head = heads === 'none' ? 0 : Math.min(Math.max(14 * zOf(s), s.size * 3.2), len * (heads === 'both' ? 0.4 : 0.6));
      const back = head * 0.7;
      const start = heads === 'both' ? { x: a.x + Math.cos(ang) * back, y: a.y + Math.sin(ang) * back } : a;
      ctx.setLineDash(dashOf(s));
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(b.x - Math.cos(ang) * back, b.y - Math.sin(ang) * back);
      ctx.stroke();
      ctx.setLineDash([]);
      if (heads !== 'none') {
        ctx.lineWidth = Math.min(s.size, 4 * zOf(s));
        arrowHead(ctx, b, ang, head);
        if (heads === 'both') arrowHead(ctx, a, ang + Math.PI, head);
      }
    } else {
      const r = rectOf(s.from, s.to);
      ctx.beginPath();
      if (s.tool === 'ellipse') ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
      else if (s.tool === 'rect' && s.round) roundRect(ctx, r.x, r.y, r.w, r.h, Math.max(8 * zOf(s), Math.min(r.w, r.h) * 0.18));
      else {
        polyOf(s.tool, r).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
      }
      if (s.fill) {
        ctx.globalAlpha = s.fill === 'soft' ? 0.22 : 1;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.setLineDash(dashOf(s));
      ctx.stroke();
    }
    ctx.restore();
  }

  // Texte : mêmes mesures que l'app (interligne 1,25, marge 0,3).
  const fontOf = (t) => `${t.italic ? 'italic ' : ''}${t.bold ? 700 : 400} ${t.size}px ${FONT}`;
  const padOf = (size) => Math.round(size * 0.3);
  function contrastOf(hex) {
    const n = parseInt(hex.slice(1), 16);
    return (((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) > 150 ? '#0f0f0f' : '#ffffff';
  }
  const soft = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, 0.22)`;
  };
  function layoutText(s) {
    bctx.save();
    bctx.font = fontOf(s);
    const lines = s.text.split('\n');
    const widths = lines.map((l) => bctx.measureText(l).width);
    const m = bctx.measureText('Hg');
    bctx.restore();
    const lh = Math.round(s.size * 1.25);
    const asc = m.fontBoundingBoxAscent || s.size * 0.8;
    const desc = m.fontBoundingBoxDescent || s.size * 0.2;
    return { lines, widths, w: Math.max(0, ...widths), h: lines.length * lh, lh, baseline: (lh - (asc + desc)) / 2 + asc };
  }
  const layoutOf = (s) => s.layout || (s.layout = layoutText(s));
  function textBox(s) {
    const L = layoutOf(s);
    const p = padOf(s.size);
    return { x: s.x - p, y: s.y - p, w: L.w + p * 2, h: L.h + p * 2 };
  }
  function drawText(ctx, s) {
    const L = layoutOf(s);
    ctx.save();
    if (s.bg === 'soft' || s.bg === 'fill') {
      const b = textBox(s);
      ctx.fillStyle = s.bg === 'soft' ? soft(s.color) : s.color;
      ctx.beginPath();
      roundRect(ctx, b.x, b.y, b.w, b.h, Math.max(4, padOf(s.size) * 0.8));
      ctx.fill();
    }
    ctx.font = fontOf(s);
    ctx.lineJoin = 'round';
    L.lines.forEach((line, i) => {
      const y = s.y + i * L.lh + L.baseline;
      if (s.bg === 'halo') {
        ctx.strokeStyle = contrastOf(s.color);
        ctx.lineWidth = Math.max(2, s.size * 0.14);
        ctx.strokeText(line, s.x, y);
      }
      ctx.fillStyle = s.bg === 'fill' ? contrastOf(s.color) : s.color;
      ctx.fillText(line, s.x, y);
      if (s.underline && L.widths[i]) ctx.fillRect(s.x, y + Math.max(2, s.size * 0.1), L.widths[i], Math.max(1, s.size / 16));
    });
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Sticky : un dessin accroché suit sa fenêtre et son défilement. Toile : il suit sa vue.
  // offsetOf donne le passage à l'écran : point × k + (x, y).
  // -------------------------------------------------------------------------
  function offsetOf(s) {
    if (s.board) return boardView();
    if (!s.pin) return { x: 0, y: 0, k: 1 };
    const w = wins[s.pin.id];
    return { x: w.x - s.pin.x, y: w.y - s.pin.y - (scrollOf(w) - s.pin.scroll), k: 1 };
  }
  const clientOf = (w) => ({ x: w.x, y: w.y + 38, w: w.w, h: w.h - 38 });
  function pointsOf(s) {
    if (s.tool === 'pen') return s.points;
    if (s.tool === 'arrow') return [s.from, s.to];
    if (s.tool === 'text') return polyOf('rect', textBox(s));
    return polyOf(s.tool, rectOf(s.from, s.to));
  }
  function boundsOf(s) {
    const pts = pointsOf(s);
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  function windowAt(p) {
    for (let i = order.length - 1; i >= 0; i--) {
      const w = wins[order[i]];
      if (!w.min && inBox(w, p)) return w;
    }
    return null;
  }
  function pinNew(s) {
    if (!state.sticky || s.board) return;
    const b = boundsOf(s);
    const w = windowAt({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
    if (!w) return;
    const c = clientOf(w);
    // Tout entier dans la page : en défilant, il passe sous la barre de titre.
    const inside = !!w.sc && b.x >= c.x && b.y >= c.y && b.x + b.w <= c.x + c.w && b.y + b.h <= c.y + c.h;
    s.pin = { id: w.id, x: w.x, y: w.y, scroll: scrollOf(w), inside };
    if (!pinnedBefore) toast(`Accroché à <kbd>${w.app}</kbd>`, 1600);
    pinnedBefore = true;
  }
  function drawPinned(ctx, s) {
    const w = wins[s.pin.id];
    if (w.min) return;
    const o = offsetOf(s);
    const c = s.pin.inside ? clientOf(w) : w;
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, c.x, c.y, c.w, c.h, s.pin.inside ? 0 : 10);
    ctx.clip();
    for (const id of order.slice(order.indexOf(w.id) + 1)) {
      const f = wins[id];
      if (f.min) continue;
      ctx.beginPath();
      ctx.rect(-50, -50, W + 100, H + 100);
      roundRect(ctx, f.x, f.y, f.w, f.h, 10);
      ctx.clip('evenodd');
    }
    ctx.translate(o.x, o.y);
    drawStroke(ctx, s);
    ctx.restore();
  }

  let dirty = 0;
  const invalidate = () => dirty || (dirty = requestAnimationFrame(render));
  function render() {
    dirty = 0;
    bctx.clearRect(0, 0, W, H);
    for (const s of strokes) {
      if (s.board || (edit && edit.src === s)) continue;
      if (s.pin) drawPinned(bctx, s);
      else drawStroke(bctx, s);
    }
    renderBoard();
    renderLive();
  }
  function renderLive() {
    if (fade) return;
    lctx.clearRect(0, 0, W, H);
    if (current) {
      // Le tracé reste de son côté : sur la feuille, ou en dessous d'elle.
      lctx.save();
      if (boardShown()) {
        const a = current.board ? sheetBox() : board;
        lctx.beginPath();
        if (!current.board) lctx.rect(-50, -50, W + 100, H + 100);
        lctx.rect(a.x, a.y, a.w, a.h);
        lctx.clip('evenodd');
      }
      drawStroke(lctx, current);
      lctx.restore();
    }
    lctx.save();
    if (boardShown() && [...selected].some((id) => strokes.some((s) => s.id === id && s.board))) {
      const a = sheetBox();
      lctx.beginPath();
      lctx.rect(a.x, a.y, a.w, a.h);
      lctx.clip();
    }
    if (gesture && gesture.type === 'marquee') {
      const r = rectOf(gesture.start, gesture.end);
      lctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
      lctx.fillRect(r.x, r.y, r.w, r.h);
      lctx.setLineDash([5, 4]);
      lctx.strokeStyle = '#2563eb';
      lctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w, r.h);
      lctx.setLineDash([]);
    }
    for (const s of strokes) {
      if (!selected.has(s.id)) continue;
      const b = boundsOf(s);
      const o = offsetOf(s);
      const m = s.tool === 'text' || s.tool === 'image' ? 0 : (s.size * o.k) / 2 + 4;
      for (const [c, w] of [['rgba(255, 255, 255, 0.85)', 3], ['#2563eb', 1.5]]) {
        lctx.strokeStyle = c;
        lctx.lineWidth = w;
        lctx.strokeRect(b.x * o.k + o.x - m, b.y * o.k + o.y - m, b.w * o.k + m * 2, b.h * o.k + m * 2);
      }
    }
    lctx.restore();
  }

  // -------------------------------------------------------------------------
  // Historique
  // -------------------------------------------------------------------------
  function snapshot() {
    undoStack.push(strokes);
    if (undoStack.length > 60) undoStack.shift();
    redoStack = [];
  }
  function setStrokes(next) {
    strokes = next;
    selected.forEach((id) => strokes.some((s) => s.id === id) || selected.delete(id));
    invalidate();
    updateBar();
  }
  // Annuler un geste fait sur la toile la rouvre si elle est masquée.
  function travel(next) {
    const on = (l) => l.filter((s) => s.board);
    const a = on(strokes);
    const b = on(next);
    if (!board.open && (a.length !== b.length || a.some((s, i) => s !== b[i]))) toggleBoard();
    setStrokes(next);
  }
  function undo() {
    if (!undoStack.length) return;
    redoStack.push(strokes);
    travel(undoStack.pop());
  }
  function redo() {
    if (!redoStack.length) return;
    undoStack.push(strokes);
    travel(redoStack.pop());
  }
  let fade = 0;
  function endFade() {
    if (!fade) return;
    clearTimeout(fade);
    fade = 0;
    live.classList.remove('is-fading');
    invalidate();
  }
  // Une toile masquée garde son contenu.
  const clearable = (s) => !s.board || board.open;
  function clearAll(gone = clearable) {
    if (!strokes.some(gone)) return;
    endFade();
    if (!skip && !reduced.matches) {
      // Les traits s'effacent en fondu sur le calque du dessus.
      lctx.clearRect(0, 0, W, H);
      lctx.drawImage(base, 0, 0, W, H);
      if (boardShown()) {
        const a = sheetBox();
        lctx.clearRect(board.x, board.y, board.w, board.h);
        if (bcv.width) lctx.drawImage(bcv, a.x, a.y, a.w, a.h);
      }
      live.classList.add('is-fading');
      fade = setTimeout(endFade, 260);
    }
    snapshot();
    setStrokes(strokes.filter((s) => !gone(s)));
  }
  function deleteSelection() {
    if (!selected.size) return;
    snapshot();
    setStrokes(strokes.filter((s) => !selected.has(s.id)));
  }

  // -------------------------------------------------------------------------
  // Barre d'outils
  // -------------------------------------------------------------------------
  // Tout clic dans l'interface passe par ici : la personne prend la main au passage.
  function button(cls, html, title, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.innerHTML = html;
    b.title = title;
    b.setAttribute('aria-label', title);
    act(b, onClick);
    return b;
  }
  function act(b, onClick) {
    b.fbdAct = onClick;
    b.addEventListener('click', () => {
      if (blockedTouch()) return nudge();
      if (who !== 'user') takeover({ keepTool: true });
      touchUser();
      onClick();
    });
  }
  const group = (n) => $(`[data-g="${n}"]`);

  const toolBtns = {};
  for (const t of TOOLS) {
    const b = button(`fbd-tbtn${t.id === 'select' ? ' fbd-wide' : ''}`, ICONS[t.id], `${t.label} (${t.key})`, () => {
      const again = state.tool === t.id;
      setTool(t.id);
      if (t.id === 'eraser' && (again || who === 'user')) togglePop(eraserPop);
    });
    toolBtns[t.id] = b;
    if (t.id === 'eraser') {
      const pick = document.createElement('div');
      pick.className = 'fbd-pick';
      group('tools').append(pick);
      pick.append(b);
      b.insertAdjacentHTML('beforeend', '<span class="fbd-mark"></span>');
      pick.insertAdjacentHTML(
        'beforeend',
        `<div class="fbd-pop fbd-epop" hidden><div class="fbd-sp-title">Gomme</div>${seg('eraser')}<div class="fbd-note"><kbd>E</kbd> encore une fois&nbsp;: changer de mode.</div></div>`
      );
      continue;
    }
    group('tools').append(b);
    if (t.id === 'pen') {
      const pick = document.createElement('div');
      pick.className = 'fbd-pick';
      group('tools').append(pick);
      pick.append(
        button('fbd-tbtn fbd-sbtn', '', 'Formes (F)', () => {
          if (!isShapeTool(state.tool)) setTool(shapeOf(state.shape.kind).tool);
          togglePop(shapePop);
        })
      );
      pick.insertAdjacentHTML(
        'beforeend',
        `<div class="fbd-pop fbd-spop" hidden><div class="fbd-sp-head"><b>Formes</b><canvas class="fbd-prev"></canvas></div><div class="fbd-kinds"></div><div class="fbd-rows">
          <div class="fbd-row"><div class="fbd-lab">Trait</div>${seg('dash')}</div><div class="fbd-row" data-row="fill"><div class="fbd-lab">Remplissage</div>${seg('fill')}</div>
          <div class="fbd-row" data-row="round"><div class="fbd-lab">Coins</div>${seg('round')}</div><div class="fbd-row"><div class="fbd-lab">Épaisseur</div>${seg('size')}</div>
          <div class="fbd-note"><kbd>⇧</kbd> pendant le tracé&nbsp;: carré, cercle, angle de 15°.</div></div></div>`
      );
    }
  }
  const shapeBtn = $('.fbd-sbtn');
  const shapePop = $('.fbd-spop');
  const eraserPop = $('.fbd-epop');
  const pops = [shapePop, colorPop, eraserPop];
  for (const k of SHAPES) {
    const b = button('fbd-tbtn', ICONS[k.id], `${k.label}${k.key ? ` (${k.key})` : ''}`, () => setShape({ kind: k.id }));
    b.dataset.kind = k.id;
    $('.fbd-kinds').append(b);
  }
  const SEGS = {
    dash: [['solid', 'Plein'], ['dash', 'Tirets'], ['dot', 'Pointillés']],
    fill: [['none', 'Aucun'], ['soft', 'Léger'], ['solid', 'Plein']],
    round: [[false, 'Droits'], [true, 'Arrondis']],
    size: [2, 3, 6, 9, 12, 18].map((n) => [n, `${n}`]),
    eraser: [['object', 'Forme entière'], ['partial', 'Au passage']],
  };
  for (const id of Object.keys(SEGS)) {
    for (const [v, label] of SEGS[id]) {
      const b = button('fbd-segb', label, id === 'size' ? `Épaisseur ${label} px` : label, () => (id === 'size' || id === 'eraser' ? setState({ [id]: v }) : setShape({ [id]: v })));
      b.fbdVal = v;
      $(`[data-seg="${id}"]`).append(b);
    }
  }
  PALETTE.forEach((c, i) => {
    const b = button('fbd-swatch', '<i></i>', `${COLOR_NAMES[i]} (${i + 1})`, () => setState({ color: c }));
    b.style.setProperty('--c', c);
    b.dataset.color = c;
    $('.fbd-sw').append(b);
  });
  SIZES.forEach((n, i) => {
    const d = [5, 8, 12][i];
    const b = button('fbd-size', `<i style="width:${d}px;height:${d}px"></i>`, `Épaisseur ${n} px`, () => setState({ size: n }));
    b.fbdVal = n;
    group('sizes').append(b);
  });
  const undoBtn = button('fbd-tbtn', ICONS.undo, `Annuler (${MOD}Z)`, undo);
  const redoBtn = button('fbd-tbtn fbd-wide', ICONS.redo, `Rétablir (${MOD}⇧Z)`, redo);
  const trashBtn = button('fbd-tbtn', ICONS.trash, 'Tout effacer (C)', () => (selected.size ? deleteSelection() : clearAll()));
  group('actions').append(undoBtn, redoBtn, trashBtn);
  // Pilule de l'outil actif : une seule, qui glisse d'un bouton à l'autre.
  const slideEl = document.createElement('i');
  slideEl.className = 'fbd-slide';
  group('tools').prepend(slideEl);
  let slideAt = null;
  // offsetLeft/Top ignorent les transformations en cours (barre qui arrive, bouton pressé).
  function placeSlide(jump) {
    const b = isShapeTool(state.tool) ? shapeBtn : toolBtns[state.tool];
    if (b === slideAt && !jump) return;
    let x = 0;
    let y = 0;
    for (let el = b; el && el !== slideEl.parentNode; el = el.offsetParent) {
      x += el.offsetLeft;
      y += el.offsetTop;
    }
    slideEl.classList.toggle('is-glide', !jump && !!slideAt && state.mode === 'draw');
    slideEl.style.width = `${b.offsetWidth}px`;
    slideEl.style.height = `${b.offsetHeight}px`;
    slideEl.style.transform = `translate(${x}px, ${y}px)`;
    // Pas encore mis en page : on replacera sans glisser.
    slideAt = b.offsetWidth ? b : null;
  }
  act(paletteBtn, () => togglePop(colorPop));
  act(stickyBtn, toggleSticky);
  act(boardBtn, toggleBoard);
  act($('.fbd-x'), exitDraw);

  // Barre Texte : taille, style, fond.
  const tsize = document.createElement('span');
  tsize.className = 'fbd-tsize';
  group('tsize').append(
    button('fbd-tbtn fbd-sm', ICONS.minus, 'Plus petit', () => bumpText(-1)),
    tsize,
    button('fbd-tbtn fbd-sm', ICONS.plus, 'Plus grand', () => bumpText(1))
  );
  for (const [k, h, t] of [['bold', '<b>B</b>', 'Gras'], ['italic', '<em>I</em>', 'Italique'], ['underline', '<u>U</u>', 'Souligné']]) {
    const b = button('fbd-tbtn fbd-glyph', h, t, () => setText({ [k]: !state.text[k] }));
    b.dataset.ts = k;
    group('tstyle').append(b);
  }
  for (const [k, t] of [['none', 'Sans fond'], ['halo', 'Contour (lisible sur tout fond)'], ['soft', 'Fond léger'], ['fill', 'Fond plein']]) {
    const b = button('fbd-tbtn', `<span class="fbd-bgp" data-bg="${k}">A</span>`, t, () => setText({ bg: k }));
    b.dataset.tb = k;
    group('tbg').append(b);
  }
  const bumpText = (d) => setText({ size: clamp(state.text.size + d * (state.text.size >= 32 ? 4 : 2), 8, 200) });
  function setText(patch) {
    Object.assign(state.text, patch);
    if (edit) {
      Object.assign(edit.s, state.text);
      placeEditor();
    }
    updateBar();
  }

  // Choix actif : la classe pour l'œil, aria-pressed pour les lecteurs d'écran.
  function mark(b, on) {
    b.classList.toggle('is-on', !!on);
    b.setAttribute('aria-pressed', String(!!on));
  }
  function updateBar() {
    const st = state;
    for (const id in toolBtns) {
      toolBtns[id].classList.toggle('is-on', st.tool === id);
      toolBtns[id].setAttribute('aria-pressed', String(st.tool === id));
    }
    const onShape = isShapeTool(st.tool);
    placeSlide();
    shapeBtn.innerHTML = `${ICONS[st.shape.kind]}<span class="fbd-mark"></span>`;
    shapeBtn.classList.toggle('is-on', onShape || !shapePop.hidden);
    shapeBtn.setAttribute('aria-pressed', String(onShape));
    paletteBtn.classList.toggle('is-on', !colorPop.hidden);
    paletteBtn.setAttribute('aria-expanded', String(!colorPop.hidden));
    app.style.setProperty('--fbd-c', st.color);
    app.style.setProperty('--fbd-csoft', soft(st.color));
    app.style.setProperty('--fbd-ink', contrastOf(st.color));
    for (const b of $$('.fbd-swatch')) mark(b, b.dataset.color === st.color);
    for (const b of $$('.fbd-size')) mark(b, b.fbdVal === st.size);
    stickyBtn.classList.toggle('is-stuck', st.sticky);
    stickyBtn.setAttribute('aria-checked', String(st.sticky));
    undoBtn.disabled = !undoStack.length;
    redoBtn.disabled = !redoStack.length;
    trashBtn.disabled = !strokes.some(clearable);
    boardBtn.classList.toggle('is-stuck', board.open);
    boardBtn.setAttribute('aria-pressed', String(board.open));
    updateBoard();
    if (!shapePop.hidden) renderShapePop();
    for (const b of $('[data-seg="eraser"]').children) mark(b, b.fbdVal === st.eraser);
    tsize.textContent = st.text.size;
    for (const b of $$('[data-ts]')) mark(b, st.text[b.dataset.ts]);
    for (const b of $$('[data-tb]')) mark(b, st.text.bg === b.dataset.tb);
    screen.classList.toggle('is-draw', st.mode === 'draw');
    screen.classList.toggle('is-mouse', st.tool === 'mouse');
    screen.classList.toggle('is-text', st.tool === 'text');
    screen.classList.toggle('is-user', who === 'user');
    // Fenêtres manipulables : outil Souris, ou mode dessin quitté.
    screen.classList.toggle('is-free', who === 'user' && (st.mode === 'off' || st.tool === 'mouse'));
    updateRing();
  }
  function setState(patch) {
    Object.assign(state, patch);
    if (edit && 'color' in patch) {
      edit.s.color = patch.color;
      placeEditor();
    }
    if (selected.size && ('color' in patch || 'size' in patch)) {
      snapshot();
      setStrokes(strokes.map((s) => (!selected.has(s.id) ? s : { ...s, ...('color' in patch ? { color: patch.color } : s.tool !== 'text' && s.tool !== 'image' && { size: patch.size / offsetOf(s).k, z: 1 / offsetOf(s).k }) })));
    }
    updateBar();
  }
  let lastTool = 'pen'; // celui que la souris rend
  function setTool(id) {
    if (state.tool === id) return;
    commitText();
    if (id !== 'mouse') lastTool = id;
    if (id !== 'select') selected.clear();
    state.tool = id;
    if (!isShapeTool(id)) closePops();
    else if (!eraserPop.hidden) closePops();
    updateBar();
    invalidate();
    if (id === 'mouse') hint(narrow ? 'Mode souris&nbsp;: déplace et fais défiler' : 'Mode souris&nbsp;: déplace et fais défiler les fenêtres · choisis un outil pour reprendre le dessin', 3600);
    else if (id === 'text') hint(narrow ? 'Touche l’écran pour écrire' : 'Clique ou tape pour écrire · <kbd>Échap</kbd> valider', 3000);
    else if (id === 'select') hint('Clique ou entoure pour sélectionner · glisse pour déplacer · <kbd>⌫</kbd> supprimer', 3200);
    else hintEl.classList.remove('is-show');
  }
  function setShape(patch) {
    Object.assign(state.shape, patch);
    if ('kind' in patch) setTool(shapeOf(patch.kind).tool);
    updateBar();
  }
  function shapeProps() {
    const { kind, dash, fill, round } = state.shape;
    const k = shapeOf(kind);
    return {
      ...(dash !== 'solid' && { dash }),
      ...(k.tool === 'arrow' && k.heads !== 'end' && { heads: k.heads }),
      ...(k.tool !== 'arrow' && fill !== 'none' && { fill }),
      ...(k.tool === 'rect' && round && { round }),
    };
  }
  function renderShapePop() {
    const st = state.shape;
    const k = shapeOf(st.kind);
    for (const b of $('.fbd-kinds').children) mark(b, b.dataset.kind === st.kind);
    for (const id of Object.keys(SEGS)) {
      const v = id === 'size' || id === 'eraser' ? state[id] : st[id];
      for (const b of $(`[data-seg="${id}"]`).children) mark(b, b.fbdVal === v);
    }
    $('[data-row="fill"]').classList.toggle('is-off', k.tool === 'arrow');
    $('[data-row="round"]').classList.toggle('is-off', k.tool !== 'rect');
    const cv = $('.fbd-prev');
    const w = 112;
    const h = 64;
    cv.width = w * 2;
    cv.height = h * 2;
    const ctx = cv.getContext('2d');
    ctx.scale(2, 2);
    const size = Math.min(state.size, 9);
    const m = 10 + size;
    const e = (h - 2 * m) * 0.8;
    drawStroke(ctx, {
      tool: k.tool,
      color: state.color,
      size,
      from: k.tool === 'arrow' ? { x: m, y: h - m } : { x: w / 2 - e, y: m },
      to: k.tool === 'arrow' ? { x: w - m, y: m } : { x: w / 2 + e, y: h - m },
      ...shapeProps(),
    });
  }
  function togglePop(pop) {
    const open = pop.hidden;
    closePops();
    if (!open) return;
    pop.classList.remove('is-out');
    pop.hidden = false;
    // Le panneau reste entier dans l'écran.
    pop.style.setProperty('--dx', '0px');
    // Mesure sans l'animation d'entrée, qui fausserait la boîte.
    pop.style.animation = 'none';
    const b = box(pop);
    pop.style.animation = '';
    pop.style.setProperty('--dx', `${Math.max(8 - b.x, Math.min(0, W - 8 - b.x - b.w))}px`);
    updateBar();
  }
  function closePops() {
    if (pops.every((pop) => pop.hidden)) return false;
    for (const pop of pops) {
      if (pop.hidden) continue;
      pop.hidden = true; // l'état change tout de suite, seule l'image s'attarde
      if (skip || reduced.matches) continue;
      pop.classList.add('is-out');
      clearTimeout(pop.fbdOut);
      pop.fbdOut = setTimeout(() => pop.classList.remove('is-out'), 120);
    }
    updateBar();
    return true;
  }
  function toggleSticky() {
    state.sticky = !state.sticky;
    updateBar();
    if (state.sticky) toast(narrow ? 'Sticky activé' : 'Sticky activé · les dessins collent à la fenêtre', 2600);
    else toast(narrow ? 'Sticky désactivé' : 'Sticky désactivé · les nouveaux dessins restent libres', 1600);
  }

  function chip(el, html, ms) {
    if (skip || (narrow && who !== 'user')) return; // au téléphone, la place va au dessin
    el.innerHTML = html;
    el.classList.add('is-show');
    clearTimeout(el.fbdT);
    el.fbdT = setTimeout(() => el.classList.remove('is-show'), ms);
  }
  const hint = (html, ms) => {
    if (!skip) toastEl.classList.remove('is-show');
    chip(hintEl, html, ms);
  };
  function toast(html, ms) {
    if (!skip) hintEl.classList.remove('is-show');
    chip(toastEl, html, ms);
  }

  function enterDraw() {
    state.mode = 'draw';
    if (state.tool === 'mouse') state.tool = 'pen';
    if (board.open) showBoard();
    invalidate();
    updateBar();
    if (who === 'user') {
      hint(armed && !hasFine ? 'Dessine avec le doigt' : `<kbd>Échap</kbd> quitter · <kbd>${MOD}Z</kbd> annuler · <kbd>M</kbd> souris · <kbd>S</kbd> sticky · <kbd>B</kbd> toile`, 3600);
    }
    updateControls();
  }
  function exitDraw() {
    commitText();
    closePops();
    selected.clear();
    hideBoard();
    state.mode = 'off';
    hintEl.classList.remove('is-show');
    toastEl.classList.remove('is-show');
    // Comme dans l'app : les dessins accrochés restent, la toile garde les siens, les autres s'en vont.
    clearAll((s) => !s.pin && !s.board);
    undoStack = [];
    redoStack = [];
    updateBar();
    updateControls();
  }

  // -------------------------------------------------------------------------
  // Gestes : mêmes fonctions pour la personne et pour la démo automatique
  // -------------------------------------------------------------------------
  const eraserRadius = () => Math.max(8, state.size * 2);
  function segDist(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = dx * dx + dy * dy;
    const t = l ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l, 0, 1) : 0;
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  }
  function pathDist(p, pts) {
    let d = dist(p, pts[0]);
    for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(p, pts[i - 1], pts[i]));
    return d;
  }
  // Applique fn à tous les points d'un élément, et k à ses tailles.
  function mapStroke(s, fn, k = 1) {
    const mv = (q) => ({ ...q, ...fn(q) });
    const cuts = s.cuts && s.cuts.map((c) => ({ r: c.r * k, pts: c.pts.map(mv) }));
    const out = { ...s, size: s.size * k, ...(cuts && { cuts }) };
    if (s.tool === 'text') return Object.assign(out, fn(s), { layout: k === 1 ? s.layout : null });
    if (s.points) out.points = s.points.map(mv);
    return Object.assign(out, { from: mv(s.from), to: mv(s.to) });
  }
  // Un élément n'est atteint que de son côté : sur la feuille, ou hors d'elle.
  function reachable(s, p) {
    if (!boardShown()) return !s.board;
    return s.board ? inBox(sheetBox(), p) : !inBox(board, p);
  }
  function hits(s, p, r) {
    if (!reachable(s, p)) return false;
    // Caché par une autre fenêtre : on ne peut pas l'attraper.
    if (s.pin && (wins[s.pin.id].min || (inBox(wins[s.pin.id], p) && windowAt(p) !== wins[s.pin.id]))) return false;
    const o = offsetOf(s);
    const q = { x: (p.x - o.x) / o.k, y: (p.y - o.y) / o.k };
    r /= o.k;
    if (s.cuts && s.cuts.some((c) => pathDist(q, c.pts) < c.r)) return false;
    if (s.tool === 'text') return inBox(textBox(s), q, r / 2);
    if (s.tool === 'image') return inBox(rectOf(s.from, s.to), q);
    const pts = pointsOf(s);
    if (s.fill && inBox(boundsOf(s), q)) return true;
    const reach = r + s.size / 2;
    if (pts.length === 1) return dist(pts[0], q) <= reach;
    const n = isBox(s) ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) if (segDist(q, pts[i], pts[(i + 1) % pts.length]) <= reach) return true;
    return false;
  }
  const itemAt = (p, r = 6) => strokes.slice().reverse().find((s) => hits(s, p, r));
  // Au passage : le chemin de la gomme s'ajoute aux coups de chaque élément touché.
  function erasePart(p) {
    const a = erasing.last || p;
    erasing.last = p;
    const R = eraserRadius();
    const mid = { x: (a.x + p.x) / 2, y: (a.y + p.y) / 2 };
    let touched = false;
    const next = strokes.map((s) => {
      if (s.tool === 'image' || ![a, mid, p].some((q) => hits(s, q, R))) return s;
      touched = true;
      const o = offsetOf(s);
      const at = (q) => ({ x: (q.x - o.x) / o.k, y: (q.y - o.y) / o.k });
      const from = at(a);
      const cuts = (s.cuts || []).slice();
      const c = cuts[cuts.length - 1];
      const end = c && c.pts[c.pts.length - 1];
      if (end && erasing.ids.has(s.id) && dist(end, from) < 0.01) cuts[cuts.length - 1] = { r: c.r, pts: [...c.pts, at(p)] };
      else cuts.push({ r: R / o.k, pts: [from, at(p)] });
      erasing.ids.add(s.id);
      return { ...s, cuts };
    });
    if (!touched) return;
    if (!erasing.done) snapshot();
    erasing.done = true;
    setStrokes(next);
  }
  function eraseAt(p) {
    if (state.eraser === 'partial') return erasePart(p);
    const left = strokes.filter((s) => s.tool === 'image' || !hits(s, p, eraserRadius()));
    if (left.length === strokes.length) return;
    if (!erasing.done) snapshot();
    erasing.done = true;
    setStrokes(left);
  }
  function constrain(a, b, tool) {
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

  function inputDown(p) {
    endFade();
    closePops();
    if (edit) {
      commitText();
      if (state.tool === 'text') return void (gesture = { type: 'none' });
    }
    if (state.tool === 'eraser') {
      erasing = { ids: new Set() };
      return eraseAt(p);
    }
    if (state.tool === 'text') return void (gesture = { type: 'text', start: p });
    if (state.tool === 'select') {
      const it = itemAt(p);
      if (it && !selected.has(it.id)) selected = new Set([it.id]);
      if (!it) selected.clear();
      gesture = it ? { type: 'move', start: p, from: strokes } : { type: 'marquee', start: p, end: p, board: onBoard(p) };
      return renderLive();
    }
    current = { id: ++lastId, tool: state.tool, color: state.color, size: state.size, ...(isShapeTool(state.tool) && shapeProps()), points: [p], from: p, to: p, ...(onBoard(p) && { board: true, raw: true }) };
    renderLive();
  }
  function inputMove(p, shift) {
    if (erasing) return eraseAt(p);
    if (gesture) {
      if (gesture.type === 'marquee') gesture.end = p;
      if (gesture.type === 'move') {
        const dx = p.x - gesture.start.x;
        const dy = p.y - gesture.start.y;
        if (!gesture.moved && Math.hypot(dx, dy) < 3) return;
        if (!gesture.moved) snapshot();
        gesture.moved = true;
        setStrokes(gesture.from.map((s) => {
          if (!selected.has(s.id)) return s;
          const { k } = offsetOf(s);
          return mapStroke(s, (q) => ({ x: q.x + dx / k, y: q.y + dy / k }));
        }));
        return;
      }
      return renderLive();
    }
    if (!current) return;
    if (current.tool === 'pen') {
      const last = current.points[current.points.length - 1];
      if (dist(last, p) < 1) return;
      current.points.push(p);
    } else current.to = shift ? constrain(current.from, p, current.tool) : p;
    renderLive();
  }
  function inputUp(p) {
    if (erasing) return void (erasing = null);
    if (gesture) {
      const g = gesture;
      gesture = null;
      if (g.type === 'text' && p && dist(g.start, p) < 8) openText(p);
      if (g.type === 'marquee') {
        const r = rectOf(g.start, g.end);
        for (const s of strokes) {
          if (!!s.board !== g.board) continue;
          const b = boundsOf(s);
          const o = offsetOf(s);
          const x = b.x * o.k + o.x;
          const y = b.y * o.k + o.y;
          if (x < r.x + r.w && x + b.w * o.k > r.x && y < r.y + r.h && y + b.h * o.k > r.y && r.w + r.h > 6) selected.add(s.id);
        }
      }
      return renderLive();
    }
    if (!current) return;
    let s = current;
    current = null;
    if (s.tool !== 'pen' && dist(s.from, s.to) < 3) return renderLive();
    s = settle(s);
    pinNew(s);
    snapshot();
    setStrokes([...strokes, s]);
  }

  // Texte en cours de frappe : un champ aux mêmes mesures que le rendu final.
  function openText(p, ch = '') {
    const old = !ch && strokes.slice().reverse().find((s) => s.tool === 'text' && hits(s, p, 0));
    if (old) {
      const o = offsetOf(old);
      edit = { src: old, k: o.k, s: { ...old, x: old.x * o.k + o.x, y: old.y * o.k + o.y, size: Math.round(old.size * o.k), raw: !!old.board, layout: null } };
      const { bold, italic, underline, bg } = old;
      Object.assign(state.text, { size: edit.s.size, bold, italic, underline, bg });
      state.color = old.color;
    } else edit = { s: { id: ++lastId, tool: 'text', color: state.color, text: ch, x: p.x, y: p.y - Math.round(state.text.size * 0.625), ...state.text, ...(onBoard(p) && { board: true, raw: true }) } };
    area.value = edit.s.text;
    editEl.hidden = false;
    placeEditor();
    invalidate();
    updateBar();
    if (who === 'user') {
      area.focus({ preventScroll: true });
      area.setSelectionRange(area.value.length, area.value.length);
    }
  }
  function placeEditor() {
    const s = edit.s;
    s.layout = null;
    const L = layoutOf(s);
    const pad = padOf(s.size);
    const empty = !s.text;
    const w = Math.max(L.w, empty ? layoutText({ ...s, text: area.placeholder }).w : 2) + 3;
    editEl.style.cssText = `width:${w + pad * 2}px;height:${L.h + pad * 2}px;transform:translate(${s.x - pad}px,${s.y - pad}px);border-radius:${Math.max(4, pad * 0.8)}px`;
    editEl.dataset.bg = s.bg;
    area.style.cssText = `padding:${pad}px;font:${fontOf(s)};line-height:${L.lh}px;text-decoration:${s.underline ? 'underline' : 'none'};color:${s.bg === 'fill' ? contrastOf(inkOf(s)) : inkOf(s)}`;
    editEl.style.setProperty('--fbd-c', inkOf(s));
    editEl.style.setProperty('--fbd-csoft', soft(inkOf(s)));
    caret.style.cssText = `height:${Math.round(s.size * 1.15)}px;transform:translate(${pad + L.widths[L.lines.length - 1] + 1}px,${pad + (L.lines.length - 1) * L.lh + Math.round(s.size * 0.05)}px)`;
  }
  function commitText() {
    if (!edit) return;
    const { src } = edit;
    const same = src && src.text === edit.s.text && src.color === edit.s.color && Math.round(src.size * (edit.k || 1)) === edit.s.size && ['bold', 'italic', 'underline', 'bg'].every((k) => src[k] === edit.s[k]);
    const s = settle(edit.s);
    edit = null;
    editEl.hidden = true;
    s.layout = null;
    if (!src && !s.text.trim()) return invalidate();
    if (same) return invalidate();
    snapshot();
    delete s.pin;
    const rest = strokes.filter((x) => x !== src);
    if (!s.text.trim()) return setStrokes(rest);
    pinNew(s);
    setStrokes([...rest, s]);
  }
  area.addEventListener('input', () => {
    if (!edit) return;
    edit.s.text = area.value;
    placeEditor();
    touchUser();
  });
  area.addEventListener('blur', () => who === 'user' && setTimeout(() => document.activeElement !== area && document.hasFocus() && commitText(), 0));

  // -------------------------------------------------------------------------
  // Toile : une feuille posée sur l'écran (src/overlay/board.js)
  // -------------------------------------------------------------------------
  const headH = 36;
  const boardShown = () => board.open && state.mode === 'draw';
  const sheetBox = () => ({ x: board.x, y: board.y + headH, w: board.w, h: board.h - headH });
  const onBoard = (p) => boardShown() && inBox(sheetBox(), p);
  function boardView() {
    const { x, y, k } = board.view;
    return { x: board.x + x, y: board.y + headH + y, k };
  }
  function toBoard(p) {
    const v = boardView();
    return { x: (p.x - v.x) / v.k, y: (p.y - v.y) / v.k };
  }
  // Un élément de la toile se range dans les coordonnées de la feuille, à la fin du geste.
  function settle(s) {
    if (!s.raw) return s;
    const { k } = board.view;
    const out = mapStroke(s, toBoard, 1 / k);
    delete out.raw;
    if (s.tool === 'text') out.layout = null;
    else out.z = 1 / k;
    return out;
  }

  function boardHome() {
    if (narrow) return { x: 8, y: menuH() + 8, w: W - 16, h: H - menuH() - 8 - 68 };
    const y = H * 0.085;
    return { x: W * 0.13, y, w: W * 0.74, h: H - (W < 1080 ? 62 : 72) - 46 - 16 - y };
  }
  const pick4 = ({ x, y, w, h }) => ({ x, y, w, h });
  function placeBoard(rect) {
    Object.assign(board, rect);
    const a = sheetBox();
    boardEl.style.width = `${board.w}px`;
    boardEl.style.height = `${board.h}px`;
    boardEl.style.left = `${board.x}px`;
    boardEl.style.top = `${board.y}px`;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(a.w * dpr);
    const ch = Math.round(a.h * dpr);
    if (bcv.width !== cw) bcv.width = cw;
    if (bcv.height !== ch) bcv.height = ch;
    invalidate();
  }
  function renderBoard() {
    if (!boardShown()) return;
    const a = sheetBox();
    const { x, y, k } = board.view;
    const dpr = bcv.width / a.w;
    gctx.setTransform(1, 0, 0, 1, 0, 0);
    gctx.clearRect(0, 0, bcv.width, bcv.height);
    gctx.setTransform(k * dpr, 0, 0, k * dpr, x * dpr, y * dpr);
    for (const s of strokes) if (s.board && !(edit && edit.src === s)) drawStroke(gctx, s);
    // Le pointillé suit la vue ; il saute un cran quand il serait trop serré.
    let step = 22 * k;
    while (step < 14) step *= 2;
    while (step > 44) step /= 2;
    sheet.style.backgroundSize = `${step}px ${step}px`;
    sheet.style.backgroundPosition = `${x}px ${y}px`;
  }
  function updateBoard() {
    boardEl.classList.toggle('is-dark', board.dark);
    boardEl.classList.toggle('is-empty', !strokes.some((s) => s.board));
    const icon = board.dark ? 'sun' : 'moon';
    if (darkBtn.fbdIcon !== icon) {
      darkBtn.fbdIcon = icon;
      darkBtn.innerHTML = ICONS[icon];
      const title = board.dark ? 'Toile claire' : 'Toile sombre';
      darkBtn.title = title;
      darkBtn.setAttribute('aria-label', title);
    }
    const pct = `${Math.round(board.view.k * 100)}%`;
    if (zoomBtn.textContent !== pct) zoomBtn.textContent = pct;
  }
  function showBoard() {
    clearTimeout(boardEl.fbdT);
    boardEl.hidden = false;
    boardEl.classList.remove('is-out');
  }
  function hideBoard() {
    if (boardEl.hidden) return;
    clearTimeout(boardEl.fbdT);
    if (skip || reduced.matches) return void (boardEl.hidden = true);
    boardEl.classList.add('is-out');
    boardEl.fbdT = setTimeout(() => (boardEl.hidden = true), 170);
  }
  function toggleBoard() {
    commitText();
    selected.clear();
    board.open = !board.open;
    if (board.open) {
      if (state.mode !== 'draw') enterDraw();
      showBoard();
      toast(narrow ? 'Toile ouverte' : 'Molette&nbsp;: défiler · pincer&nbsp;: zoomer · <kbd>B</kbd> masquer', 3200);
    } else hideBoard();
    invalidate();
    updateBar();
  }
  function toggleDark() {
    board.dark = !board.dark;
    if (edit) placeEditor();
    updateBoard();
    invalidate();
  }
  function moveView(v) {
    board.view = v;
    updateBoard();
    invalidate();
  }
  const pan = (dx, dy) => moveView({ ...board.view, x: board.view.x + dx, y: board.view.y + dy });
  // Le point visé (dans l'écran) ne bouge pas ; sans point, c'est le centre de la feuille.
  function zoomTo(k, p) {
    commitText();
    const a = sheetBox();
    const c = p ? { x: p.x - a.x, y: p.y - a.y } : { x: a.w / 2, y: a.h / 2 };
    const v = board.view;
    k = clamp(k, 0.1, 8);
    moveView({ x: c.x - ((c.x - v.x) * k) / v.k, y: c.y - ((c.y - v.y) * k) / v.k, k });
  }
  function centerView() {
    const a = sheetBox();
    const bs = strokes.filter((s) => s.board).map(boundsOf);
    if (!bs.length) return { x: 0, y: 0, k: 1 };
    const x = Math.min(...bs.map((b) => b.x));
    const y = Math.min(...bs.map((b) => b.y));
    const w = Math.max(...bs.map((b) => b.x + b.w)) - x;
    const h = Math.max(...bs.map((b) => b.y + b.h)) - y;
    const k = clamp(Math.min(1, (a.w - 60) / (w || 1), (a.h - 60) / (h || 1)), 0.1, 1);
    return { x: a.w / 2 - (x + w / 2) * k, y: a.h / 2 - (y + h / 2) * k, k };
  }

  // Une image se pose au centre de la feuille, ou là où on la lâche.
  function addImage(img, p) {
    if (!board.open) toggleBoard();
    const a = sheetBox();
    const at = toBoard(p && inBox(a, p) ? p : { x: a.x + a.w / 2, y: a.y + a.h / 2 });
    const { k } = board.view;
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const f = Math.min(1, (a.w * 0.7) / k / iw, (a.h * 0.7) / k / ih);
    const s = { id: ++lastId, tool: 'image', board: true, img, size: 0, color: BLACK, from: { x: at.x - (iw * f) / 2, y: at.y - (ih * f) / 2 }, to: { x: at.x + (iw * f) / 2, y: at.y + (ih * f) / 2 } };
    snapshot();
    setStrokes([...strokes, s]);
    return s;
  }
  function addFiles(files, p) {
    for (const f of files) {
      if (!f.type.startsWith('image/')) continue;
      const img = new Image();
      img.onload = () => {
        // La photo est copiée à une taille raisonnable, puis le fichier est rendu.
        const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight, 1));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k));
        c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        if (who === 'user') addImage(c, p);
      };
      img.onerror = () => {
        URL.revokeObjectURL(img.src);
        toast('Image illisible', 1800);
      };
      img.src = URL.createObjectURL(f);
    }
  }
  fileEl.addEventListener('change', () => {
    addFiles([...fileEl.files]);
    fileEl.value = '';
  });
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  screen.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    boardEl.classList.toggle('is-drop', onBoard(point(e)));
  });
  screen.addEventListener('dragleave', () => boardEl.classList.remove('is-drop'));
  screen.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    boardEl.classList.remove('is-drop');
    if (who !== 'user') takeover({});
    if (state.mode === 'off') enterDraw();
    addFiles([...e.dataTransfer.files], point(e));
  });
  document.addEventListener('paste', (e) => {
    if (who !== 'user' || state.mode !== 'draw' || !hot() || e.target === area || !e.clipboardData) return;
    const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    e.preventDefault();
    touchUser();
    addFiles(files, pointer);
  });

  // Barre de titre de la feuille.
  const zoomBtn = button('fbd-bzoom notranslate', '100%', 'Revenir à 100 %', () => zoomTo(1));
  const imageBtn = button('fbd-tbtn', ICONS.image, 'Ajouter une image', () => fileEl.click());
  const darkBtn = button('fbd-tbtn', '', 'Toile sombre', toggleDark);
  $('.fbd-btools').append(
    button('fbd-tbtn', ICONS.minus, 'Dézoomer', () => zoomTo(board.view.k / 1.25)),
    zoomBtn,
    button('fbd-tbtn', ICONS.plus, 'Zoomer', () => zoomTo(board.view.k * 1.25)),
    imageBtn,
    button('fbd-tbtn', ICONS.center, 'Recentrer la vue sur le contenu', () => moveView(centerView())),
    darkBtn,
    button('fbd-tbtn', ICONS.x, 'Masquer la toile (B)', toggleBoard)
  );

  // Déplacer par la barre de titre, redimensionner par les bords : le contenu ne glisse pas.
  function boardDown(e, p) {
    const edge = e.target.dataset.e || '';
    commitText();
    closePops();
    boardDrag = { id: e.pointerId, p, edge, rect: pick4(board), view: board.view };
    screen.setPointerCapture(e.pointerId);
  }
  function dragBoard(p) {
    const { edge, rect: a, view } = boardDrag;
    const dx = p.x - boardDrag.p.x;
    const dy = p.y - boardDrag.p.y;
    const top = menuH();
    const r = { ...a };
    if (!edge) {
      r.x = clamp(a.x + dx, 0, W - a.w);
      r.y = clamp(a.y + dy, top, H - a.h);
    } else {
      const mw = Math.min(290, a.w);
      const mh = Math.min(160, a.h);
      if (edge.includes('e')) r.w = clamp(a.w + dx, mw, W - a.x);
      if (edge.includes('s')) r.h = clamp(a.h + dy, mh, H - a.y);
      if (edge.includes('w')) r.w = a.x + a.w - (r.x = clamp(a.x + dx, 0, a.x + a.w - mw));
      if (edge.includes('n')) r.h = a.y + a.h - (r.y = clamp(a.y + dy, top, a.y + a.h - mh));
      board.view = { ...view, x: view.x + a.x - r.x, y: view.y + a.y - r.y };
    }
    board.before = null;
    placeBoard(r);
  }
  boardHead.addEventListener('dblclick', (e) => {
    if (who !== 'user' || e.target.closest('button')) return;
    const full = { x: 0, y: menuH(), w: W, h: H - menuH() };
    const was = board.before;
    board.before = was ? null : pick4(board);
    placeBoard(was || full);
  });

  // Le schéma de la page, en image : c'est lui que la démo colle sur la toile.
  const schema = document.createElement('canvas');
  schema.width = 1280;
  schema.height = 688;
  {
    const img = new Image();
    img.onload = () => {
      schema.getContext('2d').drawImage(img, 0, 0, 1280, 688);
      invalidate();
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(DIAGRAM.trim().replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="688" '))}`;
  }

  // -------------------------------------------------------------------------
  // Fenêtres
  // -------------------------------------------------------------------------
  function placeWin(w) {
    w.el.style.transform = `translate3d(${w.x}px, ${w.y}px, 0)`;
    if (strokes.some((s) => s.pin)) invalidate();
  }
  function restack() {
    order.forEach((id, i) => {
      wins[id].el.style.zIndex = i + 1;
      wins[id].el.classList.toggle('is-front', i === order.length - 1);
    });
    $('.fbd-mb-app').textContent = wins[order[order.length - 1]].app;
    invalidate();
  }
  function raise(id) {
    if (order[order.length - 1] === id) return;
    order = order.filter((o) => o !== id).concat(id);
    restack();
  }
  function minimize(w, on) {
    const icon = $(`[data-open="${w.id}"]`);
    if (narrow || !icon) return;
    w.min = on;
    if (on) {
      const b = box(icon);
      w.el.style.transform = `translate3d(${b.x + b.w / 2 - w.w / 2}px, ${b.y - w.h / 2}px, 0) scale(.06)`;
      order = [w.id, ...order.filter((o) => o !== w.id)];
    }
    w.el.classList.add('is-genie');
    w.el.classList.toggle('is-min', on);
    if (!on) placeWin(w);
    restack();
    setTimeout(() => w.el.classList.remove('is-genie'), 420);
    invalidate();
  }
  function syncThumb(w) {
    if (!w.thumb) return;
    const { scrollTop, scrollHeight, clientHeight } = w.sc;
    const h = Math.max(24, (clientHeight * clientHeight) / scrollHeight);
    w.thumb.style.height = `${h}px`;
    w.thumb.style.transform = `translateY(${(scrollTop / Math.max(1, scrollHeight - clientHeight)) * (clientHeight - h - 6)}px)`;
    w.thumb.classList.add('is-show');
    clearTimeout(w.thumbT);
    w.thumbT = setTimeout(() => w.thumb.classList.remove('is-show'), 700);
  }
  for (const w of Object.values(wins)) {
    if (!w.sc) continue;
    w.sc.addEventListener('scroll', () => {
      if (!skip) syncThumb(w);
      if (strokes.some((s) => s.pin)) render(); // tout de suite : le trait reste collé à la page
    }, { passive: true });
  }

  function clickDesk(t) {
    const w = t.closest('.fbd-win') && wins[t.closest('.fbd-win').dataset.win];
    const open = t.closest('[data-open]');
    if (open) {
      const o = wins[open.dataset.open];
      if (o.min) minimize(o, false);
      raise(o.id);
      return;
    }
    if (!w) return;
    const light = t.closest('.fbd-lights i');
    if (light && light !== light.parentNode.lastElementChild) return minimize(w, true);
    const todoEl = t.closest('.fbd-todo');
    if (todoEl) todoEl.classList.toggle('is-done');
    const go = t.closest('[data-go]');
    if (go) {
      const el = go.dataset.go === 'top' ? null : w.el.querySelector(`[data-t="${go.dataset.go}"]`);
      w.sc.scrollTo({ top: el ? w.sc.scrollTop + box(el).y - box(w.sc).y - 14 : 0, behavior: reduced.matches ? 'auto' : 'smooth' });
    }
    if (t.closest('.fbd-vplay')) setFilm(!film.on);
  }

  // Lecteur vidéo : les nuages dérivent, le temps avance.
  const film = { on: false, t: 134, timer: 0 };
  function setFilm(on) {
    film.on = on;
    $('.fbd-vplay').innerHTML = on ? ICONS.pause : ICONS.play;
    $('.fbd-film').classList.toggle('is-playing', on);
    clearInterval(film.timer);
    if (on) film.timer = setInterval(tickFilm, 1000);
    tickFilm(0);
  }
  function tickFilm(step) {
    if (step !== 0 && visible) film.t = (film.t + 1) % 480;
    const f = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    $('.fbd-vt').textContent = f(film.t);
    $('.fbd-vr').textContent = `-${f(480 - film.t)}`;
    $('.fbd-track i').style.transform = `scaleX(${film.t / 480})`;
  }

  // -------------------------------------------------------------------------
  // Souris, stylet, doigt
  // -------------------------------------------------------------------------
  let lastType = '';
  const blockedTouch = () => lastType === 'touch' && !armed;
  function nudge() {
    mainBtn.classList.remove('is-nudge');
    void mainBtn.offsetWidth;
    mainBtn.classList.add('is-nudge');
  }
  const UI = '.fbd-card, .fbd-pop, .fbd-pill, .fbd-edit, .fbd-btools';
  let press = null; // geste de dessin en cours
  let smooth = null; // lissage de la position et de la pression
  function penWidth(e, first) {
    if (e.pointerType !== 'pen' || !(e.pressure > 0)) return undefined;
    const p = first && e.pressure < 0.05 ? 0.3 : e.pressure;
    smooth.w = first ? p : smooth.w * 0.6 + p * 0.4;
    return Math.round((0.2 + 1.6 * clamp(smooth.w, 0, 1)) * 1000) / 1000;
  }

  screen.addEventListener('pointerdown', (e) => {
    lastType = e.pointerType;
    const t = e.target;
    if (t.closest(UI) || blockedTouch() || e.button > 0) return;
    if (press !== null || winDrag || boardDrag) return;
    const p = point(e);
    pointer = p;
    if (who !== 'user') takeover({ from: 'press' });
    touchUser();
    e.preventDefault();
    screen.focus({ preventScroll: true });
    if (boardShown() && t.closest('.fbd-bhead, .fbd-bedge')) return boardDown(e, p);
    if (onBoard(p) && state.tool === 'mouse') {
      // Comme dans l'app : toucher la feuille reprend le dessin. Au doigt, la souris la fait défiler.
      if (e.pointerType !== 'touch') return setTool(lastTool);
      boardDrag = { id: e.pointerId, pan: p };
      return screen.setPointerCapture(e.pointerId);
    }
    if (state.mode === 'draw' && state.tool !== 'mouse') {
      screen.setPointerCapture(e.pointerId);
      press = e.pointerId;
      smooth = { x: p.x, y: p.y, w: 0 };
      const w = state.tool === 'pen' ? penWidth(e, true) : undefined;
      inputDown(w === undefined ? p : { ...p, w });
      updateRing(e);
      return;
    }
    const el = t.closest('.fbd-win');
    if (!el) return;
    raise(el.dataset.win);
    if (t.closest('[data-drag]') && !t.closest('.fbd-lights')) {
      const w = wins[el.dataset.win];
      winDrag = { w, id: e.pointerId, dx: p.x - w.x, dy: p.y - w.y };
      screen.setPointerCapture(e.pointerId);
      el.classList.add('is-drag');
    }
  });
  function dragWin(w, x, y) {
    w.x = clamp(x, 90 - w.w, W - 90);
    w.y = clamp(y, menuH(), H - 60);
    placeWin(w);
  }
  screen.addEventListener('pointermove', (e) => {
    lastType = e.pointerType;
    if (who !== 'user') return;
    pointer = point(e);
    updateRing(e);
    if (winDrag && e.pointerId === winDrag.id) {
      touchUser();
      return dragWin(winDrag.w, pointer.x - winDrag.dx, pointer.y - winDrag.dy);
    }
    if (boardDrag && e.pointerId === boardDrag.id) {
      touchUser();
      if (!boardDrag.pan) return dragBoard(pointer);
      pan(pointer.x - boardDrag.pan.x, pointer.y - boardDrag.pan.y);
      return void (boardDrag.pan = pointer);
    }
    if (press !== e.pointerId) return;
    touchUser();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of evs.length ? evs : [e]) {
      const q = point(ev);
      if (current && current.tool === 'pen') {
        // Lissage léger, comme la main qui guide : le trait rattrape la pointe au relâché.
        smooth.x = lerp(smooth.x, q.x, 0.62);
        smooth.y = lerp(smooth.y, q.y, 0.62);
        const w = penWidth(ev);
        inputMove({ x: smooth.x, y: smooth.y, ...(w !== undefined && { w }) });
      } else inputMove(q, ev.shiftKey);
    }
  });
  function endPointer(e) {
    if (winDrag && e.pointerId === winDrag.id) {
      winDrag.w.el.classList.remove('is-drag');
      winDrag = null;
    }
    if (boardDrag && e.pointerId === boardDrag.id) boardDrag = null;
    if (press !== e.pointerId) return;
    press = null;
    const p = point(e);
    if (current && current.tool === 'pen' && current.points.length > 1) current.points.push({ ...current.points[current.points.length - 1], ...p });
    inputUp(e.type === 'pointerup' ? p : null);
    if (e.pointerType === 'touch') ringEl.classList.remove('is-show');
  }
  screen.addEventListener('pointerup', endPointer);
  screen.addEventListener('pointercancel', endPointer);
  screen.addEventListener('pointerleave', () => ringEl.classList.remove('is-show'));
  screen.addEventListener('click', (e) => {
    if (e.target.closest(UI)) return;
    if (blockedTouch()) return nudge();
    if (who === 'user' && (state.mode === 'off' || state.tool === 'mouse') && !(boardShown() && inBox(board, point(e)))) {
      // La capture du pointeur fait partir le clic de l'écran : on retrouve la vraie cible.
      const t = document.elementFromPoint(e.clientX, e.clientY);
      if (t && screen.contains(t)) clickDesk(t);
    }
  });
  // Molette sur la toile : elle défile ; pincement ou ⌘ : elle zoome.
  screen.addEventListener('wheel', (e) => {
    if (who !== 'user' || !hot() || !onBoard(point(e)) || e.target.closest('.fbd-card, .fbd-pop')) return;
    e.preventDefault();
    if (press !== null) return;
    touchUser();
    const u = e.deltaMode === 1 ? 16 : 1;
    if (e.ctrlKey || e.metaKey) return zoomTo(board.view.k * Math.exp(-clamp(e.deltaY * u, -60, 60) * 0.01), point(e));
    commitText();
    if (e.shiftKey && !e.deltaX) pan(-e.deltaY * u, 0);
    else pan(-e.deltaX * u, -e.deltaY * u);
  }, { passive: false });
  // Safari annonce le pincement autrement.
  let pinch = 1;
  const onPinch = (e) => {
    if (who !== 'user' || !hot() || !onBoard(point(e))) return;
    e.preventDefault();
    if (e.type === 'gesturestart') pinch = board.view.k;
    else zoomTo(pinch * e.scale, point(e));
  };
  screen.addEventListener('gesturestart', onPinch);
  screen.addEventListener('gesturechange', onPinch);
  // Molette avec Sticky : la fenêtre sous le pointeur défile, l'outil ne change pas (comme l'app).
  let scrollTold = false;
  screen.addEventListener('wheel', (e) => {
    if (who !== 'user' || state.mode !== 'draw' || !state.sticky || state.tool === 'mouse' || edit || !hot() || e.defaultPrevented) return;
    const inside = (n) => {
      const r = n.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    };
    const w = [...order].reverse().map((id) => wins[id]).find((o) => !o.min && inside(o.el));
    if (!w || !w.sc || !inside(w.sc)) return;
    const from = w.sc.scrollTop;
    w.sc.scrollTop += e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    if (w.sc.scrollTop === from) return; // au bout : c'est la vraie page qui défile
    e.preventDefault();
    if (scrollTold) return;
    scrollTold = true;
    toast('Fais défiler : les dessins restent sur la page', 2600);
  }, { passive: false });
  // Un appui sur la barre ne retire pas le focus du texte en cours de frappe.
  for (const el of [bar, textbar, $('.fbd-btools')]) {
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (who === 'user' && !edit) screen.focus({ preventScroll: true });
    });
  }
  const hot = () => screen.contains(document.activeElement);
  screen.addEventListener('focusin', () => screen.classList.add('is-hot'));
  screen.addEventListener('focusout', () => setTimeout(() => screen.classList.toggle('is-hot', hot()), 0));

  // Curseur : l'anneau du pinceau, à sa taille et à sa couleur.
  function updateRing(e) {
    const eraser = state.tool === 'eraser';
    const d = eraser ? eraserRadius() * 2 : Math.max(state.size, 6);
    const ring = who === 'user' && state.mode === 'draw' && (state.tool === 'pen' || eraser || isShapeTool(state.tool));
    screen.classList.toggle('is-ring', ring);
    const over = e && e.target.closest && e.target.closest('.fbd-card, .fbd-pop, .fbd-pill, .fbd-bhead, .fbd-bedge');
    if (e) ringEl.classList.toggle('is-show', ring && !over && inBox({ x: 0, y: 0, w: W, h: H }, pointer));
    else if (!ring) ringEl.classList.remove('is-show');
    ringEl.classList.toggle('is-eraser', eraser);
    ringEl.style.width = ringEl.style.height = `${d}px`;
    ringEl.style.transform = `translate(${pointer.x - d / 2}px, ${pointer.y - d / 2}px)`;
  }

  // Poignée : la barre se déplace, double-clic pour la remettre à sa place.
  const barAt = { x: 0, y: 0 };
  function placeBar() {
    stage.style.transform = `translate(${barAt.x}px, ${barAt.y}px)`;
    const b = box(bar);
    stage.classList.toggle('is-top', b.y + b.h / 2 < H / 2);
  }
  const grip = $('.fbd-grip');
  grip.addEventListener('pointerdown', (e) => {
    lastType = e.pointerType;
    if (blockedTouch()) return;
    if (who !== 'user') takeover({ keepTool: true });
    touchUser();
    closePops();
    const b = box(bar);
    const p = point(e);
    barDrag = { p, x: barAt.x, y: barAt.y, min: { x: 8 - b.x, y: menuH() + 6 - b.y }, max: { x: W - 8 - b.x - b.w, y: H - 8 - b.y - b.h } };
    grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener('pointermove', (e) => {
    if (!barDrag) return;
    const p = point(e);
    barAt.x = barDrag.x + clamp(p.x - barDrag.p.x, barDrag.min.x, barDrag.max.x);
    barAt.y = barDrag.y + clamp(p.y - barDrag.p.y, barDrag.min.y, barDrag.max.y);
    stage.style.transform = `translate(${barAt.x}px, ${barAt.y}px)`;
  });
  const dropBar = () => {
    if (barDrag) placeBar();
    barDrag = null;
  };
  grip.addEventListener('pointerup', dropBar);
  grip.addEventListener('pointercancel', dropBar);
  function homeBar() {
    barAt.x = barAt.y = 0;
    placeBar();
    stage.classList.remove('is-top');
  }
  grip.addEventListener('dblclick', homeBar);

  // -------------------------------------------------------------------------
  // Clavier : seulement quand la démo a le focus
  // -------------------------------------------------------------------------
  screen.addEventListener('keydown', (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (e.target === area) {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        commitText();
        screen.focus({ preventScroll: true });
      }
      return;
    }
    const onButton = e.target.tagName === 'BUTTON';
    if (onButton && (e.key === ' ' || e.key === 'Enter')) return;
    if (who !== 'user' || state.mode === 'off') {
      if (!mod && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        if (who !== 'user') takeover({});
        else enterDraw();
      }
      return;
    }
    const key = e.key.toLowerCase();
    const done = () => {
      e.preventDefault();
      touchUser();
    };
    if (mod) {
      // ⌘+, ⌘− et ⌘0 : le zoom de la toile, seulement quand elle est ouverte.
      const z = { '+': 1.25, '=': 1.25, '-': 0.8, 0: 0 }[key];
      if (z !== undefined && boardShown() && !e.altKey) {
        done();
        return zoomTo(z ? board.view.k * z : 1);
      }
      if (key !== 'z' || e.altKey) return;
      done();
      return e.shiftKey ? redo() : undo();
    }
    if (e.key === 'Escape') {
      done();
      if (closePops()) return;
      if (selected.size) {
        selected.clear();
        return renderLive();
      }
      return exitDraw();
    }
    if (e.altKey) return;
    if (state.tool === 'text' && e.key.length === 1) {
      done();
      return openText(inBox({ x: 0, y: 0, w: W, h: H }, pointer) ? pointer : { x: W / 2 - 80, y: H / 3 }, e.key);
    }
    const digit = /^(?:Digit|Numpad)([1-8])$/.exec(e.code);
    if (digit) {
      done();
      return setState({ color: PALETTE[digit[1] - 1] });
    }
    const tool = TOOLS.find((t) => t.key.toLowerCase() === key);
    const shape = SHAPES.find((k) => k.key && k.key.toLowerCase() === key);
    if (key === 'e' && state.tool === 'eraser') {
      setState({ eraser: state.eraser === 'object' ? 'partial' : 'object' });
      toast(state.eraser === 'object' ? 'Gomme : forme entière' : 'Gomme : au passage', 1400);
    } else if (tool) setTool(tool.id);
    else if (shape) setShape({ kind: shape.id });
    else if (key === 'f') shapeBtn.fbdAct();
    else if (key === 's') toggleSticky();
    else if (key === 'b') toggleBoard();
    else if (key === 'k') togglePop(colorPop);
    else if (key === 'c') clearAll();
    else if ((key === 'backspace' || key === 'delete') && selected.size) deleteSelection();
    else if (key === '[' || key === ']') {
      setState({ size: clamp(state.size + (key === ']' ? 1 : -1), 1, 40) });
      toast(`Épaisseur <kbd>${state.size}&nbsp;px</kbd>`, 900);
    } else return;
    done();
  });

  // -------------------------------------------------------------------------
  // Prendre la main, la rendre
  // -------------------------------------------------------------------------
  let idleT = 0;
  function touchUser() {
    if (who !== 'user') return;
    clearTimeout(idleT);
    if (pill.dataset.k === 'again') setPill('');
    idleT = setTimeout(() => who === 'user' && state.mode === 'draw' && !edit && setPill('again'), 12000);
  }
  function takeover(o = {}) {
    cancelRun();
    if (current) inputUp();
    commitText();
    letGo();
    if (!o.keepTool) closePops();
    for (const w of Object.values(wins)) w.el.classList.remove('is-drag');
    who = 'user';
    userPaused = false;
    showKeys(null);
    ghostEl.classList.remove('is-show');
    setPill('');
    if (!o.keepTool && !['pen', 'eraser'].includes(state.tool) && !isShapeTool(state.tool)) state.tool = 'pen';
    if (state.mode === 'off') enterDraw();
    chaps.forEach((c) => c.classList.remove('is-on'));
    setProgress(-1, 0);
    updateBar();
    updateControls();
    touchUser();
  }
  function setPill(kind) {
    pill.dataset.k = kind;
    const label = { again: `${ICONS.replay}Revoir la démo`, resume: `${ICONS.pen}Reprendre le dessin`, try: `${ICONS.pen}${hasFine ? 'À toi : dessine ici' : 'À toi : dessine'}` }[kind];
    if (label) pill.innerHTML = label;
    pill.classList.toggle('is-low', stage.classList.contains('is-top'));
    pill.classList.toggle('is-show', !!kind);
    pill.tabIndex = kind ? 0 : -1;
  }
  pill.addEventListener('click', () => {
    const k = pill.dataset.k;
    if (k === 'again') return replay();
    armed = true;
    if (k === 'resume') {
      setPill('');
      enterDraw();
      touchUser();
    } else takeover({});
    screen.focus({ preventScroll: true });
    updateControls();
  });
  function replay() {
    armed = false;
    play(0);
  }
  mainBtn.addEventListener('click', () => {
    if (who !== 'user') {
      armed = true;
      takeover({});
      screen.focus({ preventScroll: true });
    } else if (!hasFine) {
      // Au doigt : ce bouton rend le défilement à la page, ou reprend le dessin.
      armed = !armed;
      if (armed && state.mode === 'off') enterDraw();
      if (!armed) {
        commitText();
        closePops();
      }
    } else replay();
    updateControls();
  });
  ppBtn.addEventListener('click', () => {
    if (who === 'user' && armed) return void (blockedTouch() || (touchUser(), clearAll()));
    if (who === 'user' || who === 'still') return replay();
    if (!started) return play(0);
    userPaused = !userPaused;
    updateControls();
    wake();
  });
  chaps.forEach((c, i) => c.addEventListener('click', () => {
    armed = false;
    play(i);
  }));

  function label(b, icon, text, aria) {
    const html = `${icon}${text ? `<span>${text}</span>` : ''}`;
    if (b.fbdHtml !== html) b.innerHTML = b.fbdHtml = html;
    b.setAttribute('aria-label', aria || text);
  }
  function updateControls() {
    const user = who === 'user';
    const running = who === 'auto' && !userPaused;
    // Au doigt, la corbeille ne tient pas dans la barre : elle prend la place de ce bouton.
    if (user && armed) label(ppBtn, ICONS.trash, '', 'Tout effacer');
    else label(ppBtn, running ? ICONS.pause : user ? ICONS.replay : ICONS.play, '', running ? 'Mettre la démo en pause' : user ? 'Revoir la démo' : 'Lire la démo');
    if (!user) label(mainBtn, ICONS.pen, hasFine ? 'Prends la main' : 'Dessiner');
    else if (hasFine) label(mainBtn, ICONS.replay, 'Revoir la démo');
    else label(mainBtn, armed ? ICONS.x : ICONS.pen, armed ? 'Quitter le dessin' : 'Dessiner');
    mainBtn.classList.toggle('is-quiet', user && (hasFine || armed));
    ppBtn.hidden = reduced.matches || (user && hasFine);
    screen.classList.toggle('is-armed', armed && user);
    if (user && state.mode === 'off' && (hasFine || armed)) setPill('resume');
    else if (user && pill.dataset.k === 'resume') setPill('');
  }

  // -------------------------------------------------------------------------
  // Horloge de la démo : une seule boucle, arrêtée en pause, hors écran ou sans tâche
  // -------------------------------------------------------------------------
  const CANCEL = {};
  const tasks = new Set();
  let raf = 0;
  let lastT = 0;
  let scene = -1;
  let elapsed = 0;
  function loop(t) {
    raf = 0;
    const dt = Math.min(48, lastT ? t - lastT : 16);
    lastT = t;
    elapsed += dt;
    if (scene >= 0) setProgress(scene, Math.min(0.985, elapsed / DUR[scene]));
    for (const k of [...tasks]) {
      k.e += dt;
      const u = Math.min(1, k.e / k.ms);
      k.fn(u);
      if (u === 1) {
        tasks.delete(k);
        k.ok();
      }
    }
    wake();
  }
  function wake() {
    const go = tasks.size && visible && !userPaused;
    if (go && !raf) raf = requestAnimationFrame(loop);
    if (!go) lastT = 0;
  }
  function tween(ms, fn = () => {}) {
    if (skip) {
      fn(1);
      return Promise.resolve();
    }
    return new Promise((ok, no) => {
      tasks.add({ ms, fn, ok, no, e: 0 });
      wake();
    });
  }
  const wait = (ms) => tween(ms);
  function cancelRun() {
    const all = [...tasks];
    tasks.clear();
    all.forEach((k) => k.no(CANCEL));
    scene = -1;
    skip = false;
  }
  function setProgress(i, u) {
    chaps.forEach((c, j) => {
      const v = i < 0 ? 0 : j < i ? 1 : j === i ? u : 0;
      if (c.fbdU !== v) c.querySelector('b').style.transform = `scaleX(${v})`;
      c.fbdU = v;
      const on = j === i;
      if (c.fbdOn === on) return;
      c.fbdOn = on;
      c.classList.toggle('is-on', on);
      if (on) c.setAttribute('aria-current', 'step');
      else c.removeAttribute('aria-current');
    });
  }

  // -------------------------------------------------------------------------
  // La main : trajectoires courbes, départ vif, arrivée freinée, léger tremblement
  // -------------------------------------------------------------------------
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const jerk = (t) => t * t * t * (10 - 15 * t + 6 * t * t);
  const wobble = (t, k) => Math.sin(t * 7.1 + k) * 0.5 + Math.sin(t * 13.7 + k * 2.3) * 0.3 + Math.sin(t * 23.3 + k * 4.1) * 0.2;
  const hand = { x: 0, y: 0, down: false };
  function setHand(x, y) {
    hand.x = x;
    hand.y = y;
    if (skip) return;
    const ui = [bar, textbar, boardHead, ...pops].some((el) => !el.hidden && el.offsetParent !== null && inBox(box(el), hand, 2));
    const ring = state.mode === 'draw' && !ui && (state.tool === 'pen' || isShapeTool(state.tool));
    ghostEl.classList.toggle('is-ring', ring);
    ghostEl.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    if (ui || hover) hoverAt(ui);
  }
  // Survol des boutons par la main de la démo.
  let hover = null;
  function hoverAt(ui) {
    const b = ui && $$('.fbd-card button, .fbd-pop button, .fbd-btools button').find((el) => el.offsetParent && !el.closest('[hidden]') && inBox(box(el), hand));
    if (b === hover) return;
    if (hover) hover.classList.remove('is-hover');
    hover = b || null;
    if (hover) hover.classList.add('is-hover');
  }
  async function moveTo(x, y, k = 1) {
    const a = { x: hand.x, y: hand.y };
    const d = Math.hypot(x - a.x, y - a.y);
    if (d < 2) return;
    const ms = (190 + 120 * Math.log2(d / 50 + 1)) * k;
    const nx = -(y - a.y) / d;
    const ny = (x - a.x) / d;
    const bow = d * (0.06 + rnd() * 0.08) * (rnd() < 0.5 ? -1 : 1);
    const over = d > 160 ? 3 + rnd() * 4 : 0;
    const k1 = rnd() * 9;
    await tween(ms, (t) => {
      const s = jerk(Math.pow(t, 0.82));
      const arc = 4 * s * (1 - s) * bow;
      const o = t > 0.72 ? Math.sin(((t - 0.72) / 0.28) * Math.PI) * over : 0;
      const sh = (1 - s) * s * 5;
      setHand(
        lerp(a.x, x, s) + nx * arc + ((x - a.x) / d) * o + wobble(t * 3, k1) * sh,
        lerp(a.y, y, s) + ny * arc + ((y - a.y) / d) * o + wobble(t * 3, k1 + 5) * sh
      );
    });
  }
  async function clickOn(b, k) {
    const r = box(b);
    await moveTo(r.x + r.w * (0.46 + rnd() * 0.12), r.y + r.h * (0.5 + rnd() * 0.12), k);
    await wait(90);
    ghostEl.classList.add('is-down');
    b.classList.add('is-down');
    await wait(90);
    b.fbdAct();
    await wait(70);
    ghostEl.classList.remove('is-down');
    b.classList.remove('is-down');
    await wait(140);
  }
  const down = () => {
    hand.down = true;
    ghostEl.classList.add('is-down');
  };
  const up = () => {
    hand.down = false;
    ghostEl.classList.remove('is-down');
  };
  // Trace une suite de points à vitesse de main : la distance suit l'élan, pas l'horloge.
  async function trace(pts, ms, k) {
    const len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + dist(pts[i], pts[i - 1]));
    const total = len[len.length - 1];
    const at = (d) => {
      let i = 1;
      while (i < pts.length - 1 && len[i] < d) i++;
      const t = (d - len[i - 1]) / (len[i] - len[i - 1] || 1);
      return { x: lerp(pts[i - 1].x, pts[i].x, t), y: lerp(pts[i - 1].y, pts[i].y, t) };
    };
    await moveTo(pts[0].x, pts[0].y, k);
    await wait(k ? 30 : 80);
    down();
    inputDown(pts[0]);
    let done = 0;
    await tween(ms, (t) => {
      const s = total * lerp(jerk(t), t, 0.22);
      while (done < s) {
        done = Math.min(s, done + 5);
        inputMove(at(done));
      }
      const p = at(s);
      setHand(p.x, p.y);
    });
    inputUp(pts[pts.length - 1]);
    up();
  }
  // Rond fait à la main autour d'un cadre : départ en haut, un peu plus d'un tour.
  function loopAround(b, mx, my) {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const rx = b.w / 2 + mx;
    const ry = b.h / 2 + my;
    const n = 90;
    const k = rnd() * 6;
    return Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n;
      const a = -1.95 - u * Math.PI * 2.24;
      const g = 0.95 + u * 0.11 + wobble(u * 1.6, k) * 0.022;
      return { x: cx + Math.cos(a) * rx * g + Math.sin(a) * ry * 0.09, y: cy + Math.sin(a) * ry * (g + 0.02) - Math.cos(a) * rx * 0.05 };
    });
  }
  function curve(a, c, b, amp = 0.8) {
    const k = rnd() * 6;
    return Array.from({ length: 31 }, (_, i) => {
      const u = i / 30;
      const v = 1 - u;
      return { x: v * v * a.x + 2 * v * u * c.x + u * u * b.x, y: v * v * a.y + 2 * v * u * c.y + u * u * b.y + wobble(u * 2, k) * amp };
    });
  }

  // Touches affichées en grand.
  function showKeys(list) {
    keysEl.classList.toggle('is-show', !!list);
    if (list) keysEl.innerHTML = list.map(([g, t]) => `<span class="fbd-key${t ? '' : ' is-solo'}${g ? '' : ' is-word'}"><b>${g || t}</b>${g && t ? `<em>${t}</em>` : ''}</span>`).join('');
  }
  async function hitKeys() {
    const ks = [...keysEl.children];
    for (const k of ks) {
      k.classList.add('is-down');
      await wait(ks.length > 1 ? 230 : 160);
    }
    return () => ks.forEach((k) => k.classList.remove('is-down'));
  }

  // -------------------------------------------------------------------------
  // Scènes
  // -------------------------------------------------------------------------
  const DUR = [3250, 4600, 7000, 10900, 12300];
  const T = (name) => $(`[data-t="${name}"]`);

  // La main de la démo lâche les boutons : ni survol ni appui ne restent collés.
  function letGo() {
    up();
    for (const b of $$('.fbd-card button.is-down, .fbd-btools button.is-down')) b.classList.remove('is-down');
    if (hover) hover.classList.remove('is-hover');
    hover = null;
  }

  function hardReset() {
    endFade();
    current = edit = erasing = gesture = press = boardDrag = null;
    Object.assign(board, { open: false, dark: false, before: null, view: { x: 0, y: 0, k: 1 } });
    boardEl.hidden = true;
    placeBoard(boardHome());
    editEl.hidden = true;
    strokes = [];
    undoStack = [];
    redoStack = [];
    selected.clear();
    pinnedBefore = false;
    Object.assign(state, { mode: 'off', tool: 'pen', color: PALETTE[0], size: narrow ? 3 : 6, sticky: false, eraser: 'object' });
    lastTool = 'pen';
    Object.assign(state.shape, { kind: 'arrow', dash: 'solid', fill: 'none', round: false });
    Object.assign(state.text, { size: narrow ? 21 : W < 1000 ? 26 : 32, bold: false, italic: false, underline: false, bg: 'none' });
    hintEl.classList.remove('is-show');
    toastEl.classList.remove('is-show');
    closePops();
    showKeys(null);
    setPill('');
    letGo();
    homeBar();
    updateBar();
    invalidate();
  }
  // Les fenêtres rentrent à leur place en glissant.
  async function windowsHome(ms) {
    const home = homes();
    const from = {};
    for (const w of Object.values(wins)) {
      if (w.min) minimize(w, false);
      from[w.id] = { x: w.x, y: w.y, s: scrollOf(w) };
    }
    order = ['video', 'page', 'notes'];
    restack();
    const moved = Object.values(wins).some((w) => Math.hypot(w.x - home[w.id].x, w.y - home[w.id].y) + scrollOf(w) > 1);
    if (!moved) return;
    await tween(ms, (t) => {
      const s = jerk(t);
      for (const w of Object.values(wins)) {
        w.x = lerp(from[w.id].x, home[w.id].x, s);
        w.y = lerp(from[w.id].y, home[w.id].y, s);
        if (w.sc) w.sc.scrollTop = lerp(from[w.id].s, 0, s);
        placeWin(w);
      }
    });
  }

  const scenes = [
    async function activer() {
      if (skip) await windowsHome(0);
      else {
        setHand(W * 0.62, H * 0.6);
        ghostEl.classList.add('is-show');
        await windowsHome(500);
      }
      showKeys([['⌃', 'control'], ['⇧', 'maj'], ['D', '']]);
      await wait(620);
      const release = await hitKeys();
      enterDraw();
      await wait(420);
      release();
      await wait(320);
      showKeys(null);
      await wait(650);
    },
    async function entourer() {
      setHand(hand.x || W * 0.62, hand.y || H * 0.6);
      await clickOn(paletteBtn);
      await wait(180);
      await clickOn($(`[data-color="${PALETTE[2]}"]`));
      await wait(120);
      await trace(loopAround(box(T('evaporation')), narrow ? 9 : 17, narrow ? 7 : 13), 1250);
      await wait(750);
    },
    async function annoter() {
      await clickOn(shapeBtn);
      await wait(380);
      const ti = box(T('titre'));
      const fig = box(T('schema'));
      const c = box(T('condensation'));
      const size = state.text.size;
      // Le mot tient dans le blanc à droite du titre, la flèche en part vers l'étiquette.
      const tw = layoutText({ ...state.text, text: window.FB_I18N.t('À revoir !') }).w;
      const tx = Math.min(fig.x + fig.w - tw - (narrow ? 4 : 14), c.x + c.w * 0.75);
      const ty = ti.y + ti.h / 2 + (narrow ? 0 : 2);
      const from = { x: tx + tw * 0.42, y: ty + size * 0.95 };
      const to = { x: c.x + c.w * 0.56, y: c.y - (narrow ? 3 : 6) };
      if (inBox(box(shapePop), from, 20)) await clickOn(shapeBtn);
      await moveTo(from.x, from.y);
      await wait(110);
      down();
      inputDown(from);
      await tween(720, (t) => {
        const s = jerk(t);
        const p = { x: lerp(from.x, to.x, s) + Math.sin(s * Math.PI) * 5, y: lerp(from.y, to.y, s) };
        inputMove(p);
        setHand(p.x, p.y);
      });
      inputUp(to);
      up();
      await wait(260);
      await clickOn(toolBtns.text);
      await moveTo(tx, ty);
      await wait(120);
      down();
      openText({ x: tx, y: ty });
      await wait(110);
      up();
      moveTo(tx + tw + (narrow ? 0 : 34), ty + size * 1.5, 1.4).catch(() => {});
      await wait(200);
      const word = window.FB_I18N.t('À revoir\u00a0!');
      for (let i = 1; i <= word.length; i++) {
        edit.s.text = area.value = word.slice(0, i);
        placeEditor();
        await wait(i === 1 ? 130 : 62 + rnd() * 70);
      }
      await wait(300);
      commitText();
      await wait(400);
    },
    async function coller() {
      const n = wins.notes;
      if (narrow) {
        // Petit écran : on fait d'abord place nette, avec la touche C de l'app.
        showKeys([['C', '']]);
        await wait(280);
        const release = await hitKeys();
        clearAll();
        release();
        showKeys(null);
        await wait(240);
      }
      await clickOn(stickyBtn);
      await wait(260);
      await clickOn(toolBtns.pen);
      // Un double trait sous la ligne importante, et deux points d'exclamation.
      const l = box(T('etapes').querySelector('span'));
      const y = l.y + l.h + (narrow ? 1 : 2);
      const px = narrow ? 3 : 5;
      state.size = narrow ? 3 : W < 1000 ? 4 : 5;
      await trace([...curve({ x: l.x - 2, y: y + 1 }, { x: l.x + l.w * 0.5, y: y + px * 0.4 }, { x: l.x + l.w + 6, y: y - 1 })], 520);
      const ex = l.x + l.w + (narrow ? 16 : 24);
      for (const dx of [0, narrow ? 9 : 13]) {
        const top = l.y - (narrow ? 4 : 7);
        await trace(curve({ x: ex + dx + 2, y: top }, { x: ex + dx, y: top + 10 }, { x: ex + dx - 1, y: top + (narrow ? 14 : 20) }, 0), 130, 0.55);
        await trace([{ x: ex + dx - 1.500, y: top + (narrow ? 21 : 29) }, { x: ex + dx - 1, y: top + (narrow ? 21.500 : 29.500) }], 40, 0.4);
      }
      state.size = narrow ? 3 : 6;
      updateBar();
      await wait(180);
      await clickOn(toolBtns.mouse);
      // La fenêtre bouge : le dessin la suit.
      await moveTo(n.x + n.w * 0.7, n.y + 18);
      await wait(120);
      down();
      n.el.classList.add('is-drag');
      const a = { x: n.x, y: n.y, hx: hand.x, hy: hand.y };
      const mv = narrow ? { x: -W * 0.035, y: -H * 0.15 } : { x: -W * 0.03, y: H * 0.225 };
      await tween(1050, (t) => {
        const s = jerk(t);
        dragWin(n, a.x + mv.x * s + Math.sin(s * Math.PI) * 14, a.y + mv.y * s);
        setHand(a.hx + n.x - a.x, a.hy + n.y - a.y);
      });
      n.el.classList.remove('is-drag');
      up();
      await wait(320);
      // La page défile : le dessin défile avec elle.
      await moveTo(n.x + n.w * 0.62, n.y + n.h * 0.62);
      const c = clientOf(n);
      const far = Math.min(n.sc.scrollHeight - n.sc.clientHeight, l.y - a.y - 38 - (narrow ? 12 : 16));
      const mid = Math.min(far, c.h * 0.2);
      for (const [f, t2, ms] of [[0, mid, 460], [mid, far, 560], [far, 0, 760]]) {
        await tween(ms, (t) => (n.sc.scrollTop = lerp(f, t2, jerk(t))));
        await wait(f === mid ? 360 : 90);
      }
      await wait(260);
    },
    async function toile() {
      showKeys([['B', '']]);
      await wait(420);
      let release = await hitKeys();
      setTool('pen');
      if (!board.open) toggleBoard();
      await wait(260);
      release();
      showKeys([['⌘', 'commande'], ['V', '']]);
      await wait(520);
      release = await hitKeys();
      const a = sheetBox();
      const img = addImage(schema, { x: a.x + a.w * (narrow ? 0.5 : 0.41), y: a.y + a.h * (narrow ? 0.6 : 0.58) });
      await wait(260);
      release();
      await wait(240);
      showKeys(null);
      // En noir, à côté de l'image : au passage en sombre, l'encre deviendra blanche.
      await clickOn(paletteBtn, 0.8);
      await clickOn($(`[data-color="${BLACK}"]`), 0.8);
      const r = rectOf(img.from, img.to);
      const v = boardView();
      const at = (u, w) => ({ x: (r.x + r.w * u) * v.k + v.x, y: (r.y + r.h * w) * v.k + v.y });
      const word = window.FB_I18N.t('Le nuage');
      const size = state.text.size;
      const tw = layoutText({ ...state.text, text: word }).w;
      const tx = narrow ? at(0.5, 0).x - tw / 2 : Math.min(at(1, 0).x + 26, a.x + a.w - tw - 14);
      const ty = narrow ? at(0, 0).y - size * 2.4 : at(0, 0.2).y;
      const tip = narrow ? at(0.6, 0.1) : at(0.73, 0.2);
      const from = narrow ? { x: at(0.5, 0).x + tw * 0.3, y: ty + size * 0.8 } : { x: tx - 10, y: ty };
      state.shape.kind = 'arrow';
      state.tool = 'arrow';
      updateBar();
      await moveTo(from.x, from.y);
      down();
      inputDown(from);
      await tween(560, (t) => {
        const s = jerk(t);
        const p = { x: lerp(from.x, tip.x, s), y: lerp(from.y, tip.y, s) };
        inputMove(p);
        setHand(p.x, p.y);
      });
      inputUp(tip);
      up();
      await wait(120);
      setTool('text');
      await moveTo(tx, ty, 0.8);
      openText({ x: tx, y: ty });
      for (let i = 1; i <= word.length; i++) {
        edit.s.text = area.value = word.slice(0, i);
        placeEditor();
        await wait(50 + rnd() * 50);
      }
      commitText();
      setTool('pen');
      await wait(260);
      // La feuille défile dans tous les sens, puis recule : tout reste à sa place.
      const v0 = board.view;
      const go = async (b, ms) => {
        const f = board.view;
        await tween(ms, (t) => {
          const s = jerk(t);
          moveView({ x: lerp(f.x, b.x, s), y: lerp(f.y, b.y, s), k: lerp(f.k, b.k, s) });
        });
      };
      await moveTo(a.x + a.w * 0.5, a.y + a.h * 0.5);
      await go({ ...v0, x: v0.x - a.w * 0.16, y: v0.y - a.h * 0.2 }, 620);
      await wait(160);
      const c = centerView();
      await go({ k: c.k * 0.66, x: a.w / 2 - ((a.w / 2 - c.x) * 0.66), y: a.h / 2 - ((a.h / 2 - c.y) * 0.66) }, 760);
      await wait(260);
      await go(c, 640);
      await wait(120);
      await clickOn(darkBtn);
      await wait(1500);
    },
  ];

  // Tout effacer, Échap, et l'écran redevient normal.
  async function outro() {
    await clickOn(trashBtn);
    await wait(380);
    showKeys([['', 'échap']]);
    await wait(420);
    const release = await hitKeys();
    exitDraw();
    board.open = false;
    updateBar();
    release();
    await wait(220);
    showKeys(null);
    ghostEl.classList.remove('is-show');
    await wait(420);
    setPill('try');
    await wait(2600);
    setPill('');
    await wait(260);
  }

  async function play(from = 0) {
    if (typeof from === 'string') from = ['activer', 'entourer', 'annoter', 'coller', 'toile'].indexOf(from);
    from = clamp(from | 0, 0, scenes.length - 1);
    cancelRun();
    started = true;
    userPaused = false;
    clearTimeout(idleT);
    who = reduced.matches ? 'still' : 'auto';
    armed = false;
    seed = 7;
    hardReset();
    updateControls();
    if (hot()) screen.classList.remove('is-hot');
    try {
      // Les scènes d'avant sont posées d'un coup ; sans animation, celle-ci aussi.
      app.classList.add('is-jump');
      skip = true;
      const until = reduced.matches ? from + 1 : from;
      for (let i = 0; i < until; i++) await scenes[i]();
      skip = false;
      updateBar();
      requestAnimationFrame(() => requestAnimationFrame(() => app.classList.remove('is-jump')));
      if (reduced.matches) return setProgress(from, 1);
      setHand(hand.x || W * 0.62, hand.y || H * 0.6);
      ghostEl.classList.add('is-show');
      for (;;) {
        for (let i = from; i < scenes.length; i++) {
          scene = i;
          elapsed = 0;
          await scenes[i]();
          setProgress(i, 1);
        }
        scene = -1;
        await outro();
        from = 0;
        seed = 7;
        hardReset();
      }
    } catch (e) {
      if (e !== CANCEL) throw e;
    }
  }

  // -------------------------------------------------------------------------
  // Mise en page
  // -------------------------------------------------------------------------
  const menuH = () => (narrow ? 24 : 28);
  function homes() {
    if (narrow) {
      const h = H - 24 - 70;
      return {
        video: { x: W * 0.3, y: 40, w: W * 0.6, h: h * 0.5 },
        page: { x: W * 0.028, y: 33, w: W * 0.944, h: h * 0.665 },
        notes: { x: W * 0.11, y: 33 + h * 0.6, w: W * 0.84, h: h * 0.39 },
      };
    }
    const barTop = H - (W < 1080 ? 62 : 72) - 46 - 14; // les fenêtres s'arrêtent au-dessus de la barre
    const vw = Math.round(W * 0.338);
    return {
      page: { x: W * 0.04, y: H * 0.076, w: W * 0.575, h: H * 0.7 },
      notes: { x: W * 0.662, y: H * 0.076, w: W * 0.285, h: H * 0.37 },
      video: { x: W * 0.628, y: H * 0.482, w: vw, h: Math.min(Math.round((vw * 9) / 16) + 34, Math.round(barTop - H * 0.482)) },
    };
  }
  function layout() {
    const full = root.clientWidth;
    if (!full) return;
    const small = full < 700;
    // Sur un écran bas, la démo rétrécit pour tenir entière sous les yeux.
    const cap = small ? full : Math.min(1240, Math.max(720, (window.innerHeight - 104) * 1.6));
    const outer = Math.min(full, cap);
    const bezel = small ? 6 : Math.round(Math.max(8, outer * 0.0095));
    const w = Math.round(outer - bezel * 2);
    if (w === W) return;
    const oldW = W;
    const oldH = H;
    W = w;
    H = small ? Math.round(Math.min(W * 1.36, 600)) : Math.round(W * 0.625);
    const wasNarrow = narrow;
    narrow = small;
    app.style.setProperty('--fbd-bezel', `${bezel}px`);
    app.style.setProperty('--fbd-w', `${outer}px`);
    app.classList.toggle('fbd-narrow', small);
    app.classList.toggle('fbd-cozy', !small && W < 1080);
    screen.style.width = `${W}px`;
    screen.style.height = `${H}px`;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const [c, ctx] of [[base, bctx], [live, lctx]]) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
      ctx.setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
    }
    const home = homes();
    const keep = who === 'user' && oldW && wasNarrow === narrow;
    for (const id in wins) {
      const o = wins[id];
      const k = keep ? { x: (o.x * W) / oldW, y: (o.y * H) / oldH } : home[id];
      Object.assign(o, { x: k.x, y: k.y, w: home[id].w, h: home[id].h });
      o.el.style.width = `${o.w}px`;
      o.el.style.height = `${o.h}px`;
      if (!o.min) placeWin(o);
    }
    if (keep) {
      const kx = W / oldW;
      const ky = H / oldH;
      const mv = (p) => ({ ...p, x: p.x * kx, y: p.y * ky });
      const fit = (s) => {
        const pin = s.pin && { ...s.pin, x: s.pin.x * kx, y: s.pin.y * ky };
        return s.board ? s : { ...mapStroke(s, mv), pin };
      };
      strokes = strokes.map(fit);
      undoStack = undoStack.map((l) => l.map(fit));
      redoStack = [];
    }
    board.before = null;
    placeBoard(boardHome());
    placeSlide(true);
    homeBar();
    restack();
    invalidate();
    if (painted) schedulePaint(400);
    // La démo repart de la scène en cours, recalée sur les nouvelles cibles.
    if (who === 'auto' || who === 'still') play(Math.max(0, scene));
  }

  // -------------------------------------------------------------------------
  // Images générées : collines dans la brume, ciel du lecteur vidéo
  // -------------------------------------------------------------------------
  const PERM = (() => {
    const p = new Float32Array(65536);
    let s = 90210;
    for (let i = 0; i < p.length; i++) p[i] = (s = (s * 16807) % 2147483647) / 2147483647;
    return p;
  })();
  function noise(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let u = x - xi;
    let v = y - yi;
    u = u * u * u * (u * (u * 6 - 15) + 10);
    v = v * v * v * (v * (v * 6 - 15) + 10);
    const r0 = (yi & 255) << 8;
    const r1 = ((yi + 1) & 255) << 8;
    const x0 = xi & 255;
    const x1 = (xi + 1) & 255;
    const a = PERM[r0 + x0];
    const c = PERM[r1 + x0];
    return a + (PERM[r0 + x1] - a) * u + (c - a + (PERM[r1 + x1] - c - PERM[r0 + x1] + a) * u) * v;
  }
  function fbm(x, y, o) {
    let s = 0;
    let a = 0.5;
    for (let i = 0; i < o; i++) {
      s += a * noise(x, y);
      x = x * 2.03 + 17.3;
      y = y * 2.03 + 9.1;
      a *= 0.5;
    }
    return s / (1 - Math.pow(0.5, o));
  }
  const smooth01 = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const rgb = (h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  function* paintWall(cv, w, h) {
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(w, h);
    const px = img.data;
    const asp = w / h;
    // Du plus loin au plus près : hauteur de crête, relief, couleur au sommet, brume au pied.
    const L = [
      { y: 0.43, a: 0.1, f: 1.5, c: '9fb6d0', m: 'c9d5e2', d: 0.09, k: 11 },
      { y: 0.49, a: 0.13, f: 1.9, c: '859fc0', m: 'bccbdc', d: 0.1, k: 23 },
      { y: 0.56, a: 0.13, f: 2.2, c: '6985ab', m: 'aabdd2', d: 0.11, k: 37 },
      { y: 0.64, a: 0.14, f: 2.4, c: '4d6a92', m: '93aac5', d: 0.13, k: 53 },
      { y: 0.73, a: 0.13, f: 2.5, c: '355074', m: '7690b0', d: 0.15, k: 71, t: 0.012 },
      { y: 0.835, a: 0.12, f: 2.2, c: '213756', m: '54708f', d: 0.2, k: 97, t: 0.026 },
      { y: 0.95, a: 0.1, f: 1.7, c: '101f36', m: '223a58', d: 0.3, k: 131, t: 0.05 },
    ].map((l) => ({ ...l, c: rgb(l.c), m: rgb(l.m), r: new Float32Array(w), s: new Float32Array(w) }));
    for (const l of L) {
      for (let x = 0; x < w; x++) {
        const u = (x / w) * asp * l.f + l.k;
        const q = fbm(u, l.k * 1.7, 7) * 2 - 1;
        const n = 1.06 - Math.sqrt(q * q + 0.012); // crêtes marquées, sommets émoussés
        l.r[x] = (l.y - (n - 0.62) * l.a * 1.9 - (fbm(u * 0.45, l.k + 40, 2) - 0.5) * l.a * 1.5) * h;
      }
      // Crête lissée : sert de repère au relief, pour qu'aucune strie ne parte des arbres.
      for (let x = 0; x < w; x++) l.s[x] = lerp(l.r[x], x ? l.s[x - 1] : l.r[0], 0.987);
      for (let x = w - 2; x >= 0; x--) l.s[x] = lerp(l.s[x], l.s[x + 1], 0.987);
      if (l.t) {
        // Lisière de conifères : des flèches de tailles inégales posées sur la crête.
        const flat = l.r.slice();
        let x = -10;
        let i = 0;
        while (x < w + 10) {
          const g = PERM[(l.k * 211 + i * 7) & 65535];
          const g2 = PERM[(l.k * 97 + i * 13 + 5) & 65535];
          const dens = smooth01(0.36, 0.6, fbm((x / w) * 9 + l.k, 3.3, 3));
          const th = l.t * h * (0.35 + 0.85 * g * g2 + 0.45 * dens) * (0.35 + 0.65 * dens);
          const tw = th * (0.17 + 0.08 * g2);
          for (let q = Math.max(0, Math.ceil(x - tw)); q < Math.min(w, x + tw); q++) {
            const e = 1 - Math.abs(q - x) / tw;
            const jag = 1 + 0.16 * Math.sin(e * 26 + i);
            l.r[q] = Math.min(l.r[q], flat[clamp(Math.round(x), 0, w - 1)] - th * Math.pow(e, 0.8) * jag + th * 0.1);
          }
          x += tw * (0.55 + g * 1.1);
          i++;
        }
      }
      yield;
    }
    const top = rgb('4d79ae');
    const midc = rgb('9dbbd8');
    const low = rgb('f0ddcb');
    const warm = [255, 226, 192];
    const sx = 0.7 * w;
    const sy = 0.4 * h;
    let g = 3;
    for (let y = 0; y < h; y++) {
      const v = y / h;
      const sky = v < 0.24 ? mix3(top, midc, smooth01(-0.06, 0.26, v)) : mix3(midc, low, smooth01(0.2, 0.44, v));
      for (let x = 0; x < w; x++) {
        const dx = (x - sx) / h;
        const dy = (y - sy) / h;
        const glow = Math.exp(-(dx * dx * 2.6 + dy * dy * 9));
        const cirrus = v < 0.42 ? smooth01(0.5, 0.86, fbm((x / h) * 1.5 + v * 2.4, v * 9 + (x / h) * 0.7, 5)) * (1 - v * 1.7) * 0.5 : 0;
        let r = sky[0] + (warm[0] - sky[0]) * glow * 0.75 + cirrus * (250 - sky[0]);
        let gg = sky[1] + (warm[1] - sky[1]) * glow * 0.75 + cirrus * (238 - sky[1]);
        let b = sky[2] + (warm[2] - sky[2]) * glow * 0.6 + cirrus * (230 - sky[2]);
        // La couche la plus proche qui couvre ce pixel ; bord fondu sur un pixel.
        let first = -1;
        for (let i = L.length - 1; i >= 0; i--) {
          if (y + 1 > L[i].r[x]) {
            first = i;
            break;
          }
        }
        for (let i = Math.max(0, first - 1); i <= first; i++) {
          const l = L[i];
          const edge = clamp(y + 1 - l.r[x], 0, 1);
          if (edge <= 0) continue;
          const dep = Math.max(0, (y - l.s[x]) / h + (l.t ? 0 : 0.012));
          const fogn = i > 2 || dep < l.d ? fbm((x / h) * 3.2 + l.k, v * 7 + l.k, 3) : 0.5;
          let mist = smooth01(0, 1, (dep / l.d) * (0.62 + fogn * 0.8)) * 0.94;
          // Versants : la lumière rasante vient du soleil, le relief se lit surtout de près.
          const near = i / 6;
          let sh = 0;
          if (i > 1) {
            const fx = (x / h) * (9 - i) * 2.2 + l.k;
            const fy = v * (9 - i) * 6;
            sh = (fbm(fx, fy, 4) - fbm(fx + 0.09, fy - 0.05, 4)) * 110 * near;
          }
          const lit = glow * (1 - mist) * (0.3 - near * 0.16);
          const cr = lerp(l.c[0], l.m[0], mist) + sh + (255 - l.c[0]) * lit + glow * 26 * mist;
          const cg = lerp(l.c[1], l.m[1], mist) + sh + (214 - l.c[1]) * lit + glow * 14 * mist;
          const cb = lerp(l.c[2], l.m[2], mist) + sh * 0.9 + (170 - l.c[2]) * lit * 0.8;
          r = lerp(r, cr, edge);
          gg = lerp(gg, cg, edge);
          b = lerp(b, cb, edge);
        }
        // Grain fin et vignettage léger, comme un capteur.
        g = (g * 16807) % 2147483647;
        const q = (g / 2147483647 - 0.5) * 7;
        const vx = x / w - 0.5;
        const vg = 1 - (vx * vx + (v - 0.5) * (v - 0.5)) * 0.24;
        const o = (y * w + x) * 4;
        px[o] = r * vg + q;
        px[o + 1] = gg * vg + q;
        px[o + 2] = b * vg + q;
        px[o + 3] = 255;
      }
      if (y % 6 === 5) yield;
    }
    ctx.putImageData(img, 0, 0);
    cv.classList.add('is-ready');
  }

  // Cumulus au-dessus de la mer : densité en bruit, éclairée en la comparant vers le soleil.
  function* paintFilm(cv, w, h) {
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(w, h);
    const px = img.data;
    const hz = 0.74;
    const dens = (u, v) => {
      const wx = fbm(u * 2.1 + 5, v * 2.1, 3) - 0.5;
      // Deux tours et un banc bas, base plate, sommets bourgeonnants.
      const e = (cx, cy, rx, ry) => 1 - Math.hypot((u - cx) / rx, (v - cy) / ry);
      const body = Math.max(e(1.02, 0.42, 0.42, 0.36), e(0.62, 0.52, 0.3, 0.2), e(1.62, 0.5, 0.34, 0.24), e(0.12, 0.56, 0.3, 0.14), e(2.05, 0.58, 0.3, 0.12));
      const puff = 1 - Math.abs(fbm(u * 5.2 + wx + 2, v * 5.6 + wx, 6) * 2 - 1);
      return (body * 0.85 + (puff - 0.78) * 0.75) * (1 - smooth01(0.585, 0.64, v + wx * 0.04));
    };
    let g = 11;
    for (let y = 0; y < h; y++) {
      const v = y / h;
      for (let x = 0; x < w; x++) {
        const u = x / h;
        let c;
        if (v < hz) {
          c = mix3([46, 98, 158], [186, 211, 229], Math.pow(v / hz, 1.25));
          const d = dens(u, v);
          if (d > 0) {
            const a = smooth01(0, 0.1, d);
            const li = clamp(0.6 + (d - dens(u + 0.03, v - 0.05)) * 2.1 - (v - 0.36) * 1.5, 0, 1);
            c = mix3(c, mix3([108, 128, 156], [255, 250, 242], li), a);
          }
          c = mix3(c, [216, 222, 226], smooth01(hz - 0.12, hz, v) * 0.6);
        } else {
          const z = (v - hz) / (1 - hz);
          const wv = fbm(u * (30 - z * 22), (1 / (z + 0.09)) * 4.5, 3) - 0.5;
          c = mix3([126, 164, 190], [18, 58, 92], Math.pow(z, 0.55));
          const s = wv * 70 * (0.35 + z);
          c = [c[0] + s, c[1] + s, c[2] + s];
        }
        g = (g * 16807) % 2147483647;
        const q = (g / 2147483647 - 0.5) * 6;
        const o = (y * w + x) * 4;
        px[o] = c[0] + q;
        px[o + 1] = c[1] + q;
        px[o + 2] = c[2] + q;
        px[o + 3] = 255;
      }
      if (y % 6 === 5) yield;
    }
    ctx.putImageData(img, 0, 0);
  }

  // Calcul par petites tranches : la page reste fluide.
  let painted = false;
  let paintT = 0;
  let job = null;
  function schedulePaint(ms) {
    painted = true;
    clearTimeout(paintT);
    paintT = setTimeout(() => {
      const k = narrow ? Math.min(2, window.devicePixelRatio || 1) : 1;
      const vw = wins.video.w;
      job = (function* () {
        yield* paintWall($('.fbd-wall'), Math.round(W * k), Math.round(H * k));
        if (!narrow) yield* paintFilm($('.fbd-film'), Math.round(vw * 1.35), Math.round(((vw * 9) / 16) * 1.25));
      })();
      const mine = job;
      (function slice() {
        const end = performance.now() + 9;
        while (performance.now() < end) {
          if (mine !== job) return;
          if (mine.next().done) return;
        }
        setTimeout(slice, 0);
      })();
    }, ms);
  }

  // -------------------------------------------------------------------------
  // Départ
  // -------------------------------------------------------------------------
  function clock() {
    const d = new Date();
    const day = d.toLocaleDateString(window.FB_I18N.locale, { weekday: 'short', day: 'numeric', month: 'short' });
    const h = d.toLocaleTimeString(window.FB_I18N.locale, { hour: '2-digit', minute: '2-digit' });
    $('.fbd-clock').innerHTML = `<span>${day}</span> ${h}`;
    setTimeout(clock, 60050 - (d.getSeconds() * 1000 + d.getMilliseconds()));
  }

  layout();
  clock();
  tickFilm(0);
  updateBar();
  updateControls();
  setPill('');
  if (window.ResizeObserver) new ResizeObserver(() => requestAnimationFrame(layout)).observe(root);
  let rz = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(layout, 120);
  });

  if ('IntersectionObserver' in window) {
    // Les images se préparent un peu avant l'arrivée à l'écran.
    const near = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      near.disconnect();
      schedulePaint(0);
    }, { rootMargin: '900px 0px' });
    near.observe(mac);
    new IntersectionObserver((es) => {
      const e = es[es.length - 1];
      visible = e.isIntersecting;
      app.classList.toggle('is-away', !visible);
      // Hors de l'écran, la démo rend le clavier à la page.
      if (e.intersectionRatio < 0.15 && hot()) {
        commitText();
        document.activeElement.blur();
      }
      if (!started && e.intersectionRatio >= 0.4) play(reduced.matches ? 2 : 0);
      wake();
    }, { threshold: [0, 0.15, 0.4] }).observe(mac);
  } else {
    visible = true;
    schedulePaint(0);
    play(0);
  }

  window.FB_DEMO = {
    play,
    pause() {
      userPaused = true;
      updateControls();
    },
    get state() {
      return { ...state, who, scene, elapsed, W, H, narrow, strokes: strokes.length, board: { ...board }, looping: !!raf };
    },
  };
})();
