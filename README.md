<p align="center">
  <img src="docs/icon.png" width="110" alt="Icône de FreeBrush" />
</p>

<h1 align="center">FreeBrush</h1>

<p align="center">Dessine et écris directement sur l'écran de ton Mac, par-dessus n'importe quelle app.</p>

<p align="center"><a href="https://freebrush.netlify.app/telecharger"><b>Télécharger pour Mac</b></a></p>

<p align="center">Gratuit, pour tous les Mac à partir de macOS 12 (Monterey).</p>

## Installer

1. **[Télécharge FreeBrush](https://freebrush.netlify.app/telecharger)**, puis ouvre le fichier `.dmg`.
2. **Glisse FreeBrush** dans le dossier **Applications**.
3. **Ouvre le Terminal** : appuie sur `⌘` + `Espace`, tape `Terminal`, puis `Entrée`.
4. **Copie cette ligne**, colle-la dans le Terminal et appuie sur `Entrée` :

   ```sh
   xattr -dr com.apple.quarantine /Applications/FreeBrush.app
   ```

5. **Lance FreeBrush** depuis le dossier Applications. C'est prêt.

Si le Terminal n'affiche rien après la commande, c'est normal : elle a marché.

<details>
<summary><b>À quoi sert cette commande ?</b></summary>

macOS bloque les apps téléchargées qui n'ont pas de certificat Apple payant (99 $ par an), et FreeBrush n'en a pas. La commande retire ce blocage, pour FreeBrush seulement. Ne la lance que si tu as téléchargé l'app depuis le lien ci-dessus.

</details>

<details>
<summary><b>Je préfère ne pas utiliser le Terminal</b></summary>

Saute les étapes 3 et 4, ouvre FreeBrush une fois (macOS refuse), puis :

- **macOS 13 et plus** : Réglages Système → Confidentialité et sécurité → **Ouvrir quand même** ;
- **macOS 12** : Préférences Système → Sécurité et confidentialité → Général → **Ouvrir quand même**.

Si macOS dit que l'app est « endommagée », il faut passer par la commande.

</details>

<details>
<summary><b>Le Terminal répond « No such file »</b></summary>

FreeBrush n'est pas dans le dossier Applications : refais l'étape 2, puis relance la commande.

</details>

## Tuto : tes premières minutes

Le même tuto, animé, est dans l'app : ouvre FreeBrush et clique sur l'onglet **Tuto**.

1. **Ouvre le mode dessin** : appuie sur `⌃` `⇧` `D` (Control + Maj + D). La barre d'outils apparaît : tu peux dessiner.
2. **Dessine** : `P` pour le stylo, `F` pour les formes. Garde `⇧` appuyée pour un trait droit, un carré ou un cercle.
3. **Change de couleur** : touches `1` à `8`, ou `K` pour toute la palette. `[` et `]` règlent l'épaisseur.
4. **Écris** : `T`, clique, tape, puis `Échap` pour valider.
5. **Gomme** : `E`. Encore `E` pour choisir entre effacer **la forme entière** ou seulement **au passage**. `⌘Z` annule.
6. **Déplace** : `⇧` + glisser entoure tes dessins ; glisse-les ensuite, ou tire une poignée pour les agrandir.
7. **Ouvre une toile** : `B` pose une feuille sur l'écran, claire ou sombre (bouton lune). Colle une image dessus (`⌘V`) ou glisse-la, puis annote-la. La molette déplace la vue, pincer zoome, le dessin reste à sa place.
8. **Sors** : `Échap`.

## Les touches

| Touche | Outil                                     |
| ------ | ----------------------------------------- |
| `P`    | stylo                                     |
| `F`    | formes                                    |
| `T`    | texte                                     |
| `E`    | gomme (encore `E` : change de mode)       |
| `K`    | couleurs                                  |
| `S`    | sticky : le dessin colle à la fenêtre     |
| `B`    | toile claire ou sombre, avec des images   |
| `M`    | souris : cliquer sans quitter le dessin   |
| `⌘Z`   | annuler                                   |
| `C`    | tout effacer                              |

Fermer la fenêtre ne quitte pas FreeBrush : l'app reste dans la barre de menus, en haut de l'écran (icône « f »).

## Mettre à jour

Dans FreeBrush : **Réglages → À propos → Installer**.

## Aller plus loin

- [Documentation complète](DOCUMENTATION.md) : tous les outils, le mode sticky, les tablettes, la compilation.
- [Signaler un problème](https://github.com/Tromset/FreeBrush/issues)
