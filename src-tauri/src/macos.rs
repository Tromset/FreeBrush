// Code propre à macOS : liste des fenêtres visibles (mode sticky), capture réduite d'une
// fenêtre (suivi du défilement), réglages fins de la fenêtre de dessin et lecture du
// stylet des tablettes graphiques.
//
// La liste des fenêtres remplace le script JXA de la version Electron : elle est lue
// directement dans CoreGraphics, sans processus annexe à relancer.
use core_foundation::array::CFArray;
use core_foundation::base::{CFType, TCFType};
use core_foundation::dictionary::CFDictionary;
use core_foundation::number::CFNumber;
use core_foundation::string::CFString;
use core_graphics::base::kCGImageAlphaNone;
use core_graphics::color_space::CGColorSpace;
use core_graphics::context::{CGContext, CGInterpolationQuality};
use core_graphics::geometry::{CGPoint, CGRect, CGSize};
use core_graphics::window::{
    copy_window_info, create_image, kCGNullWindowID, kCGWindowImageBoundsIgnoreFraming,
    kCGWindowImageNominalResolution, kCGWindowListExcludeDesktopElements, kCGWindowListOptionIncludingWindow,
    kCGWindowListOptionOnScreenOnly,
};
use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;

use crate::WinInfo;

fn number(d: &CFDictionary<CFString, CFType>, key: &'static str) -> Option<f64> {
    d.find(CFString::from_static_string(key))
        .and_then(|v| v.downcast::<CFNumber>())
        .and_then(|n| n.to_f64())
}

fn text(d: &CFDictionary<CFString, CFType>, key: &'static str) -> String {
    d.find(CFString::from_static_string(key))
        .and_then(|v| v.downcast::<CFString>())
        .map(|s| s.to_string())
        .unwrap_or_default()
}

/// Fenêtres normales visibles, de l'avant vers l'arrière, en points de l'écran.
pub fn window_list() -> Vec<WinInfo> {
    let own = std::process::id() as f64;
    let Some(list): Option<CFArray> = copy_window_info(
        kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements,
        kCGNullWindowID,
    ) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for item in list.iter() {
        let ptr: *const c_void = *item;
        if ptr.is_null() {
            continue;
        }
        let d: CFDictionary<CFString, CFType> = unsafe { CFDictionary::wrap_under_get_rule(ptr as _) };
        let pid = number(&d, "kCGWindowOwnerPID").unwrap_or(0.0);
        if number(&d, "kCGWindowLayer") != Some(0.0)
            || pid == own
            || number(&d, "kCGWindowAlpha").is_some_and(|a| a < 0.05)
        {
            continue;
        }
        let Some(bounds) = d
            .find(CFString::from_static_string("kCGWindowBounds"))
            .and_then(|v| v.downcast::<CFDictionary>())
        else {
            continue;
        };
        let b: CFDictionary<CFString, CFType> =
            unsafe { CFDictionary::wrap_under_get_rule(bounds.as_concrete_TypeRef() as _) };
        let (x, y, w, h) = (
            number(&b, "X").unwrap_or(0.0),
            number(&b, "Y").unwrap_or(0.0),
            number(&b, "Width").unwrap_or(0.0),
            number(&b, "Height").unwrap_or(0.0),
        );
        if !(w >= 60.0 && h >= 60.0) {
            continue;
        }
        out.push(WinInfo {
            id: number(&d, "kCGWindowNumber").unwrap_or(0.0) as u32,
            x,
            y,
            w,
            h,
            app: text(&d, "kCGWindowOwnerName"),
            title: text(&d, "kCGWindowName"),
            bundle: bundle_of(pid as i32),
            pid: pid as i32,
        });
    }
    out
}

