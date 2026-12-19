import React from 'react';
import { AbsoluteFill, Audio, Img, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { EndCard, Hook, TextCard, useBrandFonts } from './parts';
import { ScreenBack, ScreenEls, type Texts } from './free';
import { asset, clamp } from './shared';
import { Screenshot } from './Shot';
import { Fuse, ListCard, NativeHook, StepCard, Steps, Subtitle, WIPE, Wipe } from './templates';
import { EndCardInput, SceneInput, StyleLook, StyleScreen, Template, VOICE_LEAD, VideoProps, totalFrames, transitionOf } from './types';

/** Volume de la musique : elle baisse sous la voix off. */
const MUSIC = 0.55;
const UNDER_VOICE = 0.3;

/** Le texte d'une scène (après la première), selon le modèle. */
const SceneText: React.FC<{ template: Template; scene: SceneInput; text: string; n: number; brand: VideoProps['brand'] }> = ({ template, scene, text, n, brand }) => {
  if (template === 'liste') return <ListCard text={text} position={scene.position} brand={brand} n={n} />;
  if (template === 'tuto') return <StepCard text={text} position={scene.position} brand={brand} n={n} />;
  if (template === 'recit') return <Subtitle text={text} position={scene.position} brand={brand} frames={scene.frames} voiceFrames={scene.voice?.frames} />;
  return <TextCard text={text} position={scene.position} brand={brand} />;
};

/** Le visuel d'une scène, et comment il arrive après le précédent. */
const SceneVisual: React.FC<{ props: VideoProps; i: number }> = ({ props, i }) => {
  const scene = props.scenes[i];
  const how = transitionOf(props, i);
  if (how === 'volet') return <Wipe prev={props.scenes[i - 1]} scene={scene} brand={props.brand} />;
  return <Screenshot scene={scene} animateIn={how === 'fondu'} brand={props.brand} />;
};

/** L'écran de fin d'un style : sa couleur, sinon l'image de fond de l'écran de fin (ou le fond sombre). */
const StyledEnd: React.FC<{ card: EndCardInput; screen: StyleScreen; look: StyleLook; texts: Texts; brand: VideoProps['brand'] }> = ({ card, screen, look, texts, brand }) => {
  const frame = useCurrentFrame();
  const fade = interpolate(frame, [0, 6], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: look.colors.sombre ?? '#0c0620', opacity: fade }}>
      {!screen.background && card.backdrop ? (
        <Img src={asset(card.backdrop)} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${interpolate(frame, [0, card.frames], [1.08, 1.0], clamp)})` }} />
      ) : null}
      <ScreenBack screen={screen} look={look} />
      <ScreenEls screen={screen} kind="end" texts={texts} look={look} brand={brand} />
    </AbsoluteFill>
  );
};

export const ShortVideo: React.FC<VideoProps> = (props) => {
  useBrandFonts(props.brand);
  const total = totalFrames(props);
  const template = props.template ?? 'classique';
  // Un style vidéo remplace les textes du modèle par ses éléments (video_style.rs).
  const style = props.style && props.look ? { ...props.style, look: props.look } : null;
  const texts = (scene: SceneInput | null, n: number): Texts => ({ hook: props.hook, scene: scene?.text ?? null, n, endTitle: props.endCard.title, endLines: props.endCard.lines });
  let from = 0;
  // Moments où la voix parle : la musique baisse.
  const spoken: [number, number][] = [];
  const sequences = props.scenes.map((scene, i) => {
    const start = from;
    from += scene.frames;
    if (scene.voice) spoken.push([start + VOICE_LEAD, Math.min(from, start + VOICE_LEAD + scene.voice.frames)]);
    return (
      <Sequence key={i} from={start} durationInFrames={scene.frames}>
        <SceneVisual props={props} i={i} />
        {style ? (
          (() => {
            const screen = i === 0 ? style.hook : style.only[String(i)] ?? style.scene;
            return (
              <>
                <ScreenBack screen={screen} look={style.look} />
                <ScreenEls screen={screen} kind={i === 0 ? 'hook' : 'scene'} texts={texts(scene, i)} look={style.look} brand={props.brand} />
              </>
            );
          })()
        ) : i === 0 ? (
          template === 'recit' ? (
            <NativeHook text={props.hook} brand={props.brand} />
          ) : (
            <Hook text={props.hook} brand={props.brand} frames={scene.frames} />
          )
        ) : scene.text ? (
          // Derrière un volet, le texte attend que la scène soit presque entière.
          transitionOf(props, i) === 'volet' ? (
            <Sequence from={WIPE - 4} layout="none">
              <SceneText template={template} scene={scene} text={scene.text} n={i} brand={props.brand} />
            </Sequence>
          ) : (
            <SceneText template={template} scene={scene} text={scene.text} n={i} brand={props.brand} />
          )
        ) : null}
        {scene.voice ? (
          <Sequence from={VOICE_LEAD} layout="none">
            <Audio src={asset(scene.voice.src)} />
          </Sequence>
        ) : null}
      </Sequence>
    );
  });
  return (
    <AbsoluteFill style={{ backgroundColor: props.brand.shade ?? '#120a24' }}>
      {sequences}
      {template === 'tuto' ? (
        <Sequence from={0} durationInFrames={from}>
          <Steps scenes={props.scenes} brand={props.brand} />
        </Sequence>
      ) : null}
      {template === 'defi' ? (
        <Sequence from={0} durationInFrames={from}>
          <Fuse frames={from} brand={props.brand} />
        </Sequence>
      ) : null}
      <Sequence from={from} durationInFrames={props.endCard.frames}>
        {style ? (
          <StyledEnd card={props.endCard} screen={style.end} look={style.look} texts={texts(null, 0)} brand={props.brand} />
        ) : (
          <EndCard card={props.endCard} brand={props.brand} />
        )}
      </Sequence>
      {props.music ? (
        <Audio
          src={asset(props.music)}
          volume={(f) => {
            const base = interpolate(f, [0, 12, total - 24, total], [0, MUSIC, MUSIC, 0], clamp);
            const duck = Math.max(0, ...spoken.map(([a, b]) => interpolate(f, [a - 6, a, b, b + 8], [0, 1, 1, 0], clamp)));
            return base * (1 - (1 - UNDER_VOICE) * duck);
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};

/** La couverture dessinée du Reel (video_style.rs) : ses éléments sur le fond sombre, l'image de la scène 1 par défaut. */
export const CoverStill: React.FC<VideoProps> = (props) => {
  useBrandFonts(props.brand);
  const c = props.cover;
  const look = props.look;
  if (!c || c.kind !== 'dessin' || !look) return <AbsoluteFill style={{ backgroundColor: props.brand.shade ?? '#120a24' }} />;
  const first = props.scenes[0];
  const src = first ? (first.video ? first.video.poster : first.src) : null;
  const sceneImage = src ? { src, focus: [Math.round(first.focus.x * 100), Math.round(first.focus.y * 100)] as [number, number] } : null;
  return (
    <AbsoluteFill style={{ backgroundColor: look.colors.sombre ?? '#120a24' }}>
      <ScreenEls
        screen={{ elements: c.elements }}
        kind="cover"
        texts={{ hook: props.hook, scene: null, n: 0, endTitle: props.endCard.title, endLines: props.endCard.lines }}
        look={look}
        brand={props.brand}
        sceneImage={sceneImage}
      />
    </AbsoluteFill>
  );
};
