const {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  screen,
  Tray,
  Menu,
  nativeTheme,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { trayIcon, appIcon } = require('./icons');

const isMac = process.platform === 'darwin';
const PRELOAD = path.join(__dirname, 'preload.js');

app.setName('FreeBrush');
app.setPath('userData', path.join(app.getPath('appData'), 'FreeBrush'));

// ---------------------------------------------------------------------------
// Commandes : `free-brush draw | write | settings | clear | quit`
// ---------------------------------------------------------------------------
const COMMANDS = ['draw', 'write', 'settings', 'clear', 'quit'];
const commandFrom = (argv) =>
  argv.map((a) => String(a).toLowerCase()).find((a) => COMMANDS.includes(a));
const startCommand = commandFrom(process.argv.slice(1));

if (!app.requestSingleInstanceLock({ cmd: startCommand || null })) {
  // Une instance tourne déjà : elle reçoit la commande via "second-instance".
  app.quit();
} else {
  app.on('second-instance', (_e, argv, _cwd, data) => {
    runCommand((data && data.cmd) || commandFrom(argv.slice(1)) || 'settings');
  });
  app.whenReady().then(boot);
}

// ---------------------------------------------------------------------------
// Réglages
// ---------------------------------------------------------------------------
// Ctrl+Maj+D : ne fait rien par défaut sur macOS ni dans les apps courantes.
const DEFAULTS = {
  shortcut: 'Control+Shift+D',
  keepDrawings: false,
  theme: 'system',
  toolbarPosition: 'bottom',
  // Barre glissée à la main : centre en fraction de l'écran ({ x, y }), sinon null.
  toolbarSpot: null,
  tool: 'pen',
  color: '#da5893',
  opacity: 1,
  // Couleurs des touches 1 à 8 (modifiables depuis la palette du mode dessin).
  palette: ['#da5893', '#faa2ca', '#dc2626', '#d97706', '#2f7d5b', '#3b82f6', '#0f0f0f', '#fbfbfb'],
  recentColors: [],
  size: 6,
  showHints: true,
  // Outil Texte
  textFont: 'system',
  textSize: 32,
  textBold: false,
  textItalic: false,
  textUnderline: false,
  textAlign: 'left',
  textBg: 'none',
};

let settings = { ...DEFAULTS };
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function loadSettings() {
  try {
    settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) };
  } catch {
    settings = { ...DEFAULTS };
  }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  } catch (err) {
    console.error('[FreeBrush] Impossible d’enregistrer les réglages :', err.message);
  }
}

function broadcastSettings() {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('settings:changed', settings);
  }
}

// ---------------------------------------------------------------------------
// Raccourci global
// ---------------------------------------------------------------------------
let registered = null;

function registerShortcut(accel) {
  if (registered) {
    globalShortcut.unregister(registered);
    registered = null;
  }
  if (!accel) return true;
  try {
    if (globalShortcut.register(accel, toggleDraw)) {
      registered = accel;
      return true;
    }
  } catch {
    /* accélérateur invalide */
  }
  return false;
}

// ---------------------------------------------------------------------------
// Overlay de dessin
// ---------------------------------------------------------------------------
let overlay = null;
let overlayReady = null;
let overlayDisplayId = null;
let mode = 'off'; // off | draw | persist
let mouseMode = false; // mode souris : en mode dessin, les clics traversent l'overlay
let strokeCount = 0;