/// Identifiant de l'app d'un processus (« com.apple.Safari »), gardé en mémoire : la liste
/// des fenêtres est relue vingt fois par seconde.
fn bundle_of(pid: i32) -> String {
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    use std::collections::HashMap;
    static CACHE: Mutex<Option<HashMap<i32, String>>> = Mutex::new(None);
    let mut cache = CACHE.lock().unwrap_or_else(|e| e.into_inner());
    let cache = cache.get_or_insert_with(HashMap::new);
    if let Some(b) = cache.get(&pid) {
        return b.clone();
    }
    let bundle = objc2::rc::autoreleasepool(|_| unsafe {
        let app: *mut AnyObject = msg_send![class!(NSRunningApplication), runningApplicationWithProcessIdentifier: pid];
        if app.is_null() {
            return String::new();
        }
        let id: *mut AnyObject = msg_send![app, bundleIdentifier];
        if id.is_null() {
            return String::new();
        }
        let utf8: *const std::ffi::c_char = msg_send![id, UTF8String];
        if utf8.is_null() {
            return String::new();
        }
        std::ffi::CStr::from_ptr(utf8).to_string_lossy().into_owned()
    });
    // Une app qui démarre n'a pas encore son identifiant : on redemandera.
    if !bundle.is_empty() {
        if cache.len() > 400 {
            cache.clear();
        }
        cache.insert(pid, bundle.clone());
    }
    bundle
}

/// Fenêtre que macOS donnerait à un clic en (x, y), sous la fenêtre `below`. Contrairement
/// à la liste, le système saute les fenêtres invisibles que les clics traversent.
/// Fil principal.
pub fn window_at(x: f64, y: f64, below: *mut c_void) -> u32 {
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    unsafe {
        let screens: *mut AnyObject = msg_send![class!(NSScreen), screens];
        let count: usize = msg_send![screens, count];
        if count == 0 {
            return 0;
        }
        let main: *mut AnyObject = msg_send![screens, objectAtIndex: 0usize];
        let frame: NSRect = msg_send![main, frame];
        let point = NSPoint { x, y: frame.h - y };
        let below: isize = if below.is_null() {
            0
        } else {
            msg_send![below as *mut AnyObject, windowNumber]
        };
        let n: isize = msg_send![class!(NSWindow), windowNumberAtPoint: point, belowWindowWithWindowNumber: below];
        n.max(0) as u32
    }
}

/// La fenêtre est-elle le bureau (sous toutes les autres) ou à FreeBrush ?
pub fn is_backdrop(wid: u32) -> bool {
    if wid == 0 {
        return true;
    }
    let Some(list): Option<CFArray> = copy_window_info(kCGWindowListOptionIncludingWindow, wid) else {
        return false;
    };
    let Some(ptr) = list.iter().next().map(|p| *p).filter(|p: &*const c_void| !p.is_null()) else {
        return false;
    };
    let d: CFDictionary<CFString, CFType> = unsafe { CFDictionary::wrap_under_get_rule(ptr as _) };
    number(&d, "kCGWindowLayer").is_some_and(|l| l < 0.0)
        || number(&d, "kCGWindowOwnerPID") == Some(std::process::id() as f64)
}

/// Autorisation « Enregistrement de l'écran ». `ask` : macOS pose la question (une fois).
pub fn screen_access(ask: bool) -> bool {
    let access = core_graphics::access::ScreenCaptureAccess;
    if ask {
        access.request()
    } else {
        access.preflight()
    }
}

// ---------------------------------------------------------------------------
// Molette : le dernier défilement reçu par une autre app
// ---------------------------------------------------------------------------
static LAST_SCROLL: AtomicU64 = AtomicU64::new(0);

pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn last_scroll() -> u64 {
    LAST_SCROLL.load(Ordering::Relaxed)
}

/// Défilement reçu par une autre app.
#[derive(Clone, Copy, Debug)]
pub struct Scroll {
    pub time: u64,
    /// Pointeur, en points de l'écran.
    pub at: (f64, f64),
    /// Déplacement attendu du contenu, en points.
    pub by: (f64, f64),
    /// Trackpad ou molette fine ; sinon, crans d'une souris.
    pub precise: bool,
}

static SCROLLS: Mutex<Vec<Scroll>> = Mutex::new(Vec::new());
/// Des dessins sont accrochés à des apps : les défilements les intéressent.
pub static KEEP_SCROLLS: AtomicBool = AtomicBool::new(false);

pub fn take_scrolls() -> Vec<Scroll> {
    std::mem::take(&mut *SCROLLS.lock().unwrap_or_else(|e| e.into_inner()))
}

// Marque des événements envoyés par FreeBrush.
const OWN_SCROLL: i64 = 0x4652_4545;

/// Défilement à rendre à l'app sous le calque, en points (sens du DOM : positif vers le bas).
static DUE: Mutex<(f64, f64)> = Mutex::new((0.0, 0.0));

