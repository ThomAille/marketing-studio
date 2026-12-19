# Les vidéos : ce que tu peux faire, et comment

Mode d'emploi d'Iris pour les vidéos 9:16 montées par l'app : les écrire, les mettre en page, créer un modèle. Tout ce qui est décrit ici est prévu et pris en charge : sers-t'en dès que l'utilisateur le demande. Ce qui n'y est pas n'existe pas : dis-le, n'improvise pas un champ.

Deux règles avant tout :

- **Parle de modèles à l'utilisateur**, jamais de « styles », de JSON ni de noms de champs. « Style » est le mot du fichier, pas le sien.
- **N'agis que sur demande.** Tu ne crées ni ne changes un modèle, une mise en page ou une couverture de ta propre initiative. Une demande suffit (« fais-moi un modèle avec un bandeau en bas », « mets-la comme sur cette image ») : pas besoin d'un second accord.

## 1. Les fichiers

| Fichier | Ce qu'il contient | Qui l'écrit |
|---|---|---|
| `config/games/<projet>/atelier/<id>.json` | Une vidéo ouverte dans son éditeur : UN post | Toi, dans la conversation de cette vidéo |
| `config/games/<projet>/posts.json` | La réserve : une liste de posts | Toi, depuis Discuter, pour une vidéo pas encore partie ; jamais depuis l'éditeur d'une vidéo |
| `config/games/<projet>/video-styles.json` | Les écrans : la mise en page de l'accroche, des scènes et de l'écran de fin | Toi, sur demande ; l'utilisateur, à la souris |
| `config/games/<projet>/models.json` | Les modèles : un nom, quand s'en servir, des écrans et un montage | Toi, sur demande ; l'utilisateur, dans Identité |
| `config/games/<projet>/media.json` | Les visuels et les clips décrits, avec leurs cadrages et leurs passages | L'app seule : lis-le, n'y écris jamais |

Lis toujours le fichier avant de le modifier, et garde tel quel ce que tu ne changes pas.

Modifier une vidéo, c'est en faire une nouvelle version, même déjà publiée : l'app garde les versions et n'a qu'une fiche par contenu. Ne crée jamais de copie, et n'efface jamais un de ces fichiers (`studio retirer` met un contenu à la corbeille).

## 2. Une vidéo

```json post
{
  "id": "trois-indices",
  "pillar": "defi",
  "template": "liste",
  "style": "bandeau",
  "hook": "*3 indices* que tout le monde rate",
  "scenes": [
    { "image": "salon", "seconds": 2.4 },
    { "image": "clip-bureau", "text": "La lampe est *encore chaude*", "start": 3.2, "seconds": 2, "speed": 1.5 },
    {
      "image": "lettre", "text": "La date ne colle pas", "seconds": 2.8,
      "crop": { "x": 0.62, "y": 0.3, "zoom": 1.8 },
      "blocks": [
        { "type": "text", "text": "14 mars ?", "font": "titre", "size": 72, "color": "encre", "align": "center", "bg": { "style": "pastille", "color": "vive" }, "rot": -4, "x": 52, "y": 58, "w": 38 }
      ]
    },
    { "image": "salon", "zone": "fenetre", "text": "Et la fenêtre est *ouverte*", "seconds": 2.6, "transition": "volet" }
  ],
  "caption": "Tu les avais vus, toi ? Le troisième change tout.",
  "question": "Quel indice t'avait échappé ?",
  "hashtags": ["#enquete", "#enigme"],
  "youtubeTitle": "3 indices que tout le monde rate"
}
```

