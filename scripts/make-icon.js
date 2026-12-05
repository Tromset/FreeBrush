// Exporte l'icône de l'app en PNG 1024x1024 (lancé via Electron pour nativeImage).
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { appIcon } = require('../src/icons');

app.whenReady().then(() => {
  const out = path.join(__dirname, '..', 'build', 'icon.png');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, appIcon(16).toPNG({ scaleFactor: 16 }));
  console.log('icône écrite :', out);
  app.quit();
});
