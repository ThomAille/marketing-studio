import { openUrl } from '@tauri-apps/plugin-opener';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { api, type Draft, type Project } from './api';
import { dateShort, esc } from './format';
import { icon } from './icons';
import { app, rerender } from './state';

const CHANNEL: Record<string, string> = { reddit: 'Reddit', discord: 'Discord', article: 'Article' };

const d = {
  list: [] as Draft[],
  confirmDelete: null as string | null,
  busy: new Set<string>(),
};

let notify: (msg: string, kind?: 'info' | 'error') => void = () => {};
let getProjects: () => Project[] = () => [];
let ask: (gameId: string | null, prompt: string) => void = () => {};
let blogSites: (gameId: string) => { id: string; label: string }[] = () => [];

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const ROOT = '#view-drafts';
const key = (x: Draft) => `${x.gameId}|${x.id}`;
const md = (t: string) => DOMPurify.sanitize(marked.parse(t, { async: false }) as string);

export const pendingCount = () => d.list.filter((x) => x.status !== 'done').length;

/** Menu latéral : filtres par canal. */
export function draftsSidebar() {
  const pending = d.list.filter((x) => x.status !== 'done');
  const count = (c: string) => pending.filter((x) => c === 'all' || x.channel === c).length;
  const row = (c: string, ic: 'inbox' | 'message' | 'share' | 'book', label: string) =>
    `<button class="side-item ${app.draftChannel === c ? 'active' : ''}" data-draft-channel="${c}">${icon(ic, 15)}<span class="label">${label}</span><span class="count">${count(c)}</span></button>`;
  return `
    <div class="side-head"><h2>${icon('inbox', 16)} À valider</h2><p>Ce que l'assistant a préparé pour Discord, Reddit et ton blog. Rien ne part sans ton clic.</p></div>
    <div class="side-group"><div class="side-label">Canaux</div>
      ${row('all', 'inbox', 'Tout')}
      ${row('discord', 'message', 'Discord')}
      ${row('reddit', 'share', 'Reddit')}
      ${row('article', 'book', 'Articles')}
    </div>`;
}

