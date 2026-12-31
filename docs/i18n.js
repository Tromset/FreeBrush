// Langues du site. Deux étages :
//   · les langues de docs/lang/*.json, traduites à la main : { « texte français » : « … » }.
//     On y passe tout seul d'après la langue du navigateur ;
//   · toutes les autres, par Google Traduction. Son script n'est chargé que si on choisit
//     une de ces langues : avant, rien n'est demandé à Google.
//
// Le français du HTML et des scripts sert de clé : il n'y a rien d'autre à marquer. Un texte
// ajouté plus tard (la démo, les bulles d'aide) est traduit en arrivant dans la page.
// Dans un script : FB_I18N.t('Télécharger FreeBrush {v}', { v }).
window.FB_I18N = (() => {
  const OWN = ['fr', 'en', 'es', 'de', 'it', 'pt'];
  // Codes de Google Traduction.
  const GOOGLE =
    'ab ace ach af ak alz am ar as awa ay az ba ban bbc be bem bew bg bho bik bm bn br bs bts btx bua ca ceb cgg chm ckb cnh co crh crs cs cv cy da din doi dov dv dz ee el eo et eu fa ff fi fj fy ga gaa gd gl gn gom gu ha haw hi hil hmn hr hrx ht hu hy id ig ilo is iw ja jw ka kk km kn ko kri ktu ku ky la lb lg li lij lmo ln lo lt ltg luo lus lv mai mak mg mi min mk ml mn mni-Mtei mr ms ms-Arab mt my ne new nl no nr nso nus ny oc om or pa pa-Arab pag pam pap pl ps qu rn ro rom ru rw sa scn sd sg shn si sk sl sm sn so sq sr ss st su sv sw szl ta te tet tg th ti tk tl tn tr ts tt ug uk ur uz vi xh yi yo yua yue zh-CN zh-TW zu'.split(' ');
  const RTL = /^(ar|iw|fa|ur|ps|sd|ug|yi|dv|ckb|pa-Arab|ms-Arab)$/;
  const STORE = 'fb-lang';
  const root = document.documentElement;

  const read = () => {
    try {
      return localStorage.getItem(STORE);
    } catch {
      return null; // navigation privée stricte : on suit le navigateur
    }
  };
  function detect() {
    const asked = new URLSearchParams(location.search).get('lang') || read();
    if (OWN.includes(asked) || GOOGLE.includes(asked)) return asked;
    for (const l of navigator.languages || [navigator.language || 'fr']) {
      const own = String(l).toLowerCase().split('-')[0];
      if (OWN.includes(own)) return own;
    }
    return 'en';
  }

  const lang = detect();
  const own = OWN.includes(lang);
  const locale = own ? { fr: 'fr-FR', pt: 'pt-BR' }[lang] || lang : 'fr-FR';
  let dict = null;

  const clean = (s) => s.replace(/[\s\u00a0\u202f]+/g, ' ').trim();
  const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  // Le texte exact, sinon sans sa touche « (S) », sinon avec ses nombres mis de côté.
  function lookup(key) {
    if (!dict || !key) return null;
    if (dict[key]) return dict[key];
    const m = /^(.+) (\([^()]{1,9}\))$/.exec(key);
    if (m && dict[m[1]]) return `${dict[m[1]]} ${m[2]}`;
    const nums = [];
    const shape = key.replace(/\d+/g, (n) => `{${nums.push(n) - 1}}`);
    return nums.length && dict[shape] ? fill(dict[shape], nums) : null;
  }
  const t = (text, vars = {}) => fill(lookup(clean(text)) || text, vars);

  const ATTRS = ['title', 'aria-label', 'placeholder', 'content'];
  const SKIP = 'script, style, code, .notranslate';
  function text(node) {
    const to = lookup(clean(node.data));
    if (!to || node.parentElement?.closest(SKIP)) return;
    // L'espace avant « : » est une règle française.
    const lead = to[0] === ':' ? '' : /^\s*/.exec(node.data)[0];
    const next = lead + to + /\s*$/.exec(node.data)[0];
    if (next !== node.data) node.data = next;
  }
  function attrs(el) {
    for (const a of ATTRS) {
      const to = el.hasAttribute(a) && lookup(clean(el.getAttribute(a)));
      if (to && to !== el.getAttribute(a)) el.setAttribute(a, to);
    }
  }
  function walk(from) {
    if (from.nodeType === 3) return text(from);
    if (from.nodeType !== 1 || from.closest(SKIP)) return;
    attrs(from);
    const it = document.createTreeWalker(from, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    while (it.nextNode()) it.currentNode.nodeType === 3 ? text(it.currentNode) : attrs(it.currentNode);
  }
  function translate() {
    walk(root);
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'childList') m.addedNodes.forEach(walk);
        else if (m.type === 'characterData') text(m.target);
        else attrs(m.target);
      }
    }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  // --- Google Traduction : son réglage tient dans le cookie « googtrans » ---
  function googleCookie(value) {
    const end = value ? '' : '; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    const set = (domain) => (document.cookie = `googtrans=${value}; path=/; SameSite=Lax${end}${domain}`);
    set('');
    if (!value) set(`; domain=${location.hostname}`);
  }
  function loadGoogle() {
    googleCookie(`/fr/${lang}`);
    if (RTL.test(lang)) root.dir = 'rtl';
    const box = document.createElement('div');
    box.id = 'google-translate';
    box.hidden = true;
    document.body.append(box);
    window.fbGoogleReady = () => {
      new window.google.translate.TranslateElement({ pageLanguage: 'fr', includedLanguages: lang, autoDisplay: false }, box.id);
    };
    const s = document.createElement('script');
    s.src = 'https://translate.google.com/translate_a/element.js?cb=fbGoogleReady';
    document.head.append(s);
  }

  // --- Choix de la langue ---
  function nameOf(code, inLang) {
    try {
      const c = { iw: 'he', jw: 'jv' }[code] || code;
      const n = new Intl.DisplayNames([inLang || c], { type: 'language' }).of(c);
      return n && n !== c ? n[0].toLocaleUpperCase(c) + n.slice(1) : null;
    } catch {
      return null;
    }
  }
  function buildPicker() {
    const select = document.querySelector('#lang');
    if (!select) return;
    const group = (label, codes) => {
      const g = document.createElement('optgroup');
      g.label = t(label);
      const list = codes.map((c) => {
        // Nom dans la langue elle-même, sinon dans celle de la page (navigateur sans ce nom).
        const o = new Option(nameOf(c) || nameOf(c, own ? lang : 'en') || c, c);
        o.lang = c;
        return o;
      });
      list.sort((a, b) => a.text.localeCompare(b.text, 'en'));
      g.append(...list);
      select.append(g);
    };
    group('Traduits par nous', OWN);
    group('Google Traduction', GOOGLE);
    select.value = lang;
    select.addEventListener('change', () => {
      try {
        localStorage.setItem(STORE, select.value);
      } catch {
        // Sans stockage, l'adresse porte le choix.
      }
      if (OWN.includes(select.value)) googleCookie('');
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      if (read() !== select.value) url.searchParams.set('lang', select.value);
      if (url.href === location.href) location.reload();
      else location.replace(url.href);
    });
  }

  // Un titre plus long que l'écran rapetisse.
  function fitTitle() {
    const h1 = document.querySelector('h1');
    const mark = document.querySelector('#mark');
    if (!h1 || !mark) return;
    const fit = () => {
      h1.style.fontSize = '';
      const over = mark.getBoundingClientRect().width / h1.getBoundingClientRect().width;
      if (over > 1) h1.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(h1).fontSize) / over)}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    if (!own) new MutationObserver(fit).observe(mark, { childList: true, subtree: true, characterData: true });
  }

  // La page attend sa traduction, une seconde au plus : pas d'éclair de français.
  const loaded =
    own && lang !== 'fr'
      ? fetch(`lang/${lang}.json`)
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
          .then((d) => (dict = d))
          .catch((err) => console.warn('Traduction introuvable :', err))
      : Promise.resolve();
  if (own && lang !== 'fr') {
    root.classList.add('i18n-wait');
    setTimeout(() => root.classList.remove('i18n-wait'), 1000);
  }
  const dom = new Promise((r) =>
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', r, { once: true }) : r()
  );
  const ready = Promise.all([loaded, dom]).then(() => {
    if (dict) {
      root.lang = lang;
      translate();
    }
    buildPicker();
    fitTitle();
    root.classList.remove('i18n-wait');
    if (!own) loadGoogle();
  });

  return { t, lang, locale, ready };
})();
