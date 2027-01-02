// FreeBrush : cœur de l'app en Rust (Tauri). Il remplace le processus principal
// d'Electron : réglages, raccourci global, barre de menus, fenêtre de dessin
// transparente, fenêtre de réglages, suivi des fenêtres du mode sticky.
// Les pages (overlay et réglages) restent en HTML/JS dans ../src et parlent à ce
// cœur par src/shared/bridge.js, qui garde l'interface de l'ancien preload.
// Sur macOS, le cœur lit aussi le stylet des tablettes graphiques (pression, gomme).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(target_os = "macos")]
mod ax;
mod follow;
mod i18n;
mod icons;
#[cfg(target_os = "macos")]
mod macos;
mod pages;
mod settings;
mod update;

use serde::Serialize;
use serde_json::{json, Map, Value};
use settings::Settings;
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::TrayIconBuilder;
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, RunEvent, Theme, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

const OVERLAY: &str = "overlay";
const SETTINGS: &str = "settings";
const TRAY: &str = "tray";

// ---------------------------------------------------------------------------
// État
// ---------------------------------------------------------------------------
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Mode {
    Off,
    Draw,
    Persist,
}

/// Fenêtre d'une autre app, en points de l'écran (mode sticky).
#[derive(Clone, Serialize, PartialEq, Debug)]
pub struct WinInfo {
    pub id: u32,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub app: String,
    pub title: String,
    /// Identifiant de l'app (« com.apple.Safari »).
    pub bundle: String,
    pub pid: i32,
}

struct Inner {
    data_dir: PathBuf,
    settings: Settings,
    mode: Mode,
    /// Mode souris : en mode dessin, les clics traversent l'overlay.
    mouse_mode: bool,
    stroke_count: u64,
    /// Dessins accrochés à une fenêtre (mode sticky).
    pinned_count: u64,
    /// Écran couvert par l'overlay : origine et échelle (points).
    overlay_screen: Option<(f64, f64, f64)>,
    overlay_ready: bool,
    /// Entrée en mode dessin demandée avant que la page de l'overlay soit prête.
    pending_enter: Option<Value>,
    pending_section: Option<String>,
    registered: Option<String>,
    windows: Vec<WinInfo>,
    /// Générations des fils d'arrière-plan : un fil s'arrête dès que la sienne change.
    watch_gen: u64,
    watching: bool,
    pointer_gen: u64,
    track_gen: u64,
    scroll_gen: u64,
    /// Le calque laisse passer la molette en ce moment.
    scrolling: bool,
    /// Dessins accrochés au contenu des apps : le fil qui les suit tourne.
    following: bool,
    /// Pages qui ont reçu des dessins : (navigateur, adresse), à nettoyer en quittant.
    pages: HashSet<(String, String)>,
    tablet: TabletState,
}

/// Tablette graphique : ce qu'on en sait, et le dernier échantillon envoyé à l'overlay.
#[derive(Default)]
struct TabletState {
    /// Un stylet a été vu depuis le lancement.
    seen: bool,
    /// Bout du stylet près de la tablette : `Some(true)` pour la gomme.
    near: Option<bool>,
    last_pressure: f64,
}

struct AppState(Mutex<Inner>);

fn state(app: &AppHandle) -> MutexGuard<'_, Inner> {
    app.state::<AppState>()
        .inner()
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

fn settings_value(app: &AppHandle) -> Value {
    Value::Object(state(app).settings.clone())
}

fn platform() -> &'static str {
    match std::env::consts::OS {
        "macos" => "darwin",
        "windows" => "win32",
        other => other,
    }
}

/// La langue arrive avec la page : elle s'affiche traduite du premier coup.
fn init_script(app: &AppHandle) -> String {
    format!(
        "window.__FREEBRUSH_PLATFORM__ = {:?}; window.__FREEBRUSH_I18N__ = {};",
        platform(),
        i18n::payload(&state(app).settings)
    )
}

fn lang(app: &AppHandle) -> &'static str {
    i18n::lang(&state(app).settings)
}

// ---------------------------------------------------------------------------
// Raccourci global
// ---------------------------------------------------------------------------
/// Accélérateur au format d'Electron (« Control+Shift+D ») vers celui de Tauri.
fn hotkey_of(accel: &str) -> String {
    accel
        .split('+')
        .map(|k| match k {
            "Option" => "Alt".to_string(),
            "Return" => "Enter".to_string(),
            "Plus" => "Equal".to_string(),
            k if k.starts_with("num") && k.len() == 4 => format!("Numpad{}", &k[3..]),
            k => k.to_string(),
        })
        .collect::<Vec<_>>()
        .join("+")
}

fn register_shortcut(app: &AppHandle, accel: &str) -> bool {
    let gs = app.global_shortcut();
    let old = state(app).registered.take();
    if let Some(old) = old {
        let _ = gs.unregister(hotkey_of(&old).as_str());
    }
    if accel.is_empty() {
        return true;
    }
    match gs.register(hotkey_of(accel).as_str()) {
        Ok(()) => {
            state(app).registered = Some(accel.to_string());
            true
        }
        Err(_) => false,
    }
}

fn pretty_shortcut(accel: &str) -> String {
    if accel.is_empty() {
        return "—".into();
    }
    let mac = cfg!(target_os = "macos");
    accel
        .split('+')
        .map(|k| {
            let m = if mac {
                match k {
                    "Control" => "⌃",
                    "Alt" | "Option" => "⌥",
                    "Shift" => "⇧",
                    "Command" | "CommandOrControl" | "Super" => "⌘",
                    _ => k,
                }
            } else {
                match k {
                    "Control" | "CommandOrControl" => "Ctrl+",
                    "Alt" => "Alt+",
                    "Shift" => "Maj+",
                    "Super" => "Win+",
                    _ => k,
                }
            };
            m.to_string()
        })
        .collect()
}

// ---------------------------------------------------------------------------
// Overlay de dessin
// ---------------------------------------------------------------------------
fn overlay(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(OVERLAY)
}

