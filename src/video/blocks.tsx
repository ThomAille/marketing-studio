import React from 'react';
import { AbsoluteFill, Sequence } from 'remotion';
import { ScreenEls } from './free';
import { useBrandFonts } from './parts';
import type { VideoProps } from './types';

/**
 * Les blocs de texte qu'une scène a en plus de son texte (scene.blocks), posés par-dessus le montage, quel qu'il
 * soit : celui de l'app, un modèle, ou celui d'un projet, qui n'a rien à faire pour les avoir. Le même composant
 * sert au rendu (Root.tsx) et à l'aperçu de l'Atelier (atelierPlayer.tsx).
 */

const Blocks: React.FC<VideoProps> = (props) => {
  useBrandFonts(props.brand);
  const { look, scenes, brand } = props;
  if (!look) return null;
  let from = 0;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {scenes.map((scene, i) => {
        const start = from;
        from += scene.frames;
        if (!scene.blocks?.length) return null;
        return (
          <Sequence key={i} from={start} durationInFrames={scene.frames}>
            <AbsoluteFill data-vblocks={i}>
              <ScreenEls
                screen={{ elements: scene.blocks }}
                kind="scene"
                texts={{ hook: props.hook, scene: scene.text, n: i, endTitle: props.endCard.title, endLines: props.endCard.lines }}
                look={look}
                brand={brand}
              />
            </AbsoluteFill>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

type Montage = React.FC<VideoProps>;
const wrapped = new WeakMap<Montage, Montage>();

/** Un montage avec les blocs de texte de ses scènes par-dessus. Toujours le même composant pour un même montage. */
export function withBlocks(Component: Montage): Montage {
  let w = wrapped.get(Component);
  if (!w) {
    w = (props) => (
      <>
        <Component {...props} />
        {props.scenes.some((s) => s.blocks?.length) ? <Blocks {...props} /> : null}
      </>
    );
    wrapped.set(Component, w);
  }
  return w;
}
