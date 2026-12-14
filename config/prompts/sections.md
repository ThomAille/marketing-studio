# Sections d'un projet

Chaque section est un fichier JSON dans `config/games/<jeu>/strategy/`. Elle est construite avec une méthode OpenClaudia : charge le skill indiqué, suis sa démarche (y compris ses questions de départ, quand les documents du jeu n'y répondent pas), puis écris le fichier **exactement** au format ci-dessous. L'app l'affiche et l'automatisation s'en sert. Garde les valeurs déjà présentes (cases cochées, chiffres saisis) quand tu mets une section à jour.

Champs communs à toutes les sections : `"skill"` (le ou les skills utilisés) et `"updatedAt"` (date ISO du jour).

## positioning.json — Positionnement
Skills : `product-marketing` (méthode April Dunford, puis hiérarchie des messages) et `icp-builder` (les cibles : une à quatre, avec leur portrait).

```json
{
  "skill": "product-marketing, icp-builder",
  "updatedAt": "2026-11-28",
  "alternatives": ["Ce que le joueur ferait sans ce jeu : jeux concurrents (par genre, sans les nommer dans les posts), statu quo…"],
  "uniqueAttributes": [{ "attribute": "Ce qui n'existe que chez nous", "value": "Pourquoi le joueur s'en soucie" }],
  "audiences": [
    {
      "id": "parents", "name": "Parents",
      "who": "Ceux qui en profitent le plus", "situation": "Le moment où ils cherchent un projet comme celui-ci", "traits": "Ce qui distingue une excellente cible",
      "message": "Ce qu'on dit à cette cible en particulier", "proof": "La preuve qui la convainc, elle",
      "persona": {
        "name": "Prénom fictif", "description": "2 phrases", "pains": ["…"], "goals": ["…"],
        "objections": ["…"], "channels": ["Où la trouver : réseaux, communautés"]
      }
    }
  ],
  "offers": [
    {
      "id": "livre-de-classe", "name": "Le livre de la classe", "what": "Ce qu'on propose, en une phrase",
      "audiences": ["profs"], "message": "Ce qu'on dit de cette offre en particulier", "proof": "La preuve qui lui est propre",
      "tone": "Ce que son ton a de particulier", "price": "Le prix ou les conditions", "action": "Ce qu'on demande de faire",
      "doNotSay": ["Ce qu'on ne dit jamais d'elle"], "link": "https://… ou null"
    }
  ],
  "products": [
    {
      "id": "renard-bleu", "name": "Le Renard bleu", "offer": "livre-de-classe", "folder": "livre-1", "what": "Ce que c'est, en une phrase",
      "audiences": ["parents"], "message": "Ce qu'on dit de ce produit en particulier", "proof": "La preuve qui lui est propre",
      "tone": "Ce que son ton a de particulier", "doNotSay": ["Ce qu'on ne dit jamais de lui"], "link": "https://… ou null"
    }
  ],
  "category": "La catégorie qui rend la valeur évidente",
  "statement": "Pour [cible] qui [besoin], [jeu] est un [catégorie] qui [bénéfice]. Contrairement à [alternative], [différence].",
  "valueProps": [{ "benefit": "Promesse 1", "proof": "La preuve visible dans le jeu" }],
  "doNotSay": ["Ce qu'on ne dit jamais en communication"]
}
```
3 `valueProps` exactement. Rien d'inventé : chaque preuve doit exister dans le projet.
- `audiences` : de 1 à 4 cibles, la principale d'abord. Un projet peut s'adresser à des publics différents (les parents et les professeurs ; les joueurs et les développeurs). Quand l'utilisateur en nomme plusieurs, garde-les toutes : ne lui demande pas d'en choisir une seule et ne les fonds pas en un public vague. Le conseil de product-marketing de ne pas parler à tout le monde s'applique à chaque contenu, qui parle à une seule cible, pas au projet. N'en ajoute pas de toi-même pour remplir : une seule suffit souvent.
- `id` en minuscules et tirets, stable (les piliers et les idées s'en servent) ; `name` : un ou deux mots. `message` et `proof` viennent de la matrice des messages de product-marketing (« Messaging by Audience ») ; avec une seule cible, ils peuvent rester vides.
- `statement`, `category`, `alternatives`, `uniqueAttributes` et `valueProps` valent pour tout le projet ; `statement` part de ce que les cibles ont en commun, sinon de la principale.
- `products` : seulement si le projet vend plusieurs produits dont on ne parle pas de la même façon (des livres, des gammes, des ateliers) ; sinon, n'écris pas ce champ. Une entrée par produit, sans limite de nombre. Le reste du positionnement vaut pour la marque ; chaque produit dit ce qui lui est propre : son message, sa preuve, son ton (il précise celui du projet, sans le contredire), ses cibles (les `id` d'`audiences` ; vide : toutes). Si deux produits finissent avec le même message, creuse ce qui les sépare : demande à l'utilisateur ce que les clients disent de chacun.
- `offers` : seulement si le projet propose plusieurs offres dont on ne parle pas de la même façon (un service aux écoles et une précommande pour les familles ; un abonnement et un achat à l'unité ; un atelier et un livre) ; sinon, n'écris pas ce champ. Une offre dit à qui elle s'adresse (`audiences`), ce qu'on en dit (`message`, `proof`), son ton, son prix ou ses conditions (`price`) et ce qu'on demande de faire (`action` : « inscrire sa classe », « précommander »). Chaque produit rejoint son offre par `products[].offer` (l'`id` de l'offre) ; une offre peut n'avoir aucun produit, ou plusieurs, et un produit sans `offer` est hors offre. Le produit précise le message et le ton de son offre sans la contredire, et reprend ses cibles quand il n'en donne pas. N'invente ni prix ni conditions : ce que l'utilisateur n'a pas dit reste vide.
- `products[].folder` : l'`id` du dossier de la médiathèque qui contient ses visuels (media.json › `folders`, dont la `note` dit souvent l'essentiel), ou `null` s'il n'y en a pas. N'invente ni résumé, ni âge, ni prix : ce que ni les documents ni l'utilisateur ne disent reste vide.
- Un fichier plus ancien a `target` et `persona` à la place (une seule cible) : en le mettant à jour, range-les sans rien perdre dans la première entrée d'`audiences` et retire ces deux champs, dans `locales` aussi.

Projet multilingue (game.json › `locales`) : `"locales": { "en": { … } }` reprend les mêmes champs, seulement ce qui change dans cette langue (`audiences`, `offers` et `products` avec leur `id` et les champs qui changent, preuves avec les mots de l'interface de cette langue, `doNotSay`…). Garde-le et mets-le à jour avec le reste.

## content.json — Stratégie de contenu
Skill : `content-calendar` (piliers, règle 80/20, jours thématiques, fréquences par réseau, dates clés), et `social-content` pour les modèles de vidéo de chaque pilier (« Video Script Hooks », règles TikTok) et le mélange de formats de chaque réseau.

```json
{
  "skill": "content-calendar",
  "updatedAt": "2026-11-28",
  "goal": "Objectif principal (téléchargements, joueurs de la beta, communauté…)",
  "capacityPerWeek": 7,
  "pillars": [
    { "id": "enigmes", "name": "Énigmes", "share": 30, "description": "Ce que couvre ce pilier", "promotional": false, "audiences": ["parents"], "formats": ["defi", "classique"] }
  ],
  "mix": { "value": 80, "promo": 20 },
  "themeDays": [{ "day": 1, "theme": "Thème du lundi", "pillar": "enigmes" }],
  "frequency": [{ "platform": "tiktok", "perWeek": 5, "best": "18h-21h" }],
  "formatMix": [{ "platform": "instagram", "video": 2, "carrousel": 1, "image": 1, "texte": 0, "story": 3, "why": "Les Reels font découvrir, le carrousel fait enregistrer, les stories font participer" }],
  "videoSlots": [{ "days": [1, 2, 3, 4, 5, 6, 7], "time": "18:30" }],
  "keyDates": [{ "date": "2026-12-24", "label": "Pourquoi cette date compte" }]
}
```
- 3 à 5 piliers ; `id` en minuscules et tirets ; la somme des `share` fait 100 ; `promotional: true` pour les piliers de promotion (ensemble ≈ `mix.promo`).
- `audiences` : les `id` des cibles du positionnement à qui parle le pilier. Vide ou absent : il parle à toutes. Si le projet a plusieurs cibles, chacune a au moins un pilier pour elle, avec une part qui suit son importance, et la `frequency` mise sur les réseaux où elle se trouve.
- `formats` : 1 à 3 modèles de vidéo qui servent le pilier, parmi `classique` (accroche puis cartes de texte), `liste` (un top numéroté), `tuto` (étapes et barre de progression), `defi` (compte à rebours, réponse en commentaire), `recit` (sous-titres mot à mot : POV, histoire) et `avant-apres` (un volet compare deux visuels). Choisis-les avec les formats de social-content, d'après ce que le pilier doit faire (faire commenter, apprendre, raconter, montrer un changement) et les visuels du projet.
- `formatMix` : pour chaque réseau du projet, combien de contenus de chaque format par semaine (`video` : vidéo verticale courte ; `carrousel` : diapositives à faire glisser ; `image` : un post d'une seule image ; `texte` : un post texte ; `story` : une story Instagram de 1 à 7 écrans, pour faire participer avec un sondage ou une question — content-calendar en conseille 3 par semaine au moins, une par jour idéalement), et pourquoi en une phrase. Choisis-le avec social-content (ce que chaque réseau récompense, ce que chaque format fait : découvrir, enregistrer, commenter) et ce que le projet peut produire ; le total d’un réseau, stories à part, suit sa `frequency`. La page « Créer un contenu » de l'Atelier s'en sert pour conseiller un format.
- Si le positionnement a des `offers` ou des `products`, les piliers restent ceux de la marque (un pilier sert à plusieurs produits) ; les sorties et les temps forts de chaque produit vont dans `keyDates`.
- `videoSlots` : quand l'app publie les vidéos courtes (jours 1 = lundi … 7 = dimanche, heure locale). Reprends tels quels les horaires choisis par l'utilisateur (game.json › `slots`, ou le `videoSlots` déjà écrit) : il les a fixés d'après ses disponibilités. Si la méthode conseille d'autres jours ou plus de vidéos, propose-le-lui et attends son accord avant de les changer. `capacityPerWeek` suit ces horaires.
- Réseaux : `tiktok`, `instagram`, `youtube`, `linkedin`, `x`, `threads`, `bluesky`, `discord`, `reddit`.
- Les posts de la réserve (`posts.json`) utilisent ces `id` de piliers dans leur champ `pillar`.

## ideas.json — Réserve d'idées (calendrier)
Skill : `content-calendar` (« content bank » par pilier, file de recyclage).

```json
{
  "skill": "content-calendar",
  "updatedAt": "2026-11-28",
  "ideas": [{ "id": "court-et-unique", "pillar": "enigmes", "audience": "parents", "offer": "livre-de-classe", "product": "renard-bleu", "title": "L'idée en une phrase", "format": "video", "platform": "tiktok", "status": "idee" }],
  "repurpose": ["Contenu existant → ce qu'on peut en tirer"]
}
```
`audience` : l'`id` de la cible à qui parle l'idée, si le projet en a plusieurs (une seule par idée ; répartis les idées entre elles). `offer` : l'`id` de l'offre dont parle l'idée, si le positionnement a des `offers` (une seule par idée ; chaque offre a ses idées, avec plus de place à celle qui se vend en ce moment). `product` : l'`id` du produit dont parle l'idée, si le positionnement a des `products` (rien si elle parle de la marque ; chaque produit a ses idées, avec plus de place à celui qui sort bientôt). `format` : video, carrousel, image, story, texte, article, annonce ; répartis les idées entre les formats d'après le `formatMix` de la stratégie de contenu. `status` : idee, retenue, faite (une idée passe « retenue » quand on la crée dans l'Atelier).

## launch.json — Lancement
Skill : `launch-strategy`.

```json
{
  "skill": "launch-strategy",
  "updatedAt": "2026-11-28",
  "type": "closed-beta",
  "date": "2027-02-01",
  "summary": "Le lancement en deux phrases",
  "phases": [{ "name": "Semaines 8 à 6 : fondations", "tasks": [{ "id": "positionnement", "label": "Action concrète", "done": false }] }],
  "metrics": [{ "name": "Rétention J7", "target": "30 %", "current": null }],
  "channels": ["Canaux du lancement, par ordre d'importance"]
}
```
`type` : stealth, closed-beta, open-beta, soft, public, rolling. Pas de date inventée : `date` à `null` si elle n'est pas décidée. Adapte le plan à un studio de 1 ou 2 personnes sans budget, sauf indication contraire.

## growth.json — Croissance
Skill : `growth-strategy` (métrique étoile, entonnoir AARRR, expériences ICE, feuille de route 90 jours).

```json
{
  "skill": "growth-strategy",
  "updatedAt": "2026-11-28",
  "northStar": { "metric": "La métrique qui capture la valeur pour le joueur", "why": "Pourquoi", "current": null, "target": null },
  "funnel": [
    { "stage": "acquisition", "metric": "Ce qu'on mesure", "current": null, "benchmark": "Repère de la méthode" },
    { "stage": "activation", "metric": "…", "current": null, "benchmark": "…" },
    { "stage": "retention", "metric": "…", "current": null, "benchmark": "…" },
    { "stage": "revenue", "metric": "…", "current": null, "benchmark": "…" },
    { "stage": "referral", "metric": "…", "current": null, "benchmark": "…" }
  ],
  "experiments": [{ "id": "court", "name": "Nom", "hypothesis": "Si…, alors…, parce que…", "impact": 8, "confidence": 6, "ease": 7, "status": "idee", "result": "" }],
  "roadmap": [{ "month": 1, "theme": "Thème", "actions": ["…"] }]
}
```
Exactement les 5 étapes de l'entonnoir dans cet ordre. `impact`, `confidence`, `ease` de 1 à 10. `status` : idee, en-cours, termine, abandonne. Les `current` restent `null` si tu ne les connais pas : l'utilisateur les saisit.

## review.json — Bilan
Skill : `content-calendar` (suivi hebdomadaire et revue mensuelle).

```json
{
  "skill": "content-calendar",
  "updatedAt": "2026-11-28",
  "period": "Novembre 2026",
  "top": [{ "post": "id ou titre", "why": "Pourquoi il a marché" }],
  "flop": [{ "post": "id ou titre", "why": "Pourquoi il n'a pas marché" }],
  "learnings": ["Ce qu'on retient"],
  "decisions": ["Ce qu'on change le mois prochain (piliers, formats, horaires…)"]
}
```
Appuie-toi sur `data/state.json` (ce qui a été publié et ses résultats), `data/comments.json` (commentaires classés : questions fréquentes, énigmes trouvées ou ratées, critiques), `data/stats.json` (vues, j'aime, commentaires et partages de chaque vidéo par réseau, avec un point par jour dans `history` : c'est là que tu vois ce qui marche), les statistiques que l'app te donne et la stratégie de contenu. Si les données manquent, dis-le dans `learnings` plutôt que d'inventer.