fn ensure_overlay(app: &AppHandle) -> Option<WebviewWindow> {
    if let Some(w) = overlay(app) {
        return Some(w);
    }
    state(app).overlay_ready = false;
    let builder = WebviewWindowBuilder::new(app, OVERLAY, WebviewUrl::App("overlay/index.html".into()))
        .title("FreeBrush")
        .visible(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        // Mode souris : le premier clic sur la barre d'outils compte, même fenêtre inactive.
        .accept_first_mouse(true)
        // Les fichiers lâchés sur la toile arrivent à la page (événement « drop »), pas au cœur.
        .disable_drag_drop_handler()
        .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
        .initialization_script(init_script(app));
    match builder.build() {
        Ok(w) => {
            #[cfg(target_os = "macos")]
            if let Ok(ns) = w.ns_window() {
                macos::float_overlay(ns);
            }
            Some(w)
        }
        Err(err) => {
            eprintln!("[FreeBrush] Fenêtre de dessin impossible à créer : {err}");
            None
        }
    }
}

/// Écran sous le pointeur : (origine x, origine y, largeur, hauteur, échelle, marge haute, marge basse), en points.
fn screen_under_cursor(app: &AppHandle) -> Option<(f64, f64, f64, f64, f64, f64, f64)> {
    // macOS : NSScreen, juste partout (tao se trompe sur certains Mac, voir macos.rs).
    #[cfg(target_os = "macos")]
    if let Some(s) = macos::screen_under_mouse(app) {
        return Some((s.x, s.y, s.w, s.h, s.scale, s.top, s.bottom));
    }
    let cursor = app.cursor_position().ok();
    let monitor = cursor
        .and_then(|c| app.monitor_from_point(c.x, c.y).ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten())?;
    let s = monitor.scale_factor();
    let (p, z, wa) = (monitor.position(), monitor.size(), monitor.work_area());
    let (x, y, w, h) = (p.x as f64 / s, p.y as f64 / s, z.width as f64 / s, z.height as f64 / s);
    // Marges pour que la barre d'outils ne passe pas sous le Dock / la barre de menus.
    let top = ((wa.position.y - p.y) as f64 / s).max(0.0);
    let bottom = (((p.y + z.height as i32) - (wa.position.y + wa.size.height as i32)) as f64 / s).max(0.0);
    Some((x, y, w, h, s, top, bottom))
}

fn send_overlay(app: &AppHandle, event: &str, payload: Value) {
    let _ = app.emit_to(OVERLAY, event, payload);
}

// opts.tool : outil à sélectionner en entrant (ex. 'text' pour `freebrush write`).
fn enter_draw(app: &AppHandle, opts: Value) {
    let Some(ov) = ensure_overlay(app) else { return };
    {
        let mut st = state(app);
        if !st.overlay_ready {
            st.pending_enter = Some(opts);
            return;
        }
    }
    let Some((x, y, w, h, scale, top, bottom)) = screen_under_cursor(app) else {
        return;
    };
    let (clear, settings) = {
        let mut st = state(app);
        let clear = st.overlay_screen.map(|(ox, oy, _)| (ox, oy) != (x, y)).unwrap_or(false) && st.stroke_count > 0;
        st.overlay_screen = Some((x, y, scale));
        st.mouse_mode = false;
        st.mode = Mode::Draw;
        (clear, Value::Object(st.settings.clone()))
    };
    if clear {
        send_overlay(app, "overlay:clear", Value::Null);
    }
    let _ = ov.set_position(LogicalPosition::new(x, y));
    let _ = ov.set_size(LogicalSize::new(w, h));
    // Et on recale la fenêtre directement dans AppKit, au point près.
    #[cfg(target_os = "macos")]
    if let (Some(s), Ok(ns)) = (macos::screen_under_mouse(app), ov.ns_window()) {
        if (s.x, s.y) == (x, y) {
            macos::cover_screen(app, ns, s.frame);
        }
    }
    let _ = ov.set_ignore_cursor_events(false);
    send_overlay(
        app,
        "overlay:mode",
        json!({ "mode": "draw", "settings": settings, "insets": { "top": top, "bottom": bottom }, "opts": opts }),
    );
    update_window_watch(app);
    send_windows(app);
    let _ = ov.show();
    let _ = ov.set_focus();
    update_menus(app);
}

fn exit_draw(app: &AppHandle) {
    let Some(ov) = overlay(app) else { return };
    let (keep, settings, keep_loose) = {
        let mut st = state(app);
        if st.mode != Mode::Draw {
            return;
        }
        st.mouse_mode = false;
        let keep_loose = settings::bool_of(&st.settings, "keepDrawings");
        let keep = (keep_loose && st.stroke_count > 0) || st.pinned_count > 0;
        st.mode = if keep { Mode::Persist } else { Mode::Off };
        (keep, Value::Object(st.settings.clone()), keep_loose)
    };
    if keep {
        // Les dessins restent affichés, mais les clics traversent l'overlay. Les dessins
        // accrochés (sticky) restent toujours ; les autres seulement avec « Garder les dessins ».
        let _ = ov.set_ignore_cursor_events(true);
        send_overlay(
            app,
            "overlay:mode",
            json!({ "mode": "persist", "settings": settings, "insets": null, "opts": { "keepLoose": keep_loose } }),
        );
    } else {
        send_overlay(app, "overlay:mode", json!({ "mode": "off", "settings": settings }));
        let _ = ov.hide();
    }
    update_window_watch(app);
    update_menus(app);
}

fn clear_drawings(app: &AppHandle) {
    let Some(ov) = overlay(app) else { return };
    send_overlay(app, "overlay:clear", Value::Null);
    let hide = {
        let mut st = state(app);
        st.pinned_count = 0;
        if st.mode == Mode::Persist {
            st.mode = Mode::Off;
            Some(Value::Object(st.settings.clone()))
        } else {
            None
        }
    };
    if let Some(settings) = hide {
        send_overlay(app, "overlay:mode", json!({ "mode": "off", "settings": settings }));
        let _ = ov.hide();
    }
    update_window_watch(app);
    update_menus(app);
}

fn toggle_draw(app: &AppHandle) {
    let (mode, mouse) = {
        let st = state(app);
        (st.mode, st.mouse_mode)
    };
    // En mode souris, le raccourci reprend le dessin plutôt que de le quitter.
    match (mode, mouse) {
        (Mode::Draw, true) => resume_drawing(app),
        (Mode::Draw, false) => exit_draw(app),
        _ => enter_draw(app, json!({})),
    }
}

fn resume_drawing(app: &AppHandle) {
    let ok = {
        let st = state(app);
        st.mode == Mode::Draw && st.mouse_mode
    };
    if ok {
        send_overlay(app, "overlay:resume", Value::Null);
    }
}

fn start_writing(app: &AppHandle) {
    enter_draw(app, json!({ "tool": "text" }));
}

// Mode souris : les clics et la frappe vont aux autres apps ; seule la barre d'outils
// reste cliquable. Electron transmettait le survol à la page ; ici, un petit fil suit
// le pointeur et l'envoie à l'overlay, qui reprend les clics dès qu'il passe sur une barre.
fn set_mouse_mode(app: &AppHandle, on: bool) {
    let Some(ov) = overlay(app) else { return };
    let gen = {
        let mut st = state(app);
        if st.mode != Mode::Draw {
            return;
        }
        st.mouse_mode = on;
        st.pointer_gen += 1;
        st.pointer_gen
    };
    let _ = ov.set_ignore_cursor_events(on);
    if on {
        spawn_pointer_watch(app.clone(), gen);
    } else {
        let _ = ov.set_focus(); // les raccourcis du mode dessin répondent de nouveau
    }
    update_menus(app);
}

fn spawn_pointer_watch(app: AppHandle, gen: u64) {
    std::thread::spawn(move || {
        let mut last = (f64::NAN, f64::NAN);
        loop {
            std::thread::sleep(Duration::from_millis(30));
            let screen = {
                let st = state(&app);
                if st.pointer_gen != gen || st.mode != Mode::Draw || !st.mouse_mode {
                    return;
                }
                st.overlay_screen
            };
            let Some((ox, oy, scale)) = screen else { continue };
            // macOS : pointeur lu en points, comme l'origine de l'overlay.
            #[cfg(target_os = "macos")]
            let pos = macos::mouse_location();
            #[cfg(not(target_os = "macos"))]
            let pos = app.cursor_position().ok().map(|c| (c.x / scale, c.y / scale));
            let Some((cx, cy)) = pos else { continue };
            let _ = scale;
            let p = (cx - ox, cy - oy);
            if p != last {
                last = p;
                send_overlay(&app, "overlay:pointer", json!({ "x": p.0, "y": p.1 }));
            }
        }
    });
}

// ---------------------------------------------------------------------------
// Mode sticky : fenêtres visibles et suivi du défilement (macOS)
// ---------------------------------------------------------------------------
fn want_window_watch(app: &AppHandle) -> bool {
    if !cfg!(target_os = "macos") || overlay(app).is_none() {
        return false;
    }
    let st = state(app);
    st.mode != Mode::Off && (settings::bool_of(&st.settings, "sticky") || st.pinned_count > 0)
}

fn update_window_watch(app: &AppHandle) {
    let want = want_window_watch(app);
    let mut st = state(app);
    if want == st.watching {
        return;
    }
    st.watching = want;
    st.watch_gen += 1;
    #[cfg(target_os = "macos")]
    if want {
        let gen = st.watch_gen;
        let app = app.clone();
        std::thread::spawn(move || {
            let mut reported = false;
            loop {
                let list = macos::window_list();
                {
                    let mut st = state(&app);
                    if st.watch_gen != gen {
                        return;
                    }
                    if st.windows == list {
                        drop(st);
                        std::thread::sleep(Duration::from_millis(50));
                        continue;
                    }
                    st.windows = list;
                }
                if !reported {
                    reported = true;
                    println!(
                        "[FreeBrush] Sticky : {} fenêtre(s) suivie(s).",
                        state(&app).windows.len()
                    );
                }
                send_windows(&app);
                std::thread::sleep(Duration::from_millis(50));
            }
        });
    }
}

// Fenêtres en coordonnées de l'overlay (qui couvre l'écran du dessin) ; sx, sy : la même
// position en coordonnées de l'écran, celles des navigateurs.
fn windows_value(app: &AppHandle) -> Option<Value> {
    let st = state(app);
    let (ox, oy, _) = st.overlay_screen?;
    Some(Value::Array(
        st.windows
            .iter()
            .map(|w| {
                json!({
                    "id": w.id, "x": w.x - ox, "y": w.y - oy, "w": w.w, "h": w.h, "sx": w.x, "sy": w.y,
                    "app": w.app, "title": w.title, "bundle": w.bundle,
                    "browser": pages::Browser::of(&w.bundle),
                })
            })
            .collect(),
    ))
}

fn send_windows(app: &AppHandle) {
    if let Some(list) = windows_value(app) {
        send_overlay(app, "overlay:windows", list);
    }
}

/// Fenêtre sous un point de l'overlay, telle que macOS la donnerait à un clic, avec la
/// liste des fenêtres du même instant.
#[tauri::command]
async fn sticky_hit(app: AppHandle, x: f64, y: f64) -> Option<Value> {
    #[cfg(target_os = "macos")]
    {
        let (ox, oy, _) = state(&app).overlay_screen?;
        let ns = overlay(&app)
            .and_then(|w| w.ns_window().ok())
            .map(|p| p as usize)
            .unwrap_or(0);
        let (tx, rx) = std::sync::mpsc::channel();
        app.run_on_main_thread(move || {
            let _ = tx.send(macos::window_at(x + ox, y + oy, ns as *mut std::ffi::c_void));
        })
        .ok()?;
        let id = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_millis(500)).ok())
            .await
            .ok()
            .flatten()?;
        state(&app).windows = macos::window_list();
        let windows = windows_value(&app)?;
        Some(json!({ "id": id, "desktop": macos::is_backdrop(id), "windows": windows }))
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, x, y);
        None
    }
}

