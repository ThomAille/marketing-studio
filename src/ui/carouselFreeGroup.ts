import type { CarouselDetail, Element } from './carouselApi';
import { C } from './carouselState';
import { $ } from './atelierState';
import { icon, type IconName } from './icons';
import { toast } from './state';
import { MARGIN, curEl, drawFree, elLabel, free, freeSlide, hPct, markClick, newId, node, placeToolbar, pull, r1, show, showGuides } from './carouselFree';

/**
 * Plusieurs éléments d'une diapositive libre choisis ensemble : Maj-clic (sur la diapositive ou dans la liste
 * des éléments), un cadre tracé à la souris autour d'eux, ou ⌘A. Ils se glissent ensemble ; « Sur la diapo »
 * les place comme un seul bloc (les écarts entre eux restent), « Entre eux » les aligne les uns sur les autres.
 */

type Box = { x: number; y: number; w: number; h: number };

const here = () => `${C.open}|${C.slide}`;

/** Les éléments choisis ensemble (au moins deux). Un élément choisi seul (`C.el`) défait le groupe. */
export function groupEls(): Element[] {
  if (C.el && C.group.ids.length) C.group = { at: '', ids: [] };
  if (C.el || C.group.at !== here()) return [];
  const list = freeSlide()?.elements ?? [];
  const els = C.group.ids.map((id) => list.find((e) => e.id === id)).filter((e): e is Element => !!e);
  return els.length > 1 ? els : [];
}

/** Ce que les boutons de placement touchent : le groupe, sinon l'élément choisi. */
const picked = (): Element[] => {
  const g = groupEls();
  const e = curEl();
  return g.length ? g : e ? [e] : [];
};

/** Choisit ces éléments : aucun, un seul (`C.el`) ou plusieurs (le groupe). */
export function setPicked(ids: string[]) {
  if (ids.length > 1) Object.assign(C, { el: null, group: { at: here(), ids } });
  else Object.assign(C, { el: ids[0] ?? null, group: { at: '', ids: [] } });
}

