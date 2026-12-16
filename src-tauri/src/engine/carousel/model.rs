//! La maquette d'un carrousel : config/games/<projet>/drafts/<id>.slides.json, à côté du brouillon
//! <id>.md (son en-tête, et la légende pour corps). Claude l'écrit, l'Atelier la retouche.
//!
//! Chaque diapositive prend une mise en page (le plan d'un carrousel selon social-content :
//! couverture, contexte, points, récap, appel à l'action) et ses textes. Ce que l'utilisateur
//! déplace ou agrandit à la souris est gardé dans `edits` : le bloc quitte alors la mise en page
//! et reste où il a été posé.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

use super::super::textposts::Slide;
use super::element::Element;

/// Formats d'image : (nom, largeur, hauteur).
pub const RATIOS: &[(&str, u32, u32)] = &[("4:5", 1080, 1350), ("1:1", 1080, 1080), ("3:4", 1080, 1440), ("9:16", 1080, 1920)];
pub const MAX_SLIDES: usize = 20;
/// social-content : « une idée par diapositive, 30 à 40 mots au plus ».
pub const WORDS_MAX: usize = 40;
/// Accroche de couverture : courte, pour donner envie de glisser.
pub const COVER_WORDS_MAX: usize = 12;

/// Les blocs d'une diapositive ; `sticker` : celui d'un écran de story (voir story.rs), posé dans Instagram.
pub const BLOCKS: &[&str] = &["kicker", "title", "text", "number", "image", "sticker"];
/// Fonds : couleurs de l'identité visuelle, ou l'image de la diapositive en plein cadre. Aussi : #rrggbb, un fond
/// du projet (`fond:<id>`) ou une photo de fond (`photo:<visuel>`), voir backdrop.rs.
pub const BACKGROUNDS: &[&str] = &["clair", "sombre", "vive", "accent", "image"];
/// Couleurs de texte qu'un bloc peut prendre.
pub const COLORS: &[&str] = &["encre", "papier", "vive", "accent", "blanc"];
pub const ALIGNS: &[&str] = &["left", "center", "right"];

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Layout {
    pub id: &'static str,
    pub label: &'static str,
    /// Sa place dans le plan d'un carrousel (social-content, « Carousel Outlines »).
    pub role: &'static str,
    /// Les blocs qu'elle montre, dans l'ordre.
    pub blocks: &'static [&'static str],
    /// Fond quand la diapositive n'en choisit pas.
    pub background: &'static str,
    /// Pour Claude et pour l'infobulle de l'Atelier.
    pub hint: &'static str,
}

pub const LAYOUTS: &[Layout] = &[
    Layout {
        id: "couverture",
        label: "Couverture",
        role: "couverture",
        blocks: &["kicker", "title", "text", "image"],
        background: "sombre",
        hint: "l'accroche en grand (12 mots au plus), qui donne envie de glisser ; une image s'y met en fond",
    },
    Layout {
        id: "texte",
        label: "Titre et texte",
        role: "contexte ou point",
        blocks: &["kicker", "title", "text"],
        background: "clair",
        hint: "une idée : un titre, deux phrases au plus",
    },
    Layout {
        id: "image-haut",
        label: "Image en haut",
        role: "point illustré",
        blocks: &["image", "kicker", "title", "text"],
        background: "clair",
        hint: "une image, puis un titre court et une phrase",
    },
    Layout {
        id: "plein-cadre",
        label: "Image plein cadre",
        role: "point visuel",
        blocks: &["image", "kicker", "title", "text"],
        background: "image",
        hint: "l'image remplit la diapositive, le texte se pose en bas sur un voile sombre",
    },
    Layout {
        id: "photo",
        label: "Photo seule",
        role: "post image",
        blocks: &["image"],
        background: "image",
        hint: "l'image seule, sans texte, sans voile ni compte du projet : une photo ou un visuel déjà composé",
    },
    Layout {
        id: "chiffre",
        label: "Chiffre clé",
        role: "preuve",
        blocks: &["number", "title", "text"],
        background: "clair",
        hint: "un chiffre énorme dans `number` (« 27 », « ×3 », « 92 % »), ce qu'il mesure en titre",
    },
    Layout {
        id: "citation",
        label: "Citation",
        role: "preuve",
        blocks: &["title", "text"],
        background: "clair",
        hint: "la citation en titre, sans guillemets ; son auteur en texte",
    },
    Layout {
        id: "liste",
        label: "Liste",
        role: "récap",
        blocks: &["kicker", "title", "text"],
        background: "clair",
        hint: "le récap : un titre, puis une ligne de texte par point (3 à 5)",
    },
    Layout {
        id: "fin",
        label: "Appel à l'action",
        role: "action",
        blocks: &["image", "title", "text"],
        background: "vive",
        hint: "ce qu'on demande (s'abonner, enregistrer, commenter, essayer) ; sans image, le logo du projet s'y met",
    },
];

