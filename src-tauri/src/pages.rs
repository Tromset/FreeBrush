// Mode sticky dans un navigateur : exécute un script dans la page affichée, comme le
// feraient ses outils de développement. C'est ainsi que les dessins entrent dans la page
// (src/overlay/page-module.js) et défilent avec elle.
//
// Tout passe par AppleScript (osascript), que Safari et les navigateurs de la famille
// Chrome comprennent : ni extension, ni module natif. Il faut deux accords, une fois pour
// toutes : celui de macOS (Automatisation) et, dans le navigateur, « Autoriser JavaScript
// dans les événements Apple ».
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashSet};
use std::process::Command;
use std::sync::Mutex;

/// Ce qu'il faut savoir d'un navigateur pour lui parler.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Browser {
    /// Famille Chrome (sinon Safari).
    pub chromium: bool,
    /// Barre latérale possible à gauche de la page.
    pub sidebar: bool,
}

impl Browser {
    /// None : pas un navigateur, ou un navigateur sans AppleScript (Firefox).
    pub fn of(bundle: &str) -> Option<Browser> {
        let (chromium, sidebar) = match bundle {
            "com.apple.Safari" | "com.apple.SafariTechnologyPreview" => (false, true),
            "com.google.Chrome"
            | "com.google.Chrome.beta"
            | "com.google.Chrome.dev"
            | "com.google.Chrome.canary"
            | "org.chromium.Chromium" => (true, false),
            "com.brave.Browser"
            | "com.microsoft.edgemac"
            | "com.operasoftware.Opera"
            | "com.vivaldi.Vivaldi"
            | "company.thebrowser.Browser" => (true, true),
            _ => return None,
        };
        Some(Browser { chromium, sidebar })
    }

    fn tab(&self) -> &'static str {
        if self.chromium {
            "active tab"
        } else {
            "current tab"
        }
    }

    fn execute(&self, tab: &str) -> String {
        if self.chromium {
            format!("execute ({tab}) javascript js")
        } else {
            format!("do JavaScript js in ({tab})")
        }
    }
}

pub fn error(kind: &str, message: &str) -> Value {
    json!({ "error": kind, "message": message })
}

/// Script qui cherche la fenêtre posée au cadre demandé, puis exécute le JavaScript dans
/// son onglet. `strict` : si aucune ne correspond, on ne prend pas celle de devant.
fn run_script(bundle: &str, b: Browser, strict: bool) -> String {
    let fallback = if strict {
        "error \"FB_WINDOW\""
    } else {
        "set target to front window"
    };
    let execute = b.execute(&format!("{} of target", b.tab()));
    format!(
        r#"on near(a, b)
  return (a - b < 4) and (b - a < 4)
end near
on run argv
  set js to item 1 of argv
  set l to (item 2 of argv) as integer
  set t to (item 3 of argv) as integer
  set r to (item 4 of argv) as integer
  set b to (item 5 of argv) as integer
  tell application id "{bundle}"
    with timeout of 8 seconds
      set target to missing value
      repeat with i from 1 to (count of windows)
        try
          set f to bounds of window i
          if my near(item 1 of f, l) and my near(item 2 of f, t) and my near(item 3 of f, r) and my near(item 4 of f, b) then
            set target to window i
            exit repeat
          end if
        end try
      end repeat
      if target is missing value then
        {fallback}
      end if
      return {execute}
    end timeout
  end tell
end run"#
    )
}

/// Script qui passe sur les onglets dont l'adresse commence par l'un des arguments.
fn clear_script(bundle: &str, b: Browser) -> String {
    let execute = b.execute("tb");
    format!(
        r#"on run argv
  set js to item 1 of argv
  tell application id "{bundle}"
    with timeout of 3 seconds
      repeat with w in windows
        try
          repeat with tb in tabs of w
            try
              set u to URL of tb
              repeat with i from 2 to (count of argv)
                if u starts with (item i of argv) then
                  {execute}
                  exit repeat
                end if
              end repeat
            end try
          end repeat
        end try
      end repeat
    end timeout
  end tell
end run"#
    )
}

fn osascript(script: &str, args: &[String]) -> Result<String, String> {
    // Un seul à la fois : les réponses gardent l'ordre des demandes.
    static TURN: Mutex<()> = Mutex::new(());
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let out = Command::new("/usr/bin/osascript")
        .arg("-e")
        .arg(script)
        .args(args)
        .output()
        .map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

/// D'où vient le refus. Les messages sont traduits par macOS et le navigateur : on se fie
/// aux numéros, et au mot « JavaScript », le même partout.
fn failure(message: &str) -> &'static str {
    if message.contains("FB_WINDOW") || message.contains("(-1719)") || message.contains("(-1728)") {
        "window"
    } else if message.contains("(-1743)") {
        "denied"
    } else if message.contains("JavaScript") && (message.contains("Apple") || message.contains("(12)")) {
        "js-off"
    } else {
        "other"
    }
}

/// Réponse de la page. Arc rend une chaîne JSON là où les autres rendent le texte.
fn parse(text: &str) -> Value {
    match serde_json::from_str::<Value>(text) {
        Ok(Value::String(inner)) => serde_json::from_str(&inner).unwrap_or_else(|_| error("other", &inner)),
        Ok(v @ Value::Object(_)) => v,
        // « missing value » : page interne du navigateur, script refusé.
        _ => error("other", text),
    }
}

