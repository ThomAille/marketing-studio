//! Le texte d'une diapositive, mis en page comme le CSS : retours à la ligne là où Unicode les permet (UAX #14,
//! comme le navigateur), espaces fusionnées, mot trop long coupé (`overflow-wrap: break-word`), interligne
//! centré sur la police (`line-height`), alignement ; fonds de texte (pastille, bandeau, surlignage), puces
//! d'une liste et ombre du texte (`text-shadow`), dessinée ligne par ligne sous ses lettres.

use tiny_skia::{FillRule, Paint, PathBuilder, Pixmap, PixmapPaint, Rect, Transform};
use unicode_linebreak::linebreaks;

use super::font::{Fonts, Glyph};
use super::{blur, bounds, colorize, picture, sublayer, Rgba};

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Align {
    Left,
    Center,
    Right,
}

/// `text-shadow` ou `drop-shadow` : décalage, flou (le rayon du CSS) et couleur.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shadow {
    pub dx: f32,
    pub dy: f32,
    pub blur: f32,
    pub color: Rgba,
}

/// Un morceau de texte dans une couleur ; `\n` force un retour à la ligne.
#[derive(Clone, Debug, PartialEq)]
pub struct Span {
    pub text: String,
    pub color: Rgba,
}

/// Le fond d'un texte (free.rs › `text`).
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Backing {
    /// `display: inline-block; padding: .16em .7em .2em; border-radius: 999px`.
    Pill(Rgba),
    /// `display: block; padding: .22em .45em`.
    Band(Rgba),
    /// `linear-gradient(transparent 52%, c 52%, c 90%, transparent 90%)`, `padding: 0 .12em` à chaque ligne.
    Highlight(Rgba),
}

/// Ce qui apparaît à la fois quand un texte s'anime : un point d'une liste (un paragraphe), un mot, une lettre.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Unit {
    Paragraph,
    Word,
    Letter,
}

/// Où en est un morceau qui apparaît : sa part d'opacité (0 à 1) et son décalage, en pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Appear {
    pub alpha: f32,
    pub dx: f32,
    pub dy: f32,
}

/// Un texte qui apparaît morceau par morceau : `part(n)` dit où en est le n-ième morceau, dans l'ordre de
/// lecture (les mots se suivent d'une ligne et d'un point à l'autre). La puce d'un point et le fond d'une
/// ligne arrivent avec le premier morceau qu'ils portent.
#[derive(Clone, Copy)]
pub struct Reveal<'a> {
    pub unit: Unit,
    pub part: &'a dyn Fn(usize) -> Appear,
}

pub struct TextBox<'a> {
    /// Le coin haut gauche de la boîte (ou bas gauche avec `from_bottom`, comme `bottom:` en CSS), et sa largeur.
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub from_bottom: bool,
    /// Les paragraphes : un seul pour un texte, un par point d'une liste.
    pub paragraphs: Vec<Vec<Span>>,
    /// La police du texte, puis celles qui prennent les caractères qu'elle n'a pas.
    pub fonts: &'a [&'a [u8]],
    pub size: f32,
    pub weight: f32,
    /// Interligne en multiple de la taille ; `None` : « normal », celui de la police.
    pub line_height: Option<f32>,
    /// Espacement ajouté après chaque lettre, en pixels.
    pub letter_spacing: f32,
    pub align: Align,
    pub shadow: Option<Shadow>,
    pub backing: Option<Backing>,
    /// Une liste : chaque paragraphe prend une puce de cette couleur, en retrait de 1,1 em.
    pub bullet: Option<Rgba>,
    /// Une animation en cours ; `None` : tout le texte est là.
    pub reveal: Option<Reveal<'a>>,
}

/// Ce qui va d'un retour à la ligne permis au suivant ; `space` : une espace le suit ; `word` : il commence un
/// mot (après une espace ou un retour forcé, pas après un trait d'union).
struct Piece {
    glyphs: Vec<Glyph>,
    width: f32,
    space: bool,
    word: bool,
}

#[derive(Default)]
struct Line {
    /// Les morceaux et leur position depuis le début de la ligne.
    items: Vec<(usize, f32)>,
    width: f32,
}

/// Où une ligne peut se couper (en octets) : selon l'UAX 14, et après chaque espace, comme les navigateurs,
/// qui laissent tomber un « ? » ou un « ! » seul à la ligne quand une espace normale le précède.
fn breaks(text: &str) -> Vec<usize> {
    let mut at: Vec<usize> = linebreaks(text).map(|(b, _)| b).chain(text.match_indices(' ').map(|(b, _)| b + 1)).collect();
    at.sort_unstable();
    at.dedup();
    at
}