pub fn add_scroll(dx: f64, dy: f64) {
    let mut due = DUE.lock().unwrap_or_else(|e| e.into_inner());
    due.0 += dx;
    due.1 += dy;
}

/// Un geste de défilement est ouvert dans l'app.
static GESTURE: AtomicBool = AtomicBool::new(false);
// Étapes d'un geste (kCGScrollPhase…).
const BEGAN: i64 = 1;
const CHANGED: i64 = 2;
const ENDED: i64 = 4;

fn post_scroll(dx: f64, dy: f64, phase: i64) {
    use core_graphics::event::{CGEvent, CGEventTapLocation, EventField, ScrollEventUnit};
    use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};
    const SCROLL_PHASE: u32 = 99;
    let Ok(source) = CGEventSource::new(CGEventSourceStateID::Private) else {
        return;
    };
    let Ok(ev) = CGEvent::new_scroll_event(source, ScrollEventUnit::PIXEL, 2, -dy as i32, -dx as i32, 0) else {
        return;
    };
    ev.set_integer_value_field(EventField::SCROLL_WHEEL_EVENT_IS_CONTINUOUS, 1);
    ev.set_integer_value_field(SCROLL_PHASE, phase);
    ev.set_integer_value_field(EventField::EVENT_SOURCE_USER_DATA, OWN_SCROLL);
    ev.post(CGEventTapLocation::Session);
}

/// Envoie ce qui attend à la fenêtre sous le pointeur : le calque doit laisser passer la
/// molette à ce moment-là. Demande l'accord Accessibilité.
///
/// C'est un vrai geste, avec son début et sa fin : quand le calque s'efface au milieu d'un
/// geste de trackpad, l'app en reçoit parfois la suite, et Chrome l'ignore sans son début.
pub fn flush_scroll() {
    let (dx, dy) = {
        let mut due = DUE.lock().unwrap_or_else(|e| e.into_inner());
        let whole = (due.0.trunc(), due.1.trunc());
        due.0 -= whole.0;
        due.1 -= whole.1;
        whole
    };
    if dx == 0.0 && dy == 0.0 {
        return;
    }
    let open = GESTURE.swap(true, Ordering::Relaxed);
    post_scroll(dx, dy, if open { CHANGED } else { BEGAN });
}

/// Fin du geste envoyé à l'app.
pub fn end_scroll() {
    if GESTURE.swap(false, Ordering::Relaxed) {
        post_scroll(0.0, 0.0, ENDED);
    }
}

/// Oublie ce qui n'est pas parti.
pub fn drop_scroll() {
    *DUE.lock().unwrap_or_else(|e| e.into_inner()) = (0.0, 0.0);
}

/// Note les défilements destinés aux autres apps (aucune autorisation nécessaire pour la
/// souris), et retient ceux de FreeBrush qui reviendraient au calque. À appeler une fois,
/// depuis le fil principal.
pub fn watch_scroll() {
    use block2::RcBlock;
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    const SCROLL_WHEEL: u64 = 22;
    // Un cran vaut 40 points dans Chrome ; les autres apps n'en ont pas besoin (follow.rs).
    const NOTCH: f64 = 40.0;
    const NS_ENDED: usize = 8;
    unsafe fn deltas(ev: *mut AnyObject) -> (f64, f64, bool) {
        let dx: f64 = msg_send![ev, scrollingDeltaX];
        let dy: f64 = msg_send![ev, scrollingDeltaY];
        let precise: bool = msg_send![ev, hasPreciseScrollingDeltas];
        (dx, dy, precise)
    }
    let handler = RcBlock::new(|ev: *mut AnyObject| {
        let time = now_ms();
        LAST_SCROLL.store(time, Ordering::Relaxed);
        // Le doigt a quitté le trackpad : l'app a reçu la fin du geste, le prochain envoi en ouvre un.
        let phase: usize = if ev.is_null() { 0 } else { unsafe { msg_send![ev, phase] } };
        if phase == NS_ENDED {
            GESTURE.store(false, Ordering::Relaxed);
        }
        if ev.is_null() || !KEEP_SCROLLS.load(Ordering::Relaxed) {
            return;
        }
        let (dx, dy, precise) = unsafe { deltas(ev) };
        let (ph, own): (usize, i64) = unsafe { (msg_send![ev, phase], CGEventGetIntegerValueField(msg_send![ev, CGEvent], 42)) };
        println!("TR {} app {dy} phase {ph} own {}", time % 1000000, own == OWN_SCROLL);
        let k = if precise { 1.0 } else { NOTCH };
        let (Some(at), true) = (mouse_location(), dx != 0.0 || dy != 0.0) else {
            return;
        };
        let mut list = SCROLLS.lock().unwrap_or_else(|e| e.into_inner());
        if list.len() < 500 {
            list.push(Scroll {
                time,
                at,
                by: (dx * k, dy * k),
                precise,
            });
        }
    });
    // Un envoi parti avant que le calque s'efface lui revient : sans ce tri, il repartirait
    // sans fin. On le remet en attente, l'app le recevra juste après.
    let own = RcBlock::new(|ev: *mut AnyObject| -> *mut AnyObject {
        if ev.is_null() {
            return ev;
        }
        unsafe {
            let cg: *const CGEventOpaque = msg_send![ev, CGEvent];
            if cg.is_null() || CGEventGetIntegerValueField(cg, 42) != OWN_SCROLL {
                return ev;
            }
            let (dx, dy, _) = deltas(ev);
            println!("TR {} revenu {dy}", now_ms() % 1000000);
            add_scroll(-dx, -dy);
            GESTURE.store(false, Ordering::Relaxed);
        }
        std::ptr::null_mut()
    });
    unsafe {
        let mask = 1u64 << SCROLL_WHEEL;
        let _monitor: *mut AnyObject =
            msg_send![class!(NSEvent), addGlobalMonitorForEventsMatchingMask: mask, handler: &*handler];
        let _monitor: *mut AnyObject =
            msg_send![class!(NSEvent), addLocalMonitorForEventsMatchingMask: mask, handler: &*own];
    }
}

