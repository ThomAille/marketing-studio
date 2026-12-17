import type { Draft, Project, Strategy } from './api';
import type { CalendarPost, DraftSummary, Listing } from './atelierApi';
import { thumbOf } from './atelierView';
import { createButton, KIND_OF, kindOf } from './createView';
import { FORMAT_CHIP } from './editorBar';
import { dateShort, esc, fileUrl, hookHtml, plainHook } from './format';
import { icon } from './icons';
import { cleanTitle, howChip, postStep, stepChip, whenOf, type Step } from './lexicon';
import { netName } from './posts';
import { currentProject } from './state';
import { keptOf, noteKept, stockView } from './stock';
import { netAbbr } from './turn';

/**
 * Contenus : le tableau d'un projet, de l'idée à la publication, tous formats confondus.
 * Idées → Brouillons → À valider → Programmés (avec la file d'attente des vidéos) → Publiés. Au-dessus, ce qui
 * est validé sans date : « En stock » (stock.ts).
 */

type Col = Exclude<Step, 'echec' | 'stock'>;
const COLS: { id: Col; label: string; help: string; own: 'iris' | 'you' | 'mix' | 'done' }[] = [
  { id: 'idee', label: 'Idées', help: 'En réserve. Choisis-en une, Iris l’écrit.', own: 'iris' },
  { id: 'brouillon', label: 'Iris écrit', help: 'Texte, visuels et son en préparation.', own: 'iris' },
  { id: 'valider', label: 'À valider', help: 'Rien ne part sans ton accord.', own: 'you' },
  { id: 'programme', label: 'Prêts', help: 'Validés et datés. Chacun dit qui publie.', own: 'mix' },
  { id: 'publie', label: 'Publiés', help: 'Partis. Les chiffres arrivent dans Échos.', own: 'done' },
];
/** Qui a la main dans une colonne : Iris, toi, l'un ou l'autre, ou c'est fait. */
const OWNER = {
  iris: '<span class="who-chip iris"><span class="blob"></span>Iris</span>',
  you: `<span class="who-chip you">${icon('hand', 11)}Toi</span>`,
  mix: '<span class="who-chip iris"><span class="blob"></span>Iris ou toi</span>',
  done: `<span class="who-chip done">${icon('check', 11)}Fait</span>`,
};
const FORMATS = ['video', 'carousel', 'story', 'image', 'text'] as const;
const PLURAL: Record<string, string> = { video: 'Vidéos', carousel: 'Carrousels', story: 'Stories', image: 'Images', text: 'Posts texte' };

/** Le filtre de format (gardé par projet) et la recherche. */
export const B = { q: '' };
export const filterOf = (p: string) => localStorage.getItem(`contenus-filter:${p}`) ?? 'tous';

type Card = { col: Col; format: string; title: string; sort: string; html: string };

/** Pastille de réseau (maquette) : point violet quand Iris publie, ambre quand c'est toi. */
const net = (key: string, auto: boolean) => `<span class="net ${auto ? '' : 'you'}" title="${esc(netName(key))}"><i></i>${esc(netAbbr(key))}</span>`;
const IRIS_WRITES = '<span class="how auto"><span class="blob"></span> Iris écrit</span>';
/** Programmé par l'utilisateur lui-même, dans l'app du réseau. */
const OUTSIDE = `<span class="how">${icon('check', 11)} programmé dans l’app</span>`;
/** Une fiche : vignette, format, titre et date ; en bas, les réseaux et où elle en est. */
const cardHtml = (open: string, thumb: string, format: string, title: string, when: string, foot: string, extra = '', caption = '') =>
  `<button class="kc" ${open}${extra}>
      <span class="kc-r">${thumb}<span class="kc-main">${fmt(format)}<span class="kc-tt">${title}</span>${caption ? `<small class="kc-cap">« ${esc(caption)} »</small>` : ''}${when ? `<small class="kc-when">${when}</small>` : ''}</span></span>
      ${foot ? `<span class="kc-f">${foot}</span>` : ''}</button>`;

const fmt = (format: string) => {
  const [ic, label] = FORMAT_CHIP[format] ?? ['file', format];
  return `<span class="kc-fmt">${icon(ic, 12)} ${esc(label)}</span>`;
};

