import type { BlockEdit, CarouselDetail, SlideDesign } from './carouselApi';
import { C } from './carouselState';
import { BLOCK_LABEL, emptyStage, pinForm } from './carouselView';
import { $, paint } from './atelierState';
import { drawFree, freeCancel, freeDown, freeMove, freeUp, labelAt } from './carouselFree';
import { cropDown, cropMove, cropUp } from './carouselCrop';
import { groupCancel, groupDown, groupMove, groupUp } from './carouselFreeGroup';

/**
 * La diapositive en grand : mise à l'échelle, choix d'un bloc, déplacement et largeur à la souris,
 * écriture directe sur la diapositive (double-clic), commentaire posé à un endroit.
 * Les retouches passent par `commit`, que le contrôleur (carousel.ts) fournit.
 */

type Commit = (fn: (s: SlideDesign) => void, label?: string, key?: string) => void;
let commit: Commit = () => {};
/** Redessine l'Atelier ; `stale` : la diapositive affichée doit être reposée (écriture annulée…). */
let after: (stale?: boolean) => void = () => {};

const round = (n: number) => Math.round(n * 10) / 10;
const section = () => $('#cs-frame .cs');
const blockEl = (name: string | null) => (name ? section()?.querySelector<HTMLElement>(`[data-b="${name}"]`) ?? null : null);

// ---------------------------------------------------------------- échelle

export function fitFrame() {
  const d = C.detail;
  const box = $('#cs-box');
  const frame = $('#cs-frame');
  if (!d || !box || !frame) return;
  // De la place autour pour le cadre blanc de la diapositive réglée et son nom, posé dessus (editor-scope.css).
  const k = Math.max(0.05, Math.min((box.clientWidth - 24) / d.width, (box.clientHeight - 44) / d.height));
  frame.style.width = `${Math.round(d.width * k)}px`;
  frame.style.height = `${Math.round(d.height * k)}px`;
  frame.style.setProperty('--k', String(k));
  drawSelection();
  drawFree();
}

/** La feuille de style des diapositives (polices et couleurs du projet), une fois dans la page. */
export function ensureCss(css: string) {
  let tag = document.getElementById('cs-css') as HTMLStyleElement | null;
  if (!tag) {
    tag = document.createElement('style');
    tag.id = 'cs-css';
    document.head.appendChild(tag);
  }
  if (tag.textContent !== css) tag.textContent = css;
}

// ---------------------------------------------------------------- rendu

export function renderStage(d: CarouselDetail) {
  ensureCss(d.css);
  const frame = $('#cs-frame');
  if (!frame) return;
  // Pendant l'écriture directe, la diapositive reste telle quelle.
  if (C.editing && $('#cs-frame [contenteditable]')) return;
  const html = d.slides[C.slide];
  const free = !!d.design.slides[C.slide]?.elements;
  frame.classList.toggle('commenting', C.commenting);
  frame.classList.toggle('empty', !html);
  frame.classList.toggle('is-free', free);
  // Une diapositive libre a son cadre à poignées (carouselFree.ts) ; une mise en page fixe, celui de ses blocs.
  const blocks = '<div class="cs-sel" id="cs-sel" hidden><i class="cs-handle" data-cs-handle title="Tire pour changer la largeur"></i><span class="cs-sel-name"></span></div><div class="cs-guides"><i class="cs-guide v" hidden></i><i class="cs-guide h" hidden></i></div>';
  // Sur une diapositive libre, le cadre des blocs ne sert plus qu'au sticker d'un écran de story.
  const over = free ? `<div class="fr-over" id="fr-over"></div><div class="cs-guides" id="fr-guides"></div>${blocks}` : blocks;
  paint(frame, html ? `<div class="cs-scale">${html}</div>${over}${C.pin ? pinForm(C.pin.x, C.pin.y) : ''}` : emptyStage(d));
  fitFrame();
  const hint = $('#cs-hint');
  if (hint)
    hint.textContent = !html ? ''
      : C.commenting ? 'Clique à l’endroit à commenter : ton retour part dans le message à Iris.'
      : free ? 'Clique un élément pour le choisir · Maj-clic ou un cadre tracé autour pour en choisir plusieurs · glisse (⌥ : sans aimant) · double-clic pour écrire, ou recadrer une image · ⌘Z annule'
      : 'Clique un bloc pour le choisir · glisse-le pour le déplacer · double-clic pour écrire dessus · ⌘Z pour annuler';
}

