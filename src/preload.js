const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('freebrush', {
  platform: process.platform,

  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  onSettings: (cb) => ipcRenderer.on('settings:changed', (_e, s) => cb(s)),
  getInfo: () => ipcRenderer.invoke('app:info'),
  onSection: (cb) => ipcRenderer.on('settings:section', (_e, section) => cb(section)),

  // Enregistrement du raccourci : on libère le raccourci global le temps de la saisie.
  suspendShortcut: () => ipcRenderer.invoke('shortcut:suspend'),
  resumeShortcut: () => ipcRenderer.invoke('shortcut:resume'),

  toggleDraw: () => ipcRenderer.send('draw:toggle'),

  // Overlay
  onMode: (cb) =>
    ipcRenderer.on('overlay:mode', (_e, mode, settings, insets, opts) => cb(mode, settings, insets, opts)),
  onClear: (cb) => ipcRenderer.on('overlay:clear', () => cb()),
  exit: () => ipcRenderer.send('overlay:exit'),
  // Mode souris : les clics traversent l'overlay, sauf sur la barre d'outils.
  setMouseMode: (on) => ipcRenderer.send('overlay:mouse-mode', !!on),
  setPointerThrough: (through) => ipcRenderer.send('overlay:through', !!through),
  onResume: (cb) => ipcRenderer.on('overlay:resume', () => cb()),
  reportCount: (n, pinned = 0) => ipcRenderer.send('overlay:count', n, pinned),
  // Mode sticky : fenêtres visibles, et source de capture d'une fenêtre (suivi du défilement).
  onWindows: (cb) => ipcRenderer.on('overlay:windows', (_e, list) => cb(list)),
  stickySource: (wid) => ipcRenderer.invoke('sticky:source', wid),
});
