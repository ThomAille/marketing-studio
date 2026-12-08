import { openUrl } from '@tauri-apps/plugin-opener';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { api, type Draft, type Item } from './api';
import { FORMAT_CHIP } from './editorBar';
import { addDays, dateShort, esc, hookHtml, todayIso } from './format';
import { icon } from './icons';
import { cleanTitle, howChip, postStep, stepChip, type Step } from './lexicon';
import { alertsSection, handSection } from './planning';
import { todoPostRow } from './posts';
import { app, rerender } from './state';
import { toneOf } from './week';

const CHANNEL: Record<string, string> = { reddit: 'Reddit', discord: 'Discord', article: 'Article', comment: 'Commentaire' };
const NETWORK: Record<string, string> = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' };

const d = {
  list: [] as Draft[],
  confirmDelete: null as string | null,
  busy: new Set<string>(),
};

let notify: (msg: string, kind?: 'info' | 'error') => void = () => {};
let blogSites: (gameId: string) => { id: string; label: string }[] = () => [];

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const ROOT = '#view-drafts';
const key = (x: Draft) => `${x.gameId}|${x.id}`;
const md = (t: string) => DOMPurify.sanitize(marked.parse(t, { async: false }) as string);

/** Attend ton clic : un post écrit pas encore validé, ou un message (Discord, Reddit, article, réponse) à relire. */
const waiting = (x: Draft) => (x.post ? postStep(x) === 'valider' : x.status === 'draft');

/** Ce qui attend ton clic, tous projets confondus (la pastille du rail). */
export const pendingCount = () => d.list.filter(waiting).length;
export const draftList = () => d.list;

