# FreeBrush

Dessine, surligne et annote directement sur ton écran. L'interface reprend la DA de [Handy](https://handy.computer) : palette rose `#faa2ca` / prune `#382731`, fond `#fbfbfb` / `#2c2b29`, barre latérale de 160 px, cartes à bord fin et barre d'outils en « pilule » comme l'overlay d'enregistrement de Handy.

## Lancer

```bash
npm install      # une seule fois
npm start        # premier lancement
npm link         # une seule fois : installe la commande `free-brush`
```

Ensuite, depuis n'importe quel terminal :

| Commande            | Effet                                              |
| ------------------- | -------------------------------------------------- |
| `free-brush`        | lance l'app (ou ouvre les réglages si elle tourne) |
| `free-brush draw`   | active / désactive le mode dessin                  |
| `free-brush clear`  | efface les dessins                                 |
| `free-brush quit`   | quitte l'app                                       |

FreeBrush vit dans la barre de menus (icône pinceau). Fermer la fenêtre ne quitte pas l'app.

## Compiler en vraie app macOS

```bash
npm run build           # → dist/FreeBrush-darwin-arm64/FreeBrush.app
npm run build:install   # compile puis installe dans /Applications
```

Quand `/Applications/FreeBrush.app` existe, la commande `free-brush` lance l'app installée. `free-brush --dev` force le lancement des sources. Après une modification du code, relance `npm run build:install`.

L'app est signée « ad hoc » (signature locale, sans compte développeur Apple) : elle tourne sur ce Mac. Pour la distribuer à d'autres, il faudrait la signer avec un certificat Developer ID et la notariser.

## Mode dessin

Le raccourci par défaut est **⌃⇧D** (Control + Maj + D). Cette combinaison ne fait rien par défaut sur macOS. Tu peux la changer dans **Réglages → Général**.

| Touche          | Action                                  |
| --------------- | --------------------------------------- |
| `P`             | stylo                                   |
| `H`             | surligneur                              |
| `A`             | flèche                                  |
| `R`             | rectangle                               |
| `O`             | ellipse                                 |
| `E`             | gomme (efface trait par trait)          |
| `1` à `8`       | couleurs                                |
| `[` / `]`       | épaisseur                               |
| `⇧` maintenu    | contraindre (angle de 15°, carré, cercle) |
| `⌘Z` / `⌘⇧Z`    | annuler / rétablir                      |
| `C`             | tout effacer                            |
| `Échap`         | quitter le mode dessin                  |

Option **Garder les dessins en sortant** : après `Échap`, les traits restent affichés et les clics passent au travers.

## Structure

```
bin/free-brush.js     commande terminal (lance Electron en arrière-plan)
src/main.js           process principal : raccourci global, overlay, barre de menus, réglages
src/overlay/          calque transparent plein écran + barre d'outils
src/settings/         fenêtre de réglages
src/shared/theme.css  jetons de couleur de Handy
```

Les réglages sont enregistrés dans `~/Library/Application Support/FreeBrush/settings.json`.