/// CGEvent, tel que NSEvent le rend.
#[repr(C)]
struct CGEventOpaque {
    _private: [u8; 0],
}

unsafe impl objc2::encode::RefEncode for CGEventOpaque {
    const ENCODING_REF: objc2::encode::Encoding =
        objc2::encode::Encoding::Pointer(&objc2::encode::Encoding::Struct("__CGEvent", &[]));
}

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventGetIntegerValueField(event: *const CGEventOpaque, field: u32) -> i64;
}

// ---------------------------------------------------------------------------
// Droit de piloter une autre app (Réglages → Confidentialité → Automatisation)
// ---------------------------------------------------------------------------
// Alignement de 2 octets : celui des en-têtes AppleEvents.
#[repr(C, packed(2))]
struct AEDesc {
    kind: u32,
    data: *mut c_void,
}

#[link(name = "CoreServices", kind = "framework")]
extern "C" {
    fn AECreateDesc(kind: u32, data: *const c_void, size: isize, out: *mut AEDesc) -> i16;
    fn AEDisposeDesc(desc: *mut AEDesc) -> i16;
    fn AEPutParamPtr(event: *mut AEDesc, key: u32, kind: u32, data: *const c_void, size: isize) -> i16;
    fn AEBuildAppleEvent(
        class: u32,
        id: u32,
        address_kind: u32,
        address: *const c_void,
        address_size: isize,
        return_id: i16,
        transaction: i32,
        out: *mut AEDesc,
        error: *mut c_void,
        format: *const std::ffi::c_char,
        ...
    ) -> i32;
    fn AESendMessage(event: *const AEDesc, reply: *mut AEDesc, mode: i32, timeout: isize) -> i32;
    fn AEDeterminePermissionToAutomateTarget(target: *const AEDesc, class: u32, id: u32, ask: u8) -> i32;
}

/// « ok », « ask » (la question n'a pas encore été posée), « denied » ou « gone ».
/// Avec `ask`, macOS pose la question et on attend la réponse : pas sur le fil principal.
pub fn automation_access(bundle: &str, ask: bool) -> &'static str {
    const BUNDLE_ID: u32 = u32::from_be_bytes(*b"bund");
    const ANY: u32 = u32::from_be_bytes(*b"****");
    let mut desc = AEDesc {
        kind: 0,
        data: std::ptr::null_mut(),
    };
    let status = unsafe {
        if AECreateDesc(BUNDLE_ID, bundle.as_ptr() as _, bundle.len() as isize, &mut desc) != 0 {
            return "gone";
        }
        let status = AEDeterminePermissionToAutomateTarget(&desc, ANY, ANY, ask as u8);
        AEDisposeDesc(&mut desc);
        status
    };
    match status {
        0 => "ok",
        -1744 => "ask",
        -1743 => "denied",
        _ => "gone",
    }
}

