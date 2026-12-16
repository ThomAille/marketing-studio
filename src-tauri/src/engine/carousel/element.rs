//! Les éléments d'une diapositive libre : des textes, des images, des formes et des décors posés en % de la
//! diapositive, chacun avec sa rotation et son style. Claude compose ainsi la mise en page que la demande
//! appelle (un style, une image de référence) ; tout ce qui se lit reste du texte, qu'on retouche à la main.
//!
//! Le rôle d'un élément (titre, texte, surtitre, image…) dit ce qu'il est : une autre mise en page reprend le
//! titre à la place du titre (voir layouts.rs). Claude écrit ces éléments à la main : tout ce qui sort des
//! clous est remis au propre sans rien refuser (voir `normalize`).

use serde::{Deserialize, Serialize};
use std::collections::HashSet;

use super::super::textposts::Slide;
use super::anim::{self, Anim};
use super::backdrop::is_hex;
use super::lenient::{flag, num, num0, opt_string, pair, string, text_bg};
pub use super::shapes::{shape, Shape, SHAPES};
use super::shapes::shape_id;

pub const TYPES: &[&str] = &["text", "image", "shape", "decor"];
/// Rôles d'un texte : (id, nom dans les retours à Claude).
pub const TEXT_ROLES: &[(&str, &str)] = &[("title", "titre"), ("text", "texte"), ("kicker", "surtitre"), ("number", "chiffre"), ("note", "note"), ("handle", "compte")];
/// Rôles d'une image.
pub const IMAGE_ROLES: &[(&str, &str)] = &[("image", "image"), ("logo", "logo"), ("illustration", "illustration")];
/// Cadres d'une image : (id, nom).
pub const FRAMES: &[(&str, &str)] = &[("polaroid", "Polaroïd"), ("arrondi", "Arrondi"), ("rond", "Rond"), ("arche", "Arche"), ("dechire", "Déchiré")];
/// Fonds d'un texte : (id, nom).
pub const TEXT_BGS: &[(&str, &str)] = &[("pastille", "Pastille"), ("bandeau", "Bandeau"), ("surligne", "Surligné")];
/// Encadrés d'un texte de vidéo, en plus des fonds : un contour autour des lettres, une carte (video_style.rs).
pub const VIDEO_TEXT_BGS: &[(&str, &str)] = &[("contour", "Contour"), ("carte", "Carte"), ("pastille", "Pastille"), ("bandeau", "Bandeau"), ("surligne", "Surligné")];
/// Façons de faire ressortir les mots entre astérisques d'un texte de vidéo : (id, nom).
pub const MARKS: &[(&str, &str)] = &[("couleur", "Couleur"), ("surligne", "Surligné"), ("souligne", "Souligné à la main"), ("entoure", "Entouré")];
/// Couleurs de la charte qu'un élément prend par leur nom (ou #rrggbb).
pub const COLORS: &[&str] = &["encre", "papier", "vive", "accent", "sombre", "blanc"];
pub const MAX_ELEMENTS: usize = 60;

/// Le fond d'un texte : une pastille, un bandeau ou un surlignage, dans une couleur de la charte.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct TextBg {
    pub style: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
}

/// Comment les mots entre astérisques ressortent dans une vidéo (MARKS), dans la couleur `hi` de l'élément ;
/// `font` : « titre » les écrit dans la police des titres.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Mark {
    pub style: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub font: Option<String>,
}

/// Claude écrit `"mark": "souligne"` aussi bien que `{"style": "souligne", "font": "titre"}`.
fn mark<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<Mark>, D::Error> {
    use serde_json::Value;
    let word = |v: Option<&Value>| v.and_then(Value::as_str).map(str::to_string);
    Ok(match Value::deserialize(d)? {
        Value::String(style) => Some(Mark { style, font: None }),
        Value::Object(o) => Some(Mark { style: word(o.get("style")).unwrap_or_default(), font: word(o.get("font")) }),
        _ => None,
    })
}

