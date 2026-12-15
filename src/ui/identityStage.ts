import type { VideoProps } from '../video/types';
import type { Preview } from './atelierApi';
import { montageOf, mountPlayer, playerProps, type PlayerHandle } from './atelierPlayer';
import { paint } from './atelierState';
import { esc } from './format';
import { momentsView, type Charter, type Look } from './identityView';

/**
 * La vidéo d'exemple de l'aperçu en direct d'Identité : elle suit les couleurs en cours de réglage (celles des
 * vidéos quand elles ont les leurs), et ses repères (accroche, carte, fin) la font sauter au bon moment.
 */

const P = { player: null as PlayerHandle | null, key: '', playing: false, moment: 'hook' as string };
const src = {
  preview: () => null as Preview | null,
  error: () => null as string | null,
  look: () => null as Look | null,
  charter: () => null as Charter | null,
};

const $ = (sel: string) => document.querySelector<HTMLElement>(sel);

export const initStage = (s: typeof src) => Object.assign(src, s);

/** Les props de l'aperçu, avec les couleurs en cours de réglage. */
export function previewProps(pv: Preview): VideoProps {
  const p = playerProps(pv);
  const look = src.look()!;
  const l = look.video ?? look;
  p.brand = { ...p.brand, gold: l.gold, accent: l.accent, ink: l.ink, parchment: l.parchment, cardStyle: look.cardStyle };
  if (l.shade) p.brand.shade = l.shade;
  else delete p.brand.shade;
  const c = src.charter();
  if (c) p.endCard = { ...p.endCard, title: c.endTitle.trim() || p.endCard.title, lines: c.endLines };
  return p;
}

const sceneStart = (pv: Preview, i: number) => pv.scenes.slice(0, i).reduce((a, b) => a + b, 0);
const momentFrame = (pv: Preview, id: string) => (id === 'top' ? sceneStart(pv, 1) + 24 : id === 'end' ? sceneStart(pv, pv.scenes.length) + 50 : 12);
const momentAt = (pv: Preview, frame: number) => (frame >= sceneStart(pv, pv.scenes.length) ? 'end' : frame >= sceneStart(pv, 1) ? 'top' : 'hook');

export function destroyPlayer() {
  P.player?.destroy();
  Object.assign(P, { player: null, key: '', playing: false });
}

/** Un autre projet : le lecteur s'arrête et repart de l'accroche. */
export function resetStage() {
  destroyPlayer();
  P.moment = 'hook';
}

export const renderMoments = () => paint($('#identity-moments'), src.preview() ? momentsView(P.playing, P.moment) : '');

export function renderStage() {
  const el = $('#identity-player');
  const pv = src.preview();
  const message = $('#identity-message');
  if (!el) return;
  if (!pv || !src.look()) {
    destroyPlayer();
    const error = src.error();
    paint(message, `<p>${error ? `Aperçu impossible : ${esc(error)}` : 'Chargement…'}</p>`);
    return;
  }
  let montage;
  try {
    montage = montageOf(pv);
  } catch (e) {
    destroyPlayer();
    paint(message, `<p>Aperçu impossible : ${esc(String(e))}</p>`);
    return;
  }
  paint(message, '');
  const props = previewProps(pv);
  const key = JSON.stringify(props) + pv.frames + (pv.montage?.signature ?? '');
  if (!P.player) {
    P.player = mountPlayer(el, props, pv.frames, pv.fps, {
      frame: (f) => {
        const m = momentAt(pv, f);
        if (m !== P.moment) {
          P.moment = m;
          renderMoments();
        }
      },
      state: (playing) => {
        P.playing = playing;
        renderMoments();
      },
      error: (msg) => paint($('#identity-message'), `<p>Aperçu impossible : ${esc(msg)}</p>`),
    }, montage);
  } else if (key !== P.key) {
    P.player.update(props, pv.frames, montage);
  }
  P.key = key;
}

/** Lecture, pause et repères ; vrai s'il a été traité. */
export function onStageClick(t: HTMLElement): boolean {
  if (t.closest('[data-identity-play]')) return P.player?.toggle(), true;
  const moment = t.closest<HTMLElement>('[data-moment]')?.dataset.moment;
  const pv = src.preview();
  if (!moment || !pv) return false;
  P.player?.pause();
  P.moment = moment;
  P.player?.seek(momentFrame(pv, moment));
  renderMoments();
  return true;
}