/// Envoie `js` à l'onglet affiché par la fenêtre `index` du navigateur (1 = devant), sans
/// attendre : le même événement que « execute … javascript » en AppleScript, sans lancer
/// osascript. Il faut l'accord Automatisation. Rend 0 si l'événement est parti.
pub fn send_script(bundle: &str, chromium: bool, index: u32, js: &str) -> i32 {
    const fn code(s: &[u8; 4]) -> u32 {
        u32::from_be_bytes(*s)
    }
    const AUTO_RETURN_ID: i16 = -1;
    const NO_REPLY: i32 = 1;
    let (class, id, object, tab, script) = if chromium {
        (code(b"CrSu"), code(b"ExJa"), "----", "acTa", code(b"JvSc"))
    } else {
        (code(b"sfri"), code(b"dojs"), "dcnm", "cTab", code(b"----"))
    };
    let format = format!(
        "'{object}':'obj '{{form:enum('prop'),want:type('prop'),seld:type('{tab}'),\
         from:'obj '{{form:enum('indx'),want:type('cwin'),seld:{index},from:'null'()}}}}"
    );
    let Ok(format) = std::ffi::CString::new(format) else {
        return -1;
    };
    let empty = || AEDesc {
        kind: code(b"null"),
        data: std::ptr::null_mut(),
    };
    let (mut event, mut reply) = (empty(), empty());
    unsafe {
        let mut status = AEBuildAppleEvent(
            class,
            id,
            code(b"bund"),
            bundle.as_ptr() as _,
            bundle.len() as isize,
            AUTO_RETURN_ID,
            0,
            &mut event,
            std::ptr::null_mut(),
            format.as_ptr(),
        );
        if status == 0 {
            status = AEPutParamPtr(&mut event, script, code(b"utf8"), js.as_ptr() as _, js.len() as isize) as i32;
        }
        if status == 0 {
            status = AESendMessage(&event, &mut reply, NO_REPLY, 60);
        }
        AEDisposeDesc(&mut event);
        AEDisposeDesc(&mut reply);
        status
    }
}

/// Image de la fenêtre réduite à `cols` colonnes, en niveaux de gris (une ligne par
/// point de hauteur, 2400 au plus) : de quoi mesurer son défilement.
pub fn capture_luma(wid: u32, cols: usize) -> Option<(usize, Vec<u8>)> {
    let null = CGRect::new(&CGPoint::new(f64::INFINITY, f64::INFINITY), &CGSize::new(0.0, 0.0));
    let image = create_image(
        null,
        kCGWindowListOptionIncludingWindow,
        wid,
        kCGWindowImageBoundsIgnoreFraming | kCGWindowImageNominalResolution,
    )?;
    let rows = image.height().min(2400);
    if rows == 0 || image.width() == 0 {
        return None;
    }
    let gray = CGColorSpace::create_device_gray();
    let mut ctx = CGContext::create_bitmap_context(None, cols, rows, 8, cols, &gray, kCGImageAlphaNone);
    ctx.set_interpolation_quality(CGInterpolationQuality::CGInterpolationQualityMedium);
    ctx.draw_image(
        CGRect::new(&CGPoint::new(0.0, 0.0), &CGSize::new(cols as f64, rows as f64)),
        &image,
    );
    Some((rows, ctx.data().to_vec()))
}

/// Fenêtre de dessin : au-dessus de tout (même des apps en plein écran), sur tous les
/// bureaux, sans ombre.
pub fn float_overlay(ns_window: *mut c_void) {
    use objc2::msg_send;
    use objc2::runtime::AnyObject;
    if ns_window.is_null() {
        return;
    }
    // NSScreenSaverWindowLevel, comme setAlwaysOnTop(true, 'screen-saver') d'Electron.
    const SCREEN_SAVER_LEVEL: isize = 1000;
    // CanJoinAllSpaces | Stationary | IgnoresCycle | FullScreenAuxiliary
    const BEHAVIOR: usize = (1 << 0) | (1 << 4) | (1 << 6) | (1 << 8);
    unsafe {
        let win = ns_window as *mut AnyObject;
        let _: () = msg_send![win, setLevel: SCREEN_SAVER_LEVEL];
        let _: () = msg_send![win, setCollectionBehavior: BEHAVIOR];
        let _: () = msg_send![win, setHasShadow: false];
    }
}