/// Les morceaux de chaque ligne forcée (`\n`) d'un paragraphe : espaces fusionnées et retirées aux bouts.
fn pieces(fonts: &Fonts, para: &[Span], letter_spacing: f32, out: &mut Vec<Piece>) -> Vec<Vec<usize>> {
    let chars: Vec<(char, Rgba)> = para.iter().flat_map(|s| s.text.chars().map(move |c| (c, s.color))).filter(|c| c.0 != '\r').collect();
    let mut forced = Vec::new();
    for raw in chars.split(|c| c.0 == '\n') {
        let mut line: Vec<(char, Rgba)> = Vec::new();
        for &(c, color) in raw {
            let c = if c == '\t' { ' ' } else { c };
            if c == ' ' && line.last().is_none_or(|l| l.0 == ' ') {
                continue;
            }
            line.push((c, color));
        }
        while line.last().is_some_and(|l| l.0 == ' ') {
            line.pop();
        }
        let text: String = line.iter().map(|c| c.0).collect();
        let starts: Vec<usize> = text.char_indices().map(|(b, _)| b).collect();
        let char_at = |b: usize| starts.iter().position(|&s| s == b).unwrap_or(line.len());
        let mut ids = Vec::new();
        let mut from = 0;
        for b in breaks(&text) {
            let to = char_at(b);
            if to <= from {
                continue;
            }
            let seg = &line[from..to];
            let space = seg.last().is_some_and(|c| c.0 == ' ');
            let body = if space { &seg[..seg.len() - 1] } else { seg };
            let glyphs = fonts.shape(body, letter_spacing);
            let width = glyphs.iter().map(|g| g.advance).sum();
            let word = ids.last().is_none_or(|&k: &usize| out[k].space);
            ids.push(out.len());
            out.push(Piece { glyphs, width, space, word });
            from = to;
        }
        forced.push(ids);
    }
    forced
}

/// Coupe un morceau trop large entre deux lettres (jamais au milieu d'un groupe de glyphes).
fn split(p: Piece, limit: f32) -> Vec<Piece> {
    let mut out = Vec::new();
    let mut cur: Vec<Glyph> = Vec::new();
    let (mut w, mut start) = (0.0f32, 0.0f32);
    let mut i = 0;
    while i < p.glyphs.len() {
        let mut j = i + 1;
        while j < p.glyphs.len() && p.glyphs[j].cluster == p.glyphs[i].cluster {
            j += 1;
        }
        let cluster: f32 = p.glyphs[i..j].iter().map(|g| g.advance).sum();
        if !cur.is_empty() && w + cluster > limit + 0.01 {
            out.push(Piece { glyphs: std::mem::take(&mut cur), width: w, space: false, word: out.is_empty() && p.word });
            start += w;
            w = 0.0;
        }
        cur.extend(p.glyphs[i..j].iter().map(|g| Glyph { x: g.x - start, ..g.clone() }));
        w += cluster;
        i = j;
    }
    out.push(Piece { glyphs: cur, width: w, space: p.space, word: out.is_empty() && p.word });
    out
}

/// Les lignes d'une ligne forcée : un morceau passe à la ligne s'il dépasse la largeur.
fn fill(all: &mut Vec<Piece>, ids: &[usize], space: f32, limit: f32) -> Vec<Line> {
    let mut lines = Vec::new();
    let mut cur = Line::default();
    let mut gap = 0.0;
    for &k in ids {
        if !cur.items.is_empty() && cur.width + gap + all[k].width > limit + 0.01 {
            lines.push(std::mem::take(&mut cur));
            gap = 0.0;
        }
        if cur.items.is_empty() && all[k].width > limit + 0.01 && all[k].glyphs.len() > 1 {
            let p = std::mem::replace(&mut all[k], Piece { glyphs: Vec::new(), width: 0.0, space: false, word: false });
            let mut parts = split(p, limit);
            let last = parts.pop().unwrap_or(Piece { glyphs: Vec::new(), width: 0.0, space: false, word: false });
            for part in parts {
                let width = part.width;
                all.push(part);
                lines.push(Line { items: vec![(all.len() - 1, 0.0)], width });
            }
            all[k] = last;
        }
        cur.items.push((k, cur.width + gap));
        cur.width += gap + all[k].width;
        gap = if all[k].space { space } else { 0.0 };
    }
    lines.push(cur);
    lines
}

