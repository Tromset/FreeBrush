# Documentation de FreeBrush

Tout le détail : réglages, outils, compilation, publication. Pour simplement installer l'app, le [README](README.md) suffit.

Dessine et annote directement sur ton écran. L'interface reprend la structure de [Handy](https://handy.computer), passée au bleu : bleu ciel `#8db9ff` / marine `#1c2a48`, accent `#2563eb`, fond `#fbfbfb` / `#2c2b29`, barre latérale de 160 px, cartes à bord fin et barre d'outils en « pilule » comme l'overlay d'enregistrement de Handy.

## Installer

Télécharge le `.dmg` depuis [freebrush.netlify.app](https://freebrush.netlify.app) ou depuis la [dernière Release](https://github.com/Tromset/FreeBrush/releases/latest), puis glisse FreeBrush dans **Applications**. Ensuite, l'app se met à jour d'un clic (**Réglages → À propos → Installer**).

## Compatibilité

FreeBrush tourne à partir de **macOS 12 (Monterey)**, testé pour la 12.7.6 et la 12.7.8, sur Mac Intel et Apple Silicon.

- Le cœur de l'app est en **Rust** avec [Tauri 2](https://tauri.app) : l'app est bien plus légère qu'avec Electron (pas de Chromium embarqué, elle utilise le moteur web de macOS). Elle déclare macOS 12 comme minimum, et la compilation le vérifie.
- Rust : installe-le une fois avec `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y`. Il sert à compiler l'app (`npm start`, `npm run build`, `freebrush update`).
- Les pages utilisent le moteur web de macOS, celui de Safari 15 sur Monterey : pas de `color-mix()` ni d'autres nouveautés CSS ou JavaScript qu'il ne connaît pas (sur macOS 12.7.6, `color-mix()` rendait la barre d'outils transparente).
- La taille de l'écran et la place du Dock sont lues dans `NSScreen`, en points : sur certains Mac (résolution « mise à l'échelle », écran externe), les mesures de Tauri laissaient la fenêtre de dessin trop petite et la barre d'outils bloquée loin du Dock.
- Node.js : prends la version **22 LTS**. Node 24 et plus exige macOS 13.5 et ne s'installe pas sur Monterey.

## Lancer

```bash
npm install      # une seule fois
npm start        # premier lancement (compile le cœur Rust, quelques minutes la première fois)
npm link         # une seule fois : installe la commande `freebrush`
```

Ensuite, depuis n'importe quel terminal (`free-brush` marche aussi) :

| Commande                  | Effet                                                   |
| ------------------------- | ------------------------------------------------------- |
| `freebrush`               | lance l'app (ou ouvre les réglages si elle tourne)      |
| `freebrush draw`          | active / désactive le mode dessin                       |
| `freebrush write`         | ouvre le mode dessin directement sur l'outil Texte      |
| `freebrush clear`         | efface les dessins                                      |
| `freebrush quit`          | quitte l'app                                            |
| `freebrush update`        | met à jour le code **et** FreeBrush.app, puis la relance |
| `freebrush dmg`           | crée un `.dmg` à partager (voir plus bas)               |
| `freebrush dir`           | affiche le dossier du code (`cd "$(freebrush dir)"`)    |
| `freebrush update --check`| dit s'il y a une mise à jour, sans rien installer       |
| `freebrush --version`     | version du code et de l'app installée                   |

FreeBrush vit dans la barre de menus (icône « f »). Fermer la fenêtre ne quitte pas l'app.

## Compiler en vraie app macOS

```bash
npm run build           # → dist/FreeBrush-darwin-arm64/FreeBrush.app
npm run build:install   # compile puis installe dans /Applications
```

Quand `/Applications/FreeBrush.app` existe, la commande `freebrush` lance l'app installée. `freebrush --dev` force le lancement des sources. Après une modification du code, relance `npm run build:install`.

## Mettre à jour

### Depuis l'app

À partir de la 1.8.0, FreeBrush demande à GitHub la dernière Release quand la fenêtre de réglages s'ouvre (ou avec « Rechercher une mise à jour… » dans la barre de menus). Une pastille bleue sur **À propos** signale une nouvelle version ; **Installer** la télécharge, la vérifie, remplace l'app et la relance.

- Seul un `.dmg` universel joint à une Release de ce dépôt est accepté. Son empreinte SHA-256 (donnée par GitHub), sa signature, son identifiant, sa version et le macOS minimum sont contrôlés avant de toucher à l'app installée ; au moindre écart, l'ancienne reste en place.
- L'app étant signée « ad hoc », macOS peut redemander les autorisations du mode sticky (**Accessibilité**, **Automatisation**, **Enregistrement de l'écran**) après une mise à jour, et l'autorisation **Gestion des apps** pour remplacer FreeBrush.
- Le code est dans `src-tauri/src/update.rs`.

