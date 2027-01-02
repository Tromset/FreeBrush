// Mode sticky dans n'importe quelle app : elle se comporte comme la toile, le dessin reste
// accroché au contenu qui défile.
//
// Chaque dessin est accroché à un élément de l'app, celui qui est dessous : une ligne d'une
// page web, le texte d'un document, la liste d'une fenêtre du Finder. L'API Accessibilité
// (ax.rs) donne sa position : le dessin se décale d'autant, que l'on soit en mode dessin, en
// mode souris ou sorti du mode dessin.
//
// Les apps d'Apple donnent une position toujours juste. Chrome et sa famille l'annoncent avec
// du retard, et coupent ce qui sort de la page. Entre deux positions, on avance donc le dessin
// de ce que la molette vient d'envoyer (Track), et la position suivante remet tout d'aplomb.
use std::collections::VecDeque;

type Vec2 = (f64, f64);

/// Rectangle : x, y, largeur, hauteur.
pub type Rect = [f64; 4];

/// Défilement envoyé à l'app, pas encore visible dans la position qu'elle annonce.
#[derive(Clone, Copy, Debug)]
struct Due {
    by: Vec2,
    at: u64,
    /// Un cran de souris glisse ; un trackpad suit le doigt.
    eased: bool,
}

const EASE_MS: f64 = 140.0;

impl Due {
    fn value(&self, now: u64) -> Vec2 {
        if !self.eased {
            return self.by;
        }
        let t = (now.saturating_sub(self.at) as f64 / EASE_MS).min(1.0);
        let k = 1.0 - (1.0 - t) * (1.0 - t);
        (self.by.0 * k, self.by.1 * k)
    }
}

/// Déplacement d'un élément depuis l'accroche du dessin.
#[derive(Debug)]
pub struct Track {
    /// Ce que l'app annonce.
    truth: Vec2,
    due: VecDeque<Due>,
    /// Position annoncée avant le défilement qui l'explique.
    credit: Vec2,
    credit_at: u64,
    /// Retard constaté de l'app (ms).
    lag: f64,
    /// L'app annonce sa position avec du retard : on anticipe.
    pub predict: bool,
    /// La dernière anticipation n'a rien donné (bas de la page, autre zone qui défile).
    missed: bool,
}

// Retire de `from` ce que `by` couvre, dans le même sens. Rend ce qui reste de `by`.
fn eat(from: &mut f64, by: f64) -> f64 {
    if *from * by <= 0.0 {
        return by;
    }
    let n = from.abs().min(by.abs()) * by.signum();
    *from -= n;
    by - n
}

impl Track {
    pub fn new(predict: bool) -> Track {
        Track {
            truth: (0.0, 0.0),
            due: VecDeque::new(),
            credit: (0.0, 0.0),
            credit_at: 0,
            lag: 120.0,
            predict,
            missed: false,
        }
    }

    /// Déplacement à afficher.
    pub fn value(&self, now: u64) -> Vec2 {
        self.due.iter().fold(self.truth, |v, d| {
            let b = d.value(now);
            (v.0 + b.0, v.1 + b.1)
        })
    }

    /// La molette vient d'envoyer `by` (déplacement attendu du contenu).
    pub fn push(&mut self, mut by: Vec2, eased: bool, now: u64) {
        if !self.predict || self.missed {
            return;
        }
        if now.saturating_sub(self.credit_at) < 200 {
            by.0 = eat(&mut self.credit.0, by.0);
            by.1 = eat(&mut self.credit.1, by.1);
        }
        if by != (0.0, 0.0) {
            self.due.push_back(Due { by, at: now, eased });
        }
    }