// ---------------------------------------------------------------------------
// Tablette graphique (Wacom, Huion, XP-Pen, iPad en Sidecar…)
// ---------------------------------------------------------------------------
// Le moteur web de macOS donne au stylet un PointerEvent de type « mouse », sans
// pression. On lit donc les NSEvent de l'app avant qu'ils n'arrivent à la page :
// pression, inclinaison et bout du stylet (pointe ou gomme).

/// Ce que la tablette vient de signaler.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum TabletEvent {
    /// Pression (0 à 1) et inclinaison (-1 à 1) du stylet, pendant le tracé.
    Point { pressure: f64, tilt_x: f64, tilt_y: f64 },
    /// Le stylet approche ou quitte la tablette ; `eraser` : c'est le bout gomme.
    Proximity { entering: bool, eraser: bool },
}

#[repr(C)]
#[derive(Clone, Copy)]
struct NSPoint {
    x: f64,
    y: f64,
}

unsafe impl objc2::encode::Encode for NSPoint {
    const ENCODING: objc2::encode::Encoding =
        objc2::encode::Encoding::Struct("CGPoint", &[f64::ENCODING, f64::ENCODING]);
}

// NSEventType et NSEventSubtype (AppKit).
const LEFT_MOUSE_DOWN: usize = 1;
const LEFT_MOUSE_UP: usize = 2;
const LEFT_MOUSE_DRAGGED: usize = 6;
const TABLET_POINT: usize = 23;
const TABLET_PROXIMITY: usize = 24;
const SUBTYPE_TABLET_POINT: i16 = 1;
const SUBTYPE_TABLET_PROXIMITY: i16 = 2;
const DEVICE_ERASER: usize = 3;

/// Branche un moniteur local d'événements : `on_event` reçoit chaque échantillon du
/// stylet, sur le fil principal. À appeler une fois, depuis le fil principal.
pub fn watch_tablet<F: Fn(TabletEvent) + 'static>(on_event: F) {
    use block2::RcBlock;
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};

    let mask: u64 = [
        LEFT_MOUSE_DOWN,
        LEFT_MOUSE_UP,
        LEFT_MOUSE_DRAGGED,
        TABLET_POINT,
        TABLET_PROXIMITY,
    ]
    .iter()
    .fold(0, |m, t| m | (1u64 << t));
    let handler = RcBlock::new(move |ev: *mut AnyObject| -> *mut AnyObject {
        if ev.is_null() {
            return ev;
        }
        unsafe {
            let kind: usize = msg_send![ev, type];
            // Les clics de souris ordinaires (sous-type 0) ne nous concernent pas. `subtype`
            // n'est demandé qu'aux événements de souris, seuls à le porter.
            let subtype: i16 = match kind {
                TABLET_POINT => SUBTYPE_TABLET_POINT,
                TABLET_PROXIMITY => SUBTYPE_TABLET_PROXIMITY,
                _ => msg_send![ev, subtype],
            };
            match subtype {
                SUBTYPE_TABLET_POINT => {
                    let pressure: f32 = if kind == LEFT_MOUSE_UP {
                        0.0
                    } else {
                        msg_send![ev, pressure]
                    };
                    let tilt: NSPoint = msg_send![ev, tilt];
                    on_event(TabletEvent::Point {
                        pressure: (pressure as f64).clamp(0.0, 1.0),
                        tilt_x: tilt.x,
                        tilt_y: tilt.y,
                    });
                }
                SUBTYPE_TABLET_PROXIMITY => {
                    let entering: bool = msg_send![ev, isEnteringProximity];
                    let device: usize = msg_send![ev, pointingDeviceType];
                    on_event(TabletEvent::Proximity {
                        entering,
                        eraser: device == DEVICE_ERASER,
                    });
                }
                _ => {}
            }
        }
        ev
    });
    unsafe {
        // AppKit garde (copie) le bloc : le moniteur vit autant que l'app.
        let monitor: *mut AnyObject =
            msg_send![class!(NSEvent), addLocalMonitorForEventsMatchingMask: mask, handler: &*handler];
        if monitor.is_null() {
            eprintln!("[FreeBrush] Tablette : lecture du stylet indisponible.");
        }
    }
}

