import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Img, cancelRender, continueRender, delayRender, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { loadFont } from '@remotion/fonts';
import { Highlighted, alpha, asset, clamp, titleFont, uiFont } from './shared';
import type { Brand, EndCardInput } from './types';

/** Les éléments du modèle classique, repris par les autres : polices, accroche, carte de texte, écran de fin. */

/** La carte de texte du projet : claire et arrondie, ou sombre et nette (Identité visuelle). */
export const cardBox = (brand: Brand): React.CSSProperties => {
  const dark = brand.cardStyle === 'dark';
  return {
    backgroundColor: dark ? (brand.shade ? alpha(brand.shade, 0.9) : 'rgba(10, 12, 22, 0.9)') : brand.parchment,
    border: `${dark ? 3 : 7}px solid ${brand.gold}`,
    borderRadius: dark ? 18 : 42,
    padding: '34px 46px',
    boxShadow: '0 20px 55px rgba(0,0,0,0.5)',
    fontFamily: uiFont(brand),
    fontWeight: 700,
    fontSize: 66,
    lineHeight: 1.13,
    color: dark ? brand.parchment : brand.ink,
    textAlign: 'center',
  };
};

export const useBrandFonts = (brand: Brand) => {
  const [handle] = useState(() => delayRender('Chargement des polices'));
  useEffect(() => {
    Promise.all([
      loadFont({ family: uiFont(brand), url: asset(brand.font), weight: '700' }),
      loadFont({ family: titleFont(brand), url: asset(brand.titleFont) }),
    ])
      .then(() => continueRender(handle))
      .catch((err) => cancelRender(err));
  }, [brand.font, brand.titleFont, handle]);
};

export const outline = (color: string, size: number) =>
  [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [0.7, 0.7],
    [-0.7, 0.7],
    [0.7, -0.7],
    [-0.7, -0.7],
  ]
    .map(([x, y]) => `${x * size}px ${y * size}px 0 ${color}`)
    .join(', ');

export const Hook: React.FC<{ text: string; brand: Brand; frames: number }> = ({ text, brand, frames }) => {
  const frame = useCurrentFrame();
  // Visible dès la première image : c'est aussi la miniature sur plusieurs réseaux.
  const pulse = interpolate(frame, [0, frames], [1, 1.04], clamp);
  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          background: brand.shade
            ? `linear-gradient(180deg, ${alpha(brand.shade, 0.82)} 0%, ${alpha(brand.shade, 0.55)} 32%, ${alpha(brand.shade, 0)} 52%)`
            : 'linear-gradient(180deg, rgba(12,6,30,0.82) 0%, rgba(12,6,30,0.55) 32%, rgba(12,6,30,0) 52%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 250,
          left: 60,
          right: 60,
          textAlign: 'center',
          fontFamily: uiFont(brand),
          fontWeight: 700,
          fontSize: 98,
          lineHeight: 1.08,
          color: '#ffffff',
          textShadow: `${outline(brand.ink, 7)}, 0 14px 30px rgba(0,0,0,0.55)`,
          transform: `scale(${pulse})`,
        }}
      >
        <Highlighted text={text} color={brand.gold} />
      </div>
    </AbsoluteFill>
  );
};

export const TextCard: React.FC<{ text: string; position: 'top' | 'bottom'; brand: Brand }> = ({
  text,
  position,
  brand,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: frame - 3, fps, config: { damping: 13, stiffness: 170, mass: 0.6 } });
  return (
    <div
      style={{
        position: 'absolute',
        left: 64,
        right: 64,
        ...(position === 'top' ? { top: 250 } : { bottom: 520 }),
        display: 'flex',
        justifyContent: 'center',
        opacity: interpolate(pop, [0, 0.4], [0, 1], clamp),
        transform: `translateY(${(1 - pop) * (position === 'top' ? -40 : 40)}px) scale(${0.9 + 0.1 * pop})`,
      }}
    >
      <div style={cardBox(brand)}>
        <Highlighted text={text} color={brand.accent} />
      </div>
    </div>
  );
};

export const EndCard: React.FC<{ card: EndCardInput; brand: Brand }> = ({ card, brand }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 12, stiffness: 140, mass: 0.7 } });
  const fade = interpolate(frame, [0, 6], [0, 1], clamp);
  const [first, ...rest] = card.lines;
  return (
    <AbsoluteFill style={{ backgroundColor: brand.shade ?? '#0c0620', opacity: fade }}>
      {card.backdrop ? (
        <Img
          src={asset(card.backdrop)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: `scale(${interpolate(frame, [0, card.frames], [1.08, 1.0], clamp)})`,
          }}
        />
      ) : (
        <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 35%, ${brand.gold}55 0%, ${brand.ink} 70%)` }} />
      )}
      <AbsoluteFill
        style={{
          background: brand.shade
            ? `linear-gradient(180deg, ${alpha(brand.shade, 0.55)} 0%, ${alpha(brand.shade, 0.78)} 55%, ${alpha(brand.shade, 0.92)} 100%)`
            : 'linear-gradient(180deg, rgba(10,5,28,0.55) 0%, rgba(10,5,28,0.78) 55%, rgba(10,5,28,0.92) 100%)',
        }}
      />
      <AbsoluteFill style={{ alignItems: 'center', paddingTop: 420 }}>
        {card.icon ? (<Img
          src={asset(card.icon)}
          style={{
            width: 400,
            height: 400,
            borderRadius: 90,
            border: `9px solid ${brand.gold}`,
            boxShadow: '0 30px 80px rgba(0,0,0,0.6)',
            transform: `scale(${0.6 + 0.4 * pop})`,
          }}
        />) : null}
        <div
          style={{
            marginTop: 70,
            fontFamily: titleFont(brand),
            fontSize: 112,
            color: brand.parchment,
            textShadow: `${outline(brand.ink, 5)}, 0 12px 30px rgba(0,0,0,0.6)`,
            textAlign: 'center',
            padding: '0 60px',
            opacity: interpolate(frame, [4, 12], [0, 1], clamp),
          }}
        >
          {card.title}
        </div>
        {first ? (
          <div
            style={{
              marginTop: 34,
              fontFamily: uiFont(brand),
              fontWeight: 700,
              fontSize: 58,
              color: '#ffffff',
              opacity: interpolate(frame, [10, 18], [0, 1], clamp),
            }}
          >
            {first}
          </div>
        ) : null}
        {rest.map((line, i) => (
          <div
            key={i}
            style={{
              marginTop: 18,
              fontFamily: uiFont(brand),
              fontWeight: 700,
              fontSize: 44,
              color: brand.gold,
              opacity: interpolate(frame, [14 + i * 4, 22 + i * 4], [0, 1], clamp),
            }}
          >
            {line}
          </div>
        ))}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
