# FreeBrush

App Mac (Tauri : cœur Rust, pages en HTML/CSS/JS) pour dessiner par-dessus l'écran. Installation : [README.md](README.md). Fonctionnement, compilation, publication et rôle de chaque fichier : [DOCUMENTATION.md](DOCUMENTATION.md).

## Vocabulaire

Ce sont les mots de l'auteur du projet. Comprends ses demandes avec eux et emploie-les dans tes réponses. Le code, l'interface et la documentation gardent parfois d'autres noms : ne les renomme pas sans qu'on te le demande.

### Les mots à ne pas confondre

| Mot | Sens | Dans le code |
| --- | --- | --- |
| **Chevalet** | la barre d'outils en pilule du mode dessin ; elle se déplace par sa poignée | `#bar`, `src/overlay/` |
| **Fenêtre principale** | la fenêtre de l'app, appelée « Réglages » dans la documentation | `src/settings/` |
| **Sidebar** | la barre de gauche de la fenêtre principale | `.sidebar` |
| **Onglet** | tout ce qui, dans une barre (chevalet ou sidebar), s'étend ou mène à une autre page, comme un onglet de navigateur | voir ci-dessous |

Il y a deux familles d'onglets :

- **dans le chevalet** : Texte (`#textbar`), Couleurs (`#color-pop`), Formes (`#shape-pop`), Gomme (`#eraser-pop`). Le code et la documentation disent « barre Texte », « panneau », « palette » ou « signet » ;
- **dans la sidebar** : Général, Tuto, Dessin, Raccourcis, À propos (`data-section`).

Sticky, Toile et Souris ne sont pas des onglets mais des **boutons** du chevalet : ils activent quelque chose sans rien déplier.

Si « l'onglet » peut désigner les deux familles (« l'onglet Texte » est dans le chevalet, « l'onglet Dessin » dans la sidebar) et que le contexte ne tranche pas, demande.

### Le dessin

| Mot | Sens | Dans le code |
| --- | --- | --- |
| **Mode dessin** | l'état où l'on dessine sur l'écran (`⌃⇧D`) | `enter_draw`, `exit_draw` |
| **Calque** | la couche transparente plein écran qui porte les dessins et le chevalet | `overlay` |
| **Élément** | tout ce qui est posé : trait, forme, texte, image | `strokes` |
| **Sticky** (`S`) | le dessin colle à la fenêtre ou à la page web qui est dessous ; bouton éclaboussure | `sticky`, `pin`, `page-link.js`, `page-module.js` |
| **Toile** (`B`) | la feuille claire ou sombre posée sur l'écran, avec zoom et images | `board`, `board.js` |
| **Souris** (`M`) | le dessin est en pause, les clics vont aux autres apps | `mouse` |
| **Formes** (`F`) | les 8 formes, derrière un seul bouton | `SHAPES` |
| **Gomme** (`E`) | deux modes : « forme entière » et « au passage » | `object`, `partial` |

### Autour de l'app

| Mot | Sens |
| --- | --- |
| **L'app** | tout FreeBrush, sauf le site |
| **Le site** | `docs/`, hébergé sur Netlify |
| **La démo** | le faux Mac animé du site (`docs/demo.js`) |
| **Le tuto** | l'onglet Tuto de la fenêtre principale (`src/settings/tutorial.js`) ; le README en a une version écrite |
| **Release** | une version publiée sur GitHub avec son `.dmg` |
| **Publie** | change le numéro de version et ouvre la pull request ; l'auteur fusionne, puis fait le `.dmg` et la Release sur son Mac (voir « Publier une version » dans DOCUMENTATION.md) |