function ensureOverlay() {
  if (overlay && !overlay.isDestroyed()) return overlay;

  overlay = new BrowserWindow({
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    enableLargerThanScreen: true,
    roundedCorners: false,
    // Mode souris : le premier clic sur la barre d'outils compte, même fenêtre inactive.
    acceptFirstMouse: true,
    ...(isMac ? { type: 'panel' } : {}),
    webPreferences: {
      preload: PRELOAD,
      backgroundThrottling: false,
    },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setVisibleOnAllWorkspaces(true, {
    visibleOnFullScreen: true,
    skipTransformProcessType: true,
  });
  overlayReady = new Promise((resolve) => overlay.webContents.once('did-finish-load', resolve));
  overlay.loadFile(path.join(__dirname, 'overlay', 'index.html'));
  overlay.on('closed', () => {
    overlay = null;
    mode = 'off';
    mouseMode = false;
    strokeCount = 0;
    updateTray();
  });
  return overlay;
}

// opts.tool : outil à sélectionner en entrant (ex. 'text' pour `free-brush write`).
async function enterDraw(opts = {}) {
  const ov = ensureOverlay();
  await overlayReady;

  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  if (overlayDisplayId !== null && overlayDisplayId !== display.id && strokeCount > 0) {
    ov.webContents.send('overlay:clear');
  }
  overlayDisplayId = display.id;
  ov.setBounds(display.bounds);
  ov.setIgnoreMouseEvents(false);
  mouseMode = false;

  // Marges pour que la barre d'outils ne passe pas sous le Dock / la barre de menus.
  const insets = {
    top: Math.max(0, display.workArea.y - display.bounds.y),
    bottom: Math.max(
      0,
      display.bounds.y + display.bounds.height - (display.workArea.y + display.workArea.height)
    ),
  };

  mode = 'draw';
  ov.webContents.send('overlay:mode', 'draw', settings, insets, opts);
  ov.show();
  ov.moveTop();
  ov.focus();
  updateTray();
}

function exitDraw() {
  if (!overlay || mode !== 'draw') return;
  mouseMode = false;
  if (settings.keepDrawings && strokeCount > 0) {
    // Les dessins restent affichés, mais les clics traversent l'overlay.
    mode = 'persist';
    overlay.setIgnoreMouseEvents(true);
    overlay.webContents.send('overlay:mode', 'persist', settings);
  } else {
    mode = 'off';
    overlay.webContents.send('overlay:mode', 'off', settings);
    overlay.hide();
  }
  updateTray();
}

function clearDrawings() {
  if (!overlay) return;
  overlay.webContents.send('overlay:clear');
  if (mode === 'persist') {
    mode = 'off';
    overlay.webContents.send('overlay:mode', 'off', settings);
    overlay.hide();
  }
  updateTray();
}

function toggleDraw() {
  // En mode souris, le raccourci reprend le dessin plutôt que de le quitter.
  if (mode === 'draw' && mouseMode) resumeDrawing();
  else if (mode === 'draw') exitDraw();
  else enterDraw();
}

// Mode souris : les clics et la frappe vont aux autres apps ; seule la barre d'outils
// reste cliquable (l'overlay suit le survol grâce à `forward`).
function setMouseMode(on) {
  if (!overlay || mode !== 'draw') return;
  mouseMode = on;
  if (on) {
    overlay.setIgnoreMouseEvents(true, { forward: true });
  } else {
    overlay.setIgnoreMouseEvents(false);
    overlay.focus(); // les raccourcis du mode dessin répondent de nouveau
  }
  updateTray();
}

function resumeDrawing() {
  if (!overlay || mode !== 'draw' || !mouseMode) return;
  overlay.webContents.send('overlay:resume');
}

// Ouvre le mode dessin directement sur l'outil Texte.
function startWriting() {
  return enterDraw({ tool: 'text' });
}

// ---------------------------------------------------------------------------
// Fenêtre de réglages
// ---------------------------------------------------------------------------
let settingsWin = null;

function openSettings(section) {
  // Les menus et l'événement "activate" passent leurs propres arguments : on ne garde qu'un nom de section.
  const target = typeof section === 'string' ? section : null;
  const showSection = () => target && settingsWin && settingsWin.webContents.send('settings:section', target);

  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show();
    settingsWin.focus();
    showSection();
    return;
  }
  // En dev, on remplace l'icône Electron ; l'app compilée utilise son .icns.
  if (isMac) app.dock.show().then(() => !app.isPackaged && app.dock.setIcon(appIcon()));

  settingsWin = new BrowserWindow({
    width: 780,
    height: 580,
    minWidth: 660,
    minHeight: 480,
    show: false,
    title: 'FreeBrush',
    icon: appIcon(),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#2c2b29' : '#fbfbfb',
    ...(isMac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 } } : {}),
    webPreferences: { preload: PRELOAD },
  });
  settingsWin.setMenuBarVisibility(false);
  settingsWin.loadFile(path.join(__dirname, 'settings', 'index.html'));
  settingsWin.webContents.once('did-finish-load', showSection);
  settingsWin.once('ready-to-show', () => settingsWin.show());
  settingsWin.on('closed', () => {
    settingsWin = null;
    // Comme Handy : l'app continue de tourner dans la barre de menus.
    if (isMac) app.dock.hide();
  });
}

