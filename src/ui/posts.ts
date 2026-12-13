// Posts texte, carrousels, posts image et stories : leur ligne dans Aujourd'hui (à valider, à publier),
// leur vignette dans le Planning. Ils se créent et se retouchent dans Contenus (create.ts, carousel.ts, textPost.ts).
import { openUrl, revealItemInDir } from '@tauri-apps/plugin-opener';
import { api, type Draft, type MusicPick } from './api';
import { PLATFORM_LABEL, esc, fileUrl, shortDay } from './format';
import { FORMAT_CHIP } from './editorBar';
import { cleanTitle } from './lexicon';
import { icon } from './icons';
import { initials } from './shell';
import { carouselApi } from './carouselApi';
import { openCarousel } from './carouselState';
import { onRefsClick } from './slideRefs';
import { alsoValidated } from './twins';

/** Où publier à la main, réseau par réseau. */
export const COMPOSE: Record<string, string> = {
  linkedin: 'https://www.linkedin.com/feed/?shareActive=true',
  instagram: 'https://www.instagram.com/',
  facebook: 'https://www.facebook.com/',
  x: 'https://x.com/compose/post',
  threads: 'https://www.threads.net/',
  bluesky: 'https://bsky.app/',
};

export const netName = (n: string) => PLATFORM_LABEL[n] ?? (n === 'bluesky' ? 'Bluesky' : n);
export const postKey = (d: Draft) => `${d.gameId}|${d.id}`;
const kindLabel = (d: Draft) =>
  d.format === 'carousel' ? `carrousel de ${d.slides.length} image${d.slides.length > 1 ? 's' : ''}`
  : d.format === 'story' ? `story de ${d.slides.length} écran${d.slides.length > 1 ? 's' : ''}`
  : d.format === 'image' ? 'post image' : d.image ? 'post texte avec image' : 'post texte';
/** Ce qu'on colle sur le réseau : le texte, la légende d'un carrousel ou d'une image, les stickers d'une story. */
const textOf = (d: Draft) => (d.format === 'text' ? d.body : d.format === 'story' ? d.stickers.join('\n') : d.caption);
const copyLabel = (d: Draft) => (d.format === 'text' ? 'Copier le texte' : d.format === 'story' ? 'Copier les stickers' : 'Copier la légende');
/** Le bouton « copier », sauf pour une story sans sticker (rien à coller). */
const copyButton = (d: Draft, k: string) =>
  d.format === 'story' && !d.stickers.length ? '' : `<button class="small" data-post="copy|${k}">${icon('copy', 13)} ${copyLabel(d)}</button>`;
/** Les stickers d'une story, à poser dans Instagram. */
const stickerList = (d: Draft) =>
  d.stickers.length ? `<ul class="story-stickers">${d.stickers.map((x) => `<li>${icon('phone', 12)} ${esc(x)}</li>`).join('')}</ul>` : '';

const when = (d: Draft, today: string) =>
  d.localDate ? `${d.localDate === today ? 'aujourd’hui' : shortDay(d.localDate)} à ${d.localTime ?? ''}` : '';

/** Validé et relié : l'app le publie elle-même (sauf si l'envoi s'est arrêté). */
const goesAlone = (d: Draft) => d.status === 'ready' && d.auto && !d.error;

/** Où en est le post, en quelques mots. */
export function postLine(d: Draft, today: string, nowMs = Date.now()) {
  const past = !!d.slot && Date.parse(d.slot) <= nowMs;
  if (d.status === 'done') return { tone: 'pub', text: 'Publié' };
  if (d.status === 'ready') {
    if (d.error) return { tone: 'hand', text: 'Envoi arrêté' };
    if (d.auto) return past ? { tone: 'prog', text: d.sending ? 'Envoi en cours' : d.note ? 'Nouvel essai sous 15 min' : 'Part dans quelques minutes' } : { tone: 'prog', text: 'Part tout seul' };
    return past ? { tone: 'hand', text: `À publier sur ${netName(d.channel)}` } : { tone: 'prog', text: 'Validé' };
  }
  return past ? { tone: 'hand', text: 'À valider, en retard' } : { tone: 'val', text: d.localDate ? 'À valider' : 'À valider · sans créneau' };
}

// ------------------------------------------------------------------ état

const S = {
  publishing: null as string | null,
  busy: new Set<string>(),
};

// ------------------------------------------------------------------ Aujourd'hui

/** « C'est publié » : l'adresse du post, facultative. */
const doneForm = (k: string) => `<form class="todo-done" data-post-done-form="${k}" novalidate>
      <input type="url" data-post-url placeholder="Adresse du post (facultatif) : https://…" />
      <button class="primary small" type="submit">Marquer publié</button>
      <button class="ghost small" type="button" data-post="cancel|${k}">Annuler</button>
    </form>`;

