import React from 'react';
import { AbsoluteFill, Img, interpolate, useCurrentFrame } from 'remotion';
import { outline } from './parts';
import { alpha, asset, clamp, frenchSpacing, titleFont, uiFont } from './shared';
import type { Brand, StyleElement, StyleLook, StyleScreen } from './types';

/**
 * Les éléments d'un style vidéo (src-tauri/src/engine/video_style.rs), posés en % de l'écran comme une
 * diapositive libre de carrousel : textes (qui montrent l'accroche, le texte de la scène… selon leur rôle),
 * images, formes. Le même composant sert à l'aperçu de l'Atelier, au rendu de la vidéo et à la couverture.
 * Chaque élément porte `data-vel` : l'Atelier le retrouve pour le déplacer à la souris.
 */

export type ScreenKind = 'hook' | 'scene' | 'end' | 'cover';

/** Ce que les rôles montrent sur cet écran. */
export type Texts = { hook: string; scene: string | null; n: number; endTitle: string; endLines: string[] };

const W = 1080;
const LEAD = 6;
const NEXT = 9;
const DUR = 12;
const WORD = 3;
const LINE = 8;

const ease = (f: number, start: number, dur = DUR) => interpolate(f, [start, start + dur], [0, 1], { ...clamp, easing: (t) => 1 - Math.pow(1 - t, 3) });

/** Le style d'apparition d'un élément (ou d'un mot) à l'image `f`, qui commence à `start`. */
function appear(effect: string, f: number, start: number): React.CSSProperties {
  const p = ease(f, start);
  if (p >= 1) return {};
  switch (effect) {
    case 'montee':
      return { opacity: p, transform: `translateY(${(1 - p) * 40}px)` };
    case 'glisse':
      return { opacity: p, transform: `translateX(${(1 - p) * -60}px)` };
    case 'zoom':
      return { opacity: p, transform: `scale(${0.6 + 0.4 * p})` };
    default:
      return { opacity: p };
  }
}

/** Les couleurs nommées de la charte, ou #rrggbb. */
const paint = (look: StyleLook, name: string | undefined, fallback: string) =>
  !name ? fallback : name.startsWith('#') ? name : name === 'hi' ? look.colors.vive ?? fallback : look.colors[name] ?? fallback;

const lum = (hex: string) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h, 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
/** La couleur la plus lisible sur un fond. */
const best = (bg: string, options: string[]) => options.reduce((a, b) => (contrast(b, bg) > contrast(a, bg) ? b : a));

/** Police des titres (sinon des textes) : la sienne, sinon celle de son rôle, comme sur une diapositive. */
export const titled = (e: StyleElement) => (e.font ? e.font === 'titre' : ['title', 'number', 'note'].includes(e.role ?? ''));
const defaultSize = (role?: string) => ({ title: 88, kicker: 30, number: 240, note: 56, handle: 32 } as Record<string, number>)[role ?? ''] ?? 38;

/** Le texte qu'un élément montre : celui de la vidéo selon son rôle, sinon le sien. `null` : rien à montrer. */
export function textOf(e: StyleElement, kind: ScreenKind, t: Texts, look: StyleLook): string | null {
  const own = (e.text ?? '').replace(/\*\*/g, '*');
  if (e.role === 'handle') return look.handle;
  if (kind === 'hook' || kind === 'cover') {
    if (e.role === 'title') return t.hook;
  } else if (kind === 'scene') {
    if (e.role === 'text') return t.scene && t.scene.trim() ? t.scene : null;
    if (e.role === 'number') return String(t.n);
  } else if (kind === 'end') {
    if (e.role === 'title') return t.endTitle;
    if (e.role === 'text') return t.endLines.join('\n');
  }
  return own.trim() ? own : null;
}

type Unit = { text: string; marked: boolean; space: boolean };

/**
 * Le texte en morceaux, comme sur la maquette : un passage entre astérisques reste d'un bloc (un seul trait,
 * un seul cercle), les autres mots viennent un à un ; espaces et retours à la ligne gardés. Les espaces
 * insécables (avant « ? ») restent dans le mot.
 */
