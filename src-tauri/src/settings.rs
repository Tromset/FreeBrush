// Réglages : même fichier et même format JSON que la version Electron
// (~/Library/Application Support/FreeBrush/settings.json sur macOS).
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};

pub type Settings = Map<String, Value>;

pub fn defaults() -> Settings {
    let v = json!({
        // Ctrl+Maj+D : ne fait rien par défaut sur macOS ni dans les apps courantes.
        "shortcut": "Control+Shift+D",
        "keepDrawings": false,
        "theme": "system",
        // Langue de l'app : « system », ou fr, en, es, de, it, pt.
        "language": "system",
        "toolbarPosition": "bottom",
        // Barre glissée à la main : centre en fraction de l'écran ({ x, y }), sinon null.
        "toolbarSpot": null,
        "tool": "pen",
        "color": "#2563eb",
        "opacity": 1,
        // Couleurs des touches 1 à 8 (modifiables depuis la palette du mode dessin).
        "palette": ["#2563eb", "#8db9ff", "#dc2626", "#d97706", "#2f7d5b", "#da5893", "#0f0f0f", "#fbfbfb"],
        "recentColors": [],
        "size": 6,
        // Gomme : « object » retire la forme entière, « partial » seulement là où elle passe.
        "eraserMode": "object",
        // Toile : feuille claire (« light ») ou sombre (« dark »).
        "boardTheme": "light",
        "showHints": true,
        // Mode sticky : chaque dessin s'accroche au contenu de l'app sous lui et le suit.
        // « stickyEverywhere » : réglage écrit depuis que sticky marche dans toutes les apps.
        "sticky": true,
        "stickyEverywhere": true,
        // Tablette graphique : épaisseur selon la pression, réponse du stylet, bout gomme.
        "tabletPressure": true,
        "tabletCurve": "normal",
        "tabletEraser": true,
        // Signet Formes : dernière forme choisie et son style.
        "shapeKind": "arrow",
        "shapeDash": "solid",
        "shapeFill": "none",
        "shapeRound": false,
        // Outil Texte
        "textFont": "system",
        "textSize": 32,
        "textBold": false,
        "textItalic": false,
        "textUnderline": false,
        "textAlign": "left",
        "textBg": "none"
    });
    match v {
        Value::Object(m) => m,
        _ => unreachable!(),
    }
}

/// Dossier des réglages : le même que celui d'Electron, pour garder les réglages existants.
pub fn dir(data_dir: &Path) -> PathBuf {
    data_dir.join("FreeBrush")
}

pub fn file(data_dir: &Path) -> PathBuf {
    dir(data_dir).join("settings.json")
}

// Réglages d'avant la DA bleue : la palette et la couleur roses d'origine passent au bleu.
const PINK_PALETTE: [&str; 8] = [
    "#da5893", "#faa2ca", "#dc2626", "#d97706", "#2f7d5b", "#3b82f6", "#0f0f0f", "#fbfbfb",
];

fn same(v: Option<&Value>, c: &str) -> bool {
    v.and_then(Value::as_str)
        .map(|s| s.to_lowercase() == c)
        .unwrap_or(false)
}

fn migrate(mut s: Settings) -> Settings {
    let d = defaults();
    let pink = match s.get("palette") {
        Some(Value::Array(p)) => PINK_PALETTE.iter().enumerate().all(|(i, c)| same(p.get(i), c)),
        _ => false,
    };
    if pink {
        s.insert("palette".into(), d["palette"].clone());
    }
    if same(s.get("color"), "#da5893") {
        s.insert("color".into(), d["color"].clone());
    }
    // L'ancien surligneur a disparu : un réglage qui le désigne encore revient au stylo.
    if same(s.get("tool"), "highlighter") {
        s.insert("tool".into(), json!("pen"));
    }
    s
}

pub fn load(data_dir: &Path) -> Settings {
    let mut s = defaults();
    if let Ok(text) = std::fs::read_to_string(file(data_dir)) {
        if let Ok(Value::Object(saved)) = serde_json::from_str::<Value>(&text) {
            // Avant, sticky était éteint par défaut et ne marchait qu'à moitié : il
            // s'active une fois, puis le choix de l'utilisateur est gardé.
            let old = !saved.contains_key("stickyEverywhere");
            for (k, v) in saved {
                if old && k == "sticky" {
                    continue;
                }
                s.insert(k, v);
            }
        }
    }
    migrate(s)
}

pub fn save(data_dir: &Path, s: &Settings) {
    let path = file(data_dir);
    let res = std::fs::create_dir_all(dir(data_dir))
        .and_then(|_| std::fs::write(&path, serde_json::to_string_pretty(s).unwrap_or_default()));
    if let Err(err) = res {
        eprintln!("[FreeBrush] Impossible d’enregistrer les réglages : {err}");
    }
}

pub fn str_of<'a>(s: &'a Settings, key: &str) -> &'a str {
    s.get(key).and_then(Value::as_str).unwrap_or("")
}

pub fn bool_of(s: &Settings, key: &str) -> bool {
    s.get(key).and_then(Value::as_bool).unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migre_la_palette_rose_et_le_surligneur() {
        let mut s = defaults();
        s.insert("palette".into(), json!(PINK_PALETTE));
        s.insert("color".into(), json!("#DA5893"));
        s.insert("tool".into(), json!("highlighter"));
        let s = migrate(s);
        assert_eq!(s["palette"], defaults()["palette"]);
        assert_eq!(s["color"], json!("#2563eb"));
        assert_eq!(s["tool"], json!("pen"));
    }

    #[test]
    fn active_sticky_une_seule_fois() {
        let dir = std::env::temp_dir().join(format!("fb-sticky-{}", std::process::id()));
        let mut s = defaults();
        s.remove("stickyEverywhere");
        s.insert("sticky".into(), json!(false));
        save(&dir, &s);
        let mut s = load(&dir);
        assert!(bool_of(&s, "sticky"));
        s.insert("sticky".into(), json!(false));
        save(&dir, &s);
        assert!(!bool_of(&load(&dir), "sticky"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn lit_et_ecrit_le_meme_fichier() {
        let dir = std::env::temp_dir().join(format!("fb-test-{}", std::process::id()));
        let mut s = defaults();
        s.insert("size".into(), json!(12));
        save(&dir, &s);
        assert_eq!(load(&dir)["size"], json!(12));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
