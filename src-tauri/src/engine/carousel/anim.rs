//! Les animations d'apparition d'une diapositive libre. Chaque élément peut arriver en fondu, en montant, en
//! zoom, en glissant, ou lettre par lettre (machine à écrire) ; un texte, d'un bloc, point par point (une
//! liste) ou mot par mot. Une diapositive animée devient une courte vidéo.
//!
//! Le calendrier est calculé ici, une seule fois : l'aperçu de l'Atelier le suit par des délais CSS
//! (slide.css, classe `.playing`), la vidéo le suit image par image (raster.rs). Sans `.playing`, le HTML montre
//! l'état final : les miniatures, le PDF et les images fixes ne changent pas.

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;

pub use slide_raster::{Appear, Unit};

use super::element::Element;
use super::render::{esc, item, rich};

/// Les effets : (id, nom).
pub const EFFECTS: &[(&str, &str)] = &[("fondu", "Fondu"), ("montee", "Montée"), ("zoom", "Zoom"), ("glisse", "Glissé"), ("machine", "Machine à écrire")];
/// Ce qui apparaît à la fois dans un texte : (id, nom). La machine à écrire va lettre par lettre.
pub const BY: &[(&str, &str)] = &[("tout", "D'un bloc"), ("point", "Point par point"), ("mot", "Mot par mot")];

/// Images par seconde des vidéos.
pub const FPS: u32 = 30;
/// Avant le premier élément, entre deux éléments, et l'état final tenu à la fin.
const LEAD: f32 = 0.3;
const NEXT: f32 = 0.35;
const HOLD: f32 = 2.5;
const MIN: f32 = 3.0;
const MAX: f32 = 30.0;

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Anim {
    /// Un des EFFECTS.
    pub effect: String,
    /// Un des BY ; absent : d'un bloc.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub by: Option<String>,
}

/// Claude écrit `"anim": "montee"` aussi bien que `{"effect": "montee", "by": "mot"}`.
pub fn lenient<'de, D: Deserializer<'de>>(d: D) -> Result<Option<Anim>, D::Error> {
    let word = |v: Option<&Value>| v.and_then(Value::as_str).map(str::to_string);
    Ok(match Value::deserialize(d)? {
        Value::String(s) => Some(Anim { effect: s, by: None }),
        Value::Bool(true) => Some(Anim { effect: "fondu".into(), by: None }),
        Value::Object(o) => Some(Anim {
            effect: word(o.get("effect").or(o.get("effet")).or(o.get("type"))).unwrap_or_else(|| "fondu".into()),
            by: word(o.get("by").or(o.get("par")).or(o.get("unit"))),
        }),
        _ => None,
    })
}

fn effect(e: &str) -> Option<&'static str> {
    Some(match e.trim().to_lowercase().replace(['é', 'è'], "e").as_str() {
        "fondu" | "fade" | "fade-in" | "fadein" | "apparition" | "opacite" => "fondu",
        "montee" | "monte" | "rise" | "up" | "slide-up" | "slideup" => "montee",
        "zoom" | "pop" | "scale" | "grow" | "agrandi" => "zoom",
        "glisse" | "glisser" | "slide" | "slide-in" | "slidein" | "slide-left" => "glisse",
        "machine" | "machine a ecrire" | "typewriter" | "type" | "typing" | "lettre" => "machine",
        _ => return None,
    })
}

fn by(b: &str) -> Option<&'static str> {
    Some(match b.trim().to_lowercase().as_str() {
        "tout" | "bloc" | "all" | "whole" | "block" | "element" => "tout",
        "point" | "points" | "puce" | "puces" | "item" | "items" | "ligne" | "lignes" | "line" | "bullet" => "point",
        "mot" | "mots" | "word" | "words" => "mot",
        "lettre" | "lettres" | "letter" | "letters" | "char" => "lettre",
        _ => return None,
    })
}