    /// L'app annonce une position exacte.
    pub fn seen(&mut self, truth: Vec2, now: u64) {
        let (mut dx, mut dy) = (truth.0 - self.truth.0, truth.1 - self.truth.1);
        self.truth = truth;
        if dx.abs() < 0.01 && dy.abs() < 0.01 {
            self.expire(now);
            return;
        }
        self.missed = false;
        for d in &mut self.due {
            let before = d.by;
            dx = eat(&mut d.by.0, dx);
            dy = eat(&mut d.by.1, dy);
            if d.by != before {
                let age = now.saturating_sub(d.at) as f64;
                self.lag += (age - self.lag) * 0.1;
            }
        }
        self.due.retain(|d| d.by.0.abs() > 0.01 || d.by.1.abs() > 0.01);
        if now.saturating_sub(self.credit_at) >= 200 {
            self.credit = (0.0, 0.0);
        }
        self.credit.0 += dx;
        self.credit.1 += dy;
        self.credit_at = now;
        // Ce qui attend encore repart de maintenant : l'app vient de répondre.
        let fresh = now.saturating_sub(self.patience() / 2);
        for d in self.due.iter_mut().filter(|d| !d.eased) {
            d.at = d.at.max(fresh);
        }
    }

    /// L'élément est hors de vue : sa position ne dit plus rien, le défilement envoyé fait foi.
    pub fn blind(&mut self, now: u64) {
        self.missed = false;
        while let Some(d) = self.due.front().filter(|d| now.saturating_sub(d.at) > 250).copied() {
            self.truth.0 += d.by.0;
            self.truth.1 += d.by.1;
            self.due.pop_front();
        }
    }

    fn patience(&self) -> u64 {
        (self.lag * 3.0).clamp(200.0, 700.0) as u64
    }

    fn expire(&mut self, now: u64) {
        let limit = self.patience();
        if self.due.front().is_some_and(|d| now.saturating_sub(d.at) > limit) {
            self.due.clear();
            self.missed = true;
        }
    }

    /// Reste-t-il du défilement à confirmer ?
    pub fn busy(&self) -> bool {
        !self.due.is_empty()
    }
}

/// Ce que vaut la position d'un élément dans une zone qui coupe ce qui dépasse.
#[derive(Debug, PartialEq)]
pub enum Sight {
    /// Coin haut gauche exact.
    At(Vec2),
    /// Hors de vue.
    Hidden,
}

/// `r` : cadre annoncé ; `full` : taille entière ; `guess` : où l'élément devrait être.
/// Chrome réduit le cadre d'un élément à sa partie visible : on retrouve le coin caché.
pub fn sight(r: Rect, full: Vec2, guess: Vec2) -> Sight {
    let axis = |pos: f64, len: f64, full: f64, guess: f64| -> Option<f64> {
        if (len - full).abs() <= 2.0 {
            return Some(pos);
        }
        if len <= 2.0 {
            return None;
        }
        // Coupé au début (la fin est juste) ou à la fin (le début est juste).
        let end = pos + len - full;
        Some(if (end - guess).abs() < (pos - guess).abs() { end } else { pos })
    };
    match (
        axis(r[0], r[2], full.0, guess.0),
        axis(r[1], r[3], full.1, guess.1),
    ) {
        (Some(x), Some(y)) => Sight::At((x, y)),
        _ => Sight::Hidden,
    }
}

/// Adresse d'une page sans son « #… », sauf s'il sert d'adresse (comme page-module.js).
pub fn page_key(url: &str) -> &str {
    match url.find('#') {
        Some(i) if !url[i..].contains(['/', '=']) => &url[..i],
        _ => url,
    }
}

#[cfg(target_os = "macos")]
pub use live::*;

#[cfg(target_os = "macos")]
mod live {
    use super::*;
    use crate::ax::{El, Miss};
    use crate::macos;
    use crate::WinInfo;
    use serde::Serialize;
    use std::sync::{Mutex, MutexGuard};
    use std::time::Duration;

