import type { CarouselDetail, Design, Element, SlideDesign } from './carouselApi';
import { C } from './carouselState';
import { $ } from './atelierState';
import { esc } from './format';
import { icon } from './icons';

/**
 * Une diapositive libre sur la scène : choisir un élément, le glisser (il s'aimante aux marges, au centre et aux
 * autres éléments), l'agrandir par ses poignées, le tourner, écrire dedans par double-clic, et la barre flottante
 * au-dessus de l'élément choisi. Le moteur dessine la diapositive (carousel/free.rs) ; pendant un geste, seul
 * l'élément bouge à l'écran, la retouche part au relâché.
 */

type CommitSlide = (fn: (s: SlideDesign) => void, label?: string, key?: string) => void;
type CommitDesign = (fn: (d: Design) => void, label: string) => void;
export const free = {
  slide: (() => {}) as CommitSlide,
  design: (() => {}) as CommitDesign,
  /** Redessine l'Atelier ; `stale` : la diapositive affichée doit être reposée. */
  redraw: (() => {}) as (stale?: boolean) => void,
  reload: (async () => {}) as () => Promise<void>,
  /** Dessine plusieurs éléments choisis ensemble (carouselFreeGroup.ts) ; `false` : il n'y en a pas. */
  group: (() => false) as (over: HTMLElement, d: CarouselDetail) => boolean,
  /** Dessine le recadrage en cours (carouselCrop.ts) ; `false` : on ne recadre pas. */
  crop: (() => false) as () => boolean,
  cropStart: (() => {}) as (what?: string) => void,
};

export const ROLE: Record<string, string> = {
  title: 'titre', text: 'texte', kicker: 'surtitre', number: 'chiffre', note: 'note', handle: 'compte', image: 'image', logo: 'logo', illustration: 'illustration', decor: 'décor',
};
/** Couleurs de la charte qu'un élément prend : [id, nom]. */
export const COLOR_NAMES: [string, string][] = [['encre', 'Encre'], ['papier', 'Papier'], ['vive', 'Couleur vive'], ['accent', 'Mise en avant'], ['sombre', 'Fond sombre'], ['blanc', 'Blanc']];

/** La couleur d'un nom de la charte, pour les pastilles de l'éditeur. */
export function colorOf(d: CarouselDetail, name: string) {
  if (name === 'blanc') return '#ffffff';
  if (name === 'sombre') return d.backgrounds.find(([n]) => n === 'sombre')?.[1] ?? '#222222';
  return d.colors.find(([n]) => n === name)?.[1] ?? name;
}

/** La diapositive affichée, si elle est libre. */
export const freeSlide = (): SlideDesign | null => {
  const s = C.detail?.design.slides[C.slide];
  return s?.elements ? s : null;
};
export const curEl = (): Element | null => freeSlide()?.elements?.find((e) => e.id === C.el) ?? null;

let counter = 0;
export const newId = () => `e${Date.now().toString(36)}${(counter++).toString(36)}`;
export const r1 = (v: number) => Math.round(v * 10) / 10;
export const node = (id: string) => document.querySelector<HTMLElement>(`#cs-frame .cs [data-el="${CSS.escape(id)}"]`);
const slideH = () => C.detail?.height ?? 1350;
/** La hauteur d'un élément en % : la sienne, ou celle de ses lignes pour un texte. */
export const hPct = (e: Element) => e.h ?? ((node(e.id)?.offsetHeight ?? 0) / slideH()) * 100;

export const titleFont = (e: Element) => (e.font ? e.font === 'titre' : ['title', 'number', 'note'].includes(e.role ?? ''));
export const sizeOf = (e: Element) =>
  e.size ?? ({ title: 88, kicker: 30, number: 240, note: 56, handle: 32 } as Record<string, number>)[e.role ?? ''] ?? 38;
export const weightOf = (e: Element) => e.weight ?? (titleFont(e) ? 700 : 500);

