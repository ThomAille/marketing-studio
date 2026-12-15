import { openUrl } from '@tauri-apps/plugin-opener';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { api, type Draft } from './api';
import { dateShort, esc, todayIso } from './format';
import { icon } from './icons';
import { postStep } from './lexicon';
import { duePosts } from './posts';
import { app } from './state';
import { videoTodos } from './views';

export const CHANNEL: Record<string, string> = { reddit: 'Reddit', discord: 'Discord', article: 'Article', comment: 'Commentaire' };
export const NETWORK: Record<string, string> = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' };

const d = {
  list: [] as Draft[],
  confirmDelete: null as string | null,
  busy: new Set<string>(),
};

let notify: (msg: string, kind?: 'info' | 'error') => void = () => {};
let blogSites: (gameId: string) => { id: string; label: string }[] = () => [];

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const ROOT = '#view-drafts';
export const key = (x: Draft) => `${x.gameId}|${x.id}`;
export const md = (t: string) => DOMPurify.sanitize(marked.parse(t, { async: false }) as string);

/** Attend ton clic : un post écrit pas encore validé, ou un message (Discord, Reddit, article, réponse) à relire. */
export const waiting = (x: Draft) => (x.post ? postStep(x) === 'valider' : x.status === 'draft');

/**
 * Ton tour : ce qui ne part pas sans toi. À valider, posts et vidéos à publier toi-même (en retard
 * compris, jusqu'à ce qu'ils soient publiés ou retirés). Tous les projets, ou un seul.
 */
export function turnCount(gameId?: string) {
  const mine = (x: { gameId: string }) => !gameId || x.gameId === gameId;
  const today = todayIso(app.overview?.now ?? new Date().toISOString());
  return (
    d.list.filter((x) => waiting(x) && mine(x)).length +
    duePosts(d.list, today).filter(mine).length +
    (app.overview ? videoTodos(app.overview).filter(mine).length : 0)
  );
}
export const draftList = () => d.list;