#[tauri::command]
fn screen_access(ask: bool) -> bool {
    #[cfg(target_os = "macos")]
    return macos::screen_access(ask);
    #[cfg(not(target_os = "macos"))]
    {
        let _ = ask;
        false
    }
}

/// Molette en mode dessin (sticky) : l'app dessous se comporte comme la toile. Les clics et
/// la molette traversent le calque le temps qu'elle défile, et ce que macOS garde quand même
/// pour lui (`dx`, `dy` : le premier cran d'une souris, un geste de trackpad entier) est rendu
/// à l'app. Le calque reprend la main dès que le pointeur bouge ou que le défilement s'arrête.
#[tauri::command]
fn overlay_scroll(app: AppHandle, dx: f64, dy: f64) {
    #[cfg(target_os = "macos")]
    {
        const SETTLE_MS: u64 = 160;
        let Some(ov) = overlay(&app) else { return };
        let trusted = ax::trusted(false);
        // Ce qui revient au calque est rendu à l'app : pas besoin de le laisser longtemps absent.
        let idle = if trusted { 300 } else { 900 };
        let gen = {
            let mut st = state(&app);
            if st.mode != Mode::Draw || st.mouse_mode {
                return;
            }
            if trusted {
                println!("TR {} calque {dy}", macos::now_ms() % 1000000);
                macos::add_scroll(dx, dy);
            }
            SCROLL_ASKED.store(macos::now_ms(), Ordering::Relaxed);
            if st.scrolling {
                return;
            }
            st.scrolling = true;
            st.scroll_gen += 1;
            st.scroll_gen
        };
        let _ = ov.set_ignore_cursor_events(true);
        std::thread::spawn(move || {
            let mut at = macos::mouse_location();
            let mut seen = 0;
            // Le temps que macOS sache que le calque laisse passer la molette.
            std::thread::sleep(Duration::from_millis(30));
            loop {
                {
                    let mut st = state(&app);
                    // Un autre mode, une demande plus récente : à eux de décider.
                    if st.scroll_gen != gen {
                        return;
                    }
                    if st.mode != Mode::Draw || st.mouse_mode {
                        st.scrolling = false;
                        macos::drop_scroll();
                        drop(st);
                        macos::end_scroll();
                        return;
                    }
                }
                macos::flush_scroll();
                let last = macos::last_scroll().max(SCROLL_ASKED.load(Ordering::Relaxed));
                if last != seen {
                    seen = last;
                    at = macos::mouse_location();
                }
                let quiet = macos::now_ms().saturating_sub(last);
                let moved = match (at, macos::mouse_location()) {
                    (Some(a), Some(b)) => (a.0 - b.0).hypot(a.1 - b.1) > 5.0,
                    _ => false,
                };
                if quiet > idle || (moved && quiet > SETTLE_MS) {
                    break;
                }
                std::thread::sleep(Duration::from_millis(8));
            }
            macos::end_scroll();
            state(&app).scrolling = false;
            let _ = ov.set_ignore_cursor_events(false);
            send_overlay(&app, "overlay:scrolled", Value::Null);
        });
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, dx, dy);
}