// ---------------------------------------------------------------------------
// Écran sous le pointeur, lu dans NSScreen
// ---------------------------------------------------------------------------
// Les tailles d'écran de tao (pixels du mode d'affichage ÷ échelle) se trompent sur
// certains Mac : résolution « mise à l'échelle », vieux macOS, écran externe d'une
// autre densité. La fenêtre de dessin ne couvrait alors qu'une partie de l'écran (le
// liseré bleu au milieu) et la barre d'outils était bloquée bien au-dessus du Dock.
// NSScreen donne directement le cadre et la zone utile en points : on s'y fie.

#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct NSRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

unsafe impl objc2::encode::Encode for NSRect {
    const ENCODING: objc2::encode::Encoding = objc2::encode::Encoding::Struct(
        "CGRect",
        &[
            objc2::encode::Encoding::Struct("CGPoint", &[f64::ENCODING, f64::ENCODING]),
            objc2::encode::Encoding::Struct("CGSize", &[f64::ENCODING, f64::ENCODING]),
        ],
    );
}

/// Écran sous le pointeur.
#[derive(Clone, Copy, Debug)]
pub struct ScreenInfo {
    /// Cadre de l'écran en coordonnées AppKit (origine en bas à gauche de l'écran principal).
    pub frame: NSRect,
    /// Origine (en haut à gauche de l'écran principal, comme CoreGraphics) et taille, en points.
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub scale: f64,
    /// Barre de menus en haut, Dock en bas (0 si masqué), en points.
    pub top: f64,
    pub bottom: f64,
}

/// Langues de l'utilisateur, par ordre de préférence (« fr-FR », « en-US »…).
pub fn preferred_languages() -> Vec<String> {
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    let list = objc2::rc::autoreleasepool(|_| unsafe {
        let langs: *mut AnyObject = msg_send![class!(NSLocale), preferredLanguages];
        // NSArray et CFArray sont le même objet : get_rule le garde après la fin du pool.
        (!langs.is_null()).then(|| CFArray::<CFString>::wrap_under_get_rule(langs as _))
    });
    list.map(|l| l.iter().map(|s| s.to_string()).collect())
        .unwrap_or_default()
}

fn is_main_thread() -> bool {
    use objc2::{class, msg_send};
    unsafe { msg_send![class!(NSThread), isMainThread] }
}

/// Pointeur en points, origine en haut à gauche de l'écran principal (CoreGraphics,
/// sûr hors du fil principal).
pub fn mouse_location() -> Option<(f64, f64)> {
    use core_graphics::event::CGEvent;
    use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};
    let source = CGEventSource::new(CGEventSourceStateID::CombinedSessionState).ok()?;
    let p = CGEvent::new(source).ok()?.location();
    Some((p.x, p.y))
}

/// Lit l'écran sous le pointeur. AppKit veut le fil principal.
unsafe fn read_screen() -> Option<ScreenInfo> {
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    let screens: *mut AnyObject = msg_send![class!(NSScreen), screens];
    if screens.is_null() {
        return None;
    }
    let count: usize = msg_send![screens, count];
    if count == 0 {
        return None;
    }
    // L'écran 0 porte la barre de menus : c'est lui qui fixe l'origine des coordonnées.
    let main: *mut AnyObject = msg_send![screens, objectAtIndex: 0usize];
    let main_frame: NSRect = msg_send![main, frame];
    let m: NSPoint = msg_send![class!(NSEvent), mouseLocation];
    let mut pick = main;
    for i in 0..count {
        let s: *mut AnyObject = msg_send![screens, objectAtIndex: i];
        let f: NSRect = msg_send![s, frame];
        // Bord haut et droit inclus : le pointeur collé en haut d'un écran y est bien.
        if m.x >= f.x && m.x <= f.x + f.w && m.y >= f.y && m.y <= f.y + f.h {
            pick = s;
            break;
        }
    }
    let frame: NSRect = msg_send![pick, frame];
    let visible: NSRect = msg_send![pick, visibleFrame];
    let scale: f64 = msg_send![pick, backingScaleFactor];
    if !(frame.w > 0.0 && frame.h > 0.0) {
        return None;
    }
    let top = ((frame.y + frame.h) - (visible.y + visible.h)).max(0.0);
    let bottom = (visible.y - frame.y).max(0.0);
    Some(ScreenInfo {
        frame,
        x: frame.x,
        y: main_frame.h - (frame.y + frame.h),
        w: frame.w,
        h: frame.h,
        scale: if scale > 0.0 { scale } else { 1.0 },
        top,
        bottom,
    })
}