/** Le nom d'un élément, sur la scène et dans un retour à Claude : son rôle, sinon sa sorte. */
export function elLabel(d: CarouselDetail, e: Element) {
  if (e.role && ROLE[e.role]) return ROLE[e.role];
  if (e.type === 'shape') return (d.shapes.find((s) => s.id === e.shape)?.label ?? 'forme').toLowerCase();
  return e.type === 'text' ? 'texte' : e.type === 'decor' ? 'décor' : 'image';
}

/** Le nom de l'élément sous un clic (pour un commentaire posé sur la diapositive). */
export function labelAt(t: HTMLElement): string | null {
  const id = t.closest<HTMLElement>('[data-el]')?.dataset.el;
  const e = id ? freeSlide()?.elements?.find((x) => x.id === id) : null;
  return e && C.detail ? elLabel(C.detail, e) : null;
}

// ---------------------------------------------------------------- sélection et barre flottante

/** L'élément qui vient d'arriver (un texte ajouté s'écrit tout de suite, un décor ouvre la consigne de Codex). */
let pending: { id: string; then: 'edit' | 'draw' } | null = null;
export const expect = (id: string, then: 'edit' | 'draw') => void (pending = { id, then });

function toolbar(d: CarouselDetail, e: Element) {
  const dots = (prop: string, value?: string) =>
    COLOR_NAMES.map(([c, l]) => `<button class="fr-dot ${value === c ? 'on' : ''}" data-fr-act="${prop}" data-fr-arg="${c}" title="${l}" style="--c:${esc(colorOf(d, c))}"></button>`).join('');
  let main = '';
  if (e.type === 'text') {
    const bg = d.textBgs.find(([id]) => id === e.bg?.style)?.[1] ?? 'Sans fond';
    main = `<button data-fr-act="font" title="Police des titres ou des textes du projet">${titleFont(e) ? 'Titre' : 'Texte'}</button>
      <span class="fr-size"><button data-fr-act="size" data-fr-arg="-6" title="Plus petit">−</button><b>${Math.round(sizeOf(e))}</b><button data-fr-act="size" data-fr-arg="6" title="Plus grand">+</button></span>
      <span class="fr-sep"></span>${dots('color', e.color)}<span class="fr-sep"></span>
      <button class="${weightOf(e) >= 700 ? 'on' : ''}" data-fr-act="bold" title="Gras">${icon('bold', 13)}</button>
      <button data-fr-act="bgcycle" title="Fond du texte : sans fond, pastille, bandeau, surligné">${esc(bg)}</button>`;
  } else if (e.type === 'image') {
    const frame = d.frames.find(([id]) => id === e.frame)?.[1] ?? 'Sans cadre';
    main = `<button data-fr-act="replace">${icon('image', 13)} Remplacer</button>${e.src && e.src !== '@logo' && !e.locked ? `<button data-fr-act="crop" title="Glisser et grossir l’image dans son cadre (double-clic)">${icon('crop', 13)} Recadrer</button>` : ''}<button data-fr-act="framecycle" title="Cadre : polaroïd, arrondi, rond, arche, déchiré">${esc(frame)}</button>`;
  } else if (e.type === 'shape') {
    main = dots('color', e.color);
  } else {
    main = `<button data-fr-act="redraw" title="Codex le dessine, toujours sans texte">${icon('sparkles', 13)} ${e.src ? 'Redessiner' : 'Dessiner'}</button>`;
  }
  return `${main}<span class="fr-sep"></span>
    ${e.rot ? `<button data-fr-act="rot0" title="Remettre droit">${icon('rotate', 13)} ${Math.round(e.rot)}°</button>` : ''}
    <button data-fr-act="dup" title="Dupliquer (⌘D)">${icon('duplicate', 13)}</button>
    <button data-fr-act="lock" class="${e.locked ? 'on' : ''}" title="${e.locked ? 'Déverrouiller' : 'Verrouiller : il ne bouge plus, et Iris n’y touche pas'}">${icon(e.locked ? 'lock' : 'unlock', 13)}</button>
    <button data-fr-act="del" title="Supprimer (⌫)">${icon('trash', 13)}</button>
    <span class="fr-sep"></span><button class="fr-claude" data-fr-act="claude" title="Écrire à Iris à propos de cet élément">${icon('sparkles', 13)} Iris</button>`;
}

