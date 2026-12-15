// Mode sticky : mesure du défilement d'une fenêtre entre deux images capturées.
//
// Chaque image est réduite à quelques colonnes (COLS) en gardant toutes ses lignes :
// une ligne devient un petit profil de luminosité. On cherche le décalage vertical s
// pour lequel les lignes « texturées » de l'image actuelle ressemblent le plus à celles
// de l'image précédente : cur[i] ≈ prev[i + s]. s > 0 : le contenu est monté de s pixels
// (on a fait défiler vers le bas).
//
// Les zones fixes (barre d'onglets, en-tête collant de YouTube) ne bougent pas et votent
// pour s = 0 ; une vidéo en lecture ne ressemble à rien d'une image à l'autre et ne vote
// pour personne ; le reste de la page vote pour le vrai décalage, et gagne.
(function (root) {
  const COLS = 32;
  const COARSE = 4; // la recherche grossière travaille sur des paquets de 4 lignes

  // RVBA (largeur COLS) → luminosité par pixel.
  function lumaOf(data, rows) {
    const out = new Float32Array(rows * COLS);
    for (let i = 0, j = 0; i < out.length; i++, j += 4) {
      out[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
    }
    return out;
  }

  function rowDist(a, ia, b, ib) {
    let d = 0;
    const oa = ia * COLS;
    const ob = ib * COLS;
    for (let c = 0; c < COLS; c++) d += Math.abs(a[oa + c] - b[ob + c]);
    return d / COLS;
  }

  // Ligne texturée : du contraste en travers, ou une vraie différence avec la ligne d'avant.
  function informative(img, rows) {
    const info = new Uint8Array(rows);
    let n = 0;
    for (let i = 0; i < rows; i++) {
      let lo = 255;
      let hi = 0;
      for (let c = 0; c < COLS; c++) {
        const v = img[i * COLS + c];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      if (hi - lo > 14 || (i > 0 && rowDist(img, i, img, i - 1) > 5)) {
        info[i] = 1;
        n++;
      }
    }
    return { info, n };
  }

  // Moyenne par paquets de COARSE lignes.
  function shrink(img, rows) {
    const n = Math.floor(rows / COARSE);
    const out = new Float32Array(n * COLS);
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < COLS; c++) {
        let s = 0;
        for (let k = 0; k < COARSE; k++) s += img[(i * COARSE + k) * COLS + c];
        out[i * COLS + c] = s / COARSE;
      }
    }
    return { img: out, rows: n };
  }

  // Coût d'un décalage : écart moyen des lignes texturées, plafonné (une ligne qui ne
  // ressemble à rien coûte CAP, pas plus) ; une ligne sortie du champ coûte CAP aussi.
  const CAP = 24;
  function cost(prev, cur, rows, info, n, s) {
    let sum = 0;
    let seen = 0;
    const i0 = Math.max(0, -s);
    const i1 = Math.min(rows, rows - s);
    for (let i = i0; i < i1; i++) {
      if (!info[i]) continue;
      seen++;
      const d = rowDist(cur, i, prev, i + s);
      sum += d < CAP ? d : CAP;
    }
    return (sum + (n - seen) * CAP) / n;
  }

  // Renvoie le décalage en pixels de l'image (0 : rien n'a défilé, ou rien de sûr).
  function findShift(prev, cur, rows) {
    const { info, n } = informative(cur, rows);
    if (n < 12) return 0;
    const c0 = cost(prev, cur, rows, info, n, 0);
    if (c0 < 0.75) return 0; // image figée

    // Recherche grossière sur toute la plage, puis fine autour du meilleur paquet.
    const P = shrink(prev, rows);
    const C = shrink(cur, rows);
    const cinfo = new Uint8Array(C.rows);
    let cn = 0;
    for (let i = 0; i < C.rows; i++) {
      for (let k = 0; k < COARSE; k++) if (info[i * COARSE + k]) cinfo[i] = 1;
      cn += cinfo[i];
    }
    const range = Math.floor(C.rows * 0.6);
    const cand = [];
    for (let k = -range; k <= range; k++) cand.push([cost(P.img, C.img, C.rows, cinfo, cn, k), k]);
    cand.sort((a, b) => a[0] - b[0]);

    // On affine autour des trois meilleurs paquets (un petit décalage peut se loger
    // entre deux paquets).
    let best = 0;
    let bestCost = c0;
    const tried = new Set([0]);
    for (const [, k] of cand.slice(0, 3)) {
      for (let s = k * COARSE - COARSE; s <= k * COARSE + COARSE; s++) {
        if (tried.has(s)) continue;
        tried.add(s);
        const c = cost(prev, cur, rows, info, n, s);
        if (c < bestCost || (c === bestCost && Math.abs(s) < Math.abs(best))) {
          bestCost = c;
          best = s;
        }
      }
    }
    // Il faut un gagnant net face à « rien n'a bougé ». Une vidéo en lecture coûte autant
    // à tous les décalages : seul l'écart compte, pas le rapport.
    if (!best || c0 - bestCost < Math.max(1, c0 * 0.06)) return 0;
    return best;
  }

  const api = { COLS, lumaOf, findShift };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FB_SCROLL = api;
})(typeof window !== 'undefined' ? window : globalThis);
