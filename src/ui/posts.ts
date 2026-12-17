// Posts texte, carrousels, posts image et stories : leur ligne dans Aujourd'hui (à valider, à publier),
// leur vignette dans le Planning. Ils se créent et se retouchent dans Contenus (create.ts, carousel.ts, textPost.ts).
import { openUrl, revealItemInDir } from '@tauri-apps/plugin-opener';
import { api, type Draft, type MusicPick } from './api';
import { PLATFORM_LABEL, esc, fileUrl, shortDay } from './format';
import { FORMAT_CHIP } from './editorBar';
import { cleanTitle } from './lexicon';
import { icon } from './icons';
import { carouselApi } from './carouselApi';
import { openCarousel } from './carouselState';
import { onRefsClick } from './slideRefs';
import { applyWhen, postMoment } from './when';
import { sendChat, setChatContext } from './chat';
import { chat } from './chatState';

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
export const kindLabel = (d: Draft) =>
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
    if (d.when === 'stock') return { tone: 'prog', text: 'En stock' };
    if (d.outside) return { tone: 'prog', text: `Programmé dans ${netName(d.channel)}` };
    if (d.auto) return past ? { tone: 'prog', text: d.sending ? 'Envoi en cours' : d.note ? 'Nouvel essai sous 15 min' : 'Part dans quelques minutes' } : { tone: 'prog', text: 'Iris le publie' };
    return past ? { tone: 'hand', text: `À publier sur ${netName(d.channel)}` } : { tone: 'prog', text: 'Validé' };
  }
  return past ? { tone: 'hand', text: 'À valider, en retard' } : { tone: 'val', text: d.localDate ? 'À valider' : d.when === 'stock' ? 'À valider · pour le stock' : d.when ? 'À valider · part aussitôt' : 'À valider · sans créneau' };
}

// ------------------------------------------------------------------ état

const S = {
  busy: new Set<string>(),
};

// ------------------------------------------------------------------ Aujourd'hui

/** Petite vignette d'un post : sa première image, sinon l'icône de son format. */
export function postThumb(d: Draft) {
  const first = d.slides[0];
  if (d.format === 'text')
    return d.imageSrc ? `<span class="kc-thumb"><img src="${fileUrl(d.imageSrc)}" alt="" loading="lazy" /></span>` : `<span class="kc-thumb text">${icon('file', 14)}</span>`;
  return `<span class="kc-thumb" style="--project:${esc(d.gameColor)}">${first?.imageSrc ? `<img src="${fileUrl(first.imageSrc)}" alt="" loading="lazy" />` : icon(FORMAT_CHIP[d.format]?.[0] ?? 'image', 14)}</span>`;
}

// ------------------------------------------------------------------ Planning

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

/**
 * Posts validés à publier toi-même (ou dont l'envoi s'est arrêté), du jour ou en retard. Ils restent là
 * tant que tu n'as pas dit « C'est publié » ou « Retirer » : l'app ne peut pas savoir qu'ils sont partis.
 */
export const duePosts = (drafts: Draft[], today: string) =>
  drafts.filter((d) => d.post && d.status === 'ready' && !goesAlone(d) && !d.outside && d.slot && (d.localDate ?? '') <= today);

/** Ce qui se dit d'un post à publier toi-même : sorte, stickers, téléphone, musique. */
export function handDetails(d: Draft) {
  return `<span class="hand-meta">${d.error ? `Envoi automatique arrêté : ${esc(d.error)}` : d.format === 'story' ? `${esc(kindLabel(d))} validée, à publier depuis ton téléphone${d.stickers.length ? ' avec ses stickers' : ''}` : `${esc(kindLabel(d))} validé, à coller sur ${esc(netName(d.channel))}`}</span>
          ${d.format === 'story' ? stickerList(d) : ''}
          ${phoneLine(d)}
          ${picksOf(d).length ? `<span class="hand-meta music-line">${icon('music', 12)} Musique à ajouter : ${picksOf(d).map((x) => `${x.n ? `écran ${x.n} ` : ''}« ${esc(x.pick.title)} » — ${esc(x.pick.artist)}`).join(' · ')}</span>` : ''}`;
}

