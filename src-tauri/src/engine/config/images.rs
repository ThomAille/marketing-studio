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

/// config/games/<jeu>/media.json : visuels décrits par Claude, exclusions, et le rangement fait à la
/// main (dossiers, fiches).
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
pub struct MediaFile {
    #[serde(default)]
    pub images: BTreeMap<String, ImageDef>,
    #[serde(default)]
    pub excluded: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub folders: Vec<LibraryFolder>,
    /// Fiche de chaque visuel rangé ou annoté : clé = son id, ou son fichier s'il attend l'analyse.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub cards: BTreeMap<String, Card>,
    /// Supprimés de la médiathèque mais restés sur le disque : fichiers des dossiers du projet, et ids
    /// décrits dans game.json.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub removed: Vec<String>,
}

/// Un dossier de la médiathèque (un livre, une gamme, une saison…) ; sa note dit à Claude de quoi
/// parlent ses visuels.
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
pub struct LibraryFolder {
    pub id: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub note: String,
    /// Le visuel choisi comme couverture (id, ou fichier en attente) ; sinon l'app en prend un.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cover: Option<String>,
}

/// Ce que l'utilisateur pose à la main sur un visuel : son dossier, ses étiquettes, sa description.
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
pub struct Card {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub folder: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<String>,
    /// Remplace celle de Claude.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

impl Card {
    pub fn is_empty(&self) -> bool {
        self.folder.is_none() && self.tags.is_empty() && self.description.is_none()
    }
}

impl MediaFile {
    pub fn folder(&self, id: &str) -> Option<&LibraryFolder> {
        self.folders.iter().find(|f| f.id == id)
    }

    /// Les fiches des visuels connus, prêtes pour le projet : dossiers qui existent encore, et
    /// description corrigée posée sur le visuel.
    pub fn apply_cards(&self, images: &mut BTreeMap<String, ImageDef>) -> BTreeMap<String, Card> {
        let mut out = BTreeMap::new();
        for (key, card) in &self.cards {
            let mut card = card.clone();
            card.folder = card.folder.filter(|f| self.folder(f).is_some());
            if let (Some(def), Some(d)) = (images.get_mut(key), &card.description) {
                def.description = d.clone();
            }
            out.insert(key.clone(), card);
        }
        out
    }
}
