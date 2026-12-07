// Posts texte, carrousels, posts image et stories : leur carte dans « À valider », leur vignette dans le Planning,
// leur ligne « à publier ». Ils se créent et se retouchent dans l'Atelier (create.ts, carousel.ts, textPost.ts).
import { openUrl, revealItemInDir } from '@tauri-apps/plugin-opener';
import { api, type Draft, type Project } from './api';
import { PLATFORM_LABEL, esc, shortDay } from './format';
import { icon } from './icons';
import { initials } from './shell';
import { carouselApi } from './carouselApi';
import { openCarousel } from './carouselState';
import { onRefsClick } from './slideRefs';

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
  : d.format === 'image' ? 'post image' : 'post texte';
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

/** L'envoi automatique s'est arrêté, ou un essai a manqué. */
const sendNote = (d: Draft) =>
  d.status !== 'ready'
    ? ''
    : d.error
      ? `<p class="hint warn-text post-send">${icon('alert', 13)} Envoi automatique arrêté : ${esc(d.error)}</p>`
      : d.note
        ? `<p class="hint post-send">Dernier essai manqué (${esc(d.note)}) : nouvel essai dans 15 minutes.</p>`
        : '';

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
  return past ? { tone: 'hand', text: 'À valider, en retard' } : { tone: 'plan', text: d.localDate ? 'À valider' : 'À valider · sans créneau' };
}

// ------------------------------------------------------------------ état

const S = {
  editing: null as string | null,
  publishing: null as string | null,
  busy: new Set<string>(),
};

// ------------------------------------------------------------------ carte « À valider »

function actions(d: Draft) {
  const k = esc(postKey(d));
  const busy = S.busy.has(postKey(d)) ? 'disabled' : '';
  if (S.publishing === postKey(d))
    return `<form class="todo-done" data-post-done-form="${k}" novalidate>
      <input type="url" data-post-url placeholder="Adresse du post (facultatif) : https://…" />
      <button class="primary small" type="submit">Marquer publié</button>
      <button class="ghost small" type="button" data-post="cancel|${k}">Annuler</button>
    </form>`;
  if (d.status === 'done')
    return `${d.url ? `<a class="small-link" href="${esc(d.url)}" data-link>Voir le post</a>` : ''}<button class="ghost small" data-post="undo|${k}">Remettre à relire</button>`;
  const open = COMPOSE[d.channel] ? `<button class="small" data-post="open|${k}">Ouvrir ${esc(netName(d.channel))}</button>` : '';
  const pdf = d.format === 'carousel' && d.slides.length
    ? `<button class="small" data-post="pdf|${k}" ${busy}>${icon('download', 13)} PDF</button><button class="small" data-post="images|${k}" ${busy}>${icon('image', 13)} Images</button>`
    : d.format === 'image' && d.slides.length
      ? `<button class="small" data-post="images|${k}" ${busy}>${icon('image', 13)} Image</button>`
      : d.format === 'story' && d.slides.length
        ? `<button class="small" data-post="images|${k}" ${busy}>${icon('image', 13)} Images</button>`
        : '';
  if (goesAlone(d))
    return `${copyButton(d, k)}${pdf}
      <span class="spacer"></span><button class="ghost small" data-post="undo|${k}">Remettre à relire</button>`;
  if (d.status === 'ready')
    return `${copyButton(d, k)}${pdf}${open}
      <button class="primary small" data-post="done|${k}">C’est publié</button>
      <span class="spacer"></span><button class="ghost small" data-post="undo|${k}">Remettre à relire</button>`;
  return `<button class="primary small" data-post="validate|${k}" ${busy} ${d.slot ? '' : 'disabled title="Ajoute un créneau au projet"'}>${icon('check', 13)} Valider</button>
    ${d.format === 'story' ? '' : `<button class="small" data-post="edit|${k}">${S.editing === postKey(d) ? 'Fermer' : 'Retoucher'}</button>`}
    <button class="small" data-post="atelier|${k}">Ouvrir dans l’atelier</button>
    <button class="ghost small" data-post="again|${k}">Demander une autre version</button>`;
}

