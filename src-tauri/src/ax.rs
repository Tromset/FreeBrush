// API Accessibilité de macOS : ce que les autres apps affichent, et où. C'est elle qui dit
// de combien le contenu d'une fenêtre a défilé (voir follow.rs), sans capturer l'écran ni
// modifier l'app. Autorisation : Réglages Système → Confidentialité → Accessibilité.
use core_foundation::array::CFArray;
use core_foundation::base::{CFType, CFTypeRef, TCFType};
use core_foundation::boolean::CFBoolean;
use core_foundation::dictionary::CFDictionary;
use core_foundation::string::{CFString, CFStringRef};
use core_foundation::url::CFURL;
use core_graphics::geometry::{CGPoint, CGSize};
use std::ffi::c_void;

const OK: i32 = 0;
/// L'app n'a pas répondu à temps : l'élément existe peut-être encore.
const CANNOT_COMPLETE: i32 = -25204;

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXIsProcessTrustedWithOptions(options: CFTypeRef) -> u8;
    fn AXUIElementCreateSystemWide() -> CFTypeRef;
    fn AXUIElementCreateApplication(pid: i32) -> CFTypeRef;
    fn AXUIElementCopyAttributeValue(el: CFTypeRef, name: CFStringRef, out: *mut CFTypeRef) -> i32;
    fn AXUIElementSetAttributeValue(el: CFTypeRef, name: CFStringRef, value: CFTypeRef) -> i32;
    fn AXUIElementCopyElementAtPosition(app: CFTypeRef, x: f32, y: f32, out: *mut CFTypeRef) -> i32;
    fn AXUIElementSetMessagingTimeout(el: CFTypeRef, seconds: f32) -> i32;
    fn AXUIElementGetTypeID() -> usize;
    fn AXValueGetTypeID() -> usize;
    fn AXValueGetValue(value: CFTypeRef, kind: u32, out: *mut c_void) -> u8;
}

/// Accord Accessibilité. `ask` : macOS montre sa demande s'il n'est pas donné.
pub fn trusted(ask: bool) -> bool {
    let key = CFString::from_static_string("AXTrustedCheckOptionPrompt");
    let options = CFDictionary::from_CFType_pairs(&[(key, CFBoolean::from(ask))]);
    let ok = unsafe { AXIsProcessTrustedWithOptions(options.as_CFTypeRef()) != 0 };
    if ok {
        // Une app figée ne doit pas figer le suivi.
        static ONCE: std::sync::Once = std::sync::Once::new();
        ONCE.call_once(|| unsafe {
            let all = CFType::wrap_under_create_rule(AXUIElementCreateSystemWide());
            AXUIElementSetMessagingTimeout(all.as_CFTypeRef(), 0.4);
        });
    }
    ok
}

/// Pourquoi une lecture a échoué.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Miss {
    /// L'app est occupée : à relire plus tard.
    Busy,
    /// L'élément n'existe plus, ou n'a pas cette information.
    Gone,
}

/// Élément d'interface d'une autre app.
#[derive(Clone)]
pub struct El(CFType);

// SAFETY : un AXUIElement est un jeton immuable ; l'API s'appelle de n'importe quel fil.
unsafe impl Send for El {}

impl PartialEq for El {
    fn eq(&self, other: &El) -> bool {
        self.0 == other.0
    }
}

impl El {
    pub fn app(pid: i32) -> El {
        El(unsafe { CFType::wrap_under_create_rule(AXUIElementCreateApplication(pid)) })
    }

    fn get(&self, name: &'static str) -> Result<CFType, Miss> {
        let name = CFString::from_static_string(name);
        let mut out: CFTypeRef = std::ptr::null();
        let status =
            unsafe { AXUIElementCopyAttributeValue(self.0.as_CFTypeRef(), name.as_concrete_TypeRef(), &mut out) };
        match status {
            OK if !out.is_null() => Ok(unsafe { CFType::wrap_under_create_rule(out) }),
            CANNOT_COMPLETE => Err(Miss::Busy),
            _ => Err(Miss::Gone),
        }
    }

    fn of(value: CFType) -> Option<El> {
        (value.type_of() == unsafe { AXUIElementGetTypeID() }).then_some(El(value))
    }

    /// Élément sous un point de l'écran, parmi ceux de cette app.
    pub fn at(&self, x: f64, y: f64) -> Option<El> {
        let mut out: CFTypeRef = std::ptr::null();
        let status = unsafe { AXUIElementCopyElementAtPosition(self.0.as_CFTypeRef(), x as f32, y as f32, &mut out) };
        if status != OK || out.is_null() {
            return None;
        }
        El::of(unsafe { CFType::wrap_under_create_rule(out) })
    }

    pub fn parent(&self) -> Option<El> {
        self.get("AXParent").ok().and_then(El::of)
    }

    pub fn children(&self) -> Vec<El> {
        let Ok(list) = self.get("AXChildren") else { return Vec::new() };
        if list.type_of() != CFArray::<CFType>::type_id() {
            return Vec::new();
        }
        let list: CFArray<CFType> = unsafe { CFArray::wrap_under_get_rule(list.as_CFTypeRef() as _) };
        list.iter().take(40).filter_map(|c| El::of(c.clone())).collect()
    }

    pub fn role(&self) -> String {
        self.get("AXRole")
            .ok()
            .and_then(|v| v.downcast::<CFString>())
            .map(|s| s.to_string())
            .unwrap_or_default()
    }

    pub fn url(&self) -> Option<String> {
        let v = self.get("AXURL").ok()?;
        v.downcast::<CFURL>()
            .map(|u| u.get_string().to_string())
            .or_else(|| v.downcast::<CFString>().map(|s| s.to_string()))
    }

    pub fn position(&self) -> Result<(f64, f64), Miss> {
        const POINT: u32 = 1;
        let v = self.get("AXPosition")?;
        let mut p = CGPoint::new(0.0, 0.0);
        let ok = v.type_of() == unsafe { AXValueGetTypeID() }
            && unsafe { AXValueGetValue(v.as_CFTypeRef(), POINT, &mut p as *mut CGPoint as _) } != 0;
        if ok {
            Ok((p.x, p.y))
        } else {
            Err(Miss::Gone)
        }
    }

    pub fn size(&self) -> Result<(f64, f64), Miss> {
        const SIZE: u32 = 2;
        let v = self.get("AXSize")?;
        let mut s = CGSize::new(0.0, 0.0);
        let ok = v.type_of() == unsafe { AXValueGetTypeID() }
            && unsafe { AXValueGetValue(v.as_CFTypeRef(), SIZE, &mut s as *mut CGSize as _) } != 0;
        if ok {
            Ok((s.width, s.height))
        } else {
            Err(Miss::Gone)
        }
    }

    pub fn enable(&self, name: &'static str) {
        let name = CFString::from_static_string(name);
        unsafe {
            AXUIElementSetAttributeValue(
                self.0.as_CFTypeRef(),
                name.as_concrete_TypeRef(),
                CFBoolean::true_value().as_CFTypeRef(),
            );
        }
    }
}
