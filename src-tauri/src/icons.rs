// Icône de la barre de menus, dessinée en code comme avant (pas de fichier binaire) :
// le coup de peinture en « f » du logo, en image « template » que macOS recolore selon la barre.

fn seg_dist(px: f64, py: f64, ax: f64, ay: f64, bx: f64, by: f64) -> f64 {
    let (dx, dy) = (bx - ax, by - ay);
    let t = (((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)).clamp(0.0, 1.0);
    (px - (ax + t * dx)).hypot(py - (ay + t * dy))
}

// Courbes de Bézier du logo, dans un repère 64x64 (mêmes valeurs que scripts/make-icon.js).
const START: (f64, f64) = (46.5, 16.5);
const CURVES: [[f64; 6]; 4] = [
    [40.0, 11.5, 34.5, 14.5, 33.0, 23.5],
    [31.0, 35.5, 30.5, 50.0, 21.5, 50.0],
    [12.5, 50.0, 12.5, 38.0, 25.3, 34.4],
    [34.0, 32.0, 42.0, 33.5, 49.5, 30.2],
];

fn points() -> Vec<(f64, f64)> {
    const STEPS: usize = 16;
    let mut out = vec![START];
    for [x1, y1, x2, y2, x3, y3] in CURVES {
        let (x0, y0) = out[out.len() - 1];
        for i in 1..=STEPS {
            let t = i as f64 / STEPS as f64;
            let u = 1.0 - t;
            let mix = |a: f64, b: f64, c: f64, d: f64| {
                u * u * u * a + 3.0 * u * u * t * b + 3.0 * u * t * t * c + t * t * t * d
            };
            out.push((mix(x0, x1, x2, x3), mix(y0, y1, y2, y3)));
        }
    }
    out
}

/// Icône 18 pt au double de résolution : (RGBA, largeur, hauteur).
pub fn tray_icon() -> (Vec<u8>, u32, u32) {
    const UNITS: f64 = 18.0;
    const SCALE: f64 = 2.0;
    let k = 48.0 / 18.0;
    let pts = points();
    let sdf = |x: f64, y: f64| {
        let (x, y) = (8.0 + x * k, 8.0 + y * k);
        let d = pts
            .windows(2)
            .map(|p| seg_dist(x, y, p[0].0, p[0].1, p[1].0, p[1].1))
            .fold(f64::INFINITY, f64::min);
        (d - 3.1) / k
    };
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
    fn le_logo_est_dessine() {
        let (buf, w, h) = super::tray_icon();
        assert_eq!((w, h), (36, 36));
        let opaque = buf.chunks(4).filter(|p| p[3] > 128).count();
        assert!(opaque > 100 && opaque < 900, "{opaque} pixels opaques");
    }
}