fn is_false(b: &bool) -> bool {
    !*b
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Element {
    #[serde(skip_serializing_if = "String::is_empty", deserialize_with = "string")]
    pub id: String,
    /// Un des TYPES.
    #[serde(rename = "type", deserialize_with = "string")]
    pub kind: String,
    /// Un des TEXT_ROLES (texte), des IMAGE_ROLES (image) ; « decor » pour un décor ; une forme n'en a pas.
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "opt_string")]
    pub role: Option<String>,
    /// Position et taille en % de la diapositive ; un texte prend la hauteur de ses lignes (pas de `h`).
    #[serde(deserialize_with = "num0")]
    pub x: f32,
    #[serde(deserialize_with = "num0")]
    pub y: f32,
    #[serde(deserialize_with = "num0")]
    pub w: f32,
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "num")]
    pub h: Option<f32>,
    /// Rotation en degrés.
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "num")]
    pub rot: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "num")]
    pub opacity: Option<f32>,
    #[serde(skip_serializing_if = "is_false", deserialize_with = "flag")]
    pub shadow: bool,
    /// Verrouillé : il ne bouge plus à la souris, et Claude n'y touche pas.
    #[serde(skip_serializing_if = "is_false", deserialize_with = "flag")]
    pub locked: bool,
    #[serde(skip_serializing_if = "is_false", deserialize_with = "flag")]
    pub hidden: bool,

    /// Le texte ; `**mot**` le met dans la couleur `hi`.
    #[serde(skip_serializing_if = "String::is_empty", deserialize_with = "string")]
    pub text: String,
    /// « titre » ou « texte » : la police des titres ou des textes du projet.
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "opt_string")]
    pub font: Option<String>,
    /// Taille en pixels sur une diapositive de 1080 de large (avant la taille réglée dans l'identité).
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "num")]
    pub size: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "num")]
    pub weight: Option<f32>,
    /// Une des COLORS ou #rrggbb ; absente : celle que le fond rend lisible. Aussi la couleur d'une forme.
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "opt_string")]
    pub color: Option<String>,
    /// Couleur des mots entre `**` ; absente : la mise en avant lisible sur le fond.
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "opt_string")]
    pub hi: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "opt_string")]
    pub align: Option<String>,
    /// Interligne (en multiple de la taille) et espacement des lettres (en em).
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "num")]
    pub lh: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "num")]
    pub ls: Option<f32>,
    #[serde(skip_serializing_if = "is_false", deserialize_with = "flag")]
    pub upper: bool,
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "text_bg")]
    pub bg: Option<TextBg>,
    /// Vidéo : comment les mots entre astérisques ressortent (MARKS) ; absent : dans la couleur `hi`.
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "mark")]
    pub mark: Option<Mark>,
    /// Une ligne par point, avec une puce.
    #[serde(skip_serializing_if = "is_false", deserialize_with = "flag")]
    pub list: bool,

    /// Image ou décor : un visuel de la médiathèque (son id), `@generated/…`, `@medias/…`, ou `@logo` (le logo du projet).
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "opt_string")]
    pub src: Option<String>,
    /// Ce que l'image (ou le décor) montre, ou doit montrer : la consigne donnée à Codex.
    #[serde(skip_serializing_if = "String::is_empty", deserialize_with = "string")]
    pub prompt: String,
    /// Un des FRAMES.
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "opt_string")]
    pub frame: Option<String>,
    /// « cover » (par défaut) ou « contain ».
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "opt_string")]
    pub fit: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "pair")]
    pub focus: Option<[f32; 2]>,
    /// Recadrage : l'image agrandie dans son cadre autour de `focus` (1 à 5) ; absent : elle le remplit juste.
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "num")]
    pub zoom: Option<f32>,
    /// Voile sombre qui monte du bas de l'image (0 à 0,95), pour un texte posé dessus.
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "num")]
    pub veil: Option<f32>,

    /// Forme : une des SHAPES.
    #[serde(skip_serializing_if = "Option::is_none", alias = "kind", deserialize_with = "opt_string")]
    pub shape: Option<String>,

    /// Son apparition, quand la diapositive devient une vidéo (anim.rs).
    #[serde(skip_serializing_if = "Option::is_none", alias = "animation", deserialize_with = "super::anim::lenient")]
    pub anim: Option<Anim>,

    /// Dans un modèle : ce que ce champ attend (son nom, sa limite, la consigne pour Iris). Un calque est un champ
    /// quand il a un rôle de contenu (FIELD_ROLES) ; sans rôle, il est fixe : le même sur chaque contenu.
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "field_of")]
    pub field: Option<Field>,
}