struct Laid {
    pieces: Vec<Piece>,
    /// Chaque ligne : son point de départ, sa ligne de base, ses morceaux (et leur largeur), son paragraphe.
    lines: Vec<(f32, f32, Line, usize)>,
    /// Les fonds (cadre, rayon, couleur, la ligne d'un surlignage) et les puces (centre, rayon), une par paragraphe.
    boxes: Vec<([f32; 4], f32, Rgba, Option<usize>)>,
    dots: Vec<(f32, f32, f32, Rgba)>,
    ascent: f32,
    descent: f32,
    height: f32,
}

fn layout(fonts: &Fonts, t: &TextBox) -> Laid {
    let (ascent, descent, gap) = fonts.metrics();
    let lh = t.line_height.map(|m| m * t.size).unwrap_or(ascent + descent + gap);
    // Comme Blink : le demi-interligne arrondi vers le bas, puis la ligne de base posée au pixel (mesuré face à
    // Chrome : deux fois moins de pixels éloignés qu'avec une position au demi-pixel).
    let base = ascent + ((lh - (ascent + descent)) / 2.0).floor();
    let em = t.size;
    let (pl, pr, pt, pb) = match t.backing {
        Some(Backing::Pill(_)) => (0.7 * em, 0.7 * em, 0.16 * em, 0.2 * em),
        Some(Backing::Band(_)) => (0.45 * em, 0.45 * em, 0.22 * em, 0.22 * em),
        _ => (0.0, 0.0, 0.0, 0.0),
    };
    let indent = if t.bullet.is_some() { 1.1 * em } else { 0.0 };
    let frag = if matches!(t.backing, Some(Backing::Highlight(_))) { 0.12 * em } else { 0.0 };
    let avail = (t.width - pl - pr - indent).max(1.0);
    let space = fonts.space(t.letter_spacing);

    let mut all = Vec::new();
    let paras: Vec<Vec<Vec<usize>>> = t.paragraphs.iter().map(|p| pieces(fonts, p, t.letter_spacing, &mut all)).collect();
    let lay = |all: &mut Vec<Piece>, limit: f32| -> Vec<(usize, Line)> {
        paras
            .iter()
            .enumerate()
            .flat_map(|(n, forced)| forced.iter().flat_map(|ids| fill(all, ids, space, limit)).map(|l| (n, l)).collect::<Vec<_>>())
            .collect()
    };
    // Une pastille prend la largeur de son texte (`shrink-to-fit`), au plus celle de la boîte.
    let (content, lines) = match t.backing {
        Some(Backing::Pill(_)) => {
            let natural = lay(&mut all, f32::MAX);
            let widest = natural.iter().map(|(_, l)| l.width).fold(0.0, f32::max);
            if widest <= avail + 0.01 {
                (widest, natural)
            } else {
                (avail, lay(&mut all, avail))
            }
        }
        _ => (avail, lay(&mut all, avail - 2.0 * frag)),
    };
    let box_w = if matches!(t.backing, Some(Backing::Pill(_))) { content + pl + pr } else { t.width };
    let height = lines.len() as f32 * lh + pt + pb;
    let top = if t.from_bottom { t.y - height } else { t.y };
    let shift = |room: f32| match t.align {
        Align::Left => 0.0,
        Align::Center => room / 2.0,
        Align::Right => room,
    };
    let box_x = t.x + if matches!(t.backing, Some(Backing::Pill(_))) { shift(t.width - box_w) } else { 0.0 };

    let mut boxes = Vec::new();
    match t.backing {
        Some(Backing::Pill(c)) => boxes.push(([box_x, top, box_w, height], 999.0, c, None)),
        Some(Backing::Band(c)) => boxes.push(([box_x, top, box_w, height], 0.0, c, None)),
        _ => {}
    }
    let mut dots = Vec::new();
    let mut placed = Vec::new();
    let mut last = usize::MAX;
    for (k, (para, line)) in lines.into_iter().enumerate() {
        let line_top = top + pt + k as f32 * lh;
        if para != last {
            if let Some(c) = t.bullet {
                dots.push((box_x + pl + 0.3 * em, line_top + 0.88 * em, 0.2 * em, c));
            }
            last = para;
        }
        let x0 = box_x + pl + indent + frag + shift(content - (line.width + 2.0 * frag));
        let baseline = (line_top + base).round();
        if let (Some(Backing::Highlight(c)), false) = (t.backing, line.items.is_empty()) {
            let y = baseline - ascent;
            boxes.push(([x0 - frag, y + 0.52 * (ascent + descent), line.width + 2.0 * frag, 0.38 * (ascent + descent)], 0.0, c, Some(k)));
        }
        placed.push((x0, baseline, line, para));
    }
    Laid { pieces: all, lines: placed, boxes, dots, ascent, descent, height }
}