/// Remet l'animation d'un élément dans les clous : une image ou une forme arrive d'un bloc (et ne s'écrit pas),
/// un zoom aussi ; « point par point » ne va qu'aux listes ; « lettre par lettre » est la machine à écrire.
pub fn normalize(e: &mut Element) {
    let Some(a) = e.anim.take() else { return };
    let Some(mut fx) = effect(&a.effect) else { return };
    let mut unit = a.by.as_deref().and_then(by);
    if unit == Some("lettre") {
        fx = "machine";
    }
    if e.kind != "text" {
        unit = None;
        if fx == "machine" {
            fx = "fondu";
        }
    }
    if fx == "machine" || fx == "zoom" || unit == Some("tout") || (unit == Some("point") && !e.list) {
        unit = None;
    }
    e.anim = Some(Anim { effect: fx.into(), by: unit.map(String::from) });
}

/// Ce qui apparaît à la fois dans un élément animé ; `None` : tout l'élément d'un bloc.
pub fn unit(e: &Element) -> Option<Unit> {
    let a = e.anim.as_ref()?;
    match (a.effect.as_str(), a.by.as_deref()) {
        ("machine", _) if e.kind == "text" => Some(Unit::Letter),
        (_, Some("point")) => Some(Unit::Paragraph),
        (_, Some("mot")) => Some(Unit::Word),
        _ => None,
    }
}

/// Les paragraphes d'un texte, comme le dessin les met en page : un par point d'une liste.
fn paragraphs(e: &Element) -> Vec<String> {
    if e.list {
        e.text.lines().map(item).filter(|l| !l.is_empty()).map(String::from).collect()
    } else {
        vec![e.text.trim().to_string()]
    }
}

const GAPS: [char; 3] = [' ', '\t', '\n'];

/// Un caractère qui s'attache au précédent : accent combinant, variante, teinte de peau, suite d'un emoji.
fn attaches(c: char) -> bool {
    matches!(c as u32, 0x300..=0x36F | 0x1AB0..=0x1AFF | 0x20D0..=0x20FF | 0xFE00..=0xFE0F | 0xFE20..=0xFE2F | 0x1F3FB..=0x1F3FF | 0x200D | 0xE0020..=0xE007F)
}

/// Les lettres d'un mot (un emoji composé ou une lettre accentuée comptent pour une).
fn letters(w: &str) -> Vec<&str> {
    let mut out: Vec<(usize, usize)> = Vec::new();
    let mut joined = false;
    for (b, c) in w.char_indices() {
        let end = b + c.len_utf8();
        match out.last_mut() {
            Some(last) if joined || attaches(c) => last.1 = end,
            _ => out.push((b, end)),
        }
        joined = c == '\u{200d}';
    }
    out.into_iter().map(|(a, b)| &w[a..b]).collect()
}

fn count(e: &Element, unit: Unit) -> usize {
    let paras = paragraphs(e);
    let words = || paras.iter().flat_map(|p| p.replace("**", "").split(GAPS).filter(|w| !w.is_empty()).map(String::from).collect::<Vec<_>>());
    match unit {
        Unit::Paragraph => paras.len(),
        Unit::Word => words().count(),
        Unit::Letter => words().map(|w| letters(&w).len()).sum(),
    }
}

/// Le calendrier d'un élément animé : le n-ième morceau commence à `start + n × step` et dure `dur`.
#[derive(Debug, Clone, PartialEq)]
pub struct Track {
    pub id: String,
    pub effect: String,
    pub unit: Option<Unit>,
    pub parts: usize,
    pub start: f32,
    pub step: f32,
    pub dur: f32,
}

/// `cubic-bezier(.22, .61, .36, 1)`, celle de slide.css.
pub fn ease(x: f32) -> f32 {
    let x = x.clamp(0.0, 1.0);
    let b = |s: f32, a: f32, c: f32| 3.0 * (1.0 - s) * (1.0 - s) * s * a + 3.0 * (1.0 - s) * s * s * c + s * s * s;
    let (mut lo, mut hi) = (0.0f32, 1.0f32);
    for _ in 0..24 {
        let m = (lo + hi) / 2.0;
        if b(m, 0.22, 0.36) < x {
            lo = m
        } else {
            hi = m
        }
    }
    b((lo + hi) / 2.0, 0.61, 1.0)
}