    /// Dessin accroché.
    struct Anchor {
        id: u64,
        /// Numéro de la demande : l'overlay ignore ce qui concerne une accroche remplacée.
        rev: u64,
        win: WinInfo,
        window: El,
        /// Élément suivi, puis ses parents : si l'app le reconstruit, le suivant prend le relais.
        chain: Vec<Hold>,
        /// Zone qui défile.
        area: Option<El>,
        web: bool,
        page: Option<String>,
        /// Centre du dessin à l'accroche, depuis le coin de la fenêtre.
        home: Vec2,
        track: Track,
        sent: Option<Move>,
        retry_at: u64,
    }

    struct Hold {
        el: El,
        /// Coin de l'élément, depuis le coin de la fenêtre, quand le déplacement est nul.
        base: Vec2,
        full: Vec2,
    }

    #[derive(Clone, Serialize, PartialEq, Debug)]
    pub struct Move {
        id: u64,
        rev: u64,
        x: f64,
        pub y: f64,
        show: bool,
        /// Partie visible du contenu, depuis le coin de la fenêtre : le dessin y est découpé.
        clip: Option<Rect>,
    }

    static ANCHORS: Mutex<Vec<Anchor>> = Mutex::new(Vec::new());

    fn anchors() -> MutexGuard<'static, Vec<Anchor>> {
        ANCHORS.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn empty() -> bool {
        anchors().is_empty()
    }

    pub fn forget(ids: &[u64]) {
        anchors().retain(|a| !ids.contains(&a.id));
    }

    fn apple(bundle: &str) -> bool {
        bundle.starts_with("com.apple.")
    }

    /// Chrome, les apps Electron et Firefox ne décrivent leur contenu que si on le demande.
    /// La réponse met un moment à venir : autant demander dès l'entrée en mode dessin.
    pub fn wake(win: &WinInfo) {
        if apple(&win.bundle) {
            return;
        }
        let app = El::app(win.pid);
        app.enable("AXManualAccessibility");
        if crate::pages::Browser::of(&win.bundle).is_some_and(|b| b.chromium) {
            app.enable("AXEnhancedUserInterface");
        }
        let _ = app.at(win.x + win.w / 2.0, win.y + win.h / 2.0);
    }

    enum Found {
        Yes(Box<Target>),
        /// Rien qui défile ici : le dessin suit seulement la fenêtre.
        Still,
        /// L'app n'a pas encore décrit son contenu.
        NotYet,
    }

    struct Target {
        window: El,
        chain: Vec<(El, Rect)>,
        area: Option<El>,
        web: bool,
        page: Option<String>,
    }

    fn rect_of(el: &El) -> Result<Rect, Miss> {
        let (x, y) = el.position()?;
        let (w, h) = el.size()?;
        Ok([x, y, w, h])
    }

    fn inside(r: Rect, p: Vec2, m: f64) -> bool {
        p.0 >= r[0] - m && p.1 >= r[1] - m && p.0 <= r[0] + r[2] + m && p.1 <= r[1] + r[3] + m
    }

    fn lineage(el: El) -> Vec<(El, String)> {
        let mut out = Vec::new();
        let mut next = Some(el);
        while let Some(e) = next {
            next = if out.len() < 60 { e.parent() } else { None };
            let role = e.role();
            out.push((e, role));
        }
        out
    }

    // Autour du centre du dessin : il est souvent posé sur du blanc.
    const AROUND: [Vec2; 13] = [
        (0.0, 0.0),
        (0.0, 18.0),
        (0.0, -18.0),
        (-60.0, 0.0),
        (60.0, 0.0),
        (0.0, 50.0),
        (0.0, -50.0),
        (-160.0, 0.0),
        (160.0, 0.0),
        (0.0, 120.0),
        (0.0, -120.0),
        (-320.0, 0.0),
        (-160.0, 90.0),
    ];