/** Maj-clic : l'élément rejoint les éléments choisis, ou les quitte. */
export function toggle(id: string) {
  const now = picked().map((e) => e.id);
  setPicked(now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
  Object.assign(C, { editing: null, block: null, shapes: false, naming: false });
  if (C.tab === 'layouts' || C.tab === 'post') C.tab = 'slide';
  free.redraw();
}

// ---------------------------------------------------------------- ce qu'on voit d'un élément

/**
 * La place d'un élément à l'œil, en % de la diapositive. Pour un texte, la largeur de ses lignes et pas celle
 * de son cadre : un titre court dans un cadre pleine largeur se centre sur ce qu'on lit.
 */
function seen(e: Element): Box {
  const box = { x: e.x, y: e.y, w: e.w, h: hPct(e) };
  const nd = node(e.id);
  const tx = nd?.querySelector('.tx');
  const frame = $('#cs-frame');
  if (e.type !== 'text' || e.rot || !nd || !tx || !frame) return box;
  const rects = [...tx.getClientRects()].filter((r) => r.width > 0);
  if (!rects.length) return box;
  const fw = frame.getBoundingClientRect().width;
  const left = Math.min(...rects.map((r) => r.left));
  const right = Math.max(...rects.map((r) => r.right));
  // Par rapport à l'élément à l'écran : juste même si la diapositive n'est pas encore redessinée.
  return { ...box, x: e.x + ((left - nd.getBoundingClientRect().left) / fw) * 100, w: ((right - left) / fw) * 100 };
}

function union(list: Box[]): Box {
  const x = Math.min(...list.map((b) => b.x));
  const y = Math.min(...list.map((b) => b.y));
  return { x, y, w: Math.max(...list.map((b) => b.x + b.w)) - x, h: Math.max(...list.map((b) => b.y + b.h)) - y };
}

const H = ['left', 'center', 'right'];

/** Le décalage qui amène `b` contre `ref` : bord gauche, centre ou bord droit (bord du haut, milieu, bas). */
function shift(where: string, b: Box, ref: { x0: number; x1: number; y0: number; y1: number }): [number, number] {
  if (where === 'left') return [ref.x0 - b.x, 0];
  if (where === 'center') return [(ref.x0 + ref.x1) / 2 - (b.x + b.w / 2), 0];
  if (where === 'right') return [ref.x1 - (b.x + b.w), 0];
  if (where === 'top') return [0, ref.y0 - b.y];
  if (where === 'middle') return [0, (ref.y0 + ref.y1) / 2 - (b.y + b.h / 2)];
  return [0, ref.y1 - (b.y + b.h)];
}

/**
 * Déplace chaque élément de son décalage. Un texte plus étroit que son cadre y est d'abord resserré (comme
 * pour un bloc d'une mise en page fixe), sans bouger à l'œil : son cadre ne déborde pas de la diapositive.
 */
function moveAll(els: Element[], delta: (e: Element, b: Box) => [number, number], horizontal: boolean, label: string) {
  const moves = els.map((e) => {
    const b = seen(e);
    const [dx, dy] = delta(e, b);
    let { x, w } = e;
    if (horizontal && e.type === 'text' && b.w + 1 < e.w) {
      w = b.w + 1;
      x = e.align === 'center' ? b.x - 0.5 : e.align === 'right' ? b.x - 1 : b.x;
    }
    return { e, x: r1(x + dx), y: r1(e.y + dy), w: r1(w) };
  });
  if (moves.every((m) => Math.abs(m.x - m.e.x) < 0.15 && Math.abs(m.y - m.e.y) < 0.15)) return toast('Déjà à cette place.');
  for (const m of moves) show({ ...m.e, x: m.x, y: m.y, w: m.w });
  free.slide((s) => {
    for (const m of moves) {
      const t = s.elements?.find((x) => x.id === m.e.id);
      if (t) Object.assign(t, { x: m.x, y: m.y, w: m.w });
    }
  }, label);
}

const PLACED: Record<string, string> = {
  left: 'contre la marge gauche', center: 'centré dans la largeur', right: 'contre la marge droite',
  top: 'contre la marge du haut', middle: 'centré dans la hauteur', bottom: 'contre la marge du bas',
};
const ALIGNED: Record<string, string> = {
  left: 'bords gauches alignés', center: 'centres alignés', right: 'bords droits alignés',
  top: 'hauts alignés', middle: 'milieux alignés', bottom: 'bas alignés',
};

/** Place l'élément choisi, ou le groupe comme un seul bloc, contre une marge ou au centre de la diapositive. */
function placeOn(where: string) {
  const all = picked();
  const els = all.filter((e) => !e.locked);
  const d = C.detail;
  if (!els.length || !d) return toast(all.length > 1 ? 'Ils sont verrouillés : déverrouille-les d’abord.' : 'Il est verrouillé : déverrouille-le d’abord.');
  const g = union(els.map(seen));
  // Le centre est celui de la diapositive, pas celui des marges (celle du bas laisse la place du pied de page).
  const middle = where === 'center' || where === 'middle';
  const [dx, dy] = shift(where, g, middle ? { x0: 0, x1: 100, y0: 0, y1: 100 } : { x0: MARGIN.l, x1: MARGIN.r, y0: MARGIN.t, y1: MARGIN.b });
  const who = els.length > 1 ? `${els.length} éléments` : elLabel(d, els[0]);
  moveAll(els, () => [dx, dy], H.includes(where), `${PLACED[where]} · ${who}`);
  if (els.length < all.length) toast('Ceux qui sont verrouillés n’ont pas bougé.');
}

/** Aligne les éléments du groupe entre eux : sur le bord, le centre ou le milieu de l'ensemble. */
function alignAmong(where: string) {
  const all = groupEls();
  const els = all.filter((e) => !e.locked);
  if (!els.length) return toast('Ils sont verrouillés : déverrouille-les d’abord.');
  const g = union(all.map(seen));
  const ref = { x0: g.x, x1: g.x + g.w, y0: g.y, y1: g.y + g.h };
  moveAll(els, (_, b) => shift(where, b, ref), H.includes(where), `${ALIGNED[where]} · ${els.length} éléments`);
}

function duplicate(els: Element[]) {
  const list = freeSlide()?.elements ?? [];
  const copies = [...els]
    .sort((a, b) => list.indexOf(a) - list.indexOf(b))
    .map((e) => ({ ...structuredClone(e), id: newId(), x: r1(e.x + 3), y: r1(e.y + 3), locked: undefined }));
  setPicked(copies.map((e) => e.id));
  free.slide((s) => void (s.elements ??= []).push(...copies), `copie · ${els.length} éléments`);
}

function remove(els: Element[]) {
  const ids = new Set(els.map((e) => e.id));
  setPicked([]);
  free.slide((s) => void (s.elements = s.elements?.filter((e) => !ids.has(e.id))), `suppression · ${els.length} éléments`);
}

/** Un bouton `data-fr-group` : « place:center », « align:left », « dup », « del ». */
export function groupAct(name: string) {
  const [what, where] = name.split(':');
  if (what === 'place') return placeOn(where);
  if (what === 'align') return alignAmong(where);
  const els = groupEls();
  if (!els.length) return;
  if (what === 'dup') return duplicate(els);
  if (what === 'del') return remove(els);
}

/** Tous les éléments visibles et non verrouillés de la diapositive. */
function selectAll(): boolean {
  const ids = (freeSlide()?.elements ?? []).filter((e) => !e.hidden && !e.locked).map((e) => e.id);
  if (!ids.length) return false;
  setPicked(ids);
  Object.assign(C, { block: null, shapes: false, naming: false });
  free.redraw();
  return true;
}

/** ⌘A, et pour un groupe : les flèches, ⌫, ⌘D et Échap ; `true` : la touche est prise. */
export function groupKey(ev: KeyboardEvent): boolean {
  if (!freeSlide() || C.editing || C.commenting) return false;
  const cmd = ev.metaKey || ev.ctrlKey;
  if (cmd && ev.key.toLowerCase() === 'a') {
    ev.preventDefault();
    return selectAll() || true;
  }
  const els = groupEls();
  if (!els.length) return false;
  if (cmd && ev.key.toLowerCase() === 'd') {
    ev.preventDefault();
    duplicate(els);
    return true;
  }
  if (cmd) return false;
  if (ev.key === 'Backspace' || ev.key === 'Delete') {
    ev.preventDefault();
    remove(els);
    return true;
  }
  if (ev.key === 'Escape') {
    setPicked([]);
    free.redraw();
    return true;
  }
  const step = ev.shiftKey ? 2 : 0.5;
  const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  const m = move[ev.key];
  if (!m) return false;
  ev.preventDefault();
  const movable = els.filter((e) => !e.locked);
  const to = movable.map((e) => ({ id: e.id, x: r1(e.x + m[0]), y: r1(e.y + m[1]) }));
  movable.forEach((e, i) => show({ ...e, ...to[i] }));
  free.slide((s) => {
    for (const p of to) {
      const t = s.elements?.find((x) => x.id === p.id);
      if (t) Object.assign(t, { x: p.x, y: p.y });
    }
  }, undefined, `fr-gnudge-${C.slide}-${els.map((e) => e.id).join(',')}`);
  drawFree();
  return true;
}

// ---------------------------------------------------------------- glisser le groupe, tracer un cadre

type GroupDrag = { id: string; sx: number; sy: number; els: Element[]; box: Box; ids: Set<string>; moved: boolean; dx: number; dy: number };
type Marquee = { sx: number; sy: number; x0: number; y0: number; x1: number; y1: number; keep: string[]; ids: string[]; moved: boolean };
let gdrag: GroupDrag | null = null;
let marquee: Marquee | null = null;

/** Le point sous le pointeur, en % de la diapositive (il peut sortir de la diapositive). */
function at(ev: PointerEvent, frame: HTMLElement): [number, number] {
  const r = frame.getBoundingClientRect();
  return [((ev.clientX - r.left) / r.width) * 100, ((ev.clientY - r.top) / r.height) * 100];
}

const rect = (m: Marquee): Box => ({ x: Math.min(m.x0, m.x1), y: Math.min(m.y0, m.y1), w: Math.abs(m.x1 - m.x0), h: Math.abs(m.y1 - m.y0) });

/**
 * Un appui que le groupe prend : Maj-clic sur un élément, un appui sur l'un des éléments choisis ensemble
 * (ils se glissent ensemble), ou sur le vide autour d'eux (le cadre qui en choisit plusieurs).
 */
export function groupDown(ev: PointerEvent): boolean {
  const t = ev.target as HTMLElement;
  const frame = $('#cs-frame');
  if (!freeSlide() || !frame || ev.button !== 0 || C.commenting || C.editing) return false;
  if (t.closest('[data-fr-h], [data-cs-pin-form], #cs-frame .cs [data-b]')) return false;
  const nd = t.closest<HTMLElement>('#cs-frame .cs [data-el]');
  if (nd) {
    const id = nd.dataset.el!;
    if (ev.shiftKey) {
      ev.preventDefault();
      toggle(id);
      return true;
    }
    const all = groupEls();
    if (!all.some((e) => e.id === id)) return false;
    markClick(id);
    const els = all.filter((e) => !e.locked).map((e) => structuredClone(e));
    gdrag = { id, sx: ev.clientX, sy: ev.clientY, els, box: union(els.length ? els.map(seen) : all.map(seen)), ids: new Set(all.map((e) => e.id)), moved: false, dx: 0, dy: 0 };
    frame.setPointerCapture(ev.pointerId);
    ev.preventDefault();
    return true;
  }
  if (t !== $('#cs-box') && !t.closest('#cs-frame')) return false;
  const [x, y] = at(ev, frame);
  const keep = ev.shiftKey ? picked().map((e) => e.id) : [];
  marquee = { sx: ev.clientX, sy: ev.clientY, x0: x, y0: y, x1: x, y1: y, keep, ids: keep, moved: false };
  if (!ev.shiftKey && (C.el || C.group.ids.length || C.shapes)) {
    setPicked([]);
    C.shapes = false;
    free.redraw();
  }
  frame.setPointerCapture(ev.pointerId);
  ev.preventDefault();
  return true;
}

export function groupMove(ev: PointerEvent): boolean {
  const frame = $('#cs-frame');
  if (marquee) {
    const m = marquee;
    if (!frame) return true;
    [m.x1, m.y1] = at(ev, frame);
    if (!m.moved && Math.hypot(ev.clientX - m.sx, ev.clientY - m.sy) < 4) return true;
    m.moved = true;
    // Un élément est pris quand le cadre l'entoure tout entier (une photo en fond n'est pas prise au passage).
    const r = rect(m);
    const inside = (b: Box) => b.x >= r.x - 0.3 && b.y >= r.y - 0.3 && b.x + b.w <= r.x + r.w + 0.3 && b.y + b.h <= r.y + r.h + 0.3;
    const hits = (freeSlide()?.elements ?? []).filter((e) => !e.hidden && !e.locked && inside(seen(e))).map((e) => e.id);
    m.ids = [...new Set([...m.keep, ...hits])];
    drawFree();
    return true;
  }
  const g = gdrag;
  if (!g) return false;
  if (!frame) return true;
  const px = ev.clientX - g.sx;
  const py = ev.clientY - g.sy;
  if (!g.moved && Math.hypot(px, py) < 3) return true;
  g.moved = true;
  let dx = (px / frame.clientWidth) * 100;
  let dy = (py / frame.clientHeight) * 100;
  let lines: [string, number][] = [];
  if (!ev.altKey) {
    const b = { x: g.box.x + dx, y: g.box.y + dy, w: g.box.w };
    lines = pull(b, g.box.h, (id) => g.ids.has(id));
    dx = b.x - g.box.x;
    dy = b.y - g.box.y;
  }
  g.dx = r1(dx);
  g.dy = r1(dy);
  for (const e of g.els) show({ ...e, x: r1(e.x + g.dx), y: r1(e.y + g.dy) });
  drawFree();
  showGuides(lines);
  return true;
}

export function groupUp(): boolean {
  if (marquee) {
    const m = marquee;
    marquee = null;
    if (m.moved) {
      setPicked(m.ids);
      if (C.tab === 'layouts' || C.tab === 'post') C.tab = 'slide';
      free.redraw();
    } else drawFree();
    return true;
  }
  const g = gdrag;
  if (!g) return false;
  gdrag = null;
  showGuides([]);
  if (!g.moved) {
    // Un clic sur l'un d'eux, sans glisser : il est choisi seul.
    setPicked([g.id]);
    free.redraw();
    return true;
  }
  if (!g.els.length) return drawFree(), true;
  free.slide((s) => {
    for (const e of g.els) {
      const t = s.elements?.find((x) => x.id === e.id);
      if (t) Object.assign(t, { x: r1(e.x + g.dx), y: r1(e.y + g.dy) });
    }
  }, `déplacement · ${g.els.length} éléments`);
  return true;
}

export function groupCancel() {
  marquee = null;
  gdrag = null;
  showGuides([]);
}

// ---------------------------------------------------------------- à l'écran

function toolbar(n: number) {
  const b = (act: string, ic: IconName, title: string) => `<button data-fr-group="${act}" title="${title}">${icon(ic, 14)}</button>`;
  return `<b class="fr-count">${n} éléments</b><span class="fr-sep"></span>
    ${b('place:center', 'placeCenter', 'Centrer dans la largeur de la diapositive, comme un seul bloc : les écarts entre eux restent')}
    ${b('place:middle', 'placeMiddle', 'Centrer dans la hauteur de la diapositive, comme un seul bloc : les écarts entre eux restent')}
    <span class="fr-sep"></span>${b('dup', 'duplicate', 'Dupliquer (⌘D)')}${b('del', 'trash', 'Supprimer (⌫)')}`;
}

/** Le cadre de chaque élément choisi, celui de l'ensemble et sa barre ; ou le cadre qu'on trace. `false` : rien à montrer. */
function drawGroup(over: HTMLElement, d: CarouselDetail): boolean {
  const ids = marquee?.moved ? marquee.ids : groupEls().map((e) => e.id);
  if (!marquee?.moved && ids.length < 2) return false;
  const frame = $('#cs-frame')!;
  const fw = frame.clientWidth / 100;
  const fh = frame.clientHeight / 100;
  const list = freeSlide()?.elements ?? [];
  const boxes: Box[] = [];
  let html = '';
  for (const id of ids) {
    const e = list.find((x) => x.id === id);
    if (!e || !node(id)) continue;
    // Pendant le glisser, l'élément à l'écran est déjà à sa nouvelle place.
    const live = gdrag?.ids.has(id) && !e.locked ? { ...e, x: e.x + gdrag.dx, y: e.y + gdrag.dy } : e;
    const b = seen(live);
    boxes.push(b);
    html += `<div class="fr-sel member ${e.locked ? 'locked' : ''}" style="left:${b.x * fw}px;top:${b.y * fh}px;width:${b.w * fw}px;height:${b.h * fh}px;transform:rotate(${e.rot ?? 0}deg)"></div>`;
  }
  let tb = $('#fr-tb');
  const g = boxes.length ? union(boxes) : null;
  const px = g && { left: g.x * fw, top: g.y * fh, width: g.w * fw, height: g.h * fh };
  if (px && boxes.length > 1)
    html += `<div class="fr-group" style="left:${px.left}px;top:${px.top}px;width:${px.width}px;height:${px.height}px"><span class="fr-tag">${boxes.length} éléments</span></div>`;
  if (marquee?.moved) {
    const r = rect(marquee);
    html += `<div class="fr-marquee" style="left:${r.x}%;top:${r.y}%;width:${r.w}%;height:${r.h}%"></div>`;
  }
  over.innerHTML = html;
  if (marquee || gdrag?.moved || !px) {
    tb?.remove();
    return true;
  }
  if (!tb) {
    tb = document.createElement('div');
    tb.id = 'fr-tb';
    tb.className = 'fr-tb';
    $('#cs-box')?.appendChild(tb);
  }
  const bar = toolbar(boxes.length);
  if (tb.dataset.html !== bar) {
    tb.innerHTML = bar;
    tb.dataset.html = bar;
  }
  placeToolbar(tb, px);
  return true;
}

free.group = drawGroup;
