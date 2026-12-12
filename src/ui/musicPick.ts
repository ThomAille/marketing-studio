import { invoke } from '@tauri-apps/api/core';
import type { MusicPick } from './api';
import { sendChat } from './chat';
import { esc } from './format';
import { icon } from './icons';
import { netName } from './posts';
import { toast } from './state';

/**
 * Le morceau d'un contenu : Instagram et TikTok laissent en ajouter un en publiant, aucune API ne le
 * pose. Claude en propose (`studio morceau` garde celui qu'on choisit), ou on l'écrit soi-même ; l'app
 * le montre là où l'on publie. L'encart « Musique » de l'onglet Publication (carrousel, image, story, vidéo).
 */

export const MUSIC_NETS = ['instagram', 'tiktok'];

/** Le contenu dont on règle le morceau : `nets`, les réseaux où il part. */
export type MusicTarget = { gameId: string; contentId: string; nets: string[]; pick: MusicPick | null };

const on = (nets: string[]) => nets.filter((n) => MUSIC_NETS.includes(n));
const names = (nets: string[]) => on(nets).map(netName).join(' ou ');
export const musicLine = (m: MusicPick) => `${m.title} — ${m.artist}`;

/** `alone` : il part tout seul par l'API d'Instagram (carrousel, image), qui ne pose pas de musique. */
export function musicGroup(t: MusicTarget, opts: { alone: boolean; done: boolean }) {
  if (!on(t.nets).length || opts.done) return '';
  const m = t.pick;
  const who = m?.by === 'claude' ? 'Choisi avec Claude' : m?.by === 'toi' ? 'Écrit par toi' : m ? `Tendance TikTok${m.country ? ` ${esc(m.country)}` : ''}, usage pro` : '';
  const ask = `<button class="ghost small" data-music="ask">${icon('message', 13)} ${m ? 'D’autres idées' : 'Demander à Claude'}</button>`;
  const pick = m
    ? `<p class="music-pick">${icon('music', 14)}<span><strong>« ${esc(m.title)} »</strong> — ${esc(m.artist)}<br><small class="muted">${who}${m.why ? ` · ${esc(m.why)}` : ''}</small></span></p>
       <div class="row"><button class="ghost small" data-music="copy">${icon('copy', 13)} Copier le titre</button>${m.url ? `<a class="link-btn" href="${esc(m.url)}" data-link>Écouter</a>` : ''}${ask}<button class="ghost small" data-music="remove">${icon('x', 13)} Retirer</button></div>`
    : `<p class="muted small-text">Aucun morceau pour l’instant : ${esc(names(t.nets))} permet d’en ajouter un au moment de publier, sans musique dans le projet.</p><div class="row">${ask}</div>`;
  const how = opts.alone && t.nets.includes('instagram')
    ? `<p class="hint warn-text">${icon('alert', 13)} Il part tout seul, et l’API d’Instagram ne pose pas de musique : il partira sans. Pour l’ajouter, publie-le toi-même depuis l’app.</p>`
    : m ? `<p class="hint">À ajouter dans ${esc(names(t.nets))} en publiant : Musique, puis rechercher le titre.</p>` : '';
  return `<div class="pub-group music-group"><span class="new-label">Musique</span>${pick}${how}
    <details class="music-own"><summary>${m ? 'Mettre un autre titre' : 'Écrire un titre moi-même'}</summary>
      <form data-music-form class="music-form"><input name="title" placeholder="Titre" maxlength="120" required /><input name="artist" placeholder="Artiste" maxlength="120" required /><button class="small" type="submit">Garder</button></form>
    </details></div>`;
}

const save = (t: MusicTarget, title?: string, artist?: string) =>
  invoke<MusicPick | null>('music_pick_save', { gameId: t.gameId, contentId: t.contentId, title: title ?? null, artist: artist ?? null });

/** Un clic dans l'encart ; `after` relit le contenu. Renvoie false si le clic n'est pas pour lui. */
export function onMusicClick(el: HTMLElement, t: MusicTarget | null, after: () => void): boolean {
  const b = el.closest<HTMLElement>('[data-music]');
  if (!b || !t) return false;
  const act = b.dataset.music;
  if (act === 'copy' && t.pick) {
    void navigator.clipboard.writeText(musicLine(t.pick)).then(() => toast('Titre du morceau copié'));
  } else if (act === 'remove') {
    void save(t).then(after, (e) => toast(String(e), 'error'));
  } else if (act === 'ask') {
    const already = t.pick ? ` Pour l’instant : « ${t.pick.title} » — ${t.pick.artist}.` : '';
    sendChat(`Propose-moi 2 ou 3 morceaux pour ce contenu, à ajouter sur ${names(t.nets)} au moment de publier.${already}`);
  }
  return true;
}

/** Le titre écrit à la main. Renvoie false si le formulaire n'est pas le sien. */
export function onMusicSubmit(form: HTMLFormElement, t: MusicTarget | null, after: () => void): boolean {
  if (!form.matches('[data-music-form]') || !t) return false;
  const f = new FormData(form);
  const title = String(f.get('title') ?? '').trim();
  const artist = String(f.get('artist') ?? '').trim();
  if (!title || !artist) return true;
  void save(t, title, artist).then(() => {
    toast(`Morceau gardé : « ${title} » — ${artist}`);
    after();
  }, (e) => toast(String(e), 'error'));
  return true;
}
