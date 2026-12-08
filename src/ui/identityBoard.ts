import type { Project } from './api';
import { esc } from './format';
import type { Samples } from './identityView';

/**
 * L'aperçu de la page Identité : chaque format du projet avec la charte en cours (ses derniers posts,
 * dessinés par le moteur des diapositives, ou un exemple). Quand on descend, il rapetisse et reste en haut.
 */

const FORMAT_NAMES: Record<string, string> = { video: 'vidéos', carousel: 'carrousels', photo: 'images', text: 'posts texte' };

export function boardHead(p: Project) {
  const formats = (p.formats.length ? p.formats : ['video']).map((f) => FORMAT_NAMES[f] ?? f);
  return `<strong>Aperçu</strong><span class="muted small-text">${esc(formats.join(', '))} : tes derniers posts avec la charte en cours, ou un exemple</span>`;
}

const initials = (name: string) => name.split(/[\s-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

const tile = (label: string, w: number, h: number, html: string, extra = '') =>
  `<figure class="idb-tile"><div class="idb-box" style="--w:${w};--h:${h}"><div class="idb-scale">${html}</div></div><figcaption><span>${esc(label)}</span>${extra}</figcaption></figure>`;

function textTile(p: Project, s: Samples) {
  if (!s.text && !p.formats.includes('text')) return '';
  const body = s.text ? esc(s.text.body).replace(/\n/g, '<br>') : '<span class="muted">Ton prochain post texte s’affichera ici, écrit avec ce ton.</span>';
  return `<figure class="idb-tile text"><div class="idb-post">
      <header><span class="idb-av" style="background:${esc(p.color)}">${esc(initials(p.name))}</span><span><strong>${esc(p.name)}</strong><small>${esc(s.text?.network ?? 'Post texte')}</small></span></header>
      <p>${body}</p></div><figcaption><span>Post texte${s.text ? ` · ${esc(s.text.network)}` : ''}</span></figcaption></figure>`;
}

/** Les vignettes des diapositives, posts et stories (la vidéo a la sienne, fixe, avec son lecteur). */
export function boardTiles(p: Project, s: Samples | null) {
  if (!s) return '<p class="muted small-text idb-wait">Chargement de l’aperçu…</p>';
  const withCaption = s.tiles.findIndex((t) => t.kind === 'image') >= 0 ? s.tiles.findIndex((t) => t.kind === 'image') : 0;
  const tiles = s.tiles
    .map((t, i) => tile(t.label, t.width, t.height, t.html, i === withCaption && s.caption ? `<span class="idb-caption">${esc(s.caption)}</span>` : ''))
    .join('');
  return tiles + textTile(p, s);
}

/** Quand on descend, l'aperçu rapetisse et reste en haut ; sa marge garde la page à la même place. */
export function stick() {
  const main = document.querySelector<HTMLElement>('.main');
  const b = document.getElementById('identity-board');
  if (!main || !b || !b.offsetParent) return;
  const on = b.classList.contains('stuck');
  const want = main.scrollTop > 220 ? true : main.scrollTop < 80 ? false : on;
  if (want === on) return;
  const h = b.offsetHeight;
  b.classList.toggle('stuck', want);
  b.style.marginBottom = want ? `${h - b.offsetHeight}px` : '';
}
