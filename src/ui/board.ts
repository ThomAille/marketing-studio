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
import { netAbbr } from './turn';

/**
 * Contenus : le tableau d'un projet, de l'idée à la publication, tous formats confondus.
 * Idées → Brouillons → À valider → Programmés (avec la file d'attente des vidéos) → Publiés.
 */

type Col = Exclude<Step, 'echec'>;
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
/** Une fiche : vignette, format, titre et date ; en bas, les réseaux et où elle en est. */
const cardHtml = (open: string, thumb: string, format: string, title: string, when: string, foot: string, extra = '') =>
  `<button class="kc" ${open}${extra}>
      <span class="kc-r">${thumb}<span class="kc-main">${fmt(format)}<span class="kc-tt">${title}</span>${when ? `<small class="kc-when">${when}</small>` : ''}</span></span>
      ${foot ? `<span class="kc-f">${foot}</span>` : ''}</button>`;

const fmt = (format: string) => {
  const [ic, label] = FORMAT_CHIP[format] ?? ['file', format];
  return `<span class="kc-fmt">${icon(ic, 12)} ${esc(label)}</span>`;
};

function postCard(p: Project, d: Draft): Card {
  const step = postStep(d);
  const col: Col = step === 'echec' ? 'programme' : step;
  const first = d.slides[0];
  const thumb = d.format === 'text'
    ? d.imageSrc ? `<span class="kc-thumb"><img src="${fileUrl(d.imageSrc)}" alt="" loading="lazy" /></span>` : `<span class="kc-thumb text">${icon('file', 14)}</span>`
    : `<span class="kc-thumb" style="--project:${esc(p.color)}">${first?.imageSrc ? `<img src="${fileUrl(first.imageSrc)}" alt="" loading="lazy" />` : icon(FORMAT_CHIP[d.format]?.[0] ?? 'image', 14)}</span>`;
  const when =
    step === 'publie' || step === 'programme' || step === 'echec' ? esc(whenOf(d))
    : step === 'valider' ? (d.localDate ? `${d.planned ? 'prochain créneau' : 'prévu'} ${esc(whenOf(d))}` : 'pas encore de date')
    : 'pas encore écrit';
  const status = step === 'echec' ? stepChip('echec') : step === 'programme' ? howChip(d.auto) : step === 'brouillon' ? IRIS_WRITES : '';
  const title = cleanTitle(d.title, d.format);
  return {
    col, format: d.format, title, sort: d.slot ?? d.modified ?? '',
    html: cardHtml(`data-cs-open="${esc(d.id)}"`, thumb, d.format, esc(title), when, `${net(d.channel, d.auto)}${status}`),
  };
}

/** Une vidéo de l'atelier : en cours d'écriture, ou modifiée depuis le calendrier. */
function videoDraftCard(p: Project, d: DraftSummary): Card | null {
  if (d.sent || (d.postId && d.inSync)) return null;
  const col: Col = d.postId || (d.hook && d.scenes) ? 'valider' : 'brouillon';
  const title = d.hook ? plainHook(d.hook) : 'Nouvelle vidéo';
  return {
    col, format: 'video', title, sort: d.updatedAt ?? '',
    html: cardHtml(`data-atelier-open="${esc(d.id)}"`, `<span class="kc-thumb video">${thumbOf(p, d.image)}</span>`, 'video',
      d.hook ? hookHtml(d.hook) : '<span class="muted">Pas encore écrite</span>',
      `${d.postId ? '<span class="warn-text">modifiée depuis le calendrier</span>' : esc(dateShort(d.updatedAt))} · ${d.scenes} scène${d.scenes > 1 ? 's' : ''}`,
      `${col === 'brouillon' ? IRIS_WRITES : ''}${d.openNotes ? `<span class="how">${d.openNotes} retour${d.openNotes > 1 ? 's' : ''}</span>` : ''}`),
  };
}

const videoOpen = (c: CalendarPost) =>
  c.draft ? `data-atelier-open="${esc(c.draft)}"` : `data-atelier-post="${esc(c.id)}|${c.status === 'scheduled' || c.status === 'published' ? 'copy' : 'open'}"`;

