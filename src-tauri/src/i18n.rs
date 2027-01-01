// Langues de l'app. Les dictionnaires src/lang/*.json ({ « texte français » : « traduction » })
// sont partagés avec les pages, qui les appliquent dans src/shared/i18n.js.
use crate::settings::{self, Settings};
use serde_json::{json, Map, Value};
use std::sync::OnceLock;

const DICTS: [(&str, &str); 5] = [
    ("en", include_str!("../../src/lang/en.json")),
    ("es", include_str!("../../src/lang/es.json")),
    ("de", include_str!("../../src/lang/de.json")),
    ("it", include_str!("../../src/lang/it.json")),
    ("pt", include_str!("../../src/lang/pt.json")),
];

/// Dictionnaire d'une langue. None pour le français, qui est la langue des sources.
fn dict(lang: &str) -> Option<&'static Map<String, Value>> {
    static PARSED: OnceLock<Vec<(&str, Map<String, Value>)>> = OnceLock::new();
    PARSED
        .get_or_init(|| {
            DICTS
                .iter()
                .map(|(code, text)| (*code, serde_json::from_str(text).unwrap_or_default()))
                .collect()
        })
        .iter()
        .find(|(code, _)| *code == lang)
        .map(|(_, d)| d)
}

/// La première langue connue de la liste (« pt-BR », « fr_FR.UTF-8 »…), sinon l'anglais.
fn pick<S: AsRef<str>>(wanted: &[S]) -> &'static str {
    wanted
        .iter()
        .find_map(|w| {
            let code = w.as_ref().split(['-', '_', '.']).next()?.to_lowercase();
            if code == "fr" {
                return Some("fr");
            }
            DICTS.iter().map(|(c, _)| *c).find(|c| *c == code)
        })
        .unwrap_or("en")
}

fn system_lang() -> &'static str {
    static LANG: OnceLock<&str> = OnceLock::new();
    LANG.get_or_init(|| {
        #[cfg(target_os = "macos")]
        let wanted = crate::macos::preferred_languages();
        #[cfg(not(target_os = "macos"))]
        let wanted: Vec<String> = ["LC_ALL", "LC_MESSAGES", "LANG"]
            .iter()
            .filter_map(|k| std::env::var(k).ok())
            .filter(|v| !v.is_empty())
            .collect();
        pick(&wanted)
    })
}

/// Langue affichée : celle des réglages, ou celle du système.
pub fn lang(s: &Settings) -> &'static str {
    match settings::str_of(s, "language") {
        "" | "system" => system_lang(),
        code => pick(&[code]),
    }
}

/// Traduit un texte du cœur (menus). Sans traduction, le français reste.
pub fn tr<'a>(lang: &str, text: &'a str) -> &'a str
where
    'static: 'a,
{
    dict(lang)
        .and_then(|d| d.get(text))
        .and_then(Value::as_str)
        .unwrap_or(text)
}

/// Ce qu'il faut à une page pour se traduire.
pub fn payload(s: &Settings) -> Value {
    let lang = lang(s);
    json!({ "setting": settings::str_of(s, "language"), "lang": lang, "dict": dict(lang) })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Balises {0} et nombres # d'un texte, triés.
    fn slots(s: &str) -> Vec<String> {
        let mut v: Vec<String> = s.matches('#').map(str::to_string).collect();
        v.extend(
            s.split('{')
                .skip(1)
                .filter_map(|p| p.split_once('}'))
                .map(|(n, _)| n.to_string()),
        );
        v.sort();
        v
    }

    #[test]
    fn les_dictionnaires_se_valent() {
        let en = dict("en").unwrap();
        assert!(!en.is_empty());
        for (code, _) in DICTS {
            let d = dict(code).unwrap();
            let missing: Vec<_> = en.keys().filter(|k| !d.contains_key(*k)).collect();
            assert!(missing.is_empty() && d.len() == en.len(), "{code} : {missing:?}");
            for (k, v) in d {
                assert_eq!(slots(k), slots(v.as_str().unwrap()), "{code} : {k}");
            }
        }
    }

    #[test]
    fn choisit_la_langue() {
        assert_eq!(pick(&["pt-BR", "fr-FR"]), "pt");
        assert_eq!(pick(&["ja-JP", "fr_FR.UTF-8"]), "fr");
        assert_eq!(pick(&["ja-JP"]), "en");
        assert_eq!(tr("en", "Réglages…"), "Settings…");
        assert_eq!(tr("fr", "Réglages…"), "Réglages…");
        assert_eq!(tr("en", "Texte inconnu"), "Texte inconnu");
    }
}
