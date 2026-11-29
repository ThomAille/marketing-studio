import React, { useEffect, useState } from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  Sequence,
  cancelRender,
  continueRender,
  delayRender,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { loadFont } from '@remotion/fonts';
import { Brand, EndCardInput, SceneInput, VideoProps, totalFrames } from './types';

const W = 1080;
const H = 1920;
const UI_FONT = 'GameUI';
const TITLE_FONT = 'GameTitle';
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// Typographie française : pas de retour à la ligne avant ? ! : ; » ni après «.
const frenchSpacing = (text: string) =>
  text.replace(/ ([?!:;»])/g, ' $1').replace(/« /g, '« ');

// « Le roi est *mort* » : les passages entre astérisques sont mis en couleur.
const Highlighted: React.FC<{ text: string; color: string }> = ({ text, color }) => (
  <>
    {frenchSpacing(text).split('*').map((part, i) =>
      i % 2 === 1 ? (
        <span key={i} style={{ color }}>
          {part}
        </span>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      ),
    )}
  </>
);

const useBrandFonts = (brand: Brand) => {
  const [handle] = useState(() => delayRender('Chargement des polices'));
  useEffect(() => {
    Promise.all([
      loadFont({ family: UI_FONT, url: staticFile(brand.font), weight: '700' }),
      loadFont({ family: TITLE_FONT, url: staticFile(brand.titleFont) }),
    ])
      .then(() => continueRender(handle))
      .catch((err) => cancelRender(err));
  }, [brand.font, brand.titleFont, handle]);
};

// Capture horizontale : image entière, centrée un peu sous le milieu (l'accroche est en haut),
// sur la même image floutée ; le zoom agrandit autour du point (x, y).
const ContainShot: React.FC<{ scene: SceneInput; animateIn: boolean }> = ({ scene, animateIn }) => {
  const frame = useCurrentFrame();
  const progress = Math.min(1, frame / Math.max(1, scene.frames));
  const zoom = Math.max(1, scene.focus.zoom) * (1 + 0.05 * progress);
  const frameW = 1000;
  const frameH = Math.min(1180, (frameW * scene.height) / scene.width);
  const baseScale = Math.max(frameW / scene.width, frameH / scene.height) * zoom;
  const w = scene.width * baseScale;
  const h = scene.height * baseScale;
  const left = Math.min(0, Math.max(frameW - w, frameW / 2 - scene.focus.x * w));
  const top = Math.min(0, Math.max(frameH - h, frameH / 2 - scene.focus.y * h));
  const enter = animateIn ? interpolate(frame, [0, 9], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) }) : 1;
  return (
    <AbsoluteFill style={{ backgroundColor: '#05040c', opacity: animateIn ? interpolate(frame, [0, 4], [0, 1], clamp) : 1 }}>
      <Img
        src={staticFile(scene.src)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(38px) brightness(0.45) saturate(1.2)', transform: 'scale(1.15)' }}
      />
      <div
        style={{
          position: 'absolute',
          left: (W - frameW) / 2,
          top: H * 0.56 - frameH / 2,
          width: frameW,
          height: frameH,
          overflow: 'hidden',
          borderRadius: 26,
          boxShadow: '0 30px 80px rgba(0,0,0,0.65), 0 0 0 2px rgba(255,255,255,0.08)',
          transform: `scale(${1 + (1 - enter) * 0.06})`,
        }}
      >
        <Img src={staticFile(scene.src)} style={{ position: 'absolute', left, top, width: w, height: h }} />
        {scene.hide.map((r, i) => (
          <div
            key={i}
            style={{
              position: 'absolute', left: left + r.x * w, top: top + r.y * h, width: r.w * w, height: r.h * h,
              borderRadius: 18, backdropFilter: 'blur(22px)', WebkitBackdropFilter: 'blur(22px)', backgroundColor: 'rgba(20,16,40,0.4)',
            }}
          />
        ))}
      </div>
    </AbsoluteFill>
  );
};

