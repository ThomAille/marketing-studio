//! L'aperçu de la charte : les diapositives du projet (son dernier carrousel, son dernier post image, sa
//! dernière story) dessinées par le moteur des carrousels avec les réglages en cours, et son dernier post
//! texte. Pour un format qui n'a encore rien, un exemple.

use serde::Serialize;
use serde_json::json;
use std::path::PathBuf;

use super::{charter::Charter, color, Look};
use crate::engine::carousel::{self, model, render, Design};
use crate::engine::config::{self, Game};
use crate::engine::drafts::{self, Draft};
use crate::engine::workspace::Workspace;

const CAPTION_MAX: usize = 220;
const TEXT_MAX: usize = 700;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tile {
    /// « carousel », « image » ou « story ».
    pub kind: &'static str,
    pub label: String,
    pub html: String,
    pub width: u32,
    pub height: u32,
}

/// Une mise en page (du projet ou de départ), dessinée avec les réglages en cours.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutTile {
    pub id: String,
    pub name: String,
    /// « app », « claude » ou « toi ».
    pub by: String,
    pub note: String,
    pub when: String,
    /// Les contenus du projet qui ont une diapositive dans cette mise en page.
    pub used: usize,
    pub elements: usize,
    pub html: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TextSample {
    pub network: String,
    pub body: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Samples {
    /// Feuille de style des diapositives (polices et couleurs en cours).
    pub css: String,
    pub tiles: Vec<Tile>,
    /// La légende du dernier post image ou carrousel, sous sa vignette.
    pub caption: Option<String>,
    pub text: Option<TextSample>,
    /// Les fonds du projet, dessinés avec les réglages en cours.
    pub backdrops: Vec<carousel::Swatch>,
    /// Les mises en page du projet, puis celles de départ ; et ce que Claude peut en faire (« libre » ou « strict »).
    pub layouts: Vec<LayoutTile>,
    pub freedom: String,
    /// Polices et images que la page doit pouvoir lire.
    #[serde(skip)]
    pub files: Vec<PathBuf>,
}

fn cut(s: &str, max: usize) -> String {
    let s = s.trim();
    match s.char_indices().nth(max) {
        Some((i, _)) => format!("{}…", s[..i].trim_end()),
        None => s.to_string(),
    }
}

/// Le moteur des diapositives avec les réglages en cours (pas encore enregistrés).
fn slide_look(ws: &Workspace, game: &Game, look: &Look, charter: &Charter, channel: &str) -> render::Look {
    let mut l = render::look(ws, game, channel);
    let set = |into: &mut String, label: &str, value: &str| {
        if let Ok(c) = color(label, value) {
            *into = c;
        }
    };
    set(&mut l.ink, "Encre", &look.ink);
    set(&mut l.paper, "Papier", &look.parchment);
    set(&mut l.vive, "Couleur vive", &look.gold);
    set(&mut l.accent, "Mise en avant", &look.accent);
    l.shade = look.shade.as_deref().and_then(|s| color("Fond sombre", s).ok()).unwrap_or_else(|| l.ink.clone());
    l.title_font = render::font_file(ws, game, &look.title_font);
    l.text_font = render::font_file(ws, game, &look.font);
    let logo = look.icon.as_deref().and_then(|r| render::image_file(ws, game, r));
    let on = |p: &str| charter.logo_on.iter().any(|x| x == p);
    l.logo = logo.clone().filter(|_| on("fin"));
    l.corner = logo.filter(|_| on("coin"));
    l.title_scale = render::scale(Some(charter.title_scale));
    l.text_scale = render::scale(Some(charter.text_scale));
    l.backdrops = charter.backgrounds.clone();
    l.default_backdrop = charter.background.clone().filter(|id| l.backdrops.iter().any(|b| &b.id == id));
    l.handle = match charter.handle.trim() {
        "" => render::handle(game, channel),
        h => h.to_string(),
    };
    l
}

struct Painter<'a> {
    ws: &'a Workspace,
    game: &'a Game,
    look: &'a Look,
    charter: &'a Charter,
    base: &'a str,
    tiles: Vec<Tile>,
    files: Vec<PathBuf>,
}

