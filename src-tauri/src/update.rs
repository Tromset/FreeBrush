// Mise à jour depuis l'app : cherche la dernière Release GitHub, télécharge son .dmg
// universel, le vérifie, remplace FreeBrush.app puis la relance.
// Tout passe par les outils fournis avec macOS (curl, shasum, hdiutil, ditto, codesign) :
// aucune dépendance de plus. curl ne pose pas l'attribut de quarantaine, donc macOS ne
// bloque pas la nouvelle version comme un .dmg téléchargé avec un navigateur.
use serde_json::{json, Value};
use std::process::{Command, Output, Stdio};

const API: &str = "https://api.github.com/repos/Tromset/FreeBrush/releases/latest";
/// Seule origine acceptée pour le .dmg.
const DOWNLOADS: &str = "https://github.com/Tromset/FreeBrush/releases/download/";
pub const PAGE: &str = "https://github.com/Tromset/FreeBrush/releases/latest";

#[derive(Debug, PartialEq)]
pub struct Dmg {
    pub url: String,
    pub size: u64,
    pub sha256: String,
}

#[derive(Debug, PartialEq)]
pub struct Release {
    pub version: String,
    /// Absent tant que le .dmg n'est pas joint à la Release.
    pub dmg: Option<Dmg>,
}

/// « v1.10.2 » → (1, 10, 2). None si ce n'est pas une version simple.
fn parse_version(v: &str) -> Option<(u64, u64, u64)> {
    let mut parts = v.trim().trim_start_matches('v').split('.');
    let mut next = |default: Option<u64>| match parts.next() {
        Some(p) => p.parse().ok(),
        None => default,
    };
    let v = (next(None)?, next(Some(0))?, next(Some(0))?);
    parts.next().is_none().then_some(v)
}

pub fn is_newer(candidate: &str, current: &str) -> bool {
    match (parse_version(candidate), parse_version(current)) {
        (Some(a), Some(b)) => a > b,
        _ => false,
    }
}

fn parse_release(v: &Value) -> Option<Release> {
    let version = v["tag_name"].as_str()?.trim_start_matches('v').to_string();
    parse_version(&version)?;
    let dmg = v["assets"].as_array().and_then(|assets| {
        assets.iter().find_map(|a| {
            let url = a["browser_download_url"].as_str()?;
            let sha256 = a["digest"].as_str()?.strip_prefix("sha256:")?.to_lowercase();
            let valid = url.starts_with(DOWNLOADS)
                && a["name"].as_str()?.ends_with("-universal.dmg")
                && a["state"].as_str() == Some("uploaded")
                && sha256.len() == 64;
            valid.then(|| Dmg {
                url: url.to_string(),
                size: a["size"].as_u64().unwrap_or(0),
                sha256,
            })
        })
    });
    Some(Release { version, dmg })
}

fn exec(cmd: &mut Command) -> Result<Output, String> {
    let name = cmd.get_program().to_string_lossy().into_owned();
    let out = cmd.stdin(Stdio::null()).output().map_err(|e| format!("{name} : {e}"))?;
    if out.status.success() {
        return Ok(out);
    }
    eprintln!(
        "[FreeBrush] Mise à jour, {name} : {}",
        String::from_utf8_lossy(&out.stderr).trim()
    );
    Err(format!("Un outil de macOS a échoué · {name}"))
}

fn latest() -> Result<Release, String> {
    let out = exec(Command::new("curl").args([
        "-fsSL",
        "--proto",
        "=https",
        "--max-time",
        "20",
        "-A",
        "FreeBrush",
        "-H",
        "Accept: application/vnd.github+json",
        API,
    ]))
    .map_err(|_| "Impossible de joindre GitHub. Vérifie ta connexion, puis réessaie.".to_string())?;
    serde_json::from_slice(&out.stdout)
        .ok()
        .and_then(|v| parse_release(&v))
        .ok_or_else(|| "Réponse de GitHub illisible. Réessaie plus tard.".to_string())
}

/// État pour la page « À propos » : version publiée, et s'il y a de quoi l'installer.
pub fn check(current: &str) -> Result<Value, String> {
    let r = latest()?;
    Ok(json!({
        "current": current,
        "latest": r.version,
        "available": is_newer(&r.version, current) && r.dmg.is_some(),
        "size": r.dmg.map(|d| d.size),
    }))
}

/// Télécharge et met en place la dernière version. L'app doit ensuite quitter :
/// un petit script attend sa fermeture, relance la nouvelle et fait le ménage.
#[cfg(target_os = "macos")]
pub fn install(current: &str, progress: impl Fn(&str, u64)) -> Result<(), String> {
    mac::install(current, progress)
}

#[cfg(not(target_os = "macos"))]
pub fn install(_current: &str, _progress: impl Fn(&str, u64)) -> Result<(), String> {
    Err("La mise à jour depuis l’app n’existe que sur Mac.".into())
}

#[cfg(target_os = "macos")]
mod mac {
    use super::*;
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::time::Duration;

