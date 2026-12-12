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
 * Une story part écran par écran, chacun avec sa musique : un morceau par écran.
 */

export const MUSIC_NETS = ['instagram', 'tiktok'];

/** Le contenu dont on règle le morceau : `nets`, les réseaux où il part ; `screens`, pour une story, le
 *  morceau de chaque écran (le premier est `pick`). */
export type MusicTarget = { gameId: string; contentId: string; nets: string[]; pick: MusicPick | null; screens?: (MusicPick | null)[] };

const on = (nets: string[]) => nets.filter((n) => MUSIC_NETS.includes(n));
const names = (nets: string[]) => on(nets).map(netName).join(' ou ');
export const musicLine = (m: MusicPick) => `${m.title} — ${m.artist}`;

const whoOf = (m: MusicPick) => (m.by === 'claude' ? 'Choisi avec Claude' : m.by === 'toi' ? 'Écrit par toi' : `Tendance TikTok${m.country ? ` ${esc(m.country)}` : ''}, usage pro`);
const ALONE = `<p class="hint warn-text">${icon('alert', 13)} Il part tout seul, et l’API d’Instagram ne pose pas de musique : il partira sans. Pour l’ajouter, publie-le toi-même depuis l’app.</p>`;
const ownForm = (screens: number) => `<form data-music-form class="music-form${screens > 1 ? ' screens' : ''}">${
  screens > 1 ? `<select name="screen" aria-label="Écran">${Array.from({ length: screens }, (_, i) => `<option value="${i + 1}">Écran ${i + 1}</option>`).join('')}</select>` : ''
}<input name="title" placeholder="Titre" maxlength="120" required /><input name="artist" placeholder="Artiste" maxlength="120" required /><button class="small" type="submit">Garder</button></form>`;

/** Une story de plusieurs écrans : un morceau par écran. */
function screensGroup(screens: (MusicPick | null)[], alone: boolean) {
  const kept = screens.filter(Boolean).length;
  const rows = screens
    .map((m, i) => {
      const n = i + 1;
      return m
        ? `<li><span class="ms-n">Écran ${n}</span><span class="ms-pick"><strong>« ${esc(m.title)} »</strong> — ${esc(m.artist)}<br><small class="muted">${whoOf(m)}${m.why ? ` · ${esc(m.why)}` : ''}</small></span>
            <span class="ms-acts"><button class="ghost icon-btn" data-music="copy" data-screen="${n}" title="Copier le titre">${icon('copy', 13)}</button><button class="ghost icon-btn" data-music="remove" data-screen="${n}" title="Retirer le morceau de l’écran ${n}">${icon('x', 13)}</button></span></li>`
        : `<li><span class="ms-n">Écran ${n}</span><span class="ms-pick muted">Aucun morceau</span></li>`;
    })
    .join('');
  const ask = `<button class="ghost small" data-music="ask">${icon('message', 13)} ${kept ? 'D’autres idées' : 'Demander à Claude'}</button>`;
  const all = kept > 1 ? `<button class="ghost small" data-music="copy-all">${icon('copy', 13)} Tout copier</button>` : '';
  const how = alone ? ALONE : kept ? '<p class="hint">Dans Instagram, chaque écran se publie à part : ajoute à chacun son morceau (Musique, puis rechercher le titre).</p>' : '';
  return `<div class="pub-group music-group"><span class="new-label">Musique</span>
    <p class="muted small-text">Chaque écran part comme une story à part, avec sa musique : un morceau par écran, ajouté dans Instagram en publiant.</p>
    <ul class="music-screens">${rows}</ul>
    <div class="row">${ask}${all}</div>${how}
    <details class="music-own"><summary>Écrire un titre moi-même</summary>${ownForm(screens.length)}</details></div>`;
}