/// La hauteur que prend le texte (fond compris), pour poser ce qui dépend de sa boîte.
pub fn measure(t: &TextBox) -> Result<f32, String> {
    let fonts = Fonts::new(t.fonts, t.weight, t.size)?;
    Ok(layout(&fonts, t).height)
}

fn shape_fill(canvas: &mut Pixmap, f: [f32; 4], radius: f32, c: Rgba, ts: Transform) {
    let path = if radius > 0.0 { picture::rounded(f, [radius; 4]) } else { Rect::from_xywh(f[0], f[1], f[2], f[3]).map(PathBuilder::from_rect) };
    if let Some(path) = path {
        let mut paint = Paint { anti_alias: true, ..Default::default() };
        paint.set_color(c.color());
        canvas.fill_path(&path, &paint, FillRule::Winding, ts, None);
    }
}

/// Le numéro, pour une animation, du morceau qui porte chaque lettre de chaque ligne ; et celui du premier
/// morceau de chaque ligne et de chaque paragraphe.
struct Parts {
    glyphs: Vec<Vec<usize>>,
    lines: Vec<usize>,
    paragraphs: Vec<usize>,
}

fn parts(laid: &Laid, unit: Unit) -> Parts {
    let (mut word, mut letter, mut started) = (0usize, 0usize, false);
    let mut out = Parts { glyphs: Vec::new(), lines: Vec::new(), paragraphs: Vec::new() };
    for (_, _, line, para) in &laid.lines {
        let mut first = None;
        let mut list = Vec::new();
        for (k, _) in &line.items {
            let p = &laid.pieces[*k];
            if p.word && started {
                word += 1;
            }
            started = true;
            let mut cluster = None;
            for g in &p.glyphs {
                if cluster.is_some_and(|c| c != g.cluster) {
                    letter += 1;
                }
                cluster = Some(g.cluster);
                let n = match unit {
                    Unit::Paragraph => *para,
                    Unit::Word => word,
                    Unit::Letter => letter,
                };
                first.get_or_insert(n);
                list.push(n);
            }
            if cluster.is_some() {
                letter += 1;
            }
        }
        let n = first.unwrap_or(match unit {
            Unit::Paragraph => *para,
            Unit::Word => word,
            Unit::Letter => letter,
        });
        if out.paragraphs.len() <= *para {
            out.paragraphs.resize(*para + 1, n);
        }
        out.lines.push(n);
        out.glyphs.push(list);
    }
    out
}

const SHOWN: Appear = Appear { alpha: 1.0, dx: 0.0, dy: 0.0 };

