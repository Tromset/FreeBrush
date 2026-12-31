// Module que FreeBrush ajoute à la page web du navigateur (mode sticky).
//
// Comme les outils de développement, il modifie la page affichée : chaque dessin y devient
// un <canvas>, posé dans le document. C'est donc le navigateur qui le fait défiler avec le
// texte, sans rien mesurer ni capturer. Rien n'est envoyé sur le réseau, et recharger la
// page suffit à tout retirer.
//
// FB_PAGE est envoyée telle quelle à la page (Function.toString) par page-link.js : elle ne
// doit rien utiliser d'extérieur. Elle s'installe au premier appel, puis répond à chaque
// demande. Les positions échangées sont en points, depuis le coin haut gauche de la fenêtre.
//
// Demande : { win: {w,h}, scale, chromium, sidebar, want: [id], lift: [id], put: [dessin] }
//   want : tous les dessins qui doivent exister (les autres sont retirés) ;
//   lift : ceux que l'overlay dessine lui-même en ce moment (sélection, déplacement) ;
//   put  : { id, key, hash, x, y, w, h, pad, alpha, ops, dx, dy, doc }.
// Réponse : { key, items: [{ id, hash, x, y, doc }], out: [id] }
//   key : l'adresse de la page ; out : dessins posés hors de la page (barre d'onglets…).
window.FB_PAGE = function (request) {
  const VERSION = 2;
  if (!window.__freebrushPage || window.__freebrushPage.version !== VERSION) {
    if (window.__freebrushPage) window.__freebrushPage.clear();
    const items = new Map();
    let host = null;
    let mouse = null; // un vrai mouvement de souris dit où la page commence à l'écran

    // Une page = son adresse. Le « #… » ne compte que s'il sert d'adresse (#/dossier).
    const pageKey = () => {
      const h = location.hash;
      return location.href.slice(0, location.href.length - h.length) + (/^#.*[/=]/.test(h) ? h : '');
    };

    // Où est la page dans la fenêtre : origine (points) et points par pixel CSS.
    const view = (req) => {
      const vv = window.visualViewport;
      const pinch = vv ? vv.scale : 1;
      let zoom = 1;
      if (req.chromium) {
        zoom = window.devicePixelRatio / req.scale;
      } else {
        const r = window.outerWidth / window.innerWidth;
        for (const z of [0.5, 0.75, 0.85, 1.15, 1.25, 1.5, 1.75, 2, 2.5, 3]) if (Math.abs(r - z) < 0.012) zoom = z;
      }
      if (!(zoom > 0.2 && zoom < 6)) zoom = 1;
      const cw = pinch === 1 ? window.innerWidth : vv.width * pinch;
      const ch = pinch === 1 ? window.innerHeight : vv.height * pinch;
      let x = req.sidebar ? Math.max(0, req.win.w - cw * zoom) : 0;
      let y = Math.max(0, req.win.h - ch * zoom);
      if (mouse && pinch === 1 && mouse.w === window.innerWidth && mouse.h === window.innerHeight) {
        const mx = mouse.sx - mouse.cx * zoom;
        const my = mouse.sy - mouse.cy * zoom;
        // Panneau latéral, outils de développement… : la souris a raison. À 3 points près,
        // c'est l'arrondi.
        if (mx > -3 && mx < req.win.w && Math.abs(mx - x) > 3) x = Math.max(0, mx);
        if (my > -3 && my < req.win.h && Math.abs(my - y) > 3) y = Math.max(0, my);
      }
      return { x, y, k: zoom * pinch, left: vv ? vv.offsetLeft : 0, top: vv ? vv.offsetTop : 0 };
    };

    const parentOf = (e) => e.parentElement || (e.getRootNode && e.getRootNode().host) || null;

    // Élément qui défile autour de e (une liste, un document…), null si c'est la page.
    const scrollerOf = (e) => {
      const root = document.scrollingElement || document.documentElement;
      for (let n = e; n && n !== document.documentElement; n = parentOf(n)) {
        if (n === root) return null;
        // Le débordement de <body> est celui de la page, sauf si <html> a le sien.
        if (n === document.body && getComputedStyle(document.documentElement).overflowY === 'visible') return null;
        const s = getComputedStyle(n);
        const y = /auto|scroll|overlay/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1;
        const x = /auto|scroll|overlay/.test(s.overflowX) && n.scrollWidth > n.clientWidth + 1;
        if (x || y) return n;
      }
      return null;
    };

    const elementAt = (x, y) => {
      let e = document.elementFromPoint(x, y);
      while (e && e.shadowRoot) {
        const inner = e.shadowRoot.elementFromPoint(x, y);
        if (!inner || inner === e) break;
        e = inner;
      }
      return e;
    };

    // Accroche un dessin à ce qui est dessous : un élément de la page (il le suit si la
    // mise en page change) et, à défaut, sa place dans le contenu qui défile.
    const anchor = (it, vx, vy) => {
      let e = elementAt(vx + it.w / 2, vy + it.h / 2);
      while (e) {
        const r = e.getBoundingClientRect();
        if (r.width * r.height >= it.w * it.h * 0.4) break;
        e = parentOf(e);
      }
      it.scroller = e ? scrollerOf(e) : null;
      it.el = e && e !== document.body && e !== document.documentElement ? e : null;
      if (it.el) {
        const r = it.el.getBoundingClientRect();
        it.ex = vx - r.left;
        it.ey = vy - r.top;
      }
      remember(it, vx, vy);
    };
    const remember = (it, vx, vy) => {
      const s = it.scroller;
      if (s && s.isConnected) {
        const r = s.getBoundingClientRect();
        it.cx = vx - r.left + s.scrollLeft;
        it.cy = vy - r.top + s.scrollTop;
      } else {
        it.scroller = null;
        it.cx = vx + window.scrollX;
        it.cy = vy + window.scrollY;
      }
    };
    // Place actuelle, en pixels CSS depuis le coin de la page visible.
    const where = (it) => {
      if (it.el && it.el.isConnected) {
        const r = it.el.getBoundingClientRect();
        if (r.width || r.height) {
          const p = { x: r.left + it.ex, y: r.top + it.ey };
          remember(it, p.x, p.y);
          return p;
        }
      }
      const s = it.scroller;
      if (s && s.isConnected) {
        const r = s.getBoundingClientRect();
        return { x: it.cx + r.left - s.scrollLeft, y: it.cy + r.top - s.scrollTop };
      }
      return { x: it.cx - window.scrollX, y: it.cy - window.scrollY };
    };

    const css = (node, rules) => {
      for (const k in rules) node.style.setProperty(k, rules[k], 'important');
    };
    const ensureHost = () => {
      if (!host) {
        host = document.createElement('freebrush-layer');
        host.setAttribute('aria-hidden', 'true');
        css(host, {
          all: 'initial', position: 'absolute', left: '0', top: '0', width: '0', height: '0',
          display: 'block', 'pointer-events': 'none', 'z-index': '2147483647',
        });
      }
      // Sur <html>, pas dans <body> : les sites qui reconstruisent leur page ne l'effacent pas.
      if (!host.isConnected) document.documentElement.appendChild(host);
    };

    const layout = () => {
      if (!items.size) {
        if (host) host.remove();
        return;
      }
      ensureHost();
      const key = pageKey();
      const o = host.getBoundingClientRect();
      for (const it of items.values()) {
        let show = it.key === key && !it.lifted;
        let clip = '';
        if (it.key === key) {
          const p = where(it);
          if (it.scroller) {
            // Une liste qui défile coupe ses dessins à ses bords.
            const r = it.scroller.getBoundingClientRect();
            const cut = [r.top - p.y, p.x + it.w - r.right, p.y + it.h - r.bottom, r.left - p.x].map((n) => Math.max(0, n));
            if (cut[0] + cut[2] >= it.h || cut[1] + cut[3] >= it.w) show = false;
            else if (cut.some(Boolean)) clip = `inset(${cut.map((n) => `${n.toFixed(1)}px`).join(' ')})`;
          }
          const at = `${(p.x - o.left).toFixed(2)} ${(p.y - o.top).toFixed(2)}`;
          if (show && at !== it.at) {
            it.at = at;
            const [x, y] = at.split(' ');
            css(it.canvas, { left: `${x}px`, top: `${y}px` });
          }
        }
        if (clip !== it.clip) css(it.canvas, { 'clip-path': (it.clip = clip) || 'none' });
        if (show !== it.show) css(it.canvas, { display: (it.show = show) ? 'block' : 'none' });
      }
    };

    // Rejoue les traits enregistrés par l'overlay (page-link.js) : même rendu au pixel près.
    const SHORT = { M: 'moveTo', L: 'lineTo', Q: 'quadraticCurveTo', B: 'beginPath', S: 'stroke' };
    const paint = (it, d, k, scale) => {
      const q = Math.min(1, Math.sqrt(16e6 / Math.max(1, (d.w + 2 * d.pad) * (d.h + 2 * d.pad) * scale * scale)));
      it.pad = d.pad * k;
      it.w = (d.w + 2 * d.pad) * k;
      it.h = (d.h + 2 * d.pad) * k;
      const c = it.canvas;
      c.width = Math.max(1, Math.round((d.w + 2 * d.pad) * scale * q));
      c.height = Math.max(1, Math.round((d.h + 2 * d.pad) * scale * q));
      css(c, { width: `${it.w}px`, height: `${it.h}px`, opacity: String(d.alpha) });
      const ctx = c.getContext('2d');
      ctx.scale(scale * q, scale * q);
      for (const [name, ...args] of d.ops) {
        if (name[0] === '=') ctx[name.slice(1)] = args[0];
        else ctx[SHORT[name] || name](...args);
      }
    };

    const run = (req) => {
      const key = pageKey();
      const v = view(req);
      const out = [];
      const want = new Set(req.want);
      const drop = (id) => {
        items.get(id).canvas.remove();
        items.delete(id);
      };
      for (const id of [...items.keys()]) if (!want.has(id)) drop(id);
      const inView = (x, y) => x >= 0 && y >= 0 && x <= window.innerWidth && y <= window.innerHeight;

      // Un cadre (iframe, PDF) qui occupe la page défile chez lui, hors de portée : l'overlay
      // garde ces dessins et les suit à l'image.
      const framed = (x, y) => {
        const e = elementAt(x, y);
        if (!e || !/^(iframe|embed|object)$/i.test(e.tagName)) return false;
        const r = e.getBoundingClientRect();
        return r.width * r.height > window.innerWidth * window.innerHeight * 0.6;
      };

      for (const d of req.put) {
        if (d.key && d.key !== key) continue;
        const k = 1 / v.k;
        let it = items.get(d.id);
        let x = (d.x - v.x) * k + v.left - d.pad * k;
        let y = (d.y - v.y) * k + v.top - d.pad * k;
        let moved = true;
        if (it && it.key === key && d.dx !== undefined) {
          // Retouche : on part de la place dans la page, qui a pu défiler entre-temps.
          const p = where(it);
          moved = Math.abs(d.dx) > 0.5 || Math.abs(d.dy) > 0.5;
          x = p.x + it.pad + d.dx * k - d.pad * k;
          y = p.y + it.pad + d.dy * k - d.pad * k;
        } else if (d.doc) {
          // Page rechargée : on le remet à sa place dans le document.
          x = d.doc[0] - window.scrollX - d.pad * k;
          y = d.doc[1] - window.scrollY - d.pad * k;
        } else if (framed(x + (d.w / 2 + d.pad) * k, y + (d.h / 2 + d.pad) * k) || !inView(x + (d.w / 2 + d.pad) * k, y + (d.h / 2 + d.pad) * k)) {
          out.push(d.id);
          continue;
        }
        if (!it) {
          it = { canvas: document.createElement('canvas'), show: null, clip: '' };
          css(it.canvas, { all: 'initial', position: 'absolute', 'pointer-events': 'none', margin: '0', 'max-width': 'none' });
          items.set(d.id, it);
        }
        ensureHost();
        const resized = it.w !== undefined && d.hash !== it.hash;
        paint(it, d, k, req.scale);
        it.hash = d.hash;
        it.key = key;
        it.at = null;
        host.appendChild(it.canvas);
        if (moved || resized || !it.anchored) anchor(it, x, y);
        it.anchored = true;
      }
      const lift = new Set(req.lift);
      for (const [id, it] of items) it.lifted = lift.has(id);
      layout();

      const list = [];
      for (const [id, it] of items) {
        if (it.key !== key) continue;
        const p = where(it);
        const x = p.x + it.pad;
        const y = p.y + it.pad;
        list.push({
          id,
          hash: it.hash,
          x: v.x + (x - v.left) * v.k,
          y: v.y + (y - v.top) * v.k,
          doc: it.scroller ? null : [x + window.scrollX, y + window.scrollY],
        });
      }
      return { key, items: list, out };
    };

    // Molette reçue par l'overlay à la place de la page (page-link.js) : on défile ici, dans
    // la liste sous le pointeur, sinon dans la page.
    // Demande : { win, scale, chromium, sidebar, frame: [x, y], at: [x, y], by: [dx, dy] }
    const wheel = { to: null, until: 0, x: 0, y: 0, frame: 0 };
    const hides = (e, axis) => /hidden|clip/.test(getComputedStyle(e)[axis]);
    const room = (e, d, axis) => {
      const [pos, size, view] = axis === 'overflowY' ? ['scrollTop', 'scrollHeight', 'clientHeight'] : ['scrollLeft', 'scrollWidth', 'clientWidth'];
      return d < 0 ? Math.abs(e[pos]) > 0 : d > 0 && Math.abs(e[pos]) + e[view] < e[size] - 1;
    };
    const wheelTarget = (x, y, dx, dy) => {
      const root = document.scrollingElement || document.documentElement;
      for (let e = scrollerOf(elementAt(x, y)); e; e = scrollerOf(parentOf(e))) {
        const s = getComputedStyle(e);
        if (/auto|scroll|overlay/.test(s.overflowY) && room(e, dy, 'overflowY')) return e;
        if (/auto|scroll|overlay/.test(s.overflowX) && room(e, dx, 'overflowX')) return e;
      }
      // Fenêtre modale : la page derrière est bloquée.
      const locked = hides(document.documentElement, 'overflowY') || (document.body && hides(document.body, 'overflowY'));
      return locked ? null : root;
    };
    const wheelStep = () => {
      // Une part du reste à chaque image : un cran de souris glisse au lieu de sauter.
      const part = (n) => (Math.abs(n) < 2 ? Math.trunc(n) : Math.trunc(n * 0.4) || Math.sign(n));
      const left = part(wheel.x);
      const top = part(wheel.y);
      wheel.x -= left;
      wheel.y -= top;
      if (wheel.to && (left || top)) wheel.to.scrollBy({ left, top, behavior: 'instant' });
      wheel.frame = Math.abs(wheel.x) >= 1 || Math.abs(wheel.y) >= 1 ? requestAnimationFrame(wheelStep) : 0;
    };
    const scroll = (req) => {
      // Pas la bonne fenêtre du navigateur.
      if (Math.abs(window.screenX - req.frame[0]) > 8 || Math.abs(window.screenY - req.frame[1]) > 8) return;
      const v = view(req);
      const [dx, dy] = req.by;
      const now = Date.now();
      // Le même élément tout le long d'un geste.
      if (now > wheel.until) {
        wheel.x = wheel.y = 0;
        wheel.to = wheelTarget((req.at[0] - v.x) / v.k + v.left, (req.at[1] - v.y) / v.k + v.top, dx, dy);
      }
      wheel.until = now + 250;
      wheel.x += dx / v.k;
      wheel.y += dy / v.k;
      if (!wheel.frame) wheel.frame = requestAnimationFrame(wheelStep);
    };

    const clear = () => {
      for (const it of items.values()) it.canvas.remove();
      items.clear();
      if (host) host.remove();
    };

    // Dans la page : le défilement du document est natif ; ces écoutes servent aux listes
    // internes, aux en-têtes fixes et aux changements de mise en page ou d'adresse.
    const refresh = () => {
      if (items.size) layout();
    };
    document.addEventListener('scroll', refresh, { capture: true, passive: true });
    window.addEventListener('resize', refresh, { passive: true });
    window.addEventListener(
      'mousemove',
      (e) => {
        if (!e.isTrusted) return;
        mouse = {
          sx: e.screenX - window.screenX, sy: e.screenY - window.screenY,
          cx: e.clientX, cy: e.clientY, w: window.innerWidth, h: window.innerHeight,
        };
      },
      { capture: true, passive: true }
    );
    setInterval(refresh, 400);
    window.__freebrushPage = { version: VERSION, run, clear, scroll };
  }
  return JSON.stringify(window.__freebrushPage.run(request));
};
