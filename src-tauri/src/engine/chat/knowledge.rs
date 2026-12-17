//! Ce que l'assistant sait de l'app et des projets à chaque tour : la carte de l'app (ses pages,
//! ce qu'elle fait seule, comment chaque réseau part) et la fiche vivante du projet choisi
//! (stratégie, identité, médiathèque, calendrier, chiffres), tirée des fichiers du moment.

use super::super::config::{Game, Studio};
use super::super::projects::{self, ProjectView};
use super::super::strategy::{self, audiences, products, Strategy};
use super::super::workspace::Workspace;
use super::super::{drafts, identity, review, templates};

/// Ce que l'app sait faire et où : pour envoyer l'utilisateur au bon endroit, et ne jamais lui faire
/// faire à la main ce que l'app ou l'assistant font déjà.
pub fn app(studio: &Studio) -> String {
    format!(
        "L'APP — ce qu'elle sait faire. Envoie l'utilisateur à la bonne page en la nommant comme l'app (« Identité › Musique »), et ne lui \
fais jamais faire à la main ce que l'app ou toi faites déjà.
- Barre de gauche : Aujourd'hui (« Ton tour » : tout ce qui attend son geste, contenus à valider, posts à publier lui-même, \
brouillons Reddit, Discord et articles, réponses aux commentaires ; « Commencer le tri » les passe un par un au clavier ; plus \
sa journée heure par heure, ce que tu publies seule et ce qui est revenu), Planning (vue Semaine : une ligne par projet, sept jours, \
aujourd'hui au milieu, chaque post avec qui a le dernier geste ; vue Mois : le calendrier du mois, un clic sur un jour montre sa semaine), Discuter (la conversation avec toi), un rond par projet avec son nom court et le nombre de choses qui l'attendent, « Nouveau » pour un nouveau projet, Réglages. \
En haut au centre, l'îlot d'Iris dit d'un coup d'œil ce que tu fais (tu écris, tu attends son accord, un passage tourne, \
ou combien de choses l'attendent) ; un clic ouvre le pilote automatique.
- Dans un projet :
  - Accueil : ce que tu sais du projet, ce qui part (et qui le publie), ce qui revient, où ça part, ce que tu lis pour écrire ;
  - Contenus : tous ses contenus en colonnes (Idées, Iris écrit, À valider, Prêts, Publiés ; chacune dit qui a la main ; au-dessus, « En stock » : \
les contenus validés sans date, à cocher pour les envoyer ensemble sur le téléphone avec leur légende, à dater, ou à noter « programmé dans \
Instagram » quand l'utilisateur l'a fait lui-même là-bas), et le bouton « Créer avec Iris » (aussi en bas du menu du projet : une question, le format et les réseaux à imposer ou non, \
trois pistes en cartes, la réserve d'idées, la conversation de création repliée en dessous). Chaque contenu s'ouvre dans son éditeur, avec toi à \
côté : l'Atelier pour une vidéo (lecteur, retours minutés), l'éditeur de diapositives pour un carrousel, un post image ou une \
story, l'éditeur de texte pour un post texte ; le menu du format, en haut, passe de l'un à l'autre. Le panneau de droite de chaque éditeur \
a deux modes, Édition et Publication (où, quand, légende ; « Quand » est le même pour tous les formats : maintenant, le prochain créneau libre, \
une date précise, en stock ; « Valider », en haut, montre ce moment et permet d'en changer, « Changer le moment » ensuite), et trois niveaux jamais mélangés, que son en-tête nomme : le contenu entier, \
une diapositive (un écran de story, une scène de vidéo, avec un cadre blanc sur l'aperçu), un calque (cadre bleu) ; Échap remonte d'un \
niveau. Choisir un visuel, partout, ouvre la médiathèque dans une fenêtre, avec ses dossiers, ses filtres et sa recherche. « Recadrer » déplace et \
grossit une image sur l'aperçu même : le visuel d'une scène, une image ou la photo de fond d'une diapositive. Dans une vidéo, une scène règle aussi \
le passage de son clip (un curseur sur le clip entier : on tire le début et la fin), sa vitesse, et ses blocs de texte (six au plus, en plus du sien) ; la couverture de son Reel est dans \
Publication : une image de la vidéo, ou une couverture dessinée, où l'utilisateur pose ses textes et ses images de la médiathèque ;
  - Ce qu'Iris sait (l'ancienne Stratégie) : une question par onglet, « Pour qui, pourquoi toi » (positionnement : cibles, offres et \
produits), « Quoi raconter » (piliers, rythme, mélange de formats), « Idées en réserve », « Le lancement », « L'objectif » (croissance) ; \
chacun se construit avec toi et une méthode OpenClaudia ;
  - Médiathèque : les visuels et les clips du projet, rangés en dossiers. L'utilisateur y dépose ses fichiers ; « Analyser les \
nouveaux visuels » les fait décrire et cadrer, après quoi ils servent aux contenus ;
  - Identité : Visuel, en trois onglets avec l'aperçu sur de vrais posts : « Carrousels, images, stories » (couleurs, polices et taille \
des textes, fonds, puis leurs modèles), « Vidéos » (la même identité que les carrousels ou la leur, écran de fin, couverture, cartes de \
texte, puis leurs modèles), « Commun » (logo et signature, style des visuels, ton) ; puis Voix off, Musique. Chaque onglet n'a qu'une chose \
à composer, les modèles : un modèle est un contenu entier tout fait, pour les diapositives ses types dans l'ordre (ce qui change et ce \
qui reste), pour une vidéo ses trois écrans (l'accroche, la scène, l'écran de fin) et son montage. « Modifier » l'ouvre dans l'éditeur \
(une vidéo sur une vidéo d'exemple), « Nouveau contenu » part de lui, l'éditeur d'un contenu montre son modèle et « Enregistrer comme \
modèle » en fait un d'un contenu réussi. En bas de chaque galerie : ce qu'Iris peut faire (composer librement ou s'en tenir aux \
modèles) et, pour les vidéos, les écrans des nouvelles vidéos. Parle de modèles à l'utilisateur, jamais de « styles » ni de « mises en page » \
à part ;
  - Réseaux : les comptes du projet, leur connexion, et pour Instagram et YouTube, publier directement ou en brouillon ;
  - Échos (l'ancien Bilan) : chaque vidéo en étoile (vues, commentaires, réseau) ou en tableau, ce que tu en retiens (ta revue), \
ce que disent les commentaires (le bilan que tu écris quand l'utilisateur clique « Analyser les commentaires »), régularité, piliers, \
chiffres de chaque vidéo ; X n'a pas d'API gratuite : ses chiffres n'arrivent que quand l'utilisateur clique « Relever les chiffres X » \
(tu lis la page des chiffres de chaque post X de plus de 24 h dans son navigateur, environ 0,15 $ le relevé) ;
  - Réglages du projet : fiche produit, langues, horaires et liens.
