import { Player, type PlayerRef } from '@remotion/player';
import { convertFileSrc } from '@tauri-apps/api/core';
import React, { createRef } from 'react';
import * as ReactAll from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { createRoot } from 'react-dom/client';
import * as remotion from 'remotion';
import * as kit from '../video/kit';
import { withBlocks } from '../video/blocks';
import { CoverStill, ShortVideo } from '../video/ShortVideo';

/** La couverture dessinée du Reel, jouée dans le même lecteur que la vidéo (une seule image). */
export const coverComponent: React.FC<VideoProps> = CoverStill;
import type { VideoProps } from '../video/types';
import type { Preview } from './atelierApi';

/**
 * Le lecteur de l'Atelier : la composition Remotion jouée directement dans l'app, sans rendu mp4.
 * Le reste de l'interface est en TypeScript sans React : ce module monte React pour le seul lecteur.
 */

type Montage = React.FC<VideoProps>;

// Ce qu'un montage de projet importe, compilé par scripts/build-montage.mjs : les modules de l'app.
(globalThis as Record<string, unknown>).__studioModules = { react: ReactAll, 'react/jsx-runtime': jsxRuntime, remotion, '@studio/video': kit };

const compiled = new Map<string, Montage>();

/** Le composant de la vidéo : le montage du projet (config/games/<projet>/montages/), sinon celui de l'app. */
export function montageOf(pv: Preview): Montage {
  const m = pv.montage;
  if (!m) return withBlocks(ShortVideo);
  const key = `${m.name}:${m.signature}`;
  let c = compiled.get(key);
  if (!c) {
    const mod = new Function(`${m.code}\nreturn __montage;`)() as { default?: unknown } | undefined;
    if (typeof mod?.default !== 'function') throw new Error(`le montage « ${m.name} » n’exporte pas de composant par défaut`);
    // Par-dessus, les blocs de texte des scènes : un montage de projet n'a rien à faire pour les avoir.
    c = withBlocks(mod.default as Montage);
    compiled.set(key, c);
  }
  return c;
}

const assetUrl = (pv: Preview, rel: string | null) => (rel ? convertFileSrc(`${pv.assetsDir}/${rel}`) : null);

/** Les props de la composition, avec des adresses que la fenêtre de l'app sait lire. */
export function playerProps(pv: Preview): VideoProps {
  const p = structuredClone(pv.props);
  p.scenes = p.scenes.map((s) => ({
    ...s,
    src: assetUrl(pv, s.src)!,
    ...(s.video ? { video: { ...s.video, poster: assetUrl(pv, s.video.poster) } } : {}),
    ...(s.voice ? { voice: { ...s.voice, src: assetUrl(pv, s.voice.src)! } } : {}),
  }));
  p.endCard = { ...p.endCard, icon: assetUrl(pv, p.endCard.icon), backdrop: assetUrl(pv, p.endCard.backdrop) };
  p.brand = { ...p.brand, font: assetUrl(pv, p.brand.font)!, titleFont: assetUrl(pv, p.brand.titleFont)! };
  p.music = assetUrl(pv, p.music);
  // Les images que les éléments d'un style désignent (le logo, un visuel de la médiathèque).
  if (p.look) p.look = { ...p.look, images: Object.fromEntries(Object.entries(p.look.images).map(([k, v]) => [k, assetUrl(pv, v)!])) };
  return p;
}

export type PlayerHandle = {
  update(props: VideoProps, frames: number, montage?: Montage): void;
  seek(frame: number): void;
  toggle(): void;
  pause(): void;
  playing(): boolean;
  frame(): number;
  destroy(): void;
};

type Listeners = { frame: (f: number) => void; state: (playing: boolean) => void; error: (message: string) => void };

const Failed: React.FC<{ error: Error }> = ({ error }) => (
  <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 24, color: '#f6d5d5', background: '#1b0f14', font: '13px system-ui', textAlign: 'center' }}>
    Aperçu impossible : {error.message}
  </div>
);

export function mountPlayer(el: HTMLElement, props: VideoProps, frames: number, fps: number, on: Listeners, montage: Montage = ShortVideo): PlayerHandle {
  const root = createRoot(el);
  const ref = createRef<PlayerRef>();
  let current = { props, frames: Math.max(1, frames), montage };
  let attached: PlayerRef | null = null;
  let lastFrame = 0;

  const attach = () => {
    const p = ref.current;
    if (!p || p === attached) return;
    attached = p;
    p.addEventListener('frameupdate', (e) => {
      lastFrame = e.detail.frame;
      on.frame(lastFrame);
    });
    p.addEventListener('seeked', (e) => {
      lastFrame = e.detail.frame;
      on.frame(lastFrame);
    });
    p.addEventListener('play', () => on.state(true));
    p.addEventListener('pause', () => on.state(false));
    p.addEventListener('ended', () => on.state(false));
    p.addEventListener('error', (e) => on.error(e.detail.error.message));
  };

  const draw = () => {
    root.render(
      <Player
        ref={ref}
        component={current.montage}
        inputProps={current.props}
        durationInFrames={current.frames}
        fps={fps}
        compositionWidth={1080}
        compositionHeight={1920}
        style={{ width: '100%', height: '100%' }}
        controls={false}
        clickToPlay={false}
        doubleClickToFullscreen={false}
        spaceKeyToPlayOrPause={false}
        errorFallback={({ error }: { error: Error }) => <Failed error={error} />}
        acknowledgeRemotionLicense
      />,
    );
    // Le lecteur n'existe qu'après le rendu de React.
    requestAnimationFrame(() => requestAnimationFrame(attach));
  };
  draw();

  return {
    update(props, frames, montage = current.montage) {
      const keep = Math.min(lastFrame, Math.max(0, frames - 1));
      current = { props, frames: Math.max(1, frames), montage };
      draw();
      requestAnimationFrame(() => requestAnimationFrame(() => ref.current?.seekTo(keep)));
    },
    seek(frame) {
      ref.current?.seekTo(Math.max(0, Math.min(current.frames - 1, Math.round(frame))));
    },
    toggle() {
      const p = ref.current;
      if (!p) return;
      if (!p.isPlaying() && lastFrame >= current.frames - 1) p.seekTo(0);
      p.toggle();
    },
    pause() {
      ref.current?.pause();
    },
    playing: () => ref.current?.isPlaying() ?? false,
    frame: () => lastFrame,
    destroy() {
      root.unmount();
    },
  };
}