/** Petite vignette d'un post : sa première image, sinon l'icône de son format. */
export function postThumb(d: Draft) {
  const first = d.slides[0];
  if (d.format === 'text')
    return d.imageSrc ? `<span class="kc-thumb"><img src="${fileUrl(d.imageSrc)}" alt="" loading="lazy" /></span>` : `<span class="kc-thumb text">${icon('file', 14)}</span>`;
  return `<span class="kc-thumb" style="--project:${esc(d.gameColor)}">${first?.imageSrc ? `<img src="${fileUrl(first.imageSrc)}" alt="" loading="lazy" />` : icon(FORMAT_CHIP[d.format]?.[0] ?? 'image', 14)}</span>`;
}

/** Comment il partira, une fois validé. */
function going(d: Draft, today: string) {
  if (!d.slot) return 'pas encore de créneau : ouvre-le pour choisir une date';
  const at = when(d, today);
  if (d.auto) return `part tout seul ${at}, dès que tu valides`;
  if (d.format === 'story' && d.stickers.length) return `à publier ${at} depuis ton téléphone : Instagram ne pose pas les stickers par son API`;
  return `à publier ${at}, depuis ton Mac ou ton téléphone`;
}

/** Ligne d'un post dans Aujourd'hui › À valider : aperçu, comment il partira, Valider · Ouvrir · Écarter. */
export function todoPostRow(d: Draft, today: string, deleteLabel: string) {
  const k = esc(postKey(d));
  const [ic, label] = FORMAT_CHIP[d.format] ?? ['file', d.format];
  const busy = S.busy.has(postKey(d)) ? 'disabled' : '';
  return `<div class="card today-row" style="--project:${esc(d.gameColor)}">${postThumb(d)}
    <div class="today-body">
      <span class="today-line"><span class="project-dot"></span>${esc(d.gameName)}<span class="kc-fmt">${icon(ic, 12)} ${esc(label)}</span><span>${esc(netName(d.channel))}</span></span>
      <span class="today-title">${esc(cleanTitle(d.title, d.format))}</span>
      <span class="how-line ${d.auto ? 'auto' : 'main'}">${icon(d.auto ? 'zap' : 'phone', 13)}<span>${esc(going(d, today))}</span></span>
    </div>
    <div class="today-acts">
      <button class="primary small" data-post="validate|${k}" ${busy} ${d.slot ? '' : 'disabled'}>${icon('check', 13)} Valider</button>
      <button class="small" data-post="atelier|${k}">Ouvrir</button>
      <button class="ghost small danger" data-draft="delete|${k}">${esc(deleteLabel)}</button>
    </div>
  </div>`;
}

// ------------------------------------------------------------------ Planning

/** Vignette d'un post texte ou carrousel dans la semaine. */
export function postTile(d: Draft, today: string) {
  const line = postLine(d, today);
  const first = (d.format === 'text' ? textOf(d).split('\n').find((l) => l.trim()) : d.slides[0]?.title || d.caption.split('\n')[0]) || d.title;
  const frame = d.format !== 'text'
    ? `<span class="tile-frame post carousel"><span class="carousel-band"></span><span class="post-hook">${esc(first)}</span>${d.format === 'carousel' || d.format === 'story' ? `<span class="post-count">1 / ${d.slides.length}</span>` : ''}`
    : `<span class="tile-frame post text"><span class="post-head"><span class="post-avatar"></span><span class="post-bars"><i></i><i></i></span></span><span class="post-hook">${esc(first)}</span><span class="post-lines"><i></i><i></i><i></i></span>`;
  return `
  <button class="tile" data-open-post="${esc(postKey(d))}" style="--project:${esc(d.gameColor)};--project-light:color-mix(in oklch, ${esc(d.gameColor)} 55%, white)" aria-label="${esc(`${d.gameName}, ${d.localTime ?? ''} : ${d.title} (${line.text})`)}">
    ${frame}<span class="tile-top"><span class="tile-time">${esc(d.localTime ?? '')}</span><span class="tile-dot t-${line.tone}"></span></span></span>
    <span class="tile-nets"><span class="project-dot"></span><span class="net t-${line.tone}">${esc(netName(d.channel).slice(0, 2).toUpperCase())}</span></span>
    <span class="tile-line">${esc(line.text)}</span>
  </button>`;
}

/** Les réseaux qui laissent ajouter un morceau en publiant (le même tableau que musicPick.ts, sans s'importer l'un l'autre). */
const MUSIC_ON = ['instagram', 'tiktok'];