/// Les rôles qu'un contenu remplit : un calque qui en a un est un champ de son modèle.
pub const FIELD_ROLES: &[&str] = &["title", "text", "kicker", "number", "note", "image", "illustration"];

/// Un champ d'un modèle : son nom (« Déposition »), sa limite en mots, la consigne pour Iris.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Field {
    #[serde(skip_serializing_if = "String::is_empty")]
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max: Option<u32>,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub hint: String,
}

/// Un champ écrit comme un objet, ou seulement son nom.
fn field_of<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<Field>, D::Error> {
    use serde_json::Value;
    Ok(match Value::deserialize(d)? {
        Value::String(name) => Some(Field { name, ..Default::default() }),
        v @ Value::Object(_) => serde_json::from_value(v).ok(),
        _ => None,
    })
}

impl Element {
    /// Un champ du modèle : chaque contenu y met son texte ou son image.
    pub fn is_field(&self) -> bool {
        self.role.as_deref().is_some_and(|r| FIELD_ROLES.contains(&r))
    }
}

// ------------------------------------------------------------------ noms que Claude pourrait employer

fn kind(k: &str) -> Option<&'static str> {
    Some(match k.trim().to_lowercase().as_str() {
        "text" | "texte" | "txt" => "text",
        "image" | "img" | "photo" | "picture" | "visuel" => "image",
        "shape" | "forme" => "shape",
        "decor" | "décor" | "deco" | "déco" | "ornement" => "decor",
        _ => return None,
    })
}

fn role(r: &str) -> Option<&'static str> {
    Some(match r.trim().to_lowercase().as_str() {
        "title" | "titre" | "heading" | "accroche" => "title",
        "text" | "texte" | "body" | "corps" => "text",
        "kicker" | "surtitre" | "eyebrow" | "label" => "kicker",
        "number" | "chiffre" | "nombre" | "stat" => "number",
        "note" | "annotation" | "manuscrit" => "note",
        "handle" | "compte" | "signature" => "handle",
        "image" | "photo" | "visuel" => "image",
        "logo" => "logo",
        "illustration" => "illustration",
        "decor" | "décor" => "decor",
        _ => return None,
    })
}

fn frame(f: &str) -> Option<&'static str> {
    Some(match f.trim().to_lowercase().as_str() {
        "polaroid" | "polaroïd" => "polaroid",
        "arrondi" | "rounded" | "round" => "arrondi",
        "rond" | "cercle" | "circle" => "rond",
        "arche" | "arch" => "arche",
        "dechire" | "déchiré" | "dechiré" | "torn" => "dechire",
        _ => return None,
    })
}

/// Une couleur d'élément valable : un nom de la charte (ou un synonyme), #rrggbb, ou « hi » : la mise en avant
/// lisible sur le fond de la diapositive (celle des mises en page de départ).
pub fn color(c: &str) -> Option<String> {
    let c = c.trim().to_lowercase();
    if c == "hi" {
        return Some(c);
    }
    let named = match c.as_str() {
        "white" => "blanc",
        "ink" => "encre",
        "paper" | "clair" | "parchemin" => "papier",
        "dark" | "shade" => "sombre",
        "gold" | "or" => "vive",
        other => other,
    };
    if COLORS.contains(&named) {
        Some(named.to_string())
    } else {
        is_hex(&c).then_some(c)
    }
}

fn round1(v: f32) -> f32 {
    (v * 10.0).round() / 10.0
}

