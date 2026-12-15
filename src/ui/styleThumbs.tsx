import { Thumbnail } from '@remotion/player';

import { createRoot, type Root } from 'react-dom/client';
import { ShortVideo } from '../video/ShortVideo';
import type { VideoProps } from '../video/types';

/**
 * Les miniatures des styles vidéo (les modèles de vidéo d'Identité) : la vidéo d'exemple du projet dessinée avec chaque
 * style, à un moment de chaque écran, par le même composant que l'aperçu et le rendu.
 */

const roots = new Map<HTMLElement, Root>();

/** Dessine chaque miniature `[data-vthumb]` du conteneur ; `props(key)` donne ses props et l'image à montrer. */
export function mountThumbs(container: HTMLElement, props: (key: string) => { props: VideoProps; frame: number; frames: number } | null) {
  for (const [el, root] of roots) {
    if (!el.isConnected) {
      root.unmount();
      roots.delete(el);
    }
  }
  container.querySelectorAll<HTMLElement>('[data-vthumb]').forEach((el) => {
    const p = props(el.dataset.vthumb ?? '');
    if (!p) return;
    const key = JSON.stringify(p);
    if (el.dataset.drawn === key) return;
    el.dataset.drawn = key;
    let root = roots.get(el);
    if (!root) {
      root = createRoot(el);
      roots.set(el, root);
    }
    root.render(
      <Thumbnail
        component={ShortVideo}
        inputProps={p.props}
        compositionWidth={1080}
        compositionHeight={1920}
        frameToDisplay={p.frame}
        durationInFrames={Math.max(1, p.frames)}
        fps={30}
        style={{ width: '100%', height: '100%' }}
      />,
    );
  });
}