    fn find(win: &WinInfo, x: f64, y: f64) -> Found {
        let app = El::app(win.pid);
        let frame = [win.x, win.y, win.w, win.h];
        let mut best: Option<Target> = None;
        let mut not_yet = false;
        for (dx, dy) in AROUND {
            let p = (x + dx, y + dy);
            if !inside(frame, p, -4.0) {
                continue;
            }
            let Some(hit) = app.at(p.0, p.1) else {
                not_yet = true;
                continue;
            };
            let line = lineage(hit);
            let Some(window) = line.iter().find(|(_, r)| r == "AXWindow").map(|(e, _)| e.clone()) else {
                not_yet = true;
                continue;
            };
            // Une autre fenêtre de la même app est passée devant.
            if !window.position().is_ok_and(|o| (o.0 - win.x).abs() < 8.0 && (o.1 - win.y).abs() < 8.0) {
                continue;
            }
            let area_at = line.iter().position(|(_, r)| r == "AXScrollArea");
            // La page elle-même, pas un cadre posé dedans.
            let web_at = line.iter().rposition(|(_, r)| r == "AXWebArea");
            if let Some(web_at) = web_at {
                let area = line[web_at..]
                    .iter()
                    .find(|(_, r)| r == "AXScrollArea")
                    .or(line.get(web_at))
                    .map(|(e, _)| e.clone());
                let limits = area.as_ref().and_then(|a| rect_of(a).ok()).unwrap_or(frame);
                let page = line[web_at].0.url().map(|u| page_key(&u).to_string());
                let apple = apple(&win.bundle);
                let upto = if apple { web_at + 1 } else { web_at };
                let chain: Vec<_> = line[..upto]
                    .iter()
                    .filter_map(|(e, _)| rect_of(e).ok().map(|r| (e.clone(), r)))
                    .filter(|(_, r)| r[2] > 2.0 && r[3] > 2.0)
                    .collect();
                // Entier à l'écran, et vraiment sous le point (Chrome répond parfois de mémoire).
                let whole = chain.first().is_some_and(|(_, r)| {
                    inside(*r, p, 3.0) && (apple || (r[1] > limits[1] + 1.0 && r[1] + r[3] < limits[1] + limits[3] - 1.0))
                });
                let target = Target { window, chain, area, web: true, page };
                if whole {
                    return Found::Yes(Box::new(target));
                }
                if best.as_ref().map_or(true, |b| b.chain.is_empty()) {
                    best = Some(target);
                }
            } else if let Some(i) = area_at {
                let area = line[i].0.clone();
                // Le document posé dans la zone : c'est lui qui défile, tout d'un bloc.
                let doc = if i > 0 {
                    (line[i - 1].1 != "AXScrollBar").then(|| line[i - 1].0.clone())
                } else {
                    area.children().into_iter().find(|c| {
                        let role = c.role();
                        !role.is_empty() && !["AXScrollBar", "AXButton", "AXRuler"].contains(&role.as_str())
                    })
                };
                match doc.and_then(|d| rect_of(&d).ok().map(|r| (d, r))) {
                    Some(doc) => {
                        return Found::Yes(Box::new(Target {
                            window,
                            chain: vec![doc],
                            area: Some(area),
                            web: false,
                            page: None,
                        }))
                    }
                    // Chrome à peine réveillé : la zone est là, pas encore la page.
                    None => not_yet = true,
                }
            } else if !apple(&win.bundle) && crate::pages::Browser::of(&win.bundle).is_some() {
                not_yet = true;
            }
        }
        match best {
            Some(t) if !t.chain.is_empty() => Found::Yes(Box::new(t)),
            Some(_) => Found::NotYet,
            None if not_yet => Found::NotYet,
            None => Found::Still,
        }
    }

    fn holds(chain: Vec<(El, Rect)>, origin: Vec2, moved: Vec2) -> Vec<Hold> {
        chain
            .into_iter()
            .map(|(el, r)| Hold {
                el,
                base: (r[0] - origin.0 - moved.0, r[1] - origin.1 - moved.1),
                full: (r[2], r[3]),
            })
            .collect()
    }