#[cfg(target_os = "macos")]
static SCROLL_ASKED: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

// ---------------------------------------------------------------------------
// Mode sticky dans n'importe quelle app : le dessin suit son contenu (voir follow.rs)
// ---------------------------------------------------------------------------
/// Accord Accessibilité ; `ask` : macOS pose la question.
#[tauri::command]
fn follow_access(ask: bool) -> bool {
    #[cfg(target_os = "macos")]
    return ax::trusted(ask);
    #[cfg(not(target_os = "macos"))]
    {
        let _ = ask;
        false
    }
}

#[cfg(target_os = "macos")]
fn window_by_id(app: &AppHandle, wid: u32) -> Option<WinInfo> {
    state(app).windows.iter().find(|w| w.id == wid).cloned()
}

/// Prévient une app qu'on va suivre son contenu (Chrome met un moment à le décrire).
#[tauri::command]
async fn follow_wake(app: AppHandle, wid: u32) {
    #[cfg(target_os = "macos")]
    if let Some(win) = window_by_id(&app, wid) {
        let _ = tauri::async_runtime::spawn_blocking(move || follow::wake(&win)).await;
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, wid);
}

/// Accroche un dessin à ce qui est sous son centre (x, y, en points du calque). Faux : rien
/// n'y défile, il suit seulement la fenêtre.
#[tauri::command]
async fn follow_add(app: AppHandle, id: u64, rev: u64, wid: u32, x: f64, y: f64) -> bool {
    #[cfg(target_os = "macos")]
    {
        let Some((ox, oy, _)) = state(&app).overlay_screen else { return false };
        let Some(win) = window_by_id(&app, wid) else { return false };
        macos::KEEP_SCROLLS.store(true, Ordering::Relaxed);
        let ok = tauri::async_runtime::spawn_blocking(move || follow::anchor(id, rev, win, x + ox, y + oy))
            .await
            .unwrap_or(false);
        if ok {
            spawn_follow(&app);
        }
        ok
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, id, rev, wid, x, y);
        false
    }
}

#[tauri::command]
async fn follow_drop(ids: Vec<u64>) {
    #[cfg(target_os = "macos")]
    let _ = tauri::async_runtime::spawn_blocking(move || follow::forget(&ids)).await;
    #[cfg(not(target_os = "macos"))]
    let _ = ids;
}

/// Relit la position du contenu : 120 fois par seconde pendant un défilement, 25 au repos.
#[cfg(target_os = "macos")]
fn spawn_follow(app: &AppHandle) {
    {
        let mut st = state(app);
        if st.following {
            return;
        }
        st.following = true;
    }
    macos::KEEP_SCROLLS.store(true, Ordering::Relaxed);
    let app = app.clone();
    std::thread::spawn(move || {
        let mut pages = follow::PageCache::new();
        let mut last_move = 0;
        loop {
            let windows = {
                let mut st = state(&app);
                if follow::empty() {
                    st.following = false;
                    macos::KEEP_SCROLLS.store(false, Ordering::Relaxed);
                    return;
                }
                if st.mode == Mode::Off {
                    Vec::new()
                } else {
                    st.windows.clone()
                }
            };
            let t0 = macos::now_ms();
            let (moves, busy) = follow::tick(&windows, &mut pages);
            let now = macos::now_ms();
            if now - t0 > 30 || !moves.is_empty() { println!("TR {} tick {} ms {:?}", now % 1000000, now - t0, moves.iter().map(|m| m.y).collect::<Vec<_>>()); }
            if !moves.is_empty() {
                last_move = now;
                send_overlay(&app, "follow:moves", json!(moves));
            }
            let fast = busy || now.saturating_sub(macos::last_scroll().max(last_move)) < 600;
            std::thread::sleep(Duration::from_millis(if fast { 8 } else { 40 }));
        }
    });
}

// ---------------------------------------------------------------------------
// Mode sticky dans un navigateur : le dessin entre dans la page (voir pages.rs)
// ---------------------------------------------------------------------------
#[tauri::command]
async fn page_access(bundle: String, ask: bool) -> &'static str {
    #[cfg(target_os = "macos")]
    {
        if pages::Browser::of(&bundle).is_none() {
            return "gone";
        }
        return tauri::async_runtime::spawn_blocking(move || macos::automation_access(&bundle, ask))
            .await
            .unwrap_or("gone");
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (bundle, ask);
        "gone"
    }
}

