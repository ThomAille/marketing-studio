import React from 'react';
import { AbsoluteFill, Easing, Img, OffthreadVideo, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { H, W, alpha, asset, clamp, uiFont } from './shared';
import type { Brand, SceneInput } from './types';

/** Le visuel d'une scène, cadré pour la vidéo verticale : une image, ou le passage d'un clip. */

/** L'image ou le clip, à la place et à la taille données. Un clip joue à partir de son début choisi. */
const Visual: React.FC<{ scene: SceneInput; style: React.CSSProperties }> = ({ scene, style }) => {
  const { fps } = useVideoConfig();
  if (!scene.video) return <Img src={asset(scene.src)} style={style} />;
  return (
    <OffthreadVideo
      src={asset(scene.src)}
      trimBefore={Math.round(scene.video.start * fps)}
      playbackRate={scene.video.speed ?? 1}
      muted={scene.video.muted}
      volume={0.9}
      style={{ ...style, objectFit: 'fill' }}
    />
  );
};

/** Le fond flouté : l'image elle-même, ou l'affiche du clip. */
const backdrop = (scene: SceneInput) => (scene.video ? scene.video.poster : scene.src);

// Capture horizontale : image entière, centrée un peu sous le milieu (l'accroche est en haut),
// sur la même image floutée ; le zoom agrandit autour du point (x, y).
const ContainShot: React.FC<{ scene: SceneInput; animateIn: boolean; brand: Brand }> = ({ scene, animateIn, brand }) => {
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
    <AbsoluteFill style={{ backgroundColor: brand.shade ?? '#05040c', opacity: animateIn ? interpolate(frame, [0, 4], [0, 1], clamp) : 1 }}>
      {backdrop(scene) ? (
        <Img
          src={asset(backdrop(scene)!)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(38px) brightness(0.45) saturate(1.2)', transform: 'scale(1.15)' }}
        />
      ) : null}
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
        <Visual scene={scene} style={{ position: 'absolute', left, top, width: w, height: h }} />
        {scene.hide.map((r, i) => (
          <div
            key={i}
            style={{
              position: 'absolute', left: left + r.x * w, top: top + r.y * h, width: r.w * w, height: r.h * h,
              borderRadius: 18, backdropFilter: 'blur(22px)', WebkitBackdropFilter: 'blur(22px)', backgroundColor: brand.shade ? alpha(brand.shade, 0.4) : 'rgba(20,16,40,0.4)',
            }}
          />
        ))}
      </div>
    </AbsoluteFill>
  );
};

export const Screenshot: React.FC<{ scene: SceneInput; animateIn: boolean; brand: Brand }> = ({ scene, animateIn, brand }) => {
  const frame = useCurrentFrame();
  if (scene.focus.fit === 'contain') return <ContainShot scene={scene} animateIn={animateIn} brand={brand} />;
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
        backgroundColor: brand.shade ?? '#120a24',
        opacity: animateIn ? interpolate(frame, [0, 4], [0, 1], clamp) : 1,
        transform: `scale(${1 + (1 - enter) * 0.09})`,
      }}
    >
      <Visual scene={scene} style={{ position: 'absolute', left, top, width: w, height: h }} />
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
            backgroundColor: alpha(brand.parchment, 0.55),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: uiFont(brand),
            fontWeight: 700,
            fontSize: 90,
            color: alpha(brand.ink, 0.75),
          }}
        >
          ?
        </div>
      ))}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, ${brand.shade ? alpha(brand.shade, 0.45) : 'rgba(8,4,20,0.45)'} 100%)`,
        }}
      />
    </AbsoluteFill>
  );
};