/** Le cadre du bloc choisi, avec sa poignée. */
export function drawSelection() {
  const sel = $('#cs-sel');
  const frame = $('#cs-frame');
  const el = blockEl(C.block);
  if (!sel || !frame) return;
  if (!el || C.commenting) {
    sel.hidden = true;
    return;
  }
  const f = frame.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  sel.hidden = false;
  Object.assign(sel.style, { left: `${r.left - f.left}px`, top: `${r.top - f.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  const name = sel.querySelector('.cs-sel-name');
  if (name) name.textContent = BLOCK_LABEL[C.block!] ?? C.block!;
  sel.classList.toggle('editing', !!C.editing);
}

/** Taille du texte de chaque bloc de texte de la diapositive affichée (px sur 1080). */
export function sizesNow(): Record<string, number> {
  const out: Record<string, number> = {};
  document.querySelectorAll<HTMLElement>('#cs-frame .cs [data-b]').forEach((el) => {
    const name = el.dataset.b!;
    if (name !== 'image' && name !== 'sticker') out[name] = parseFloat(getComputedStyle(el).fontSize) || 0;
  });
  return out;
}

/** Taille du texte du bloc choisi, telle que la diapositive l'affiche (px sur 1080). */
export function blockSize(): number | null {
  const el = blockEl(C.block);
  return el ? parseFloat(getComputedStyle(el).fontSize) || null : null;
}

// ---------------------------------------------------------------- géométrie

type Box = { x: number; y: number; w: number; h: number };

/** Position d'un bloc en % de la diapositive. */
function boxOf(el: HTMLElement): Box {
  const s = section()!.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return { x: ((r.left - s.left) / s.width) * 100, y: ((r.top - s.top) / s.height) * 100, w: (r.width / s.width) * 100, h: (r.height / s.height) * 100 };
}

/**
 * Avant le premier déplacement, tous les blocs de la diapositive sont fixés là où ils sont :
 * bouger le titre ne fait pas sauter le texte. « Remettre comme la mise en page » les libère.
 */
function frozen(): Record<string, BlockEdit> {
  const out: Record<string, BlockEdit> = {};
  section()?.querySelectorAll<HTMLElement>('[data-b]').forEach((el) => {
    const name = el.dataset.b!;
    const b = boxOf(el);
    out[name] = { x: round(b.x), y: round(b.y), w: round(b.w), ...(name === 'image' ? { h: round(b.h) } : {}) };
  });
  return out;
}

function placeEl(el: HTMLElement, b: Partial<Box>) {
  el.classList.add('placed');
  if (b.x !== undefined) el.style.left = `${b.x}%`;
  if (b.y !== undefined) el.style.top = `${b.y}%`;
  if (b.w !== undefined) el.style.width = `${b.w}%`;
  if (b.h !== undefined && el.dataset.b === 'image') el.style.height = `${b.h}%`;
}

/** Fixe les blocs (à l'écran) et renvoie leurs positions, pour les garder à la fin du geste. */
function freezeAll(): Record<string, BlockEdit> {
  const all = frozen();
  section()?.querySelectorAll<HTMLElement>('[data-b]').forEach((el) => placeEl(el, all[el.dataset.b!] as Box));
  return all;
}

const keep = (all: Record<string, BlockEdit>) => (s: SlideDesign) => {
  const edits = { ...(s.edits ?? {}) };
  for (const [name, pos] of Object.entries(all)) edits[name] = { ...edits[name], ...pos };
  s.edits = edits;
};

// ---------------------------------------------------------------- gestes

// ---------------------------------------------------------------- repères de la diapositive

type Margins = { l: number; r: number; t: number; b: number };

/** Marges de la mise en page, en % de la diapositive (celle du bas laisse la place du pied de page). */
function margins(): Margins {
  const sec = section()!;
  const css = getComputedStyle(sec);
  const w = sec.offsetWidth;
  const h = sec.offsetHeight;
  return { l: (parseFloat(css.paddingLeft) / w) * 100, r: (parseFloat(css.paddingRight) / w) * 100, t: (parseFloat(css.paddingTop) / h) * 100, b: (parseFloat(css.paddingBottom) / h) * 100 };
}

/** Distance (en %) sous laquelle un bloc glissé s'aimante au centre ou à une marge. */
const SNAP = 1.2;

/** Position aimantée d'un bloc sur un axe : contre la première marge, centré, ou contre la seconde. */
function snap(at: number, size: number, start: number, end: number, free: boolean): { at: number; line: number | null } {
  let best = { at, line: null as number | null };
  if (free) return best;
  let gap = SNAP;
  // Le centre d'abord : un bloc d'une marge à l'autre est aussi centré, c'est ce repère-là qui parle.
  for (const [to, line] of [[50 - size / 2, 50], [start, start], [100 - end - size, 100 - end]]) {
    if (Math.abs(at - to) < gap - 0.05) {
      gap = Math.abs(at - to);
      best = { at: to, line };
    }
  }
  return best;
}

/** Les traits roses montrent à quoi le bloc s'est aimanté. */
function showGuides(x: number | null, y: number | null) {
  const v = $('#cs-frame .cs-guide.v');
  const h = $('#cs-frame .cs-guide.h');
  if (v) {
    v.hidden = x === null;
    if (x !== null) v.style.left = `${x}%`;
  }
  if (h) {
    h.hidden = y === null;
    if (y !== null) h.style.top = `${y}%`;
  }
}

/** Largeur réelle du texte d'un bloc (ses lignes), en % de la diapositive. */
function textWidth(el: HTMLElement): number | null {
  const range = document.createRange();
  range.selectNodeContents(el);
  const rects = [...range.getClientRects()].filter((r) => r.width > 0);
  if (!rects.length) return null;
  const s = section()!.getBoundingClientRect();
  return ((Math.max(...rects.map((r) => r.right)) - Math.min(...rects.map((r) => r.left))) / s.width) * 100;
}

/**
 * Place le bloc choisi par rapport à la diapositive : contre une marge ou centré. Un texte plus étroit
 * que son cadre y est d'abord resserré, sinon un titre « centré » dans un cadre pleine largeur ne bougerait pas.
 */
export function place(where: string) {
  const el = blockEl(C.block);
  if (!el) return;
  const m = margins();
  const all = freezeAll();
  const e = all[C.block!];
  const b = boxOf(el);
  if (['left', 'center', 'right'].includes(where) && C.block !== 'image' && C.block !== 'sticker') {
    const tw = textWidth(el);
    if (tw !== null && tw + 1 < b.w) {
      b.w = tw + 1;
      e.w = round(b.w);
    }
  }
  if (where === 'left') e.x = round(m.l);
  else if (where === 'center') e.x = round(50 - b.w / 2);
  else if (where === 'right') e.x = round(100 - m.r - b.w);
  else if (where === 'top') e.y = round(m.t);
  else if (where === 'middle') e.y = round(50 - b.h / 2);
  else if (where === 'bottom') e.y = round(100 - m.b - b.h);
  placeEl(el, e as Box);
  drawSelection();
  commit(keep(all), 'bloc placé sur la diapositive');
}

type Drag = { kind: 'move' | 'size'; name: string; x0: number; y0: number; start: Box; all: Record<string, BlockEdit> | null; moved: boolean; m: Margins };
let drag: Drag | null = null;

function onDown(ev: PointerEvent) {
  const frame = $('#cs-frame');
  const t = ev.target as HTMLElement;
  if (!frame || ev.button !== 0 || C.commenting || t.closest('[data-cs-pin-form]')) return;
  if (C.editing && t.closest('[contenteditable]')) return;
  const handle = t.closest('[data-cs-handle]');
  const el = handle ? blockEl(C.block) : t.closest<HTMLElement>('#cs-frame [data-b]');
  if (!el) {
    if (t.closest('.cs-scale') && C.block) {
      C.block = null;
      after();
    }
    return;
  }
  const name = el.dataset.b!;
  if (C.block !== name) {
    C.block = name;
    C.editing = null;
    after();
  }
  ev.preventDefault();
  frame.setPointerCapture(ev.pointerId);
  drag = { kind: handle ? 'size' : 'move', name, x0: ev.clientX, y0: ev.clientY, start: boxOf(blockEl(name)!), all: null, moved: false, m: margins() };
}

function onMove(ev: PointerEvent) {
  if (!drag) return;
  const dx = ev.clientX - drag.x0;
  const dy = ev.clientY - drag.y0;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  if (!drag.moved) {
    drag.moved = true;
    drag.all = freezeAll();
  }
  const s = section()!.getBoundingClientRect();
  const px = (dx / s.width) * 100;
  const py = (dy / s.height) * 100;
  const el = blockEl(drag.name);
  if (!el) return;
  const b = drag.start;
  let next: Box;
  if (drag.kind === 'move') {
    const m = drag.m;
    const sx = snap(b.x + px, b.w, m.l, m.r, ev.altKey);
    const sy = snap(b.y + py, b.h, m.t, m.b, ev.altKey);
    showGuides(sx.line, sy.line);
    next = { x: round(Math.min(95, Math.max(-b.w + 5, sx.at))), y: round(Math.min(97, Math.max(-b.h + 3, sy.at))), w: round(b.w), h: round(b.h) };
  } else next = { x: round(b.x), y: round(b.y), w: round(Math.max(8, Math.min(120, b.w + px))), h: round(Math.max(5, Math.min(120, b.h + py))) };
  placeEl(el, next);
  drag.all![drag.name] = { x: next.x, y: next.y, w: next.w, ...(drag.name === 'image' ? { h: next.h } : {}) };
  drawSelection();
}

function onUp() {
  const g = drag;
  drag = null;
  showGuides(null, null);
  if (!g?.moved || !g.all) return;
  commit(keep(g.all), g.kind === 'move' ? `${BLOCK_LABEL[g.name] ?? g.name} déplacé` : `${BLOCK_LABEL[g.name] ?? g.name} redimensionné`);
}

/** Flèches : le bloc choisi bouge d'un demi-pour-cent (2 % avec Maj). */
export function nudge(dx: number, dy: number) {
  const el = blockEl(C.block);
  if (!el) return false;
  const all = freezeAll();
  const e = all[C.block!];
  e.x = round((e.x ?? 0) + dx);
  e.y = round((e.y ?? 0) + dy);
  placeEl(el, e as Box);
  drawSelection();
  commit(keep(all), undefined, `nudge-${C.slide}-${C.block}`);
  return true;
}

// ---------------------------------------------------------------- écrire sur la diapositive

const FIELDS: Record<string, keyof SlideDesign> = { kicker: 'kicker', title: 'title', text: 'text', number: 'number' };

function startEditing(el: HTMLElement) {
  const name = el.dataset.b!;
  const field = FIELDS[name];
  const s = C.detail?.design.slides[C.slide];
  if (!field || !s) return;
  C.block = name;
  C.editing = name;
  el.textContent = String(s[field] ?? '');
  el.classList.add('cs-writing');
  el.setAttribute('contenteditable', 'plaintext-only');
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  drawSelection();
}

function stopEditing(save: boolean) {
  const name = C.editing;
  const el = blockEl(name);
  C.editing = null;
  if (!name || !el) return;
  const value = el.innerText.replace(/ /g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  el.removeAttribute('contenteditable');
  const field = FIELDS[name];
  const s = C.detail?.design.slides[C.slide];
  if (save && field && s && value !== String(s[field] ?? '')) {
    commit((x) => {
      (x as Record<string, unknown>)[field] = name === 'text' ? value : value.replace(/\n+/g, name === 'title' ? '\n' : ' ');
    }, `${BLOCK_LABEL[name]} réécrit`);
  } else after(true);
}

// ---------------------------------------------------------------- commentaire

function onCommentClick(ev: MouseEvent) {
  const frame = $('#cs-frame');
  const t = ev.target as HTMLElement;
  if (!frame || !C.commenting || t.closest('[data-cs-pin-form]')) return false;
  const sec = section();
  if (!sec) return false;
  const r = sec.getBoundingClientRect();
  C.pin = { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height, block: t.closest<HTMLElement>('[data-b]')?.dataset.b ?? labelAt(t) };
  after(true);
  $<HTMLTextAreaElement>('[data-cs-pin-text]')?.focus();
  return true;
}

/** Le retour, rédigé pour Claude comme son guide l'attend : « [diapo 3 · titre] trop long ». */
export function pinMessage(text: string) {
  const p = C.pin;
  if (!p) return '';
  const v = p.y < 0.33 ? 'en haut' : p.y < 0.66 ? '' : 'en bas';
  const h = p.x < 0.33 ? 'à gauche' : p.x < 0.66 ? '' : 'à droite';
  const where = p.block ? (BLOCK_LABEL[p.block] ?? p.block) : [v, h].filter(Boolean).join(' ') || 'au centre';
  return `[diapo ${C.slide + 1} · ${where}] ${text.trim()}`;
}

// ---------------------------------------------------------------- branchement

export function bindCanvas(onCommit: Commit, redraw: (stale?: boolean) => void) {
  commit = onCommit;
  after = redraw;
  const root = document.querySelector('#view-atelier')!;
  root.addEventListener('pointerdown', (ev) => {
    if (cropDown(ev as PointerEvent) || groupDown(ev as PointerEvent)) return;
    if ((ev.target as HTMLElement).closest('#cs-frame') && !freeDown(ev as PointerEvent)) onDown(ev as PointerEvent);
  });
  root.addEventListener('pointermove', (ev) => cropMove(ev as PointerEvent) || groupMove(ev as PointerEvent) || freeMove(ev as PointerEvent) || onMove(ev as PointerEvent));
  root.addEventListener('pointerup', () => cropUp() || groupUp() || freeUp() || onUp());
  root.addEventListener('pointercancel', () => {
    cropUp();
    groupCancel();
    freeCancel();
    drag = null;
  });
  root.addEventListener('click', (ev) => {
    if ((ev.target as HTMLElement).closest('#cs-frame')) onCommentClick(ev as MouseEvent);
  });
  root.addEventListener('dblclick', (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>('#cs-frame [data-b]');
    if (el && !C.commenting && FIELDS[el.dataset.b!]) startEditing(el);
  });
  root.addEventListener('focusout', (ev) => {
    if ((ev.target as HTMLElement).closest?.('#cs-frame [data-b][contenteditable]')) stopEditing(true);
  });
  root.addEventListener('keydown', (ev) => {
    const e = ev as KeyboardEvent;
    const t = e.target as HTMLElement;
    if (!t.closest('#cs-frame [data-b][contenteditable]')) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      stopEditing(false);
      t.blur();
    } else if (e.key === 'Enter' && !e.shiftKey && C.editing !== 'text' && !e.isComposing) {
      e.preventDefault();
      t.blur();
    }
  });
}
