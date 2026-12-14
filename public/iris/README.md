# Iris · Nakiros Studio

Ouvre `index.html` dans un navigateur récent. Tout fonctionne en local, sans installation ni service distant.

**Lancer la démo** enchaîne les six animations en une quinzaine de secondes. Clique sur une vignette ou utilise les flèches gauche et droite pour en choisir une. Le bouton avec les quatre coins isole Iris. Échap réaffiche les commandes.

Iris suit le pointeur du regard. Clique ou appuie sur elle pour la faire sourire. Tu peux aussi la faire glisser et la relâcher. La pipette ouvre le sélecteur de couleur du système.

## Réutiliser la mascotte

Seul `iris.js` est nécessaire. Le composant dessine Iris sur un canevas transparent et prend les dimensions de son conteneur. Prévois un peu d’espace autour du corps pour la traînée, les étoiles et le reflet.

```html
<script src="./iris.js"></script>
<nakiros-iris id="assistant" state="awake" style="width: 64px" aria-hidden="true"></nakiros-iris>
```

```js
const iris = document.querySelector('#assistant')
iris.color = '#1875db'   // Couleur du projet
iris.state = 'thinking'  // Au début de la demande
// À la réception de la réponse
iris.state = 'ready'
```

| État | Apparence |
| --- | --- |
| `awake` | Dégradé de la marque, regard attentif |
| `waiting` | Teinte neutre, yeux ouverts |
| `thinking` | Yeux fermés, trois points animés |
| `flying` | Vol avec traînée |
| `ready` | Sourire et étincelles |
| `sleeping` | Respiration lente, yeux clos |

- `color` accepte `iris`, `lagoon`, `mint`, `sunset`, `orchid`, `mono` (blanc), `ink` (graphite) ou une couleur `#RRGGBB`. Les états d’attente, de réflexion et de repos s’estompent vers le gris.
- `still` fige la pose. `bare` retire le reflet au sol. Le composant respecte la préférence de réduction des animations du système.
- `iris.react()` déclenche une réaction ponctuelle. `iris.lookAt(x, y)` oriente le regard avec deux coordonnées entre −1 et 1. Le centre correspond à `(0, 0)`.

La démo simule les états de l’assistante. Elle ne modifie aucune donnée du studio. Les interactions de la page se trouvent dans `studio.js` et sa mise en page dans `studio.css`. Geist provient des dépendances du projet et sa licence est incluse dans `fonts/LICENSE`.