    /// Accroche le dessin dont le centre est en (x, y) à l'écran. Bloquant, deux secondes au
    /// plus, le temps qu'un navigateur décrive sa page. Faux : rien à suivre que la fenêtre.
    pub fn anchor(id: u64, rev: u64, win: WinInfo, x: f64, y: f64) -> bool {
        for turn in 0..14 {
            if turn > 0 {
                std::thread::sleep(Duration::from_millis(150));
            }
            if turn % 5 == 0 {
                wake(&win);
            }
            match find(&win, x, y) {
                Found::Yes(t) => {
                    let Ok(origin) = t.window.position() else { continue };
                    println!(
                        "[FreeBrush] Sticky : dessin {id} accroché à {} ({}, {} élément(s)).",
                        win.app,
                        t.chain[0].0.role(),
                        t.chain.len()
                    );
                    let a = Anchor {
                        id,
                        rev,
                        home: (x - origin.0, y - origin.1),
                        track: Track::new(t.web && !apple(&win.bundle)),
                        chain: holds(t.chain, origin, (0.0, 0.0)),
                        window: t.window,
                        area: t.area,
                        web: t.web,
                        page: t.page,
                        win,
                        sent: None,
                        retry_at: 0,
                    };
                    let mut all = anchors();
                    all.retain(|o| o.id != id);
                    all.push(a);
                    return true;
                }
                Found::Still => break,
                Found::NotYet => {}
            }
        }
        println!("[FreeBrush] Sticky : dessin {id}, rien qui défile dans {}.", win.app);
        forget(&[id]);
        false
    }

    /// Page affichée par la fenêtre, lue au milieu de sa zone qui défile.
    fn current_page(a: &Anchor) -> Option<String> {
        let r = a.area.as_ref().and_then(|e| rect_of(e).ok())?;
        let hit = El::app(a.win.pid).at(r[0] + r[2] / 2.0, r[1] + r[3] / 2.0)?;
        let line = lineage(hit);
        let web = line.iter().rev().find(|(_, r)| r == "AXWebArea")?;
        web.0.url().map(|u| page_key(&u).to_string())
    }

    /// Lectures communes à plusieurs dessins, le temps d'un passage.
    #[derive(Default)]
    struct Reads {
        rects: Vec<(El, Result<Rect, Miss>)>,
    }

    impl Reads {
        fn rect(&mut self, el: &El) -> Result<Rect, Miss> {
            if let Some((_, r)) = self.rects.iter().find(|(e, _)| e == el) {
                return *r;
            }
            let r = rect_of(el);
            self.rects.push((el.clone(), r));
            r
        }
    }

    /// Pages affichées, relues de temps en temps : fenêtre → (heure, adresse).
    type Pages = std::collections::HashMap<u32, (u64, Option<String>)>;

    fn step(a: &mut Anchor, reads: &mut Reads, pages: &mut Pages, scrolls: &[macos::Scroll], now: u64) -> Option<Move> {
        let origin = match reads.rect(&a.window) {
            Ok(r) => (r[0], r[1]),
            Err(_) => return None,
        };
        let area = a.area.as_ref().and_then(|e| reads.rect(e).ok());
        let clip = area.map(|r| [r[0] - origin.0, r[1] - origin.1, r[2], r[3]]);

        let mut show = true;
        if a.web && a.page.is_some() {
            let entry = pages.entry(a.win.id).or_insert((0, None));
            if now.saturating_sub(entry.0) > 250 {
                let page = current_page(a).or(entry.1.take());
                *entry = (now, page);
            }
            show = entry.1.is_none() || entry.1 == a.page;
        }
        if show {
            for s in scrolls.iter().filter(|s| area.map_or(true, |r| inside(r, s.at, 0.0))) {
                a.track.push(s.by, !s.precise, s.time);
            }
            show = follow(a, reads, origin, area, now);
        }
        let (x, y) = a.track.value(now);
        let round = |n: f64| (n * 2.0).round() / 2.0;
        Some(Move {
            id: a.id,
            rev: a.rev,
            x: round(x),
            y: round(y),
            show,
            clip,
        })
    }

