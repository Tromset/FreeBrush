// Langues de l'app. Le français du HTML et des scripts sert de clé dans src/lang/*.json : il
// n'y a rien à marquer, un texte ajouté ou changé plus tard est traduit en arrivant dans la
// page. Le cœur Rust choisit la langue, envoie son dictionnaire et s'en sert pour les menus.
//
// Dans une clé : {0}, {1}… sont les balises placées dans la phrase (<kbd>, <b>…), dans l'ordre
// du français ; # est un nombre ou une couleur. « Stylo (P) », « Flèche {0} » et « Gomme · au
// passage » se contentent des clés « Stylo », « Flèche », « Gomme » et « au passage ».
// data-i18n="clé" précise un mot qui a deux sens ; la classe notranslate protège un nom.
window.FB_I18N = (() => {
  const api = window.freebrush;
  const ATTRS = ['title', 'aria-label', 'placeholder', 'data-placeholder'];
  const SKIP = 'script, style, code, [contenteditable], .notranslate';
  const TOKENS = /(\{\d+\})|#[0-9a-f]{6}\b|\d+(?:[.,]\d+)*/gi;
  const root = document.documentElement;
  const listeners = [];
  // Texte d'origine de chaque élément et attribut traduit, et ce qu'on a mis à la place.
  const texts = new WeakMap();
  const attrs = new WeakMap();
  let lang = 'fr';
  let dict = null;

  const clean = (s) => s.replace(/[\s\u00a0\u202f]+/g, ' ').trim();

  function lookup(key) {
    if (!dict || !key) return null;
    if (dict[key]) return dict[key];
    const nums = [];
    const shape = key.replace(TOKENS, (m, slot) => slot || (nums.push(m), '#'));
    if (nums.length && dict[shape]) return dict[shape].replace(/#/g, () => nums.shift());
    const end = /^(.+) (\([^()]{1,9}\)|\{0\})$/.exec(key);
    if (end && dict[end[1]]) return `${dict[end[1]]} ${end[2]}`;
    const parts = key.split(' · ');
    if (parts.length < 2) return null;
    const done = parts.map(lookup);
    return done.some(Boolean) ? done.map((d, i) => d || parts[i]).join(' · ') : null;
  }
  const t = (text) => lookup(clean(text)) || text;

  // --- Phrases : le texte d'un élément, ses balises devenues {0}, {1}… ---
  const snapshot = (el) => [...el.childNodes].map((n) => (n.nodeType === 3 ? n.data : n));
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  function translateText(el) {
    const now = snapshot(el);
    const old = texts.get(el);
    const src = old && same(now, old.out) ? old.src : now;
    if (!src.some((x) => typeof x === 'string' && x.trim())) return texts.delete(el);
    const kids = src.filter((x) => x.nodeType === 1);
    let n = 0;
    const key = el.dataset.i18n || clean(src.map((x) => (typeof x === 'string' ? x : x.nodeType === 1 ? `{${n++}}` : '')).join(''));
    const to = lookup(key);
    let out = src;
    if (to) {
      out = to.split(/(\{\d+\})/).map((p) => (/^\{\d+\}$/.test(p) ? kids[p.slice(1, -1)] : p)).filter(Boolean);
      // Les espaces du bord séparent parfois ce texte de son voisin.
      const first = src[0];
      const last = src[src.length - 1];
      if (typeof first === 'string' && typeof out[0] === 'string') out[0] = /^\s*/.exec(first)[0] + out[0];
      if (typeof last === 'string' && typeof out[out.length - 1] === 'string') out[out.length - 1] += /\s*$/.exec(last)[0];
    }
    if (!same(now, out)) el.replaceChildren(...out);
    texts.set(el, { src, out });
  }

  function translateAttrs(el) {
    for (const a of ATTRS) {
      const now = el.getAttribute(a);
      if (!now) continue;
      const all = attrs.get(el) || {};
      const src = all[a] && all[a].out === now ? all[a].src : now;
      const out = lookup(clean(src)) || src;
      if (out !== now) el.setAttribute(a, out);
      all[a] = { src, out };
      attrs.set(el, all);
    }
  }

  function walk(el) {
    if (el.nodeType !== 1 || el.closest('.notranslate')) return;
    for (const e of [el, ...el.querySelectorAll('*')]) {
      if (e.closest('.notranslate')) continue;
      translateAttrs(e);
      if (!e.closest(SKIP)) translateText(e);
    }
  }

  const observer = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'attributes') {
        if (!m.target.closest('.notranslate')) translateAttrs(m.target);
        continue;
      }
      const el = m.type === 'childList' ? m.target : m.target.parentElement;
      if (el && !el.closest(SKIP)) translateText(el);
      m.addedNodes.forEach(walk);
    }
  });

  function apply(next) {
    lang = next.lang;
    dict = next.dict;
    root.lang = lang;
    observer.disconnect();
    walk(root);
    // En français, il n'y a rien à surveiller.
    if (dict) {
      observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    }
    listeners.forEach((cb) => cb(lang));
  }

  // La page est construite, rien n’est encore affiché : pas d’éclair de français.
  const first = window.__FREEBRUSH_I18N__ || { setting: 'system', lang: 'fr', dict: null };
  let setting = first.setting;
  lang = first.lang;
  dict = first.dict;
  document.addEventListener('DOMContentLoaded', () => apply({ lang, dict }));
  api.onSettings(async (s) => {
    if (s.language === setting) return;
    setting = s.language;
    const next = await api.getLanguage();
    if (next.setting === setting) apply(next);
  });

  return {
    t,
    get lang() {
      return lang;
    },
    onChange: (cb) => listeners.push(cb),
  };
})();
