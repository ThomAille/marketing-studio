/**
 * Les colonnes des ateliers (vidéo, carrousel, image, story, post texte) se redimensionnent : une
 * poignée entre la conversation et le contenu, une autre entre le contenu et les outils. Les largeurs,
 * communes à tous les ateliers, restent d'une session à l'autre ; un double-clic sur une poignée rend
 * la largeur d'origine. La grille (atelier.css) garde un minimum à chaque colonne : une fenêtre plus
 * étroite les resserre au lieu de déborder.
 */

type Col = 'chat' | 'side';

const KEY = 'atelier-columns';
const MIN: Record<Col, number> = { chat: 260, side: 240 };
/** Ce que le contenu, au milieu, garde au moins. */
const STAGE_MIN = 280;
const STEP = 16;

const handle = (col: Col, label: string) =>
  `<div class="col-handle" data-col="${col}" role="separator" aria-orientation="vertical" aria-label="${label}" tabindex="0" title="Glisse pour changer la largeur · double-clic : largeur d’origine"></div>`;

/** Les poignées, entre les colonnes de `.atelier-cols` (chacune sur une piste de largeur nulle). */
export const chatHandle = handle('chat', 'Largeur de la conversation');
export const sideHandle = handle('side', 'Largeur des outils');

let widths: Partial<Record<Col, number>> = {};

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    for (const col of ['chat', 'side'] as Col[]) {
      const w = v[col];
      if (typeof w === 'number' && Number.isFinite(w)) widths[col] = Math.max(MIN[col], Math.round(w));
    }
  } catch {
    widths = {};
  }
}

const save = () => localStorage.setItem(KEY, JSON.stringify(widths));

function apply() {
  const s = document.body.style;
  for (const col of ['chat', 'side'] as Col[]) {
    const w = widths[col];
    if (w === undefined) s.removeProperty(`--col-${col}`);
    else s.setProperty(`--col-${col}`, `${w}px`);
  }
}

const width = (cols: HTMLElement, sel: string) => cols.querySelector<HTMLElement>(`:scope > ${sel}`)?.getBoundingClientRect().width ?? 0;

/** La largeur voulue, ramenée à ce que la fenêtre laisse : le contenu garde son minimum. */
function bounded(cols: HTMLElement, col: Col, w: number) {
  const other = width(cols, col === 'chat' ? '.atelier-side' : '.atelier-chat');
  const max = cols.getBoundingClientRect().width - other - STAGE_MIN;
  return Math.round(Math.max(MIN[col], Math.min(w, max)));
}

function set(cols: HTMLElement, col: Col, w: number) {
  widths[col] = bounded(cols, col, w);
  apply();
}

function reset(col: Col) {
  delete widths[col];
  apply();
  save();
}

function drag(ev: PointerEvent, el: HTMLElement, col: Col) {
  const cols = el.closest<HTMLElement>('.atelier-cols');
  if (!cols || ev.button !== 0) return;
  ev.preventDefault();
  el.setPointerCapture(ev.pointerId);
  document.body.classList.add('col-dragging');
  const move = (e: PointerEvent) => {
    // Bouton relâché sans « pointerup » (hors de la fenêtre) : le glisser s'arrête là.
    if (e.buttons === 0) return end();
    const r = cols.getBoundingClientRect();
    set(cols, col, col === 'chat' ? e.clientX - r.left : r.right - e.clientX);
  };
  const end = () => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', end);
    el.removeEventListener('pointercancel', end);
    el.removeEventListener('lostpointercapture', end);
    document.body.classList.remove('col-dragging');
    save();
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('lostpointercapture', end);
}

export function initColumns() {
  load();
  apply();
  const handleOf = (t: EventTarget | null) => (t instanceof HTMLElement ? t.closest<HTMLElement>('.col-handle[data-col]') : null);
  document.addEventListener('pointerdown', (ev) => {
    const el = handleOf(ev.target);
    if (el) drag(ev, el, el.dataset.col as Col);
  });
  document.addEventListener('dblclick', (ev) => {
    const el = handleOf(ev.target);
    if (el) reset(el.dataset.col as Col);
  });
  // Au clavier : flèches gauche et droite, Début pour la largeur d'origine. Avant les raccourcis de
  // l'atelier (les flèches y changent de diapositive ou avancent la vidéo) : capturé sur window.
  window.addEventListener('keydown', (ev) => {
    const el = handleOf(ev.target);
    const cols = el?.closest<HTMLElement>('.atelier-cols');
    if (!el || !cols || !['ArrowLeft', 'ArrowRight', 'Home'].includes(ev.key)) return;
    ev.preventDefault();
    ev.stopPropagation();
    const col = el.dataset.col as Col;
    if (ev.key === 'Home') return reset(col);
    const wider = (ev.key === 'ArrowRight') === (col === 'chat');
    set(cols, col, width(cols, col === 'chat' ? '.atelier-chat' : '.atelier-side') + (wider ? STEP : -STEP));
    save();
  }, true);
}