/** `alone` : il part tout seul par l'API d'Instagram (carrousel, image), qui ne pose pas de musique. */
export function musicGroup(t: MusicTarget, opts: { alone: boolean; done: boolean }) {
  if (!on(t.nets).length || opts.done) return '';
  if (t.screens && t.screens.length > 1) return screensGroup(t.screens, opts.alone);
  const m = t.pick;
  const who = m ? whoOf(m) : '';
  const ask = `<button class="ghost small" data-music="ask">${icon('message', 13)} ${m ? 'D’autres idées' : 'Demander à Claude'}</button>`;
  const pick = m
    ? `<p class="music-pick">${icon('music', 14)}<span><strong>« ${esc(m.title)} »</strong> — ${esc(m.artist)}<br><small class="muted">${who}${m.why ? ` · ${esc(m.why)}` : ''}</small></span></p>
       <div class="row"><button class="ghost small" data-music="copy">${icon('copy', 13)} Copier le titre</button>${m.url ? `<a class="link-btn" href="${esc(m.url)}" data-link>Écouter</a>` : ''}${ask}<button class="ghost small" data-music="remove">${icon('x', 13)} Retirer</button></div>`
    : `<p class="muted small-text">Aucun morceau pour l’instant : ${esc(names(t.nets))} permet d’en ajouter un au moment de publier, sans musique dans le projet.</p><div class="row">${ask}</div>`;
  const how = opts.alone && t.nets.includes('instagram')
    ? ALONE
    : m ? `<p class="hint">À ajouter dans ${esc(names(t.nets))} en publiant : Musique, puis rechercher le titre.</p>` : '';
  return `<div class="pub-group music-group"><span class="new-label">Musique</span>${pick}${how}
    <details class="music-own"><summary>${m ? 'Mettre un autre titre' : 'Écrire un titre moi-même'}</summary>${ownForm(1)}</details></div>`;
}

/** `screen` : l'écran d'une story (1 pour le premier). */
const save = (t: MusicTarget, title?: string, artist?: string, screen?: number) =>
  invoke<MusicPick | null>('music_pick_save', { gameId: t.gameId, contentId: t.contentId, title: title ?? null, artist: artist ?? null, screen: screen ?? null });

/** Le morceau de l'écran `n` (story), ou du contenu. */
const pickOf = (t: MusicTarget, n: number) => (t.screens ? (t.screens[n - 1] ?? null) : t.pick);

/** Ce que Claude reçoit : « Demander à Claude ». */
function askText(t: MusicTarget) {
  if (t.screens && t.screens.length > 1) {
    const kept = t.screens.map((m, i) => (m ? `écran ${i + 1} : « ${m.title} » — ${m.artist}` : null)).filter(Boolean);
    return `Propose-moi un morceau pour chacun des ${t.screens.length} écrans de cette story, à ajouter sur Instagram au moment de publier.${kept.length ? ` Pour l’instant : ${kept.join(' ; ')}.` : ''}`;
  }
  const already = t.pick ? ` Pour l’instant : « ${t.pick.title} » — ${t.pick.artist}.` : '';
  return `Propose-moi 2 ou 3 morceaux pour ce contenu, à ajouter sur ${names(t.nets)} au moment de publier.${already}`;
}

/** Un clic dans l'encart ; `after` relit le contenu. Renvoie false si le clic n'est pas pour lui. */
export function onMusicClick(el: HTMLElement, t: MusicTarget | null, after: () => void): boolean {
  const b = el.closest<HTMLElement>('[data-music]');
  if (!b || !t) return false;
  const act = b.dataset.music;
  const n = Number(b.dataset.screen ?? 1);
  const m = pickOf(t, n);
  if (act === 'copy' && m) {
    void navigator.clipboard.writeText(musicLine(m)).then(() => toast('Titre du morceau copié'));
  } else if (act === 'copy-all' && t.screens) {
    const lines = t.screens.map((x, i) => (x ? `Écran ${i + 1} : ${musicLine(x)}` : null)).filter(Boolean);
    void navigator.clipboard.writeText(lines.join('\n')).then(() => toast('Titres des morceaux copiés'));
  } else if (act === 'remove') {
    void save(t, undefined, undefined, t.screens ? n : undefined).then(after, (e) => toast(String(e), 'error'));
  } else if (act === 'ask') {
    sendChat(askText(t));
  }
  return true;
}

/** Le titre écrit à la main. Renvoie false si le formulaire n'est pas le sien. */
export function onMusicSubmit(form: HTMLFormElement, t: MusicTarget | null, after: () => void): boolean {
  if (!form.matches('[data-music-form]') || !t) return false;
  const f = new FormData(form);
  const title = String(f.get('title') ?? '').trim();
  const artist = String(f.get('artist') ?? '').trim();
  const screen = Number(f.get('screen') ?? 0) || undefined;
  if (!title || !artist) return true;
  void save(t, title, artist, screen).then(() => {
    toast(`Morceau gardé${screen ? ` pour l’écran ${screen}` : ''} : « ${title} » — ${artist}`);
    after();
  }, (e) => toast(String(e), 'error'));
  return true;
}