impl Track {
    pub fn at(&self, n: usize) -> f32 {
        self.start + n as f32 * self.step
    }

    pub fn end(&self) -> f32 {
        self.at(self.parts.saturating_sub(1)) + self.dur
    }

    fn progress(&self, n: usize, t: f32) -> f32 {
        let x = ((t - self.at(n)) / self.dur).clamp(0.0, 1.0);
        if self.unit == Some(Unit::Letter) {
            x
        } else {
            ease(x)
        }
    }

    /// Où en est le n-ième morceau (le seul, d'un bloc) au temps `t`, comme les `@keyframes` de slide.css.
    pub fn appear(&self, n: usize, t: f32) -> Appear {
        let p = self.progress(n, t);
        let (dx, dy) = match (self.effect.as_str(), self.unit.is_some()) {
            ("montee", false) => (0.0, 60.0),
            ("montee", true) => (0.0, 28.0),
            ("glisse", false) => (-90.0, 0.0),
            ("glisse", true) => (-30.0, 0.0),
            _ => (0.0, 0.0),
        };
        Appear { alpha: p, dx: dx * (1.0 - p), dy: dy * (1.0 - p) }
    }

    /// La taille d'un élément qui arrive en zoom.
    pub fn scale(&self, t: f32) -> f32 {
        if self.effect == "zoom" {
            0.8 + 0.2 * self.progress(0, t)
        } else {
            1.0
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Timeline {
    pub tracks: Vec<Track>,
    /// La durée de la vidéo, en secondes (un nombre entier d'images).
    pub total: f32,
}

impl Timeline {
    pub fn track(&self, id: &str) -> Option<&Track> {
        self.tracks.iter().find(|t| t.id == id)
    }

    pub fn frames(&self) -> u32 {
        (self.total * FPS as f32).round() as u32
    }

    /// Le dernier instant où quelque chose bouge : après, l'image ne change plus.
    pub fn settled(&self) -> f32 {
        self.tracks.iter().map(Track::end).fold(0.0, f32::max)
    }
}

/// Le calendrier d'une diapositive : ses éléments animés dans l'ordre de lecture (de haut en bas, puis de gauche
/// à droite), chacun commençant peu après le début du précédent (après son dernier point pour une liste).
/// `None` : rien n'y est animé, elle reste une image.
pub fn timeline(list: &[Element]) -> Option<Timeline> {
    let mut shown: Vec<&Element> = list
        .iter()
        .filter(|e| !e.hidden && e.anim.is_some())
        .filter(|e| match e.kind.as_str() {
            "text" => !e.text.trim().is_empty(),
            "image" | "decor" => e.src.is_some(),
            _ => true,
        })
        .collect();
    if shown.is_empty() {
        return None;
    }
    shown.sort_by(|a, b| a.y.total_cmp(&b.y).then(a.x.total_cmp(&b.x)));
    let mut tracks = Vec::new();
    let mut t = LEAD;
    for e in shown {
        let unit = unit(e);
        let parts = unit.map(|u| count(e, u)).unwrap_or(1).max(1);
        let n = parts as f32;
        let (step, dur) = match unit {
            None => (0.0, 0.6),
            Some(Unit::Paragraph) => ((3.0 / n).min(0.35), 0.6),
            Some(Unit::Word) => ((2.4 / n).min(0.12), 0.45),
            Some(Unit::Letter) => ((2.4 / n).min(0.05), 0.04),
        };
        let track = Track { id: e.id.clone(), effect: e.anim.as_ref().map(|a| a.effect.clone()).unwrap_or_default(), unit, parts, start: t, step, dur };
        t = track.at(parts - 1) + NEXT;
        tracks.push(track);
    }
    let mut end = tracks.iter().map(Track::end).fold(0.0, f32::max);
    if end + HOLD > MAX {
        // Trop d'éléments : tout se resserre pour tenir dans la vidéo, sans raccourcir chaque apparition.
        let k = (MAX - HOLD - 0.6) / end;
        for tr in &mut tracks {
            (tr.start, tr.step) = (tr.start * k, tr.step * k);
        }
        end = tracks.iter().map(Track::end).fold(0.0, f32::max);
    }
    let total = ((end + HOLD).clamp(MIN, MAX) * FPS as f32).ceil() / FPS as f32;
    Some(Timeline { tracks, total })
}

// ------------------------------------------------------------------ HTML de l'aperçu

fn secs(t: f32) -> String {
    format!("--a-at:{}s", (t * 1000.0).round() / 1000.0)
}

/// Les classes et le style ajoutés à un élément animé (son délai, s'il arrive d'un bloc).
pub fn attrs(track: &Track) -> (String, String) {
    let whole = track.unit.is_none();
    (format!(" a-{}{}", track.effect, if whole { " anim" } else { "" }), if whole { format!("{};", secs(track.start)) } else { String::new() })
}

/// Un texte découpé en mots ou en lettres, chacun avec son délai ; `**` met en avant comme `rich`.
fn words_html(text: &str, unit: Unit, track: &Track, n: &mut usize) -> String {
    let mut marked = false;
    let class = if unit == Unit::Letter { "ap l" } else { "ap w" };
    let mut out = String::new();
    let mut word = String::new();
    let mut flush = |word: &mut String, out: &mut String, n: &mut usize| {
        let mut html = String::new();
        let mut any = false;
        for (k, seg) in word.split("**").enumerate() {
            if k > 0 {
                marked = !marked;
            }
            if seg.is_empty() {
                continue;
            }
            let body = if unit == Unit::Letter {
                letters(seg)
                    .into_iter()
                    .map(|l| {
                        let s = format!(r#"<span class="{class}" style="{}">{}</span>"#, secs(track.at(*n)), esc(l));
                        *n += 1;
                        s
                    })
                    .collect()
            } else {
                esc(seg)
            };
            html += &if marked { format!("<mark>{body}</mark>") } else { body };
            any = true;
        }
        if any && unit == Unit::Word {
            *out += &format!(r#"<span class="{class}" style="{}">{html}</span>"#, secs(track.at(*n)));
            *n += 1;
        } else {
            *out += &html;
        }
        word.clear();
    };
    for c in text.trim().chars() {
        match c {
            ' ' | '\t' | '\n' => {
                flush(&mut word, &mut out, n);
                out += if c == '\n' { "<br>" } else { " " };
            }
            '\r' => {}
            c => word.push(c),
        }
    }
    flush(&mut word, &mut out, n);
    out
}

/// Le contenu d'un texte qui apparaît morceau par morceau (le `.tx` de free.rs) : les points, les mots ou les
/// lettres portent chacun leur délai ; la puce d'un point arrive avec son premier morceau.
pub fn text_html(e: &Element, track: &Track) -> String {
    let Some(unit) = track.unit else { return String::new() };
    let mut n = 0;
    let dot = |n: usize, class: &str| format!(r#"<i class="{class}" style="{}"></i>"#, secs(track.at(n)));
    match (unit, e.list) {
        (Unit::Paragraph, _) => {
            paragraphs(e).iter().enumerate().map(|(k, l)| format!(r#"<span class="li ap" style="{}"><i></i>{}</span>"#, secs(track.at(k)), rich(l))).collect()
        }
        (_, true) => paragraphs(e)
            .iter()
            .map(|l| {
                let class = if unit == Unit::Letter { "ap l" } else { "ap w" };
                let first = dot(n, class);
                format!(r#"<span class="li">{first}{}</span>"#, words_html(l, unit, track, &mut n))
            })
            .collect(),
        (_, false) => words_html(&e.text, unit, track, &mut n),
    }
}

#[cfg(test)]
#[path = "anim_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "anim_bench.rs"]
mod bench;
