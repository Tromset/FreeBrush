#!/usr/bin/env node
// Dessine l'icône de l'app en code (pas de fichier source binaire) et l'écrit en PNG
// 1024x1024 dans build/icon.png. `npm run icons` en tire ensuite les icônes de Tauri
// (src-tauri/icons, .icns compris) et celle du site (docs/icon.png).
//
// Le logo : un seul coup de peinture, avec une boucle, qui écrit le « f » de FreeBrush.
// Le même tracé sert dans la fenêtre de réglages (src/shared/icons.js), la barre de menus
// (src-tauri/src/icons.rs) et la démo du site (docs/demo.js) : les changer ensemble.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

// Courbes de Bézier dans un repère 64x64 : crochet, hampe, boucle, barre.
const CURVES = [
  [40, 11.5, 34.5, 14.5, 33, 23.5],
  [31, 35.5, 30.5, 50, 21.5, 50],
  [12.5, 50, 12.5, 38, 25.3, 34.4],
  [34, 32, 42, 33.5, 49.5, 30.2],
];
const STEPS = 28;
const POINTS = [[46.5, 16.5]];
for (const c of CURVES) {
  const [x0, y0] = POINTS[POINTS.length - 1];
  const [x1, y1, x2, y2, x3, y3] = c;
  for (let i = 1; i <= STEPS; i++) {
    const t = i / STEPS, u = 1 - t;
    const mix = (a, b, c, d) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
    POINTS.push([mix(x0, x1, x2, x3), mix(y0, y1, y2, y3)]);
  }
}
const LENGTHS = [0];
for (let i = 1; i < POINTS.length; i++) {
  LENGTHS.push(LENGTHS[i - 1] + Math.hypot(POINTS[i][0] - POINTS[i - 1][0], POINTS[i][1] - POINTS[i - 1][1]));
}
const TOTAL = LENGTHS[LENGTHS.length - 1];

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Bruit lisse à une dimension, toujours le même d'une exécution à l'autre.
const hash = (n) => {
  const v = Math.sin(n * 127.1 + 3.7) * 43758.5453;
  return v - Math.floor(v);
};
const noise = (v) => {
  const i = Math.floor(v);
  return hash(i) + (hash(i + 1) - hash(i)) * smooth(0, 1, v - i);
};

// La main appuie au départ, allège dans la hampe et reprend dans la boucle.
const radius = (s) => 4.05 - 0.55 * Math.sin(Math.PI * clamp(s / 0.5)) + 0.2 * smooth(0.5, 0.75, s);