function units(text: string): Unit[] {
  const out: Unit[] = [];
  frenchSpacing(text)
    .split('*')
    .forEach((part, i) => {
      if (i % 2 === 1) {
        const t = part.replace(/\s*\n\s*/g, ' ');
        if (t.trim()) out.push({ text: t, marked: true, space: false });
        return;
      }
      for (const w of part.split(/(\n|[ \t\r]+)/)) if (w) out.push({ text: w, marked: false, space: /^\s+$/.test(w) });
    });
  return out;
}

/** Le trait à la main sous un passage, ou le cercle autour (ceux de la maquette), dessinés dans la couleur de mise en avant. */
const drawn = (color: string, p: number, width: number): React.SVGProps<SVGPathElement> => ({
  fill: 'none',
  stroke: color,
  strokeWidth: width,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  pathLength: 1,
  strokeDasharray: 1,
  strokeDashoffset: 1 - p,
});
const svgBox: React.CSSProperties = { position: 'absolute', display: 'block', overflow: 'visible', pointerEvents: 'none' };
const Underline: React.FC<{ color: string; p: number }> = ({ color, p }) => (
  <svg viewBox="0 0 300 24" preserveAspectRatio="none" style={{ ...svgBox, left: '-3%', width: '106%', bottom: '-0.12em', height: '0.3em' }}>
    <path d="M5 15 C 60 7, 150 21, 295 8" {...drawn(color, p, 5)} />
  </svg>
);
const Circle: React.FC<{ color: string; p: number }> = ({ color, p }) => (
  <svg viewBox="0 0 200 100" preserveAspectRatio="none" style={{ ...svgBox, left: '-14%', width: '128%', top: '-22%', height: '144%' }}>
    <path d="M104 9 C 34 4, 4 30, 9 56 C 15 90, 168 97, 192 58 C 206 30, 160 6, 88 14" {...drawn(color, p, 3.4)} />
  </svg>
);

/** Un passage mis en valeur, selon la façon choisie. Dans la police des titres, il grandit et prend la couleur de mise en avant. */
function Marked({ e, hi, brand, children, p }: { e: StyleElement; hi: string; brand: Brand; children: React.ReactNode; p: number }) {
  const style = e.mark?.style ?? 'couleur';
  const titre = e.mark?.font === 'titre';
  const font: React.CSSProperties = titre ? { fontFamily: titleFont(brand), fontSize: '1.32em', fontWeight: 700, lineHeight: 1 } : {};
  const base: React.CSSProperties = { ...font, whiteSpace: 'nowrap' };
  switch (style) {
    case 'surligne':
      return <span style={{ ...base, background: `linear-gradient(transparent 52%, ${hi} 52%, ${hi} 90%, transparent 90%)`, padding: '0 .1em' }}>{children}</span>;
    case 'souligne':
      return <span style={{ ...base, position: 'relative', display: 'inline-block', color: titre ? hi : undefined }}>{children}{p > 0 ? <Underline color={hi} p={p} /> : null}</span>;
    case 'entoure':
      return <span style={{ ...base, position: 'relative', display: 'inline-block', color: titre ? hi : undefined }}>{children}{p > 0 ? <Circle color={hi} p={p} /> : null}</span>;
    default:
      return <span style={{ ...base, color: hi }}>{children}</span>;
  }
}

/** L'encadré d'un texte : (style du bloc, style des lettres). */
function frameOf(e: StyleElement, look: StyleLook, size: number): [React.CSSProperties, React.CSSProperties] {
  if (!e.bg) return [{}, {}];
  const c = paint(look, e.bg.color, look.colors.accent);
  switch (e.bg.style) {
    case 'contour':
      return [{}, { textShadow: `${outline(c, Math.max(3, Math.round(size * 0.07)))}, 0 ${Math.round(size * 0.14)}px ${Math.round(size * 0.3)}px rgba(0,0,0,0.45)` }];
    case 'carte':
      return [{ display: 'block', background: c, padding: '.5em .7em', borderRadius: '.55em', boxShadow: '0 20px 55px rgba(0,0,0,0.45)' }, {}];
    case 'pastille':
      return [{ display: 'inline-block', background: c, padding: '.16em .7em .2em', borderRadius: 999 }, {}];
    case 'bandeau':
      return [{ display: 'block', background: c, padding: '.22em .45em' }, {}];
    default:
      return [{ background: `linear-gradient(transparent 52%, ${c} 52%, ${c} 90%, transparent 90%)`, WebkitBoxDecorationBreak: 'clone', boxDecorationBreak: 'clone', padding: '0 .12em' }, {}];
  }
}

