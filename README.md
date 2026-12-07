# Marketing Studio

App pour Mac qui prépare et publie les vidéos courtes d'un jeu indépendant. À partir des captures du jeu, de sa fiche produit et de quelques règles de ton, elle compose des vidéos verticales (Remotion), fait écrire leurs textes par Claude, puis les programme sur YouTube Shorts, TikTok, Instagram Reels et X. Tout tourne sur le Mac : pas de serveur, les jetons restent dans `.env`.

Rust + Tauri 2 (`src-tauri/`), interface en TypeScript (`src/ui/`), vidéos Remotion (`src/video/`).

## Apporte tes propres apps

Le dépôt ne fournit **aucune** app développeur. Pour publier, chaque utilisateur crée les siennes, avec ses propres comptes :

- un projet Google Cloud (YouTube Data API) ;
- une app TikTok for Developers (Login Kit + Content Posting API) ;
- une app Meta for Developers (Instagram API avec connexion Instagram).

Ces réseaux exigent des pages publiques que tu héberges sur **ton** site : accueil, politique de confidentialité, conditions d'utilisation et, pour Instagram, la page de retour [`site/connexion/index.html`](site/connexion/index.html). N'utilise pas les apps ni les pages de l'auteur (labs.ailleaume.com) : elles ne servent qu'à son propre studio.

## Mise en service avec ton agent

Clone le dépôt, ouvre Claude Code dans le dossier et demande :

> Lis docs/mise-en-service.md et mets Marketing Studio en service sur mon Mac.

L'agent vérifie les prérequis, installe, lance les tests et te guide pour la création de tes apps et de tes pages. Le guide : [docs/mise-en-service.md](docs/mise-en-service.md).

## Commandes

```bash
npm install
npm run app         # app en mode développement
npm run app:build   # app construite (src-tauri/target/release/bundle/macos/)
npm run app:dmg     # app autonome en .dmg, pour un Mac sans le dépôt (aussi construite par la CI sur un tag vX.Y.Z)
npm run build       # vérification des types + interface
npm test            # tests Rust
```

## Ce qui reste sur ton Mac

`.env` (secrets et jetons), `config/studio.json` (créé au premier lancement depuis `config/studio.example.json`), `config/games/` (tes projets) et `data/` (rendus, état, historique de l'assistant) sont ignorés par git.