### Depuis le code

```bash
freebrush update
```

La commande, dans l'ordre :

1. récupère les nouveautés du dépôt (`git pull`, tes modifications locales sont mises de côté puis réappliquées) ;
2. relance `npm install` si les dépendances ont changé, et `npm link` si de nouvelles commandes sont apparues ;
3. recompile `FreeBrush.app` et la réinstalle dans `/Applications`, seulement si elle n'est pas déjà à la dernière version ;
4. relance FreeBrush si elle tournait.

Options : `--check` (regarder sans installer), `--force` (recompiler l'app même si elle semble à jour), `--no-app` (mettre à jour le code seulement).

Chaque `.app` compilée garde la révision du code dont elle sort (`Contents/Resources/freebrush-commit`) : c'est ce qui permet de savoir si elle est en retard.

**La première fois**, la commande `update` n'existe pas encore chez toi : fais une fois `git pull && npm link` dans le dossier FreeBrush, puis `freebrush update`.

## Publier une version

Le site et le bouton de mise à jour lisent la dernière Release : une version n'existe pour eux qu'une fois son `.dmg` en ligne.

1. augmente la version dans `package.json`, `package-lock.json`, `src-tauri/Cargo.toml` et `src-tauri/Cargo.lock` ;
2. fusionne sur `main` ;
3. sur un Mac, `freebrush update --no-app` puis `freebrush dmg` : le `.dmg` universel s'affiche dans le Finder ;
4. crée [une nouvelle Release](https://github.com/Tromset/FreeBrush/releases/new) au tag `v<version>` (`v2.1.1`, sans point après le « v » : `freebrush dmg` affiche le bon) et joins-y le `.dmg` sans le renommer (pas `--native` : seul l'universel est proposé).

Aucune action GitHub ne tourne sur ce dépôt : avant de publier, lance `npm test` et `npm run test:page` sur le Mac. Netlify, lui, redéploie le site tout seul à chaque fusion.

## Le site

`docs/` est une page statique, sans compilation, hébergée sur Netlify à l'adresse https://freebrush.netlify.app (réglages dans `netlify.toml`). Son bouton pointe vers `/telecharger` (`netlify/edge-functions/telecharger.js`), qui sert le `.dmg` de la dernière Release depuis le site : une nouvelle version y apparaît en 5 minutes au plus, sans redéployer.

- `docs/paint.js` : la peinture en relief (WebGL, sans bibliothèque) de l'accueil et de la fin de page. Sans WebGL, un soulignement en SVG la remplace.
- `docs/demo.js` et `docs/demo.css` : le faux Mac où FreeBrush joue seul, puis se laisse essayer. Si un outil de l'app change, pense à la démo.
- `docs/site.js` : la mise en scène (traits, clavier, installation) et le numéro de version.
- `docs/og.jpg` : l'image des liens partagés, une capture de l'accueil en 1200 × 630.

Comme l'app, le site doit marcher dans Safari 15, et sans animation quand « Réduire les animations » est coché.

## Partager FreeBrush (.dmg)

```bash
freebrush dmg             # → dist/FreeBrush-2.1.1-universal.dmg (tous les Mac), affiché dans le Finder
freebrush dmg --native    # → seulement pour ce type de Mac (Apple Silicon ou Intel), deux fois plus léger
```

Ça marche depuis n'importe quel terminal. Depuis le dossier du code, `npm run build:dmg` et `npm run build:dmg:universal` font la même chose.

Le `.dmg` contient l'app, un raccourci vers **Applications** (on glisse l'une sur l'autre) et une notice « Si macOS bloque l'ouverture ».

L'app est signée « ad hoc » (signature locale, sans compte développeur Apple) : elle tourne sur ce Mac. Sur un autre Mac, macOS bloque donc la première ouverture. Sur Monterey, le plus simple est un clic droit sur l'app → **Ouvrir** ; sinon « Ouvrir quand même » dans **Préférences Système → Sécurité et confidentialité → Général** (macOS 12) ou **Réglages Système → Confidentialité et sécurité** (macOS 13 et plus). La notice du `.dmg` l'explique. Si macOS dit que l'app est « endommagée », cette commande retire le marquage de quarantaine posé au téléchargement :

```sh
xattr -dr com.apple.quarantine /Applications/FreeBrush.app
```

Pour supprimer cet avertissement, il faudrait signer l'app avec un certificat Developer ID (compte Apple Developer, 99 $/an) et la notariser.

## Mode dessin

Le raccourci par défaut est **⌃⇧D** (Control + Maj + D). Cette combinaison ne fait rien par défaut sur macOS. Tu peux la changer dans **Réglages → Général**.

| Touche          | Action                                  |
| --------------- | --------------------------------------- |
| `M`             | souris : cliquer et écrire dans les autres apps (voir plus bas) |
| `V`             | sélection, icône en forme de mire (voir plus bas) |
| `P`             | stylo                                   |
| `F`             | signet **Formes** (voir plus bas)       |
| `L` / `A`       | ligne / flèche                          |
| `R` / `O`       | rectangle / ellipse                     |
| `S`             | mode **sticky** (voir plus bas)         |
| `B`             | **toile** (voir plus bas)               |
| `T`             | texte (voir plus bas)                   |
| `E`             | gomme ; encore `E` : change de mode (voir plus bas) |
| `1` à `8`       | couleurs de la palette                  |
| `K`             | palette de couleurs (voir plus bas)     |
| `[` / `]`       | épaisseur                               |
| `⇧` + glisser   | sélectionner au rectangle, depuis n'importe quel outil |
| `⇧` pendant un tracé | contraindre (angle de 15°, carré, cercle) |
| `⌘Z` / `⌘⇧Z`    | annuler / rétablir                      |
| `C`             | tout effacer                            |
| `Échap`         | désélectionner, sinon quitter le mode dessin |

## Langue

**Réglages → Général → Langue** : celle du système (par défaut), ou français, anglais, espagnol, allemand, italien, portugais. Le changement est immédiat dans la fenêtre, la barre d'outils et les menus, sans toucher aux dessins. Si aucune langue du système n'est traduite, l'app s'affiche en anglais.

Le français des sources sert de clé dans `src/lang/*.json` (règles en tête de `src/shared/i18n.js`). Quand un texte de l'app change, mets à jour sa clé dans les cinq fichiers : sans elle, il reste en français. `npm test` vérifie que les fichiers ont les mêmes clés. La question de macOS sur le contrôle du navigateur (`src-tauri/Info.plist`) et la commande `freebrush` restent en français.

## Tablette graphique

FreeBrush reconnaît les tablettes à stylet (Wacom, Huion, XP-Pen, un iPad en Sidecar…) dès que leur pilote est installé. Rien à brancher dans l'app : le stylet dessine, et le premier passage du stylet est signalé dans **Réglages → Dessin → Tablette graphique**.

| Réglage            | Détail                                                                 |
| ------------------ | ---------------------------------------------------------------------- |
| Pression du stylet | avec le stylo, le trait s'épaissit quand on appuie (de 0,2 à 1,8 fois l'épaisseur choisie, qui correspond à un appui moyen) |
| Réponse            | douce (le trait s'épaissit dès qu'on effleure), normale, ferme (il faut appuyer) |
| Gomme du stylet    | retourner le stylet, ou appuyer sur son bouton gomme, efface quel que soit l'outil ; l'anneau du curseur passe en gomme |

Sur macOS, le moteur web présente le stylet comme une souris, sans pression : le cœur Rust lit donc la pression et le bout du stylet dans les événements de la tablette (`src-tauri/src/macos.rs`) et les passe à l'overlay. Sur Windows, la pression vient directement du navigateur intégré. Les formes, flèches et textes gardent une épaisseur fixe ; un trait à pression se déplace, se redimensionne et pivote comme les autres.

## Barre d'outils

La barre se déplace : attrape-la par sa **poignée** (les six points à gauche) ou par un espace vide, et pose-la où tu veux. Sa place est mémorisée et suit la taille de l'écran. Dans la moitié haute de l'écran, la barre Texte et les panneaux s'ouvrent en dessous ; la barre reste toujours entière à l'écran.

Double-clic sur la poignée : elle revient à la position choisie dans **Réglages → Général** (« En bas » ou « En haut », qui la remettent aussi en place).

## Palette de couleurs

Toutes les couleurs sont rangées dans le bouton palette de la barre (ou `K`) : la barre ne garde que ce bouton, dont la pastille montre la couleur actuelle ; il porte l'anneau bleu quand cette couleur n'est pas l'une des 8.

| Réglage            | Détail                                                                 |
| ------------------ | ---------------------------------------------------------------------- |
| Roue chromatique   | la teinte autour, la saturation vers le bord ; clic ou glisser          |
| Luminosité, saturation | curseurs, la piste montre la plage parcourue                       |
| Opacité            | 5 à 100 %, pour tous les outils (une flèche ou un texte reste d'un seul tenant) |
| Hex et RVB         | saisie directe (`#2563EB`, `25E`, ou trois valeurs de 0 à 255)          |
| Pipette            | prend la couleur de n'importe quel pixel de l'écran (sur Mac, la loupe de macOS ; `Échap` annule) |
| Avant / après      | la moitié gauche de l'aperçu revient à la couleur d'ouverture          |
| Harmonies          | opposée, voisines, triade, carré, nuances : calculées depuis la couleur choisie |
| Récentes           | les 10 dernières couleurs utilisées hors palette                       |
| Palette `1`–`8`    | en tête du panneau ; clic droit sur une case : elle prend la couleur actuelle ; « Rétablir » remet les couleurs d'origine |

Avec une sélection, chaque changement de couleur ou d'opacité s'applique à tous les éléments choisis, en direct, et s'annule d'un seul `⌘Z`. La couleur, l'opacité, la palette et les couleurs récentes sont mémorisées ; elles se règlent aussi dans **Réglages → Dessin** (où « + » ouvre le sélecteur de couleurs du système).

## Formes

Toutes les formes tiennent dans un seul bouton de la barre, le signet **Formes** (`F`) : il montre la forme active, un clic la reprend et ouvre le panneau.

| Réglage      | Détail                                                                  |
| ------------ | ----------------------------------------------------------------------- |
| Forme        | ligne, flèche, double flèche, rectangle, ellipse, triangle, losange, étoile |
| Trait        | plein, tirets, pointillés                                               |
| Remplissage  | aucun, léger, plein (formes fermées)                                    |
| Coins        | droits ou arrondis (rectangle)                                          |
| Épaisseur    | 2 à 18 px                                                               |

Un aperçu en haut du panneau montre la forme avec la couleur, l'opacité et l'épaisseur actuelles. Avec une sélection, le panneau change les formes choisies : un rectangle devient une étoile, une flèche une ligne, un trait passe en pointillés, en une seule étape d'annulation. Le style est mémorisé. `⇧` pendant le tracé donne toujours un carré, un cercle ou un angle de 15°.

## Gomme

Le bouton gomme de la barre ouvre un petit panneau à deux choix, aussi dans **Réglages → Dessin → Gomme** :

| Mode          | Effet                                                              |
| ------------- | ------------------------------------------------------------------ |
| Forme entière | un passage retire toute la forme (par défaut)                      |
| Au passage    | n'efface que l'endroit où la gomme passe, sur tous les éléments : traits, formes, textes |

`E` prend la gomme, encore `E` change de mode. Son diamètre suit l'épaisseur. En mode « au passage », ce qui reste forme toujours un seul élément : il se déplace, pivote et s'agrandit avec ses trous, et disparaît quand il n'en reste rien. Modifier un texte percé le remet entier. Un geste s'annule d'un `⌘Z`. Le choix est mémorisé et vaut aussi pour le bout gomme d'un stylet.

## Mode sticky

En mode dessin, l'app qui est dessous se comporte comme la toile : tu la fais défiler, les dessins restent accrochés à leur endroit du contenu. En mode souris ou après `Échap`, l'app s'utilise comme d'habitude et les dessins restent collés.

C'est activé d'origine. Le bouton **éclaboussure** de la barre (ou `S`, ou **Réglages → Dessin**) est une case à cocher : décoché, les nouveaux dessins restent libres.

- le contenu défile, de haut en bas ou de côté : le dessin défile avec lui et passe sous la barre d'outils de l'app ;
- la fenêtre bouge : le dessin la suit ; une autre fenêtre passe devant : elle le cache ;
- la fenêtre est réduite, masquée ou sur un autre bureau : le dessin disparaît, puis revient avec elle ;
- le navigateur affiche une autre page : le dessin se cache, et revient quand on y retourne ;
- en quittant le mode dessin, les dessins accrochés restent à l'écran et les clics passent au travers ; les autres sont effacés, sauf avec « Garder les dessins en sortant ».

La molette et le trackpad marchent sans changer d'outil : le calque rend à l'app tout ce qu'il reçoit, puis reprend la main dès que le pointeur bouge.

### L'autorisation Accessibilité

Une seule est nécessaire, demandée à la première entrée en mode dessin : Réglages Système → Confidentialité et sécurité → **Accessibilité**, active **FreeBrush**. Elle sert à lire la position du contenu de l'app et à lui transmettre la molette. Rien ne sort de la machine.

L'app est signée « ad hoc » : après une mise à jour, macOS peut garder FreeBrush coché sans tenir compte de l'accord. Retire alors FreeBrush de la liste avec « − », puis remets-le.

### Comment ça marche

Chaque dessin est accroché à l'élément de l'app qui est sous son centre (un paragraphe, le texte d'un document, la liste d'une fenêtre du Finder). `src-tauri/src/follow.rs` relit sa position jusqu'à 120 fois par seconde et l'overlay décale le dessin d'autant. Chrome et sa famille annoncent leur position avec du retard : entre deux lectures, le dessin avance de ce que la molette vient d'envoyer, puis la position exacte le recale.

Limites :

- une app qui ne décrit pas son contenu à macOS (jeux, certaines apps de dessin) : le dessin suit seulement la fenêtre ;
- un zoom dans l'app ne change pas la taille du dessin ;
- dans une page web qui change de mise en page, le dessin suit l'élément auquel il est accroché.

### Sans cette autorisation

Dans Safari, Chrome, Brave et Edge, FreeBrush peut poser un petit module dans la page affichée (`src/overlay/page-module.js`) : chaque dessin y devient un élément de la page. Il faut accepter que FreeBrush contrôle le navigateur (**Automatisation**), puis **Autoriser JavaScript dans les événements Apple** (Chrome, Brave, Edge : Afficher → Options pour les développeurs ; Safari : menu Développeur). Si ces accords sont déjà donnés, ce chemin reste utilisé dans ces navigateurs, même avec l'Accessibilité.

Ailleurs, le défilement est mesuré en comparant des captures réduites de la fenêtre, avec l'autorisation **Enregistrement de l'écran** : vertical seulement, et pour la fenêtre au premier plan.

`npm run test:page` pose un vrai dessin dans une page de Chrome, sur un Mac. `cargo test --manifest-path src-tauri/Cargo.toml` vérifie le calcul du suivi.

En cas de souci : `freebrush quit` puis `freebrush --foreground` garde FreeBrush attaché au terminal, qui affiche alors les messages `[FreeBrush]` du mode sticky (fenêtres suivies, élément accroché, erreurs).

## Toile

Le bouton **toile** de la barre, à côté de l'éclaboussure (ou `B`), pose une feuille sur l'écran. Tous les outils y marchent comme ailleurs.

- **Taille et place** : glisse un bord ou un coin pour la redimensionner, sa barre de titre pour la déplacer. Double-clic sur la barre de titre : plein écran, puis retour. Le cadre est mémorisé.
- **Défilement** : la molette ou le trackpad déplace la vue dans toutes les directions, sans limite. Dessins, textes et images gardent leur place les uns par rapport aux autres. Le bouton **Recentrer** ramène la vue sur le contenu, en dézoomant s'il n'y tient pas.
- **Zoom** : pince le trackpad, `⌘` + molette, `⌘+` / `⌘−`, ou les boutons `−` et `+` de la barre de titre, de 10 % à 800 %. `⌘0`, ou un clic sur le pourcentage, revient à 100 %. Traits, textes et images grandissent ensemble. Avec l'outil Texte, `⌘+` et `⌘−` règlent la taille du texte.
- **Claire ou sombre** : le bouton lune / soleil de sa barre de titre, ou **Réglages → Dessin → Toile**. Le choix est mémorisé et ne dépend pas du thème. Sur la feuille sombre, l'encre noire s'affiche en blanc, sauf sur une image ; elle redevient noire sur la feuille claire.
- **Images** : colle-les (`⌘V`), choisis-les avec le bouton **Image**, ou glisse-les. Pour attraper un fichier dans le Finder, prends d'abord la souris avec `M` ; l'outil d'avant revient dès que l'image est posée. Pour une image du web, le plus sûr est de la copier puis de la coller.
- **Annoter** : la gomme n'efface que le dessin, jamais l'image. Avec l'outil Sélection (`V`), une image se déplace, pivote, s'agrandit en gardant ses proportions, et se supprime avec `⌫`.
- **Masquer** : `B` ou la croix. Le contenu est gardé, aussi quand on quitte le mode dessin, et revient tel quel. Il est perdu quand FreeBrush se ferme.
- `⌘A` et `C` (tout effacer) ne touchent que ce qui est visible : `C` n'efface jamais une toile masquée, mais vide la toile affichée en même temps que l'écran (`⌘Z` pour revenir).

## Mode souris

L'outil **Souris** (`M`, icône en forme de flèche) met le dessin en pause sans le quitter : les dessins et la barre d'outils restent à l'écran, mais les clics et la frappe vont aux apps en dessous. On peut cliquer dans une fenêtre, écrire dans un champ, faire défiler une page, puis reprendre l'annotation.

- la barre d'outils reste cliquable : choisis un outil pour reprendre le dessin ;
- si une toile est ouverte, elle capte aussi les clics : cliquer dessus reprend le dessin ;
- le raccourci du mode dessin (**⌃⇧D** par défaut) reprend le dernier outil au lieu de quitter ; « Reprendre le dessin » est aussi dans la barre de menus ;
- le mode souris n'est pas mémorisé : le mode dessin rouvre toujours sur un outil de dessin.

## Sélectionner, déplacer, redimensionner, pivoter, supprimer

Toutes les formes se reprennent après coup : traits, flèches, rectangles, ellipses et textes.

**Sélectionner**

- `⇧` + glisser, avec **n'importe quel outil** : un rectangle de sélection prend tout ce qu'il touche ; recommence pour en ajouter ;
- `⇧` + clic sur un élément : l'ajoute ou le retire de la sélection ;
- outil **Sélection** (`V`) : un clic prend l'élément (on peut cliquer à l'intérieur d'un rectangle ou d'une ellipse), glisser dans le vide trace le rectangle sans `⇧` ; double-clic sur un texte pour le modifier ;
- `⌘A` sélectionne tout, `Échap` ou un clic dans le vide désélectionne.

**Modifier la sélection**

| Geste                         | Effet                                                           |
| ----------------------------- | --------------------------------------------------------------- |
| glisser dans le cadre         | déplace tout (`⇧` : seulement à l'horizontale ou à la verticale) |
| `←` `↑` `→` `↓`               | déplace de 1 px (`⇧` : 10 px)                                   |
| tirer une poignée             | redimensionne (`⇧` sur un coin : garde les proportions, `⌥` : depuis le centre) |
| tirer la poignée ronde        | pivote autour du centre (`⇧` : par pas de 15°) ; l'angle s'affiche |
| `⇧R` / `⌥⇧R`, ou le bouton ↻   | pivote d'un quart de tour (dans un sens ou dans l'autre)        |
| extrémités d'une flèche seule | déplace la pointe ou la base (`⇧` : angle de 15°)               |
| `⌫` / `Suppr`, ou la corbeille | supprime la sélection                                          |
| `⌘D`                          | duplique la sélection                                           |
| couleur `1`–`8`, palette, opacité, épaisseur, `[` `]` | s'appliquent à tous les éléments sélectionnés |
| barre Texte                   | police, taille, gras, alignement, fond : appliqués à tous les textes sélectionnés |

Une petite pilule sous la sélection (ou au-dessus, si la place manque) rappelle le nombre d'éléments et offre **Pivoter**, **Dupliquer** et **Supprimer**. Redimensionner garde l'épaisseur des traits ; un texte grandit ou rapetisse avec sa police. Chaque modification s'annule d'un `⌘Z`.

Le cadre tourne avec la sélection : les poignées redimensionnent alors dans le sens de la forme, et une forme tournée seule retrouve son cadre incliné quand on la resélectionne. Rectangles, ellipses et textes gardent leur angle (un texte tourné se modifie tourné) ; traits et flèches tournent point par point.

`⌫` ne fait plus rien sans sélection : `C` efface tout.

## Écrire au clavier

Avec l'outil **Texte** (`T`, ou `freebrush write`, ou « Écrire sur l'écran » dans la barre de menus) :