impl Painter<'_> {
    fn add(&mut self, kind: &'static str, label: &str, design: &Design, i: usize, channel: &str) {
        let l = slide_look(self.ws, self.game, self.look, self.charter, channel);
        let image = |r: &str| render::image_file(self.ws, self.game, r);
        let ctx = render::Ctx { look: &l, urls: render::Urls::Asset(self.base), image: &image, app: false, story: kind == "story" };
        let html = render::slide(&ctx, design, i);
        let (width, height) = model::size(&design.ratio);
        self.files.extend(carousel::backdrop::files(&l, design, &image));
        self.files.extend([l.title_font, l.text_font, l.logo, l.corner].into_iter().flatten());
        self.files.extend(design.slides.get(i).and_then(|s| s.image.as_deref()).and_then(image));
        self.files.extend(design.slides.get(i).and_then(|s| s.elements.as_deref()).into_iter().flat_map(carousel::element::sources).filter_map(image));
        self.tiles.push(Tile { kind, label: label.to_string(), html, width, height });
    }
}

/// Le premier visuel utilisable de la médiathèque, pour les exemples.
fn any_image(ws: &Workspace, game: &Game) -> Option<String> {
    game.images.iter().filter(|(_, d)| d.is_usable() && d.video.is_none()).map(|(id, _)| id).find(|id| render::image_file(ws, game, id).is_some()).cloned()
}

/// Un exemple, en diapositives libres comme celles que Claude monte.
fn demo(value: serde_json::Value, handle: &str) -> Design {
    let mut d: Design = serde_json::from_value(value).unwrap_or_default();
    d.slides = d.slides.iter().map(|s| carousel::layouts::from_fixed(s, handle)).collect();
    model::normalize(&mut d);
    d
}

/// Les mises en page du projet et celles de départ, dessinées avec les réglages en cours.
fn layout_tiles(ws: &Workspace, game: &Game, l: &render::Look, base: &str, files: &mut Vec<PathBuf>) -> (Vec<LayoutTile>, String) {
    let own = carousel::layouts::load(ws, &game.id);
    let used = carousel::layouts::used(ws, &game.id);
    let image = |r: &str| render::image_file(ws, game, r);
    let ctx = render::Ctx { look: l, urls: render::Urls::Asset(base), image: &image, app: true, story: false };
    let tiles = own
        .layouts
        .iter()
        .chain(carousel::layouts::base())
        .map(|t| {
            let s = model::SlideDesign { layout: t.id.clone(), background: t.background.clone(), effect: t.effect.clone(), foot: t.foot, elements: Some(t.elements.clone()), ..Default::default() };
            // Rangée comme une diapositive du milieu d'un carrousel : « 2 / 3 » en bas.
            let d = Design { ratio: "4:5".into(), slides: vec![s.clone(), s, model::SlideDesign::default()], model: None };
            files.extend(carousel::element::sources(&t.elements).filter_map(image));
            LayoutTile {
                id: t.id.clone(),
                name: t.name.clone(),
                by: t.by.clone(),
                note: t.note.clone(),
                when: t.when.clone(),
                used: used.get(&t.id).copied().unwrap_or(0),
                elements: t.elements.len(),
                html: render::slide(&ctx, &d, 1),
            }
        })
        .collect();
    (tiles, own.freedom)
}