const Screenshot: React.FC<{ scene: SceneInput; animateIn: boolean }> = ({ scene, animateIn }) => {
  const frame = useCurrentFrame();
  if (scene.focus.fit === 'contain') return <ContainShot scene={scene} animateIn={animateIn} />;
  const progress = Math.min(1, frame / Math.max(1, scene.frames));
  const zoom = scene.focus.zoom * (1 + 0.06 * progress);
  const scale = Math.max(W / scene.width, H / scene.height) * zoom;
  const w = scene.width * scale;
  const h = scene.height * scale;
  const left = Math.min(0, Math.max(W - w, W / 2 - scene.focus.x * w));
  const top = Math.min(0, Math.max(H - h, H / 2 - scene.focus.y * h));
  const enter = animateIn
    ? interpolate(frame, [0, 9], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) })
    : 1;
  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#120a24',
        opacity: animateIn ? interpolate(frame, [0, 4], [0, 1], clamp) : 1,
        transform: `scale(${1 + (1 - enter) * 0.09})`,
      }}
    >
      <Img
        src={staticFile(scene.src)}
        style={{ position: 'absolute', left, top, width: w, height: h }}
      />
      {scene.hide.map((r, i) => (
        <div
          key={i}
          style={{
            position: 'absolute',
            left: left + r.x * w,
            top: top + r.y * h,
            width: r.w * w,
            height: r.h * h,
            borderRadius: 34,
            backdropFilter: 'blur(26px)',
            WebkitBackdropFilter: 'blur(26px)',
            backgroundColor: 'rgba(248, 235, 200, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: UI_FONT,
            fontWeight: 700,
            fontSize: 90,
            color: 'rgba(43, 23, 69, 0.75)',
          }}
        >
          ?
        </div>
      ))}
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(8,4,20,0.45) 100%)',
        }}
      />
    </AbsoluteFill>
  );
};

const outline = (color: string, size: number) =>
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

const Hook: React.FC<{ text: string; brand: Brand; frames: number }> = ({ text, brand, frames }) => {
  const frame = useCurrentFrame();
  // Visible dès la première image : c'est aussi la miniature sur plusieurs réseaux.
  const pulse = interpolate(frame, [0, frames], [1, 1.04], clamp);
  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          background:
            'linear-gradient(180deg, rgba(12,6,30,0.82) 0%, rgba(12,6,30,0.55) 32%, rgba(12,6,30,0) 52%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 250,
          left: 60,
          right: 60,
          textAlign: 'center',
          fontFamily: UI_FONT,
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

const TextCard: React.FC<{ text: string; position: 'top' | 'bottom'; brand: Brand }> = ({
  text,
  position,
  brand,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const dark = brand.cardStyle === 'dark';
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
      <div
        style={{
          backgroundColor: dark ? 'rgba(10, 12, 22, 0.9)' : brand.parchment,
          border: `${dark ? 3 : 7}px solid ${brand.gold}`,
          borderRadius: dark ? 18 : 42,
          padding: '34px 46px',
          boxShadow: '0 20px 55px rgba(0,0,0,0.5)',
          fontFamily: UI_FONT,
          fontWeight: 700,
          fontSize: 66,
          lineHeight: 1.13,
          color: dark ? '#f3efe6' : brand.ink,
          textAlign: 'center',
        }}
      >
        <Highlighted text={text} color={brand.accent} />
      </div>
    </div>
  );
};

const EndCard: React.FC<{ card: EndCardInput; brand: Brand }> = ({ card, brand }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 12, stiffness: 140, mass: 0.7 } });
  const fade = interpolate(frame, [0, 6], [0, 1], clamp);
  const [first, ...rest] = card.lines;
  return (
    <AbsoluteFill style={{ backgroundColor: '#0c0620', opacity: fade }}>
      {card.backdrop ? (
        <Img
          src={staticFile(card.backdrop)}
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
          background:
            'linear-gradient(180deg, rgba(10,5,28,0.55) 0%, rgba(10,5,28,0.78) 55%, rgba(10,5,28,0.92) 100%)',
        }}
      />
      <AbsoluteFill style={{ alignItems: 'center', paddingTop: 420 }}>
        {card.icon ? (<Img
          src={staticFile(card.icon)}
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
            fontFamily: TITLE_FONT,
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
              fontFamily: UI_FONT,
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
              fontFamily: UI_FONT,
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

export const ShortVideo: React.FC<VideoProps> = (props) => {
  useBrandFonts(props.brand);
  const total = totalFrames(props);
  let from = 0;
  const sequences = props.scenes.map((scene, i) => {
    const start = from;
    from += scene.frames;
    return (
      <Sequence key={i} from={start} durationInFrames={scene.frames}>
        <Screenshot scene={scene} animateIn={i > 0} />
        {i === 0 ? (
          <Hook text={props.hook} brand={props.brand} frames={scene.frames} />
        ) : scene.text ? (
          <TextCard text={scene.text} position={scene.position} brand={props.brand} />
        ) : null}
      </Sequence>
    );
  });
  return (
    <AbsoluteFill style={{ backgroundColor: '#120a24' }}>
      {sequences}
      <Sequence from={from} durationInFrames={props.endCard.frames}>
        <EndCard card={props.endCard} brand={props.brand} />
      </Sequence>
      {props.music ? (
        <Audio
          src={staticFile(props.music)}
          volume={(f) => interpolate(f, [0, 12, total - 24, total], [0, 0.55, 0.55, 0], clamp)}
        />
      ) : null}
    </AbsoluteFill>
  );
};
