//! Les polices : un WOFF ramené en TTF, les axes des polices variables (graisse, taille optique, comme le
//! navigateur), une police de secours caractère par caractère, la mise en forme par rustybuzz, puis le dessin
//! des contours et des emojis en couleur (images des polices sbix et CBDT).

use rustybuzz::ttf_parser::{self, GlyphId, RasterImageFormat, Tag};
use rustybuzz::{Face, Feature, UnicodeBuffer, Variation};
use std::borrow::Cow;
use tiny_skia::{FillRule, FilterQuality, Paint, PathBuilder, Pixmap, PixmapPaint, Transform};

use super::Rgba;

/// Une police en TTF ou OTF : telle quelle, ou décompressée d'un WOFF. Un WOFF2 n'est pas lu.
pub fn sfnt(data: &[u8]) -> Result<Cow<'_, [u8]>, String> {
    match data.get(..4) {
        Some(b"wOFF") => woff(data).map(Cow::Owned),
        Some(b"wOF2") => Err("police en WOFF2".into()),
        Some(_) => Ok(Cow::Borrowed(data)),
        None => Err("police vide".into()),
    }
}

/// WOFF 1.0 : les tables de la police, chacune compressée par zlib, derrière un en-tête.
fn woff(d: &[u8]) -> Result<Vec<u8>, String> {
    let bad = || "WOFF abîmé".to_string();
    let be32 = |o: usize| d.get(o..o + 4).map(|b| u32::from_be_bytes([b[0], b[1], b[2], b[3]])).ok_or_else(bad);
    let be16 = |o: usize| d.get(o..o + 2).map(|b| u16::from_be_bytes([b[0], b[1]])).ok_or_else(bad);
    let (flavor, n) = (be32(4)?, be16(12)? as usize);
    let es = (n.max(1) as f32).log2().floor() as u16;
    let range = (1u16 << es) * 16;
    let mut out = Vec::new();
    out.extend(flavor.to_be_bytes());
    for v in [n as u16, range, es, (n as u16 * 16).saturating_sub(range)] {
        out.extend(v.to_be_bytes());
    }
    let mut records = Vec::new();
    let mut tables = Vec::new();
    let mut offset = 12 + 16 * n;
    for i in 0..n {
        let e = 44 + 20 * i;
        let (tag, off, comp, orig, sum) = (be32(e)?, be32(e + 4)? as usize, be32(e + 8)? as usize, be32(e + 12)? as usize, be32(e + 16)?);
        let raw = d.get(off..off + comp).ok_or_else(bad)?;
        let table = if comp < orig { miniz_oxide::inflate::decompress_to_vec_zlib(raw).map_err(|_| bad())? } else { raw.to_vec() };
        if table.len() != orig {
            return Err(bad());
        }
        for v in [tag, sum, offset as u32, orig as u32] {
            records.extend(v.to_be_bytes());
        }
        let padded = (orig + 3) & !3;
        tables.extend(&table);
        tables.resize(tables.len() + padded - orig, 0);
        offset += padded;
    }
    out.extend(records);
    out.extend(tables);
    Ok(out)
}

/// Les caractères qui suivent celui d'avant : sélecteurs de variante, liants, accents combinants.
fn follows(c: char) -> bool {
    matches!(c as u32, 0x0300..=0x036F | 0x200B..=0x200F | 0x2060..=0x206F | 0xFE00..=0xFE0F | 0x1F3FB..=0x1F3FF | 0xE0000..=0xE0FFF)
}

/// Le premier caractère qu'aucune de ces polices n'a, s'il y en a un.
pub fn covers(fonts: &[&[u8]], text: &str) -> Option<char> {
    let faces: Vec<Face> = fonts.iter().filter_map(|d| Face::from_slice(d, 0)).collect();
    text.chars().filter(|c| !c.is_whitespace() && !c.is_control() && !follows(*c)).find(|c| !faces.iter().any(|f| f.glyph_index(*c).is_some()))
}

/// Une lettre mise en forme : sa police, son glyphe, sa position depuis le début du morceau, son avance, le
/// caractère d'où elle vient (dans le morceau) et sa couleur.
#[derive(Clone, Debug)]
pub(crate) struct Glyph {
    pub face: usize,
    pub id: u16,
    pub x: f32,
    pub y: f32,
    pub advance: f32,
    pub cluster: usize,
    pub color: Rgba,
}

pub(crate) struct Fonts<'a> {
    faces: Vec<Face<'a>>,
    size: f32,
}