// ---------------------------------------------------------------------------
// Barre de menus (tray)
// ---------------------------------------------------------------------------
let tray = null;

function prettyShortcut(accel) {
  if (!accel) return '—';
  const map = isMac
    ? { Control: '⌃', Alt: '⌥', Option: '⌥', Shift: '⇧', Command: '⌘', CommandOrControl: '⌘', Super: '⌘' }
    : { Control: 'Ctrl+', Alt: 'Alt+', Shift: 'Maj+', Super: 'Win+', CommandOrControl: 'Ctrl+' };
  return accel
    .split('+')
    .map((k) => map[k] ?? k)
    .join('');
}

// Menu de l'app (barre de menus macOS), en français.
function buildAppMenu() {
  const drawing = mode === 'draw';
  return Menu.buildFromTemplate([
    {
      label: 'FreeBrush',
      submenu: [
        { label: 'À propos de FreeBrush', click: () => openSettings('about') },
        { type: 'separator' },
        { label: 'Réglages…', accelerator: 'Command+,', click: () => openSettings('general') },
        { type: 'separator' },
        { label: 'Masquer FreeBrush', role: 'hide' },
        { label: 'Masquer les autres', role: 'hideOthers' },
        { label: 'Tout afficher', role: 'unhide' },
        { type: 'separator' },
        { label: 'Quitter FreeBrush', role: 'quit' },
      ],
    },
    {
      label: 'Dessin',
      submenu: [
        ...(drawing && mouseMode ? [{ label: 'Reprendre le dessin', accelerator: settings.shortcut || undefined, registerAccelerator: false, click: resumeDrawing }] : []),
        {
          label: drawing ? 'Quitter le mode dessin' : 'Activer le mode dessin',
          accelerator: drawing && mouseMode ? undefined : settings.shortcut || undefined,
          registerAccelerator: false,
          click: () => (drawing ? exitDraw() : enterDraw()),
        },
        { label: 'Écrire sur l’écran', click: startWriting },
        { label: 'Effacer les dessins', enabled: strokeCount > 0, click: clearDrawings },
        { type: 'separator' },
        { label: 'Réglages du dessin…', click: () => openSettings('drawing') },
        { label: 'Liste des raccourcis…', click: () => openSettings('keys') },
      ],
    },
    {
      label: 'Édition',
      submenu: [
        { label: 'Annuler', role: 'undo' },
        { label: 'Rétablir', role: 'redo' },
        { type: 'separator' },
        { label: 'Couper', role: 'cut' },
        { label: 'Copier', role: 'copy' },
        { label: 'Coller', role: 'paste' },
        { label: 'Tout sélectionner', role: 'selectAll' },
      ],
    },
    {
      label: 'Fenêtre',
      submenu: [
        { label: 'Réduire', role: 'minimize' },
        { label: 'Fermer la fenêtre', role: 'close' },
      ],
    },
  ]);
}