fn clamp1(v: f32, lo: f32, hi: f32) -> f32 {
    round1(v.clamp(lo, hi))
}

/// La taille d'un texte quand Claude n'en donne pas, selon son rôle.
pub fn default_size(role: Option<&str>) -> f32 {
    match role {
        Some("title") => 88.0,
        Some("kicker") => 30.0,
        Some("number") => 240.0,
        Some("note") => 56.0,
        Some("handle") => 32.0,
        _ => 38.0,
    }
}

/// Un texte en police des titres (sinon des textes) : la sienne, sinon celle de son rôle.
pub fn title_font(e: &Element) -> bool {
    match e.font.as_deref() {
        Some(f) => f == "titre",
        None => matches!(e.role.as_deref(), Some("title" | "number" | "note")),
    }
}

/// Remet les éléments d'une diapositive dans les clous : noms inconnus, valeurs hors limites, ids manquants.
pub fn normalize(list: &mut Vec<Element>) {
    list.retain_mut(|e| match kind(&e.kind) {
        Some(k) => {
            e.kind = k.into();
            true
        }
        None => false,
    });
    list.truncate(MAX_ELEMENTS);
    let mut seen = HashSet::new();
    for (n, e) in list.iter_mut().enumerate() {
        let clean: String = e.id.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').take(32).collect();
        let base = if clean.is_empty() { format!("e{}", n + 1) } else { clean };
        let mut id = base.clone();
        let mut k = 2;
        while seen.contains(&id) {
            id = format!("{base}-{k}");
            k += 1;
        }
        seen.insert(id.clone());
        e.id = id;
        tidy(e);
    }
}