/** La machine à écrire tape tout le texte en 0,6 à 1,5 s selon sa longueur (0,9 s sur la maquette pour une accroche). */
const typing = (chars: number) => Math.min(45, Math.max(18, Math.round(chars * 1.5)));
/** Le trait d'un passage se dessine en 0,5 s, peu après son arrivée (0,25 s mot à mot, 0,45 s sinon). */
const DRAW = 15;

/**
 * La couleur des mots entre astérisques : celle de l'élément, sinon la vive de la charte. Sur un fond de la même
 * couleur (une pastille vive), elle disparaîtrait : la plus lisible de la charte la remplace, autre que celle du texte.
 */
function highlight(e: StyleElement, look: StyleLook, color: string): string {
  const vive = look.colors.vive ?? '#ffffff';
  if (e.hi && e.hi !== 'hi') return paint(look, e.hi, vive);
  if (!e.bg || !['pastille', 'bandeau', 'carte'].includes(e.bg.style)) return vive;
  const { encre, papier, accent } = look.colors;
  const back = paint(look, e.bg.color, accent ?? vive);
  if (contrast(vive, back) >= 1.6) return vive;
  return best(back, [accent, papier, '#ffffff', encre].filter((c): c is string => !!c && c !== color));
}

const TextEl: React.FC<{ e: StyleElement; text: string; look: StyleLook; brand: Brand; fg: string; f: number; start: number; still?: boolean }> = ({ e, text, look, brand, fg, f, start, still }) => {
  const isTitle = titled(e);
  const size = (e.size ?? defaultSize(e.role)) * (isTitle ? look.titleScale : look.textScale);
  const color = paint(look, e.color, fg);
  const hi = highlight(e, look, color);
  const [boxStyle, letters] = frameOf(e, look, size);
  // Une couverture est une image fixe : tout y est montré, traits compris.
  const anim = still ? undefined : e.anim;
  const by = anim?.effect === 'machine' ? 'lettre' : anim?.by ?? 'tout';
  const list = units(text);
  const chars = list.reduce((n, u) => n + (u.space ? 0 : u.text.length), 0);
  const rate = chars / typing(chars);
  const typed = Math.floor((f - start) * rate);
  // Le moment où chaque morceau (ou chaque ligne) arrive, et celui où le trait d'un passage se dessine.
  let words = 0;
  let line = 0;
  let before = 0;
  const body = list.map((u, i) => {
    if (u.text === '\n') {
      line++;
      return <br key={i} />;
    }
    if (u.space) return <React.Fragment key={i}>{u.text}</React.Fragment>;
    const k = words++;
    const at = anim ? (by === 'mot' ? start + k * WORD : by === 'point' ? start + line * LINE : start) : 0;
    let shown: React.ReactNode = u.text;
    let style: React.CSSProperties = {};
    let drawAt = at + (by === 'mot' ? 8 : 13);
    if (anim && by === 'lettre') {
      const visible = Math.max(0, Math.min(u.text.length, typed - before));
      shown = visible >= u.text.length ? u.text : <>{u.text.slice(0, visible)}<span style={{ opacity: 0 }}>{u.text.slice(visible)}</span></>;
      drawAt = start + Math.ceil((before + u.text.length) / rate) + 2;
    } else if (anim && (by === 'mot' || by === 'point')) {
      style = { display: 'inline-block', ...appear(anim.effect, f, at) };
    }
    before += u.text.length;
    const p = still ? 1 : ease(f, drawAt, DRAW);
    const piece = u.marked ? <Marked e={e} hi={hi} brand={brand} p={p}>{shown}</Marked> : shown;
    return Object.keys(style).length ? <span key={i} style={style}>{piece}</span> : <React.Fragment key={i}>{piece}</React.Fragment>;
  });
  return (
    <div
      style={{
        fontFamily: isTitle ? titleFont(brand) : uiFont(brand),
        fontSize: size,
        fontWeight: e.weight ?? (isTitle ? 700 : 500),
        lineHeight: e.lh ?? (isTitle ? 1.05 : 1.38),
        textAlign: e.align ?? 'left',
        color,
        letterSpacing: e.ls ? `${e.ls}em` : undefined,
        textTransform: e.upper ? 'uppercase' : undefined,
        textShadow: e.shadow ? '0 3px 14px rgb(0 0 0 / .35)' : undefined,
        ...letters,
      }}
    >
      <span style={boxStyle}>{body}</span>
    </div>
  );
};