function postCard(p: Project, d: Draft): Card {
  const step = postStep(d);
  const col: Col = step === 'echec' || step === 'stock' ? 'programme' : step;
  const first = d.slides[0];
  const thumb = d.format === 'text'
    ? d.imageSrc ? `<span class="kc-thumb"><img src="${fileUrl(d.imageSrc)}" alt="" loading="lazy" /></span>` : `<span class="kc-thumb text">${icon('file', 14)}</span>`
    : `<span class="kc-thumb" style="--project:${esc(p.color)}">${first?.imageSrc ? `<img src="${fileUrl(first.imageSrc)}" alt="" loading="lazy" />` : icon(FORMAT_CHIP[d.format]?.[0] ?? 'image', 14)}</span>`;
  const when =
    step === 'publie' || step === 'programme' || step === 'echec' ? esc(whenOf(d))
    : step === 'valider' ? (d.when ? (d.when === 'stock' ? 'pour le stock' : 'part dès que tu valides') : d.localDate ? `${d.planned ? 'prochain créneau' : 'prévu'} ${esc(whenOf(d))}` : 'pas encore de date')
    : 'pas encore écrit';
  const status = step === 'echec' ? stepChip('echec') : step === 'programme' ? (d.outside ? OUTSIDE : howChip(d.auto)) : step === 'brouillon' ? IRIS_WRITES : '';
  const title = cleanTitle(d.title, d.format);
  return {
    col, format: d.format, title, sort: d.slot ?? d.modified ?? '',
    html: cardHtml(`data-cs-open="${esc(d.id)}"`, thumb, d.format, esc(title), when, `${net(d.channel, d.auto)}${status}`),
  };
}

/** Les accroches portées par plusieurs contenus : leurs fiches montrent aussi le début de la légende. */
function sameHooks(listing: Listing | null) {
  const seen = new Map<string, number>();
  for (const x of [...(listing?.calendar ?? []), ...(listing?.drafts ?? [])])
    if (x.shown && x.hook) seen.set(plainHook(x.hook), (seen.get(plainHook(x.hook)) ?? 0) + 1);
  return (x: { hook: string | null; caption: string }) => ((seen.get(plainHook(x.hook ?? '')) ?? 0) > 1 ? x.caption : '');
}
type Caption = ReturnType<typeof sameHooks>;

/** Une nouvelle version d'un contenu déjà sorti le dit sur sa fiche. */
const already = (published: string | null) => (published ? `déjà publiée le ${esc(dateShort(published))}` : '');
const lines = (...parts: string[]) => parts.filter(Boolean).join('<br>');

/** La version en cours d'une vidéo : en écriture, ou modifiée et pas encore validée. */
function videoDraftCard(p: Project, d: DraftSummary, caption: Caption): Card {
  const col: Col = d.postId || (d.hook && d.scenes) ? 'valider' : 'brouillon';
  const title = d.hook ? plainHook(d.hook) : 'Nouvelle vidéo';
  return {
    col, format: 'video', title, sort: d.updatedAt ?? '',
    html: cardHtml(`data-atelier-open="${esc(d.id)}"`, `<span class="kc-thumb video">${thumbOf(p, d.image)}</span>`, 'video',
      d.hook ? hookHtml(d.hook) : '<span class="muted">Pas encore écrite</span>',
      lines(`${d.postId ? 'modifiée le ' : ''}${esc(dateShort(d.updatedAt))} · ${d.scenes} scène${d.scenes > 1 ? 's' : ''}`,
        d.leaving ? `<span class="warn-text">sans ton accord, la version d’avant part le ${esc(dateShort(d.leaving))}</span>` : already(d.published)),
      `${col === 'brouillon' ? IRIS_WRITES : ''}${d.postId || d.published ? '<span class="how">nouvelle version</span>' : ''}${d.openNotes ? `<span class="how">${d.openNotes} retour${d.openNotes > 1 ? 's' : ''}</span>` : ''}`,
      '', caption(d)),
  };
}

const videoOpen = (c: CalendarPost) => `data-atelier-post="${esc(c.id)}"`;

/** Une vidéo du calendrier : proposée (à valider), validée, programmée, partie, ou en échec. */
function videoCard(p: Project, c: CalendarPost, caption: Caption): Card {
  const card = (col: Col, when: string, foot: string, title: string): Card => ({
    col, format: 'video', title: plainHook(c.hook), sort: c.slot ?? c.planned ?? (col === 'programme' ? '9' : ''),
    html: cardHtml(videoOpen(c), `<span class="kc-thumb video">${thumbOf(p, c.image)}</span>`, 'video', hookHtml(c.hook), when, foot, ` title="${title}"`, caption(c)),
  });
  const at = c.slot ? esc(dateShort(c.slot)) : '';
  if (c.status === 'pending')
    return card('valider', lines('proposée par Iris, pas encore validée', already(c.published)), `<span class="how main">${icon('hand', 12)} à valider</span>`, 'Proposée : ouvre-la pour la relire, la retoucher et la valider');
  if (c.status === 'planned')
    return card('programme', lines(c.planned ? `prévue le ${esc(dateShort(c.planned))}` : 'en attente d’un créneau libre', already(c.published)),
      `<span class="how">${icon('check', 11)} validée</span>`, 'Validée : elle prend ce créneau libre. Ouvre-la pour la relire ou la retoucher');
  if (c.status === 'published') return card('publie', at, '', 'Ouvrir : la modifier en fait une nouvelle version');
  const hand = p.validation === 'hand';
  return card('programme', lines(at, already(c.published)), c.status === 'failed' ? stepChip('echec') : c.outside ? OUTSIDE : howChip(!hand), 'Ouvrir dans l’éditeur');
}