pub fn layout(id: &str) -> &'static Layout {
    LAYOUTS.iter().find(|l| l.id == id).unwrap_or(&LAYOUTS[1])
}

/// Taille d'une diapositive pour un format.
pub fn size(ratio: &str) -> (u32, u32) {
    RATIOS.iter().find(|(r, _, _)| *r == ratio).map(|(_, w, h)| (*w, *h)).unwrap_or((1080, 1350))
}

fn default_ratio() -> String {
    "4:5".into()
}

/// Retouche d'un bloc faite dans l'Atelier (ou demandée à Claude).
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct BlockEdit {
    /// Position et taille en % de la diapositive : le bloc quitte la mise en page.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub x: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub y: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub w: Option<f32>,
    /// Hauteur : l'image seulement (un texte prend la hauteur de ses lignes).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub h: Option<f32>,
    /// Taille du texte en pixels (la diapositive fait 1080 de large).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub align: Option<String>,
    /// Une des COLORS, ou #rrggbb.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
}

impl BlockEdit {
    fn is_empty(&self) -> bool {
        *self == BlockEdit::default()
    }
    /// Le bloc a été posé à la main.
    pub fn placed(&self) -> bool {
        self.x.is_some() && self.y.is_some()
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct SlideDesign {
    pub layout: String,
    /// Un des BACKGROUNDS, #rrggbb, `fond:<id>` ou `photo:<visuel>` ; absent : le fond par défaut du projet, sinon celui de la mise en page.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background: Option<String>,
    /// Effet sur un fond de couleur (voir backdrop::EFFECTS).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub effect: Option<String>,
    /// Voile sur un fond d'image : négatif clair, positif sombre ; absent : automatique.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub veil: Option<f32>,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub kicker: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub title: String,
    /// Le texte ; `**mot**` le met en couleur, une ligne par point dans une liste.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub text: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub number: String,
    /// Un visuel de la médiathèque (son id), ou un fichier `@generated/…`, `@medias/…`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image: Option<String>,
    /// Ce que l'image montre, ou doit montrer : la consigne donnée à Codex.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub image_prompt: String,
    /// "cover" (remplit le cadre, par défaut) ou "contain" (l'image entière).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fit: Option<String>,
    /// Point de l'image gardé au cadrage, en % (horizontal, vertical).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub focus: Option<[f32; 2]>,
    /// Recadrage : l'image (ou la photo de fond) agrandie autour de `focus` (1 à 5) ; absent : elle remplit juste son cadre.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub zoom: Option<f32>,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub edits: BTreeMap<String, BlockEdit>,
    /// Diapositive libre : ses éléments (element.rs), et `layout` la mise en page dont elle vient ; absent : une mise en page fixe et ses blocs.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub elements: Option<Vec<Element>>,
    /// `false` : sans pied de page (compte, « Glisse → », numéro).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub foot: Option<bool>,
    /// Écran de story : le sticker à poser dans Instagram (sondage, question…).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sticker: Option<super::story::Sticker>,
    /// Écran de story fait d'une vidéo du projet (`<unité>/<post>`) : il part tel que la vidéo est montée
    /// (60 secondes au plus) ; son image (`@video/…`) en est l'affiche, pour les aperçus.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub video: Option<String>,
    /// Seulement dans le brouillon où l'on retouche un modèle : le type de diapositive que cette diapositive dessine.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub part: Option<Part>,
}

/// Un type de diapositive d'un modèle, tel que son brouillon d'édition le tient : son nom, combien de fois il revient.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Part {
    #[serde(skip_serializing_if = "String::is_empty")]
    pub id: String,
    pub name: String,
    pub min: u8,
    pub max: u8,
}

impl SlideDesign {
    pub fn background(&self) -> &str {
        self.background.as_deref().unwrap_or(layout(&self.layout).background)
    }
    pub fn words(&self) -> usize {
        if let Some(list) = &self.elements {
            return super::element::words(list);
        }
        [&self.kicker, &self.title, &self.text, &self.number]
            .iter()
            .map(|t| t.split_whitespace().filter(|w| w.chars().any(char::is_alphanumeric)).count())
            .sum()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Design {
    #[serde(default = "default_ratio")]
    pub ratio: String,
    #[serde(default)]
    pub slides: Vec<SlideDesign>,
    /// Le modèle du contenu (models.json) ; ses diapositives disent leur type par leur mise en page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
}

impl Default for Design {
    fn default() -> Self {
        Design { ratio: default_ratio(), slides: Vec::new(), model: None }
    }
}

/// Noms que Claude pourrait employer pour une mise en page.
fn alias(id: &str) -> &'static str {
    match id.trim().to_lowercase().as_str() {
        "couverture" | "cover" | "hook" | "accroche" => "couverture",
        "image-haut" | "image" | "image-top" | "illustration" => "image-haut",
        "plein-cadre" | "full" | "fullbleed" | "full-bleed" => "plein-cadre",
        "photo" | "photo-seule" | "picture" | "image-seule" => "photo",
        "chiffre" | "stat" | "number" | "nombre" => "chiffre",
        "citation" | "quote" | "temoignage" | "témoignage" => "citation",
        "liste" | "list" | "recap" | "récap" | "summary" => "liste",
        "fin" | "cta" | "action" | "appel" => "fin",
        _ => "texte",
    }
}

use super::backdrop::{self, is_hex};

/// Un fond de diapositive valable, remis au propre ; `None` sinon.
pub(super) fn background(b: &str) -> Option<String> {
    let b = b.trim();
    if let Some(id) = b.strip_prefix("fond:") {
        let id = backdrop::slug(id);
        return (!id.is_empty()).then(|| format!("fond:{id}"));
    }
    if let Some(r) = b.strip_prefix("photo:") {
        return backdrop::image_ref(r).map(|r| format!("photo:{r}"));
    }
    let b = b.to_lowercase();
    (BACKGROUNDS.contains(&b.as_str()) || is_hex(&b)).then_some(b)
}

fn clamp(v: Option<f32>, lo: f32, hi: f32) -> Option<f32> {
    v.filter(|x| x.is_finite()).map(|x| (x.clamp(lo, hi) * 10.0).round() / 10.0)
}

/// Remet la maquette dans les clous (noms inconnus, valeurs hors limites) sans rien refuser :
/// Claude l'écrit à la main, l'interface la modifie à la souris.
pub fn normalize(d: &mut Design) {
    if !RATIOS.iter().any(|(r, _, _)| *r == d.ratio) {
        d.ratio = default_ratio();
    }
    d.model = d.model.take().map(|m| backdrop::slug(&m)).filter(|m| !m.is_empty());
    d.slides.truncate(MAX_SLIDES);
    for s in &mut d.slides {
        s.background = s.background.take().and_then(|b| background(&b));
        s.effect = s.effect.take().map(|e| e.trim().to_lowercase()).filter(|e| backdrop::effect_ok(e));
        s.veil = backdrop::veil(s.veil);
        super::story::normalize(&mut s.sticker);
        if let Some(list) = s.elements.as_mut() {
            super::element::normalize(list);
            let id = backdrop::slug(&s.layout);
            s.layout = if id.is_empty() { "libre".into() } else { id };
            s.foot = s.foot.filter(|f| !f);
            // Une diapositive libre n'a que ses éléments : les blocs d'une mise en page fixe n'y comptent plus.
            let sticker = s.edits.remove("sticker");
            // Son cadrage ne sert qu'à une photo posée en fond : ses images ont le leur.
            let photo = s.background.as_deref().is_some_and(|b| b.starts_with("photo:"));
            let (focus, zoom) = if photo { (s.focus, s.zoom) } else { (None, None) };
            *s = SlideDesign { focus, zoom, layout: std::mem::take(&mut s.layout), background: s.background.take(), effect: s.effect.take(), veil: s.veil, elements: s.elements.take(), foot: s.foot, sticker: s.sticker.take(), video: s.video.take(), part: s.part.take(), ..Default::default() };
            s.edits.extend(sticker.map(|e| ("sticker".to_string(), e)));
        } else {
            s.layout = alias(&s.layout).to_string();
            s.foot = None;
        }
        s.image = s.image.take().map(|i| i.trim().to_string()).filter(|i| !i.is_empty());
        s.fit = s.fit.take().filter(|f| f == "cover" || f == "contain");
        s.focus = s.focus.map(|[x, y]| [x.clamp(0.0, 100.0), y.clamp(0.0, 100.0)]).filter(|f| f.iter().all(|v| v.is_finite()));
        s.zoom = s.zoom.filter(|z| z.is_finite()).map(|z| (z.clamp(1.0, 5.0) * 100.0).round() / 100.0).filter(|z| *z > 1.0);
        for t in [&mut s.kicker, &mut s.title, &mut s.text, &mut s.number] {
            *t = t.trim_end().to_string();
        }
        s.edits.retain(|k, _| BLOCKS.contains(&k.as_str()));
        for e in s.edits.values_mut() {
            e.x = clamp(e.x, -50.0, 150.0);
            e.y = clamp(e.y, -50.0, 150.0);
            e.w = clamp(e.w, 3.0, 150.0);
            e.h = clamp(e.h, 3.0, 150.0);
            e.size = clamp(e.size, 12.0, 400.0);
            e.align = e.align.take().filter(|a| ALIGNS.contains(&a.as_str()));
            e.color = e.color.take().map(|c| c.trim().to_lowercase()).filter(|c| COLORS.contains(&c.as_str()) || is_hex(c));
            if !e.placed() {
                (e.x, e.y) = (None, None);
            }
        }
        s.edits.retain(|_, e| !e.is_empty());
    }
}

/// Ce qui mérite l'œil de l'utilisateur avant publication.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Problem {
    /// Diapositive concernée (0 = la première) ; absent : le carrousel entier.
    pub slide: Option<usize>,
    pub text: String,
}

pub fn problems(d: &Design) -> Vec<Problem> {
    let mut out = Vec::new();
    let mut say = |slide: Option<usize>, text: String| out.push(Problem { slide, text });
    if d.slides.is_empty() {
        say(None, "Pas encore de diapositive".into());
    }
    for (i, s) in d.slides.iter().enumerate() {
        if let Some(list) = &s.elements {
            super::element::problems(i, list, s.sticker.is_some(), &mut say);
            continue;
        }
        let n = s.words();
        if s.title.trim().is_empty() && s.text.trim().is_empty() && s.number.trim().is_empty() && s.image.is_none() && s.sticker.is_none() {
            say(Some(i), format!("Diapositive {} vide", i + 1));
        }
        if n > WORDS_MAX {
            say(Some(i), format!("Diapositive {} : {n} mots, {WORDS_MAX} au plus pour qu'elle se lise d'un coup d'œil", i + 1));
        }
        if s.layout == "couverture" && s.title.split_whitespace().count() > COVER_WORDS_MAX {
            say(Some(i), format!("Couverture : accroche de {} mots, {COVER_WORDS_MAX} au plus", s.title.split_whitespace().count()));
        }
        if s.layout == "chiffre" && s.number.trim().is_empty() {
            say(Some(i), format!("Diapositive {} : le chiffre clé manque", i + 1));
        }
        if s.image.is_none() && !s.image_prompt.trim().is_empty() {
            say(Some(i), format!("Diapositive {} : image à dessiner", i + 1));
        } else if s.image.is_none() && s.layout == "photo" {
            say(Some(i), format!("Diapositive {} : choisis la photo", i + 1));
        } else if s.image.is_none() && (s.layout == "plein-cadre" || s.background() == "image") {
            say(Some(i), format!("Diapositive {} : il faut une image pour le plein cadre", i + 1));
        } else if s.image.is_none() && s.layout == "image-haut" {
            say(Some(i), format!("Diapositive {} : choisis une image, ou change de mise en page", i + 1));
        }
    }
    out
}

/// Une maquette à partir de l'ancien format texte (blocs séparés par `---`).
pub fn from_slides(slides: &[Slide]) -> Design {
    let slides = slides
        .iter()
        .enumerate()
        .map(|(i, s)| {
            let pictured = s.image.is_some() || !s.image_prompt.is_empty();
            SlideDesign {
                layout: match i {
                    0 => "couverture",
                    _ if pictured => "image-haut",
                    _ => "texte",
                }
                .into(),
                kicker: s.kicker.clone(),
                title: s.title.clone(),
                text: s.body.clone(),
                image: s.image.clone(),
                image_prompt: s.image_prompt.clone(),
                ..Default::default()
            }
        })
        .collect();
    Design { ratio: default_ratio(), slides, model: None }
}

/// Le résumé d'une diapositive pour « À valider », le Planning et Codex.
pub fn summary(d: &Design) -> Vec<Slide> {
    d.slides
        .iter()
        .map(|s| match &s.elements {
            Some(list) => super::element::summary(list),
            None => Slide {
            kicker: s.kicker.clone(),
            title: if s.layout == "chiffre" && !s.number.is_empty() {
                format!("{} · {}", s.number, s.title).trim_end_matches(" · ").to_string()
            } else {
                s.title.clone()
            },
            body: s.text.clone(),
            image: s.image.clone(),
            image_prompt: s.image_prompt.clone(),
            image_src: None,
            },
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn claude_names_and_wild_values_are_tamed() {
        let mut d: Design = serde_json::from_str(
            r##"{"ratio":"16:9","slides":[
              {"layout":"cover","title":"Accroche","background":"Sombre"},
              {"layout":"stat","number":"27","title":"vidéos","edits":{"title":{"x":10,"y":200,"size":9000,"align":"middle","color":"#ABC"},"footer":{"x":1,"y":1},"text":{"x":5}}},
              {"layout":"inconnue","text":"x  ","background":"rouge","image":"  ","fit":"zoom","focus":[150,-3]}
            ]}"##,
        )
        .unwrap();
        normalize(&mut d);
        assert_eq!(d.ratio, "4:5");
        assert_eq!(d.slides.iter().map(|s| s.layout.as_str()).collect::<Vec<_>>(), ["couverture", "chiffre", "texte"]);
        assert_eq!(d.slides[0].background.as_deref(), Some("sombre"));
        let e = &d.slides[1].edits;
        assert_eq!(e.keys().collect::<Vec<_>>(), ["title"], "bloc inconnu et retouche sans position retirés");
        assert_eq!((e["title"].y, e["title"].size, e["title"].align.as_deref(), e["title"].color.as_deref()), (Some(150.0), Some(400.0), None, Some("#abc")));
        let s = &d.slides[2];
        assert_eq!((s.background.as_deref(), s.image.as_deref(), s.fit.as_deref(), s.focus, s.text.as_str()), (None, None, None, Some([100.0, 0.0]), "x"));
        let mut b: Design = serde_json::from_str(
            r##"{"slides":[{"background":"fond:Aquarelle Bleue","effect":"Grain","veil":-2},{"background":"photo:@medias/Classe 1.JPG","effect":"paillettes"},{"background":"photo:../x.png"},{"background":"fond:"}]}"##,
        )
        .unwrap();
        normalize(&mut b);
        let got: Vec<_> = b.slides.iter().map(|s| (s.background.as_deref(), s.effect.as_deref(), s.veil)).collect();
        assert_eq!(got, [(Some("fond:aquarelle-bleue"), Some("grain"), Some(-0.85)), (Some("photo:@medias/Classe 1.JPG"), None, None), (None, None, None), (None, None, None)]);
        // Rien d'inutile n'est écrit dans le fichier.
        let json = serde_json::to_string(&d.slides[2]).unwrap();
        assert_eq!(json, r#"{"layout":"texte","text":"x","focus":[100.0,0.0]}"#);
    }

    #[test]
    fn a_free_slide_crops_only_its_background_photo() {
        let tidy = |background: &str| {
            let json = format!(r#"{{"ratio":"4:5","slides":[{{"layout":"libre","background":"{background}","focus":[30,70],"zoom":9,"elements":[{{"type":"text","text":"A","x":5,"y":5,"w":50}}]}}]}}"#);
            let mut d: Design = serde_json::from_str(&json).unwrap();
            normalize(&mut d);
            (d.slides[0].focus, d.slides[0].zoom)
        };
        assert_eq!(tidy("photo:a"), (Some([30.0, 70.0]), Some(5.0)));
        assert_eq!(tidy("clair"), (None, None));
    }

    #[test]
    fn problems_follow_the_carousel_rules() {
        let long = "mot ".repeat(45);
        let d = Design {
            ratio: "4:5".into(),
            slides: vec![
                SlideDesign {
                    layout: "couverture".into(),
                    title: "un deux trois quatre cinq six sept huit neuf dix onze douze treize".into(),
                    ..Default::default()
                },
                SlideDesign { layout: "texte".into(), title: "Titre".into(), text: long, ..Default::default() },
                SlideDesign { layout: "chiffre".into(), title: "vidéos".into(), ..Default::default() },
                SlideDesign { layout: "plein-cadre".into(), title: "Vue".into(), ..Default::default() },
                SlideDesign { layout: "image-haut".into(), title: "Vue".into(), image_prompt: "un château".into(), ..Default::default() },
                SlideDesign { layout: "texte".into(), ..Default::default() },
            ],
            model: None,
        };
        let p: Vec<(Option<usize>, String)> = problems(&d).into_iter().map(|p| (p.slide, p.text)).collect();
        assert!(p.iter().any(|(s, t)| *s == Some(0) && t.contains("13 mots")));
        assert!(p.iter().any(|(s, t)| *s == Some(1) && t.contains("46 mots")));
        assert!(p.iter().any(|(s, t)| *s == Some(2) && t.contains("chiffre clé")));
        assert!(p.iter().any(|(s, t)| *s == Some(3) && t.contains("plein cadre")));
        assert!(p.iter().any(|(s, t)| *s == Some(4) && t.contains("à dessiner")));
        assert!(p.iter().any(|(s, t)| *s == Some(5) && t.contains("vide")));
        assert!(problems(&Design::default())[0].text.contains("Pas encore"));
    }

    #[test]
    fn old_text_carousels_become_designs() {
        let (_, slides) = super::super::super::textposts::split_slides("Légende\n---\n# Accroche\n---\n# Point\nTexte\n![Un château]()\n---\n# Fin\n");
        let d = from_slides(&slides);
        assert_eq!(d.slides.iter().map(|s| s.layout.as_str()).collect::<Vec<_>>(), ["couverture", "image-haut", "texte"]);
        assert_eq!((d.slides[1].text.as_str(), d.slides[1].image_prompt.as_str()), ("Texte", "Un château"));
        let back = summary(&d);
        assert_eq!((back[1].title.as_str(), back[1].body.as_str()), ("Point", "Texte"));
    }
}