    /// Faux : l'élément est sorti de l'écran, le dessin aussi.
    fn follow(a: &mut Anchor, reads: &mut Reads, origin: Vec2, area: Option<Rect>, now: u64) -> bool {
        while let Some(h) = a.chain.first_mut() {
            let r = match reads.rect(&h.el) {
                Ok(r) => r,
                Err(Miss::Busy) => return true,
                Err(Miss::Gone) => {
                    a.chain.remove(0);
                    continue;
                }
            };
            let rel = [r[0] - origin.0, r[1] - origin.1, r[2], r[3]];
            if !a.track.predict {
                a.track.seen((rel[0] - h.base.0, rel[1] - h.base.1), now);
                return true;
            }
            let guess = a.track.value(now);
            // Entier dans la zone mais d'une autre taille : la page a changé de mise en page.
            let whole = area.is_some_and(|l| r[1] > l[1] + 1.0 && r[1] + r[3] < l[1] + l[3] - 1.0);
            if whole && (rel[2] - h.full.0).abs() > 2.0 {
                h.full = (rel[2], rel[3]);
            }
            match sight(rel, h.full, (h.base.0 + guess.0, h.base.1 + guess.1)) {
                Sight::At(p) => a.track.seen((p.0 - h.base.0, p.1 - h.base.1), now),
                Sight::Hidden => {
                    a.track.blind(now);
                    // La molette seule le croit encore visible : un envoi s'est perdu.
                    let y = origin.1 + h.base.1 + a.track.value(now).1;
                    let inside = area.is_some_and(|l| y > l[1] + 20.0 && y + h.full.1 < l[1] + l[3] - 20.0);
                    return a.track.busy() || !inside;
                }
            }
            return true;
        }
        // Plus rien de l'élément d'origine (page rechargée, liste reconstruite) : on
        // s'accroche à ce qui est maintenant sous le dessin, s'il est à l'écran.
        if now < a.retry_at {
            return true;
        }
        a.retry_at = now + 300;
        let moved = a.track.value(now);
        let at = (origin.0 + a.home.0 + moved.0, origin.1 + a.home.1 + moved.1);
        if area.is_some_and(|r| !inside(r, at, 0.0)) {
            return true;
        }
        let mut win = a.win.clone();
        (win.x, win.y) = origin;
        if let Found::Yes(t) = find(&win, at.0, at.1) {
            a.track = Track::new(a.track.predict);
            a.track.seen(moved, 0);
            a.chain = holds(t.chain, origin, moved);
            a.area = t.area;
        }
        true
    }

    /// Un passage sur tous les dessins. Rend ce qui a changé, et s'il faut repasser vite.
    pub fn tick(windows: &[WinInfo], pages: &mut Pages) -> (Vec<Move>, bool) {
        let now = macos::now_ms();
        let scrolls = macos::take_scrolls();
        let mut reads = Reads::default();
        let mut out = Vec::new();
        let mut busy = false;
        for a in anchors().iter_mut() {
            // Réduite, masquée ou sur un autre bureau : l'overlay la cache déjà.
            let Some(win) = windows.iter().find(|w| w.id == a.win.id) else { continue };
            (a.win.w, a.win.h) = (win.w, win.h);
            let Some(m) = step(a, &mut reads, pages, &scrolls, now) else { continue };
            busy |= a.track.busy();
            if a.sent.as_ref() != Some(&m) {
                a.sent = Some(m.clone());
                out.push(m);
            }
        }
        (out, busy)
    }

    pub type PageCache = Pages;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn suit_une_app_exacte() {
        let mut t = Track::new(false);
        t.push((0.0, -50.0), false, 0);
        assert_eq!(t.value(0), (0.0, 0.0));
        t.seen((0.0, -50.0), 5);
        assert_eq!(t.value(5), (0.0, -50.0));
    }

