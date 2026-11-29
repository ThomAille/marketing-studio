# Sections d'un projet

Chaque section est un fichier JSON dans `config/games/<jeu>/strategy/`. Elle est construite avec une méthode OpenClaudia : charge le skill indiqué, suis sa démarche (y compris ses questions de départ, quand les documents du jeu n'y répondent pas), puis écris le fichier **exactement** au format ci-dessous. L'app l'affiche et l'automatisation s'en sert. Garde les valeurs déjà présentes (cases cochées, chiffres saisis) quand tu mets une section à jour.

Champs communs à toutes les sections : `"skill"` (le ou les skills utilisés) et `"updatedAt"` (date ISO du jour).

## positioning.json — Positionnement
Skills : `product-marketing` (méthode April Dunford, puis hiérarchie des messages) et `icp-builder` (joueur cible, B2C).

```json
{
  "skill": "product-marketing, icp-builder",
  "updatedAt": "2026-11-28",
  "alternatives": ["Ce que le joueur ferait sans ce jeu : jeux concurrents (par genre, sans les nommer dans les posts), statu quo…"],
  "uniqueAttributes": [{ "attribute": "Ce qui n'existe que chez nous", "value": "Pourquoi le joueur s'en soucie" }],
  "target": { "who": "Le joueur qui en profite le plus", "situation": "Le moment où il cherche un jeu comme celui-ci", "traits": "Ce qui distingue un excellent joueur cible" },
  "category": "La catégorie qui rend la valeur évidente",
  "statement": "Pour [cible] qui [besoin], [jeu] est un [catégorie] qui [bénéfice]. Contrairement à [alternative], [différence].",
  "valueProps": [{ "benefit": "Promesse 1", "proof": "La preuve visible dans le jeu" }],
  "persona": {
    "name": "Prénom fictif", "description": "2 phrases", "pains": ["…"], "goals": ["…"],
    "objections": ["…"], "channels": ["Où il traîne : réseaux, communautés"]
  },
  "doNotSay": ["Ce qu'on ne dit jamais en communication"]
}
```
3 `valueProps` exactement. Rien d'inventé : chaque preuve doit exister dans le jeu.

## content.json — Stratégie de contenu
Skill : `content-calendar` (piliers, règle 80/20, jours thématiques, fréquences par réseau, dates clés).

```json
{
  "skill": "content-calendar",
  "updatedAt": "2026-11-28",
  "goal": "Objectif principal (téléchargements, joueurs de la beta, communauté…)",
  "capacityPerWeek": 7,
  "pillars": [
    { "id": "enigmes", "name": "Énigmes", "share": 30, "description": "Ce que couvre ce pilier", "promotional": false }
  ],
  "mix": { "value": 80, "promo": 20 },
  "themeDays": [{ "day": 1, "theme": "Thème du lundi", "pillar": "enigmes" }],
  "frequency": [{ "platform": "tiktok", "perWeek": 5, "best": "18h-21h" }],
  "videoSlots": [{ "days": [1, 2, 3, 4, 5, 6, 7], "time": "18:30" }],
  "keyDates": [{ "date": "2026-12-24", "label": "Pourquoi cette date compte" }]
}
```
- 3 à 5 piliers ; `id` en minuscules et tirets ; la somme des `share` fait 100 ; `promotional: true` pour les piliers de promotion (ensemble ≈ `mix.promo`).
- `videoSlots` : quand l'app publie les vidéos courtes (jours 1 = lundi … 7 = dimanche, heure locale). Il doit être tenable avec `capacityPerWeek`.
- Réseaux : `tiktok`, `instagram`, `youtube`, `x`, `discord`, `reddit`.
- Les posts de la réserve (`posts.json`) utilisent ces `id` de piliers dans leur champ `pillar`.

## ideas.json — Réserve d'idées (calendrier)
Skill : `content-calendar` (« content bank » par pilier, file de recyclage).

```json
{
  "skill": "content-calendar",
  "updatedAt": "2026-11-28",
  "ideas": [{ "id": "court-et-unique", "pillar": "enigmes", "title": "L'idée en une phrase", "format": "video", "platform": "tiktok", "status": "idee" }],
  "repurpose": ["Contenu existant → ce qu'on peut en tirer"]
}
```
`format` : video, carrousel, texte, article, annonce. `status` : idee, retenue, faite.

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
Appuie-toi sur `data/state.json` (ce qui a été publié et ses résultats), les statistiques que l'app te donne et la stratégie de contenu. Si les données manquent, dis-le dans `learnings` plutôt que d'inventer.