/** Le cadre d'une image (polaroïd, arrondi…), comme sur une diapositive : (boîte, image). */
function photoFrame(e: StyleElement): [React.CSSProperties, React.CSSProperties] {
  const px = (e.w / 100) * W;
  const r = (k: number) => Math.round(px * k);
  switch (e.frame) {
    case 'polaroid':
      return [{ background: '#fffdf8', padding: `${r(0.045)}px ${r(0.045)}px ${r(0.16)}px` }, {}];
    case 'arrondi':
      return [{}, { borderRadius: r(0.05) }];
    case 'rond':
      return [{}, { borderRadius: '50%', border: `${r(0.025)}px solid #fffdf8` }];
    case 'arche':
      return [{}, { borderRadius: `${r(0.5)}px ${r(0.5)}px ${r(0.04)}px ${r(0.04)}px` }];
    default:
      return [{}, {}];
  }
}

export type ElProps = {
  e: StyleElement;
  kind: ScreenKind;
  texts: Texts;
  look: StyleLook;
  brand: Brand;
  /** La couleur de texte lisible sur le fond de l'écran. */
  fg: string;
  /** L'image de la scène, pour l'image d'une couverture qui n'en désigne pas d'autre. */
  sceneImage?: { src: string; focus: [number, number] } | null;
  start: number;
};