/// Script sans réponse, assez rapide pour suivre une molette.
#[tauri::command]
async fn page_send(bundle: String, index: u32, js: String) {
    #[cfg(target_os = "macos")]
    if let Some(b) = pages::Browser::of(&bundle) {
        let status = macos::send_script(&bundle, b.chromium, index, &js);
        if status != 0 {
            eprintln!("[FreeBrush] Sticky : molette non transmise à {bundle} ({status}).");
        }
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (bundle, index, js);
}

#[tauri::command]
async fn page_run(app: AppHandle, bundle: String, frame: [f64; 4], js: String, strict: bool) -> Value {
    let name = bundle.clone();
    let res = tauri::async_runtime::spawn_blocking(move || pages::run(&bundle, frame, &js, strict))
        .await
        .unwrap_or_else(|e| pages::error("other", &e.to_string()));
    let filled = res["items"].as_array().is_some_and(|i| !i.is_empty());
    if let (true, Some(key)) = (filled, res["key"].as_str()) {
        state(&app).pages.insert((name, key.to_string()));
    }
    res
}

/// Retire les dessins de toutes les pages qui en ont reçu, même dans un onglet caché.
#[tauri::command]
async fn page_clear(app: AppHandle) {
    let pages = std::mem::take(&mut state(&app).pages);
    let _ = tauri::async_runtime::spawn_blocking(move || pages::clear(&pages)).await;
}

/// Suit le défilement d'une fenêtre : toutes les 70 ms, une image réduite à 32 colonnes
/// en niveaux de gris part vers l'overlay, qui la compare à la précédente.
#[tauri::command]
fn sticky_track(app: AppHandle, wid: Option<u32>) -> bool {
    let gen = {
        let mut st = state(&app);
        st.track_gen += 1;
        st.track_gen
    };
    let Some(wid) = wid else { return true };
    #[cfg(target_os = "macos")]
    {
        if macos::capture_luma(wid, 32).is_none() {
            eprintln!(
                "[FreeBrush] Capture de la fenêtre {wid} indisponible (autorisation « Enregistrement de l’écran » ?)."
            );
            return false;
        }
        std::thread::spawn(move || {
            use base64::Engine;
            loop {
                if state(&app).track_gen != gen {
                    return;
                }
                if let Some((rows, luma)) = macos::capture_luma(wid, 32) {
                    let b64 = base64::engine::general_purpose::STANDARD.encode(luma);
                    send_overlay(
                        &app,
                        "sticky:frame",
                        json!({ "wid": wid, "rows": rows, "cols": 32, "luma": b64 }),
                    );
                }
                std::thread::sleep(Duration::from_millis(70));
            }
        });
        true
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (gen, wid);
        false
    }
}

// ---------------------------------------------------------------------------
// Tablette graphique
// ---------------------------------------------------------------------------
fn tablet_status_value(t: &TabletState) -> Value {
    json!({
        "seen": t.seen,
        "near": t.near.is_some(),
        "eraser": t.near == Some(true),
    })
}

/// Échantillon du stylet (macOS) : la pression part vers l'overlay pendant le dessin,
/// l'approche du stylet (pointe ou gomme) aussi, et la fenêtre de réglages est prévenue
/// quand une tablette apparaît.
#[cfg(target_os = "macos")]
fn on_tablet(app: &AppHandle, ev: macos::TabletEvent) {
    let (drawing, first, status) = {
        let mut st = state(app);
        let first = !st.tablet.seen;
        st.tablet.seen = true;
        let drawing = st.mode == Mode::Draw && !st.mouse_mode;
        let mut status = None;
        match ev {
            macos::TabletEvent::Point { pressure, .. } => {
                // Le stylet au repos envoie des zéros en rafale : seuls les changements comptent.
                if (pressure - st.tablet.last_pressure).abs() < 0.002 {
                    return;
                }
                st.tablet.last_pressure = pressure;
            }
            macos::TabletEvent::Proximity { entering, eraser } => {
                st.tablet.near = entering.then_some(eraser);
                st.tablet.last_pressure = 0.0;
                status = Some(tablet_status_value(&st.tablet));
            }
        }
        if first {
            status = Some(tablet_status_value(&st.tablet));
        }
        (drawing, first, status)
    };
    if first {
        println!("[FreeBrush] Tablette graphique détectée.");
    }
    if let Some(status) = status {
        let _ = app.emit("tablet:status", status);
    }
    if !drawing {
        return;
    }
    let payload = match ev {
        macos::TabletEvent::Point {
            pressure,
            tilt_x,
            tilt_y,
        } => {
            json!({ "kind": "point", "pressure": pressure, "tiltX": tilt_x, "tiltY": tilt_y })
        }
        macos::TabletEvent::Proximity { entering, eraser } => {
            json!({ "kind": "proximity", "entering": entering, "eraser": eraser })
        }
    };
    send_overlay(app, "tablet:sample", payload);
}

/// Pipette : la loupe de macOS, qui rend « #rrggbb » ou null (Échap, système trop ancien).
#[tauri::command]
async fn pick_color(app: AppHandle) -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        let (tx, rx) = std::sync::mpsc::channel();
        let ns = overlay(&app)
            .and_then(|w| w.ns_window().ok())
            .map(|p| p as usize)
            .unwrap_or(0);
        let ok = app.run_on_main_thread(move || {
            macos::set_overlay_level(ns as *mut std::ffi::c_void, true);
            macos::pick_color(move |c| {
                macos::set_overlay_level(ns as *mut std::ffi::c_void, false);
                let _ = tx.send(c.map(|(r, g, b)| format!("#{r:02x}{g:02x}{b:02x}")));
            });
        });
        if ok.is_err() {
            return None;
        }
        // La loupe reste ouverte tant qu'on n'a pas cliqué : on attend sans bloquer l'app.
        return tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten())
            .await
            .ok()
            .flatten();
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        None
    }
}

/// Choix d'une image : la fenêtre de macOS s'ouvrirait sous l'overlay. Il passe derrière le
/// temps du choix, comme pour la pipette.
#[tauri::command]
fn overlay_behind(app: AppHandle, on: bool) {
    #[cfg(target_os = "macos")]
    {
        let ns = overlay(&app)
            .and_then(|w| w.ns_window().ok())
            .map(|p| p as usize)
            .unwrap_or(0);
        let _ = app.run_on_main_thread(move || macos::set_overlay_level(ns as *mut std::ffi::c_void, on));
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, on);
}

#[tauri::command]
fn tablet_status(app: AppHandle) -> Value {
    tablet_status_value(&state(&app).tablet)
}

// ---------------------------------------------------------------------------
// Fenêtre de réglages
// ---------------------------------------------------------------------------
fn set_dock(app: &AppHandle, visible: bool) {
    #[cfg(target_os = "macos")]
    {
        let policy = if visible {
            tauri::ActivationPolicy::Regular
        } else {
            tauri::ActivationPolicy::Accessory
        };
        let _ = app.set_activation_policy(policy);
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, visible);
}

