//! Les polices d'un dessin, dans l'ordre que le CSS des diapositives donne au navigateur : celles du projet,
//! Geist (la police de secours de l'app), puis celles du système (SF, l'emoji d'Apple, Helvetica).

use std::path::{Path, PathBuf};

use super::Look;

/// `-apple-system` puis `sans-serif` dans le CSS, et l'emoji : les polices que le navigateur prend ensuite.
const SYSTEM: &[&str] = &["/System/Library/Fonts/SFNS.ttf", "/System/Library/Fonts/Apple Color Emoji.ttc", "/System/Library/Fonts/Helvetica.ttc"];

/// Une police lue : en mémoire, ou projetée depuis le disque (l'emoji d'Apple pèse près de 200 Mo).
enum Blob {
    Owned(Vec<u8>),
    Mapped(memmap2::Mmap),
}

impl std::ops::Deref for Blob {
    type Target = [u8];
    fn deref(&self) -> &[u8] {
        match self {
            Blob::Owned(v) => v,
            Blob::Mapped(m) => m,
        }
    }
}

/// Une police du projet en TTF : un WOFF est décompressé ; un WOFF2 ne se lit pas (le navigateur le dessinera).
fn project_font(p: &Option<PathBuf>) -> Result<Option<Blob>, String> {
    let Some(p) = p else { return Ok(None) };
    let raw = std::fs::read(p).map_err(|e| format!("police {} : {e}", p.display()))?;
    let ttf = slide_raster::sfnt(&raw).map_err(|e| format!("{e} ({})", p.display()))?.into_owned();
    Ok(Some(Blob::Owned(ttf)))
}

pub(super) struct Fonts {
    title: Option<Blob>,
    text: Option<Blob>,
    /// Geist, la police de secours des diapositives, en 400, 600 et 700.
    geist: [Option<Blob>; 3],
    system: Vec<Blob>,
}

impl Fonts {
    pub(super) fn load(look: &Look, root: Option<&Path>) -> Result<Fonts, String> {
        let geist = [400, 600, 700].map(|w| {
            let p = root?.join(format!("node_modules/@fontsource/geist/files/geist-latin-{w}-normal.woff"));
            Some(Blob::Owned(slide_raster::sfnt(&std::fs::read(p).ok()?).ok()?.into_owned()))
        });
        let system = SYSTEM
            .iter()
            .filter_map(|p| {
                let f = std::fs::File::open(p).ok()?;
                // SAFETY : une police du système, que rien ne réécrit pendant l'export.
                unsafe { memmap2::Mmap::map(&f) }.ok().map(Blob::Mapped)
            })
            .collect();
        Ok(Fonts { title: project_font(&look.title_font)?, text: project_font(&look.text_font)?, geist, system })
    }

    /// Les polices d'un texte, dans l'ordre du CSS : `"CsTitle", "CsText", Geist, -apple-system, sans-serif`.
    /// Geist n'a que trois graisses : le navigateur prend la plus proche (400 jusqu'à 500, puis 600, puis 700).
    pub(super) fn chain(&self, titled: bool, weight: f32) -> Vec<&[u8]> {
        let geist = &self.geist[if weight <= 500.0 {
            0
        } else if weight <= 600.0 {
            1
        } else {
            2
        }];
        let own = if titled { [&self.title, &self.text] } else { [&self.text, &None] };
        own.into_iter().flatten().chain(geist).chain(&self.system).map(|b| &**b).collect()
    }
}
