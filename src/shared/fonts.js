// Polices de l'outil Texte. Pas de CDN (la CSP l'interdit) : on s'appuie sur des piles
// de polices système, plus, à la demande, les polices installées sur la machine.
window.FB_FONTS = (() => {
  const PRESETS = [
    { id: 'system', label: 'Système', stack: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
    {
      id: 'rounded',
      label: 'Arrondie',
      stack: 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif',
    },
    { id: 'serif', label: 'Serif', stack: 'ui-serif, "New York", Georgia, "Times New Roman", serif' },
    { id: 'mono', label: 'Machine à écrire', stack: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace' },
    { id: 'hand', label: 'Manuscrite', stack: '"Bradley Hand", "Segoe Print", "Comic Sans MS", cursive' },
    {
      id: 'marker',
      label: 'Feutre',
      stack: '"Marker Felt", "Chalkboard SE", "Segoe Print", "Comic Sans MS", cursive',
    },
    { id: 'display', label: 'Affiche', stack: 'Impact, Haettenschweiler, "Arial Black", sans-serif' },
  ];
  const LOCAL = 'local:';

  const quote = (family) => `"${String(family).replace(/["\\]/g, '')}"`;
  const isLocal = (id) => typeof id === 'string' && id.startsWith(LOCAL);
  const localId = (family) => LOCAL + family;

  function stackOf(id) {
    const preset = PRESETS.find((f) => f.id === id);
    if (preset) return preset.stack;
    if (isLocal(id)) return `${quote(id.slice(LOCAL.length))}, system-ui, sans-serif`;
    return PRESETS[0].stack;
  }

  function labelOf(id) {
    const preset = PRESETS.find((f) => f.id === id);
    if (preset) return preset.label;
    if (isLocal(id)) return id.slice(LOCAL.length);
    return PRESETS[0].label;
  }

  // Polices installées (Local Font Access API). Demande une action de l'utilisateur.
  let cache = null;
  async function loadLocal() {
    if (cache) return cache;
    if (typeof window.queryLocalFonts !== 'function') return [];
    try {
      const fonts = await window.queryLocalFonts();
      cache = [...new Set(fonts.map((f) => f.family))]
        .filter((f) => f && !f.startsWith('.'))
        .sort((a, b) => a.localeCompare(b, 'fr'));
      return cache;
    } catch {
      return [];
    }
  }

  return { PRESETS, stackOf, labelOf, isLocal, localId, loadLocal };
})();