    const BUNDLE_ID: &str = "com.freebrush.app";

    /// Dossier de travail, effacé à la sortie sauf si `keep` (le script de relance s'en charge).
    struct Staging {
        dir: PathBuf,
        keep: bool,
    }
    impl Drop for Staging {
        fn drop(&mut self) {
            if !self.keep {
                let _ = fs::remove_dir_all(&self.dir);
            }
        }
    }

    /// Image disque montée, éjectée quoi qu'il arrive.
    struct Mounted(PathBuf);
    impl Drop for Mounted {
        fn drop(&mut self) {
            let _ = exec(
                Command::new("/usr/bin/hdiutil")
                    .args(["detach", "-quiet", "-force"])
                    .arg(&self.0),
            );
        }
    }

    /// FreeBrush.app en cours d'exécution.
    fn current_app() -> Result<PathBuf, String> {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let app = exe
            .ancestors()
            .nth(3)
            .filter(|p| p.extension().is_some_and(|e| e == "app"))
            .ok_or("FreeBrush tourne depuis les sources : utilise « freebrush update » dans le Terminal.")?;
        // Lancée depuis le .dmg, ou déplacée par macOS dans un dossier en lecture seule.
        if app.starts_with("/Volumes") || app.to_string_lossy().contains("/AppTranslocation/") {
            return Err("Glisse d’abord FreeBrush dans le dossier Applications, puis relance-la.".into());
        }
        Ok(app.to_path_buf())
    }

    fn plist(app: &Path, key: &str) -> Result<String, String> {
        let out = exec(
            Command::new("/usr/libexec/PlistBuddy")
                .args(["-c", &format!("Print :{key}")])
                .arg(app.join("Contents/Info.plist")),
        )?;
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    }

    fn download(dmg: &Dmg, to: &Path, progress: &impl Fn(&str, u64)) -> Result<(), String> {
        let failed = || "Le téléchargement a échoué. Vérifie ta connexion, puis réessaie.".to_string();
        let mut child = Command::new("/usr/bin/curl")
            .args(["-fsSL", "--proto", "=https", "--connect-timeout", "20"])
            // Abandon si rien n'arrive pendant 30 s.
            .args(["--speed-limit", "1", "--speed-time", "30", "-A", "FreeBrush", "-o"])
            .arg(to)
            .arg(&dmg.url)
            .stdin(Stdio::null())
            .spawn()
            .map_err(|_| failed())?;
        let status = loop {
            if let Some(s) = child.try_wait().map_err(|_| failed())? {
                break s;
            }
            let got = fs::metadata(to).map(|m| m.len()).unwrap_or(0);
            progress("download", (got * 100 / dmg.size.max(1)).min(100));
            std::thread::sleep(Duration::from_millis(150));
        };
        if !status.success() {
            return Err(failed());
        }
        let out = exec(Command::new("/usr/bin/shasum").args(["-a", "256"]).arg(to))?;
        let sum = String::from_utf8_lossy(&out.stdout);
        if sum.split_whitespace().next() != Some(dmg.sha256.as_str()) {
            return Err("Le fichier téléchargé est abîmé : rien n’a été installé. Réessaie.".into());
        }
        Ok(())
    }

    /// La copie doit être intacte, être FreeBrush, à la version annoncée, et tourner sur ce macOS.
    fn verify(app: &Path, version: &str) -> Result<(), String> {
        let refused = |why: &str| Err(format!("{why} Rien n’a été installé."));
        if exec(
            Command::new("/usr/bin/codesign")
                .args(["--verify", "--deep", "--strict"])
                .arg(app),
        )
        .is_err()
        {
            return refused("La signature de la nouvelle version est invalide.");
        }
        if plist(app, "CFBundleIdentifier")? != BUNDLE_ID || plist(app, "CFBundleShortVersionString")? != version {
            return refused("Le .dmg publié ne contient pas la version annoncée.");
        }
        let min = plist(app, "LSMinimumSystemVersion").unwrap_or_default();
        let os = exec(Command::new("/usr/bin/sw_vers").arg("-productVersion"))?;
        if is_newer(&min, String::from_utf8_lossy(&os.stdout).trim()) {
            return refused(&format!("FreeBrush {version} demande macOS {min} ou plus récent."));
        }
        Ok(())
    }

