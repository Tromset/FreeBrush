// /telecharger : le .dmg de la dernière Release, servi par le site lui-même.
// Une nouvelle Release est prise en compte toute seule, sans redéployer le site.
const REPO = 'https://github.com/Tromset/FreeBrush';
const PAGE = `${REPO}/releases/latest`;

export default async () => {
  try {
    // GitHub redirige /releases/latest vers /releases/tag/v1.8.0 : on y lit la version,
    // sans passer par l'API et sa limite de 60 requêtes par heure et par adresse.
    const latest = await fetch(PAGE, { redirect: 'manual' });
    const version = /\/releases\/tag\/v(\d+(?:\.\d+)*)$/.exec(latest.headers.get('location') || '')?.[1];
    if (!version) throw new Error(`version introuvable (${latest.status})`);

    const name = `FreeBrush-${version}-universal.dmg`;
    const dmg = await fetch(`${REPO}/releases/download/v${version}/${name}`);
    if (!dmg.ok) throw new Error(`${name} : ${dmg.status}`);

    const headers = new Headers({
      'Content-Type': 'application/x-apple-diskimage',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'no-cache',
      'Netlify-CDN-Cache-Control': 'public, s-maxage=300',
    });
    const size = dmg.headers.get('content-length');
    if (size) headers.set('Content-Length', size);
    return new Response(dmg.body, { headers });
  } catch (err) {
    // .dmg pas encore en ligne, ou GitHub injoignable : la page de la Release prend le relais.
    console.error('Téléchargement :', err);
    return new Response(null, { status: 302, headers: { Location: PAGE, 'Cache-Control': 'no-store' } });
  }
};

export const config = { path: '/telecharger', method: 'GET', cache: 'manual' };