/** Une vidéo du calendrier : proposée (à valider), programmée, partie, ou en échec. `editing` : les
 * vidéos de l'éditeur déjà montrées (une proposée qu'on retouche n'apparaît qu'une fois). */
function videoCard(p: Project, c: CalendarPost, editing: Set<string>): Card | null {
  if (c.status === 'planned' || c.status === 'skipped') return null;
  if (c.status === 'pending' && c.draft && editing.has(c.draft)) return null;
  if (c.status === 'pending')
    return {
      col: 'valider', format: 'video', title: plainHook(c.hook), sort: '',
      html: cardHtml(videoOpen(c), `<span class="kc-thumb video">${thumbOf(p, c.image)}</span>`, 'video', hookHtml(c.hook), 'proposée par Iris, pas encore validée',
        `<span class="how main">${icon('hand', 12)} à valider</span>`, ' title="Proposée : ouvre-la pour la relire, la retoucher et la valider"'),
    };
  const col: Col = c.status === 'published' ? 'publie' : 'programme';
  const when = c.slot ? dateShort(c.slot) : '';
  return {
    col, format: 'video', title: plainHook(c.hook), sort: c.slot ?? '',
    html: cardHtml(videoOpen(c), `<span class="kc-thumb video">${thumbOf(p, c.image)}</span>`, 'video', hookHtml(c.hook), esc(when),
      c.status === 'failed' ? stepChip('echec') : c.status === 'published' ? '' : howChip(true),
      ` title="${c.draft ? 'Ouvrir dans l’éditeur' : c.status === 'published' ? 'Déjà partie : ouvrir sa copie à retoucher' : c.status === 'scheduled' ? 'Déjà programmée : ouvrir sa copie à retoucher' : 'Ouvrir dans l’éditeur'}"`),
  };
}

/** La file d'attente : vidéos validées sans date, qui prennent les prochains créneaux libres. */
function queueCard(p: Project, queue: CalendarPost[]) {
  if (!queue.length) return '';
  return `<details class="kc queue"><summary><span class="kc-tt">${icon('listChecks', 13)} File d’attente · ${queue.length} vidéo${queue.length > 1 ? 's' : ''}</span>
      <span class="hint">Prêtes, sans date : elles prennent les prochains créneaux libres, dans l’ordre.</span><span class="link-btn">Voir la file</span></summary>
    <div class="kc-queue">${queue
      .map((c, i) => `<button class="kc-row" ${videoOpen(c)}><span class="mono">${i + 1}</span><span class="kc-thumb video small">${thumbOf(p, c.image)}</span><span>${hookHtml(c.hook)}</span></button>`)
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
  const posts = drafts.filter((d) => d.gameId === p.id && d.post && ['text', 'carousel', 'image', 'story'].includes(d.format));
  const queue = (listing?.calendar ?? []).filter((c) => c.status === 'planned');
  const editing = new Set((listing?.drafts ?? []).filter((d) => !(d.sent || (d.postId && d.inSync))).map((d) => d.id));
  const all: Card[] = [
    ...ideaCards(s, videos),
    ...posts.map((d) => postCard(p, d)),
    ...(listing?.drafts ?? []).map((d) => videoDraftCard(p, d)).filter((c): c is Card => !!c),
    ...(listing?.calendar ?? []).map((c) => videoCard(p, c, editing)).filter((c): c is Card => !!c),
  ];
  const filter = filterOf(p.id);
  const q = B.q.trim().toLowerCase();
  const shown = all.filter((c) => (filter === 'tous' || c.format === filter) && (!q || c.title.toLowerCase().includes(q)));
  const formats = FORMATS.filter((f) => (videos || f !== 'video') && (f === 'video' || all.some((c) => c.format === f) || p.formats.includes(f === 'image' ? 'photo' : f)));
  const count = (f: string) => all.filter((c) => f === 'tous' || c.format === f).length + (f === 'tous' || f === 'video' ? queue.length : 0);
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
      : col.id === 'programme' && withQueue ? queueCard(p, queue)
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
