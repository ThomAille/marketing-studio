import React from 'react';
import { AbsoluteFill, Audio, Sequence, interpolate } from 'remotion';
import { EndCard, Hook, TextCard, useBrandFonts } from './parts';
import { asset, clamp } from './shared';
import { Screenshot } from './Shot';
import { Fuse, ListCard, NativeHook, StepCard, Steps, Subtitle, WIPE, Wipe } from './templates';
import { SceneInput, Template, VOICE_LEAD, VideoProps, totalFrames } from './types';

/** Volume de la musique : elle baisse sous la voix off. */
const MUSIC = 0.55;
const UNDER_VOICE = 0.3;

/** Le texte d'une scène (après la première), selon le modèle. */
const SceneText: React.FC<{ template: Template; scene: SceneInput; text: string; n: number; brand: VideoProps['brand'] }> = ({ template, scene, text, n, brand }) => {
  if (template === 'liste') return <ListCard text={text} position={scene.position} brand={brand} n={n} />;
  if (template === 'tuto') return <StepCard text={text} position={scene.position} brand={brand} n={n} />;
  if (template === 'recit') return <Subtitle text={text} position={scene.position} brand={brand} frames={scene.frames} voiceFrames={scene.voice?.frames} />;
  if (template === 'avant-apres') {
    return (
      <Sequence from={WIPE - 4} layout="none">
        <TextCard text={text} position={scene.position} brand={brand} />
      </Sequence>
    );
  }
  return <TextCard text={text} position={scene.position} brand={brand} />;
};

export const ShortVideo: React.FC<VideoProps> = (props) => {
  useBrandFonts(props.brand);
  const total = totalFrames(props);
  const template = props.template ?? 'classique';
  let from = 0;
  // Moments où la voix parle : la musique baisse.
  const spoken: [number, number][] = [];
  const sequences = props.scenes.map((scene, i) => {
    const start = from;
    from += scene.frames;
    if (scene.voice) spoken.push([start + VOICE_LEAD, Math.min(from, start + VOICE_LEAD + scene.voice.frames)]);
    return (
      <Sequence key={i} from={start} durationInFrames={scene.frames}>
        {template === 'avant-apres' && i > 0 ? (
          <Wipe prev={props.scenes[i - 1]} scene={scene} brand={props.brand} />
        ) : (
          <Screenshot scene={scene} animateIn={i > 0} brand={props.brand} />
        )}
        {i === 0 ? (
          template === 'recit' ? (
            <NativeHook text={props.hook} brand={props.brand} />
          ) : (
            <Hook text={props.hook} brand={props.brand} frames={scene.frames} />
          )
        ) : scene.text ? (
          <SceneText template={template} scene={scene} text={scene.text} n={i} brand={props.brand} />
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
        <EndCard card={props.endCard} brand={props.brand} />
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
