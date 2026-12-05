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
  reportCount: (n) => ipcRenderer.send('overlay:count', n),
});