/** Carte d'un post dans « À valider » : réseau, heure, texte (ou diapositives), actions. */
export function postCard(d: Draft, today: string, deleteLabel: string) {
  const line = postLine(d, today);
  const k = postKey(d);
  const target =
    d.status === 'done' ? `publié ${when(d, today)}`
    : goesAlone(d) ? `validé · part tout seul ${when(d, today)}`
    : d.status === 'ready' ? `validé · à publier ${when(d, today)}`
    : d.localDate ? `part ${when(d, today)} dès que tu valides` : 'pas de créneau : ajoute un horaire au projet';
  const body = S.editing === k
    ? `<form class="post-edit" data-post-save="${esc(k)}"><textarea name="body" rows="10">${esc(d.body)}</textarea>
        <div class="row"><button class="primary small" type="submit">Enregistrer</button><button class="ghost small" type="button" data-post="edit|${esc(k)}">Annuler</button></div></form>`
    : d.format !== 'text'
      ? `${d.format === 'story' ? stickerList(d) : `<p class="post-text">${esc(d.caption)}</p>`}<div class="slide-strip">${d.slides.map((s, i) => `<span class="slide-mini" style="--project:${esc(d.gameColor)}"><i>${i + 1}</i>${esc(s.title)}${s.image || s.imagePrompt ? ` ${icon('image', 11)}` : ''}</span>`).join('')}</div>`
      : `<p class="post-text">${esc(d.body)}</p>`;
  return `
  <article class="card draft post-draft ${d.status === 'done' ? 'done' : ''}" style="--project:${esc(d.gameColor)}">
    <header>
      <span class="pill">${esc(netName(d.channel))} · ${esc(kindLabel(d))}</span>
      <span class="muted"><span class="project-dot"></span>${esc(d.gameName)} · ${esc(target)}</span>
      <span class="badge t-${line.tone}">${esc(line.text)}</span>
    </header>
    <h3>${esc(d.title)}</h3>
    ${body}
    ${sendNote(d)}
    <div class="draft-actions">${actions(d)}<button class="ghost small danger" data-draft="delete|${esc(k)}">${deleteLabel}</button></div>
  </article>`;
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
        </span>
        <span class="todo-actions">
          ${copyButton(d, k)}
          ${d.format === 'carousel' ? `<button class="small" data-post="${d.channel === 'linkedin' ? 'pdf' : 'images'}|${k}">${icon('download', 13)} ${d.channel === 'linkedin' ? 'PDF' : 'Images'}</button>` : ''}
          ${d.format === 'image' ? `<button class="small" data-post="images|${k}">${icon('download', 13)} Image</button>` : ''}
          ${d.format === 'story' ? `<button class="small" data-post="images|${k}">${icon('download', 13)} Images</button>` : ''}
          ${COMPOSE[d.channel] ? `<button class="small" data-post="open|${k}">Ouvrir ${esc(netName(d.channel))}</button>` : ''}
          <button class="primary small" data-post="done|${k}">C’est publié</button>
        </span>
        ${S.publishing === postKey(d) ? actions(d) : ''}
      </div>`;
    });
}

// ------------------------------------------------------------------ événements

type Deps = {
  drafts: () => Draft[];
  projects: () => Project[];
  toast: (msg: string, kind?: 'info' | 'error') => void;
  changed: () => Promise<void>;
  rerender: () => void;
  ask: (projectId: string, prompt: string, skill?: string) => void;
  openAtelier: (projectId: string) => void;
};

const skillOf = (channel: string) => (channel === 'linkedin' ? 'linkedin-content' : 'social-content');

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
      if (action === 'open') return void openUrl(COMPOSE[d.channel]);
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
      if (action === 'edit') S.editing = S.editing === k ? null : k;
      else if (action === 'done') S.publishing = k;
      else if (action === 'cancel') S.publishing = null;
      else if (action === 'atelier') {
        showIn(gameId, id);
        deps.openAtelier(gameId);
        return;
      } else if (action === 'again') {
        const p = deps.projects().find((x) => x.id === gameId);
        deps.ask(gameId, `Propose une autre version du post « ${d.title} » de ${p?.name ?? gameId} (config/games/${gameId}/drafts/${id}.md) avec la méthode ${skillOf(d.channel)} : une autre accroche et un autre angle, mêmes faits. Montre-la-moi, puis réécris le fichier en gardant son en-tête.`, skillOf(d.channel));
        return;
      } else {
        S.busy.add(k);
        if (action === 'validate') {
          await api.draftStatus(gameId, id, 'ready', d.slot, null);
          const at = d.localDate ? `le ${shortDay(d.localDate)} à ${d.localTime}` : '';
          deps.toast(d.auto ? `Validé : part tout seul sur ${netName(d.channel)} ${at}` : `Validé : à publier ${at}`);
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
    const save = form.dataset.postSave;
    const done = form.dataset.postDoneForm;
    if (!save && !done) return;
    ev.preventDefault();
    const k = (save ?? done)!;
    const d = find(k);
    if (!d) return;
    try {
      if (save) {
        await api.draftSave(d.gameId, d.id, d.title, (form.elements.namedItem('body') as HTMLTextAreaElement).value, null);
        S.editing = null;
        deps.toast('Post enregistré');
      } else {
        const url = form.querySelector<HTMLInputElement>('[data-post-url]')?.value.trim() || null;
        await api.draftStatus(d.gameId, d.id, 'done', null, url);
        S.publishing = null;
        deps.toast(`« ${d.title} » est publié sur ${netName(d.channel)}`);
      }
      await deps.changed();
    } catch (e) {
      deps.toast(String(e), 'error');
    }
  });
}

/** Ouvre un brouillon dans l'Atelier, dans son éditeur (carrousel, post image, story ou post texte). */
const showIn = (projectId: string, id: string) => openCarousel(projectId, id);
