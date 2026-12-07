# Mise en service de Marketing Studio

Ce guide s'adresse à un agent de code (Claude Code ou équivalent) qui installe Marketing Studio pour son utilisateur, sur le Mac de celui-ci. Suis les étapes dans l'ordre, vérifie chacune avant de passer à la suivante et parle à l'utilisateur en français.

## Règles à respecter

- **Chaque utilisateur crée ses propres apps développeur** chez Google, TikTok et Meta, avec ses propres comptes, et les présente sur **son propre site** (accueil, confidentialité, conditions, page de retour Instagram). Le dépôt ne contient aucun identifiant d'app. N'utilise jamais les apps, les identifiants ni les pages d'un autre utilisateur, y compris celles de l'auteur (labs.ailleaume.com) : ces pages engagent leur éditeur, pas ton utilisateur.
- Créer une app développeur, accepter des conditions, publier un écran de consentement ou demander une revue se fait **par l'utilisateur, dans son navigateur**. Tu lui expliques quoi faire et tu vérifies le résultat ; tu ne crées pas de compte à sa place.
- `.env` contient les secrets et les jetons. Ne l'affiche pas, ne le lis pas en entier, ne le commite jamais. Les valeurs se collent dans l'app (Réglages › Publication directe), qui écrit `.env` elle-même avec les droits 600.
- `config/studio.json`, `config/games/` et `data/` sont propres à l'utilisateur et ignorés par git : ne les pousse pas.

## 1. Prérequis

Vérifie chaque outil et propose d'installer ce qui manque (Homebrew sous macOS) :

| Outil | Vérification | Rôle |
|---|---|---|
| macOS | `sw_vers` | L'app planifie ses passages avec launchd. |
| Rust (rustup) | `rustup --version` | La bonne version (fichier `src-tauri/rust-toolchain.toml`) s'installe seule au premier `cargo`. |
| Node.js 20 ou plus | `node --version` | Interface (Vite) et rendu vidéo (Remotion). |
| Claude Code connecté | `claude --version` | Écrit les posts, remplit les sections de stratégie, alimente l'onglet Assistant. |
| Skills OpenClaudia | `ls ~/.claude/skills/social-content` | Méthodes marketing que Claude charge. Installe-les dans `~/.claude/skills` depuis le dépôt `OpenClaudia/openclaudia-skills` (suis son README). Au minimum : `social-content` et `content-calendar`. |
| ffmpeg | `ffmpeg -version` | Facultatif : sinon l'app prend celui livré avec Remotion. |
| cloudflared | `cloudflared --version` | Seulement pour Instagram (`brew install cloudflared`) : Instagram télécharge la vidéo par ce tunnel. |
| Extension Claude in Chrome | demander à l'utilisateur | Seulement pour X, publié par Claude dans Chrome. |
| Codex CLI | `codex --version` | Facultatif : génération d'images depuis l'Assistant. |

## 2. Installer et vérifier

```bash
npm install
npm run build   # vérifie les types et construit l'interface
npm test        # tests Rust (cargo test dans src-tauri)
```

Les deux commandes doivent réussir avant de continuer.

Au premier lancement, l'app copie `config/studio.example.json` en `config/studio.json`. Elle lit `config/` et `data/` dans le dossier du dépôt où elle a été compilée ; pour un autre dossier, définis `MARKETING_HOME`. Ne déplace donc pas le dépôt après avoir construit l'app.

## 3. Lancer l'app

- Pour essayer : `npm run app` (mode développement).
- Pour l'usage quotidien : `npm run app:build`, puis ouvre l'app construite dans `src-tauri/target/release/bundle/macos/`. Le passage automatique (étape 6) doit être installé depuis cette app-là : launchd lance le programme d'où il a été installé.

Dans **Réglages**, fais renseigner le nom du studio, le fuseau horaire et, si l'utilisateur publie certains projets sur un compte commun, le « compte studio ».

### Sur un autre Mac, sans le dépôt (.dmg)

Pour un Mac où personne ne développe, installe l'app autonome plutôt que le dépôt :