/** Les gestes d'un post à publier toi-même, sauf « C'est publié » : copier, images, téléphone, réseau, retirer. */
export function handTools(d: Draft, withCopy = true) {
  const k = esc(postKey(d));
  return `${withCopy ? copyButton(d, k) : ''}
          ${picksOf(d).length ? `<button class="small" data-post="music|${k}" title="Copie le titre et l’artiste, à chercher dans ${esc(netName(d.channel))}">${icon('music', 13)} ${picksOf(d).length > 1 ? 'Morceaux' : 'Morceau'}</button>` : ''}
          ${d.format === 'carousel' ? `<button class="small" data-post="${d.channel === 'linkedin' ? 'pdf' : 'images'}|${k}">${icon('download', 13)} ${d.channel === 'linkedin' ? 'PDF' : 'Images'}</button>` : ''}
          ${d.format === 'image' ? `<button class="small" data-post="images|${k}">${icon('download', 13)} Image</button>` : ''}
          ${d.format === 'text' && d.imageSrc ? `<button class="small" data-post="photo|${k}" title="Montre l’image dans le Finder, à joindre au post">${icon('image', 13)} Image</button>` : ''}
          ${d.format === 'story' ? `<button class="small" data-post="images|${k}">${icon('download', 13)} Images</button>` : ''}
          ${hasVisual(d) ? `<button class="small" data-post="phone|${k}" ${S.busy.has(postKey(d)) ? 'disabled' : ''} title="Ses images dans Photos, album « Marketing Studio »">${icon('phone', 13)} ${d.phone ? 'Renvoyer' : 'Sur le téléphone'}</button>` : ''}
          ${COMPOSE[d.channel] ? `<button class="small" data-post="open|${k}">Ouvrir ${esc(netName(d.channel))}</button>` : ''}
          <button class="ghost small" data-post="stock|${k}" title="Il reste validé, sans date : tu le retrouves en haut de Contenus">Remettre en stock</button>
          <button class="ghost small" data-post="withdraw|${k}" title="Il revient en brouillon et ne t’attend plus ici">Retirer</button>`;
}

/** Ce qu'on colle sur le réseau, et le libellé du bouton qui le copie (rien pour une story sans sticker). */
export const pasteOf = (d: Draft) => (d.format === 'story' && !d.stickers.length ? null : { text: textOf(d), label: copyLabel(d) });
export const whenLine = (d: Draft, today: string) => when(d, today);

// ------------------------------------------------------------------ événements

type Deps = {
  drafts: () => Draft[];
  toast: (msg: string, kind?: 'info' | 'error') => void;
  changed: () => Promise<void>;
  rerender: () => void;
  openAtelier: (projectId: string) => void;
};

/** Le premier message à Iris quand on lui demande de raconter un contenu en story (ses consignes : carousel/storytelling.rs). */
const tellText = (share: boolean) => `Raconte ce contenu en story : une accroche, une narration${share ? ' avec le post en partage' : ''}, puis une action. Écris directement une première version.`;

export function initPosts(deps: Deps) {
  const find = (k: string) => deps.drafts().find((d) => postKey(d) === k);
  document.addEventListener('click', async (ev) => {
    const t = ev.target as HTMLElement;
    if (onRefsClick(t, deps.rerender)) return;
    // « Faire une story ▾ » (editorBar.ts, storyMenu) : la story naît à part, et s'ouvre dans son éditeur.
    const story = t.closest<HTMLElement>('[data-story-from]');
    if (story) {
      const v = story.dataset.storyFrom!;
      const [pid, source] = [v.slice(0, v.indexOf('|')), v.slice(v.indexOf('|') + 1)];
      story.closest('details')?.removeAttribute('open');
      const tell = story.dataset.storyTell !== undefined;
      try {
        const { id, context } = await api.storyFrom(pid, source);
        // La conversation passe à la story avant que son éditeur s'ouvre (comme create.ts).
        if (tell) await setChatContext(context);
        // Depuis le volet du Planning : il se ferme, l'éditeur de la story prend sa place.
        story.closest('#drawer')?.querySelector<HTMLElement>('[data-action="close"]')?.click();
        await deps.changed();
        showIn(pid, id);
        deps.openAtelier(pid);
        if (!tell) deps.toast('Story créée à partir du contenu : retouche-la, puis valide-la');
        else if (chat.context === context && !chat.busy) void sendChat(tellText(story.dataset.storyTell === 'partage'));
        else deps.toast('Iris répond dans une autre conversation : quand elle a fini, demande-lui ici de raconter la story');
      } catch (e) {
        deps.toast(String(e), 'error');
      }
      return;
    }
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
      if (action === 'published') {
        await api.draftStatus(gameId, id, 'done', null, null);
        deps.toast(`« ${cleanTitle(d.title, d.format)} » est publié sur ${netName(d.channel)}`);
        await deps.changed();
        return;
      }
      if (action === 'atelier') {
        showIn(gameId, id);
        deps.openAtelier(gameId);
        return;
      } else {
        // Valider pour le moment qu'il a, ou le garder sans date : les mêmes gestes que dans son éditeur (when.ts).
        if (action === 'validate' || action === 'stock') return void applyWhen(postMoment(d), action === 'stock' ? 'stock' : null, true);
        S.busy.add(k);
        if (action === 'withdraw') {
          await api.draftStatus(gameId, id, 'draft', d.slot, null);
          deps.toast(`« ${cleanTitle(d.title, d.format)} » est revenu en brouillon : il ne partira pas`);
        }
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
}

/** Ouvre un brouillon dans l'Atelier, dans son éditeur (carrousel, post image, story ou post texte). */
const showIn = (projectId: string, id: string) => openCarousel(projectId, id);
