// Icônes au trait (style Lucide, comme dans Handy).
window.FB_ICONS = (() => {
  const svg = (body) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  return {
    mouse: svg('<path d="M4.04 4.69a.5.5 0 0 1 .65-.65l16 6.5a.5.5 0 0 1-.06.95l-6.13 1.58a2 2 0 0 0-1.43 1.43l-1.58 6.13a.5.5 0 0 1-.95.06z"/>'),
    select: svg('<circle cx="12" cy="12" r="9"/><path d="M22 12h-4"/><path d="M6 12H2"/><path d="M12 6V2"/><path d="M12 22v-4"/>'),
    rotate: svg('<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>'),
    copy: svg('<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>'),
    grip: svg('<circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/>'),
    move: svg('<path d="M12 2v20"/><path d="m15 19-3 3-3-3"/><path d="m19 9 3 3-3 3"/><path d="M2 12h20"/><path d="m5 9-3 3 3 3"/><path d="m9 5 3-3 3 3"/>'),
    scale: svg('<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/>'),
    pen: svg('<path d="M21.17 6.81a1 1 0 0 0-3.98-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>'),
    highlighter: svg('<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>'),
    arrow: svg('<path d="M7 17 17 7"/><path d="M7 7h10v10"/>'),
    rect: svg('<rect x="3" y="3" width="18" height="18" rx="2"/>'),
    line: svg('<path d="M5 19 19 5"/>'),
    arrow2: svg('<path d="M6 18 18 6"/><path d="M10 6h8v8"/><path d="M14 18H6v-8"/>'),
    triangle: svg('<path d="M12 3.5 21.5 20h-19z"/>'),
    diamond: svg('<path d="M12 2.5 21.5 12 12 21.5 2.5 12z"/>'),
    star: svg('<path d="M11.53 2.3a.53.53 0 0 1 .94 0l2.31 4.68a2.12 2.12 0 0 0 1.6 1.16l5.16.75a.53.53 0 0 1 .3.9l-3.74 3.65a2.12 2.12 0 0 0-.61 1.87l.88 5.14a.53.53 0 0 1-.77.56l-4.62-2.43a2.12 2.12 0 0 0-1.97 0L6.4 21.01a.53.53 0 0 1-.77-.56l.88-5.14a2.12 2.12 0 0 0-.61-1.88L2.16 9.8a.53.53 0 0 1 .3-.9l5.16-.76a2.12 2.12 0 0 0 1.6-1.16z"/>'),
    shapes: svg('<path d="M8.3 10a.7.7 0 0 1-.63-1.08L11.4 3a.7.7 0 0 1 1.2-.04L16.3 8.9a.7.7 0 0 1-.57 1.1Z"/><rect x="3" y="14" width="7" height="7" rx="1"/><circle cx="17.5" cy="17.5" r="3.5"/>'),
    // Éclaboussure de peinture : le mode sticky (les dessins collent à la fenêtre).
    splash: svg('<path d="M12.2 5.2c1 0 1.3 2 2.3 2.4 1 .4 2.4-1.1 3.2-.4.8.7-.5 2.4-.2 3.4.3 1 2.3 1.3 2.2 2.4-.1 1.1-2.2 1-2.8 1.9-.6.9.3 2.8-.7 3.4-1 .6-2.3-1.1-3.4-1.1-1.2 0-2.2 1.7-3.3 1.2-1.1-.5-.4-2.5-1.1-3.3-.7-.8-2.8-.6-3-1.7-.2-1.1 1.8-1.6 2-2.6.2-1-1.3-2.5-.6-3.3.8-.8 2.3.5 3.3 0 1-.5 1.1-2.3 2.1-2.3z"/><circle cx="4.2" cy="6.4" r=".9"/><circle cx="4.6" cy="19.4" r="1.4"/><circle cx="20.2" cy="20.2" r=".8"/>'),
    ellipse: svg('<circle cx="12" cy="12" r="9.5"/>'),
    text: svg('<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>'),
    eraser: svg('<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>'),
    undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    redo: svg('<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
    trash: svg('<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>'),
    alignLeft: svg('<path d="M15 12H3"/><path d="M17 18H3"/><path d="M21 6H3"/>'),
    alignCenter: svg('<path d="M17 12H7"/><path d="M19 18H5"/><path d="M21 6H3"/>'),
    alignRight: svg('<path d="M21 12H9"/><path d="M21 18H7"/><path d="M21 6H3"/>'),
    chevron: svg('<path d="m6 9 6 6 6-6"/>'),
    minus: svg('<path d="M5 12h14"/>'),
    plus: svg('<path d="M5 12h14"/><path d="M12 5v14"/>'),
    search: svg('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>'),
    x: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
    keyboard: svg('<rect width="20" height="16" x="2" y="4" rx="2"/><path d="M6 8h.01"/><path d="M10 8h.01"/><path d="M14 8h.01"/><path d="M18 8h.01"/><path d="M8 12h.01"/><path d="M12 12h.01"/><path d="M16 12h.01"/><path d="M7 16h10"/>'),
    palette: svg('<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.55-2.5 5.55-5.55C21.97 6.01 17.46 2 12 2z"/>'),
    pipette: svg('<path d="m2 22 1-1h3l9-9"/><path d="M3 21v-3l9-9"/><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z"/>'),
    info: svg('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>'),
    terminal: svg('<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>'),
  };
})();

// Logo : pinceau bleu ciel au contour marine, même géométrie que l'icône de l'app.
window.FB_LOGO = (size = 28) => `
<svg width="${size}" height="${size}" viewBox="8 8 48 48" aria-hidden="true" class="logo">
  <g stroke-linecap="round" fill="none">
    <path d="M44 14 30 28" stroke="var(--color-logo-stroke)" stroke-width="12.6"/>
    <circle cx="24" cy="36" r="9.8" fill="var(--color-logo-stroke)"/>
    <path d="M24 36 17 45" stroke="var(--color-logo-stroke)" stroke-width="7.6"/>
    <path d="M14 51 31 48.5" stroke="var(--color-logo-stroke)" stroke-width="8.4"/>
    <path d="M44 14 30 28" stroke="var(--color-logo-primary)" stroke-width="9"/>
    <circle cx="24" cy="36" r="8" fill="var(--color-logo-primary)"/>
    <path d="M24 36 17 45" stroke="var(--color-logo-primary)" stroke-width="4"/>
    <path d="M14 51 31 48.5" stroke="var(--color-logo-primary)" stroke-width="4.8"/>
  </g>
</svg>`;
