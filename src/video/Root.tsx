import React from 'react';
import { CalculateMetadataFunction, Composition } from 'remotion';
import { withBlocks } from './blocks';
import { CoverStill, ShortVideo } from './ShortVideo';
import { VideoProps, totalFrames } from './types';

// Exemple pour `npm run video:studio` (après une première synchronisation des assets).
const sample: VideoProps = {
  hook: 'Le roi est mort. *Un seul* suspect ment.',
  scenes: [
    { src: 'qui-a-tue-le-roi/img/jeu.jpg', width: 1320, height: 2868, focus: { x: 0.5, y: 0.5, zoom: 1.2 }, hide: [], text: null, position: 'top', frames: 78 },
    { src: 'qui-a-tue-le-roi/img/carnet.jpg', width: 1320, height: 2868, focus: { x: 0.5, y: 0.57, zoom: 1.1 }, hide: [], text: "Chacun raconte ce qu'il a entendu…", position: 'top', frames: 96 },
    { src: 'qui-a-tue-le-roi/img/accusation.jpg', width: 1320, height: 2868, focus: { x: 0.5, y: 0.72, zoom: 1.15 }, hide: [], text: 'Alors… *qui ment ?*', position: 'top', frames: 72 },
  ],
  endCard: {
    icon: 'qui-a-tue-le-roi/img/icone.png',
    backdrop: 'qui-a-tue-le-roi/img/fond-trone.jpg',
    title: 'Qui a tué le Roi ?',
    lines: ['Gratuit sur iPhone et iPad', 'Bientôt sur Android'],
    frames: 81,
  },
  brand: {
    ink: '#2b1745',
    accent: '#b3122e',
    parchment: '#f8ebc8',
    gold: '#e3a83a',
    font: 'qui-a-tue-le-roi/fonts/Fredoka-Bold.ttf',
    titleFont: 'qui-a-tue-le-roi/fonts/NewRocker-Regular.ttf',
  },
  music: null,
};

const calculateMetadata: CalculateMetadataFunction<VideoProps> = ({ props }) => ({
  durationInFrames: totalFrames(props),
});

/** La composition des vidéos, avec le montage de l'app ou celui d'un projet (montage-entry.tsx). */
export const makeRoot = (component: React.FC<VideoProps>): React.FC => {
  const Root: React.FC = () => (
    <>
      <Composition
        id="ShortVideo"
        component={withBlocks(component)}
        width={1080}
        height={1920}
        fps={30}
        durationInFrames={totalFrames(sample)}
        defaultProps={sample}
        calculateMetadata={calculateMetadata}
      />
      {/* La couverture dessinée du Reel, toujours celle de l'app (video_style.rs). */}
      <Composition id="Cover" component={CoverStill} width={1080} height={1920} fps={30} durationInFrames={1} defaultProps={sample} />
    </>
  );
  return Root;
};

export const Root = makeRoot(ShortVideo);
