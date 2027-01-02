// Pont entre les pages (overlay, réglages) et le cœur Rust de FreeBrush (Tauri).
// Il expose window.freebrush avec la même interface que l'ancien preload d'Electron :
// overlay.js et settings.js n'ont pas à savoir qui leur répond.
(() => {
  const T = window.__TAURI__;
  const invoke = T.core.invoke;

  // Les écouteurs Tauri sont branchés tout de suite, avant que les pages s'abonnent :
  // aucun message n'est perdu, et le cœur n'écrit à la page qu'une fois prévenu.
  const subs = {};
  const on = (name, cb) => (subs[name] ||= []).push(cb);
  const fire = (name, ...args) => (subs[name] || []).forEach((cb) => cb(...args));

  // Mode souris : les clics traversent l'overlay et la page ne voit plus le pointeur.
  // Le cœur envoie sa position ; quand il entre sur une barre, on rejoue le
  // « mouseenter » que la page attend pour reprendre les clics.
  const HOT = ['#bar', '#textbar', '#selbar'];
  const inside = new Set();
  const under = (el, x, y) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  function pointer({ x, y }) {
    for (const sel of HOT) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const hit = under(el, x, y);
      if (hit && !inside.has(sel)) {
        inside.add(sel);
        el.dispatchEvent(new MouseEvent('mouseenter'));
      } else if (!hit) {
        inside.delete(sel);
      }
    }
    // La toile : son cadre laisse passer le pointeur vers le calque, qui est en dessous. Elle
    // a donc ses propres signaux, valables aussi pendant le glisser d'un fichier.
    const sheet = document.querySelector('#board');
    const on = !!sheet && under(sheet, x, y);
    if (on !== inside.has('#board')) {
      if (on) inside.add('#board');
      else inside.delete('#board');
      sheet.dispatchEvent(new Event(on ? 'hotenter' : 'hotleave'));
    }
  }

  const EVENTS = {
    'settings:changed': (s) => fire('settings', s),
    'settings:section': (section) => fire('section', section),
    'overlay:mode': (p) => fire('mode', p.mode, p.settings, p.insets || null, p.opts || null),
    'overlay:clear': () => fire('clear'),
    'overlay:resume': () => fire('resume'),
    'overlay:windows': (list) => fire('windows', list),
    'overlay:pointer': pointer,
    'overlay:scrolled': () => fire('scrolled'),
    'follow:moves': (list) => fire('follow', list),
    'sticky:frame': (f) => fire('frame', f),
    'tablet:sample': (t) => fire('tablet', t),
    'tablet:status': (t) => fire('tabletStatus', t),
    'update:check': () => fire('updateCheck'),
    'update:progress': (p) => fire('updateProgress', p),
  };
  const ready = Promise.all(Object.entries(EVENTS).map(([name, fn]) => T.event.listen(name, (e) => fn(e.payload))));
  window.addEventListener('load', () => ready.then(() => invoke('window_ready')));

  // Les messages [FreeBrush] et les erreurs s'affichent dans le terminal de l'app.
  const send = (level, args) => {
    const message = args.map((a) => (a instanceof Error ? a.stack || a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    if (level === 'error' || message.startsWith('[FreeBrush]')) invoke('log', { level, message }).catch(() => {});
  };
  for (const level of ['log', 'warn', 'error']) {
    const orig = console[level].bind(console);
    console[level] = (...args) => {
      orig(...args);
      send(level, args);
    };
  }
  window.addEventListener('error', (e) => send('error', [e.error || e.message]));
  window.addEventListener('unhandledrejection', (e) => send('error', [e.reason]));

  window.freebrush = {
    platform: window.__FREEBRUSH_PLATFORM__ || 'darwin',

    getSettings: () => invoke('settings_get'),
    setSettings: (patch) => invoke('settings_set', { patch }),
    onSettings: (cb) => on('settings', cb),
    // Langue affichée : { setting, lang, dict } (voir src/shared/i18n.js).
    getLanguage: () => invoke('language_get'),
    getInfo: () => invoke('app_info'),
    onSection: (cb) => on('section', cb),

    // Mise à jour depuis la dernière Release GitHub. Les promesses échouent avec un message
    // prêt à afficher ; après une installation réussie, l'app quitte et se relance.
    checkUpdate: () => invoke('update_check'),
    installUpdate: () => invoke('update_install'),
    openUpdatePage: () => invoke('update_page'),
    onUpdateCheck: (cb) => on('updateCheck', cb),
    onUpdateProgress: (cb) => on('updateProgress', cb),

    // Enregistrement du raccourci : on libère le raccourci global le temps de la saisie.
    suspendShortcut: () => invoke('shortcut_suspend'),
    resumeShortcut: () => invoke('shortcut_resume'),

    toggleDraw: () => invoke('draw_toggle'),

    // Overlay
    onMode: (cb) => on('mode', cb),
    onClear: (cb) => on('clear', cb),
    exit: () => invoke('overlay_exit'),
    // Mode souris : les clics traversent l'overlay, sauf sur la barre d'outils.
    setMouseMode: (on) => invoke('overlay_mouse_mode', { on: !!on }),
    setPointerThrough: (through) => invoke('overlay_through', { through: !!through }),
    onResume: (cb) => on('resume', cb),
    reportCount: (n, pinned = 0) => invoke('overlay_count', { n, pinned }),
    // Mode sticky : fenêtres visibles, et images réduites de la fenêtre suivie (défilement).
    onWindows: (cb) => on('windows', cb),
    stickyTrack: (wid) => invoke('sticky_track', { wid }),
    onStickyFrame: (cb) => on('frame', cb),
    // Fenêtre que macOS donnerait à un clic à cet endroit : { id, desktop, windows }.
    stickyHit: (x, y) => invoke('sticky_hit', { x, y }),
    // Autorisation « Enregistrement de l'écran » ; ask : macOS pose la question.
    screenAccess: (ask) => invoke('screen_access', { ask }),
    // Molette en mode dessin : la page dessous défile, puis on est prévenu.
    // dx, dy : ce que le calque a reçu à sa place, à lui rendre.
    scrollThrough: (dx, dy) => invoke('overlay_scroll', { dx, dy }),
    onScrolled: (cb) => on('scrolled', cb),
    // Sticky dans n'importe quelle app (Accessibilité) : suit le contenu sous un dessin.
    followAccess: (ask) => invoke('follow_access', { ask: !!ask }),
    followWake: (wid) => invoke('follow_wake', { wid }),
    followAdd: (id, rev, wid, x, y) => invoke('follow_add', { id, rev, wid, x, y }),
    followDrop: (ids) => invoke('follow_drop', { ids }),
    // [{ id, rev, x, y, show, clip }] : déplacement depuis l'accroche.
    onFollow: (cb) => on('follow', cb),
    // Navigateurs : exécute un script dans l'onglet affiché par la fenêtre à ce cadre.
    // Répond ce que rend le script, ou { error: 'js-off' | 'denied' | 'window' | 'other' }.
    pageRun: (bundle, frame, js, strict) => invoke('page_run', { bundle, frame, js, strict }),
    // Le même, sans attendre de réponse : dans la fenêtre de rang `index` (1 = devant).
    pageSend: (bundle, index, js) => invoke('page_send', { bundle, index, js }),
    // « ok », « ask » (macOS poserait la question), « denied » ou « gone ».
    pageAccess: (bundle, ask) => invoke('page_access', { bundle, ask }),
    pageClear: () => invoke('page_clear'),
    // Tablette graphique (macOS) : pression et bout du stylet lus par le cœur, et état
    // de la tablette (vue depuis le lancement, stylet proche, bout gomme).
    onTablet: (cb) => on('tablet', cb),
    getTabletStatus: () => invoke('tablet_status'),
    onTabletStatus: (cb) => on('tabletStatus', cb),
    // Le calque passe sous les fenêtres de dialogue (choix d'une image), puis revient.
    overlayBehind: (on) => invoke('overlay_behind', { on: !!on }),
    // Pipette native (macOS) : « #rrggbb », ou null si on annule.
    pickColor: () => invoke('pick_color'),
  };
})();