impl<'a> Fonts<'a> {
    /// Les polices à cette graisse et cette taille : les axes `wght` et `opsz` d'une police variable suivent,
    /// comme `font-weight` et `font-optical-sizing: auto`.
    pub fn new(list: &[&'a [u8]], weight: f32, size: f32) -> Result<Self, String> {
        let mut faces = Vec::new();
        for (i, d) in list.iter().enumerate() {
            match Face::from_slice(d, 0) {
                Some(mut f) => {
                    let mut vars = Vec::new();
                    for a in f.variation_axes() {
                        if a.tag == Tag::from_bytes(b"wght") {
                            vars.push(Variation { tag: a.tag, value: weight.clamp(a.min_value, a.max_value) });
                        } else if a.tag == Tag::from_bytes(b"opsz") {
                            vars.push(Variation { tag: a.tag, value: size.clamp(a.min_value, a.max_value) });
                        }
                    }
                    f.set_variations(&vars);
                    faces.push(f);
                }
                None if i == 0 => return Err("Police illisible".into()),
                None => {}
            }
        }
        if faces.is_empty() {
            return Err("Aucune police".into());
        }
        Ok(Fonts { faces, size })
    }

    fn scale(&self, face: usize) -> f32 {
        self.size / self.faces[face].units_per_em() as f32
    }

    /// Ascendante, descendante et interligne de la police principale, arrondies au pixel comme le navigateur.
    pub fn metrics(&self) -> (f32, f32, f32) {
        let (f, s) = (&self.faces[0], self.scale(0));
        ((f.ascender() as f32 * s).round(), (-(f.descender() as f32) * s).round(), (f.line_gap() as f32 * s).round())
    }

    /// L'espace, avec l'espacement des lettres.
    pub fn space(&self, letter_spacing: f32) -> f32 {
        let i = self.faces.iter().position(|f| f.glyph_index(' ').is_some()).unwrap_or(0);
        let f = &self.faces[i];
        f.glyph_index(' ').and_then(|g| f.glyph_hor_advance(g)).unwrap_or(0) as f32 * self.scale(i) + letter_spacing
    }

    fn face_for(&self, c: char) -> usize {
        self.faces.iter().position(|f| f.glyph_index(c).is_some()).unwrap_or(0)
    }

    /// Un morceau de texte mis en forme : coupé en suites d'une même police, chaque lettre dans la couleur
    /// de son caractère. Sans ligatures si les lettres sont espacées, comme le navigateur.
    pub fn shape(&self, chars: &[(char, Rgba)], letter_spacing: f32) -> Vec<Glyph> {
        let mut glyphs = Vec::new();
        let mut x = 0.0;
        let faces: Vec<usize> = chars
            .iter()
            .scan(0, |prev, (c, _)| {
                *prev = if follows(*c) { *prev } else { self.face_for(*c) };
                Some(*prev)
            })
            .collect();
        let features: Vec<Feature> = if letter_spacing != 0.0 {
            [b"liga", b"clig", b"dlig", b"hlig", b"calt"].iter().map(|t| Feature::new(Tag::from_bytes(t), 0, ..)).collect()
        } else {
            Vec::new()
        };
        let mut i = 0;
        while i < chars.len() {
            let face = faces[i];
            let mut j = i + 1;
            while j < chars.len() && faces[j] == face {
                j += 1;
            }
            let run: String = chars[i..j].iter().map(|c| c.0).collect();
            let starts: Vec<usize> = run.char_indices().map(|(b, _)| b).collect();
            let mut buffer = UnicodeBuffer::new();
            buffer.push_str(&run);
            buffer.guess_segment_properties();
            let out = rustybuzz::shape(&self.faces[face], &features, buffer);
            let s = self.scale(face);
            for (info, pos) in out.glyph_infos().iter().zip(out.glyph_positions()) {
                let k = starts.iter().rposition(|&b| b <= info.cluster as usize).unwrap_or(0);
                let advance = pos.x_advance as f32 * s + letter_spacing;
                glyphs.push(Glyph {
                    face,
                    id: info.glyph_id as u16,
                    x: x + pos.x_offset as f32 * s,
                    y: pos.y_offset as f32 * s,
                    advance,
                    cluster: i + k,
                    color: chars[i + k].1,
                });
                x += advance;
            }
            i = j;
        }
        glyphs
    }

    /// Une lettre à son point de base (x, y), dans sa couleur ; `ts` place la diapositive. Un emoji prend l'image
    /// en couleur que sa police garde (celle d'Apple a aussi un contour vide pour chacun, qu'on laisse).
    pub fn paint(&self, canvas: &mut Pixmap, g: &Glyph, x: f32, y: f32, ts: Transform) {
        let f = &self.faces[g.face];
        if let Some(img) = f.glyph_raster_image(GlyphId(g.id), u16::MAX).filter(|i| i.format == RasterImageFormat::PNG) {
            self.bitmap(canvas, &img, g, x, y, ts);
            return;
        }
        let s = self.scale(g.face);
        let mut o = Outline(PathBuilder::new());
        if f.outline_glyph(GlyphId(g.id), &mut o).is_none() {
            return;
        }
        if let Some(path) = o.0.finish() {
            let mut paint = Paint { anti_alias: true, ..Default::default() };
            paint.set_color(g.color.color());
            canvas.fill_path(&path, &paint, FillRule::Winding, ts.pre_translate(x, y).pre_scale(s, -s), None);
        }
    }

    fn bitmap(&self, canvas: &mut Pixmap, img: &ttf_parser::RasterGlyphImage, g: &Glyph, x: f32, y: f32, ts: Transform) {
        let Ok(png) = image::load_from_memory_with_format(img.data, image::ImageFormat::Png) else { return };
        let png = png.to_rgba8();
        let Some(mut px) = Pixmap::new(png.width(), png.height()) else { return };
        for (dst, src) in px.data_mut().chunks_exact_mut(4).zip(png.as_raw().chunks_exact(4)) {
            let a = src[3] as u32;
            let pre = |c: u8| ((c as u32 * a + 127) / 255) as u8;
            dst.copy_from_slice(&[pre(src[0]), pre(src[1]), pre(src[2]), src[3]]);
        }
        let k = self.size / img.pixels_per_em.max(1) as f32;
        let at = ts
            .pre_translate(x + img.x as f32 * k, y - (img.y as f32 + img.height as f32) * k)
            .pre_scale(k * img.width as f32 / png.width() as f32, k * img.height as f32 / png.height() as f32);
        let paint = PixmapPaint { opacity: g.color.3, quality: FilterQuality::Bicubic, ..Default::default() };
        canvas.draw_pixmap(0, 0, px.as_ref(), &paint, at, None);
    }
}

struct Outline(PathBuilder);

impl ttf_parser::OutlineBuilder for Outline {
    fn move_to(&mut self, x: f32, y: f32) {
        self.0.move_to(x, y);
    }
    fn line_to(&mut self, x: f32, y: f32) {
        self.0.line_to(x, y);
    }
    fn quad_to(&mut self, x1: f32, y1: f32, x: f32, y: f32) {
        self.0.quad_to(x1, y1, x, y);
    }
    fn curve_to(&mut self, x1: f32, y1: f32, x2: f32, y2: f32, x: f32, y: f32) {
        self.0.cubic_to(x1, y1, x2, y2, x, y);
    }
    fn close(&mut self) {
        self.0.close();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn woff_tables_come_back() {
        // Un WOFF fait à la main : une table « test » compressée, une autre telle quelle.
        let a = b"bonjour bonjour bonjour bonjour".to_vec();
        let za = miniz_oxide::deflate::compress_to_vec_zlib(&a, 6);
        let b = b"abc".to_vec();
        let mut w = Vec::new();
        w.extend(b"wOFF");
        w.extend(0x0001_0000u32.to_be_bytes());
        w.extend(0u32.to_be_bytes());
        w.extend(2u16.to_be_bytes());
        w.resize(44, 0);
        let start = 44 + 40;
        for (tag, data, orig, off) in [(b"aaaa", &za, a.len(), start), (b"bbbb", &b, b.len(), start + za.len())] {
            w.extend(tag);
            w.extend((off as u32).to_be_bytes());
            w.extend((data.len() as u32).to_be_bytes());
            w.extend((orig as u32).to_be_bytes());
            w.extend(7u32.to_be_bytes());
        }
        w.extend(&za);
        w.extend(&b);
        let ttf = sfnt(&w).unwrap();
        assert_eq!(&ttf[..6], &[0, 1, 0, 0, 0, 2]);
        let tables = &ttf[12 + 32..];
        assert_eq!(&tables[..a.len()], &a[..]);
        let next = (a.len() + 3) & !3;
        assert_eq!(&tables[next..next + 3], b"abc");
        assert!(sfnt(b"wOF2....").is_err());
    }
}