fn tidy(e: &mut Element) {
    let t = e.kind.clone();
    let r = e.role.as_deref().and_then(role);
    e.role = match t.as_str() {
        "text" => r.filter(|r| TEXT_ROLES.iter().any(|(id, _)| id == r)),
        "image" => r.filter(|r| IMAGE_ROLES.iter().any(|(id, _)| id == r)),
        "decor" => Some("decor"),
        _ => None,
    }
    .map(String::from);
    let default_w = match t.as_str() {
        "text" => 84.0,
        "image" => 50.0,
        "decor" => 30.0,
        _ => 15.0,
    };
    e.x = clamp1(e.x, -60.0, 160.0);
    e.y = clamp1(e.y, -60.0, 160.0);
    e.w = if e.w > 0.0 { clamp1(e.w, 1.0, 200.0) } else { default_w };
    e.h = if t == "text" { None } else { Some(e.h.filter(|h| *h > 0.0).map(|h| clamp1(h, 1.0, 200.0)).unwrap_or(round1(e.w * 0.8))) };
    e.rot = e.rot.map(|r| round1(((r + 180.0).rem_euclid(360.0)) - 180.0)).filter(|r| r.abs() >= 0.05);
    e.opacity = e.opacity.map(|o| (o.clamp(0.05, 1.0) * 100.0).round() / 100.0).filter(|o| *o < 0.995);
    let text = t == "text";
    let pictured = t == "image" || t == "decor";
    if text {
        e.text = e.text.trim().replace("\r\n", "\n");
        e.font = e.font.as_deref().and_then(|f| match f.trim().to_lowercase().as_str() {
            "titre" | "title" | "titres" | "heading" => Some("titre".to_string()),
            "texte" | "text" | "textes" | "body" => Some("texte".to_string()),
            _ => None,
        });
        e.size = e.size.map(|s| clamp1(s, 8.0, 600.0));
        e.weight = e.weight.map(|w| (w.clamp(100.0, 900.0) / 100.0).round() * 100.0);
        e.hi = e.hi.as_deref().and_then(color);
        e.align = e.align.as_deref().and_then(|a| match a.trim().to_lowercase().as_str() {
            "left" | "gauche" | "start" => Some("left".to_string()),
            "center" | "centre" | "middle" | "milieu" => Some("center".to_string()),
            "right" | "droite" | "end" => Some("right".to_string()),
            _ => None,
        });
        e.lh = e.lh.map(|v| (v.clamp(0.6, 3.0) * 100.0).round() / 100.0);
        e.ls = e.ls.map(|v| (v.clamp(-0.2, 1.0) * 1000.0).round() / 1000.0).filter(|v| *v != 0.0);
        e.bg = e.bg.take().and_then(|b| {
            let style = b.style.trim().to_lowercase().replace('é', "e");
            let style = match style.as_str() {
                "pastille" | "pill" | "badge" => "pastille",
                "bandeau" | "band" | "banner" => "bandeau",
                "surligne" | "surlignage" | "highlight" | "marker" => "surligne",
                "contour" | "outline" | "stroke" => "contour",
                "carte" | "card" | "boite" | "boîte" => "carte",
                _ => return None,
            };
            Some(TextBg { style: style.into(), color: b.color.as_deref().and_then(color) })
        });
        e.mark = e.mark.take().and_then(|m| {
            let style = match m.style.trim().to_lowercase().replace(['é', 'è'], "e").as_str() {
                "couleur" | "color" | "colour" => "couleur",
                "surligne" | "surlignage" | "highlight" | "marker" => "surligne",
                "souligne" | "soulignage" | "underline" | "souligne-main" => "souligne",
                "entoure" | "cercle" | "circle" | "entourage" => "entoure",
                _ => return None,
            };
            let font = m.font.filter(|f| matches!(f.trim().to_lowercase().as_str(), "titre" | "title" | "titres")).map(|_| "titre".to_string());
            Some(Mark { style: style.into(), font })
        });
    } else {
        e.text.clear();
        (e.font, e.size, e.weight, e.hi, e.align, e.lh, e.ls, e.bg) = (None, None, None, None, None, None, None, None);
        e.mark = None;
        (e.upper, e.list) = (false, false);
    }
    e.color = e.color.as_deref().and_then(color);
    if pictured {
        e.src = e.src.as_deref().map(str::trim).filter(|s| !s.is_empty() && !s.contains("..")).map(String::from);
        e.prompt = e.prompt.trim().chars().take(600).collect();
        e.frame = if t == "image" { e.frame.as_deref().and_then(frame).map(String::from) } else { None };
        e.fit = e.fit.take().map(|f| f.trim().to_lowercase()).filter(|f| f == "cover" || f == "contain");
        e.focus = e.focus.map(|[x, y]| [x.clamp(0.0, 100.0), y.clamp(0.0, 100.0)]);
        e.zoom = e.zoom.filter(|_| t == "image").map(|z| (z.clamp(1.0, 5.0) * 100.0).round() / 100.0).filter(|z| *z > 1.0);
        e.veil = if t == "image" { e.veil.map(|v| (v.clamp(0.0, 0.95) * 100.0).round() / 100.0).filter(|v| *v >= 0.01) } else { None };
    } else {
        (e.src, e.frame, e.fit, e.focus, e.zoom, e.veil) = (None, None, None, None, None, None);
        e.prompt.clear();
    }
    e.shape = (t == "shape").then(|| shape_id(e.shape.as_deref().unwrap_or("")).to_string());
    anim::normalize(e);
    // Seul un calque qu'un contenu remplit garde la description de son champ.
    let field = e.is_field();
    e.field = e.field.take().filter(|_| field).map(|f| Field {
        name: f.name.trim().chars().take(40).collect(),
        max: f.max.filter(|m| (1..=500).contains(m)),
        hint: f.hint.trim().chars().take(240).collect(),
    }).filter(|f| *f != Field::default());
}

// ------------------------------------------------------------------ lecture

/// Le nom d'un élément dans un retour à Claude : son rôle (« titre »), sinon sa sorte (« forme »).
pub fn label(e: &Element) -> String {
    let roles = TEXT_ROLES.iter().chain(IMAGE_ROLES);
    match e.role.as_deref() {
        Some("decor") => "décor".into(),
        Some(r) => roles.clone().find(|(id, _)| *id == r).map(|(_, l)| l.to_string()).unwrap_or_else(|| r.to_string()),
        None => match e.kind.as_str() {
            "text" => "texte".into(),
            "shape" => shape(e.shape.as_deref().unwrap_or("")).label.to_lowercase(),
            "decor" => "décor".into(),
            k => k.into(),
        },
    }
}

