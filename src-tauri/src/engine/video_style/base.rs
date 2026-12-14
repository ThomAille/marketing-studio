//! Les styles vidéo de départ et la couverture dessinée de départ, aux couleurs du projet.

use std::sync::OnceLock;

use super::super::carousel::element::{self, Element};
use super::{tidy_style, VideoStyle};

/// Les styles de départ, aux couleurs du projet : ils reprennent les modèles d'avant, en éléments.
const BASE: &str = r##"[
 {"id":"classique","name":"Classique","note":"Accroche en gros en haut, texte sur une carte.","hook":{"veil":"haut","elements":[
   {"type":"text","role":"title","text":"L'accroche de la vidéo","font":"texte","size":98,"weight":700,"color":"blanc","hi":"vive","align":"center","lh":1.08,"bg":{"style":"contour","color":"encre"},"x":5.6,"y":13,"w":88.8}]},
  "scene":{"elements":[
   {"type":"text","role":"text","text":"Le texte de la scène","size":66,"weight":700,"color":"encre","hi":"accent","align":"center","lh":1.13,"bg":{"style":"carte","color":"papier"},"anim":{"effect":"montee"},"x":5.9,"y":13,"w":88.2}]},
  "end":{"veil":"bas","elements":[
   {"type":"image","role":"logo","src":"@logo","fit":"contain","anim":{"effect":"zoom"},"x":31.5,"y":21.9,"w":37,"h":20.8},
   {"type":"text","role":"title","text":"Le titre de fin","font":"titre","size":112,"color":"papier","align":"center","lh":1.05,"bg":{"style":"contour","color":"encre"},"anim":{"effect":"fondu"},"x":5.6,"y":46,"w":88.8},
   {"type":"text","role":"text","text":"Les lignes de fin","size":52,"weight":700,"color":"blanc","align":"center","lh":1.45,"anim":{"effect":"fondu"},"x":5.6,"y":56,"w":88.8}]}},
 {"id":"recit","name":"Récit","note":"Blocs blancs façon Instagram, sous-titres mot à mot.","hook":{"elements":[
   {"type":"text","role":"title","text":"L'accroche de la vidéo","font":"texte","size":80,"weight":700,"color":"encre","hi":"vive","align":"center","lh":1.5,"bg":{"style":"pastille","color":"blanc"},"x":6.5,"y":13,"w":87}]},
  "scene":{"elements":[
   {"type":"text","role":"text","text":"Le texte de la scène","size":80,"weight":700,"color":"blanc","hi":"accent","align":"center","lh":1.16,"bg":{"style":"contour","color":"sombre"},"anim":{"effect":"fondu","by":"mot"},"x":6.5,"y":66,"w":87}]},
  "end":{"background":"papier","elements":[
   {"type":"image","role":"logo","src":"@logo","fit":"contain","x":31.5,"y":22,"w":37,"h":20.8},
   {"type":"text","role":"title","text":"Le titre de fin","font":"titre","size":104,"color":"encre","align":"center","lh":1.05,"x":7.4,"y":46,"w":85.2},
   {"type":"text","role":"text","text":"Les lignes de fin","size":44,"weight":600,"color":"encre","align":"center","lh":1.45,"x":7.4,"y":56,"w":85.2}]}},
 {"id":"liste","name":"Liste","note":"Un numéro par scène, pour les « 3 idées ».","hook":{"veil":"haut","elements":[
   {"type":"text","role":"title","text":"L'accroche de la vidéo","font":"texte","size":96,"weight":700,"color":"blanc","hi":"vive","align":"center","lh":1.08,"bg":{"style":"contour","color":"encre"},"x":5.6,"y":13,"w":88.8}]},
  "scene":{"elements":[
   {"type":"text","role":"text","text":"Le texte de la scène","size":62,"weight":700,"color":"encre","hi":"accent","align":"center","lh":1.13,"bg":{"style":"carte","color":"papier"},"anim":{"effect":"glisse"},"x":5.9,"y":19,"w":88.2},
   {"type":"text","role":"number","text":"1","font":"texte","size":104,"weight":700,"color":"encre","align":"center","lh":1.3,"bg":{"style":"pastille","color":"vive"},"anim":{"effect":"zoom"},"x":40,"y":12,"w":20}]},
  "end":{"veil":"bas","elements":[
   {"type":"image","role":"logo","src":"@logo","fit":"contain","x":31.5,"y":21.9,"w":37,"h":20.8},
   {"type":"text","role":"title","text":"Le titre de fin","font":"titre","size":112,"color":"papier","align":"center","lh":1.05,"bg":{"style":"contour","color":"encre"},"x":5.6,"y":46,"w":88.8},
   {"type":"text","role":"text","text":"Les lignes de fin","size":52,"weight":700,"color":"blanc","align":"center","lh":1.45,"x":5.6,"y":56,"w":88.8}]}}
]"##;

/// La couverture dessinée de départ : l'image de la scène 1, l'accroche sur une carte scotchée, le compte, le
/// tout dans la zone que la grille du profil montre (3:4, au milieu).
const COVER: &str = r##"[
 {"type":"image","role":"image","x":0,"y":0,"w":100,"h":100,"veil":0.35},
 {"type":"shape","shape":"carte","color":"papier","shadow":true,"rot":-1.5,"x":5,"y":31,"w":90,"h":33},
 {"type":"shape","shape":"scotch","color":"accent","rot":-4,"x":38,"y":29.4,"w":24,"h":3.8},
 {"type":"text","role":"title","text":"L'accroche de la vidéo","font":"texte","size":104,"weight":800,"color":"encre","hi":"vive","align":"center","lh":1.08,"mark":{"style":"souligne","font":"titre"},"x":9,"y":36,"w":82},
 {"type":"text","role":"handle","text":"@compte","size":36,"weight":700,"color":"blanc","align":"center","bg":{"style":"pastille","color":"vive"},"x":22,"y":67,"w":56}
]"##;

/// Les styles de départ.
pub fn base() -> &'static [VideoStyle] {
    static ALL: OnceLock<Vec<VideoStyle>> = OnceLock::new();
    ALL.get_or_init(|| {
        let mut all: Vec<VideoStyle> = serde_json::from_str(BASE).expect("styles vidéo de départ");
        for t in &mut all {
            t.by = "app".into();
            tidy_style(t);
        }
        all
    })
}

/// Le style de départ qui reprend un modèle de montage.
pub fn base_of_template(template: Option<&str>) -> &'static VideoStyle {
    let id = match template {
        Some("liste" | "tuto") => "liste",
        Some("recit") => "recit",
        _ => "classique",
    };
    base().iter().find(|t| t.id == id).unwrap_or(&base()[0])
}

/// La couverture dessinée de départ.
pub fn base_cover() -> &'static [Element] {
    static COVER_ELS: OnceLock<Vec<Element>> = OnceLock::new();
    COVER_ELS.get_or_init(|| {
        let mut list: Vec<Element> = serde_json::from_str(COVER).expect("couverture de départ");
        element::normalize(&mut list);
        list
    })
}
