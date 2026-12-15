// Code propre à macOS : liste des fenêtres visibles (mode sticky), capture réduite d'une
// fenêtre (suivi du défilement) et réglages fins de la fenêtre de dessin.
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