/** Les vidéos validées qui ont leur fiche dans « Prêts » : les prochaines à partir, les nouvelles versions et
 * celles qu'on vient de valider. Ce qu'on valide se retrouve tout de suite, sans ouvrir la file. */
const NEXT = 4;
const JUST_VALIDATED = 48 * 3600_000;
const upFront = (queue: CalendarPost[]) =>
  new Set(queue.filter((c, i) => i < NEXT || c.published || (c.validatedAt && Date.now() - Date.parse(c.validatedAt) < JUST_VALIDATED)).map((c) => c.id));

/** Le reste de la file d'attente : vidéos validées, qui prennent ensuite les créneaux libres. */
function queueCard(p: Project, queue: CalendarPost[], rank: (c: CalendarPost) => number) {
  if (!queue.length) return '';
  return `<details class="kc queue"><summary><span class="kc-tt">${icon('listChecks', 13)} Ensuite · ${queue.length} vidéo${queue.length > 1 ? 's' : ''}</span>
      <span class="hint">Validées : elles prennent les créneaux libres suivants, dans l’ordre.</span><span class="link-btn">Voir la file</span></summary>
    <div class="kc-queue">${queue
      .map((c) => `<button class="kc-row" ${videoOpen(c)} ${c.planned ? `title="Prévue le ${esc(dateShort(c.planned))}"` : ''}><span class="mono">${rank(c)}</span><span class="kc-thumb video small">${thumbOf(p, c.image)}</span><span>${hookHtml(c.hook)}</span></button>`)
      .join('')}</div></details>`;
}

function ideaCards(s: Strategy | null, videos: boolean) {
  const pillars = s?.content?.pillars ?? [];
  return (s?.ideas?.ideas ?? [])
    .filter((i) => i.status !== 'faite' && KIND_OF[i.format?.toLowerCase()] && (videos || KIND_OF[i.format.toLowerCase()] !== 'video'))
    .sort((a, b) => Number(b.status === 'retenue') - Number(a.status === 'retenue'))
    .map((i): Card => {
      const kind = KIND_OF[i.format.toLowerCase()];
      return {
        col: 'idee', format: kind, title: i.title, sort: '',
        html: `<div class="kc idea"><span class="kc-m">${fmt(kind)}${i.platform ? `<span>${esc(netName(i.platform))}</span>` : ''}${i.status === 'retenue' ? `<span title="Retenue">${icon('star', 11)}</span>` : ''}</span>
          <span class="kc-tt">${esc(i.title)}</span>
          <small class="kc-when">${esc(pillars.find((x) => x.id === i.pillar)?.name ?? i.pillar ?? '')}</small>
          <button class="magic small kc-go" data-create-idea="${esc(i.id)}" title="Créer ${esc(kindOf(kind)?.a ?? '')} à partir de cette idée">${icon('sparkles', 12)} Écrire</button></div>`,
      };
    });
}

