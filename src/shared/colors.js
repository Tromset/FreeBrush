// Couleurs : conversions (hex, RVB, TSV, TSL), harmonies et contraste.
// Partagé par l'overlay et la fenêtre de réglages.
window.FB_COLORS = (() => {
  // Palette de la DA bleue (+ un rose, utile pour annoter). Touches 1 à 8.
  const DEFAULT_PALETTE = ['#2563eb', '#8db9ff', '#dc2626', '#d97706', '#2f7d5b', '#da5893', '#0f0f0f', '#fbfbfb'];
  const RECENT_MAX = 10;
  const OPACITY_MIN = 0.05;

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const hex2 = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');

  // '#abc', 'abc', '#aabbcc' ou 'aabbcc' → '#aabbcc' (null si illisible).
  function normalize(str) {
    const m = /^\s*#?([0-9a-f]{3}|[0-9a-f]{6})\s*$/i.exec(String(str ?? ''));
    if (!m) return null;
    let h = m[1].toLowerCase();
    if (h.length === 3) h = [...h].map((c) => c + c).join('');
    return `#${h}`;
  }

  function toRgb(hex) {
    const h = normalize(hex);
    if (!h) return { r: 0, g: 0, b: 0 };
    const n = parseInt(h.slice(1), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  const fromRgb = ({ r, g, b }) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

  // TSV : h en degrés [0, 360), s et v dans [0, 1].
  function rgbToHsv({ r, g, b }) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    let h = 0;
    if (d) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h = (h * 60 + 360) % 360;
    }
    return { h, s: max ? d / max : 0, v: max };
  }

  function hsvToRgb({ h, s, v }) {
    const f = (n) => {
      const k = (n + h / 60) % 6;
      return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255;
    };
    return { r: f(5), g: f(3), b: f(1) };
  }

  // TSL : h en degrés, s et l dans [0, 1].
  function rgbToHsl({ r, g, b }) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    const { h } = rgbToHsv({ r: r * 255, g: g * 255, b: b * 255 });
    return { h, s: d ? d / (1 - Math.abs(2 * l - 1)) : 0, l };
  }

  function hslToRgb({ h, s, l }) {
    const a = s * Math.min(l, 1 - l);
    const f = (n) => {
      const k = (n + h / 30) % 12;
      return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
    };
    return { r: f(0), g: f(8), b: f(4) };
  }

  const toHsv = (hex) => rgbToHsv(toRgb(hex));
  const fromHsv = (hsv) => fromRgb(hsvToRgb(hsv));
  const toHsl = (hex) => rgbToHsl(toRgb(hex));
  const fromHsl = (hsl) => fromRgb(hslToRgb(hsl));

  // Mélange linéaire de deux couleurs (t = 0 : a, t = 1 : b).
  function mix(a, b, t) {
    const A = toRgb(a);
    const B = toRgb(b);
    return fromRgb({ r: A.r + (B.r - A.r) * t, g: A.g + (B.g - A.g) * t, b: A.b + (B.b - A.b) * t });
  }

  function luminance(hex) {
    const { r, g, b } = toRgb(hex);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  }

  // Encre lisible posée sur cette couleur.
  const contrastOf = (hex) => (luminance(hex) > 0.6 ? '#0f0f0f' : '#ffffff');

  const same = (a, b) => normalize(a) !== null && normalize(a) === normalize(b);

  // Harmonies : rotations de teinte (même saturation, même luminosité) ou nuances.
  const HARMONIES = [
    { id: 'complement', label: 'Opposée', title: 'Complémentaires : la couleur opposée sur la roue, et ses voisines' },
    { id: 'analog', label: 'Voisines', title: 'Analogues : les teintes voisines sur la roue' },
    { id: 'triad', label: 'Triade', title: 'Triade : trois teintes à 120° les unes des autres' },
    { id: 'square', label: 'Carré', title: 'Carré : quatre teintes à 90° les unes des autres' },
    { id: 'shades', label: 'Nuances', title: 'Nuances : la même teinte, plus claire ou plus foncée' },
  ];
  const HUE_STEPS = {
    complement: [0, 150, 180, 210],
    analog: [-60, -30, 0, 30, 60],
    triad: [0, 120, 240],
    square: [0, 90, 180, 270],
  };

  function harmony(hex, kind) {
    const base = normalize(hex) || DEFAULT_PALETTE[0];
    if (kind === 'shades') {
      return [mix(base, '#ffffff', 0.7), mix(base, '#ffffff', 0.4), base, mix(base, '#000000', 0.3), mix(base, '#000000', 0.6)];
    }
    const hsl = toHsl(base);
    // Un gris n'a pas de teinte : on lui en prête une pour que la roue serve quand même.
    const s = hsl.s < 0.08 ? 0.6 : hsl.s;
    const l = hsl.l < 0.12 || hsl.l > 0.92 ? 0.5 : hsl.l;
    return (HUE_STEPS[kind] || HUE_STEPS.complement).map((dh) =>
      dh === 0 ? base : fromHsl({ h: (hsl.h + dh + 360) % 360, s, l })
    );
  }

  // Palette enregistrée → toujours 8 couleurs valides.
  function sanitizePalette(list) {
    return DEFAULT_PALETTE.map((d, i) => (Array.isArray(list) && normalize(list[i])) || d);
  }

  const clampOpacity = (o) => {
    const n = Number(o);
    return Number.isFinite(n) ? clamp(n, OPACITY_MIN, 1) : 1;
  };

  // Valeur CSS d'une couleur à une opacité donnée.
  const withAlpha = (hex, a = 1) => (a >= 1 ? normalize(hex) || hex : `${normalize(hex) || hex}${hex2(a * 255)}`);

  return {
    DEFAULT_PALETTE,
    RECENT_MAX,
    OPACITY_MIN,
    HARMONIES,
    normalize,
    toRgb,
    fromRgb,
    hsvToRgb,
    toHsv,
    fromHsv,
    toHsl,
    fromHsl,
    mix,
    luminance,
    contrastOf,
    same,
    harmony,
    sanitizePalette,
    clampOpacity,
    withAlpha,
  };
})();