fn count(s: &str) -> usize {
    s.split_whitespace().filter(|w| w.chars().any(char::is_alphanumeric)).count()
}

/// Les mots qu'on lit sur la diapositive (le compte du projet n'en fait pas partie).
pub fn words(list: &[Element]) -> usize {
    list.iter().filter(|e| e.kind == "text" && !e.hidden && e.role.as_deref() != Some("handle")).map(|e| count(&e.text)).sum()
}

/// Le premier texte visible d'un rôle.
pub fn text_of_role<'a>(list: &'a [Element], r: &str) -> Option<&'a Element> {
    list.iter().find(|e| e.kind == "text" && !e.hidden && e.role.as_deref() == Some(r) && !e.text.trim().is_empty())
}

/// L'image principale de la diapositive : celle du rôle « image », sinon la première image.
pub fn main_image(list: &[Element]) -> Option<&Element> {
    let images = || list.iter().filter(|e| e.kind == "image" && !e.hidden);
    images().find(|e| e.role.as_deref() == Some("image")).or_else(|| images().find(|e| e.role.as_deref() != Some("logo")))
}

/// Le résumé d'une diapositive libre pour « À valider », le Planning et Codex : ses textes par rôle.
pub fn summary(list: &[Element]) -> Slide {
    let t = |r: &str| text_of_role(list, r).map(|e| e.text.clone()).unwrap_or_default();
    let number = t("number");
    let title = if number.is_empty() { t("title") } else { format!("{number} · {}", t("title")).trim_end_matches(" · ").to_string() };
    let body = Some(t("text")).filter(|b| !b.is_empty()).unwrap_or_else(|| t("note"));
    let image = main_image(list);
    Slide {
        kicker: t("kicker"),
        title,
        body,
        image: image.and_then(|e| e.src.clone()),
        image_prompt: image.map(|e| e.prompt.clone()).unwrap_or_default(),
        image_src: None,
    }
}

/// Les images (et décors) qu'une diapositive désigne.
pub fn sources(list: &[Element]) -> impl Iterator<Item = &str> {
    list.iter().filter_map(|e| e.src.as_deref())
}