pub fn draw(canvas: &mut Pixmap, t: &TextBox, ts: Transform) -> Result<(), String> {
    let fonts = Fonts::new(t.fonts, t.weight, t.size)?;
    let laid = layout(&fonts, t);
    let parts = t.reveal.map(|r| (r, parts(&laid, r.unit)));
    let at = |n: Option<usize>| match (&parts, n) {
        (Some((r, _)), Some(n)) => (r.part)(n),
        _ => SHOWN,
    };
    let first_line = parts.as_ref().map(|(_, p)| p.lines.first().copied().unwrap_or(0));
    for (f, r, c, line) in &laid.boxes {
        let a = at(line.map(|l| parts.as_ref().map(|(_, p)| p.lines[l]).unwrap_or(0)).or(first_line));
        if a.alpha > 0.0 {
            shape_fill(canvas, *f, *r, c.alpha(c.3 * a.alpha), ts.pre_translate(a.dx, a.dy));
        }
    }
    for (k, (x0, baseline, line, _)) in laid.lines.iter().enumerate() {
        let shown: Vec<(Glyph, f32, f32)> = line
            .items
            .iter()
            .flat_map(|(p, x)| laid.pieces[*p].glyphs.iter().map(move |g| (g, x0 + x + g.x, baseline - g.y)))
            .enumerate()
            .filter_map(|(j, (g, x, y))| {
                let a = at(parts.as_ref().map(|(_, p)| p.glyphs[k][j]));
                (a.alpha > 0.0).then(|| (Glyph { color: g.color.alpha(g.color.3 * a.alpha.min(1.0)), ..g.clone() }, x + a.dx, y + a.dy))
            })
            .collect();
        if shown.is_empty() {
            continue;
        }
        if let Some(sh) = t.shadow {
            let reach = sh.blur * 1.5 + sh.dx.abs().max(sh.dy.abs()) + 4.0 + if parts.is_some() { 80.0 } else { 0.0 };
            let frame = [*x0, baseline - laid.ascent * 1.4, line.width, (laid.ascent + laid.descent) * 1.8];
            if let Some((mut layer, lx, ly)) = sublayer(canvas, bounds(frame, reach, ts), reach) {
                let at = Transform::from_translate(-lx as f32, -ly as f32).pre_concat(ts).pre_translate(sh.dx, sh.dy);
                for (g, x, y) in &shown {
                    fonts.paint(&mut layer, g, *x, *y, at);
                }
                colorize(&mut layer, sh.color.alpha(1.0));
                blur::gaussian(&mut layer, sh.blur / 2.0);
                let paint = PixmapPaint { opacity: sh.color.3.clamp(0.0, 1.0), ..Default::default() };
                canvas.draw_pixmap(lx, ly, layer.as_ref(), &paint, Transform::identity(), None);
            }
        }
        for (g, x, y) in &shown {
            fonts.paint(canvas, g, *x, *y, ts);
        }
    }
    for (n, (x, y, r, c)) in laid.dots.iter().enumerate() {
        let a = at(parts.as_ref().map(|(_, p)| p.paragraphs.get(n).copied().unwrap_or(0)));
        if a.alpha <= 0.0 {
            continue;
        }
        if let Some(dot) = PathBuilder::from_circle(*x + a.dx, *y + a.dy, *r) {
            let mut paint = Paint { anti_alias: true, ..Default::default() };
            paint.set_color(c.alpha(c.3 * a.alpha.min(1.0)).color());
            canvas.fill_path(&dot, &paint, FillRule::Winding, ts, None);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn piece(width: f32, space: bool) -> Piece {
        Piece { glyphs: Vec::new(), width, space, word: true }
    }

    #[test]
    fn breaks_like_css() {
        let mut all = vec![piece(40.0, true), piece(40.0, true), piece(40.0, false), piece(10.0, false)];
        let l = fill(&mut all, &[0, 1, 2, 3], 5.0, 90.0);
        assert_eq!(l.len(), 2);
        assert_eq!(l[0].items.iter().map(|w| w.1).collect::<Vec<_>>(), vec![0.0, 45.0]);
        // Sans espace entre deux morceaux (après un trait d'union), ils se touchent.
        assert_eq!(l[1].items.iter().map(|w| w.1).collect::<Vec<_>>(), vec![0.0, 40.0]);
        assert_eq!((l[0].width, l[1].width), (85.0, 50.0));
    }

    #[test]
    fn a_space_always_lets_the_line_break() {
        let cut = |t: &str| {
            let mut from = 0;
            breaks(t).into_iter().map(|b| std::mem::replace(&mut from, b)..b).map(|r| t[r].to_string()).collect::<Vec<_>>()
        };
        assert_eq!(cut("Qui a tué cette nuit ?"), ["Qui ", "a ", "tué ", "cette ", "nuit ", "?"]);
        // Une espace insécable (fine ou non) garde la ponctuation collée, et un trait d'union se coupe après lui.
        assert_eq!(cut("vraiment\u{202f}? porte-manteau"), ["vraiment\u{202f}? ", "porte-", "manteau"]);
    }

    #[test]
    fn a_long_word_is_cut_between_letters() {
        let g = |i: usize| Glyph { face: 0, id: 1, x: i as f32 * 30.0, y: 0.0, advance: 30.0, cluster: i, color: Rgba::WHITE };
        let mut all = vec![Piece { glyphs: (0..7).map(g).collect(), width: 210.0, space: false, word: true }];
        let l = fill(&mut all, &[0], 5.0, 100.0);
        assert_eq!(l.iter().map(|l| l.width).collect::<Vec<_>>(), vec![90.0, 90.0, 30.0]);
        let last = &all[l[2].items[0].0];
        assert_eq!(last.glyphs[0].x, 0.0, "chaque morceau repart de zéro");
    }
}
