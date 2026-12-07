import { api } from './api';
import { C } from './carouselState';
import { FORMAT_CHIP } from './editorBar';
import { esc } from './format';
import { icon } from './icons';
import { toast } from './state';

/**
 * Le menu du format, dans la barre de l'éditeur : un post passe de post texte à image, carrousel ou
 * story (et retour) sans être refait. Le texte devient la légende, l'image du post la photo de sa
 * diapositive, et la conversation avec Claude suit (creation::convert dans le moteur).
 */

/** Les formats entre lesquels un post passe (une vidéo se crée à part). */
const FORMATS = ['text', 'image', 'carousel', 'story'] as const;

const HINT: Record<string, string> = {
  text: 'Le texte d’abord, avec une image si tu veux',
  image: 'Une image travaillée, et sa légende',
  carousel: 'Des diapositives, et une légende',
  story: 'Instagram : 1 à 7 écrans en 9:16',
};

type Post = { gameId: string; id: string; format: string; status: string };

const hooks = {
  /** Ce que l'éditeur ouvert doit enregistrer avant le changement (texte en cours de frappe…). */
  flush: [] as (() => Promise<void>)[],
  refresh: async () => {},
};

/** Un éditeur enregistre ce qu'il a en attente avant qu'un post change de format. */
export const beforeFormatChange = (fn: () => Promise<void>) => hooks.flush.push(fn);

/** Les entrées du menu du format, ou rien quand il ne change plus (publié, ou vidéo). */
export function formatMenu(d: Post) {
  if (d.status === 'done' || !(FORMATS as readonly string[]).includes(d.format)) return undefined;
  const k = esc(`${d.gameId}|${d.id}`);
  const items = FORMATS.map((f) => {
    const [ic, label] = FORMAT_CHIP[f];
    const on = f === d.format;
    return `<button class="ed-when ed-fmt-item ${on ? 'on' : ''}" data-ed-format="${k}|${f}" ${on ? 'disabled' : ''}>
      <strong>${icon(ic, 13)} ${esc(label)}${on ? ' · actuel' : ''}</strong><span class="hint">${esc(HINT[f])}</span></button>`;
  }).join('');
  const note = `Le texte devient la légende, l’image la photo de la diapositive ; la conversation avec Claude suit.${d.status === 'ready' ? ' Le post repasse en brouillon, à revalider.' : ''}`;
  return `<span class="ed-pop-label">Changer de format</span>${items}<p class="ed-pop-note">${esc(note)}</p>`;
}

function said(from: string, to: string, ready: boolean) {
  const back = ready ? ' Il repasse en brouillon.' : '';
  if (to === 'text')
    return from === 'image'
      ? `Devenu un post texte : la légende est son texte, la photo son image.${back}`
      : `Devenu un post texte : la légende est son texte. Les ${from === 'story' ? 'écrans' : 'diapositives'} restent dans les versions du post.${back}`;
  if (to === 'image') return `Devenu un post image : le texte est sa légende.${back}`;
  if (to === 'carousel') return `Devenu un carrousel : le texte est sa légende. Demande les diapositives à Claude.${back}`;
  return `Devenu une story Instagram : son texte est gardé, mais une story n’a pas de légende.${back}`;
}

async function change(gameId: string, id: string, to: string, from: Post | undefined) {
  try {
    for (const fn of hooks.flush) await fn();
    await api.postFormat(gameId, id, to);
    // L'éditeur des carrousels recharge le post : sa maquette a changé, ou vient de naître.
    if (C.open === id) {
      C.open = null;
      C.detail = null;
    }
    toast(said(from?.format ?? '', to, from?.status === 'ready'));
    await hooks.refresh();
  } catch (e) {
    toast(String(e), 'error');
  }
}

/** `posts` : les brouillons connus (pour dire d'où vient le post). */
export function initFormatSwitch(refresh: () => Promise<void>, posts: () => Post[]) {
  hooks.refresh = refresh;
  document.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-ed-format]');
    if (!b || b.hasAttribute('disabled')) return;
    const [gameId, id, to] = b.dataset.edFormat!.split('|');
    void change(gameId, id, to, posts().find((d) => d.gameId === gameId && d.id === id));
  });
}