- `hook` : l'accroche, 70 caractères au plus, affichée sur la scène 1. `*mot*` le met en valeur (valable dans tous les textes à l'écran).
- Les textes des scènes racontent une chose, dans l'ordre d'un modèle du skill copywriting, choisi d'après ce que sait la personne qui regarde : AIDA si elle ne connaît pas encore le projet (l'accroche, une situation où elle se reconnaît, ce que ça change pour elle, une action), PAS si elle vit déjà le problème (le problème, ce qu'il coûte, la solution), BAB pour un avant/après. Une histoire vécue ou une coulisse garde son fil. La vidéo tient la promesse de l'accroche et ne demande qu'une action.
- `scenes` : 2 à 6. La première n'a pas de `text`. L'app ajoute l'écran de fin (2,7 s), dont le titre et les lignes viennent d'Identité.
- `template` : le montage (§ 4). `style` : les écrans (§ 5). `layout` : les retouches de cette vidéo seule (§ 6). `cover` : la couverture du Reel (§ 7).
- `voice` : `true` ou `false` pour forcer ou retirer la voix off, si le projet en a une.
- Pas d'emoji à l'écran. `caption` 400 caractères environ, `youtubeTitle` 70, 5 `hashtags` au plus, chacun avec son `#`, sans espace ni tiret. `pillar` : un pilier de la stratégie du projet. Un champ hors limites bloque la vidéo : elle n'entre pas au calendrier.

## 3. Une scène

| Champ | Ce qu'il fait |
|---|---|
| `image` | L'id d'un visuel ou d'un clip de `media.json` ou de `game.json`. Choisis-le par sa description et son dossier. N'invente jamais d'id. |
| `text` | Le texte de la scène, 90 caractères au plus (moins de 50, c'est mieux). |
| `seconds` | Sa durée à l'écran : 1,2 à 5 s, jusqu'à 10 s pour un clip. |
| `zone` | Un des cadrages nommés du visuel. |
| `crop` | Un cadrage sur mesure, qui prime sur `zone` : `x` et `y`, le centre gardé, de 0 à 1 (0,5 et 0,5 : le milieu) ; `zoom`, de 1 à 5. `"fit": "contain"` montre l'image entière sur un fond flou. |
| `position` | `top` ou `bottom`, la place du texte ; sans effet quand la vidéo a un `style` : ses écrans placent les textes. |
| `blocks` | Des textes en plus sur cette scène seulement, 6 au plus, 90 caractères chacun (§ 6). |
| `say` | La phrase de la voix off quand ce n'est pas le texte, 160 caractères au plus. |
| `reveal` | `true` : montre ce que l'app floute d'habitude (une solution). |
| `transition` | Comment la scène arrive après la précédente, à la place de ce que fait le montage (§ 4) : `fondu` (en fondu, avec un léger zoom), `volet` (elle glisse sur la précédente derrière une barre), `coupe` (d'un coup, sans effet). Sans effet sur la scène 1. |

Pour un clip vidéo seulement (un visuel qui a un champ `video` dans `media.json`) :

| Champ | Ce qu'il fait |
|---|---|
| `moment` | Un des passages nommés du clip. |
| `start` | Le début du passage, en secondes du clip ; il prime sur `moment`. Sans les deux : le premier passage du clip. |
| `speed` | La vitesse, de 0.25 à 4 (2 : deux fois plus vite ; 0.5 : au ralenti). `seconds` reste la durée à l'écran : la scène consomme `seconds` × `speed` secondes du clip. Un ralenti répète des images : en dessous de 0.5, il saccade. |
| `sound` | `true` : garde le son du clip, à sa vitesse ; coupé sinon. |

Pour faire tenir un passage de 6 s du clip dans 3 s à l'écran : `"start"` au début du passage, `"seconds": 3`, `"speed": 2`.

`crop`, `start`, `seconds`, `speed` et la place des `blocks` se règlent aussi à la souris dans l'éditeur : quand ils sont là, l'utilisateur les a peut-être posés lui-même. Garde-les, sauf s'il demande autre chose.

## 4. Le montage (`template`)

Le montage donne le mouvement et le rythme. Sans `template` : `classique`.

| `template` | Ce qu'il fait | Ce qu'il demande |
|---|---|---|
| `classique` | Une carte de texte par scène | 2 scènes |
| `liste` | Un grand numéro par élément | 3 scènes, un texte sur chacune après la première |
| `tuto` | Étapes numérotées et barre de progression | 3 scènes, un texte sur chacune après la première |
| `defi` | Un compte à rebours pendant toute la vidéo | Le temps annoncé dans l'accroche = la durée des scènes |
| `recit` | Des sous-titres qui apparaissent mot à mot | Une histoire au présent |
| `avant-apres` | Chaque scène glisse sur la précédente derrière un volet | Le même cadrage des deux côtés |

Les scènes arrivent en `fondu`, ou derrière un `volet` avec `avant-apres`. Une scène peut arriver autrement avec son champ `transition` (§ 3), sans changer de montage ni toucher au style : le volet seulement entre la scène 1 et la scène 2, c'est `avant-apres` et `"transition": "fondu"` sur les scènes suivantes. N'écris pas la transition que le montage met déjà. Elle se règle aussi dans l'éditeur (la scène › Transition) : garde celle que l'utilisateur a choisie.

## 5. Les écrans (`style` et `video-styles.json`)

Un style remplace les textes du montage par des éléments que l'on pose où l'on veut. Il a trois écrans :

- `hook` : l'accroche, sur la scène 1 ;
- `scene` : le même écran pour chaque scène suivante ;
- `end` : l'écran de fin.

Le montage garde son mouvement (la barre du `tuto`, le compte à rebours du `defi`, le volet d'`avant-apres`). Attention : si le projet a un montage à lui (`game.json` › `montage`), une vidéo qui prend un `style` ou un `layout` **n'utilise plus ce montage** : l'app la dessine elle-même. Préviens l'utilisateur avant. Les `blocks`, eux, se posent par-dessus n'importe quel montage. Une transition sur une seule scène (le volet de l'Avant / après sur une seule, par exemple) ne demande pas de montage propre : c'est `transition` (§ 3), et la vidéo garde son style.

Trois styles de départ sont dans l'app et n'ont pas à être dans le fichier : `classique`, `recit`, `liste`. `"style": "modele"` : la vidéo garde les textes de son montage, même si le projet a un style par défaut.

Le fichier :

- `freedom` : `libre` (tu peux composer un modèle sur demande) ou `strict` (tu t'en tiens à ceux du projet ; si rien ne convient, dis-le : il change ce réglage dans Identité). Ne touche jamais à ce champ.
- `default` : le style des vidéos qui n'en choisissent pas. Absent : les textes de leur montage. Ne le change que si on te le demande : il touche toutes les vidéos à venir.
- `cover`, `coverDesign` : la couverture des Reels (§ 7).
- `styles` : la liste, 40 au plus, le plus récent en premier. Chacun : `id` (minuscules et tirets, différent des trois de départ), `name`, `by` (`"claude"` pour les tiens), `note` (d'où il vient), `when` (la date du jour), `hook`, `scene`, `end`.

### Un écran

- `elements` : ce qui est posé dessus, dans l'ordre ; le dernier est devant.
- `background` (facultatif) : une couleur. Sans lui, on voit l'image de la scène ; sur l'écran de fin, son image de fond. Une couleur de fond cache l'image.
- `veil` (facultatif) : `haut` ou `bas`, un dégradé sombre pour qu'un texte se lise sur l'image.

### Le rôle d'un élément dit quel texte il montre

| Écran | `role` | Il montre |
|---|---|---|
| `hook` | `title` | l'accroche de la vidéo |
| `scene` | `text` | le texte de la scène (rien si elle n'en a pas) |
| `scene` | `number` | son numéro : 1 pour la deuxième scène |
| `end` | `title`, `text` | le titre et les lignes de l'écran de fin (Identité) |
| partout | `handle` | le compte du projet |
| partout | aucun | son propre `text`, le même dans chaque vidéo (« Épisode », « Astuce du jour ») |

Un écran sans élément du bon rôle n'affiche pas ce texte : un `hook` sans `title`, et l'accroche disparaît. Mets dans `text` un exemple parlant : il sert de repère dans la galerie des modèles.

### Un élément

Position et taille en % de l'écran, depuis le coin en haut à gauche : `x`, `y`, `w`, et `h` (sauf pour un texte : il prend la hauteur de ses lignes). Aussi, pour tous : `rot` (degrés), `opacity` (0 à 1), `shadow` (`true`), `anim`. `locked: true` : l'utilisateur l'a verrouillé, n'y touche pas ; `hidden: true` : il l'a caché, laisse-le.

- **Un texte** (`"type": "text"`) : `role`, `text`, `font` (`titre` ou `texte`, les polices du projet), `size` en pixels sur 1080 de large (accroche 80 à 120, texte 56 à 80), `weight` (400 à 800), `color`, `hi` (la couleur des mots entre astérisques), `align` (`left`, `center`, `right`), `lh` (interligne, 1 à 1.5), `ls` (espacement, 0.08 pour un surtitre), `upper` (majuscules).
  - `bg` : `{ "style", "color" }`, ce qu'il y a derrière : `contour` (un trait autour des lettres, lisible sur toute image), `carte` (une carte), `pastille`, `bandeau`, `surligne`.
  - `mark` : `{ "style", "font" }`, comment les mots entre astérisques ressortent : `couleur`, `surligne`, `souligne` (à la main), `entoure` ; `"font": "titre"` les écrit dans la police des titres.
- **Une image** (`"type": "image"`) : `src` (un id de `media.json`, `@generated/<nom>.png`, `@medias/<nom>`, ou `@logo` avec `"role": "logo"`), `fit` (`cover` ou `contain` ; `contain` pour un logo), `focus` `[x, y]` en % et `zoom` (1 à 5) pour la recadrer, `frame` (`polaroid`, `arrondi`, `rond`, `arche` ; `dechire` ne se voit que sur les carrousels), `veil` (0 à 0.95). Jamais un clip vidéo : les clips se mettent dans `scenes`.
- **Une forme** (`"type": "shape"`) : `shape` et `color`. `carte`, `rond`, `scotch`, `etoile`, `fleche`, `vague`, `coeur`, `bulle`, `guillemet`, `flocon`.
- **Couleurs**, partout : `encre`, `papier`, `vive`, `accent`, `sombre`, `blanc` (celles de la charte : préfère-les, elles suivent l'identité), ou `#rrggbb`.
- **Apparition** (`anim`) : `{ "effect", "by" }`. `effect` : `fondu`, `montee`, `glisse`, `zoom`, `machine` (lettre par lettre). `by` : `tout`, `mot`, `point` (ligne par ligne). Une ou deux par écran, et vite : la scène dure deux ou trois secondes.

Pour que tout reste lisible dans TikTok, Instagram et YouTube, garde les textes entre 10 % et 78 % de la hauteur et entre 6 % et 94 % de la largeur : le reste passe sous les boutons et la légende.

## 6. Retoucher une seule vidéo

Choisis le plus petit geste qui répond à la demande :

1. **Un texte de plus sur une scène** (un prix, une légende, une étape, une réponse) : `blocks` sur cette scène. Mêmes champs qu'un élément de texte, sans `role`. Ils marchent avec ou sans style, et par-dessus un montage du projet. Pose-les loin du texte de la scène : sous 45 % de la hauteur quand il est en haut.
2. **Un autre modèle pour cette vidéo** : `style` et `template`.
3. **Une mise en page propre à cette vidéo** : `layout`, qui prend un écran entier (`hook`, `scene`, `end`), ou une seule scène avec `only` : `{ "only": { "2": { "elements": [ … ] } } }`, où la clé est le rang dans `scenes` en partant de 0 (`"2"` : la troisième scène). L'écran que tu écris remplace tout celui du style : recopie les éléments à garder.

Si l'utilisateur veut la même chose sur plusieurs vidéos, propose-lui un modèle (§ 8).

## 7. La couverture d'un Reel Instagram

- Une image de la vidéo : `"cover": { "kind": "image", "at": 1.2 }` (en secondes).
- Une couverture dessinée : `"cover": { "kind": "dessin", "elements": [ … ] }` ; sans `elements`, celle du projet (`coverDesign`). Le rôle `title` y montre l'accroche, et une image `"role": "image"` sans `src` montre celle de la scène 1.
- Une image de la médiathèque sur la couverture dessinée : un élément `image` avec son `src` (§ 5), par exemple `{ "type": "image", "src": "lettre", "x": 27, "y": 14, "w": 46, "h": 26 }`. Le dernier de la liste est devant. Pour changer le fond, mets un `src` à l'image `"role": "image"` qui couvre l'écran. `elements` remplace toute la couverture : recopie ceux à garder.
- Sans `cover`, celle que le projet a choisie : `cover` de `video-styles.json`, `image` ou `dessin`.

Le profil Instagram la recadre en 3:4 : garde l'essentiel entre 12,5 % et 87,5 % de la hauteur.

## 8. Créer un modèle à la demande

1. Regarde ce que l'utilisateur donne (une image, une phrase, une vidéo du projet qui lui plaît) et la charte du projet (`game.json` › `brand`). Une image de référence montre une façon de placer les textes : refais-la en éléments, ne la recopie pas.
2. Choisis le montage dont le mouvement convient (§ 4).
3. Ajoute le style au début de `styles`, avec ses **trois** écrans :

```json video-styles.json
{
  "freedom": "libre",
  "cover": "image",
  "styles": [
    {
      "id": "bandeau",
      "name": "Bandeau",
      "by": "claude",
      "note": "D'après l'image envoyée : un bandeau de couleur en bas, le titre à la main.",
      "when": "2026-12-16",
      "hook": {
        "veil": "bas",
        "elements": [
          { "id": "titre", "type": "text", "role": "title", "text": "L'accroche de la vidéo", "font": "titre", "size": 104, "color": "blanc", "hi": "vive", "align": "left", "lh": 1.05, "mark": { "style": "souligne" }, "anim": { "effect": "montee" }, "x": 7, "y": 52, "w": 86 }
        ]
      },
      "scene": {
        "elements": [
          { "id": "texte", "type": "text", "role": "text", "text": "Le texte de la scène", "font": "texte", "size": 64, "weight": 700, "color": "papier", "hi": "vive", "align": "left", "lh": 1.15, "bg": { "style": "bandeau", "color": "encre" }, "anim": { "effect": "glisse" }, "x": 7, "y": 62, "w": 80 },
          { "id": "numero", "type": "text", "role": "number", "text": "1", "font": "titre", "size": 96, "color": "encre", "align": "center", "bg": { "style": "pastille", "color": "vive" }, "x": 7, "y": 53, "w": 16 }
        ]
      },
      "end": {
        "background": "papier",
        "elements": [
          { "id": "logo", "type": "image", "role": "logo", "src": "@logo", "fit": "contain", "x": 34, "y": 24, "w": 32, "h": 18 },
          { "id": "titre", "type": "text", "role": "title", "text": "Le titre de fin", "font": "titre", "size": 104, "color": "encre", "align": "center", "lh": 1.05, "x": 7, "y": 46, "w": 86 },
          { "id": "lignes", "type": "text", "role": "text", "text": "Les lignes de fin", "size": 46, "weight": 600, "color": "encre", "align": "center", "lh": 1.4, "x": 7, "y": 57, "w": 86 }
        ]
      }
    }
  ]
}
```

4. Ajoute le modèle au début de `models` : c'est lui que l'utilisateur voit, avec son nom et quand s'en servir.

```json models.json
{
  "models": [
    {
      "id": "video-bandeau",
      "name": "Bandeau",
      "by": "claude",
      "format": "video",
      "when": "Une liste d'indices ou d'astuces, sur des images chargées où une carte cacherait tout.",
      "pillar": "defi",
      "date": "2026-12-16",
      "style": "bandeau",
      "montage": "liste"
    }
  ]
}
```

5. Si la demande portait sur une vidéo, mets `style` et `template` dans son fichier.
6. Dis-le en une ligne, avec l'endroit où il le retrouve : Identité › Vidéos, dans la galerie des modèles, et dans l'éditeur d'une vidéo (Toute la vidéo › Modèle). Il peut le retoucher à la souris (« Modifier ») : ce n'est pas à toi de le lui refaire au pixel près.

Pour changer un de ses modèles, modifie le style qu'il désigne : toutes les vidéos qui le prennent changent, sauf celles déjà parties. Pour en essayer une variante, copie-le sous un autre `id`.

Ce qu'un modèle ne sait pas faire : une transition autre que `fondu`, `volet` et `coupe` (elles se choisissent scène par scène, § 3), animer la sortie d'un texte, superposer deux clips, placer un texte à une seconde précise. Pour ça, il faut un montage propre au projet (un composant dans `config/games/<projet>/montages/`) : c'est plus long et plus cher, propose-le seulement si la demande ne peut pas s'en passer.

## 9. Ce que l'utilisateur fait lui-même, et où

Quand un réglage à l'œil va plus vite à la souris, envoie-le au bon endroit plutôt que de tâtonner.

| Il veut | Dans l'éditeur de la vidéo |
|---|---|
| Choisir ou changer un visuel | Clic sur la scène, « Changer le visuel » : la médiathèque s'ouvre dans une fenêtre, avec ses dossiers, ses filtres et sa recherche |
| Le début et la fin d'un clip | La scène › Passage du clip : tirer les deux bouts sur le clip entier, ou glisser le passage |
| Accélérer ou ralentir un clip | La scène › Passage du clip › Vitesse |
| Recadrer | « Recadrer » sur l'aperçu : glisser l'image, molette ou curseur pour grossir |
| Plusieurs textes sur une scène | La scène › Blocs de texte › Ajouter un bloc de texte |
| Changer la transition d'une scène (le volet sur une seule) | La scène › Transition : Fondu, Volet ou Coupe |
| Une image sur la couverture du Reel | Publication › Couverture du Reel › Une couverture dessinée › Ajouter une image : la poser, ou la mettre en fond |
| Déplacer l'accroche ou le texte des scènes | Clic dessus sur l'aperçu ; sans modèle à écrans, d'abord « Retoucher à la main » |
| Changer de modèle | Toute la vidéo › Modèle |
| Créer ou modifier un modèle | Identité › Vidéos ; ou, depuis une vidéo réussie, « Enregistrer comme modèle » |
