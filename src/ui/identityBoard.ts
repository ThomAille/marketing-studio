import type { Project } from './api';
import { esc } from './format';
import type { Samples } from './identityView';
import { makesVideos } from './kinds';
import { projectMark } from './shell';

/**
 * L'aperçu de la page Identité (maquette : « Aperçu en direct », collé à droite) : chaque format du projet avec
 * la charte en cours (ses derniers posts, dessinés par le moteur des diapositives, ou un exemple), un format
 * à la fois, choisi sous l'aperçu.
 */

const FORMAT_NAMES: Record<string, string> = { video: 'vidéos', carousel: 'carrousels', photo: 'images', text: 'posts texte' };
const KIND_LABEL: Record<string, string> = { video: 'Vidéo', carousel: 'Carrousel', image: 'Image', story: 'Story', text: 'Texte' };

export function boardHead(p: Project) {
  const formats = (p.formats.length ? p.formats : ['video']).map((f) => FORMAT_NAMES[f] ?? f);
  return `<span class="muted small-text">${esc(formats.join(', '))} : tes derniers posts avec la charte en cours, ou un exemple</span>`;
}

const tile = (kind: string, label: string, w: number, h: number, html: string, extra = '') =>
  `<figure class="idb-tile" data-kind="${kind}"><div class="idb-box" style="--w:${w};--h:${h}"><div class="idb-scale">${html}</div></div><figcaption><span>${esc(label)}</span>${extra}</figcaption></figure>`;

function textTile(p: Project, s: Samples) {
  if (!s.text && !p.formats.includes('text')) return '';
  const body = s.text ? esc(s.text.body).replace(/\n/g, '<br>') : '<span class="muted">Ton prochain post texte s’affichera ici, écrit avec ce ton.</span>';
  return `<figure class="idb-tile text" data-kind="text"><div class="idb-post">
      <header><span class="idb-av ${p.logo ? 'has-logo' : ''}" style="background:${esc(p.color)}">${projectMark(p)}</span><span><strong>${esc(p.name)}</strong><small>${esc(s.text?.network ?? 'Post texte')}</small></span></header>
      <p>${body}</p></div><figcaption><span>Post texte${s.text ? ` · ${esc(s.text.network)}` : ''}</span></figcaption></figure>`;
}

/** Les vignettes des diapositives, posts et stories (la vidéo a la sienne, fixe, avec son lecteur). */
export function boardTiles(p: Project, s: Samples | null) {
  if (!s) return '<p class="muted small-text idb-wait">Chargement de l’aperçu…</p>';
  const withCaption = s.tiles.findIndex((t) => t.kind === 'image') >= 0 ? s.tiles.findIndex((t) => t.kind === 'image') : 0;
  const tiles = s.tiles
    .map((t, i) => tile(t.kind, t.label, t.width, t.height, t.html, i === withCaption && s.caption ? `<span class="idb-caption">${esc(s.caption)}</span>` : ''))
    .join('');
  return tiles + textTile(p, s);
}

/** Les formats montrés dans l'aperçu, dans l'ordre des onglets. */
function boardKinds(videos: boolean, s: Samples | null, p: Project) {
  const kinds = new Set<string>(videos ? ['video'] : []);
  for (const t of s?.tiles ?? []) kinds.add(t.kind);
  if (s?.text || p.formats.includes('text')) kinds.add('text');
  return ['video', 'carousel', 'image', 'story', 'text'].filter((k) => kinds.has(k));
}

/** Sous l'aperçu : un onglet par format. */
const boardTabs = (kinds: string[], show: string) =>
  kinds.length > 1 ? kinds.map((k) => `<button type="button" class="${k === show ? 'on' : ''}" data-id-show="${k}">${esc(KIND_LABEL[k] ?? k)}</button>`).join('') : '';

/** Le format montré dans l'aperçu en direct. */
let show = '';

/** Les onglets sous l'aperçu, et le format qu'il montre (`data-show`, lu par identity.css). */
export function paintBoardTabs(p: Project, s: Samples | null) {
  const kinds = boardKinds(makesVideos(p.formats), s, p);
  if (!kinds.includes(show)) show = kinds[0] ?? '';
  document.getElementById('identity-board')?.setAttribute('data-show', show);
  const el = document.getElementById('identity-board-tabs');
  const html = boardTabs(kinds, show);
  if (el && el.innerHTML !== html) el.innerHTML = html;
}

export function initBoard(root: HTMLElement, rerender: () => void) {
  root.addEventListener('click', (ev) => {
    const kind = (ev.target as HTMLElement).closest<HTMLElement>('[data-id-show]')?.dataset.idShow;
    if (!kind) return;
    show = kind;
    rerender();
  });
}