// Point le plus proche sur le tracé, entre les indices a et b : distance au bord,
// avancée s (0 à 1) et place v dans la largeur (-1 à 1).
function nearest(x, y, a, b) {
  let d = Infinity, s = 0, v = 0;
  for (let i = a; i < b; i++) {
    const [ax, ay] = POINTS[i], [bx, by] = POINTS[i + 1];
    const dx = bx - ax, dy = by - ay;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
    const ex = x - ax - t * dx, ey = y - ay - t * dy;
    const q = (LENGTHS[i] + t * (LENGTHS[i + 1] - LENGTHS[i])) / TOTAL;
    const r = radius(q);
    const e = Math.hypot(ex, ey) - r;
    if (e < d) {
      d = e;
      s = q;
      v = (dx * ey - dy * ex) / Math.hypot(dx, dy) / r;
    }
  }
  return { d, s, v };
}
function tileDist(x, y) {
  const r = 11.8;
  const qx = Math.abs(x - 32) - (25.8 - r), qy = Math.abs(y - 32) - (25.8 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

const TOP = [86, 148, 255];
const BOTTOM = [26, 76, 214];
const SHADOW = [10, 34, 112];
const PAINT = [255, 255, 255];
const STREAK = [176, 203, 255];

// Couleur de la peinture : sillons du pinceau, et un peu de volume d'un côté du trait.
function paint(s, v) {
  const grain = noise(v * 6 + 40 + noise(s * 7) * 0.6) * 0.5 + noise(v * 15 + 90 + s * 4) * 0.5;
  const side = smooth(0.35, 1, -v) * 0.45;
  return mix3(PAINT, STREAK, clamp(smooth(0.5, 0.95, grain) * 0.6 * smooth(1, 0.7, Math.abs(v)) + side));
}

function appIcon(px = 1024) {
  const buf = Buffer.alloc(px * px * 4);
  const scale = px / 64;
  const FIT = 0.92; // le tracé laisse de l'air autour de lui
  const LOOP = STEPS * 2; // la boucle et la barre passent par-dessus la hampe
  const cover = (d, k = 1) => clamp(0.5 - d * scale * k);
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const x = (i + 0.5) / scale, y = (j + 0.5) / scale;
      const tile = cover(tileDist(x, y));
      if (!tile) continue;
      let c = mix3(TOP, BOTTOM, smooth(4, 60, y * 0.85 + x * 0.15));
      // Liseré de lumière en haut de la tuile.
      c = mix3(c, PAINT, smooth(-0.45, 0, tileDist(x, y)) * smooth(16, 6, y) * 0.3);
      const over = (color, a) => (c = mix3(c, color, a));

      const gx = (x - 32) / FIT + 32.25, gy = (y - 32) / FIT + 32.1;
      const near = nearest(gx - 0.3, gy - 1.5, 0, POINTS.length - 1);
      over(SHADOW, 0.42 * smooth(2.6, -1.6, near.d));
      const under = nearest(gx, gy, 0, LOOP);
      const upper = nearest(gx, gy, LOOP, POINTS.length - 1);
      const stem = cover(under.d, FIT);
      over(paint(under.s, under.v), stem);
      // Ombre de la barre sur la hampe, seulement au croisement.
      const fall = nearest(gx, gy - 0.9, STEPS * 3 - 6, POINTS.length - 1);
      over(SHADOW, stem * 0.5 * smooth(2.1, -0.6, fall.d) * smooth(24, 28, gx));
      // Le pinceau sèche au bout de la barre : les poils se séparent.
      const dry = smooth(0.84, 1, upper.s);
      const past = gx > 49.5 ? (gx - 49.5) / 4 : 0;
      // Coupe nette au raccord avec la hampe, dont le bout rond est caché dessous.
      const joint = upper.s > LENGTHS[LOOP] / TOTAL ? 1 : 0;
      const hair = noise(upper.v * 6 + 12 + upper.s * 2) * 0.55 + noise(upper.v * 14 + 31) * 0.45;
      const keep = smooth(-0.12, 0.12, hair + 0.55 - dry * 0.85 - past * 0.55);
      over(paint(upper.s, upper.v), cover(upper.d, FIT) * keep * joint);

      const o = (j * px + i) * 4;
      for (let k = 0; k < 3; k++) buf[o + k] = Math.round(c[k]);
      buf[o + 3] = Math.round(tile * 255);
    }
  }
  return { buf, px };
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

// `--prune` (après `tauri icon`) : on ne garde que les icônes utiles sur Mac, et le site
// reprend la sienne.
if (process.argv.includes('--prune')) {
  const dir = path.join(__dirname, '..', 'src-tauri', 'icons');
  const keep = new Set(['32x32.png', '128x128.png', '128x128@2x.png', 'icon.icns', 'icon.png']);
  for (const f of fs.readdirSync(dir)) if (!keep.has(f)) fs.rmSync(path.join(dir, f), { recursive: true });
  fs.copyFileSync(path.join(dir, '128x128@2x.png'), path.join(__dirname, '..', 'docs', 'icon.png'));
  process.exit(0);
}

const out = path.join(__dirname, '..', 'build', 'icon.png');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, png(appIcon(1024)));
console.log('icône écrite :', out);
