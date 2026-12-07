//! Les visuels d'un projet : cadrages, zones cachées, clips vidéo et leurs passages (media.json, game.json).

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct Zone {
    pub x: f64,
    pub y: f64,
    pub zoom: f64,
    /// "cover" (plein cadre, par défaut) ou "contain" (image entière sur fond flouté, pour le 16:9).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fit: Option<String>,
}

/// Rectangle en coordonnées relatives de l'image (0–1).
#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
pub struct ImageDef {
    pub file: String,
    pub description: String,
    #[serde(default)]
    pub zones: BTreeMap<String, Zone>,
    /// Parties qui donnent une réponse : floutées sauf si la scène demande `reveal`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub spoilers: Vec<Rect>,
    /// capture, maquette, illustration, asset, marketing (classement de la médiathèque).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    /// false : ne doit pas apparaître dans une vidéo.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub usable: Option<bool>,
    /// Présent pour un clip vidéo : sa durée, son son et les passages choisis par Claude.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub video: Option<VideoDef>,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
pub struct VideoDef {
    /// Secondes.
    pub duration: f64,
    /// Le clip a une piste son.
    #[serde(default)]
    pub audio: bool,
    /// Passages utiles pour une scène, par nom.
    #[serde(default)]
    pub moments: BTreeMap<String, Moment>,
}

/// Un passage d'un clip, en secondes depuis son début.
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
pub struct Moment {
    pub start: f64,
    pub end: f64,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub description: String,
}

impl VideoDef {
    /// Les passages dans l'ordre du clip.
    pub fn ordered(&self) -> Vec<(&String, &Moment)> {
        let mut list: Vec<_> = self.moments.iter().collect();
        list.sort_by(|a, b| a.1.start.total_cmp(&b.1.start));
        list
    }
}

impl ImageDef {
    pub fn is_usable(&self) -> bool {
        self.usable != Some(false) && !self.zones.is_empty()
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct MediaFolder {
    /// Relatif à assets.source.
    pub path: String,
}

/// config/games/<jeu>/media.json : visuels décrits par Claude et exclusions.
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
pub struct MediaFile {
    #[serde(default)]
    pub images: BTreeMap<String, ImageDef>,
    #[serde(default)]
    pub excluded: Vec<String>,
}
