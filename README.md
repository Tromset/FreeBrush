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
| `free-brush write`  | ouvre le mode dessin directement sur l'outil Texte |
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
| `T`             | texte (voir plus bas)                   |
| `E`             | gomme (efface trait par trait)          |
| `1` à `8`       | couleurs                                |
| `[` / `]`       | épaisseur                               |
| `⇧` maintenu    | contraindre (angle de 15°, carré, cercle) |
| `⌘Z` / `⌘⇧Z`    | annuler / rétablir                      |
| `C`             | tout effacer                            |
| `Échap`         | quitter le mode dessin                  |

## Écrire au clavier

Avec l'outil **Texte** (`T`, ou `free-brush write`, ou « Écrire sur l'écran » dans la barre de menus) :

- clique n'importe où puis tape, ou tape directement : le texte démarre sous le pointeur ;
- `↩` passe à la ligne, `Échap` (ou un clic ailleurs) valide ;
- clique sur un texte existant pour le modifier, glisse-le pour le déplacer ; la gomme l'efface d'un coup.

Tant que l'outil Texte est actif, les lettres écrivent au lieu de changer d'outil : passe par la barre pour en changer.

La barre Texte, au-dessus de la barre d'outils, règle :

| Réglage    | Détail                                                                    |
| ---------- | ------------------------------------------------------------------------- |
| Police     | 7 polices prêtes (Système, Arrondie, Serif, Machine à écrire, Manuscrite, Feutre, Affiche) + toutes les polices installées, avec recherche |
| Taille     | 8 à 200 px (`−` / `+`, champ numérique, `⌘−` / `⌘+`)                     |
| Style      | gras `⌘B`, italique `⌘I`, souligné `⌘U`                                   |
| Alignement | gauche, centre, droite                                                    |
| Fond       | aucun, contour (lisible sur tout fond), léger, plein                      |
| Couleur    | celle de la palette (`1` à `8` hors outil Texte)                          |

Le style choisi est mémorisé et sert de défaut ; il se règle aussi dans **Réglages → Dessin → Texte**, avec un aperçu.

Option **Garder les dessins en sortant** : après `Échap`, les traits restent affichés et les clics passent au travers.

## Structure

```
bin/free-brush.js     commande terminal (lance Electron en arrière-plan)
src/main.js           process principal : raccourci global, overlay, barre de menus, réglages
src/overlay/          calque transparent plein écran + barre d'outils
src/settings/         fenêtre de réglages
src/shared/fonts.js   polices de l'outil Texte (préréglages + polices installées)
src/shared/theme.css  jetons de couleur de Handy
```

Les réglages sont enregistrés dans `~/Library/Application Support/FreeBrush/settings.json`.