export function placeToolbar(tb: HTMLElement, sel: { left: number; top: number; width: number; height: number }) {
  const box = $('#cs-box');
  const frame = $('#cs-frame');
  if (!box || !frame) return;
  const fx = frame.offsetLeft;
  const fy = frame.offsetTop;
  const w = tb.offsetWidth;
  const h = tb.offsetHeight;
  tb.style.left = `${Math.max(4, Math.min(box.clientWidth - w - 4, fx + sel.left + sel.width / 2 - w / 2))}px`;
  let top = fy + sel.top - h - 16;
  if (top < 4) top = fy + sel.top + sel.height + 16;
  if (top + h > box.clientHeight - 4) top = Math.max(4, fy + sel.top + 8);
  tb.style.top = `${top}px`;
}

/** Le cadre de l'élément choisi, ses poignées et sa barre ; la diapositive elle-même n'est pas redessinée. */
export function drawFree() {
  const over = $('#fr-over');
  const d = C.detail;
  let tb = $('#fr-tb');
  if (pending && node(pending.id)) {
    const p = pending;
    pending = null;
    if (p.then === 'edit') return startEdit(p.id);
    window.setTimeout(() => $<HTMLTextAreaElement>('[data-cs-draw] textarea')?.focus(), 0);
  }
  if (free.crop()) {
    if (over) over.innerHTML = '';
    tb?.remove();
    return;
  }
  if (over && d && !C.commenting && free.group(over, d)) return;
  const e = curEl();
  const nd = e && node(e.id);
  if (!over || !d || !e || !nd || C.commenting) {
    if (over) over.innerHTML = '';
    tb?.remove();
    return;
  }
  const frame = $('#cs-frame')!;
  const k = frame.clientWidth / d.width;
  const sel = { left: nd.offsetLeft * k, top: nd.offsetTop * k, width: nd.offsetWidth * k, height: nd.offsetHeight * k };
  const editing = C.editing === e.id;
  const names = e.type === 'text' ? ['nw', 'ne', 'sw', 'se', 'w', 'e'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  const handles = editing || e.locked ? '' : `${names.map((x) => `<i class="fr-hd fr-hd-${x}" data-fr-h="${x}"></i>`).join('')}<i class="fr-hd-rot" data-fr-h="rot" title="Tourner (⇧ : par 15°)">${icon('rotate', 11)}</i>`;
  over.innerHTML = `<div class="fr-sel ${editing ? 'editing' : ''} ${e.locked ? 'locked' : ''}" style="left:${sel.left}px;top:${sel.top}px;width:${sel.width}px;height:${sel.height}px;transform:rotate(${e.rot ?? 0}deg)">${handles}<span class="fr-tag">${e.locked ? icon('lock', 10) : ''}${editing ? 'tu écris · Échap pour finir' : esc(elLabel(d, e))}</span></div>`;
  if (drag || editing) {
    tb?.remove();
    return;
  }
  if (!tb) {
    tb = document.createElement('div');
    tb.id = 'fr-tb';
    tb.className = 'fr-tb';
    $('#cs-box')?.appendChild(tb);
  }
  const html = toolbar(d, e);
  if (tb.dataset.html !== html) {
    tb.innerHTML = html;
    tb.dataset.html = html;
  }
  placeToolbar(tb, sel);
}

export function showGuides(lines: [string, number][]) {
  const g = $('#fr-guides');
  if (g) g.innerHTML = lines.map(([dir, p]) => `<i class="cs-guide ${dir}" style="${dir === 'v' ? 'left' : 'top'}:${p}%"></i>`).join('');
}

// ---------------------------------------------------------------- glisser, agrandir, tourner

const PULL = 1.2;
/** Les marges d'une diapositive libre, en % : gauche, droite, haut et bas (le pied de page dessous). */
export const MARGIN = { l: 7.4, r: 92.6, t: 6, b: 92 };

/**
 * L'aimant : bords et centre de l'élément (ou d'un groupe) contre les marges, le centre et les autres éléments,
 * sauf ceux que `skip` écarte (lui-même, ceux du groupe).
 */
export function pull(e: { x: number; y: number; w: number }, hp: number, skip: (id: string) => boolean): [string, number][] {
  const tx = [MARGIN.l, 50, MARGIN.r];
  const ty = [MARGIN.t, 50, MARGIN.b];
  for (const o of freeSlide()?.elements ?? []) {
    if (skip(o.id) || o.hidden) continue;
    const oh = hPct(o);
    tx.push(o.x, o.x + o.w / 2, o.x + o.w);
    ty.push(o.y, o.y + oh / 2, o.y + oh);
  }
  const best = (pos: number, size: number, targets: number[]) => {
    let b: [number, number] | null = null;
    for (const off of [0, size / 2, size])
      for (const t of targets) {
        const dist = t - (pos + off);
        if (Math.abs(dist) < PULL && (!b || Math.abs(dist) < Math.abs(b[0]))) b = [dist, t];
      }
    return b;
  };
  const lines: [string, number][] = [];
  const bx = best(e.x, e.w, tx);
  if (bx) {
    e.x += bx[0];
    lines.push(['v', bx[1]]);
  }
  const by = best(e.y, hp, ty);
  if (by) {
    e.y += by[0];
    lines.push(['h', by[1]]);
  }
  return lines;
}

type Start = Element & { hp: number };

function resize(e: Element, o: Start, h: string, dx: number, dy: number, shift: boolean) {
  const corner = h.length === 2;
  if (e.type === 'text') {
    // Un côté change la largeur ; un coin agrandit le texte avec son cadre.
    if (!corner) {
      e.w = Math.max(6, h === 'e' ? o.w + dx : o.w - dx);
      if (h === 'w') e.x = o.x + o.w - e.w;
      return;
    }
    const w = Math.max(6, o.w + (h.includes('e') ? dx : -dx));
    const k = w / o.w;
    e.w = w;
    e.size = Math.max(8, Math.round(sizeOf(o) * k));
    if (h.includes('w')) e.x = o.x + o.w - w;
    if (h.includes('n')) e.y = o.y + o.hp - o.hp * k;
    return;
  }
  const oh = o.h ?? o.hp;
  let w = o.w;
  let hh = oh;
  if (h.includes('e')) w = o.w + dx;
  if (h.includes('w')) w = o.w - dx;
  if (h.includes('s')) hh = oh + dy;
  if (h.includes('n')) hh = oh - dy;
  // Images et décors gardent leurs proportions par les coins (⇧ les libère) ; les formes, l'inverse.
  if (corner && (e.type === 'image' || e.type === 'decor') !== shift) hh = w * (oh / o.w);
  w = Math.max(3, w);
  hh = Math.max(2, hh);
  e.w = w;
  e.h = hh;
  e.x = h.includes('w') ? o.x + o.w - w : o.x;
  e.y = h.includes('n') ? o.y + oh - hh : o.y;
}

function rotate(e: Element, o: Start, ev: PointerEvent) {
  const r = $('#cs-frame')!.getBoundingClientRect();
  const cx = r.left + ((o.x + o.w / 2) / 100) * r.width;
  const cy = r.top + ((o.y + o.hp / 2) / 100) * r.height;
  let a = (Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI + 90;
  if (a > 180) a -= 360;
  if (ev.shiftKey) a = Math.round(a / 15) * 15;
  else for (const t of [0, 90, -90, 180, -180]) if (Math.abs(a - t) < 4) a = t;
  e.rot = r1(a) || undefined;
}

/** L'élément à l'écran suit sa nouvelle place, sans attendre le rendu du moteur. */
export function show(e: Element) {
  const nd = node(e.id);
  if (!nd) return;
  Object.assign(nd.style, { left: `${e.x}%`, top: `${e.y}%`, width: `${e.w}%`, transform: e.rot ? `rotate(${e.rot}deg)` : '' });
  if (e.h != null) nd.style.height = `${e.h}%`;
  if (e.type === 'text') nd.style.fontSize = nd.style.fontSize.replace(/[\d.]+px/, `${sizeOf(e)}px`);
}

type Drag = { kind: 'move' | 'size' | 'rot'; id: string; sx: number; sy: number; o: Start; live: Element; moved: boolean; h: string };
let drag: Drag | null = null;
let last = { id: '', t: 0 };
/** Un appui sur cet élément, pris par le groupe : un second appui aussitôt après l'écrit (double-clic). */
export const markClick = (id: string) => void (last = { id, t: Date.now() });

/** Un appui sur une diapositive libre ; `true` : c'en est une, le geste lui revient. */
export function freeDown(ev: PointerEvent): boolean {
  if (!freeSlide()) return false;
  const t = ev.target as HTMLElement;
  const frame = $('#cs-frame');
  if (!frame || ev.button !== 0 || C.commenting || t.closest('[data-cs-pin-form]')) return true;
  if (C.editing) {
    if (t.closest('[contenteditable]')) return true; // le curseur se place dans le texte
    node(C.editing)?.querySelector<HTMLElement>('.tx')?.blur();
  }
  // Le sticker d'un écran de story reste un bloc : il se glisse comme sur une mise en page fixe (carouselCanvas.ts).
  if (t.closest('#cs-frame .cs [data-b]')) {
    if (C.el) Object.assign(C, { el: null, shapes: false });
    return false;
  }
  const start = (kind: Drag['kind'], e: Element, h = '') => {
    drag = { kind, id: e.id, sx: ev.clientX, sy: ev.clientY, o: { ...structuredClone(e), hp: hPct(e) }, live: structuredClone(e), moved: false, h };
    frame.setPointerCapture(ev.pointerId);
    ev.preventDefault();
  };
  const hd = t.closest<HTMLElement>('[data-fr-h]');
  const cur = curEl();
  if (hd && cur) {
    start(hd.dataset.frH === 'rot' ? 'rot' : 'size', cur, hd.dataset.frH);
    return true;
  }
  const nd = t.closest<HTMLElement>('#cs-frame .cs [data-el]');
  if (!nd) {
    if (C.el) {
      Object.assign(C, { el: null, shapes: false });
      free.redraw();
    }
    return true;
  }
  const id = nd.dataset.el!;
  const e = freeSlide()?.elements?.find((x) => x.id === id);
  if (!e) return true;
  const now = Date.now();
  const again = last.id === id && now - last.t < 380;
  last = { id, t: now };
  if (C.el !== id) {
    Object.assign(C, { el: id, block: null, shapes: false, naming: false });
    if (C.tab === 'layouts' || C.tab === 'post') C.tab = 'slide';
    free.redraw();
  }
  if (again && e.type === 'text' && !e.locked) {
    // Sans ça, le clic redonne le focus à la page et ferme aussitôt le texte qu'on vient d'ouvrir.
    ev.preventDefault();
    startEdit(id);
    return true;
  }
  if (again && e.type === 'image' && e.src && e.src !== '@logo' && !e.locked) {
    ev.preventDefault();
    free.cropStart(`el:${id}`);
    return true;
  }
  if (!e.locked) start('move', e);
  return true;
}

export function freeMove(ev: PointerEvent): boolean {
  if (!drag) return false;
  const frame = $('#cs-frame');
  if (!frame) return true;
  const px = ev.clientX - drag.sx;
  const py = ev.clientY - drag.sy;
  if (!drag.moved && Math.hypot(px, py) < 3) return true;
  drag.moved = true;
  const dx = (px / frame.clientWidth) * 100;
  const dy = (py / frame.clientHeight) * 100;
  const { o, live: e } = drag;
  let lines: [string, number][] = [];
  if (drag.kind === 'move') {
    e.x = o.x + dx;
    e.y = o.y + dy;
    if (!ev.altKey) lines = pull(e, o.hp, (id) => id === e.id);
  } else if (drag.kind === 'size') resize(e, o, drag.h, dx, dy, ev.shiftKey);
  else rotate(e, o, ev);
  e.x = r1(e.x);
  e.y = r1(e.y);
  e.w = r1(e.w);
  if (e.h != null) e.h = r1(e.h);
  show(e);
  drawFree();
  showGuides(lines);
  return true;
}

export function freeUp(): boolean {
  const g = drag;
  if (!g) return false;
  drag = null;
  showGuides([]);
  const d = C.detail;
  if (!g.moved || !d) {
    drawFree();
    return true;
  }
  // « déplacement · image » : le nom ne s'accorde pas, il se lit dans la liste des versions.
  const what = g.kind === 'move' ? 'déplacement' : g.kind === 'size' ? 'taille' : 'rotation';
  const { x, y, w, h, size, rot } = g.live;
  free.slide((s) => {
    const t = s.elements?.find((e) => e.id === g.id);
    if (t) Object.assign(t, { x, y, w, h, size: t.type === 'text' ? size ?? t.size : undefined, rot });
  }, `${what} · ${elLabel(d, g.live)}`);
  return true;
}

export const freeCancel = () => {
  drag = null;
  showGuides([]);
};

// ---------------------------------------------------------------- écrire sur la diapositive

const rich = (s: string) =>
  esc(s.trim()).split('**').map((p, i) => (i % 2 ? `<mark>${p}</mark>` : p)).join('').replace(/\n/g, '<br>');

/** Le texte écrit sur la diapositive : `<mark>` redevient `**`, les retours à la ligne sont gardés. */
function fromHtml(html: string) {
  const t = document.createElement('textarea');
  t.innerHTML = html
    .replace(/<mark[^>]*>/gi, '**').replace(/<\/mark>/gi, '**')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<div[^>]*>/gi, '\n').replace(/<\/div>/gi, '').replace(/<[^>]+>/g, '');
  return t.value.replace(/ /g, ' ').replace(/\*\*\*\*/g, '').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}

export function startEdit(id: string) {
  const e = freeSlide()?.elements?.find((x) => x.id === id);
  const tx = node(id)?.querySelector<HTMLElement>('.tx');
  if (!e || e.type !== 'text' || !tx || e.locked) return;
  Object.assign(C, { el: id, editing: id });
  tx.classList.remove('is-list');
  tx.innerHTML = rich(e.text ?? '');
  tx.setAttribute('contenteditable', 'true');
  tx.focus();
  const range = document.createRange();
  range.selectNodeContents(tx);
  const sel = getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  tx.addEventListener('input', () => drawFree());
  tx.addEventListener('blur', () => stopEdit(), { once: true });
  tx.addEventListener('paste', (ev) => {
    ev.preventDefault();
    document.execCommand('insertText', false, ev.clipboardData?.getData('text/plain') ?? '');
  });
  tx.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') {
      ev.preventDefault();
      tx.blur();
    } else if (ev.key === 'Enter' && !ev.isComposing) {
      ev.preventDefault();
      document.execCommand('insertLineBreak');
    }
  });
  free.redraw();
  drawFree();
}

function stopEdit() {
  const id = C.editing;
  const d = C.detail;
  if (!id || !d) return;
  C.editing = null;
  const e = freeSlide()?.elements?.find((x) => x.id === id);
  const tx = node(id)?.querySelector<HTMLElement>('.tx');
  const text = tx ? fromHtml(tx.innerHTML) : null;
  if (e && text !== null && text !== (e.text ?? '')) {
    free.slide((s) => {
      const t = s.elements?.find((x) => x.id === id);
      if (t) t.text = text;
    }, `texte réécrit · ${elLabel(d, e)}`);
  } else free.redraw(true);
}