- clique n'importe où puis tape, ou tape directement : le texte démarre sous le pointeur ;
- `↩` passe à la ligne, `Échap` (ou un clic ailleurs) valide ;
- clique sur un texte existant pour le modifier, glisse-le pour le déplacer ; la gomme l'efface d'un coup.
- `⇧` + glisser sélectionne aussi des textes : la barre Texte modifie alors tous les textes choisis.

Tant que l'outil Texte est actif, les lettres écrivent au lieu de changer d'outil : passe par la barre pour en changer.

La barre Texte, au-dessus de la barre d'outils, règle :

| Réglage    | Détail                                                                    |
| ---------- | ------------------------------------------------------------------------- |
| Police     | 7 polices prêtes (Système, Arrondie, Serif, Machine à écrire, Manuscrite, Feutre, Affiche) + toutes les polices installées, avec recherche |
| Taille     | 8 à 200 px (`−` / `+`, champ numérique, `⌘−` / `⌘+`)                     |
| Style      | gras `⌘B`, italique `⌘I`, souligné `⌘U`                                   |
| Alignement | gauche, centre, droite                                                    |
| Fond       | aucun, contour (lisible sur tout fond), léger, plein                      |
| Couleur    | celle de la palette (`1` à `8` hors outil Texte, ou le bouton palette)    |

