//! Les formes d'une diapositive libre : scotch, rond, carte, étoile, flèche dessinée, vague, cœur, bulle,
//! guillemets, flocon. Dessinées en SVG dans la couleur de l'élément (`currentColor`).

use serde::Serialize;

/// Une forme : son dessin en SVG (viewBox 0 0 100 100, couleur `currentColor`) ; `stretch` : il s'étire au
/// cadre (scotch, rond, carte), sinon il garde ses proportions.
#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shape {
    pub id: &'static str,
    pub label: &'static str,
    pub stretch: bool,
    pub svg: &'static str,
}

pub const SHAPES: &[Shape] = &[
    Shape {
        id: "scotch",
        label: "Scotch",
        stretch: true,
        svg: r##"<path d="M3 6 L97 0 L94 16 L100 30 L95 46 L100 62 L95 78 L99 92 L97 100 L2 95 L5 80 L0 66 L5 50 L0 36 L4 20 L0 10 Z" fill="currentColor" opacity=".72"/><path d="M6 14 L92 10" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>"##,
    },
    Shape { id: "rond", label: "Rond", stretch: true, svg: r##"<ellipse cx="50" cy="50" rx="50" ry="50" fill="currentColor"/>"## },
    Shape { id: "carte", label: "Carte", stretch: true, svg: r##"<rect width="100" height="100" rx="2.5" fill="currentColor"/>"## },
    Shape {
        id: "etoile",
        label: "Étoile",
        stretch: false,
        svg: r##"<path d="M50 6 L61 37 L94 38 L68 58 L78 91 L50 72 L22 91 L32 58 L6 38 L39 37 Z" fill="currentColor" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/>"##,
    },
    Shape {
        id: "fleche",
        label: "Flèche dessinée",
        stretch: false,
        svg: r##"<path d="M90 86 C 64 84, 34 66, 18 22" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round"/><path d="M8 38 L17 19 L35 28" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>"##,
    },
    Shape {
        id: "vague",
        label: "Vague",
        stretch: true,
        svg: r##"<path d="M2 50 Q 14 14 26 50 T 50 50 T 74 50 T 98 50" fill="none" stroke="currentColor" stroke-width="12" stroke-linecap="round"/>"##,
    },
    Shape {
        id: "coeur",
        label: "Cœur",
        stretch: false,
        svg: r##"<path d="M50 88 C 20 66, 4 46, 14 27 C 22 11, 42 11, 50 29 C 58 11, 78 11, 86 27 C 96 46, 80 66, 50 88 Z" fill="currentColor"/>"##,
    },
    Shape {
        id: "bulle",
        label: "Bulle",
        stretch: true,
        svg: r##"<path d="M10 4 H90 Q97 4 97 11 V64 Q97 71 90 71 H42 L22 96 L27 71 H10 Q3 71 3 64 V11 Q3 4 10 4 Z" fill="currentColor"/>"##,
    },
    Shape {
        id: "guillemet",
        label: "Guillemets",
        stretch: false,
        svg: r##"<path d="M14 62 Q14 26 42 16 L45 24 Q30 32 30 44 Q44 44 44 60 Q44 76 29 76 Q14 76 14 62 Z M56 62 Q56 26 84 16 L87 24 Q72 32 72 44 Q86 44 86 60 Q86 76 71 76 Q56 76 56 62 Z" fill="currentColor"/>"##,
    },
    Shape {
        id: "flocon",
        label: "Flocon",
        stretch: false,
        svg: r##"<g fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M50 6 V94 M38 16 L50 28 L62 16 M38 84 L50 72 L62 84"/><path d="M50 6 V94 M38 16 L50 28 L62 16 M38 84 L50 72 L62 84" transform="rotate(60 50 50)"/><path d="M50 6 V94 M38 16 L50 28 L62 16 M38 84 L50 72 L62 84" transform="rotate(120 50 50)"/></g>"##,
    },
];

pub fn shape(id: &str) -> &'static Shape {
    SHAPES.iter().find(|s| s.id == id).unwrap_or(&SHAPES[1])
}

/// Le nom d'une forme, d'après ce que Claude a pu écrire ; un rond si elle est inconnue.
pub fn shape_id(s: &str) -> &'static str {
    match s.trim().to_lowercase().as_str() {
        "scotch" | "tape" | "ruban-adhesif" => "scotch",
        "carte" | "card" | "rect" | "rectangle" | "papier" => "carte",
        "etoile" | "étoile" | "star" => "etoile",
        "fleche" | "flèche" | "arrow" => "fleche",
        "vague" | "wave" => "vague",
        "coeur" | "cœur" | "heart" => "coeur",
        "bulle" | "bubble" => "bulle",
        "guillemet" | "guillemets" | "quote" | "quotes" => "guillemet",
        "flocon" | "snowflake" => "flocon",
        _ => "rond",
    }
}

