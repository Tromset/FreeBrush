// Icône de la barre de menus, dessinée en code comme avant (pas de fichier binaire) :
// un pinceau au trait, en image « template » que macOS recolore selon la barre.

fn seg_dist(px: f64, py: f64, ax: f64, ay: f64, bx: f64, by: f64) -> f64 {
    let (dx, dy) = (bx - ax, by - ay);
    let t = (((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)).clamp(0.0, 1.0);
    (px - (ax + t * dx)).hypot(py - (ay + t * dy))
}

// Géométrie du pinceau dans un repère 64x64.
fn brush_body(x: f64, y: f64) -> f64 {
    (seg_dist(x, y, 44.0, 14.0, 30.0, 28.0) - 4.5) // manche
        .min((x - 24.0).hypot(y - 36.0) - 8.0) // touffe
        .min(seg_dist(x, y, 24.0, 36.0, 17.0, 45.0) - 2.0) // pointe
}

fn brush_stroke(x: f64, y: f64) -> f64 {
    seg_dist(x, y, 14.0, 51.0, 31.0, 48.5) - 2.4 // trace de peinture
}

/// Icône 18 pt au double de résolution : (RGBA, largeur, hauteur).
pub fn tray_icon() -> (Vec<u8>, u32, u32) {
    const UNITS: f64 = 18.0;
    const SCALE: f64 = 2.0;
    let k = 48.0 / 18.0;
    let sdf = |x: f64, y: f64| brush_body(8.0 + x * k, 8.0 + y * k).min(brush_stroke(8.0 + x * k, 8.0 + y * k)) / k;
    let px = (UNITS * SCALE) as u32;
    let mut buf = vec![0u8; (px * px * 4) as usize];
    for j in 0..px {
        for i in 0..px {
            let (x, y) = ((i as f64 + 0.5) / SCALE, (j as f64 + 0.5) / SCALE);
            let cov = (0.5 - sdf(x, y) * SCALE).clamp(0.0, 1.0);
            let o = ((j * px + i) * 4) as usize;
            buf[o + 3] = (cov * 255.0).round() as u8;
        }
    }
    (buf, px, px)
}

#[cfg(test)]
mod tests {
    #[test]
    fn le_pinceau_est_dessine() {
        let (buf, w, h) = super::tray_icon();
        assert_eq!((w, h), (36, 36));
        let opaque = buf.chunks(4).filter(|p| p[3] > 128).count();
        assert!(opaque > 100 && opaque < 900, "{opaque} pixels opaques");
    }
}