- **Construire le .dmg** : pousse un tag `vX.Y.Z` égal à la version de `src-tauri/tauri.conf.json` ; la CI (`.github/workflows/dmg.yml`) fait les tests puis un .dmg universel (Apple Silicon et Intel) dans un brouillon de release. On peut aussi la lancer à la main depuis l'onglet Actions (le .dmg est alors dans les artefacts), ou construire en local avec `npm run app:dmg`.
- **Installer** : glisser l'app dans Applications. Elle est signée ad hoc, pas notarisée : au premier lancement, Réglages Système › Confidentialité et sécurité › « Ouvrir quand même ».
- **Premier lancement** : l'app crée son dossier de travail vide, `~/Library/Application Support/Marketing Studio` (aucun projet, aucun historique, `config/studio.json` neutre, `.env` copié de `.env.example` aux droits 600). À chaque lancement, elle y remet à jour ses propres fichiers (prompts, gabarits vidéo, script de rendu) sans toucher à ceux de l'utilisateur. Puis elle installe son moteur vidéo avec npm dans ce dossier (Remotion et son navigateur, environ 260 Mo, une seule fois).
- **Prérequis sur ce Mac** : Claude Code connecté et les skills OpenClaudia (tableau de l'étape 1), Node.js LTS ; le reste est facultatif. Rust et le dépôt ne servent pas. L'écran Aujourd'hui signale ce qui manque.

Le code de cette installation : `src-tauri/src/engine/install.rs` (feature Cargo `standalone`, ressources dans `src-tauri/tauri.standalone.conf.json`).

## 4. Le site de l'utilisateur

Google, TikTok et Meta demandent des pages publiques en https. Elles doivent être sur un site que l'utilisateur contrôle (son domaine, GitHub Pages, Netlify…) et parler de **son** usage de l'outil, sous **son** nom :

1. Une page d'accueil qui présente l'outil et ce qu'il publie.
2. Une politique de confidentialité : données lues (nom de la chaîne ou du compte, jetons d'accès gardés sur le Mac, vidéos envoyées), aucune donnée gardée sur un serveur, comment révoquer l'accès et effacer les données.
3. Des conditions d'utilisation.
4. Pour Instagram seulement : la page de retour `site/connexion/index.html` du dépôt, publiée telle quelle (remplace son lien de confidentialité par le sien). Son adresse, par exemple `https://son-site.fr/connexion/`, est l'**adresse de retour**.

Aide l'utilisateur à rédiger ces pages si besoin ; c'est lui qui les publie.

## 5. Les apps développeur (une fois par réseau)

Les étapes détaillées sont affichées dans l'app, **Réglages › Publication directe › Mise en place**, carte par carte. Résumé :

- **YouTube** : projet Google Cloud, YouTube Data API v3 activée, écran de consentement « Externe » avec les pages de l'étape 4, puis **Publier l'application** (sinon la connexion expire au bout de 7 jours), ID client OAuth de type « Application de bureau ». Les vidéos d'un projet non audité restent privées : l'utilisateur demande l'audit avec le formulaire de l'API YouTube. L'app demande les autorisations `youtube` et `youtube.force-ssl` (la seconde sert à lire les commentaires et à y répondre) : ajoute-les à l'écran de consentement.
- **TikTok** : app sur TikTok for Developers, produits Login Kit et Content Posting API, plateforme Desktop, adresse de retour `http://127.0.0.1:*/callback/`, permissions `user.info.basic`, `video.upload`, `video.list` et `discovery.cml.read` (catalogue musical commercial : titres tendance à suggérer pour chaque vidéo ; `video.list` donne les vues, j'aime, commentaires et partages de chaque vidéo, relevés dans `data/stats.json` ; sans elle, pas de chiffres TikTok dans le Bilan). Commencer en Sandbox, avec le compte de l'utilisateur comme « target user ». Les vidéos arrivent en brouillon dans la boîte TikTok. Les commentaires TikTok ne sont pas dans l'API : Claude les lit et y répond dans Chrome (extension Claude in Chrome, session TikTok ouverte), comme pour X.
- **Instagram** : compte Instagram professionnel (pas de page Facebook), inscription sur Meta for Developers (Meta exige un compte Facebook), app rattachée à un portefeuille business avec le cas d'usage « Gérer les messages et le contenu sur Instagram ». Depuis fin 2026, Meta ne propose aux nouvelles apps que la connexion unifiée (« API setup with Unified login ») : y créer une configuration de connexion (jeton « System-user access token », expiration « Jamais », permissions `instagram_basic`, `instagram_content_publish`, `instagram_manage_comments` et `instagram_manage_insights` — cette dernière pour les vues et partages de chaque Reel ; sans elle, `data/stats.json` n'a que les j'aime et commentaires), noter son Configuration ID, déclarer l'adresse de retour de l'étape 4 dans Facebook Login for Business › Paramètres, ajouter le compte Instagram comme « Instagram Tester » et accepter l'invitation sur instagram.com. L'app utilise l'ID et la clé secrète de l'app Meta (Paramètres › Général).
- **X** : pas d'app. Claude publie dans Chrome avec la session X de l'utilisateur. Préviens-le que X peut limiter ou suspendre un compte automatisé.
- **Upload-Post** (facultatif) : clé API pour les réseaux non connectés en direct.

Pour chaque réseau, l'utilisateur colle ses identifiants dans la carte correspondante (pour Instagram, avec le Configuration ID et l'adresse de retour), puis clique **Connecter** sur chaque compte. Vérifie que la carte affiche « app configurée » puis le compte connecté.

## 6. Premier projet et passage automatique

1. **Nouveau projet** (bouton « + » de la barre de gauche) : nom du jeu, dossier du jeu (captures, icône), langue, rythme. Le reste (réseaux, sites, visuels) se complète ensuite dans la page du projet.
2. Remplis la fiche produit, puis **Médiathèque › Analyser les nouveaux visuels** ; l'onglet **Assistant** aide à le faire avec Claude.
3. Dans **Planning**, vérifie qu'un post se rend en vidéo.
4. Dans **Planning**, installe le passage automatique : un passage quotidien (`--daily`) prépare et programme les jours suivants, un autre toutes les 15 minutes (`--publish-due`) publie Instagram et X à l'heure. Le Mac doit être allumé aux heures de publication.

## 7. Contrôle final

- `npm run build` et `npm test` réussissent.
- Réglages : chaque réseau voulu affiche « app configurée » et un compte connecté.
- Un post de test est rendu et programmé (ou en brouillon TikTok).
- `git status` ne montre ni `.env`, ni `config/studio.json`, ni `config/games/`, ni `data/`.