fn open_settings(app: &AppHandle, section: Option<&str>) {
    if let Some(win) = app.get_webview_window(SETTINGS) {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
        if let Some(s) = section {
            let _ = app.emit_to(SETTINGS, "settings:section", s);
        }
        return;
    }
    {
        let mut st = state(app);
        st.pending_section = section.map(str::to_string);
    }
    // Comme Handy : l'app ne s'affiche dans le Dock que tant que les réglages sont ouverts.
    set_dock(app, true);
    let dark = settings::str_of(&state(app).settings, "theme") == "dark";
    let bg = if dark {
        (0x2c, 0x2b, 0x29, 0xff)
    } else {
        (0xfb, 0xfb, 0xfb, 0xff)
    };
    #[allow(unused_mut)]
    let mut builder = WebviewWindowBuilder::new(app, SETTINGS, WebviewUrl::App("settings/index.html".into()))
        .title("FreeBrush")
        .inner_size(780.0, 580.0)
        .min_inner_size(660.0, 480.0)
        .center()
        .visible(false)
        .background_color(tauri::window::Color(bg.0, bg.1, bg.2, bg.3))
        .initialization_script(init_script(app));
    #[cfg(target_os = "macos")]
    {
        builder = builder
            .title_bar_style(tauri::TitleBarStyle::Overlay)
            .hidden_title(true)
            .traffic_light_position(LogicalPosition::new(18.0, 18.0));
    }
    match builder.build() {
        Ok(win) => {
            // Filet de sécurité : la fenêtre s'affiche même si la page tarde à répondre.
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(1500));
                let _ = win.show();
            });
        }
        Err(err) => eprintln!("[FreeBrush] Réglages impossibles à ouvrir : {err}"),
    }
}

// ---------------------------------------------------------------------------
// Barre de menus (tray) et menu de l'app
// ---------------------------------------------------------------------------
fn item(
    app: &AppHandle,
    id: &str,
    text: &str,
    enabled: bool,
    accel: Option<&str>,
) -> tauri::Result<MenuItem<tauri::Wry>> {
    MenuItem::with_id(app, id, i18n::tr(lang(app), text), enabled, accel)
}

fn draw_items(app: &AppHandle, with_accel: bool) -> tauri::Result<Vec<MenuItem<tauri::Wry>>> {
    let (drawing, mouse, strokes, shortcut) = {
        let st = state(app);
        (
            st.mode == Mode::Draw,
            st.mouse_mode,
            st.stroke_count > 0,
            hotkey_of(settings::str_of(&st.settings, "shortcut")),
        )
    };
    // L'accélérateur n'est qu'affiché : c'est le raccourci global qui agit.
    let accel = if with_accel && !shortcut.is_empty() {
        Some(shortcut.as_str())
    } else {
        None
    };
    let mut items = Vec::new();
    if drawing && mouse {
        items.push(item(app, "resume", "Reprendre le dessin", true, accel)?);
    }
    items.push(item(
        app,
        "toggle",
        if drawing {
            "Quitter le mode dessin"
        } else {
            "Activer le mode dessin"
        },
        true,
        if drawing && mouse { None } else { accel },
    )?);
    items.push(item(app, "write", "Écrire sur l’écran", true, None)?);
    items.push(item(app, "clear", "Effacer les dessins", strokes, None)?);
    Ok(items)
}

fn build_tray_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::new(app)?;
    for it in draw_items(app, true)? {
        menu.append(&it)?;
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&item(app, "settings", "Réglages…", true, None)?)?;
    menu.append(&item(app, "update", "Rechercher une mise à jour…", true, None)?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&item(app, "quit", "Quitter FreeBrush", true, None)?)?;
    Ok(menu)
}

// Menu de l'app (barre de menus macOS).
fn build_app_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let sep = || PredefinedMenuItem::separator(app);
    let lang = lang(app);
    let t = |text: &'static str| i18n::tr(lang, text);
    let main = Submenu::with_items(
        app,
        "FreeBrush",
        true,
        &[
            &item(app, "about", "À propos de FreeBrush", true, None)?,
            &item(app, "update", "Rechercher une mise à jour…", true, None)?,
            &sep()?,
            &item(app, "prefs", "Réglages…", true, Some("CmdOrCtrl+Comma"))?,
            &sep()?,
            &PredefinedMenuItem::hide(app, Some(t("Masquer FreeBrush")))?,
            &PredefinedMenuItem::hide_others(app, Some(t("Masquer les autres")))?,
            &PredefinedMenuItem::show_all(app, Some(t("Tout afficher")))?,
            &sep()?,
            &item(app, "quit", "Quitter FreeBrush", true, Some("CmdOrCtrl+Q"))?,
        ],
    )?;
    let draw = Submenu::new(app, t("Dessin"), true)?;
    for it in draw_items(app, false)? {
        draw.append(&it)?;
    }
    draw.append(&sep()?)?;
    draw.append(&item(app, "drawing", "Réglages du dessin…", true, None)?)?;
    draw.append(&item(app, "keys", "Liste des raccourcis…", true, None)?)?;
    let edit = Submenu::with_items(
        app,
        t("Édition"),
        true,
        &[
            &PredefinedMenuItem::undo(app, Some(t("Annuler")))?,
            &PredefinedMenuItem::redo(app, Some(t("Rétablir")))?,
            &sep()?,
            &PredefinedMenuItem::cut(app, Some(t("Couper")))?,
            &PredefinedMenuItem::copy(app, Some(t("Copier")))?,
            &PredefinedMenuItem::paste(app, Some(t("Coller")))?,
            &PredefinedMenuItem::select_all(app, Some(t("Tout sélectionner")))?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        t("Fenêtre"),
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some(t("Réduire")))?,
            &PredefinedMenuItem::close_window(app, Some(t("Fermer la fenêtre")))?,
        ],
    )?;
    Menu::with_items(app, &[&main, &draw, &edit, &window])
}

fn update_menus(app: &AppHandle) {
    if cfg!(target_os = "macos") {
        if let Ok(menu) = build_app_menu(app) {
            let _ = app.set_menu(menu);
        }
    }
    if let Some(tray) = app.tray_by_id(TRAY) {
        let shortcut = settings::str_of(&state(app).settings, "shortcut").to_string();
        let tip = i18n::tr(lang(app), "FreeBrush — {0} pour dessiner");
        let _ = tray.set_tooltip(Some(tip.replace("{0}", &pretty_shortcut(&shortcut))));
        if let Ok(menu) = build_tray_menu(app) {
            let _ = tray.set_menu(Some(menu));
        }
    }
}

fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "resume" => resume_drawing(app),
        "toggle" => {
            if state(app).mode == Mode::Draw {
                exit_draw(app)
            } else {
                enter_draw(app, json!({}))
            }
        }
        "write" => start_writing(app),
        "clear" => clear_drawings(app),
        "settings" | "prefs" => open_settings(app, Some("general")),
        "about" => open_settings(app, Some("about")),
        // Une page neuve cherche toute seule en s'ouvrant ; une page déjà ouverte est prévenue.
        "update" => {
            open_settings(app, Some("about"));
            let _ = app.emit_to(SETTINGS, "update:check", Value::Null);
        }
        "drawing" => open_settings(app, Some("drawing")),
        "keys" => open_settings(app, Some("keys")),
        "quit" => app.exit(0),
        _ => {}
    }
}

// ---------------------------------------------------------------------------
// Commandes appelées par les pages (voir src/shared/bridge.js)
// ---------------------------------------------------------------------------
#[tauri::command]
fn settings_get(app: AppHandle) -> Value {
    settings_value(&app)
}

/// Langue affichée et son dictionnaire, pour une page déjà ouverte.
#[tauri::command]
fn language_get(app: AppHandle) -> Value {
    i18n::payload(&state(&app).settings)
}

fn apply_theme(app: &AppHandle) {
    let theme = match settings::str_of(&state(app).settings, "theme") {
        "light" => Some(Theme::Light),
        "dark" => Some(Theme::Dark),
        _ => None,
    };
    app.set_theme(theme);
}

#[tauri::command]
fn settings_set(app: AppHandle, patch: Map<String, Value>) -> Value {
    let current = settings::str_of(&state(&app).settings, "shortcut").to_string();
    if let Some(Value::String(next)) = patch.get("shortcut") {
        if *next != current && !register_shortcut(&app, next) {
            register_shortcut(&app, &current);
            return json!({
                "ok": false,
                "error": "Combinaison indisponible : déjà prise par une autre app ou invalide.",
                "settings": settings_value(&app),
            });
        }
    }
    let all = {
        let mut st = state(&app);
        for (k, v) in &patch {
            st.settings.insert(k.clone(), v.clone());
        }
        settings::save(&st.data_dir, &st.settings);
        Value::Object(st.settings.clone())
    };
    if patch.contains_key("theme") {
        apply_theme(&app);
    }
    let _ = app.emit("settings:changed", all.clone());
    if patch.contains_key("sticky") {
        update_window_watch(&app);
    }
    update_menus(&app);
    json!({ "ok": true, "settings": all })
}

#[tauri::command]
fn shortcut_suspend(app: AppHandle) {
    let old = state(&app).registered.take();
    if let Some(old) = old {
        let _ = app.global_shortcut().unregister(hotkey_of(&old).as_str());
    }
}

#[tauri::command]
fn shortcut_resume(app: AppHandle) -> bool {
    let accel = settings::str_of(&state(&app).settings, "shortcut").to_string();
    register_shortcut(&app, &accel)
}

#[tauri::command]
fn app_info(app: AppHandle) -> Value {
    let path = settings::file(&state(&app).data_dir);
    json!({
        "version": app.package_info().version.to_string(),
        "tauri": tauri::VERSION,
        "platform": platform(),
        "settingsPath": path.to_string_lossy(),
    })
}

#[tauri::command]
async fn update_check(app: AppHandle) -> Result<Value, String> {
    let current = app.package_info().version.to_string();
    tauri::async_runtime::spawn_blocking(move || update::check(&current))
        .await
        .map_err(|e| e.to_string())?
}

/// Installe la dernière Release puis quitte : la nouvelle version se relance toute seule.
#[tauri::command]
async fn update_install(app: AppHandle) -> Result<(), String> {
    static BUSY: AtomicBool = AtomicBool::new(false);
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err("Une mise à jour est déjà en cours.".into());
    }
    let handle = app.clone();
    let current = app.package_info().version.to_string();
    let res = tauri::async_runtime::spawn_blocking(move || {
        update::install(&current, |step, percent| {
            let _ = handle.emit_to(SETTINGS, "update:progress", json!({ "step": step, "percent": percent }));
        })
    })
    .await
    .map_err(|e| e.to_string())
    .and_then(|r| r);
    if res.is_ok() {
        app.exit(0);
    } else {
        BUSY.store(false, Ordering::SeqCst);
    }
    res
}

/// Secours : la page de la dernière Release, dans le navigateur.
#[tauri::command]
fn update_page() {
    let opener = if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
    let _ = std::process::Command::new(opener).arg(update::PAGE).spawn();
}

#[tauri::command]
fn draw_toggle(app: AppHandle) {
    toggle_draw(&app);
}

#[tauri::command]
fn overlay_exit(app: AppHandle) {
    exit_draw(&app);
}

#[tauri::command]
fn overlay_mouse_mode(app: AppHandle, on: bool) {
    set_mouse_mode(&app, on);
}

// Survol de la barre en mode souris : elle capte les clics, le reste de l'écran les laisse passer.
#[tauri::command]
fn overlay_through(app: AppHandle, through: bool) {
    let ok = {
        let st = state(&app);
        st.mode == Mode::Draw && st.mouse_mode
    };
    if let (true, Some(ov)) = (ok, overlay(&app)) {
        let _ = ov.set_ignore_cursor_events(through);
    }
}

#[tauri::command]
fn overlay_count(app: AppHandle, n: u64, pinned: u64) {
    let (changed, pinned_changed) = {
        let mut st = state(&app);
        let changed = (st.stroke_count > 0) != (n > 0);
        let pinned_changed = (st.pinned_count > 0) != (pinned > 0);
        st.stroke_count = n;
        st.pinned_count = pinned;
        (changed, pinned_changed)
    };
    if pinned_changed {
        update_window_watch(&app);
    }
    if changed {
        update_menus(&app);
    }
}

/// La page a branché ses écouteurs : on peut lui parler.
#[tauri::command]
fn window_ready(app: AppHandle, window: WebviewWindow) {
    match window.label() {
        OVERLAY => {
            let pending = {
                let mut st = state(&app);
                st.overlay_ready = true;
                st.pending_enter.take()
            };
            if let Some(opts) = pending {
                enter_draw(&app, opts);
            }
        }
        SETTINGS => {
            let section = state(&app).pending_section.take();
            let _ = window.show();
            let _ = window.set_focus();
            if let Some(s) = section {
                let _ = app.emit_to(SETTINGS, "settings:section", s);
            }
        }
        _ => {}
    }
}