/// Ce qui mérite l'œil de l'utilisateur sur une diapositive libre (`i` : son rang).
pub fn problems(i: usize, list: &[Element], sticker: bool, say: &mut dyn FnMut(Option<usize>, String)) {
    let n = i + 1;
    if !sticker && list.iter().all(|e| e.hidden || (e.kind == "text" && e.text.trim().is_empty())) {
        say(Some(i), format!("Diapositive {n} vide"));
    }
    let w = words(list);
    if w > super::model::WORDS_MAX {
        say(Some(i), format!("Diapositive {n} : {w} mots, {} au plus pour qu'elle se lise d'un coup d'œil", super::model::WORDS_MAX));
    }
    if let (0, Some(t)) = (i, text_of_role(list, "title")) {
        let c = count(&t.text);
        if c > super::model::COVER_WORDS_MAX {
            say(Some(i), format!("Couverture : accroche de {c} mots, {} au plus", super::model::COVER_WORDS_MAX));
        }
    }
    for e in list.iter().filter(|e| !e.hidden && (e.kind == "image" || e.kind == "decor") && e.src.is_none()) {
        let what = if e.kind == "decor" { "un décor" } else { "une image" };
        say(Some(i), if e.prompt.is_empty() { format!("Diapositive {n} : {what} à choisir") } else { format!("Diapositive {n} : {what} à dessiner") });
    }
    let h = |e: &Element| e.h.unwrap_or(4.0);
    if list.iter().any(|e| !e.hidden && (e.x >= 100.0 || e.y >= 100.0 || e.x + e.w <= 0.0 || e.y + h(e) <= 0.0)) {
        say(Some(i), format!("Diapositive {n} : un élément est hors de la diapositive"));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn claude_writing_is_tamed() {
        let mut list: Vec<Element> = serde_json::from_str(
            r##"[
              {"type":"Texte","role":"Titre","text":" Le **cadeau** ","size":"124px","weight":"bold","color":"White","x":"7","y":68,"w":86,"h":20,"rot":370,"shadow":"oui","bg":"pastille"},
              {"type":"forme","kind":"star","x":7,"y":6,"w":8,"opacity":1.4},
              {"type":"image","id":"photo","role":"logo","src":"../secret.png","frame":"Polaroïd","veil":2,"focus":[120,"40"]},
              {"type":"décor","id":"photo","role":"image","prompt":"  un brin de houx  "},
              {"type":"vidéo","x":1},
              {"type":"text","role":"inconnu","text":27,"align":"centre","font":"Fredoka","ls":0}
            ]"##,
        )
        .unwrap();
        normalize(&mut list);
        assert_eq!(list.iter().map(|e| e.kind.as_str()).collect::<Vec<_>>(), ["text", "shape", "image", "decor", "text"], "une sorte inconnue s'en va");
        let t = &list[0];
        assert_eq!((t.id.as_str(), t.role.as_deref(), t.text.as_str(), t.size, t.weight, t.color.as_deref()), ("e1", Some("title"), "Le **cadeau**", Some(124.0), None, Some("blanc")));
        assert_eq!((t.x, t.h, t.rot, t.shadow, t.bg.as_ref().map(|b| b.style.as_str())), (7.0, None, Some(10.0), true, Some("pastille")));
        assert_eq!((list[1].shape.as_deref(), list[1].h, list[1].opacity), (Some("etoile"), Some(6.4), None));
        let img = &list[2];
        assert_eq!((img.id.as_str(), img.role.as_deref(), img.src.as_deref(), img.frame.as_deref(), img.veil, img.focus), ("photo", Some("logo"), None, Some("polaroid"), Some(0.95), Some([100.0, 40.0])));
        let decor = &list[3];
        assert_eq!((decor.id.as_str(), decor.role.as_deref(), decor.prompt.as_str()), ("photo-2", Some("decor"), "un brin de houx"));
        let last = &list[4];
        assert_eq!((last.id.as_str(), last.role.as_deref(), last.text.as_str(), last.align.as_deref(), last.font.as_deref(), last.ls), ("e5", None, "27", Some("center"), None, None));
        // Rien d'inutile dans le fichier.
        let json = serde_json::to_string(&list[1]).unwrap();
        assert_eq!(json, r#"{"id":"e2","type":"shape","x":7.0,"y":6.0,"w":8.0,"h":6.4,"shape":"etoile"}"#);
    }

    #[test]
    fn problems_and_words() {
        let mut list: Vec<Element> = serde_json::from_str(
            r#"[{"type":"text","role":"title","text":"un deux trois quatre cinq six sept huit neuf dix onze douze treize","x":5,"y":5,"w":90},
                {"type":"text","role":"handle","text":"@compte qui ne compte pas","x":5,"y":90,"w":90},
                {"type":"image","role":"image","prompt":"un sapin","x":10,"y":40,"w":50,"h":40},
                {"type":"shape","shape":"rond","x":120,"y":10,"w":10,"h":10}]"#,
        )
        .unwrap();
        normalize(&mut list);
        assert_eq!(words(&list), 13);
        let mut got = Vec::new();
        problems(0, &list, false, &mut |_, t| got.push(t));
        assert!(got.iter().any(|t| t.contains("13 mots")), "{got:?}");
        assert!(got.iter().any(|t| t.contains("une image à dessiner")));
        assert!(got.iter().any(|t| t.contains("hors de la diapositive")));
        let mut empty = Vec::new();
        problems(2, &[], false, &mut |_, t| empty.push(t));
        assert_eq!(empty, ["Diapositive 3 vide"]);
        assert_eq!(label(&list[3]), "rond");
        assert_eq!(label(&list[1]), "compte");
    }
}