/** Les morceaux à ajouter : celui du contenu, ou un par écran pour une story (n : l'écran, 0 hors story). */
function picksOf(d: Draft): { n: number; pick: MusicPick }[] {
  if (!MUSIC_ON.includes(d.channel)) return [];
  const more = Object.entries(d.musicScreens ?? {}).map(([n, pick]) => ({ n: Number(n), pick }));
  if (d.format !== 'story' || !more.length) return d.music ? [{ n: 0, pick: d.music }] : [];
  return [...(d.music ? [{ n: 1, pick: d.music }] : []), ...more].sort((a, b) => a.n - b.n);
}
const pickText = (x: { n: number; pick: MusicPick }) => `${x.n ? `Écran ${x.n} : ` : ''}${x.pick.title} — ${x.pick.artist}`;

const hasVisual = (d: Draft) => d.format !== 'text' || !!d.image;

/** Où sont ses images sur le téléphone (phone.rs), ou ce qui a manqué. */
const phoneLine = (d: Draft) =>
  !hasVisual(d) ? ''
  : d.phone ? `<span class="hand-meta">${icon('phone', 12)} ${d.format === 'text' || d.format === 'image' ? 'Image' : 'Images'} dans ${esc(d.phone)}</span>`
  : d.phoneError ? `<span class="hand-meta warn-text">${icon('alert', 12)} Pas arrivé sur le téléphone : ${esc(d.phoneError)}</span>`
  : '';

/** Lignes « à publier » : posts validés dont l'heure est venue (jusqu'à deux jours après). */
export function postHandRows(drafts: Draft[], today: string, nowMs = Date.now()) {
  return drafts
    .filter((d) => d.post && d.status === 'ready' && !goesAlone(d) && d.slot && (d.localDate ?? '') <= today && Date.parse(d.slot) > nowMs - 2 * 86_400_000)
    .map((d) => {
      const k = esc(postKey(d));
      return `<div class="hand-row" style="--project:${esc(d.gameColor)};--project-light:color-mix(in oklch, ${esc(d.gameColor)} 55%, white)">
        <span class="hand-thumb post-thumb">${esc(initials(d.gameName))}</span>
        <span class="hand-text">
          <span class="hand-hook">${esc(d.title)}</span>
          <span class="hand-meta">${esc(netName(d.channel))} · ${esc(when(d, today))} · ${esc(d.gameName)}</span>
          <span class="hand-meta">${d.error ? `Envoi automatique arrêté : ${esc(d.error)}` : d.format === 'story' ? `${esc(kindLabel(d))} validée, à publier depuis ton téléphone${d.stickers.length ? ' avec ses stickers' : ''}` : `${esc(kindLabel(d))} validé, à coller sur ${esc(netName(d.channel))}`}</span>
          ${d.format === 'story' ? stickerList(d) : ''}
          ${phoneLine(d)}
          ${picksOf(d).length ? `<span class="hand-meta music-line">${icon('music', 12)} Musique à ajouter : ${picksOf(d).map((x) => `${x.n ? `écran ${x.n} ` : ''}« ${esc(x.pick.title)} » — ${esc(x.pick.artist)}`).join(' · ')}</span>` : ''}
        </span>
        <span class="todo-actions">
          ${copyButton(d, k)}
          ${picksOf(d).length ? `<button class="small" data-post="music|${k}" title="Copie le titre et l’artiste, à chercher dans ${esc(netName(d.channel))}">${icon('music', 13)} ${picksOf(d).length > 1 ? 'Morceaux' : 'Morceau'}</button>` : ''}
          ${d.format === 'carousel' ? `<button class="small" data-post="${d.channel === 'linkedin' ? 'pdf' : 'images'}|${k}">${icon('download', 13)} ${d.channel === 'linkedin' ? 'PDF' : 'Images'}</button>` : ''}
          ${d.format === 'image' ? `<button class="small" data-post="images|${k}">${icon('download', 13)} Image</button>` : ''}
          ${d.format === 'text' && d.imageSrc ? `<button class="small" data-post="photo|${k}" title="Montre l’image dans le Finder, à joindre au post">${icon('image', 13)} Image</button>` : ''}
          ${d.format === 'story' ? `<button class="small" data-post="images|${k}">${icon('download', 13)} Images</button>` : ''}
          ${hasVisual(d) ? `<button class="small" data-post="phone|${k}" ${S.busy.has(postKey(d)) ? 'disabled' : ''} title="Ses images dans Photos, album « Marketing Studio »">${icon('phone', 13)} ${d.phone ? 'Renvoyer' : 'Sur le téléphone'}</button>` : ''}
          ${COMPOSE[d.channel] ? `<button class="small" data-post="open|${k}">Ouvrir ${esc(netName(d.channel))}</button>` : ''}
          <button class="primary small" data-post="done|${k}">C’est publié</button>
        </span>
        ${S.publishing === postKey(d) ? doneForm(k) : ''}
      </div>`;
    });
}

