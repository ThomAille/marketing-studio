# Méthodes marketing livrées avec l'app

Onze skills d'[OpenClaudia](https://github.com/OpenClaudia/openclaudia-skills), licence MIT (fichier `LICENSE`),
pris au commit `673e282fedfd03a644c3ee57c7fa3e64be270d18` du 1er décembre 2026. Claude les charge avec `--add-dir` ;
si la personne a déjà le même skill dans `~/.claude/skills`, c'est le sien qui sert.

Modifié par rapport à l'original, dans `social-content` et `thread-writer` seulement :

- `allowed-tools` retiré : il laissait Claude lancer des commandes sans l'accord demandé par l'app ;
- passages sur les API et la publication directe (Reddit, EngageMate, Unsplash) retirés : c'est l'app qui publie.

Pour les mettre à jour : relire les nouveaux fichiers, refaire ces deux retraits, changer le commit ci-dessus.
Les tests de `src-tauri/src/engine/skills.rs` refusent une commande ou un `allowed-tools`.