/// Écran sous le pointeur, lu sur le fil principal (attente brève si on est ailleurs).
pub fn screen_under_mouse(app: &tauri::AppHandle) -> Option<ScreenInfo> {
    if is_main_thread() {
        return unsafe { read_screen() };
    }
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(unsafe { read_screen() });
    })
    .ok()?;
    rx.recv_timeout(std::time::Duration::from_millis(500)).ok().flatten()
}

/// Pose la fenêtre de dessin exactement sur le cadre de l'écran (coordonnées AppKit).
/// Passe outre les conversions d'échelle de tao, qui la laissaient trop petite.
pub fn cover_screen(app: &tauri::AppHandle, ns_window: *mut c_void, frame: NSRect) {
    use objc2::msg_send;
    use objc2::runtime::AnyObject;
    if ns_window.is_null() {
        return;
    }
    let ptr = ns_window as usize;
    let apply = move || unsafe {
        let win = ptr as *mut AnyObject;
        let _: () = msg_send![win, setFrame: frame, display: true];
    };
    if is_main_thread() {
        apply();
    } else {
        let _ = app.run_on_main_thread(apply);
    }
}

// ---------------------------------------------------------------------------
// Pipette (NSColorSampler)
// ---------------------------------------------------------------------------
// Le moteur web de macOS (WebKit) n'a pas l'API EyeDropper de Chromium : depuis le
// passage à Tauri, la pipette de la palette avait disparu. On prend la loupe du
// système, celle du sélecteur de couleurs de macOS (10.15 et plus).

/// Niveau de la fenêtre de dessin. Pendant la pipette, on la descend au niveau des
/// palettes (3) pour que la loupe du système passe bien au-dessus, puis on la remonte.
pub fn set_overlay_level(ns_window: *mut c_void, picking: bool) {
    use objc2::msg_send;
    use objc2::runtime::AnyObject;
    if ns_window.is_null() {
        return;
    }
    let level: isize = if picking { 3 } else { 1000 };
    unsafe {
        let _: () = msg_send![ns_window as *mut AnyObject, setLevel: level];
    }
}

/// Ouvre la loupe de macOS ; `done` reçoit la couleur choisie en sRGB (0 à 255), ou
/// None si on annule (Échap) ou si le système n'a pas de loupe. Fil principal.
pub fn pick_color<F: FnOnce(Option<(u8, u8, u8)>) + 'static>(done: F) {
    use block2::RcBlock;
    use objc2::runtime::{AnyClass, AnyObject};
    use objc2::{class, msg_send};
    use std::cell::{Cell, RefCell};
    use std::rc::Rc;

    // Avant macOS 10.15 : pas de loupe système.
    let Some(cls) = AnyClass::get(c"NSColorSampler") else {
        return done(None);
    };
    let sampler: *mut AnyObject = unsafe { msg_send![cls, new] };
    if sampler.is_null() {
        return done(None);
    }
    // Le sampler vit jusqu'à la réponse, puis on le relâche (il a été créé par `new`).
    let keep = Rc::new(Cell::new(sampler as usize));
    let done = RefCell::new(Some(done));
    let handler = RcBlock::new(move |color: *mut AnyObject| {
        let Some(done) = done.borrow_mut().take() else { return };
        let picked = unsafe {
            if color.is_null() {
                None
            } else {
                let srgb: *mut AnyObject = msg_send![class!(NSColorSpace), sRGBColorSpace];
                let c: *mut AnyObject = msg_send![color, colorUsingColorSpace: srgb];
                if c.is_null() {
                    None
                } else {
                    let to8 = |v: f64| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
                    let r: f64 = msg_send![c, redComponent];
                    let g: f64 = msg_send![c, greenComponent];
                    let b: f64 = msg_send![c, blueComponent];
                    Some((to8(r), to8(g), to8(b)))
                }
            }
        };
        done(picked);
        let s = keep.replace(0);
        if s != 0 {
            unsafe {
                let _: () = msg_send![s as *mut AnyObject, release];
            }
        }
    });
    unsafe {
        let _: () = msg_send![sampler, showSamplerWithSelectionHandler: &*handler];
    }
}
