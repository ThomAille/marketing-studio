import { invoke } from '@tauri-apps/api/core';
import { $, A, fail, hooks, projectId } from './atelierState';
import { currentProject } from './state';

/** La fiche d'un clip dans l'Atelier : revoir un passage, le choisir, l'ajuster à l'instant du lecteur. */

const clipApi = {
  setMoment: (gameId: string, imageId: string, name: string | null, start: number, end: number) =>
    invoke<string>('media_set_moment', { gameId, imageId, name, start, end }),
  removeMoment: (gameId: string, imageId: string, name: string) => invoke<void>('media_remove_moment', { gameId, imageId, name }),
};

const player = () => $<HTMLVideoElement>('[data-clip-player]');
const clip = () => currentProject()?.media.find((m) => m.id === A.sheet)?.video ?? null;
const tenth = (s: number) => Math.round(s * 10) / 10;

let stopAt: (() => void) | null = null;

/** Joue un passage dans la fiche et s'arrête à sa fin. */
function playMoment(start: number, end: number) {
  const v = player();
  if (!v) return;
  if (stopAt) v.removeEventListener('timeupdate', stopAt);
  const stop = () => {
    if (v.currentTime < end) return;
    v.pause();
    v.removeEventListener('timeupdate', stop);
  };
  stopAt = stop;
  v.currentTime = start;
  v.addEventListener('timeupdate', stop);
  void v.play().catch(() => {});
}

/** Enregistre un passage ; le lecteur, redessiné, reprend au même instant. */
async function store(name: string | null, start: number, end: number) {
  const image = A.sheet;
  if (!image) return;
  const at = player()?.currentTime ?? 0;
  try {
    A.moment = await clipApi.setMoment(projectId(), image, name, tenth(start), tenth(end));
    await hooks.refresh();
  } catch (e) {
    fail(e);
  }
  hooks.render();
  const v = player();
  if (v) v.currentTime = at;
}

/** Les clics de la fiche d'un clip ; false si le clic n'est pas pour elle. */
export function onClipClick(t: HTMLElement, data: (sel: string) => string | null): boolean {
  const c = clip();
  const chosen = data('data-sheet-moment');
  if (chosen) {
    A.moment = chosen;
    hooks.render();
    const m = c?.moments.find((x) => x.name === chosen);
    if (m) playMoment(m.start, m.end);
    return true;
  }
  const set = data('data-moment-set');
  if (set) {
    const [name, edge] = set.split('|');
    const m = c?.moments.find((x) => x.name === name);
    const v = player();
    if (!c || !m || !v) return true;
    const at = v.currentTime;
    // Un début après la fin pousse la fin ; une fin avant le début est refusée par l'app.
    const [start, end] = edge === 'start' ? [at, Math.min(c.duration, Math.max(m.end, at + 1.2))] : [m.start, at];
    void store(name, start, Math.min(end, start + 10));
    return true;
  }
  if (t.closest('[data-moment-add]')) {
    if (!c) return true;
    const start = Math.max(0, Math.min(player()?.currentTime ?? 0, c.duration - 1.2));
    void store(null, start, Math.min(c.duration, start + 3));
    return true;
  }
  const remove = data('data-moment-remove');
  if (remove && A.sheet) {
    const image = A.sheet;
    void clipApi
      .removeMoment(projectId(), image, remove)
      .then(() => hooks.refresh())
      .then(() => {
        if (A.moment === remove) A.moment = null;
        hooks.render();
      })
      .catch(fail);
    return true;
  }
  return false;
}