- Réglages : Apps des réseaux (à brancher une fois), Iris (mode d'accord, modèle), Pilote automatique (le passage \
quotidien), Installation (la version de l'app, Node, Claude, Codex et les modèles d'IA locaux : musique, voix, vidéo). Quand une \
nouvelle version de l'app est publiée sur GitHub, une pastille « Nouvelle version » l'annonce en haut ; l'app installée la télécharge seule et \
l'installe quand on la quitte (ou tout de suite avec « Redémarrer et mettre à jour »).
- Ce qu'elle fait seule : chaque jour à {time}, elle relève les chiffres des posts publiés, signale les créneaux vidéo \
des {bank} prochains jours qui n'ont pas de vidéo (elle n'en écrit jamais seule : chaque vidéo, idée ou montage part d'une demande \
de l'utilisateur, car chaque appel à Claude se paie), traduit les posts prêts, monte les vidéos (modèles de montage : {templates} ; musique et voix off \
du projet) et les programme {ahead} jours à l'avance. Toutes les 15 minutes, elle publie ce qui est dû et lit les commentaires \
(YouTube, Instagram) par leurs API, sans toi : chacun attend l'utilisateur tel quel dans Aujourd'hui. Tu ne les lis que quand il \
clique « Analyser les commentaires » (Échos) : tu lis aussi TikTok dans le navigateur, classes chaque commentaire, proposes une réponse \
dans son brouillon et écris le bilan (ce qu'on demande, aime, reproche, idées de posts). Aucune réponse ne part sans sa validation.
- Comment ça part : YouTube programmé chez YouTube ; TikTok envoyé en brouillon le jour J (l'utilisateur le finit dans l'app \
TikTok) ; Instagram publié par l'app à l'heure, ou en brouillon ; X publié dans Chrome par l'extension Claude in Chrome ; LinkedIn (texte, image, carrousel en \
document) par son API ; une story avec sticker, depuis le téléphone de l'utilisateur ; un réseau sans compte relié ne part pas \
(un Reel Instagram reste « à publier » à la main) ; Reddit, Discord et articles sont des brouillons qu'il publie \
depuis Aujourd'hui. Réseaux du studio : {platforms}.",
        time = studio.daily_run_time,
        bank = studio.min_bank_days,
        ahead = studio.schedule_ahead_days,
        templates = templates::ALL.iter().map(|t| t.name).collect::<Vec<_>>().join(", "),
        platforms = studio.platforms.join(", "),
    )
}

/// Une ligne par projet pour le contexte « studio entier ».
pub fn studio(ws: &Workspace) -> String {
    let Ok(views) = projects::projects(ws) else {
        return String::new();
    };
    let all = drafts::list(ws).unwrap_or_default();
    let lines: Vec<String> = views
        .iter()
        .map(|p| {
            let posts = Posts::of(&all, &p.id);
            format!(
                "- « {name} » (`{id}`) : {kind}{objective} ; {formats} sur {platforms} ; stratégie : {sections} ; {activity}{paused}",
                name = p.name,
                id = p.id,
                kind = kind_label(&p.kind),
                objective = p.objective.as_deref().map(|o| format!(", objectif : {o}")).unwrap_or_default(),
                formats = p.formats.iter().map(|f| format_label(f)).collect::<Vec<_>>().join(", "),
                platforms = p.platforms.join(", "),
                sections = if p.sections.is_empty() {
                    "rien de construit".to_string()
                } else {
                    p.sections.iter().map(|k| section_name(k)).collect::<Vec<_>>().join(", ")
                },
                activity = activity(p, &posts),
                paused = if p.active { "" } else { " ; en pause" },
            )
        })
        .collect();
    format!("\nOù en est chaque projet :\n{}", lines.join("\n"))
}

/// La fiche du projet choisi : ce qu'il faut savoir avant de proposer quoi que ce soit.
pub fn project(ws: &Workspace, game: &Game) -> String {
    let id = game.id.as_str();
    let view = projects::projects(ws).ok().and_then(|all| all.into_iter().find(|p| p.id == id));
    let strategy = strategy::load(ws, id);
    let mut out =
        vec![format!("\n\nFICHE DU PROJET « {} », tirée des fichiers de l'app à l'instant (relis le fichier cité avant d'écrire dedans) :", game.name)];
    out.extend(strategy_lines(id, &strategy, view.as_ref()));
    out.extend(identity_lines(ws, game));
    if let Some(v) = &view {
        out.push(library_line(v));
        out.push(calendar_line(ws, game, v, &Posts::of(&drafts::list(ws).unwrap_or_default(), id)));
    }
    out.extend(numbers_lines(ws, game));
    out.join("\n")
}

fn cut(s: &str, max: usize) -> String {
    let s = s.trim().replace('\n', " ");
    if s.chars().count() <= max {
        return s;
    }
    format!("{}…", s.chars().take(max).collect::<String>().trim_end())
}

fn plural(n: usize, one: &str, many: &str) -> String {
    format!("{n} {}", if n > 1 { many } else { one })
}

fn kind_label(kind: &str) -> &str {
    match kind {
        "logiciel" => "logiciel",
        "perso" => "marque personnelle",
        "activite" => "activité ou boutique",
        "page" => "page ou communauté",
        _ => "jeu",
    }
}

fn format_label(format: &str) -> &str {
    match format {
        "video" => "vidéos",
        "text" => "posts texte",
        "carousel" => "carrousels",
        "photo" | "image" => "images",
        "story" => "stories",
        other => other,
    }
}

fn section_name(key: &str) -> &str {
    SECTIONS.iter().find(|(k, _)| *k == key).map(|(_, n)| *n).unwrap_or(key)
}

/// Les posts du projet hors vidéos (texte, image, carrousel, story), par état.
struct Posts {
    review: usize,
    ready: usize,
    next: Option<String>,
    done_30d: usize,
}

impl Posts {
    fn of(all: &[drafts::Draft], project: &str) -> Self {
        let mine: Vec<_> = all.iter().filter(|d| d.game_id == project && d.post).collect();
        let since = (chrono::Local::now().date_naive() - chrono::Duration::days(30)).to_string();
        Self {
            review: mine.iter().filter(|d| d.status == "draft").count(),
            ready: mine.iter().filter(|d| d.status == "ready").count(),
            next: mine.iter().filter(|d| d.status == "ready").filter_map(|d| d.local_date.clone()).min(),
            done_30d: mine.iter().filter(|d| d.status == "done" && d.local_date.as_deref().is_some_and(|x| x >= since.as_str())).count(),
        }
    }

    fn any(&self) -> bool {
        self.review + self.ready + self.done_30d > 0
    }

    fn line(&self) -> String {
        format!(
            "posts : {} à relire, {}{}, {} en 30 jours",
            self.review,
            plural(self.ready, "validé", "validés"),
            self.next.as_deref().map(|d| format!(" (prochain le {d})")).unwrap_or_default(),
            plural(self.done_30d, "publié", "publiés"),
        )
    }
}

/// Ce que le projet a en réserve et publie : ses vidéos, ses posts.
fn activity(p: &ProjectView, posts: &Posts) -> String {
    let mut parts = Vec::new();
    if p.formats.iter().any(|f| f == "video") {
        parts.push(match &p.until {
            Some(until) => format!(
                "{} jusqu'au {until}, {} en 30 jours",
                plural(p.queued, "vidéo prévue", "vidéos prévues"),
                plural(p.published_30d, "publiée", "publiées")
            ),
            None => format!("réserve de vidéos vide, {} en 30 jours", plural(p.published_30d, "publiée", "publiées")),
        });
    }
    if posts.any() || !p.formats.iter().any(|f| f == "video") {
        parts.push(posts.line());
    }
    parts.join(" ; ")
}

const SECTIONS: [(&str, &str); 6] = [
    ("positioning", "Positionnement"),
    ("content", "Contenu"),
    ("ideas", "Calendrier (réserve d'idées)"),
    ("launch", "Lancement"),
    ("growth", "Croissance"),
    ("review", "Échos"),
];

fn strategy_lines(id: &str, s: &Strategy, view: Option<&ProjectView>) -> Vec<String> {
    let built: Vec<&str> = view.map(|v| v.sections.iter().map(String::as_str).collect()).unwrap_or_default();
    let name = section_name;
    let missing: Vec<&str> = SECTIONS.iter().map(|(k, _)| *k).filter(|k| !built.contains(k)).map(name).collect();
    let mut out = vec![format!(
        "- Ce qu'Iris sait (config/games/{id}/strategy/) : {built}{missing}.",
        built = if built.is_empty() {
            "rien de construit".to_string()
        } else {
            format!("construits : {}", built.iter().map(|k| name(k)).collect::<Vec<_>>().join(", "))
        },
        missing = if missing.is_empty() {
            String::new()
        } else {
            format!(" ; pas encore : {} (propose de le construire quand la demande s'y appuie, config/prompts/sections.md)", missing.join(", "))
        },
    )];
    if let Some(p) = &s.positioning {
        if !p.statement.is_empty() {
            out.push(format!("  - Positionnement : {}", cut(&p.statement, 300)));
        }
        for v in p.value_props.iter().take(3) {
            out.push(format!("  - Promesse : {} (preuve : {})", cut(&v.benefit, 140), cut(&v.proof, 140)));
        }
        out.extend(audiences::brief(p).into_iter().map(|l| format!("  {}", cut(&l, 300))));
        out.extend(products::brief(p).into_iter().map(|l| format!("  {}", cut(&l, 300))));
        let never = products::never_say(p);
        if !never.is_empty() {
            out.push(format!("  - À ne jamais dire : {}", cut(&never.join(" ; "), 400)));
        }
    }
    if let Some(c) = &s.content {
        if !c.goal.is_empty() {
            out.push(format!("  - Objectif du contenu : {}", cut(&c.goal, 200)));
        }
        if !c.pillars.is_empty() {
            let pillars: Vec<String> = c
                .pillars
                .iter()
                .map(|p| {
                    let mut tags = vec![format!("{} %", p.share)];
                    if p.promotional {
                        tags.push("promo".into());
                    }
                    if !p.audiences.is_empty() {
                        tags.push(format!("pour {}", p.audiences.join(" et ")));
                    }
                    format!("`{}` {} ({})", p.id, p.name, tags.join(", "))
                })
                .collect();
            out.push(format!("  - Piliers : {}", pillars.join(" ; ")));
        }
        let mix: Vec<String> = c
            .format_mix
            .iter()
            .map(|m| {
                let parts: Vec<String> = [(m.video, "vidéo"), (m.carrousel, "carrousel"), (m.image, "image"), (m.texte, "texte"), (m.story, "story")]
                    .iter()
                    .filter(|(n, _)| *n > 0.0)
                    .map(|(n, f)| format!("{n} {f}"))
                    .collect();
                format!("{} : {}", m.platform, parts.join(", "))
            })
            .collect();
        if !mix.is_empty() {
            out.push(format!("  - Par semaine : {}", mix.join(" ; ")));
        }
        let today = chrono::Local::now().date_naive().to_string();
        let dates: Vec<String> = c.key_dates.iter().filter(|d| d.date >= today).take(5).map(|d| format!("{} {}", d.date, cut(&d.label, 60))).collect();
        if !dates.is_empty() {
            out.push(format!("  - Dates clés à venir : {}", dates.join(" ; ")));
        }
    }
    if let Some(i) = &s.ideas {
        let mut open: Vec<_> = i.ideas.iter().filter(|x| x.status != "faite").collect();
        open.sort_by_key(|x| x.status != "retenue");
        if !open.is_empty() {
            let chosen = open.iter().filter(|x| x.status == "retenue").count();
            let shown: Vec<String> = open
                .iter()
                .take(8)
                .map(|x| {
                    let tags: Vec<&str> = [x.pillar.as_str(), x.format.as_str(), x.platform.as_str()].into_iter().filter(|t| !t.is_empty()).collect();
                    format!("`{}` [{}] {}", x.id, tags.join(", "), cut(&x.title, 90))
                })
                .collect();
            out.push(format!(
                "  - Réserve d'idées (strategy/ideas.json) : {}{} ; {} : {}",
                plural(open.len(), "à faire", "à faire"),
                if chosen > 0 { format!(", dont {}", plural(chosen, "retenue", "retenues")) } else { String::new() },
                if open.len() > shown.len() { "les premières" } else { "les voici" },
                shown.join(" ; ")
            ));
        }
    }
    if let Some(l) = &s.launch {
        let next: Vec<String> = l.phases.iter().flat_map(|p| p.tasks.iter()).filter(|t| !t.done).take(3).map(|t| cut(&t.label, 80)).collect();
        out.push(format!(
            "  - Lancement{date} : {summary}{next}",
            date = l.date.as_deref().map(|d| format!(" ({d})")).unwrap_or_default(),
            summary = cut(&l.summary, 200),
            next = if next.is_empty() { String::new() } else { format!(" Prochaines tâches : {}.", next.join(" ; ")) },
        ));
    }
    if let Some(g) = s.growth.as_ref().filter(|g| !g.north_star.metric.is_empty()) {
        let n = &g.north_star;
        out.push(format!(
            "  - Croissance : étoile polaire « {} »{}",
            cut(&n.metric, 100),
            match (&n.current, &n.target) {
                (Some(c), Some(t)) => format!(" ({c}, visé {t})"),
                (None, Some(t)) => format!(" (visé {t})"),
                (Some(c), None) => format!(" ({c})"),
                _ => String::new(),
            }
        ));
    }
    if let Some(r) = &s.review {
        let notes: Vec<String> = r.learnings.iter().chain(r.decisions.iter()).take(4).map(|x| cut(x, 120)).collect();
        if !notes.is_empty() {
            out.push(format!("  - Dernier bilan ({}) : {}", cut(&r.period, 40), notes.join(" ; ")));
        }
    }
    out
}

fn identity_lines(ws: &Workspace, game: &Game) -> Vec<String> {
    let b = &game.brand;
    let mut out = vec![format!(
        "- Identité (page Identité) : couleurs encre {}, accent {}, fond {}, or {} ; {} ; signature {}.",
        b.ink,
        b.accent,
        b.parchment,
        b.gold,
        match (font_name(&b.font), font_name(&b.title_font)) {
            (text, title) if text == title => format!("police {text}"),
            (text, title) => format!("polices {text} (textes) et {title} (titres)"),
        },
        b.handle.clone().unwrap_or_else(|| identity::charter::default_handle(game)),
    )];
    out.extend(identity::charter::brief(ws, &game.id).lines().filter(|l| !l.trim().is_empty()).map(|l| format!("  {}", l.trim())));
    out
}

/// « fonts/Oxanium-Bold.ttf » → « Oxanium Bold ».
fn font_name(file: &str) -> String {
    std::path::Path::new(file).file_stem().map(|s| s.to_string_lossy().replace(['-', '_'], " ")).unwrap_or_else(|| file.to_string())
}

fn library_line(v: &ProjectView) -> String {
    let usable = v.media.iter().filter(|m| m.usable).count();
    let clips = v.media.iter().filter(|m| m.usable && m.video.is_some()).count();
    let folders: Vec<String> =
        v.folders.iter().map(|f| format!("{} ({})", f.name, v.media.iter().filter(|m| m.folder.as_deref() == Some(f.id.as_str())).count())).collect();
    format!(
        "- Médiathèque : {usable}{clips}{folders}{pending}.",
        usable = plural(usable, "visuel utilisable", "visuels utilisables"),
        clips = if clips > 0 { format!(", dont {}", plural(clips, "clip vidéo", "clips vidéo")) } else { String::new() },
        folders = if folders.is_empty() { String::new() } else { format!(" ; dossiers : {}", folders.join(", ")) },
        pending = if v.pending_media > 0 {
            format!(
                " ; {} (« Analyser les nouveaux visuels »)",
                plural(v.pending_media, "nouveau fichier pas encore analysé", "nouveaux fichiers pas encore analysés")
            )
        } else {
            String::new()
        },
    )
}

fn calendar_line(ws: &Workspace, game: &Game, v: &ProjectView, posts: &Posts) -> String {
    let atelier = std::fs::read_dir(ws.game_dir(&game.id).join("atelier"))
        .map(|r| r.flatten().filter(|e| e.path().extension().is_some_and(|x| x == "json")).count())
        .unwrap_or(0);
    let languages: Vec<String> = v
        .languages
        .iter()
        .map(|l| {
            format!(
                "{}{}",
                l.lang,
                if l.main {
                    " (principale)"
                } else if l.active {
                    ""
                } else {
                    " (en pause)"
                }
            )
        })
        .collect();
    let mut parts = Vec::new();
    if game.makes_videos() {
        parts.push(if v.rhythm.is_empty() {
            "vidéos sans créneau".to_string()
        } else {
            format!("vidéos {} (horaires choisis par l'utilisateur : ne les change pas sans son accord)", v.rhythm)
        });
        if let Some(n) = &v.next {
            parts.push(format!("prochaine : {} « {} »", n.slot.get(..16).unwrap_or(&n.slot).replace('T', " à "), cut(&n.hook, 70)));
        }
    }
    parts.push(activity(v, posts));
    if atelier > 0 {
        parts.push(format!("{} dans l'Atelier", plural(atelier, "vidéo en cours", "vidéos en cours")));
    }
    parts.push(format!("langues : {}", languages.join(", ")));
    format!("- Calendrier : {}.", parts.join(" ; "))
}

fn numbers_lines(ws: &Workspace, game: &Game) -> Vec<String> {
    let Ok(r) = review::local(ws, &game.id) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    let best: Vec<String> = r
        .videos
        .iter()
        .filter(|v| v.counts.views.is_some())
        .take(3)
        .map(|v| {
            let c = &v.counts;
            let mut n = vec![format!("{} vues", c.views.unwrap_or(0))];
            if let Some(l) = c.likes {
                n.push(format!("{l} j'aime"));
            }
            if let Some(k) = c.comments {
                n.push(format!("{k} commentaires"));
            }
            format!("« {} » ({}, {}) : {}", cut(&v.hook, 60), v.network, v.date, n.join(", "))
        })
        .collect();
    if !best.is_empty() {
        out.push(format!("- Chiffres (page Échos) : les plus vues : {}.", best.join(" ; ")));
    }
    let pillars: Vec<String> = r
        .pillars
        .iter()
        .filter(|p| p.count > 0 || p.target.is_some())
        .map(|p| match p.target {
            Some(t) => format!("{} {} % (visé {t} %)", p.name, p.actual),
            None => format!("{} {} %", p.name, p.actual),
        })
        .collect();
    // Le bilan des piliers ne compte que les vidéos : rien à en dire pour un projet qui n'en fait pas.
    if !pillars.is_empty() && game.makes_videos() {
        out.push(format!("  - Piliers des vidéos, 4 semaines passées et 4 à venir : {}", pillars.join(", ")));
    }
    let c = &r.comments;
    if c.total > 0 {
        let questions: Vec<String> = c.questions.iter().take(3).map(|q| format!("« {} »", cut(q, 80))).collect();
        out.push(format!(
            "  - Commentaires : {}, {}, {} à valider{}{}{}",
            plural(c.total, "reçu", "reçus"),
            plural(c.replied, "réponse envoyée", "réponses envoyées"),
            c.to_validate,
            if c.to_analyze > 0 { format!(", {} que tu n'as pas encore lus (« Analyser les commentaires », Échos)", c.to_analyze) } else { String::new() },
            if questions.is_empty() { String::new() } else { format!(" ; questions récentes : {}", questions.join(", ")) },
            c.report.as_ref().map(|r| format!(" ; ton dernier bilan ({}) : {}", r.at.format("%d/%m"), cut(&r.summary, 240))).unwrap_or_default(),
        ));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn long_text_is_cut_on_a_char_boundary() {
        assert_eq!(cut("court", 10), "court");
        assert_eq!(cut("énigme énigme énigme", 8), "énigme é…");
        assert_eq!(cut("deux\nlignes", 20), "deux lignes");
    }
}