// ------------------------------------------------------------------ événements

type Deps = {
  drafts: () => Draft[];
  toast: (msg: string, kind?: 'info' | 'error') => void;
  changed: () => Promise<void>;
  rerender: () => void;
  openAtelier: (projectId: string) => void;
};

export function initPosts(deps: Deps) {
  const find = (k: string) => deps.drafts().find((d) => postKey(d) === k);
  document.addEventListener('click', async (ev) => {
    const t = ev.target as HTMLElement;
    if (onRefsClick(t, deps.rerender)) return;
    const tile = t.closest<HTMLElement>('[data-open-post]');
    if (tile) {
      const [pid, id] = tile.dataset.openPost!.split('|');
      showIn(pid, id);
      deps.openAtelier(pid);
      return;
    }
    const btn = t.closest<HTMLElement>('[data-post]');
    if (!btn) return;
    const [action, gameId, id] = btn.dataset.post!.split('|');
    const k = `${gameId}|${id}`;
    const d = find(k);
    if (!d) return;
    try {
      if (action === 'copy') {
        await navigator.clipboard.writeText(textOf(d));
        deps.toast(d.format === 'text' ? 'Texte copié' : d.format === 'story' ? 'Stickers copiés' : 'Légende copiée');
        return;
      }
      if (action === 'music' && picksOf(d).length) {
        await navigator.clipboard.writeText(picksOf(d).map(pickText).join('\n'));
        deps.toast(picksOf(d).length > 1 ? 'Titres des morceaux copiés' : 'Titre du morceau copié');
        return;
      }
      if (action === 'open') return void openUrl(COMPOSE[d.channel]);
      if (action === 'photo' && d.imageSrc) return void revealItemInDir(d.imageSrc);
      if (action === 'pdf') {
        S.busy.add(k);
        deps.rerender();
        const path = await api.draftCarouselPdf(gameId, id);
        S.busy.delete(k);
        deps.rerender();
        void revealItemInDir(path);
        deps.toast(`PDF prêt : ${path.replace(/^\/Users\/[^/]+/, '~')}`);
        return;
      }
      if (action === 'phone') {
        S.busy.add(k);
        deps.rerender();
        try {
          deps.toast(`Sur ton téléphone : ${await api.postToPhone(gameId, id)}`);
        } finally {
          S.busy.delete(k);
        }
        await deps.changed();
        return;
      }
      if (action === 'images') {
        S.busy.add(k);
        deps.rerender();
        const dir = await carouselApi.images(gameId, id);
        S.busy.delete(k);
        deps.rerender();
        void revealItemInDir(dir);
        deps.toast(`Une image par ${d.format === 'story' ? 'écran' : 'diapositive'} : ${dir.replace(/^\/Users\/[^/]+/, '~')}`);
        return;
      }
      if (action === 'done') S.publishing = k;
      else if (action === 'cancel') S.publishing = null;
      else if (action === 'atelier') {
        showIn(gameId, id);
        deps.openAtelier(gameId);
        return;
      } else {
        S.busy.add(k);
        if (action === 'validate') {
          await api.draftStatus(gameId, id, 'ready', d.slot, null);
          const at = d.localDate ? `le ${shortDay(d.localDate)} à ${d.localTime}` : '';
          deps.toast((d.auto ? `Validé : part tout seul sur ${netName(d.channel)} ${at}` : `Validé : à publier ${at}`) + alsoValidated(d));
        } else if (action === 'undo') await api.draftStatus(gameId, id, 'draft', null, null);
        S.busy.delete(k);
        await deps.changed();
        return;
      }
      deps.rerender();
    } catch (e) {
      S.busy.delete(k);
      deps.toast(String(e), 'error');
    }
  });
  document.addEventListener('submit', async (ev) => {
    const form = ev.target as HTMLFormElement;
    const k = form.dataset.postDoneForm;
    if (!k) return;
    ev.preventDefault();
    const d = find(k);
    if (!d) return;
    try {
      const url = form.querySelector<HTMLInputElement>('[data-post-url]')?.value.trim() || null;
      await api.draftStatus(d.gameId, d.id, 'done', null, url);
      S.publishing = null;
      deps.toast(`« ${cleanTitle(d.title, d.format)} » est publié sur ${netName(d.channel)}`);
      await deps.changed();
    } catch (e) {
      deps.toast(String(e), 'error');
    }
  });
}

/** Ouvre un brouillon dans l'Atelier, dans son éditeur (carrousel, post image, story ou post texte). */
const showIn = (projectId: string, id: string) => openCarousel(projectId, id);