/** La page Contenus d'un projet. `listing` : ses vidéos (null pour un projet sans vidéo). */
export function boardView(p: Project, drafts: Draft[], listing: Listing | null, s: Strategy | null, videos: boolean) {
  const posts = drafts.filter((d) => d.gameId === p.id && d.post && ['text', 'carousel', 'image', 'story'].includes(d.format) && postStep(d) !== 'stock');
  const q = B.q.trim().toLowerCase();
  const calendar = (listing?.calendar ?? []).filter((c) => c.shown && c.status !== 'stock');
  const stock = keptOf(p, drafts, listing);
  const waiting = calendar.filter((c) => c.status === 'planned').sort((a, b) => (a.planned ?? '9').localeCompare(b.planned ?? '9'));
  const front = upFront(waiting);
  // Une recherche regarde toute la file.
  const queue = q ? [] : waiting.filter((c) => !front.has(c.id));
  const later = new Set(queue.map((c) => c.id));
  const caption = sameHooks(listing);
  const all: Card[] = [
    ...ideaCards(s, videos),
    ...posts.map((d) => postCard(p, d)),
    ...(listing?.drafts ?? []).filter((d) => d.shown).map((d) => videoDraftCard(p, d, caption)),
    ...calendar.filter((c) => !later.has(c.id)).map((c) => videoCard(p, c, caption)),
  ];
  const filter = filterOf(p.id);
  const match = (c: { format: string; title: string }) => (filter === 'tous' || c.format === filter) && (!q || c.title.toLowerCase().includes(q));
  const shown = all.filter(match);
  const kept = stock.filter(match);
  noteKept(p, kept);
  const formats = FORMATS.filter((f) => (videos || f !== 'video') && (f === 'video' || [...all, ...stock].some((c) => c.format === f) || p.formats.includes(f === 'image' ? 'photo' : f)));
  const count = (f: string) => [...all, ...stock].filter((c) => f === 'tous' || c.format === f).length + (f === 'tous' || f === 'video' ? queue.length : 0);
  const chips = [['tous', 'Tous'], ...formats.map((f) => [f, PLURAL[f]])]
    .map(([id, label]) => `<button class="chip-btn ${filter === id ? 'on' : ''}" data-board-filter="${id}">${id === 'tous' ? '' : icon(FORMAT_CHIP[id][0], 12)} ${esc(label)} <span class="mono">${count(id)}</span></button>`)
    .join('');
  const withQueue = videos && (filter === 'tous' || filter === 'video') && !q;
  const cols = COLS.map((col) => {
    let items = shown.filter((c) => c.col === col.id);
    if (col.id === 'programme') items.sort((a, b) => a.sort.localeCompare(b.sort));
    else if (col.id === 'publie') items = items.sort((a, b) => b.sort.localeCompare(a.sort));
    else if (col.id !== 'idee') items.sort((a, b) => b.sort.localeCompare(a.sort));
    const more = col.id === 'publie' && items.length > 6 ? items.length - 6 : 0;
    const cap = col.id === 'publie' || col.id === 'idee' ? 6 : items.length;
    const list = items.slice(0, cap).map((c) => c.html).join('');
    const extra =
      col.id === 'idee' ? `${items.length > cap ? `<button class="ghost small kc-more" data-page="calendar">${icon('idea', 13)} Les ${items.length} idées</button>` : ''}<button class="ghost small kc-more" data-create-open="${esc(p.id)}">${icon('sparkles', 13)} Iris, propose-m’en d’autres</button>`
      : col.id === 'programme' && withQueue ? queueCard(p, queue, (c) => waiting.indexOf(c) + 1)
      : col.id === 'publie' ? `<button class="ghost small kc-more" data-page="review">${icon('chart', 13)} ${more ? `${more} de plus : tous les échos` : 'Tous les échos'}</button>`
      : '';
    const n = items.length + (col.id === 'programme' && withQueue ? queue.length : 0);
    return `<div class="kcol st-${col.id} own-${col.own}"><div class="kcol-head"><span class="kcol-row">${col.label} <span class="mono">${n}</span>${OWNER[col.own]}</span><p>${col.help}</p></div>
      ${list || (extra ? '' : '<p class="kcol-empty">Rien ici.</p>')}${extra}</div>`;
  }).join('');
  return `<div class="page board-page" style="--project:${esc(p.color)}">
    <header class="page-head">
      <div><h1>Contenus</h1>
        <p class="lead">De l’idée au post publié, tous formats confondus. Chaque colonne dit qui a la main.</p></div>
      <div class="page-actions">${createButton(p, 'magic')}</div>
    </header>
    <div class="board-filters">${chips}<span class="bar-spacer"></span>
      <label class="board-search">${icon('search', 14)}<input type="search" data-board-search placeholder="Chercher un titre" value="${esc(B.q)}" /></label></div>
    ${listing === null && videos ? '<p class="muted">Chargement des vidéos…</p>' : ''}
    ${stockView(p, kept)}
    <div class="board">${cols}</div>
  </div>`;
}

/** Filtre et recherche ; `rerender` redessine la page. */
export function initBoard(rerender: () => void) {
  document.addEventListener('click', (ev) => {
    const f = (ev.target as HTMLElement).closest<HTMLElement>('[data-board-filter]');
    if (!f || !document.querySelector('.board-page')) return;
    const id = currentProject()?.id;
    if (id) localStorage.setItem(`contenus-filter:${id}`, f.dataset.boardFilter!);
    rerender();
  });
  document.addEventListener('input', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (!t.matches('[data-board-search]')) return;
    B.q = t.value;
    const at = t.selectionStart;
    rerender();
    const again = document.querySelector<HTMLInputElement>('[data-board-search]');
    if (again && again !== t) {
      again.focus();
      again.setSelectionRange(at, at);
    }
  });
}