/// Exécute `js` dans l'onglet affiché par la fenêtre au cadre `frame` (x, y, largeur,
/// hauteur, en points de l'écran). Bloquant : jamais sur le fil principal.
pub fn run(bundle: &str, frame: [f64; 4], js: &str, strict: bool) -> Value {
    let Some(b) = Browser::of(bundle) else {
        return error("other", "navigateur inconnu");
    };
    let [x, y, w, h] = frame;
    let mut args = vec![js.to_string()];
    args.extend([x, y, x + w, y + h].map(|n| (n.round() as i64).to_string()));
    match osascript(&run_script(bundle, b, strict), &args) {
        Ok(text) => parse(&text),
        Err(message) => error(failure(&message), &message),
    }
}

/// Retire les dessins des pages (navigateur, adresse). Bloquant, quelques secondes au plus.
pub fn clear(pages: &HashSet<(String, String)>) {
    let bundles: BTreeSet<&str> = pages.iter().map(|(b, _)| b.as_str()).collect();
    for bundle in bundles {
        let Some(b) = Browser::of(bundle) else { continue };
        let mut args = vec!["window.__freebrushPage && window.__freebrushPage.clear(); ''".to_string()];
        args.extend(pages.iter().filter(|(n, _)| n == bundle).map(|(_, key)| key.clone()));
        if let Err(message) = osascript(&clear_script(bundle, b), &args) {
            eprintln!("[FreeBrush] Sticky : dessins non retirés de {bundle} : {message}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reconnait_les_navigateurs() {
        assert!(!Browser::of("com.apple.Safari").unwrap().chromium);
        assert!(Browser::of("com.google.Chrome").unwrap().chromium);
        assert_eq!(Browser::of("org.mozilla.firefox"), None);
    }

    #[test]
    fn classe_les_refus() {
        let off = "execution error: Google Chrome got an error: Executing JavaScript through AppleScript is turned off. To turn it on, from the menu bar, go to View > Developer > Allow JavaScript from Apple Events. (12)";
        assert_eq!(failure(off), "js-off");
        let safari = "execution error: Safari got an error: You must enable 'Allow JavaScript from Apple Events' in the Developer section of Safari Settings to use 'do JavaScript'. (8)";
        assert_eq!(failure(safari), "js-off");
        assert_eq!(
            failure("Not authorized to send Apple events to Safari. (-1743)"),
            "denied"
        );
        assert_eq!(failure("execution error: FB_WINDOW (-2700)"), "window");
        assert_eq!(failure("autre chose"), "other");
    }

    #[test]
    fn lit_la_reponse() {
        assert_eq!(parse(r#"{"key":"a","items":[]}"#)["key"], json!("a"));
        assert_eq!(parse(r#""{\"key\":\"a\"}""#)["key"], json!("a"));
        assert_eq!(parse("missing value")["error"], json!("other"));
    }

    /// Le vrai trajet, sur un Mac avec Chrome ouvert : liste des fenêtres, module posé dans
    /// la page, défilement, nettoyage. Lancé par la CI (scripts/test-page.sh).
    #[cfg(target_os = "macos")]
    #[test]
    #[ignore = "demande un navigateur ouvert (scripts/test-page.sh)"]
    fn pose_un_dessin_dans_la_page() {
        let bundle = std::env::var("FB_BUNDLE").unwrap_or_else(|_| "com.google.Chrome".into());
        let list = crate::macos::window_list();
        println!("fenêtres : {list:#?}");
        let win = list
            .iter()
            .filter(|w| w.bundle == bundle)
            .max_by(|a, b| (a.w * a.h).total_cmp(&(b.w * b.h)))
            .expect("fenêtre du navigateur dans la liste");
        println!("accès : {}", crate::macos::automation_access(&bundle, false));
        let frame = [win.x, win.y, win.w, win.h];
        let module = include_str!("../../src/overlay/page-module.js").replace("window.FB_PAGE =", "var FB_PAGE =");
        let call = |put: Value, want: Value| {
            let req = json!({
                "win": { "w": win.w, "h": win.h }, "scale": 1, "chromium": Browser::of(&bundle).unwrap().chromium,
                "sidebar": false, "want": want, "lift": [], "put": put,
            });
            let js = format!("(() => {{ {module}\n return FB_PAGE({req}); }})()");
            let res = run(&bundle, frame, &js, true);
            println!("réponse : {res}");
            assert!(res["error"].is_null(), "{res}");
            res
        };
        let ops = json!([["B"], ["M", 10, 10], ["L", 60, 60], ["S"]]);
        let put = json!([{ "id": "t", "key": null, "hash": "h", "x": 200, "y": 300, "w": 50, "h": 50,
            "pad": 10, "alpha": 1, "ops": ops }]);
        let a = call(put, json!(["t"]));
        assert!((a["items"][0]["y"].as_f64().unwrap() - 300.0).abs() < 1.0);
        let _ = run(&bundle, frame, "window.scrollBy(0, 120); '{}'", true);
        std::thread::sleep(std::time::Duration::from_millis(700));
        let b = call(json!([]), json!(["t"]));
        assert!((b["items"][0]["y"].as_f64().unwrap() - 180.0).abs() < 1.0);
        let key = b["key"].as_str().unwrap().to_string();
        clear(&HashSet::from([(bundle.clone(), key)]));
        let c = call(json!([]), json!(["t"]));
        assert_eq!(c["items"].as_array().unwrap().len(), 0);
    }
}