    pub fn install(current: &str, progress: impl Fn(&str, u64)) -> Result<(), String> {
        let app = current_app()?;
        let release = latest()?;
        if !is_newer(&release.version, current) {
            return Err("FreeBrush est déjà à jour.".into());
        }
        let dmg = release
            .dmg
            .ok_or("Le .dmg de cette version n’est pas encore en ligne. Réessaie plus tard.")?;

        // À côté de l'app, donc sur le même disque : le remplacement est un simple renommage.
        // C'est aussi le test du droit d'écriture, avant de télécharger quoi que ce soit.
        let parent = app.parent().ok_or("Emplacement de FreeBrush inconnu.")?;
        let dir = parent.join(format!(".FreeBrush-maj-{}", std::process::id()));
        fs::create_dir(&dir).map_err(|e| {
            eprintln!("[FreeBrush] Mise à jour, {} : {e}", dir.display());
            format!(
                "Ce compte ne peut pas modifier le dossier de l’app · {}",
                parent.display()
            )
        })?;
        let mut staging = Staging { dir, keep: false };

        let file = staging.dir.join("FreeBrush.dmg");
        progress("download", 0);
        download(&dmg, &file, &progress)?;

        progress("install", 100);
        let fresh = staging.dir.join("FreeBrush.app");
        {
            let mount = staging.dir.join("dmg");
            fs::create_dir(&mount).map_err(|e| e.to_string())?;
            exec(
                Command::new("/usr/bin/hdiutil")
                    .args([
                        "attach",
                        "-quiet",
                        "-nobrowse",
                        "-readonly",
                        "-noautoopen",
                        "-mountpoint",
                    ])
                    .arg(&mount)
                    .arg(&file),
            )
            .map_err(|_| "Impossible d’ouvrir le .dmg téléchargé. Réessaie.".to_string())?;
            let mounted = Mounted(mount);
            exec(
                Command::new("/usr/bin/ditto")
                    .arg(mounted.0.join("FreeBrush.app"))
                    .arg(&fresh),
            )
            .map_err(|_| "Impossible de copier la nouvelle version. Réessaie.".to_string())?;
        }
        verify(&fresh, &release.version)?;

        // Remplacement : l'ancienne app est mise de côté, et revient si la nouvelle ne passe pas.
        let old = staging.dir.join("ancienne.app");
        let blocked = |e: std::io::Error| {
            eprintln!("[FreeBrush] Mise à jour, remplacement : {e}");
            "macOS a refusé de remplacer FreeBrush. Autorise-la dans Réglages Système → Confidentialité et sécurité → Gestion des apps, puis réessaie."
                .to_string()
        };
        fs::rename(&app, &old).map_err(blocked)?;
        if let Err(e) = fs::rename(&fresh, &app) {
            if fs::rename(&old, &app).is_err() {
                staging.keep = true; // surtout ne pas effacer la seule copie restante
            }
            return Err(blocked(e));
        }
        staging.keep = true;

        // Une seule instance à la fois : on attend la fermeture de celle-ci (10 s au plus).
        let relaunch = Command::new("/bin/sh")
            .args([
                "-c",
                r#"n=0; while kill -0 "$1" 2>/dev/null && [ $n -lt 50 ]; do sleep 0.2; n=$((n+1)); done; open "$2"; rm -rf "$3""#,
                "freebrush-maj",
            ])
            .arg(std::process::id().to_string())
            .arg(&app)
            .arg(&staging.dir)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
        if relaunch.is_err() {
            staging.keep = false;
            return Err("La nouvelle version est installée : quitte FreeBrush puis rouvre-la.".into());
        }
        progress("restart", 100);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compare_les_versions() {
        assert!(is_newer("v1.10.0", "1.9.3"));
        assert!(is_newer("2", "1.9.3"));
        assert!(!is_newer("1.7.1", "1.7.1"));
        assert!(!is_newer("1.7.0", "1.7.1"));
        assert!(!is_newer("12.0", "12.0.0"));
        assert!(!is_newer("n'importe quoi", "1.0.0"));
        assert!(!is_newer("1.2.3.4", "1.0.0"));
    }

    fn release(name: &str, url: &str, digest: Value) -> Release {
        parse_release(&json!({
            "tag_name": "v1.8.0",
            "assets": [{ "name": name, "state": "uploaded", "size": 42, "browser_download_url": url, "digest": digest }],
        }))
        .unwrap()
    }

    #[test]
    fn choisit_le_dmg_universel_du_depot() {
        let sha = "ab".repeat(32);
        let digest = json!(format!("sha256:{sha}"));
        let url = format!("{DOWNLOADS}v1.8.0/FreeBrush-1.8.0-universal.dmg");
        let ok = release("FreeBrush-1.8.0-universal.dmg", &url, digest.clone());
        assert_eq!(ok.version, "1.8.0");
        assert_eq!(
            ok.dmg,
            Some(Dmg {
                url: url.clone(),
                size: 42,
                sha256: sha
            })
        );
        // Autre architecture, autre origine, empreinte absente : rien à installer.
        assert_eq!(release("FreeBrush-1.8.0-arm64.dmg", &url, digest.clone()).dmg, None);
        assert_eq!(
            release("a-universal.dmg", "https://example.com/a-universal.dmg", digest).dmg,
            None
        );
        assert_eq!(release("FreeBrush-1.8.0-universal.dmg", &url, Value::Null).dmg, None);
    }

    #[test]
    fn refuse_une_reponse_inattendue() {
        assert_eq!(parse_release(&json!({ "message": "rate limit" })), None);
        assert_eq!(parse_release(&json!({ "tag_name": "nightly" })), None);
    }
}
