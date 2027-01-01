// Onglet Tuto : un pas à pas dont chaque étape est une petite scène animée (SVG + CSS, dans
// tutorial.css). Sans animation (« Réduire les animations »), la scène montre son état final.
(() => {
  const $ = (s) => document.querySelector(s);
  const isMac = window.freebrush.platform === 'darwin';
  const MOD = isMac ? '⌘' : 'Ctrl';
  const k = (...keys) => keys.map((t) => `<kbd>${t}</kbd>`).join(' ');

  // Décor commun : une fenêtre avec quelques lignes de texte.
  const scene = (body) => `
<svg viewBox="0 0 520 190" aria-hidden="true">
  <g class="t-win"><rect x="90" y="18" width="340" height="154" rx="10"/><path d="M90 42h340"/></g>
  <g class="t-dots"><circle cx="104" cy="30" r="3.5"/><circle cx="116" cy="30" r="3.5"/><circle cx="128" cy="30" r="3.5"/></g>
  <g class="t-lines"><path d="M116 66h120M116 84h90M116 102h108M116 120h70"/></g>
  ${body}
</svg>`;
  const draw = (d, cls = '') => `<path class="t-ink ${cls}" pathLength="1" d="${d}"/>`;
  const keycap = (x, y, t, cls = '', w = 34) =>
    `<g class="t-key ${cls}"><rect x="${x}" y="${y}" width="${w}" height="32" rx="7"/><text x="${x + w / 2}" y="${y + 21}">${t}</text></g>`;
  const pointer = (cls) => `<path class="t-pointer ${cls}" d="M0 0l5.5 15 2.6-6.4L14.5 6z"/>`;

  const STEPS = [
    {
      title: 'Ouvre le mode dessin',
      text: () =>
        `Appuie sur <kbd>${$('#shortcut').textContent || '⌃ ⇧ D'}</kbd> depuis n’importe quelle app. La barre d’outils apparaît : tu peux dessiner. ${k('Échap')} pour sortir.`,
      art: scene(`
        <g class="t-bar"><rect x="190" y="140" width="140" height="22" rx="11"/><circle cx="208" cy="151" r="4"/><circle cx="228" cy="151" r="4"/><circle cx="248" cy="151" r="4"/><circle cx="268" cy="151" r="4"/><circle cx="288" cy="151" r="4"/><circle cx="308" cy="151" r="4"/></g>
        ${isMac ? keycap(204, 76, '⌃', 'd0') + keycap(243, 76, '⇧', 'd1') + keycap(282, 76, 'D', 'd2') : keycap(186, 76, 'Ctrl', 'd0', 46) + keycap(237, 76, 'Maj', 'd1', 46) + keycap(288, 76, 'D', 'd2')}`),
    },
    {
      title: 'Dessine',
      text: () =>
        `${k('P')} prend le stylo, ${k('F')} ouvre les formes : ligne, flèche, rectangle, étoile… Garde ${k('⇧')} appuyée pour un trait droit, un carré ou un cercle.`,
      art: scene(`${draw('M112 128C140 112 168 142 196 126S226 120 234 128')}${draw('M384 148 312 104', 'd1')}${draw('M334 103 312 104 322 123', 'd2 quick')}${draw('M262 62h66v32h-66z', 'd2')}`),
    },
    {
      title: 'Choisis ta couleur',
      text: () =>
        `Les touches ${k('1')} à ${k('8')} changent la couleur, ${k('K')} ouvre la palette complète avec la pipette. ${k('[')} et ${k(']')} règlent l’épaisseur.`,
      art: scene(
        ['#2563eb', '#dc2626', '#d97706', '#2f7d5b']
          .map((c, i) => `<g class="t-color d${i}" style="--c:${c}"><circle cx="128" cy="${64 + i * 28}" r="9"/>${draw(`M158 ${64 + i * 28}c34-16 62 14 96 0s62-14 96 0`, `d${i}`)}</g>`)
          .join('')
      ).replace('class="t-lines"', 'class="t-lines" hidden'),
    },
    {
      title: 'Écris sur l’écran',
      text: () => `${k('T')}, puis clique et tape. ${k('Échap')} valide le texte. Glisse-le pour le déplacer, clique dessus pour le modifier.`,
      art: () => scene(`<g class="t-type"><text x="250" y="112">${[...window.FB_I18N.t('Regarde ici')].map((c, i) => `<tspan style="--i:${i}">${c}</tspan>`).join('')}</text></g><path class="t-caret" d="M244 90v28"/>`),
    },
    {
      title: 'Gomme et annule',
      text: () =>
        `${k('E')} prend la gomme. Encore ${k('E')} (ou un clic sur son bouton) : elle retire <b>la forme entière</b> ou n’efface qu’<b>au passage</b>. ${k(`${MOD} Z`)} annule, ${k('C')} efface tout.`,
      art: scene(`
        <path class="t-ink still" d="M262 70C290 54 318 88 346 70S382 62 394 70"/>
        <path class="t-hole" d="M328 62v32"/><circle class="t-rubber r1" cx="328" cy="94" r="13"/>
        <path class="t-ink still t-whole" d="M262 132C290 116 318 150 346 132S382 124 394 132"/>
        <circle class="t-rubber r2" cx="328" cy="134" r="13"/>`),
    },
    {
      title: 'Déplace et retouche',
      text: () =>
        `${k('⇧')} + glisser entoure des dessins, avec n’importe quel outil. Glisse-les, tire une poignée pour les agrandir, ${k('⌫')} pour les supprimer.`,
      art: scene(`<g class="t-move"><rect class="t-ink still" x="268" y="72" width="70" height="44" rx="4"/><g class="t-sel"><rect x="260" y="64" width="86" height="60"/><circle cx="260" cy="64" r="4"/><circle cx="346" cy="64" r="4"/><circle cx="260" cy="124" r="4"/><circle cx="346" cy="124" r="4"/></g><g transform="translate(312 100)">${pointer('')}</g></g>`),
    },
    {
      title: 'Ouvre une toile',
      text: () =>
        `${k('B')} pose une feuille sur l’écran, claire ou sombre (bouton lune). Glisse ou colle une image dessus et annote-la ; la molette déplace la vue, pincer zoome. Encore ${k('B')} la masque sans rien perdre.`,
      art: scene(`<g class="t-sheet"><rect class="t-paper" x="236" y="54" width="172" height="104" rx="6"/><path class="t-paper-head" d="M236 68h172"/><g class="t-drop"><rect x="262" y="80" width="84" height="58" rx="3"/><path d="M262 130l24-24 18 16 14-12 28 24"/><circle cx="326" cy="95" r="5"/></g>${draw('M390 92 342 104', 'd2')}${draw('M354 94 342 104 356 111', 'd3 quick')}</g>`),
    },
    {
      title: 'Colle à la page, ou rends la souris',
      text: () =>
        `${k('S')} active le mode sticky : le dessin suit la fenêtre et sa page. ${k('M')} rend la souris à tes apps sans quitter le dessin. C’est tout, à toi !`,
      art: scene(`<g class="t-scroll"><path class="t-lines-in" d="M262 66h130M262 84h100M262 102h120"/><path class="t-ink still" d="M256 93c34-18 104-18 112 0s-76 24-108 8"/></g>`),
    },
  ];

  const art = $('#tuto-art');
  const body = $('#tuto-body');
  const dots = $('#tuto-dots');
  const prev = $('#tuto-prev');
  const next = $('#tuto-next');
  const section = $('#tuto');
  let at = 0;

  STEPS.forEach((s, i) => {
    const b = document.createElement('button');
    b.title = s.title;
    b.setAttribute('aria-label', `Étape ${i + 1} · ${s.title}`);
    b.addEventListener('click', () => go(i));
    dots.append(b);
  });

  function go(i) {
    const back = i < at;
    at = Math.max(0, Math.min(STEPS.length - 1, i));
    const s = STEPS[at];
    section.classList.toggle('back', back);
    // Éléments neufs : les animations repartent du début.
    art.innerHTML = `<div class="tuto-slide">${typeof s.art === 'function' ? s.art() : s.art}</div>`;
    body.innerHTML = `<div class="tuto-slide"><div class="tuto-count">Étape ${at + 1} sur ${STEPS.length}</div><h2>${s.title}</h2><p>${s.text()}</p></div>`;
    [...dots.children].forEach((b, j) => {
      b.classList.toggle('active', j === at);
      if (j === at) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    prev.disabled = at === 0;
    next.textContent = at === STEPS.length - 1 ? 'Essayer' : 'Suivant';
  }

  prev.addEventListener('click', () => go(at - 1));
  next.addEventListener('click', () => (at === STEPS.length - 1 ? window.freebrush.toggleDraw() : go(at + 1)));
  window.addEventListener('keydown', (e) => {
    if (!section.classList.contains('active') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowRight' && at < STEPS.length - 1) go(at + 1);
    else if (e.key === 'ArrowLeft' && at > 0) go(at - 1);
  });

  // Le mot tapé lettre par lettre est fabriqué avec la scène : on la refait.
  window.FB_I18N.onChange(() => section.classList.contains('active') && go(at));

  // Rejoue l'étape quand l'onglet s'ouvre (et y met le raccourci actuel).
  window.FB_TUTO = { replay: () => go(at) };
})();