/** Menu latéral : filtres par canal. */
export function draftsSidebar() {
  const pending = d.list.filter(waiting);
  const count = (c: string) => pending.filter((x) => keepFor(c, x)).length;
  const row = (c: string, ic: 'inbox' | 'message' | 'share' | 'book' | 'megaphone', label: string) =>
    `<button class="side-item ${app.draftChannel === c ? 'active' : ''}" data-draft-channel="${c}">${icon(ic, 15)}<span class="label">${label}</span><span class="count">${count(c)}</span></button>`;
  return `
    <div class="side-head"><h2>${icon('inbox', 16)} Aujourd’hui</h2><p>Ce qui attend ton clic dans tous les projets : à valider, à publier depuis ton téléphone, à régler. Le reste part tout seul.</p></div>
    <div class="side-group"><div class="side-label">À valider</div>
      ${row('all', 'inbox', 'Tout')}
      ${row('posts', 'megaphone', 'Posts')}
      ${row('comment', 'message', 'Commentaires')}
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
function commentBlock(x: Draft) {
  const c = x.comment!;
  return `<blockquote class="comment-said"><strong>${esc(c.author)}</strong> ${esc(c.said)}</blockquote>
    <p class="muted">${esc(c.kind ?? 'commentaire')}${c.lang ? ` · ${esc(c.lang)}` : ''} · ${esc(c.post)}</p>
    ${x.status === 'done'
      ? `<p><strong>Réponse :</strong> ${esc(x.body)}</p>`
      : `<label class="comment-reply">Réponse proposée par Claude (modifiable)<textarea rows="3" data-reply-for="${esc(key(x))}">${esc(x.body)}</textarea></label>`}`;
}

/** Filtre du menu : un canal, « posts » (tous les posts pour un réseau) ou tout. */
const keepFor = (c: string, x: Draft) => c === 'all' || (c === 'posts' ? x.post : x.channel === c);

/** Carte d'un message à relire (réponse, Discord, Reddit, article) : son texte et le bouton qui l'envoie. */
function card(x: Draft) {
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

const LONG = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

/** Étape d'une vidéo du Planning, avec les mêmes mots que Contenus. */
const videoStep = (i: Item): Step => {
  const t = toneOf(i);
  return t === 'pub' ? 'publie' : t === 'fail' ? 'echec' : 'programme';
};

/** Aujourd'hui et demain : vidéos et posts, dans l'ordre de l'heure. Un clic ouvre le contenu. */
function timeline(today: string) {
  const tomorrow = addDays(today, 1);
  const label = (date: string) => (date === today ? 'auj.' : 'dem.');
  const lines: { at: string; html: string }[] = [];
  for (const day of app.overview?.days ?? []) {
    if (day.date !== today && day.date !== tomorrow) continue;
    for (const i of day.items) {
      if (app.hidden.has(i.gameId)) continue;
      const t = toneOf(i);
      lines.push({
        at: `${day.date} ${i.localTime ?? ''}`,
        html: `<button class="tl-row" data-open="${esc(i.key)}" style="--project:${esc(i.gameColor)}">
          <span class="mono">${label(day.date)} ${esc(i.localTime ?? '')}</span><span class="project-dot"></span>
          <span class="tl-title">${hookHtml(i.hook)}</span>
          <span class="tl-meta"><span class="kc-fmt">${icon('clapper', 12)} Vidéo</span>${stepChip(videoStep(i))}${t === 'hand' ? howChip(false) : ''}</span></button>`,
      });
    }
  }
  for (const x of d.list) {
    if (!x.post || !x.localDate || (x.localDate !== today && x.localDate !== tomorrow) || app.hidden.has(x.gameId)) continue;
    const step = postStep(x);
    const [ic, fmt] = FORMAT_CHIP[x.format] ?? ['file', x.format];
    lines.push({
      at: `${x.localDate} ${x.localTime ?? ''}`,
      html: `<button class="tl-row" data-open-post="${esc(key(x))}" style="--project:${esc(x.gameColor)}">
        <span class="mono">${label(x.localDate)} ${esc(x.localTime ?? '')}</span><span class="project-dot"></span>
        <span class="tl-title">${esc(cleanTitle(x.title, x.format))}</span>
        <span class="tl-meta"><span class="kc-fmt">${icon(ic, 12)} ${esc(fmt)}</span>${stepChip(step)}${step === 'programme' ? howChip(x.auto) : ''}</span></button>`,
    });
  }
  if (!lines.length) return '<p class="kcol-empty">Rien de prévu aujourd’hui ni demain.</p>';
  return `<div class="today-tl">${lines.sort((a, b) => a.at.localeCompare(b.at)).map((l) => l.html).join('')}</div>`;
}

/** La semaine en une phrase, si le Planning affiche la semaine en cours. */
function weekCard(today: string) {
  const ov = app.overview;
  if (!ov?.days.some((x) => x.date === today)) return '';
  const week = new Set(ov.days.map((x) => x.date));
  const steps = [
    ...ov.days.flatMap((x) => x.items).filter((i) => !app.hidden.has(i.gameId)).map(videoStep),
    ...d.list.filter((x) => x.post && x.localDate && week.has(x.localDate) && !app.hidden.has(x.gameId)).map((x) => postStep(x)),
  ];
  const n = (s: Step) => steps.filter((x) => x === s).length;
  const parts = [
    `${n('publie')} publié${n('publie') > 1 ? 's' : ''}`,
    `${n('programme')} programmé${n('programme') > 1 ? 's' : ''}`,
    `${n('valider')} à valider`,
    n('echec') ? `${n('echec')} en échec` : 'aucun échec',
  ];
  return `<div class="card today-aside-card"><p class="eyebrow">Cette semaine</p>
    <strong class="today-big">${steps.length} contenu${steps.length > 1 ? 's' : ''}</strong>
    <span class="hint">${parts.join(' · ')}</span>
    <button class="small" data-go="planning">${icon('calendar', 13)} Voir le planning</button></div>`;
}

function commentsCard() {
  const n = d.list.filter((x) => x.channel === 'comment' && x.status === 'draft').length;
  return `<div class="card today-aside-card"><p class="eyebrow">Commentaires</p>
    <span class="hint">${n ? `${n} réponse${n > 1 ? 's' : ''} à relire, dans À valider.` : 'Aucune réponse à relire.'} Ce que Claude envoie seul se règle dans <button class="link-btn" data-settings-section="comments">Réglages › Commentaires</button>.</span></div>`;
}

function view() {
  const ov = app.overview;
  const now = ov ? new Date(ov.now) : new Date();
  const today = todayIso(now.toISOString());
  const keep = (x: Draft) => keepFor(app.draftChannel, x);
  const pending = d.list.filter((x) => waiting(x) && keep(x));
  const del = (x: Draft) => (d.confirmDelete === key(x) ? 'Confirmer' : 'Écarter');
  const rows = pending.map((x) => (x.post ? todoPostRow(x, today, del(x)) : card(x))).join('');
  const sent = d.list.filter((x) => !x.post && x.status === 'done' && keep(x)).slice(0, 20);
  const fix = alertsSection();
  const n = pending.length;
  return `<div class="page today">
  <header class="page-head">
    <div><p class="eyebrow">Aujourd’hui · ${esc(LONG.format(now))}</p>
      <h1>${n ? `${n} contenu${n > 1 ? 's attendent' : ' attend'} ton clic` : 'Rien à valider'}</h1>
      <p class="lead">${n ? 'Valide d’ici, ou ouvre un contenu pour le retoucher avec Claude. Rien ne part sans ton clic.' : 'Ce que tu as validé part à son heure. Un nouveau contenu se crée dans le projet, depuis Contenus.'}</p></div>
  </header>
  <div class="today-grid">
    <div class="today-main">
      ${app.projects.length ? '' : `<section class="card first-card">
        <span class="wz-ic">${icon('plus', 22)}</span>
        <div><h2>Crée ton premier projet</h2><p>Quatre questions : ce que c’est, où tu publies, ce que tu publies, ce que Claude peut lire. Deux minutes.</p></div>
        <button class="primary" data-new-project>${icon('sparkles', 14)} Commencer</button>
      </section>`}
      <section class="today-block"><h2>À valider <span class="count">${n}</span></h2>
        ${n ? `<div class="today-list">${rows}</div>` : '<p class="kcol-empty">Rien n’attend ta relecture.</p>'}</section>
      ${handSection()}
      ${fix ? `<section class="today-block"><h2>À régler</h2>${fix}</section>` : ''}
      <section class="today-block"><h2>Aujourd’hui et demain</h2>${timeline(today)}</section>
      ${sent.length ? `<details class="today-block"><summary><h2>Déjà envoyés <span class="count">${sent.length}</span></h2></summary>${sent.map(card).join('')}</details>` : ''}
    </div>
    <aside class="today-aside">${weekCard(today)}${commentsCard()}</aside>
  </div>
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

export function initDrafts(toast: typeof notify, blogs: typeof blogSites, changed: () => void) {
  notify = toast;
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