Le style choisi est mémorisé et sert de défaut ; il se règle aussi dans **Réglages → Dessin → Texte**, avec un aperçu.

Option **Garder les dessins en sortant** : après `Échap`, les traits restent affichés et les clics passent au travers.

## Structure

```
bin/free-brush.js     commande terminal (lance l'app en arrière-plan)
bin/update.js         `freebrush update` : git pull, dépendances, recompilation de l'app
src-tauri/            cœur de l'app en Rust (Tauri) : raccourci global, overlay, barre de menus, réglages
src-tauri/src/macos.rs  mode sticky : liste des fenêtres et capture réduite (CoreGraphics), stylet des tablettes, écran sous le pointeur (NSScreen), pipette (NSColorSampler)
src-tauri/src/update.rs  mise à jour depuis l'app (dernière Release GitHub)
src/shared/bridge.js  pont entre les pages et le cœur Rust (window.freebrush)
src/shared/i18n.js    langues de l'app : traduit les pages, en direct
src/lang/*.json       { « texte français de l'app » : « traduction » }, lus aussi par le cœur (src-tauri/src/i18n.rs)
src/overlay/          calque transparent plein écran + barre d'outils
src-tauri/src/follow.rs  mode sticky : suit le contenu d'une app et en déduit la place des dessins
src-tauri/src/ax.rs   mode sticky : accès à l'API Accessibilité de macOS
src/overlay/app-link.js  mode sticky : lien entre le calque et follow.rs
src-tauri/src/pages.rs  mode sticky : exécute le module dans l'onglet affiché (AppleScript)
src/overlay/page-module.js  mode sticky : module posé dans la page, qui y dessine
src/overlay/page-link.js  mode sticky : lien entre le calque et ce module
src/overlay/scroll-match.js  mode sticky : mesure du défilement d'une fenêtre entre deux images
src/overlay/board.js  toile : feuille, défilement, images
src/settings/         fenêtre de réglages
src/settings/tutorial.js  onglet Tuto : étapes et scènes animées (tutorial.css)
src/shared/fonts.js   polices de l'outil Texte (préréglages + polices installées)
src/shared/colors.js  couleurs : conversions, harmonies, palette par défaut
src/shared/theme.css  jetons de couleur (structure de Handy, DA bleue)
docs/                 site de téléchargement (Netlify)
docs/i18n.js          langues du site : dictionnaires de docs/lang/, Google Traduction pour les autres
docs/lang/*.json      { « texte français du site » : « traduction » }, à compléter quand un texte change
netlify/              /telecharger : sert le .dmg de la dernière Release
```

Les réglages sont enregistrés dans `~/Library/Application Support/FreeBrush/settings.json`.