const El: React.FC<ElProps> = ({ e, kind, texts, look, brand, fg, sceneImage, start }) => {
  const f = useCurrentFrame();
  if (e.hidden) return null;
  const still = kind === 'cover';
  const whole = !still && e.anim && (e.type !== 'text' || !e.anim.by || e.anim.by === 'tout') && e.anim.effect !== 'machine';
  const box: React.CSSProperties = {
    position: 'absolute',
    left: `${e.x}%`,
    top: `${e.y}%`,
    width: `${e.w}%`,
    ...(e.h !== undefined && e.type !== 'text' ? { height: `${e.h}%` } : {}),
    transform: e.rot ? `rotate(${e.rot}deg)` : undefined,
    opacity: e.opacity,
    ...(e.shadow && e.type !== 'text' ? { filter: 'drop-shadow(0 14px 22px rgb(40 24 10 / .28))' } : {}),
  };
  let inner: React.ReactNode = null;
  if (e.type === 'text') {
    const text = textOf(e, kind, texts, look);
    if (text === null) return null;
    inner = <TextEl e={e} text={text} look={look} brand={brand} fg={fg} f={f} start={start} still={still} />;
  } else if (e.type === 'image' || e.type === 'decor') {
    const own = e.src ? look.images[e.src] : undefined;
    const pic = own ? { src: own, focus: e.focus ?? ([50, 50] as [number, number]) } : e.role === 'image' && !e.src && sceneImage ? sceneImage : null;
    if (!pic) return null;
    const [frameBox, img] = e.type === 'image' ? photoFrame(e) : [{}, {}];
    const at = `${pic.focus[0]}% ${pic.focus[1]}%`;
    const fill: React.CSSProperties = { width: '100%', height: '100%', display: 'block' };
    const fitted: React.CSSProperties = { ...fill, objectFit: e.fit ?? (e.role === 'logo' ? 'contain' : 'cover'), objectPosition: at };
    inner = (
      <div style={{ position: 'relative', width: '100%', height: '100%', boxSizing: 'border-box', ...frameBox }}>
        {e.veil || (e.zoom && e.zoom > 1) ? (
          // Recadrée, l'image grandit autour du point gardé, dans une boîte qui prend la forme du cadre ; son voile y reste aussi.
          <div style={{ ...fill, position: 'relative', boxSizing: 'border-box', overflow: 'hidden', ...img }}>
            <Img src={asset(pic.src)} style={{ ...fitted, ...(e.zoom && e.zoom > 1 ? { transform: `scale(${e.zoom})`, transformOrigin: at } : {}) }} />
            {e.veil ? <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(to top, ${alpha(look.colors.sombre, e.veil)} 0%, transparent 75%)` }} /> : null}
          </div>
        ) : (
          <Img src={asset(pic.src)} style={{ ...fitted, ...img }} />
        )}
      </div>
    );
  } else {
    const s = look.shapes?.[e.shape ?? ''];
    if (!s) return null;
    inner = (
      <svg viewBox="0 0 100 100" preserveAspectRatio={s.stretch ? 'none' : 'xMidYMid meet'} style={{ width: '100%', height: '100%', display: 'block', overflow: 'visible', color: paint(look, e.color, look.colors.accent) }} dangerouslySetInnerHTML={{ __html: s.svg }} />
    );
  }
  const moving = whole && e.anim ? appear(e.anim.effect, f, start) : {};
  return (
    <div data-vel={e.id} style={box}>
      {Object.keys(moving).length ? <div style={{ ...moving, width: '100%', height: '100%' }}>{inner}</div> : inner}
    </div>
  );
};

/** Le moment où chaque élément animé commence : l'un après l'autre, dans l'ordre de l'écran. */
export function starts(list: StyleElement[]): Record<string, number> {
  const out: Record<string, number> = {};
  let k = 0;
  for (const e of list) if (e.anim && !e.hidden) out[e.id] = LEAD + NEXT * k++;
  return out;
}

/** Le voile ou la couleur d'un écran, posé sur l'image de la scène. */
export const ScreenBack: React.FC<{ screen: StyleScreen; look: StyleLook }> = ({ screen, look }) => {
  const shade = look.colors.sombre ?? '#120a24';
  return (
    <>
      {screen.background ? <AbsoluteFill style={{ backgroundColor: paint(look, screen.background, shade) }} /> : null}
      {screen.veil === 'haut' ? <AbsoluteFill style={{ background: `linear-gradient(180deg, ${alpha(shade, 0.82)} 0%, ${alpha(shade, 0.5)} 30%, ${alpha(shade, 0)} 52%)` }} /> : null}
      {screen.veil === 'bas' ? <AbsoluteFill style={{ background: `linear-gradient(0deg, ${alpha(shade, 0.88)} 0%, ${alpha(shade, 0.55)} 34%, ${alpha(shade, 0)} 60%)` }} /> : null}
    </>
  );
};

/** Les éléments d'un écran. */
export const ScreenEls: React.FC<{ screen: StyleScreen; kind: ScreenKind; texts: Texts; look: StyleLook; brand: Brand; sceneImage?: ElProps['sceneImage'] }> = ({ screen, kind, texts, look, brand, sceneImage }) => {
  const at = starts(screen.elements);
  const fg = screen.background ? best(paint(look, screen.background, '#000000'), [look.colors.encre, look.colors.papier, '#ffffff', '#000000']) : '#ffffff';
  return (
    <AbsoluteFill data-vscreen={kind}>
      {screen.elements.map((e) => (
        <El key={e.id} e={e} kind={kind} texts={texts} look={look} brand={brand} fg={fg} sceneImage={sceneImage} start={at[e.id] ?? 0} />
      ))}
    </AbsoluteFill>
  );
};
