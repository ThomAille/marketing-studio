import React from 'react';
import { AbsoluteFill, Easing, Freeze, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { cardBox, outline } from './parts';
import { Highlighted, W, alpha, clamp, frenchSpacing, uiFont } from './shared';
import { Screenshot } from './Shot';
import type { Brand, SceneInput } from './types';

/**
 * Ce qui change d'un modèle de vidéo à l'autre (src-tauri/src/engine/templates.rs) : numéros de la liste,
 * étapes du pas à pas, compte à rebours du défi, sous-titres du récit, volet de l'avant / après.
 */

const place = (position: 'top' | 'bottom', top: number, bottom: number): React.CSSProperties =>
  position === 'top' ? { top } : { bottom };

const usePop = (delay: number) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping: 13, stiffness: 170, mass: 0.6 } });
};

/** Liste : un grand numéro posé sur la carte de l'élément. */
export const ListCard: React.FC<{ text: string; position: 'top' | 'bottom'; brand: Brand; n: number }> = ({ text, position, brand, n }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const badge = spring({ frame, fps, config: { damping: 10, stiffness: 150, mass: 0.7 } });
  const pop = usePop(5);
  return (
    <div style={{ position: 'absolute', left: 64, right: 64, ...place(position, 236, 520), display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div
        style={{
          width: 172, height: 172, borderRadius: '50%', zIndex: 1, marginBottom: -50,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          backgroundColor: brand.gold, border: `9px solid ${brand.parchment}`, boxShadow: '0 18px 44px rgba(0,0,0,0.55)',
          fontFamily: uiFont(brand), fontWeight: 700, fontSize: 108, lineHeight: 1, color: brand.ink,
          transform: `scale(${badge}) rotate(${(1 - badge) * -30}deg)`,
        }}
      >
        {n}
      </div>
      <div style={{ ...cardBox(brand), paddingTop: 70, opacity: interpolate(pop, [0, 0.4], [0, 1], clamp), transform: `scale(${0.92 + 0.08 * pop})` }}>
        <Highlighted text={text} color={brand.accent} />
      </div>
    </div>
  );
};

/** Pas à pas : le numéro de l'étape dans la carte, texte aligné à gauche. */
export const StepCard: React.FC<{ text: string; position: 'top' | 'bottom'; brand: Brand; n: number }> = ({ text, position, brand, n }) => {
  const pop = usePop(3);
  const box = cardBox(brand);
  return (
    <div
      style={{
        position: 'absolute', left: 64, right: 64, ...place(position, 250, 520),
        opacity: interpolate(pop, [0, 0.4], [0, 1], clamp),
        transform: `translateX(${(1 - pop) * -70}px)`,
      }}
    >
      <div style={{ ...box, display: 'flex', alignItems: 'center', gap: 34, textAlign: 'left', padding: '30px 44px 30px 30px' }}>
        <span
          style={{
            flex: 'none', width: 116, height: 116, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
            backgroundColor: brand.gold, color: brand.ink, fontSize: 70, lineHeight: 1, boxShadow: `0 0 0 6px ${alpha(brand.gold, 0.3)}`,
          }}
        >
          {n}
        </span>
        <span>
          <Highlighted text={text} color={brand.accent} />
        </span>
      </div>
    </div>
  );
};

/** Pas à pas : une barre par étape en haut, qui se remplit pendant l'étape (rien pendant l'accroche). */
export const Steps: React.FC<{ scenes: SceneInput[]; brand: Brand }> = ({ scenes, brand }) => {
  const frame = useCurrentFrame();
  let start = scenes[0]?.frames ?? 0;
  const bars = scenes.slice(1).map((s) => {
    const fill = interpolate(frame, [start, start + s.frames], [0, 1], clamp);
    start += s.frames;
    return fill;
  });
  return (
    <div style={{ position: 'absolute', top: 196, left: 64, right: 64, display: 'flex', gap: 14 }}>
      {bars.map((fill, i) => (
        <div key={i} style={{ flex: 1, height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: alpha(brand.parchment, 0.35), boxShadow: '0 2px 10px rgba(0,0,0,0.35)' }}>
          <div style={{ width: `${fill * 100}%`, height: '100%', backgroundColor: brand.gold }} />
        </div>
      ))}
    </div>
  );
};

/** Défi chrono : une mèche qui brûle pendant toutes les scènes, avec les secondes qui restent. */
export const Fuse: React.FC<{ frames: number; brand: Brand }> = ({ frames, brand }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const left = Math.max(0, frames - frame) / fps;
  // Arrondi : le compteur part du temps annoncé par l'accroche (8,4 s → 8) et finit sur 0.
  const shown = Math.round(left);
  const p = Math.max(0, 1 - frame / frames);
  const hurry = shown <= 3;
  const color = hurry ? brand.accent : brand.gold;
  // Chaque seconde des trois dernières fait battre le compteur quand il change.
  const since = (shown + 0.5) * fps - (frames - frame);
  const beat = hurry ? 1 + 0.22 * Math.max(0, 1 - since / 9) : 1;
  const width = W - 128;
  return (
    <div style={{ position: 'absolute', top: 200, left: 64, width, height: 24 }}>
      <div style={{ position: 'absolute', inset: 0, borderRadius: 12, backgroundColor: brand.shade ? alpha(brand.shade, 0.6) : 'rgba(8,4,20,0.6)', border: `3px solid ${alpha(brand.parchment, 0.55)}` }} />
      <div style={{ position: 'absolute', left: 3, top: 3, bottom: 3, width: Math.max(0, p * width - 6), borderRadius: 9, backgroundColor: color, boxShadow: `0 0 18px ${alpha(color, 0.8)}` }} />
      <div
        style={{
          position: 'absolute', top: 12 - 44, left: p * width - 44, width: 88, height: 88, borderRadius: '50%',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          backgroundColor: brand.parchment, border: `7px solid ${color}`, boxShadow: `0 0 28px ${alpha(color, 0.9)}, 0 10px 24px rgba(0,0,0,0.5)`,
          fontFamily: uiFont(brand), fontWeight: 700, fontSize: 50, lineHeight: 1, color: brand.ink, transform: `scale(${beat})`,
        }}
      >
        {shown}
      </div>
    </div>
  );
};

/** Récit : l'accroche en blocs blancs, comme le texte ajouté dans l'app du réseau ; visible dès la première image. */
export const NativeHook: React.FC<{ text: string; brand: Brand }> = ({ text, brand }) => (
  <div style={{ position: 'absolute', top: 250, left: 70, right: 70, textAlign: 'center', fontFamily: uiFont(brand), fontWeight: 700, fontSize: 80, lineHeight: 1.5 }}>
    <span
      style={{
        backgroundColor: '#ffffff', color: brand.ink, padding: '6px 24px', borderRadius: 18,
        boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone', boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
      }}
    >
      <Highlighted text={text} color={brand.accent} />
    </span>
  </div>
);

/** Les mots d'un texte ; un mot peut mêler couleur et ponctuation (« *ment*. »). */
const words = (text: string) => {
  const groups: { w: string; on: boolean }[][] = [];
  let gap = true;
  frenchSpacing(text)
    .split('*')
    .forEach((part, i) => {
      for (const piece of part.split(/( +)/)) {
        if (!piece) continue;
        if (/^ +$/.test(piece)) {
          gap = true;
          continue;
        }
        if (gap) groups.push([]);
        groups[groups.length - 1].push({ w: piece, on: i % 2 === 1 });
        gap = false;
      }
    });
  return groups;
};

/** Récit : sous-titres qui apparaissent mot à mot. */
/** `voiceFrames` : la voix off lit le texte, les mots suivent son débit. */
export const Subtitle: React.FC<{ text: string; position: 'top' | 'bottom'; brand: Brand; frames: number; voiceFrames?: number }> = ({ text, position, brand, frames, voiceFrames }) => {
  const frame = useCurrentFrame();
  const list = words(text);
  const step = voiceFrames
    ? Math.max(2, Math.min(14, Math.floor(voiceFrames / Math.max(1, list.length))))
    : Math.max(2, Math.min(6, Math.floor((frames * 0.55) / Math.max(1, list.length))));
  return (
    <div
      style={{
        position: 'absolute', left: 70, right: 70, ...place(position, 330, 560), textAlign: 'center',
        fontFamily: uiFont(brand), fontWeight: 700, fontSize: 80, lineHeight: 1.16, color: '#ffffff',
        textShadow: `${outline(brand.ink, 6)}, 0 10px 26px rgba(0,0,0,0.6)`,
      }}
    >
      {list.map((group, i) => {
        const t = interpolate(frame, [3 + i * step, 7 + i * step], [0, 1], clamp);
        return (
          <React.Fragment key={i}>
            <span style={{ display: 'inline-block', opacity: t, transform: `translateY(${(1 - t) * 16}px) scale(${0.86 + 0.14 * t})` }}>
              {group.map((x, j) => (x.on ? <span key={j} style={{ color: brand.gold }}>{x.w}</span> : <React.Fragment key={j}>{x.w}</React.Fragment>))}
            </span>{' '}
          </React.Fragment>
        );
      })}
    </div>
  );
};

/** Avant / après : durée du volet, en images. */
export const WIPE = 22;

/** Avant / après : la scène glisse sur la précédente (figée sur sa dernière image) derrière un volet. */
export const Wipe: React.FC<{ prev: SceneInput; scene: SceneInput; brand: Brand }> = ({ prev, scene, brand }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [2, WIPE], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const fade = interpolate(frame, [WIPE, WIPE + 8], [1, 0], clamp);
  const x = p * W;
  return (
    <AbsoluteFill>
      {p < 1 ? (
        <Freeze frame={Math.max(0, prev.frames - 1)}>
          <Screenshot scene={prev} animateIn={false} brand={brand} />
        </Freeze>
      ) : null}
      <AbsoluteFill style={{ clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` }}>
        <Screenshot scene={scene} animateIn={false} brand={brand} />
      </AbsoluteFill>
      {fade > 0 ? (
        <AbsoluteFill style={{ opacity: fade }}>
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: x - 5, width: 10, backgroundColor: '#ffffff', boxShadow: `0 0 26px ${alpha(brand.gold, 0.9)}` }} />
          <div
            style={{
              position: 'absolute', top: 960 - 56, left: x - 56, width: 112, height: 112, borderRadius: '50%',
              backgroundColor: '#ffffff', border: `6px solid ${brand.gold}`, boxShadow: '0 12px 32px rgba(0,0,0,0.5)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <svg width="62" height="34" viewBox="0 0 62 34" fill="none" stroke={brand.ink} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="16,4 4,17 16,30" />
              <polyline points="46,4 58,17 46,30" />
            </svg>
          </div>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};