// Les messages [FreeBrush] et les erreurs des pages s'affichent dans le terminal.
#[tauri::command]
fn log(window: WebviewWindow, level: String, message: String) {
    let line = format!("[{}] {message}", window.label());
    if level == "error" || level == "warn" {
        eprintln!("{line}");
    } else {
        println!("{line}");
    }
}

// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------
const COMMANDS: [&str; 5] = ["draw", "write", "settings", "clear", "quit"];

fn command_from(args: &[String]) -> Option<&'static str> {
    args.iter()
        .map(|a| a.to_lowercase())
        .find_map(|a| COMMANDS.iter().copied().find(|c| *c == a))
}

fn run_command(app: &AppHandle, cmd: &str) {
    match cmd {
        "draw" => toggle_draw(app),
        "write" => start_writing(app),
        "clear" => clear_drawings(app),
        "quit" => app.exit(0),
        _ => open_settings(app, None),
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let start = command_from(&args);

    let app = tauri::Builder::default()
        // Une instance tourne déjà : elle reçoit la commande, et celle-ci s'arrête.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let cmd = command_from(argv.get(1..).unwrap_or(&[])).unwrap_or("settings");
            run_command(app, cmd);
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        toggle_draw(app);
                    }
                })
                .build(),
        )
        .on_menu_event(|app, event| on_menu(app, event.id().as_ref()))
        .on_window_event(|window, event| {
            if let WindowEvent::Destroyed = event {
                let app = window.app_handle();
                match window.label() {
                    OVERLAY => {
                        {
                            let mut st = state(app);
                            st.mode = Mode::Off;
                            st.mouse_mode = false;
                            st.stroke_count = 0;
                            st.pinned_count = 0;
                            st.overlay_ready = false;
                        }
                        update_window_watch(app);
                        update_menus(app);
                    }
                    // Comme Handy : l'app continue de tourner dans la barre de menus.
                    SETTINGS => set_dock(app, false),
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            settings_get,
            settings_set,
            language_get,
            shortcut_suspend,
            shortcut_resume,
            app_info,
            update_check,
            update_install,
            update_page,
            draw_toggle,
            overlay_exit,
            overlay_mouse_mode,
            overlay_through,
            overlay_count,
            sticky_track,
            sticky_hit,
            screen_access,
            overlay_scroll,
            follow_access,
            follow_wake,
            follow_add,
            follow_drop,
            page_access,
            page_run,
            page_send,
            page_clear,
            tablet_status,
            pick_color,
            overlay_behind,
            window_ready,
            log,
        ])
        .setup(move |app| {
            let handle = app.handle().clone();
            if start == Some("quit") {
                handle.exit(0);
                return Ok(());
            }
            let data_dir = handle.path().data_dir().unwrap_or_else(|_| std::env::temp_dir());
            let settings = settings::load(&data_dir);
            let shortcut = settings::str_of(&settings, "shortcut").to_string();
            app.manage(AppState(Mutex::new(Inner {
                data_dir,
                settings,
                mode: Mode::Off,
                mouse_mode: false,
                stroke_count: 0,
                pinned_count: 0,
                overlay_screen: None,
                overlay_ready: false,
                pending_enter: None,
                pending_section: None,
                registered: None,
                windows: Vec::new(),
                watch_gen: 0,
                watching: false,
                pointer_gen: 0,
                track_gen: 0,
                scroll_gen: 0,
                scrolling: false,
                following: false,
                pages: HashSet::new(),
                tablet: TabletState::default(),
            })));
            apply_theme(&handle);
            set_dock(&handle, false);

            let (rgba, w, h) = icons::tray_icon();
            TrayIconBuilder::with_id(TRAY)
                .icon_templated(Image::new_owned(rgba, w, h))
                .show_menu_on_left_click(true)
                .build(app)?;
            update_menus(&handle);

            if !register_shortcut(&handle, &shortcut) {
                eprintln!("[FreeBrush] Raccourci {shortcut} indisponible.");
            }
            println!(
                "[FreeBrush] Prêt. {} pour activer le mode dessin.",
                pretty_shortcut(&shortcut)
            );

            #[cfg(target_os = "macos")]
            {
                let app = handle.clone();
                macos::watch_tablet(move |ev| on_tablet(&app, ev));
                macos::watch_scroll();
            }

            ensure_overlay(&handle);
            run_command(&handle, start.unwrap_or("settings"));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("FreeBrush n'a pas pu démarrer");

    app.run(|app, event| match event {
        // Toutes les fenêtres fermées : on reste dans la barre de menus.
        RunEvent::ExitRequested { api, code: None, .. } => api.prevent_exit(),
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => open_settings(app, None),
        RunEvent::Exit => {
            let _ = app.global_shortcut().unregister_all();
            if let Some(st) = app.try_state::<AppState>() {
                let mut st = st.0.lock().unwrap_or_else(|e| e.into_inner());
                st.watch_gen += 1;
                st.track_gen += 1;
                st.pointer_gen += 1;
                let pages = std::mem::take(&mut st.pages);
                drop(st);
                // Sans l'app, plus personne ne pourrait effacer ces dessins.
                pages::clear(&pages);
            }
        }
        _ => {
            let _ = app;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn convertit_les_raccourcis_electron() {
        assert_eq!(hotkey_of("Control+Shift+D"), "Control+Shift+D");
        assert_eq!(hotkey_of("Option+Return"), "Alt+Enter");
        assert_eq!(hotkey_of("Alt+num5"), "Alt+Numpad5");
        for a in [
            "Control+Shift+D",
            "Alt+Enter",
            "Alt+Numpad5",
            "Command+Space",
            "Control+F5",
            "Shift+[",
        ] {
            assert!(a.parse::<tauri_plugin_global_shortcut::Shortcut>().is_ok(), "{a}");
        }
    }

    #[test]
    fn lit_la_commande() {
        let args = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(command_from(&args(&["--foo", "DRAW"])), Some("draw"));
        assert_eq!(command_from(&args(&[])), None);
    }

    #[test]
    fn affiche_le_raccourci() {
        if cfg!(target_os = "macos") {
            assert_eq!(pretty_shortcut("Control+Shift+D"), "⌃⇧D");
        } else {
            assert_eq!(pretty_shortcut("Control+Shift+D"), "Ctrl+Maj+D");
        }
    }
}
