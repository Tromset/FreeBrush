// Moteur de peinture du hero : gouache épaisse, humide, éclairée en temps réel.
// WebGL1 sans extension ni bibliothèque. La matière est un relief (hauteur sur
// 16 bits, répartie sur deux canaux) et une couleur, tous deux persistants.
// Une image = pinceau -> flous (creux, ombre) -> éclairage.
(function () {
  "use strict";

  // ---------- Constantes ----------
  var LANES = 21;          // colonnes de poils dans la largeur du ruban
  var SPREAD = 1.12;       // le ruban déborde un peu du pinceau : bords lissés dans le shader
  var STRIDE = 10;         // x, y, v, sPoil, sCentre, sec, pression, largeur, sens x, sens y
  var MAX_PIXELS = 5.4e6;  // plafond de définition du canvas
  var MAX_STROKES = 80;    // traits gardés en mémoire pour les rejouer
  var WIPE_MS = 520;

  // ---------- Shaders ----------
  var PRE = "precision highp float;\n";

  // Hauteur en px CSS, 0..HM, sur deux canaux 8 bits.
  var PACK = [
    "const float HM = 32.0;",
    "vec2 pack(float h){ float t = floor(clamp(h / HM, 0.0, 1.0) * 65535.0 + 0.5); float a = floor(t / 256.0); return vec2(a, t - a * 256.0) / 255.0; }",
    "float unpack(vec2 c){ return dot(floor(c * 255.0 + 0.5), vec2(256.0, 1.0)) / 65535.0 * HM; }"
  ].join("\n");

  var NOISE = [
    "float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }",
    "float noise(vec2 p){",
    "  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);",
    "  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);",
    "}"
  ].join("\n");

  var VS_QUAD = "attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }";

  var VS_BRUSH = PRE + [
    "attribute vec4 aA; attribute vec4 aB; attribute vec2 aC;",
    "uniform vec2 uSize;",
    "varying vec4 vA; varying vec2 vB; varying vec2 vC;",
    "void main(){",
    "  vA = vec4(aA.z, aA.w, aB.x, aB.y); vB = aB.zw; vC = aC;",
    "  gl_Position = vec4(aA.x / uSize.x * 2.0 - 1.0, 1.0 - aA.y / uSize.y * 2.0, 0.0, 1.0);",
    "}"
  ].join("\n");

  // Le pinceau : relief et couleur calculés dans le repère (poil, distance).
  var FS_BRUSH = PRE + PACK + "\n" + NOISE + "\n" + [
    "uniform sampler2D uC, uH;",
    "uniform vec2 uRes, uPx; uniform float uR, uSeed, uMode; uniform vec3 uColor;",
    "varying vec4 vA; varying vec2 vB; varying vec2 vC;",
    "float below(vec2 p){ return unpack(texture2D(uH, p).rg); }",
    "void main(){",
    "  float v = vA.x, s = vA.y, c = vA.z, dry = vA.w, press = vB.x, wide = vB.y;",
    "  vec2 uv = gl_FragCoord.xy / uRes;",
    "  vec4 oc = texture2D(uC, uv), oh = texture2D(uH, uv);",
    "  float H0 = unpack(oh.rg);",
    "  float side = v < 0.0 ? 7.0 : 31.0, S = uSeed;",
    "  float T = clamp(1.3 + uR * 0.062, 1.7, 6.2);",             // épaisseur de matière
    "  float k = clamp(uR / 40.0, 0.55, 1.35);",                  // grosseur des poils
    "  float x = v * uR + (noise(vec2(c / 70.0, S)) - 0.5) * 3.0 * k + 200.0;",

    // Poils : trois échelles, très étirées dans le sens du trait.
    "  float n1 = noise(vec2(x / (7.5 * k), s / 260.0 + S * 3.1));",
    "  float n2 = noise(vec2(x / (3.1 * k), s / 170.0 + S * 5.7));",
    "  float n3 = noise(vec2(x / (1.45 * k), s / 95.0 + S * 7.3));",
    "  float hair = n1 * 0.36 + n2 * 0.38 + n3 * 0.26;",
    "  float b = smoothstep(0.2, 0.8, hair);",

    // Charge : plus le pinceau est sec, plus les poils lâchent, par plaques.
    "  float skip = noise(vec2(x / (2.2 * k), s / 17.0 + S)) * 0.6 + noise(vec2(x / 1.3, s / 6.0 - S)) * 0.4;",
    "  float av = abs(v);",
    "  float d = dry + av * av * dry * 0.35 + (noise(vec2(c / 38.0, side + S)) - 0.5) * 0.25 * smoothstep(0.1, 0.5, dry);",
    "  float thr = mix(-0.45, 1.12, clamp(d, 0.0, 1.0));",
    "  float g = mix(b, b * 0.72 + skip * 0.42, smoothstep(0.12, 0.6, d)) - thr;",
    "  float hold = smoothstep(0.0, 0.1, g);",

    // Contour : distance au bord en px, irrégulière.
    "  float wob = (noise(vec2(c / 46.0, side + S * 2.0)) * 0.07 + noise(vec2(c / 13.0, side - S)) * 0.028) * uR;",
    "  float ex = (1.0 - av) * uR * wide - wob * wide;",
    "  float start = uR * (0.42 * pow(av, 3.5) + 0.2 * noise(vec2(x / (13.0 * k), S)) + 0.1 * noise(vec2(x / (4.5 * k), S * 2.0)));",
    "  float es = c - start;",
    "  float q = clamp(0.5 + 0.5 * (es - ex) / 5.0, 0.0, 1.0);",
    "  float e = mix(es, ex, q) - 5.0 * q * (1.0 - q);",
    "  float edge = smoothstep(0.0, 0.9, e);",
    "  float r = clamp(e / (T * 0.95 + 0.6), 0.0, 1.0);",
    "  float round_ = sqrt(max(1.0 - (1.0 - r) * (1.0 - r), 0.0));",
    "  float cov = edge * hold;",
    "  if (cov < 0.004) discard;",

    // Relief : corps, sillons, bourrelets latéraux, paquet de départ.
    "  float wet = 1.0 - clamp(d, 0.0, 1.0);",
    "  float slow = noise(vec2(x / 34.0, c / 58.0 + S)) - 0.5;",
    "  float body = T * (0.62 + 0.55 * slow) * mix(0.32, 1.0, wet) * mix(0.7, 1.08, clamp(press, 0.0, 1.3));",
    // Les sillons ne sont pas égaux : par endroits la pâte est presque lisse.
    "  float deep = 0.35 + 1.1 * smoothstep(0.25, 0.75, noise(vec2(x / (17.0 * k), s / 150.0 - S * 6.0)));",
    "  float gro = T * ((n1 - 0.5) * 1.15 + ((n2 - 0.5) * 0.62 + (n3 - 0.5) * 0.2) * deep) * mix(0.55, 1.0, wet);",
    "  float chat = T * (noise(vec2(x / 7.0, c / 4.2 + S)) - 0.5) * 0.1 + T * (noise(vec2(x / 2.6, c / 9.0 - S)) - 0.5) * 0.1;",
    "  float rw = clamp(uR * 0.075, 1.5, 5.0);",
    "  float rp = (ex - rw * 1.25) / rw;",
    "  float rim = exp(-rp * rp) * T * (0.3 + 1.05 * noise(vec2(c / 31.0, side + S * 4.0))) * wet * wet;",
    "  float sp = (es - uR * 0.16) / (uR * 0.17);",
    "  float blob = exp(-sp * sp) * T * 0.75 * (0.35 + noise(vec2(x / 11.0, S * 9.0))) + T * 0.35 * exp(-max(es, 0.0) / (uR * 1.6));",
    "  float h = max(body + gro + chat, T * 0.07) * round_ + (rim + blob) * round_;",
    "  h *= mix(1.0, smoothstep(-0.02, 0.42, g), smoothstep(0.0, 0.35, d));",

    // Matière déjà posée : écrasée sous le pinceau, repoussée vers les bords.
    "  float squash = mix(1.0, 0.1, round_ * hold);",
    // Moyenne du dessous, prise en avant du pinceau : jamais dans le trait en cours.
    "  vec2 fw = normalize(vec2(vC.x, -vC.y)) * T, la = vec2(-fw.y, fw.x);",
    "  float under = below(uv + fw * 0.5 * uPx) + below(uv + (fw * 0.8 + la * 0.9) * uPx) + below(uv + (fw * 0.8 - la * 0.9) * uPx) + below(uv + (fw * 1.7 + la * 0.5) * uPx) + below(uv + (fw * 1.7 - la * 0.5) * uPx) + below(uv + fw * 2.4 * uPx);",
    "  under = min(under / 6.0, T);",
    "  float lift = under * 0.6 * round_ * hold;",
    "  float H1 = mix(H0, h + H0 * squash + lift + rim * min(H0 / T, 1.0) * 0.35, cov);",
    "  H1 = min(H1, T * 0.6 + 13.0);",
    "  if (uMode > 0.5) { gl_FragColor = vec4(pack(H1), mix(oh.b, wet, cov), 1.0); return; }",

    // Couleur : pigment mal mélangé, et un peu de la couche humide du dessous.
    "  float st = noise(vec2(x / (5.0 * k), s / 420.0 + S * 11.0)) - 0.5;",
    "  float st2 = noise(vec2(x / (1.9 * k), s / 210.0 - S * 3.0)) - 0.5;",
    "  vec3 col = uColor * (1.0 + st * 0.2 + st2 * 0.13);",
    "  col = mix(col, vec3(dot(col, vec3(0.3, 0.59, 0.11))) + 0.1, max(st, 0.0) * 0.16);",
    "  float pick = smoothstep(0.42, 0.85, noise(vec2(x / (4.2 * k), s / 330.0 + S * 13.0))) * 0.5 * oc.a;",
    "  col = mix(col, exp(mix(log(col + 0.02), log(oc.rgb + 0.02), 0.75)), pick);",
    "  float a = cov + oc.a * (1.0 - cov);",
    "  gl_FragColor = vec4(clamp((col * cov + oc.rgb * oc.a * (1.0 - cov)) / max(a, 0.001), 0.0, 1.0), a);",
    "}"
  ].join("\n");

  // Flou séparable. R = hauteur moyenne, G = couverture moyenne.
  var FS_BLUR = PRE + PACK + "\n" + [
    "uniform sampler2D uC, uH; uniform vec2 uRes, uDir; uniform float uMode;",
    "vec2 tap(vec2 p){",
    "  if (uMode < 0.5) return texture2D(uH, p).rg;",
    "  return vec2(unpack(texture2D(uH, p).rg) / 14.0, texture2D(uC, p).a);",
    "}",
    "void main(){",
    "  vec2 p = gl_FragCoord.xy / uRes;",
    "  vec2 t = tap(p) * 0.2042;",
    "  t += (tap(p + uDir) + tap(p - uDir)) * 0.1802;",
    "  t += (tap(p + uDir * 2.0) + tap(p - uDir * 2.0)) * 0.1238;",
    "  t += (tap(p + uDir * 3.0) + tap(p - uDir * 3.0)) * 0.0663;",
    "  t += (tap(p + uDir * 4.0) + tap(p - uDir * 4.0)) * 0.0276;",
    "  gl_FragColor = vec4(t, 0.0, 1.0);",
    "}"
  ].join("\n");

  // Éclairage.
  var FS_LIGHT = PRE + PACK + "\n" + NOISE + "\n" + [
    "uniform sampler2D uC, uH, uB1, uB2;",
    "uniform vec2 uRes, uLight; uniform float uDpr, uWipe;",
    "float H(vec2 o){ return unpack(texture2D(uH, (gl_FragCoord.xy + o) / uRes).rg); }",
    "float soft(float x){ return x * x * (3.0 - 2.0 * x); }",
    "vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }",
    "vec3 aces(vec3 x){ return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }",
    // Inverse d'ACES : à plat, la teinte affichée est exactement celle demandée.
    "vec3 unaces(vec3 y){ y = min(y, vec3(0.89)); vec3 a = 2.51 - 2.43 * y, b = 0.03 - 0.59 * y; return (-b + sqrt(b * b + 0.56 * a * y)) / (2.0 * a); }",
    "float box(vec2 p, vec2 c, vec2 h, float w){ vec2 q = h - abs(p - c); return smoothstep(-w, w, q.x) * smoothstep(-w, w, q.y); }",
    // Atelier réfléchi : une fenêtre à croisillons, un panneau diffusant, un plafond gris.
    "vec3 room(vec3 r, vec2 l, float rough){",
    "  vec2 p = r.xy / max(r.z + 0.25, 0.2);",
    "  vec2 u = normalize(l), t = vec2(-u.y, u.x);",
    "  p = vec2(dot(p, t), dot(p, u));",
    "  float w = 0.13 + rough * 0.75;",
    "  float win = box(p, vec2(0.0, 0.98), vec2(0.6, 0.33), w);",
    "  float bar = 1.0 - (1.0 - smoothstep(0.02, 0.05 + w * 0.6, abs(p.x))) * 0.75 * (1.0 - smoothstep(0.1, 0.4, rough));",
    "  float fill = box(p, vec2(-0.5, -1.25), vec2(1.1, 0.3), w + 0.2);",
    "  return vec3(1.0, 0.985, 0.95) * win * bar * (9.0 + 36.0 * smoothstep(0.5, 1.4, p.y)) / (1.0 + rough * 2.2) + vec3(0.8, 0.9, 1.0) * (fill * 2.2 + 0.35 + 0.5 * smoothstep(-0.6, 1.4, p.y));",
    "}",
    "vec3 bump(vec2 g){ return normalize(vec3(-g * 1.25 / (1.0 + 0.22 * length(g)), 1.0)); }",
    "void main(){",
    "  vec2 px = gl_FragCoord.xy, uv = px / uRes;",
    "  vec4 C = texture2D(uC, uv);",
    "  vec2 b2 = texture2D(uB2, uv).rg;",
    "  if (C.a < 0.002 && b2.g < 0.002) { gl_FragColor = vec4(0.0); return; }",

    // Lumière : une fenêtre fixe, attirée par le pointeur.
    "  vec2 toL = (uLight - px) / (0.55 * max(uRes.x, uRes.y));",
    "  vec2 l2 = vec2(-0.42, 0.58) + toL / (1.0 + length(toL)) * 0.62;",
    "  float ll = length(l2); l2 *= clamp(ll, 0.5, 1.0) / max(ll, 0.001);",
    "  vec3 L = normalize(vec3(l2, 0.82));",

    // Effacement : coup de chiffon, les zones minces partent d'abord.
    "  float keep = 1.0;",
    "  if (uWipe > 0.0) {",
    "    vec2 w = px / uDpr;",
    "    float n = noise(vec2(w.x / 130.0 + w.y / 60.0, w.y / 5.0)) * 0.6 + noise(w / 26.0) * 0.4;",
    "    keep = smoothstep(0.0, 0.16, n * 0.5 + b2.r * 0.5 + uv.x * 0.45 + 0.18 - uWipe * 1.75);",
    "  }",

    // Ombre portée : contact net, puis pénombre large du côté opposé à la lumière.
    "  vec2 off = l2 * uDpr / uRes;",
    "  float sh = soft(texture2D(uB1, uv + off * 2.2).g) * 0.2 + soft(texture2D(uB2, uv + off * 6.5).g) * 0.32;",
    "  sh = clamp(sh, 0.0, 0.5) * keep; sh = max(sh + (hash(px + 7.0) - 0.5) / 255.0 * step(0.002, sh), 0.0);",
    "  float cov = C.a * keep;",
    "  if (cov < 0.004) { gl_FragColor = vec4(0.0, 0.0, 0.0, sh); return; }",

    // Normales : fines (surface) et adoucies (lumière diffusée sous la surface).
    "  float h = H(vec2(0));",
    "  float hl = H(vec2(-1, 0)), hr = H(vec2(1, 0)), hd = H(vec2(0, -1)), hu = H(vec2(0, 1));",
    "  float a1 = H(vec2(-1, -1)), a2_ = H(vec2(1, -1)), a3 = H(vec2(-1, 1)), a4 = H(vec2(1, 1));",
    "  vec2 grad = vec2((hr - hl) * 2.0 + a2_ + a4 - a1 - a3, (hu - hd) * 2.0 + a3 + a4 - a1 - a2_) * 0.125 * uDpr;",
    "  vec3 N = bump(grad);",
    // Courbure : sert à lisser les reflets plus fins qu'un pixel.
    "  float hxy = (a1 + a4 - a2_ - a3) * 0.25;",
    "  vec2 cx = vec2(hl + hr - 2.0 * h, hxy) * uDpr, cy = vec2(hxy, hd + hu - 2.0 * h) * uDpr;",
    "  vec2 q = 1.5 * uDpr / uRes;",
    "  vec2 gs = vec2(texture2D(uB1, uv + vec2(q.x, 0)).r - texture2D(uB1, uv - vec2(q.x, 0)).r, texture2D(uB1, uv + vec2(0, q.y)).r - texture2D(uB1, uv - vec2(0, q.y)).r) * 14.0 / 3.0;",
    "  vec3 Ns = normalize(vec3(-gs * 1.7, 1.0));",

    // Creux et crêtes, à deux échelles.
    "  float m1 = texture2D(uB1, uv).r * 14.0, m2 = b2.r * 14.0;",
    "  float lap = (hl + hr + hd + hu) * 0.25 - h;",
    "  float cav = max(m1 - h, 0.0) * 0.5 + max(m2 - h, 0.0) * 0.12 + max(lap, 0.0) * 0.9;",
    "  float ao = 1.0 / (1.0 + cav * 1.6);",
    "  float crest = clamp((h - m1) * 0.6 + 0.3, 0.0, 1.0);",

    // Ombres que les crêtes se portent entre elles.
    "  float occ = 0.0, tz = L.z / length(L.xy);",
    "  vec2 ld = normalize(L.xy);",
    "  for (int i = 1; i <= 6; i++) {",
    "    float t = (0.55 + float(i) * float(i) * 0.27);",
    "    occ = max(occ, (H(ld * t * uDpr) - h - t * tz * 0.8) / (0.45 + t * 0.22));",
    "  }",
    "  float lit = 1.0 - 0.72 * smoothstep(0.0, 1.0, occ);",

    // Diffusion : la couleur dominante traverse la matière, les autres non.
    "  vec3 alb = unaces(lin(C.rgb));",
    "  vec3 sss = 0.18 + 0.45 * C.rgb / max(max(C.r, C.g), max(C.b, 0.05));",
    "  float w = 0.22, base = (L.z + w) / (1.0 + w);",
    "  float df = max((dot(N, L) + w) / (1.0 + w), 0.0) / base, ds = max((dot(Ns, L) + w) / (1.0 + w), 0.0) / base;",
    "  vec3 diff = mix(vec3(df * lit), vec3(ds * mix(lit, 1.0, 0.45)), sss);",
    "  vec3 amb = vec3(0.9, 0.96, 1.08) * (0.82 + 0.18 * N.y) * ao;",
    "  vec3 col = alb * (diff * 0.74 * mix(ao, 1.0, 0.45) + amb * 0.28);",
    "  col *= mix(vec3(1.0), 0.6 + 0.4 * normalize(C.rgb + 0.05) * 1.6, (1.0 - ao) * 0.6);",

    // Reflets mouillés : crêtes brillantes, creux et poils secs plus mats.
    "  float wet = texture2D(uH, uv).b;",
    "  float grain = noise(px / uDpr * 0.9) * 0.5 + noise(px / uDpr * 0.23) * 0.5;",
    "  float rough = clamp(mix(0.52, 0.13, crest * (0.35 + 0.65 * wet)) + (grain - 0.5) * 0.14 + min(abs(lap) * 0.55, 0.22), 0.1, 0.75);",
    "  vec3 V = normalize(vec3((0.5 - uv) * 0.5, 1.0));",
    "  float sharp = length(cx) + length(cy);",
    "  rough = min(rough + sharp * 0.1, 0.8);",
    "  vec3 spec = vec3(0.0), Hv = normalize(L + V);",
    "  float a2 = rough * rough + 0.03; a2 *= a2;",
    "  for (int j = 0; j < 4; j++) {",
    "    vec2 o = j == 0 ? vec2(-0.37, -0.13) : j == 1 ? vec2(0.13, -0.37) : j == 2 ? vec2(0.37, 0.13) : vec2(-0.13, 0.37);",
    "    vec3 n = bump(grad + cx * o.x + cy * o.y);",
    "    float F = 0.04 + (1.0 - rough) * 0.75 * pow(1.0 - max(dot(n, V), 0.0), 5.0);",
    "    float nh = max(dot(n, Hv), 0.0), D = a2 / (3.1416 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));",
    "    vec3 e = room(reflect(-V, n), l2, rough) * F * mix(0.35, 1.0, lit) + vec3(1.0, 0.98, 0.94) * min(D * 0.012, 1.2) * lit * max(dot(n, L), 0.0);",
    // Moyenne après compression : pas de scintillement en pointillés.
    "    spec += e / (1.0 + e);",
    "  }",
    "  spec *= 0.25; spec = spec / (1.0 - min(spec, vec3(0.9))) * mix(ao, 1.0, 0.25);",
    "  col += spec * smoothstep(0.1, 1.2, h);",

    "  vec3 o = pow(aces(col), vec3(1.0 / 2.2)) + (hash(px) - 0.5) / 255.0;",
    "  gl_FragColor = vec4(clamp(o, 0.0, 1.0) * cov, cov + sh * (1.0 - cov));",
    "}"
  ].join("\n");

  // ---------- Outils ----------
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }

  function parseColor(str) {
    var m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(str).trim());
    if (m) {
      var h = m[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      var n = parseInt(h, 16);
      return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
    }
    m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(String(str).trim());
    if (m) return [m[1] / 255, m[2] / 255, m[3] / 255];
    return [0x25 / 255, 0x63 / 255, 0xeb / 255];
  }

  // Catmull-Rom centripète : ni boucle ni dépassement entre deux points serrés.
  function catmull(p0, p1, p2, p3, t) {
    function step(a, b) { return Math.max(Math.pow(Math.hypot(b.x - a.x, b.y - a.y), 0.5), 0.001); }
    var d1 = step(p0, p1), d2 = step(p1, p2), d3 = step(p2, p3);
    function axis(k) {
      var m1 = (p1[k] - p0[k]) / d1 - (p2[k] - p0[k]) / (d1 + d2) + (p2[k] - p1[k]) / d2;
      var m2 = (p2[k] - p1[k]) / d2 - (p3[k] - p1[k]) / (d2 + d3) + (p3[k] - p2[k]) / d3;
      m1 *= d2; m2 *= d2;
      var a = 2 * p1[k] - 2 * p2[k] + m1 + m2, b = -3 * p1[k] + 3 * p2[k] - 2 * m1 - m2;
      return ((a * t + b) * t + m1) * t + p1[k];
    }
    return { x: axis("x"), y: axis("y"), p: p1.p + (p2.p - p1.p) * t };
  }

  function mirror(a, b) { return { x: 2 * a.x - b.x, y: 2 * a.y - b.y, p: a.p }; }

  // ---------- Ruban de poils ----------
  // Chaque échantillon pose une rangée de LANES sommets. Le manche traîne derrière
  // la pointe (pas de rotation brusque) et un poil ne recule jamais (pas de pli).
  function Ribbon(opts) {
    this.size = opts.size;
    this.R = opts.size / 2;
    this.rgb = parseColor(opts.color);
    this.seed = opts.seed;
    this.user = !!opts.user;
    this.data = new Float32Array(LANES * STRIDE * 256);
    this.rows = 0;     // rangées calculées
    this.drawn = 0;    // rangées déjà peintes
    this.c = 0;
    this.last = null;
    this.tail = null;
    this.lane = null;
    this.dx = 1; this.dy = 0;
    this.flip = 1;     // le pinceau repart en arrière sans pivoter
    this.path = 0;     // distance totale
    this.breaks = {};  // rangées qui commencent une nouvelle passe
  }

  Ribbon.prototype.begin = function (x, y, dx, dy) {
    var l = Math.hypot(dx, dy) || 1, lag = this.R * 0.55;
    this.dx = dx / l; this.dy = dy / l;
    this.tail = { x: x - this.dx * lag, y: y - this.dy * lag };
    this.last = null;
  };

  Ribbon.prototype.push = function (x, y, dry, press, wide) {
    var lag = this.R * 0.55, need = (this.rows + 1) * LANES * STRIDE, i;
    if (need > this.data.length) {
      var bigger = new Float32Array(this.data.length * 2);
      bigger.set(this.data); this.data = bigger;
    }
    if (this.last) {
      var px = x - this.last.x, py = y - this.last.y, pl = Math.hypot(px, py);
      if (pl > 0.05 && px * this.dx + py * this.dy < -0.25 * pl) { this.back(dry, press, wide); this.push(x, y, dry, press, wide); return; }
    }
    var tx = x - this.tail.x, ty = y - this.tail.y, tl = Math.hypot(tx, ty);
    if (tl > 0.01) {
      if (tl > lag) { this.tail.x = x - tx / tl * lag; this.tail.y = y - ty / tl * lag; }
      this.dx = tx / tl; this.dy = ty / tl;
    }
    if (this.last) { var go = Math.hypot(x - this.last.x, y - this.last.y); this.c += go; this.path += go; }
    this.last = { x: x, y: y };
    var first = !this.lane;
    if (first) this.lane = [];
    var o = this.rows * LANES * STRIDE;
    for (i = 0; i < LANES; i++) {
      var v = (i / (LANES - 1) * 2 - 1) * SPREAD;
      var lx = x - this.dy * v * this.R * wide * this.flip, ly = y + this.dx * v * this.R * wide * this.flip;
      var b = this.lane[i];
      if (first) b = this.lane[i] = { x: lx, y: ly, s: this.path };
      else {
        var mx = lx - b.x, my = ly - b.y;
        if (mx * this.dx + my * this.dy > 0) { b.s += Math.hypot(mx, my); b.x = lx; b.y = ly; }
      }
      this.data[o++] = b.x; this.data[o++] = b.y; this.data[o++] = v; this.data[o++] = b.s;
      this.data[o++] = this.c; this.data[o++] = dry; this.data[o++] = press; this.data[o++] = wide;
      this.data[o++] = this.dx; this.data[o++] = this.dy;
    }
    this.rows++;
  };

  // Demi-tour : nouvelle passe par-dessus la précédente, avec son paquet de matière.
  Ribbon.prototype.back = function (dry, press, wide) {
    var p = this.last, over = this.R * 0.55;
    this.flip = -this.flip;
    this.begin(p.x, p.y, -this.dx, -this.dy);
    this.lane = null; this.c = 0;
    this.breaks[this.rows] = true;
    this.tail.x -= this.dx * over; this.tail.y -= this.dy * over;
    this.push(p.x - this.dx * over, p.y - this.dy * over, dry, press, wide);
  };

  // Trait automatique : spline échantillonnée à pas constant, temps naturel.
  function buildAuto(points, o) {
    var pts = points.map(function (p) { return { x: +p.x, y: +p.y, p: p.p == null ? 1 : +p.p }; });
    if (pts.length === 1) pts.push({ x: pts[0].x + o.size * 0.6, y: pts[0].y, p: pts[0].p });
    var raw = [], i, j;
    for (i = 0; i < pts.length - 1; i++) {
      var a = pts[i], b = pts[i + 1];
      var z = pts[i - 1] || mirror(a, b), e = pts[i + 2] || mirror(b, a);
      var n = Math.max(6, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3));
      for (j = 0; j < n; j++) raw.push(catmull(z, a, b, e, j / n));
    }
    raw.push(pts[pts.length - 1]);

    var R = o.size / 2, step = clamp(R * 0.06, 1.5, 3), out = [raw[0]], acc = 0;
    for (i = 1; i < raw.length; i++) {
      var p = raw[i - 1], q = raw[i], d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < 1e-6) continue;
      var t = step - acc;
      while (t <= d) {
        var f = t / d;
        out.push({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, p: p.p + (q.p - p.p) * f });
        t += step;
      }
      acc = d - (t - step);
    }
    if (out.length < 2) out.push({ x: out[0].x + step, y: out[0].y, p: out[0].p });

    var L = (out.length - 1) * step, rib = new Ribbon(o), time = [], clock = 0, m = out.length;
    var look = Math.min(m - 1, Math.max(1, Math.round(R * 0.4 / step)));
    rib.begin(out[0].x, out[0].y, out[look].x - out[0].x, out[look].y - out[0].y);
    var fray = clamp(L * 0.3, R * 0.7, R * 5.5);
    var heading = null;
    for (i = 0; i < m; i++) {
      var s = i * step, u = s / L, pr = clamp(out[i].p, 0, 1.5);
      var endK = clamp((s - (L - fray)) / fray, 0, 1);
      var dry = 0.02 + 0.2 * u * u * smooth(R * 6, R * 24, L) + 0.98 * Math.pow(endK, 1.6) + Math.max(0, 0.75 - pr) * 0.6;
      rib.push(out[i].x, out[i].y, Math.min(dry, 1.05), pr, (0.62 + 0.38 * Math.min(pr, 1.25)) * (1 - 0.1 * endK));
      // La main ralentit dans les virages.
      var turn = 0;
      if (heading) {
        turn = Math.abs(rib.dx * heading[1] - rib.dy * heading[0]) * R / step;
      }
      heading = [rib.dx, rib.dy];
      if (i) clock += 1 + Math.min(turn, 2.2) * 0.55;
      while (time.length < rib.rows) time.push(clock);
    }
    var total = clock;
    rib.time = time.map(function (v) { return v / total; });
    rib.length = L;
    return rib;
  }

  // Départ posé, élan, puis fin qui file.
  function ease(t) {
    var a = t * t * (3 - 2 * t);
    return a * 0.72 + (1 - Math.pow(1 - t, 1.7)) * 0.28;
  }

  // ---------- Instance ----------
  function mount(opts) {
    var canvas = opts.canvas, host = opts.host || canvas, reduced = !!opts.reduced;
    var attrs = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: "high-performance" };
    var gl = null;
    try { gl = canvas.getContext("webgl", attrs) || canvas.getContext("experimental-webgl", attrs); } catch (e) { gl = null; }
    if (!gl) return null;
    var hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (!hp || hp.precision < 20) return null;

    var inst = { color: "#2563eb", size: 46, onresize: null };
    var W = 0, H = 0, dpr = 1, PW = 0, PH = 0;
    var P, quad, meshBuf, idxBuf, T;       // programmes, tampons, textures
    var lost = false, dead = false, visible = true, raf = 0, prevT = 0;
    var strokes = [], running = [];        // tous les traits, traits auto en cours
    var bbox = null;                       // zone peinte, en px CSS
    var dirtyPaint = false, dirtyView = false;
    var wipe = null;
    var light = { x: 0, y: 0, tx: 0, ty: 0, on: !reduced };
    var slow = 0;

    // ----- Ressources WebGL -----
    function program(vs, fs, attribs) {
      var p = gl.createProgram();
      [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (d) {
        var s = gl.createShader(d[0]);
        gl.shaderSource(s, d[1]); gl.compileShader(s); gl.attachShader(p, s);
      });
      attribs.forEach(function (a, i) { gl.bindAttribLocation(p, i, a); });
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        if (gl.isContextLost()) return null;
        throw new Error("paint.js : " + gl.getAttachedShaders(p).map(function (s) { return gl.getShaderInfoLog(s); }).join("\n"));
      }
      var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (var i = 0; i < n; i++) { var name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
      return { p: p, u: u };
    }

    function target(w, h, filter) {
      var t = gl.createTexture(), f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      return { t: t, f: f, w: w, h: h };
    }

    function init() {
      P = {
        brush: program(VS_BRUSH, FS_BRUSH, ["aA", "aB", "aC"]),
        blur: program(VS_QUAD, FS_BLUR, ["aPos"]),
        light: program(VS_QUAD, FS_LIGHT, ["aPos"])
      };
      quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      meshBuf = gl.createBuffer();
      // Indices d'un ruban de 128 rangées, réutilisés pour chaque morceau.
      var idx = [], r, c;
      for (r = 0; r < 128; r++) for (c = 0; c < LANES - 1; c++) {
        var a = r * LANES + c, b = a + LANES;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
      idxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.DITHER);
      T = null;
    }

    function freeTargets(t) {
      if (t) Object.keys(t).forEach(function (k) { gl.deleteTexture(t[k].t); gl.deleteFramebuffer(t[k].f); });
    }

    function allocate() {
      var h1 = [Math.max(1, PW >> 1), Math.max(1, PH >> 1)], h2 = [Math.max(1, PW >> 2), Math.max(1, PH >> 2)];
      return {
        c0: target(PW, PH, gl.NEAREST), c1: target(PW, PH, gl.NEAREST),
        h0: target(PW, PH, gl.NEAREST), h1: target(PW, PH, gl.NEAREST),
        b1: target(h1[0], h1[1], gl.LINEAR), b1t: target(h1[0], h1[1], gl.LINEAR),
        b2: target(h2[0], h2[1], gl.LINEAR), b2t: target(h2[0], h2[1], gl.LINEAR)
      };
    }

    function bind(unit, tex, loc) {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit);
    }

    // ----- Peindre un morceau de ruban (rangées a..b) -----
    function drawRows(rib, a, b) {
      if (lost || b <= a) return;
      var off = a * LANES * STRIDE, d = rib.data, n = (b + 1) * LANES * STRIDE, i;
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (i = off; i < n; i += STRIDE) {
        if (d[i] < x0) x0 = d[i]; if (d[i] > x1) x1 = d[i];
        if (d[i + 1] < y0) y0 = d[i + 1]; if (d[i + 1] > y1) y1 = d[i + 1];
      }
      x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W, x1 + 1); y1 = Math.min(H, y1 + 1);
      if (x1 <= x0 || y1 <= y0) return;
      if (!bbox) bbox = [x0, y0, x1, y1];
      else bbox = [Math.min(bbox[0], x0), Math.min(bbox[1], y0), Math.max(bbox[2], x1), Math.max(bbox[3], y1)];

      var u = P.brush.u;
      gl.useProgram(P.brush.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf);
      gl.bufferData(gl.ARRAY_BUFFER, d.subarray(off, n), gl.STREAM_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, STRIDE * 4, 0);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE * 4, 16);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, STRIDE * 4, 32);
      gl.uniform2f(u.uSize, W, H); gl.uniform2f(u.uRes, PW, PH);
      gl.uniform2f(u.uPx, 1 / W, 1 / H); gl.uniform1f(u.uR, rib.R); gl.uniform1f(u.uSeed, rib.seed);
      gl.uniform3f(u.uColor, rib.rgb[0], rib.rgb[1], rib.rgb[2]);
      bind(0, T.c0.t, u.uC); bind(1, T.h0.t, u.uH);
      gl.viewport(0, 0, PW, PH);
      var count = (b - a) * (LANES - 1) * 6;
      gl.uniform1f(u.uMode, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, T.c1.f);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      gl.uniform1f(u.uMode, 1); gl.bindFramebuffer(gl.FRAMEBUFFER, T.h1.f);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);

      // Recopie de la zone touchée : les deux jeux de textures restent identiques.
      var k = PW / W, ky = PH / H;
      var cx = Math.floor(x0 * k), cw = Math.min(PW, Math.ceil(x1 * k)) - cx;
      var cy = Math.max(0, PH - Math.ceil(y1 * ky)), ch = Math.min(PH, Math.ceil(PH - y0 * ky)) - cy;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.c1.f); gl.bindTexture(gl.TEXTURE_2D, T.c0.t);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, cx, cy, cx, cy, cw, ch);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.h1.f); gl.bindTexture(gl.TEXTURE_2D, T.h0.t);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, cx, cy, cx, cy, cw, ch);
      dirtyPaint = true;
    }

    // Par morceaux courts, pour qu'une boucle repasse bien sur elle-même.
    function drawTo(rib, row) {
      row = Math.min(row, rib.rows - 1);
      while (rib.drawn < row) {
        var a = rib.drawn, b = a, c0 = rib.data[a * LANES * STRIDE + 4];
        while (b < row && !rib.breaks[b + 1] && b - a < 120 && rib.data[(b + 1) * LANES * STRIDE + 4] - c0 < Math.max(rib.R * 0.8, 6)) b++;
        if (b === a) { b++; if (rib.breaks[b]) { rib.drawn = b; continue; } }
        drawRows(rib, a, b);
        rib.drawn = b;
      }
    }

    // ----- Rendu -----
    function fullscreen() {
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // Limite le travail à la zone peinte, marge d'ombre comprise.
    function scissor(w, h, margin) {
      var kx = w / W, ky = h / H;
      var x = Math.max(0, Math.floor((bbox[0] - margin) * kx)), y = Math.max(0, Math.floor((H - bbox[3] - margin) * ky));
      var r = Math.min(w, Math.ceil((bbox[2] + margin) * kx)), t = Math.min(h, Math.ceil((H - bbox[1] + margin) * ky));
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(x, y, Math.max(0, r - x), Math.max(0, t - y));
    }

    function blur(src, tmp, dst, from, radius) {
      var u = P.blur.u;
      gl.useProgram(P.blur.p);
      gl.viewport(0, 0, dst.w, dst.h);
      gl.uniform2f(u.uRes, dst.w, dst.h);
      scissor(dst.w, dst.h, 40);
      bind(0, T.c0.t, u.uC); bind(1, src, u.uH);
      gl.uniform1f(u.uMode, from); gl.uniform2f(u.uDir, radius / W, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, tmp.f); fullscreen();
      bind(1, tmp.t, u.uH);
      gl.uniform1f(u.uMode, 0); gl.uniform2f(u.uDir, 0, radius / H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); fullscreen();
    }

    function render() {
      if (lost) return;
      if (dirtyPaint && bbox) {
        blur(T.h0.t, T.b1t, T.b1, 1, 0.8);
        blur(T.b1.t, T.b2t, T.b2, 0, 2.6);
      }
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, PW, PH);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      if (bbox) {
        var u = P.light.u;
        scissor(PW, PH, 32);
        gl.useProgram(P.light.p);
        bind(0, T.c0.t, u.uC); bind(1, T.h0.t, u.uH); bind(2, T.b1.t, u.uB1); bind(3, T.b2.t, u.uB2);
        gl.uniform2f(u.uRes, PW, PH); gl.uniform1f(u.uDpr, dpr);
        gl.uniform2f(u.uLight, light.x * dpr, (H - light.y) * dpr);
        gl.uniform1f(u.uWipe, wipe ? Math.max(wipe.t, 0.0001) : 0);
        fullscreen();
        gl.disable(gl.SCISSOR_TEST);
      }
      dirtyPaint = dirtyView = false;
    }

    function wipeNow() {
      bbox = null;
      dirtyView = true;
      if (lost || !T) return;
      gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0);
      Object.keys(T).forEach(function (k) { gl.bindFramebuffer(gl.FRAMEBUFFER, T[k].f); gl.clear(gl.COLOR_BUFFER_BIT); });
    }

    // ----- Boucle : ne tourne que s'il y a quelque chose à faire -----
    function wake() {
      if (!raf && !dead && !lost && visible) { prevT = 0; raf = requestAnimationFrame(frame); }
    }

    function frame(now) {
      raf = 0;
      if (dead || lost || !visible) return;
      var real = prevT ? now - prevT : 16, dt = Math.min(real, 100);
      prevT = now;
      var busy = false, i;

      for (i = 0; i < running.length; i++) {
        var r = running[i];
        r.t += dt;
        if (r.t < 0) { busy = true; continue; }
        var k = ease(Math.min(r.t / r.duration, 1)), row = r.rib.drawn;
        while (row < r.rib.rows - 1 && r.rib.time[row + 1] <= k) row++;
        if (r.t >= r.duration) row = r.rib.rows - 1;
        drawTo(r.rib, row);
        if (r.t >= r.duration) { running.splice(i--, 1); r.done(); }
        else busy = true;
      }

      if (user && user.rib) { drawTo(user.rib, user.rib.rows - 1); }

      // La lumière rattrape le pointeur avec de l'inertie. Machine trop lente : elle se fige.
      if (light.on && bbox) {
        var gx = light.tx - light.x, gy = light.ty - light.y;
        if (Math.abs(gx) + Math.abs(gy) > 0.6) {
          var f = 1 - Math.exp(-dt / 260);
          light.x += gx * f; light.y += gy * f;
          dirtyView = busy = true;
          slow = real > 42 ? slow + 1 : Math.max(0, slow - 2);
          if (slow > 45) light.on = false;
        }
      }

      if (wipe) {
        wipe.t += dt / WIPE_MS;
        dirtyView = true;
        if (wipe.t >= 1) endWipe(); else busy = true;
      }

      if (dirtyPaint || dirtyView) render();
      if (busy) raf = requestAnimationFrame(frame); else prevT = 0;
    }

    function endWipe() {
      if (!wipe) return;
      var done = wipe.done;
      wipe = null; wipeNow(); done();
    }

    function remember(rib) {
      strokes.push(rib);
      if (strokes.length > MAX_STROKES) strokes.shift();
    }

    // ----- API -----
    inst.stroke = function (points, o) {
      o = o || {};
      if (dead || !points || !points.length) return Promise.resolve();
      endWipe();
      var rib = buildAuto(points, {
        color: o.color || inst.color, size: Math.max(2, o.size || inst.size),
        seed: ((o.seed == null ? Math.random() * 97 : +o.seed) % 97) + 1.37
      });
      var duration = o.duration == null ? clamp(380 + rib.length * 0.8, 500, 2600) : +o.duration;
      remember(rib);
      if (reduced || lost || !(duration > 0)) {
        drawTo(rib, rib.rows - 1); wake();
        return Promise.resolve();
      }
      return new Promise(function (done) {
        running.push({ rib: rib, t: -(o.delay || 0), duration: duration, done: done });
        wake();
      });
    };

    inst.clear = function (o) {
      if (dead) return Promise.resolve();
      endWipe();
      running.splice(0).forEach(function (r) { r.done(); });
      strokes = [];
      if (user) user.rib = null;
      if (!bbox || reduced || lost || !visible || !(o && o.animate)) { wipeNow(); wake(); return Promise.resolve(); }
      return new Promise(function (done) { wipe = { t: 0, done: done }; wake(); });
    };

    function measure() {
      var w = canvas.clientWidth || host.clientWidth, h = canvas.clientHeight || host.clientHeight;
      if (!w || !h) return null;
      var d = Math.min(window.devicePixelRatio || 1, 2);
      d = Math.min(d, Math.sqrt(MAX_PIXELS / (w * h)), gl.getParameter(gl.MAX_TEXTURE_SIZE) / Math.max(w, h));
      return { w: w, h: h, d: d };
    }

    function setSize(m) {
      W = m.w; H = m.h;
      PW = Math.max(1, Math.round(W * m.d)); PH = Math.max(1, Math.round(H * m.d));
      dpr = PW / W;
      canvas.width = PW; canvas.height = PH;
    }

    inst.resize = function () {
      if (dead || lost) return;
      var m = measure();
      if (!m) return;
      var pw = Math.round(m.w * m.d), ph = Math.round(m.h * m.d);
      if (T && m.w === W && m.h === H && pw === PW && ph === PH) return;
      var old = T, oldW = W, oldPH = PH, sameWidth = T && pw === PW && m.w === W;
      endWipe();
      setSize(m);
      T = allocate();

      if (sameWidth) {
        // Seule la hauteur change : la peinture est recopiée telle quelle, calée en haut.
        var hh = Math.min(oldPH, PH);
        [["c0", "c0"], ["c0", "c1"], ["h0", "h0"], ["h0", "h1"]].forEach(function (p) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, old[p[0]].f);
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T[p[1]].t);
          gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, PH - hh, 0, oldPH - hh, PW, hh);
        });
        if (bbox) { bbox[3] = Math.min(bbox[3], H); if (bbox[3] <= bbox[1]) bbox = null; }
        freeTargets(old);
        dirtyPaint = true;
        wake();
        return;
      }

      freeTargets(old);
      bbox = null; dirtyView = true;
      if (!old) { light.x = light.tx = W * 0.3; light.y = light.ty = H * 0.15; wake(); return; }
      inst.refit((W - oldW) / 2);
    };

    // La mise en page a bougé : la page refait ses traits, puis ceux du visiteur sont rejoués.
    inst.refit = function (shift) {
      if (dead || lost) return;
      endWipe(); wipeNow();
      running.splice(0).forEach(function (r) { r.done(); });
      var mine = strokes.filter(function (s) { return s.user; }), i;
      shift = shift || 0;
      strokes = [];
      if (typeof inst.onresize === "function") inst.onresize();
      mine.forEach(function (rib) {
        for (i = 0; i < rib.rows * LANES * STRIDE; i += STRIDE) rib.data[i] += shift;
        if (rib.lane) rib.lane.concat(rib.last, rib.tail).forEach(function (l) { l.x += shift; });
        rib.drawn = 0; drawTo(rib, rib.rows - 1); strokes.push(rib);
      });
      wake();
    };

    // ----- Pinceau du visiteur -----
    var user = null, told = false;

    function at(e) {
      var r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    // Une rangée tous les quelques px : encre restante, vitesse et pression.
    function feed(p) {
      var u = user, pts = u.pts;
      pts.push(p);
      if (pts.length < 3) return;
      var n = pts.length, b = pts[n - 3], c = pts[n - 2], d = pts[n - 1];
      var a = pts[n - 4] || mirror(b, c);
      segment(a, b, c, d);
      if (n > 6) pts.shift();
    }

    function segment(a, b, c, d) {
      var u = user, rib = u.rib, R = rib.R, len = Math.hypot(c.x - b.x, c.y - b.y);
      if (!rib.lane) {
        rib.begin(b.x, b.y, c.x - b.x, c.y - b.y);
        // Le paquet de départ déborde un peu derrière le point d'appui.
        rib.push(b.x - rib.dx * R * 0.4, b.y - rib.dy * R * 0.4, 0.02, b.p, u.wide);
      }
      var step = clamp(R * 0.06, 1.5, 3), n = Math.max(1, Math.ceil(len / step)), i;
      for (i = 1; i <= n; i++) {
        var q = catmull(a, b, c, d, i / n), v = b.v + (c.v - b.v) * i / n;
        var fast = smooth(0.9, 5.5, v), f = 1 - Math.exp(-len / n / (R * 0.9));
        var used = smooth(R * 8, R * 60, rib.path) * 0.3;
        u.dry += (0.03 + used + fast * 0.42 + Math.max(0, 0.7 - q.p) * 0.4 - u.dry) * f;
        u.wide += ((0.6 + 0.4 * Math.min(q.p, 1.25)) * (1 - 0.24 * fast) - u.wide) * f;
        rib.push(q.x, q.y, u.dry, q.p, u.wide);
      }
      u.v = c.v;
    }

    function down(e) {
      if (dead || lost || user || e.pointerType === "touch" || e.button !== 0 || e.isPrimary === false) return;
      if (e.target && e.target.closest && e.target.closest("a, button, input, textarea, select, label, [data-no-paint]")) return;
      e.preventDefault();
      endWipe();
      var p = at(e);
      p.p = pressure(e); p.v = 0;
      user = {
        id: e.pointerId, pts: [p], x: p.x, y: p.y, time: e.timeStamp, v: 0, dry: 0.02, wide: 0.6 + 0.4 * Math.min(p.p, 1.25),
        rib: new Ribbon({ color: inst.color, size: Math.max(2, +inst.size || 46), seed: Math.random() * 97 + 1.37, user: true })
      };
      try { host.setPointerCapture(e.pointerId); } catch (err) { /* pointeur déjà relâché */ }
      if (!told) { told = true; if (typeof opts.onUserPaint === "function") opts.onUserPaint(); }
    }

    function pressure(e) { return e.pointerType === "pen" ? clamp(0.25 + e.pressure * 1.25, 0.25, 1.5) : 1; }

    function move(e) {
      if (e.pointerType === "touch") return;
      var p = at(e);
      if (light.on) { light.tx = clamp(p.x, 0, W); light.ty = clamp(p.y, 0, H); if (bbox) wake(); }
      if (!user || e.pointerId !== user.id || !user.rib) return;
      var list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
      if (!list || !list.length) list = [e];
      for (var i = 0; i < list.length; i++) {
        var q = at(list[i]), dist = Math.hypot(q.x - user.x, q.y - user.y);
        if (dist < 2.5) continue;
        var ms = Math.max(list[i].timeStamp - user.time, 1);
        q.p = pressure(list[i]);
        q.v = user.pts[user.pts.length - 1].v * 0.65 + Math.min(dist / ms, 9) * 0.35;
        user.x = q.x; user.y = q.y; user.time = list[i].timeStamp;
        feed(q);
      }
      wake();
    }

    function up(e) {
      if (!user || e.pointerId !== user.id) return;
      var u = user, rib = u.rib, pts = u.pts, n = pts.length;
      if (rib) {
        if (n === 1) feed({ x: pts[0].x + rib.R * 0.5, y: pts[0].y + rib.R * 0.12, p: pts[0].p, v: 0 }); // simple clic : une touche
        n = pts.length;
        var b = pts[n - 2], c = pts[n - 1];
        segment(pts[n - 3] || mirror(b, c), b, c, mirror(c, b));
        // Le pinceau se relève dans l'élan : les poils quittent la surface un à un.
        var tail = rib.R * (1.1 + Math.min(u.v, 4) * 0.55), step = clamp(rib.R * 0.05, 1, 3), s, d0 = u.dry;
        var x = rib.last.x, y = rib.last.y, dx = rib.dx, dy = rib.dy;
        for (s = step; s <= tail; s += step) {
          var k = s / tail;
          rib.push(x + dx * s, y + dy * s, d0 + (1.05 - d0) * Math.pow(k, 1.25), c.p * (1 - k * 0.5), u.wide * (1 - 0.12 * k));
        }
        drawTo(rib, rib.rows - 1);
        remember(rib);
      }
      user = null;
      try { host.releasePointerCapture(e.pointerId); } catch (err) { /* déjà fait */ }
      wake();
    }

    function noSelect(e) { if (user) e.preventDefault(); }
    // Apple Pencil : le stylet peint, le doigt fait défiler.
    function stylus(e) {
      var t = e.changedTouches[0];
      if (t && t.touchType === "stylus" && !(e.target.closest && e.target.closest("a, button, input, textarea, select, label, [data-no-paint]"))) e.preventDefault();
    }

    // ----- Cycle de vie -----
    function onLost(e) {
      e.preventDefault();
      lost = true;
      // Un canvas sans contexte peut devenir opaque et cacher le texte.
      canvas.style.visibility = "hidden";
      if (typeof inst.onlost === "function") inst.onlost(true);
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      // Rien ne doit rester en attente côté page.
      running.splice(0).forEach(function (r) { r.done(); });
      if (wipe) { var d = wipe.done; wipe = null; d(); }
    }
    function onRestored() {
      if (dead) return;
      lost = false;
      try { init(); } catch (err) { lost = true; return; }
      var m = measure() || { w: W, h: H, d: dpr };
      var oldW = W;
      setSize(m);
      T = allocate(); bbox = null;
      canvas.style.visibility = "";
      if (typeof inst.onlost === "function") inst.onlost(false);
      if (inst.onresize) inst.refit((W - oldW) / 2);
      else strokes.forEach(function (rib) { rib.drawn = 0; drawTo(rib, rib.rows - 1); });
      if (user && user.rib) { user.rib.drawn = 0; drawTo(user.rib, user.rib.rows - 1); }
      dirtyView = true; wake();
    }

    var io = null, ro = null, roTimer = 0;
    var hasStylus = window.Touch && "touchType" in window.Touch.prototype;
    function later() { clearTimeout(roTimer); roTimer = setTimeout(inst.resize, 140); }

    try { init(); } catch (err) {
      if (window.console) console.warn(err);
      return null;
    }
    inst.resize();

    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    host.addEventListener("pointerdown", down);
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerup", up);
    host.addEventListener("pointercancel", up);
    host.addEventListener("lostpointercapture", up);
    host.addEventListener("mousedown", noSelect);
    host.addEventListener("dragstart", noSelect);
    document.addEventListener("selectstart", noSelect);
    if (hasStylus) host.addEventListener("touchstart", stylus, { passive: false });
    if (window.IntersectionObserver) {
      io = new IntersectionObserver(function (es) {
        visible = es[es.length - 1].isIntersecting;
        if (visible) { dirtyView = true; wake(); }
        else if (raf) { cancelAnimationFrame(raf); raf = 0; }
      });
      io.observe(canvas);
    }
    if (window.ResizeObserver) { ro = new ResizeObserver(later); ro.observe(canvas); }
    window.addEventListener("resize", later);

    inst.destroy = function () {
      if (dead) return;
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(roTimer);
      running.splice(0).forEach(function (r) { r.done(); });
      if (wipe) { wipe.done(); wipe = null; }
      if (io) io.disconnect();
      if (ro) ro.disconnect();
      window.removeEventListener("resize", later);
      document.removeEventListener("selectstart", noSelect);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      host.removeEventListener("pointerdown", down);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerup", up);
      host.removeEventListener("pointercancel", up);
      host.removeEventListener("lostpointercapture", up);
      host.removeEventListener("mousedown", noSelect);
      host.removeEventListener("dragstart", noSelect);
      host.removeEventListener("touchstart", stylus);
      strokes = []; user = null;
      if (!lost) {
        freeTargets(T);
        gl.deleteBuffer(quad); gl.deleteBuffer(meshBuf); gl.deleteBuffer(idxBuf);
        Object.keys(P).forEach(function (k) { gl.deleteProgram(P[k].p); });
      }
    };

    return inst;
  }

  window.FB_PAINT = { mount: mount };
})();
