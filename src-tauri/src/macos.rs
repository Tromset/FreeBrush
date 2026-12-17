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
        if number(&d, "kCGWindowLayer") != Some(0.0)
            || number(&d, "kCGWindowOwnerPID") == Some(own)
            || number(&d, "kCGWindowAlpha") == Some(0.0)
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
        });
    }
    out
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