/** Les boutons d'un message à relire : l'envoyer, le copier, le marquer publié, l'écarter. */
export function actions(x: Draft) {
  const k = esc(key(x));
  const busy = d.busy.has(key(x)) ? 'disabled' : '';
  const common = `
    <button class="ghost small" data-draft="copy|${k}">Copier</button>
    ${x.status === 'done' ? `<button class="ghost small" data-draft="undo|${k}">Remettre à valider</button>` : `<button class="ghost small" data-draft="done|${k}">Marquer publié</button>`}
    <button class="ghost small danger" data-draft="delete|${k}">${d.confirmDelete === key(x) ? 'Confirmer' : 'Supprimer'}</button>`;
  if (x.status === 'done') return common;
  if (x.channel === 'comment' && x.comment)
    return `<button class="primary small" data-draft="reply|${k}" ${busy}>${icon('send', 14)} Répondre sur ${esc(NETWORK[x.comment.network] ?? x.comment.network)}</button>${common}`;
  if (x.channel === 'discord') return `<button class="primary small" data-draft="discord|${k}" ${busy}>Envoyer sur Discord</button>${common}`;
  if (x.channel === 'reddit') return `<button class="primary small" data-draft="reddit|${k}">Ouvrir sur Reddit (r/${esc(x.target ?? '…')})</button>${common}`;
  const sites = blogSites(x.gameId);
  if (!sites.length) return `<span class="muted">Ajoute un blog WordPress dans les sites du projet pour publier.</span>${common}`;
  const select = `<select data-site-for="${k}">${sites.map((s) => `<option value="${esc(s.id)}" ${x.target === s.id ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select>`;
  return `${select}<button class="small" data-draft="wp-draft|${k}" ${busy}>Envoyer en brouillon</button><button class="primary small" data-draft="wp-publish|${k}" ${busy}>Publier</button>${common}`;
}

/** Commentaire d'origine et réponse modifiable. */
export function commentBlock(x: Draft) {
  const c = x.comment!;
  return `<blockquote class="comment-said"><strong>${esc(c.author)}</strong> ${esc(c.said)}</blockquote>
    <p class="muted">${esc(c.kind ?? 'pas encore lu par Iris')}${c.lang ? ` · ${esc(c.lang)}` : ''} · ${esc(c.post)}</p>
    ${c.note && x.status !== 'done' ? `<p class="comment-note"><span class="blob"></span>${esc(c.note)}</p>` : ''}
    ${x.status === 'done'
      ? `<p><strong>Réponse :</strong> ${esc(x.body)}</p>`
      : `<label class="comment-reply">${c.kind ? 'Réponse proposée par Iris (modifiable)' : 'Ta réponse'}<textarea rows="3" data-reply-for="${esc(key(x))}" ${c.kind ? '' : 'placeholder="Écris ta réponse, ou lance « Analyser les commentaires » dans Échos pour qu’Iris en propose une"'}>${esc(x.body)}</textarea></label>`}`;
}

/** Carte d'un message à relire (réponse, Discord, Reddit, article) : son texte et le bouton qui l'envoie. */
export function card(x: Draft) {
  return `
  <article class="card draft ${x.status === 'done' ? 'done' : ''}" style="--project: ${esc(x.gameColor)}">
    <header>
      <span class="pill">${esc(CHANNEL[x.channel] ?? x.channel)}</span>
      <span class="muted"><span class="project-dot"></span>${esc(x.gameName)}${x.channel === 'reddit' && x.target ? ` · r/${esc(x.target)}` : ''}${x.modified ? ` · ${esc(dateShort(x.modified))}` : ''}</span>
      ${x.status === 'done' ? '<span class="badge published">Publié</span>' : '<span class="badge">À valider</span>'}
    </header>
    <h3>${esc(x.title)}</h3>
    ${x.comment ? commentBlock(x) : `<details ${x.status === 'done' ? '' : 'open'}><summary>Texte</summary><div class="md">${md(x.body)}</div></details>`}
    ${x.url ? `<p><a href="${esc(x.url)}" data-link>${esc(x.url)}</a></p>` : ''}
    <div class="draft-actions">${actions(x)}</div>
  </article>`;
}

/** Aujourd'hui se dessine dans today.ts, qui s'inscrit ici (sans import circulaire). */
let paint = () => {};
export const setDraftsPainter = (fn: () => void) => (paint = fn);
export const renderDrafts = () => paint();

export async function loadDrafts() {
  try {
    d.list = await api.drafts();
  } catch (e) {
    notify(String(e), 'error');
  }
}

export function initDrafts(toast: typeof notify, blogs: typeof blogSites, changed: () => void) {
  notify = toast;
  blogSites = blogs;
  const root = $(ROOT);
  root.addEventListener('click', async (ev) => {
    const t = ev.target as HTMLElement;
    const btn = t.closest<HTMLElement>('[data-draft]');
    if (!btn) return;
    const [action, gameId, id] = btn.dataset.draft!.split('|');
    const x = d.list.find((y) => y.gameId === gameId && y.id === id);
    if (!x) return;
    const k = key(x);
    try {
      if (action === 'copy') {
        await navigator.clipboard.writeText(`${x.title}\n\n${x.body}`);
        notify('Texte copié');
        return;
      }
      if (action === 'dismiss') {
        await api.draftDelete(gameId, id);
        notify('Écarté (copie dans data/trash)');
      } else if (action === 'delete') {
        if (d.confirmDelete !== k) {
          d.confirmDelete = k;
          renderDrafts();
          return;
        }
        await api.draftDelete(gameId, id);
        d.confirmDelete = null;
        notify('Écarté (copie dans data/trash)');
      } else if (action === 'done' || action === 'undo') {
        await api.draftMark(gameId, id, action === 'done');
      } else if (action === 'reddit' && x.redditUrl) {
        await openUrl(x.redditUrl);
        notify('Reddit est ouvert avec le post pré-rempli : vérifie les règles de la communauté, publie, puis clique « Marquer publié ».');
        return;
      } else if (action === 'reply') {
        const text = root.querySelector<HTMLTextAreaElement>(`[data-reply-for="${CSS.escape(k)}"]`)?.value ?? x.body;
        d.busy.add(k);
        renderDrafts();
        await api.draftCommentSend(gameId, id, text);
        notify(`Réponse envoyée sur ${NETWORK[x.comment?.network ?? ''] ?? 'le réseau'}`);
      } else if (action === 'discord') {
        d.busy.add(k);
        renderDrafts();
        await api.draftDiscord(gameId, id);
        notify('Envoyé sur Discord');
      } else if (action === 'wp-draft' || action === 'wp-publish') {
        const site = root.querySelector<HTMLSelectElement>(`[data-site-for="${CSS.escape(k)}"]`)?.value ?? '';
        d.busy.add(k);
        renderDrafts();
        const url = await api.draftPublish(gameId, id, site, action === 'wp-publish');
        notify(action === 'wp-publish' ? `Article publié : ${url}` : 'Article envoyé en brouillon sur WordPress');
      }
    } catch (e) {
      notify(String(e), 'error');
    } finally {
      d.busy.delete(k);
    }
    await loadDrafts();
    renderDrafts();
    changed();
  });
}

/** « Écarter » demande une confirmation : le libellé du bouton d'un brouillon. */
export const deleteLabel = (x: Draft) => (d.confirmDelete === key(x) ? 'Confirmer' : 'Écarter');