function updateTray() {
  if (isMac) Menu.setApplicationMenu(buildAppMenu());
  if (!tray) return;
  const drawing = mode === 'draw';
  tray.setToolTip(`FreeBrush — ${prettyShortcut(settings.shortcut)} pour dessiner`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      ...(drawing && mouseMode ? [{ label: 'Reprendre le dessin', accelerator: settings.shortcut || undefined, registerAccelerator: false, click: resumeDrawing }] : []),
      {
        label: drawing ? 'Quitter le mode dessin' : 'Activer le mode dessin',
        accelerator: drawing && mouseMode ? undefined : settings.shortcut || undefined,
        registerAccelerator: false,
        click: () => (drawing ? exitDraw() : enterDraw()),
      },
      { label: 'Écrire sur l’écran', click: startWriting },
      { label: 'Effacer les dessins', enabled: strokeCount > 0, click: clearDrawings },
      { type: 'separator' },
      { label: 'Réglages…', click: () => openSettings('general') },
      { type: 'separator' },
      { label: 'Quitter FreeBrush', role: 'quit' },
    ])
  );
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------
ipcMain.handle('settings:get', () => settings);

ipcMain.handle('settings:set', (_e, patch = {}) => {
  if ('shortcut' in patch && patch.shortcut !== settings.shortcut) {
    if (!registerShortcut(patch.shortcut)) {
      registerShortcut(settings.shortcut);
      return {
        ok: false,
        error: 'Combinaison indisponible : déjà prise par une autre app ou invalide.',
        settings,
      };
    }
  }
  settings = { ...settings, ...patch };
  if ('theme' in patch) nativeTheme.themeSource = settings.theme;
  saveSettings();
  broadcastSettings();
  updateTray();
  return { ok: true, settings };
});

ipcMain.handle('shortcut:suspend', () => {
  if (registered) globalShortcut.unregister(registered);
  registered = null;
});
ipcMain.handle('shortcut:resume', () => registerShortcut(settings.shortcut));

ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  electron: process.versions.electron,
  platform: process.platform,
  settingsPath: settingsFile(),
}));

ipcMain.on('draw:toggle', toggleDraw);
ipcMain.on('overlay:exit', exitDraw);
ipcMain.on('overlay:mouse-mode', (_e, on) => setMouseMode(!!on));
// Survol de la barre en mode souris : elle capte les clics, le reste de l'écran les laisse passer.
ipcMain.on('overlay:through', (_e, through) => {
  if (!overlay || mode !== 'draw' || !mouseMode) return;
  if (through) overlay.setIgnoreMouseEvents(true, { forward: true });
  else overlay.setIgnoreMouseEvents(false);
});
ipcMain.on('overlay:count', (_e, n) => {
  const changed = (strokeCount > 0) !== (n > 0);
  strokeCount = n;
  if (changed) updateTray();
});

// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------
function runCommand(cmd) {
  switch (cmd) {
    case 'draw':
      return toggleDraw();
    case 'write':
      return startWriting();
    case 'clear':
      return clearDrawings();
    case 'quit':
      return app.quit();
    default:
      return openSettings();
  }
}

function boot() {
  if (startCommand === 'quit') return app.quit();

  loadSettings();
  nativeTheme.themeSource = settings.theme;

  tray = new Tray(trayIcon());
  updateTray();

  const ok = registerShortcut(settings.shortcut);
  if (!ok) console.warn(`[FreeBrush] Raccourci ${settings.shortcut} indisponible.`);
  console.log(`[FreeBrush] Prêt. ${prettyShortcut(settings.shortcut)} pour activer le mode dessin.`);

  ensureOverlay();
  screen.on('display-metrics-changed', (_e, display) => {
    if (overlay && display.id === overlayDisplayId) overlay.setBounds(display.bounds);
  });

  if (isMac) app.dock.hide();
  runCommand(startCommand || 'settings');
}

app.on('activate', openSettings);
app.on('window-all-closed', () => {
  /* on reste dans la barre de menus */
});
app.on('will-quit', () => globalShortcut.unregisterAll());