function actions(x: Draft) {
  const k = esc(key(x));
  const busy = d.busy.has(key(x)) ? 'disabled' : '';
  const common = `
    <button class="ghost small" data-draft="copy|${k}">Copier</button>
    ${x.status === 'done' ? `<button class="ghost small" data-draft="undo|${k}">Remettre à valider</button>` : `<button class="ghost small" data-draft="done|${k}">Marquer publié</button>`}
    <button class="ghost small danger" data-draft="delete|${k}">${d.confirmDelete === key(x) ? 'Confirmer' : 'Supprimer'}</button>`;
  if (x.status === 'done') return common;
  if (x.channel === 'discord') return `<button class="primary small" data-draft="discord|${k}" ${busy}>Envoyer sur Discord</button>${common}`;
  if (x.channel === 'reddit') return `<button class="primary small" data-draft="reddit|${k}">Ouvrir sur Reddit (r/${esc(x.target ?? '…')})</button>${common}`;
  const sites = blogSites(x.gameId);
  if (!sites.length) return `<span class="muted">Ajoute un blog WordPress dans les sites du projet pour publier.</span>${common}`;
  const select = `<select data-site-for="${k}">${sites.map((s) => `<option value="${esc(s.id)}" ${x.target === s.id ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select>`;
  return `${select}<button class="small" data-draft="wp-draft|${k}" ${busy}>Envoyer en brouillon</button><button class="primary small" data-draft="wp-publish|${k}" ${busy}>Publier</button>${common}`;
}

function card(x: Draft) {
  return `
  <article class="card draft ${x.status === 'done' ? 'done' : ''}" style="--project: ${esc(x.gameColor)}">
    <header>
      <span class="pill">${esc(CHANNEL[x.channel] ?? x.channel)}</span>
      <span class="muted"><span class="project-dot"></span>${esc(x.gameName)}${x.channel === 'reddit' && x.target ? ` · r/${esc(x.target)}` : ''}${x.modified ? ` · ${esc(dateShort(x.modified))}` : ''}</span>
      ${x.status === 'done' ? '<span class="badge published">Publié</span>' : '<span class="badge">À valider</span>'}
    </header>
    <h3>${esc(x.title)}</h3>
    <details ${x.status === 'done' ? '' : 'open'}><summary>Texte</summary><div class="md">${md(x.body)}</div></details>
    ${x.url ? `<p><a href="${esc(x.url)}" data-link>${esc(x.url)}</a></p>` : ''}
    <div class="draft-actions">${actions(x)}</div>
  </article>`;
}

function view() {
  const projects = getProjects();
  const keep = (x: Draft) => app.draftChannel === 'all' || x.channel === app.draftChannel;
  const pending = d.list.filter((x) => x.status !== 'done' && keep(x));
  const done = d.list.filter((x) => x.status === 'done' && keep(x));
  return `<div class="page">
  <header class="page-head">
    <div><p class="eyebrow">À valider</p><h1>${pending.length ? `${pending.length} brouillon${pending.length > 1 ? 's' : ''} à relire` : 'Rien à relire'}</h1>
      <p class="lead">L’assistant écrit, tu relis, tu publies. Discord part par webhook, Reddit s’ouvre pré-rempli, les articles vont sur WordPress.</p></div>
    <div class="page-actions">${projects.map((p) => `<button class="small" data-ask-draft="${esc(p.id)}"><span class="project-dot" style="--project:${esc(p.color)}"></span>Brouillon pour ${esc(p.name)}</button>`).join('')}</div>
  </header>
  ${pending.length ? pending.map(card).join('') : '<p class="empty">Demande à l’assistant une annonce Discord, un post Reddit ou un article de blog.</p>'}
  ${done.length ? `<p class="eyebrow">Déjà publiés</p>${done.map(card).join('')}` : ''}
  </div>`;
}

export function renderDrafts() {
  $(ROOT).innerHTML = view();
}

export async function loadDrafts() {
  try {
    d.list = await api.drafts();
  } catch (e) {
    notify(String(e), 'error');
  }
}

export function initDrafts(
  projects: () => Project[],
  toast: typeof notify,
  askAssistant: typeof ask,
  blogs: typeof blogSites,
  changed: () => void,
) {
  getProjects = projects;
  notify = toast;
  ask = askAssistant;
  blogSites = blogs;
  const root = $(ROOT);
  document.addEventListener('click', (ev) => {
    const ch = (ev.target as HTMLElement).closest<HTMLElement>('[data-draft-channel]');
    if (ch) {
      app.draftChannel = ch.dataset.draftChannel!;
      rerender();
    }
  });
  root.addEventListener('click', async (ev) => {
    const t = ev.target as HTMLElement;
    const askBtn = t.closest<HTMLElement>('[data-ask-draft]');
    if (askBtn) {
      const p = getProjects().find((x) => x.id === askBtn.dataset.askDraft);
      ask(p?.id ?? null, `Écris-moi un brouillon pour ${p?.name ?? 'ce projet'} : (Reddit, Discord ou article de blog — précise lequel et le sujet)`);
      return;
    }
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
      if (action === 'delete') {
        if (d.confirmDelete !== k) {
          d.confirmDelete = k;
          renderDrafts();
          return;
        }
        await api.draftDelete(gameId, id);
        d.confirmDelete = null;
        notify('Brouillon supprimé (copie dans data/trash)');
      } else if (action === 'done' || action === 'undo') {
        await api.draftMark(gameId, id, action === 'done');
      } else if (action === 'reddit' && x.redditUrl) {
        await openUrl(x.redditUrl);
        notify('Reddit est ouvert avec le post pré-rempli : vérifie les règles de la communauté, publie, puis clique « Marquer publié ».');
        return;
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