pub fn build(ws: &Workspace, game: &Game, look: &Look, charter: &Charter, base: &str) -> Samples {
    let mut posts: Vec<Draft> = drafts::list(ws).unwrap_or_default().into_iter().filter(|d| d.game_id == game.id && d.post).collect();
    posts.sort_by(|a, b| b.modified.cmp(&a.modified));
    let designed = |format: &str| {
        posts.iter().filter(|d| d.format == format).find_map(|d| carousel::read_design(ws, &game.id, &d.id).filter(|x| !x.slides.is_empty()).map(|x| (d, x)))
    };
    let has = |f: &str| game.formats.iter().any(|x| x == f);
    let any = |f: &str| posts.iter().any(|d| d.format == f);
    let platforms = config::load_studio(ws).map(|s| config::auto_platforms(&s, game)).unwrap_or_default();
    let channel = posts.first().map(|d| d.channel.clone()).or_else(|| platforms.first().cloned()).unwrap_or_else(|| "instagram".into());
    let picture = any_image(ws, game);
    let tu = charter.rules.address.as_deref() != Some("vous");
    let handle = slide_look(ws, game, look, charter, &channel).handle;
    let mut p = Painter { ws, game, look, charter, base, tiles: Vec::new(), files: Vec::new() };
    let mut caption = None;

    if has("carousel") || any("carousel") {
        match designed("carousel") {
            Some((d, x)) => {
                let last = x.slides.len() - 1;
                p.add("carousel", "Carrousel · couverture", &x, 0, &d.channel);
                if last >= 1 {
                    p.add("carousel", "Carrousel · diapositive", &x, 1, &d.channel);
                }
                if last >= 2 {
                    p.add("carousel", "Carrousel · dernière diapositive", &x, last, &d.channel);
                }
                caption = Some(cut(&d.caption, CAPTION_MAX)).filter(|c| !c.is_empty());
            }
            None => {
                let x = demo(json!({ "ratio": "4:5", "slides": [
                    { "layout": "couverture", "kicker": "Exemple", "title": "Ta couverture, avec **un mot** en couleur", "image": picture },
                    { "layout": "texte", "title": "Une idée par diapositive", "text": "Le texte de la diapositive, avec **l'essentiel** en couleur." },
                    { "layout": "fin", "title": if tu { "Abonne-toi pour la suite" } else { "Abonnez-vous pour la suite" } },
                ]}), &handle);
                for (i, label) in ["Carrousel · couverture", "Carrousel · diapositive", "Carrousel · dernière diapositive"].iter().enumerate() {
                    p.add("carousel", label, &x, i, &channel);
                }
            }
        }
    }
    if has("photo") || any("image") {
        match designed("image") {
            Some((d, x)) => {
                p.add("image", "Post image", &x, 0, &d.channel);
                caption = Some(cut(&d.caption, CAPTION_MAX)).filter(|c| !c.is_empty()).or(caption);
            }
            None => {
                let x = match &picture {
                    Some(img) => demo(json!({ "ratio": "4:5", "slides": [{ "layout": "plein-cadre", "title": "Ton post image, avec **un mot** en couleur", "image": img }] }), &handle),
                    None => demo(json!({ "ratio": "4:5", "slides": [{ "layout": "texte", "background": "accent", "title": "Ton post image, avec **un mot** en couleur" }] }), &handle),
                };
                p.add("image", "Post image", &x, 0, &channel);
            }
        }
    }
    let instagram = platforms.iter().any(|x| x == "instagram") && (has("carousel") || has("photo"));
    if any("story") || has("story") || instagram {
        match designed("story") {
            Some((d, x)) => p.add("story", "Story", &x, 0, &d.channel),
            None => {
                let x = demo(json!({ "ratio": "9:16", "slides": [{ "layout": "texte", "background": "accent", "title": "Ta story, **en grand**", "text": "Une question, un sondage, un lien." }] }), &handle);
                p.add("story", "Story", &x, 0, "instagram");
            }
        }
    }
    let text = (has("text") || any("text"))
        .then(|| posts.iter().find(|d| d.format == "text" && !d.body.trim().is_empty()))
        .flatten()
        .map(|d| TextSample { network: crate::engine::publish::label(&d.channel).to_string(), body: cut(&d.body, TEXT_MAX) });

    let l = slide_look(ws, game, look, charter, &channel);
    let urls = render::Urls::Asset(base);
    let image = |r: &str| render::image_file(ws, game, r);
    let backdrops = carousel::swatches(&l, &urls, &image);
    let mut files = p.files;
    files.extend(carousel::backdrop::files(&l, &Design::default(), &image));
    let (layouts, freedom) = layout_tiles(ws, game, &l, base, &mut files);
    Samples { css: render::css(&l, &urls), tiles: p.tiles, caption, text, backdrops, layouts, freedom, files }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn long_texts_are_cut_on_a_char() {
        assert_eq!(cut("  Énigme du soir  ", 50), "Énigme du soir");
        assert_eq!(cut("éééé ééé", 5), "éééé…");
    }
}