    #[test]
    fn anticipe_sans_compter_deux_fois() {
        let mut t = Track::new(true);
        for i in 0..10 {
            t.push((0.0, -10.0), false, i * 16);
            assert_eq!(t.value(i * 16).1, -10.0 * (i + 1) as f64);
        }
        // L'app rattrape son retard en deux fois : l'affichage ne bouge pas.
        t.seen((0.0, -35.0), 170);
        assert!((t.value(170).1 + 100.0).abs() < 0.01);
        t.seen((0.0, -100.0), 300);
        assert!((t.value(300).1 + 100.0).abs() < 0.01);
        assert!(!t.busy());
    }

    #[test]
    fn position_arrivee_avant_la_molette() {
        let mut t = Track::new(true);
        t.seen((0.0, -10.0), 1000);
        t.push((0.0, -10.0), false, 1004);
        assert_eq!(t.value(1004), (0.0, -10.0));
        // Bien plus tard, un vrai défilement compte.
        t.push((0.0, -10.0), false, 2000);
        assert_eq!(t.value(2000), (0.0, -20.0));
    }

    #[test]
    fn revient_au_bout_de_la_page() {
        let mut t = Track::new(true);
        t.push((0.0, -40.0), false, 0);
        t.seen((0.0, 0.0), 100);
        assert_eq!(t.value(100).1, -40.0);
        t.seen((0.0, 0.0), 900);
        assert_eq!(t.value(900).1, 0.0);
        // La fois d'après, on n'anticipe plus, jusqu'à ce que la page bouge.
        t.push((0.0, -40.0), false, 950);
        assert_eq!(t.value(950).1, 0.0);
        t.seen((0.0, 5.0), 1000);
        t.push((0.0, 20.0), false, 1300);
        assert_eq!(t.value(1300).1, 25.0);
    }

    #[test]
    fn hors_de_vue_la_molette_fait_foi() {
        let mut t = Track::new(true);
        t.push((0.0, -900.0), false, 0);
        t.blind(400);
        t.push((0.0, 850.0), false, 1000);
        t.blind(1300);
        assert_eq!(t.value(1300).1, -50.0);
        // De nouveau visible : la position exacte corrige.
        t.seen((0.0, -48.0), 1400);
        assert_eq!(t.value(1400).1, -48.0);
    }

    #[test]
    fn un_cran_de_souris_glisse() {
        let mut t = Track::new(true);
        t.push((0.0, -120.0), true, 0);
        assert_eq!(t.value(0).1, 0.0);
        let mid = t.value(70).1;
        assert!(mid < -60.0 && mid > -120.0);
        assert_eq!(t.value(200).1, -120.0);
    }

    #[test]
    fn retrouve_le_coin_coupe() {
        let full = (100.0, 40.0);
        assert_eq!(sight([10.0, 50.0, 100.0, 40.0], full, (10.0, 90.0)), Sight::At((10.0, 50.0)));
        // Coupé en haut de la page (à 134), puis en bas (à 900).
        assert_eq!(sight([10.0, 134.0, 100.0, 15.0], full, (10.0, 110.0)), Sight::At((10.0, 109.0)));
        assert_eq!(sight([10.0, 890.0, 100.0, 10.0], full, (10.0, 888.0)), Sight::At((10.0, 890.0)));
        assert_eq!(sight([10.0, 134.0, 100.0, 1.0], full, (10.0, 0.0)), Sight::Hidden);
    }

    #[test]
    fn reconnait_la_page() {
        assert_eq!(page_key("https://a.fr/b#titre"), "https://a.fr/b");
        assert_eq!(page_key("https://a.fr/#/boite"), "https://a.fr/#/boite");
        assert_eq!(page_key("https://a.fr/"), "https://a.fr/");
    }
}
