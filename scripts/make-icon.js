#!/usr/bin/env node
// Dessine l'icône de l'app en code (pas de fichier source binaire) et l'écrit en PNG
// 1024x1024 dans build/icon.png. `npm run icons` en tire ensuite les icônes de Tauri
// (src-tauri/icons, .icns compris). L'icône de la barre de menus est dessinée par
// le cœur Rust (src-tauri/src/icons.rs).
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const SKY = [141, 185, 255];
const PAPER = [251, 251, 251];

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Géométrie du pinceau dans un repère 64x64.
function brushBody(x, y) {
  return Math.min(
    segDist(x, y, 44, 14, 30, 28) - 4.5, // manche
    Math.hypot(x - 24, y - 36) - 8, // touffe
    segDist(x, y, 24, 36, 17, 45) - 2 // pointe
  );
}
function brushStroke(x, y) {
  return segDist(x, y, 14, 51, 31, 48.5) - 2.4; // trace de peinture
}
function roundedRect(x, y, x0, y0, x1, y1, r) {
  const cx = Math.max(x0 + r, Math.min(x, x1 - r));
  const cy = Math.max(y0 + r, Math.min(y, y1 - r));
  const inside = x > x0 && x < x1 && y > y0 && y < y1;
  const d = Math.hypot(x - cx, y - cy) - r;
  if (inside && x > x0 + r && x < x1 - r) return -Math.min(y - y0, y1 - y);
  if (inside && y > y0 + r && y < y1 - r) return -Math.min(x - x0, x1 - x);
  return d;
}

// Rasterise des calques {sdf, color} (unités de conception) en RVBA.
function raster(units, scale, layers) {
  const px = Math.round(units * scale);
  const buf = Buffer.alloc(px * px * 4);
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const x = (i + 0.5) / scale, y = (j + 0.5) / scale;
      let r = 0, g = 0, b = 0, a = 0;
      for (const layer of layers) {
        const cov = Math.max(0, Math.min(1, 0.5 - layer.sdf(x, y) * scale));
        if (!cov) continue;
        const [lr, lg, lb, la = 1] = layer.color;
        const sa = cov * la;
        r = lr * sa + r * (1 - sa);
        g = lg * sa + g * (1 - sa);
        b = lb * sa + b * (1 - sa);
        a = sa + a * (1 - sa);
      }
      // RVBA non prémultiplié, pour le PNG.
      const o = (j * px + i) * 4;
      buf[o] = a ? Math.round(r / a) : 0;
      buf[o + 1] = a ? Math.round(g / a) : 0;
      buf[o + 2] = a ? Math.round(b / a) : 0;
      buf[o + 3] = Math.round(a * 255);
    }
  }
  return { buf, px };
}

// --- Icône de l'app : même recette que celle de Handy (tuile bleue, mascotte
// blanche au contour noir, ombre grise, petite tête), mais avec un pinceau.
const INK = [22, 20, 21];
const SHADE = [214, 214, 214];
const METAL = [232, 230, 231];
const PAINT = [37, 99, 235];

// Cône arrondi (rayon interpolé le long du segment).
function cone(x, y, ax, ay, ra, bx, by, rb) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy)) - (ra + (rb - ra) * t);
}
function ellipse(x, y, cx, cy, rx, ry) {
  return (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
}
const handle = (x, y) => cone(x, y, 49, 11, 3.3, 38.5, 21.5, 4.3);
const ferrule = (x, y) => segDist(x, y, 38, 22, 32.5, 27.5) - 5.6;
const bristles = (x, y) => cone(x, y, 29, 31, 9.6, 14.5, 46.5, 1.4);
// Trace de peinture ondulée (polyligne sur une sinusoïde).
const WAVE = Array.from({ length: 13 }, (_, i) => {
  const x = 12.5 + i * 3.2;
  return [x, 50.5 - i * 0.35 + 2 * Math.sin(i * 0.62)];
});
const swoosh = (x, y) => {
  let d = Infinity;
  for (let i = 0; i < WAVE.length - 1; i++) {
    d = Math.min(d, segDist(x, y, WAVE[i][0], WAVE[i][1], WAVE[i + 1][0], WAVE[i + 1][1]));
  }
  return d - 2.4;
};
const smile = (x, y) => {
  if (y < 37.2) return 9;
  return Math.abs(Math.hypot(x - 26.2, y - 36.6) - 2.3) - 0.55;
};

function appIcon(scale = 8) {
  const o = 1.35; // épaisseur du contour
  const k = 0.8; // la mascotte est réduite pour rester dans la tuile
  const fit = (sdf) => (x, y) => sdf((x - 32) / k + 31.5, (y - 32) / k + 31.5) * k;
  const line = (sdf) => (x, y) => sdf(x, y) - o;
  const tile = (x, y) => roundedRect(x, y, 6, 6, 58, 58, 12);
  const mascot = [
    { sdf: line(swoosh), color: INK },
    { sdf: swoosh, color: PAINT },
    { sdf: line(handle), color: INK },
    { sdf: handle, color: PAPER },
    { sdf: (x, y) => Math.max(handle(x, y), -handle(x + 1.6, y + 0.4)), color: SHADE },
    { sdf: line(ferrule), color: INK },
    { sdf: ferrule, color: METAL },
    { sdf: (x, y) => segDist(x, y, 35.6, 21.4, 39.2, 25) - 0.45, color: INK },
    { sdf: line(bristles), color: INK },
    { sdf: bristles, color: PAPER },
    { sdf: (x, y) => Math.max(bristles(x, y), -bristles(x + 2, y + 1.4)), color: SHADE },
    { sdf: (x, y) => ellipse(x, y, 23.4, 31.6, 1.25, 2.1), color: INK },
    { sdf: (x, y) => ellipse(x, y, 29.2, 31.6, 1.25, 2.1), color: INK },
    { sdf: smile, color: INK },
  ].map((l) => ({ ...l, sdf: fit(l.sdf) }));
  return raster(64, scale, [{ sdf: tile, color: SKY }, ...mascot]);
}


// PNG minimal : en-tête, IHDR, IDAT (zlib), IEND.
function crc32(buf) {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png({ buf, px }) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(px, 0);
  ihdr.writeUInt32BE(px, 4);
  ihdr[8] = 8; // bits par composante
  ihdr[9] = 6; // RVBA
  const raw = Buffer.alloc(px * (px * 4 + 1));
  for (let y = 0; y < px; y++) buf.copy(raw, y * (px * 4 + 1) + 1, y * px * 4, (y + 1) * px * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// `--prune` (après `tauri icon`) : on ne garde que les icônes utiles sur Mac.
if (process.argv.includes('--prune')) {
  const dir = path.join(__dirname, '..', 'src-tauri', 'icons');
  const keep = new Set(['32x32.png', '128x128.png', '128x128@2x.png', 'icon.icns', 'icon.png']);
  for (const f of fs.readdirSync(dir)) if (!keep.has(f)) fs.rmSync(path.join(dir, f), { recursive: true });
  process.exit(0);
}

const out = path.join(__dirname, '..', 'build', 'icon.png');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, png(appIcon(16)));
console.log('icône écrite :', out);
