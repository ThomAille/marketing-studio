import { $ } from './atelierState';
import type { Element, SlideDesign } from './carouselApi';
import { curEl, elLabel, free, freeSlide, node, placeToolbar } from './carouselFree';
import { C } from './carouselState';
import { icon } from './icons';

/**
 * Recadrer une image sur la diapositive : on la glisse dans son cadre, la molette (ou le curseur) la grossit, et ce
 * qui dépasse du cadre reste visible en clair. Vaut pour une image posée, pour la photo de fond d'une diapositive
 * libre et pour l'image d'une mise en page fixe. Le moteur lit `focus` (en %) et `zoom` : l'image couvre toujours
 * son cadre (free.rs, backdrop.rs). Pendant le geste seul l'écran bouge ; la retouche part au relâché.
 */

const MAX = 5;
/** Le recadrage en cours : sur quelle diapositive, et quoi (« el:<id> », ou « slide » pour l'image de la diapositive). */
let on: { at: string; what: string } | null = null;
/** Le cadrage montré pendant un geste, avant qu'il soit dans la maquette. */
let live: Crop | null = null;

type Crop = { focus: [number, number]; zoom: number };
type Box = { left: number; top: number; w: number; h: number; rot: number; ox: number; oy: number };

const here = () => `${C.open}|${C.slide}`;
const slide = (): SlideDesign | null => C.detail?.design.slides[C.slide] ?? null;
const element = (): Element | null => (on?.what.startsWith('el:') ? freeSlide()?.elements?.find((e) => e.id === on!.what.slice(3)) ?? null : null);

/** L'image qu'on recadre, dans la page. */
function picture(): HTMLImageElement | null {
  if (!on) return null;
  if (on.what !== 'slide') return node(on.what.slice(3))?.querySelector('img') ?? null;
  return document.querySelector<HTMLImageElement>('#cs-frame .cs .bgimg') ?? document.querySelector<HTMLImageElement>('#cs-frame .cs .b-image img');
}

export const cropping = () => !!on && on.at === here() && !C.commenting && (on.what === 'slide' ? !!slide() : !!element());

/** Le cadrage de l'image : celui du geste, sinon celui de la maquette. */
function now(): Crop {
  if (live) return live;
  const s = on?.what === 'slide' ? slide() : element();
  return { focus: [...(s?.focus ?? [50, 50])] as [number, number], zoom: s?.zoom ?? 1 };
}

export function startCrop(what?: string) {
  const e = curEl();
  const target = what ?? (e?.type === 'image' && e.src && !e.locked ? `el:${e.id}` : null);
  if (!target) return;
  on = { at: here(), what: target };
  live = null;
  const img = picture();
  if (!img) return stopCrop();
  Object.assign(C, { block: null, shapes: false, ...(target === 'slide' ? { el: null } : {}) });
  // « Image entière » n'a pas de cadrage : on part de l'image qui remplit son cadre.
  if ((on.what === 'slide' ? slide() : element())?.fit === 'contain') img.style.objectFit = 'cover';
  if (!img.naturalWidth) img.addEventListener('load', () => drawCrop(), { once: true });
  free.redraw();
}

export function stopCrop() {
  if (!on) return;
  on = null;
  live = null;
  free.redraw();
}

// ---------------------------------------------------------------- la géométrie

const scale = () => ($('#cs-frame')?.clientWidth ?? 1) / (C.detail?.width ?? 1080);

/** Le cadre de l'image, en pixels de la diapositive, et son centre de rotation. */
function frameOf(img: HTMLImageElement): Box {
  const box = (img.parentElement?.classList.contains('zm') ? img.parentElement : img) as HTMLElement;
  const el = on!.what === 'slide' ? null : node(on!.what.slice(3));
  if (!el) {
    // Sans rotation : sa place à l'écran. Le zoom de l'image n'en change pas le cadre.
    const holder = img.classList.contains('bgimg') ? document.querySelector('#cs-frame .cs')! : img.parentElement!;
    const [r, f, k] = [holder.getBoundingClientRect(), $('#cs-frame')!.getBoundingClientRect(), scale()];
    return { left: (r.left - f.left) / k, top: (r.top - f.top) / k, w: r.width / k, h: r.height / k, rot: 0, ox: 0, oy: 0 };
  }
  let [x, y] = [0, 0];
  for (let n: HTMLElement | null = box; n && n !== el; n = n.offsetParent as HTMLElement | null) [x, y] = [x + n.offsetLeft, y + n.offsetTop];
  return { left: el.offsetLeft + x, top: el.offsetTop + y, w: box.offsetWidth, h: box.offsetHeight, rot: element()?.rot ?? 0, ox: el.offsetWidth / 2 - x, oy: el.offsetHeight / 2 - y };
}

/** La taille de l'image entière quand elle couvre son cadre, grossie de `zoom`. */
export function cover(w: number, h: number, iw: number, ih: number, zoom: number): [number, number] {
  const s = Math.max(w / iw, h / ih) * zoom;
  return [iw * s, ih * s];
}

/** `focus` est la part du débord laissée d'un côté : 0 cale l'image à gauche (ou en haut), 100 à droite (ou en bas). */
const offset = (focus: number, frame: number, size: number) => (focus / 100) * (frame - size);
const focusAt = (off: number, frame: number, size: number, before: number) =>
  size - frame < 0.5 ? before : Math.min(100, Math.max(0, (off / (frame - size)) * 100));

/** Le cadrage après un déplacement de (dx, dy), en pixels de la diapositive. */
export function moveCrop(c: Crop, w: number, h: number, iw: number, ih: number, dx: number, dy: number): Crop {
  const [sw, sh] = cover(w, h, iw, ih, c.zoom);
  return { zoom: c.zoom, focus: [focusAt(offset(c.focus[0], w, sw) + dx, w, sw, c.focus[0]), focusAt(offset(c.focus[1], h, sh) + dy, h, sh, c.focus[1])] };
}

/** Le cadrage à un autre zoom, le milieu du cadre restant sur le même point de l'image. */
export function zoomCrop(c: Crop, w: number, h: number, iw: number, ih: number, zoom: number): Crop {
  const z = Math.min(MAX, Math.max(1, zoom));
  const [a, b] = [cover(w, h, iw, ih, c.zoom), cover(w, h, iw, ih, z)];
  const k = z / c.zoom;
  const at = (focus: number, frame: number, from: number, to: number) => focusAt(frame / 2 - (frame / 2 - offset(focus, frame, from)) * k, frame, to, focus);
  return { zoom: z, focus: [at(c.focus[0], w, a[0], b[0]), at(c.focus[1], h, a[1], b[1])] };
}

// ---------------------------------------------------------------- l'écran

/** L'image suit, sans attendre le moteur : le même cadrage que free.rs (`framed` : une image posée) et slide.css. */
export function showCrop(img: HTMLImageElement, c: Crop, framed: boolean) {
  const at = `${c.focus[0]}% ${c.focus[1]}%`;
  if (!framed) return void Object.assign(img.style, { objectPosition: at, transformOrigin: at, scale: String(c.zoom) });
  if (!img.parentElement!.classList.contains('zm')) {
    // L'arrondi ou la découpe du cadre passent à une boîte fixe : l'image grossit dedans.
    const box = document.createElement('span');
    box.className = 'zm';
    box.style.cssText = img.style.cssText;
    for (const p of ['object-fit', 'object-position']) box.style.removeProperty(p);
    img.before(box);
    box.append(img);
    img.style.cssText = 'object-fit:cover';
  }
  Object.assign(img.style, { objectPosition: at, transformOrigin: at, transform: `scale(${c.zoom})` });
}

const shown = (zoom: number) => `×${zoom.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}`;

/** Le cadre, l'image entière en clair autour, et la barre du zoom. `true` : on recadre, rien d'autre ne se dessine. */
export function drawCrop(): boolean {
  const frame = $('#cs-frame');
  const img = cropping() ? picture() : null;
  let over = $('#cs-crop');
  let tb = $('#cs-crop-tb');
  if (!frame || !img) {
    if (on && !cropping()) on = live = null;
    over?.remove();
    tb?.remove();
    return false;
  }
  if (!over) {
    over = document.createElement('div');
    over.id = 'cs-crop';
    over.innerHTML = '<div class="crop-sel"><img class="crop-ghost" alt="" draggable="false" /><i class="crop-grid"></i></div>';
    frame.append(over);
  }
  const [b, c, k] = [frameOf(img), now(), scale()];
  const [iw, ih] = [img.naturalWidth || b.w, img.naturalHeight || b.h];
  const [w, h] = cover(b.w, b.h, iw, ih, c.zoom);
  const [x, y] = [offset(c.focus[0], b.w, w), offset(c.focus[1], b.h, h)];
  const px = (v: number) => `${Math.round(v * k * 10) / 10}px`;
  const sel = over.firstElementChild as HTMLElement;
  Object.assign(sel.style, { left: px(b.left), top: px(b.top), width: px(b.w), height: px(b.h), transform: b.rot ? `rotate(${b.rot}deg)` : '', transformOrigin: `${px(b.ox)} ${px(b.oy)}` });
  const ghost = sel.firstElementChild as HTMLImageElement;
  if (ghost.src !== img.src) ghost.src = img.src;
  const n = (v: number) => Math.round(v * k * 10) / 10;
  Object.assign(ghost.style, { left: px(x), top: px(y), width: px(w), height: px(h), clipPath: `path(evenodd, "M0 0H${n(w)}V${n(h)}H0Z M${n(-x)} ${n(-y)}h${n(b.w)}v${n(b.h)}h${-n(b.w)}z")` });
  if (!tb) {
    tb = document.createElement('div');
    tb.id = 'cs-crop-tb';
    tb.className = 'fr-tb';
    tb.innerHTML = `${icon('crop', 13)}<input type="range" min="1" max="${MAX}" step="0.02" data-cs-crop-zoom aria-label="Grossissement" /><b class="crop-x"></b>
      <button data-cs-crop-reset title="L’image remplit juste son cadre, centrée">${icon('undo', 13)} Centrer</button><span class="fr-sep"></span><button class="crop-ok" data-cs-crop-done title="Entrée ou Échap">${icon('check', 13)} Terminé</button>`;
    $('#cs-box')?.append(tb);
  }
  const range = tb.querySelector('input')!;
  if (Number(range.value) !== c.zoom) range.value = String(c.zoom);
  tb.querySelector('.crop-x')!.textContent = shown(c.zoom);
  if (!drag) placeToolbar(tb, { left: b.left * k, top: b.top * k, width: b.w * k, height: b.h * k });
  return true;
}

function set(c: Crop) {
  const img = picture();
  if (!img) return;
  live = c;
  showCrop(img, c, on!.what !== 'slide');
  drawCrop();
}

/** Écrit le cadrage dans la maquette. */
function store() {
  const c = live;
  if (!on || !c) return;
  const r = (v: number) => Math.round(v * 10) / 10;
  const zoom = Math.round(c.zoom * 100) / 100;
  const focus: [number, number] = [r(c.focus[0]), r(c.focus[1])];
  const put = (x: { focus?: [number, number]; zoom?: number; fit?: string }) => {
    x.focus = focus[0] === 50 && focus[1] === 50 ? undefined : focus;
    x.zoom = zoom > 1 ? zoom : undefined;
    if (x.fit === 'contain') x.fit = undefined;
  };
  const { what } = on;
  const e = element();
  live = null;
  free.slide((s) => {
    const x = what === 'slide' ? s : s.elements?.find((y) => y.id === what.slice(3));
    if (x) put(x);
  }, `recadrage · ${e && C.detail ? elLabel(C.detail, e) : 'image'}`);
}

let timer = 0;
const storeSoon = () => {
  window.clearTimeout(timer);
  timer = window.setTimeout(store, 450);
};

// ---------------------------------------------------------------- gestes

let drag: { x: number; y: number; from: Crop; moved: boolean } | null = null;

/** Un appui pendant le recadrage : sur l'image, on la glisse ; ailleurs sur la scène, on a fini. */
export function cropDown(ev: PointerEvent): boolean {
  if (!cropping()) return false;
  const t = ev.target as HTMLElement;
  if (t.closest('#cs-crop-tb')) return true;
  if (t.closest('.crop-sel')) {
    if (ev.button !== 0) return true;
    ev.preventDefault();
    $('#cs-frame')!.setPointerCapture(ev.pointerId);
    drag = { x: ev.clientX, y: ev.clientY, from: now(), moved: false };
    return true;
  }
  if (!t.closest('#cs-box')) return false;
  ev.preventDefault();
  stopCrop();
  return true;
}

export function cropMove(ev: PointerEvent): boolean {
  if (!drag) return false;
  const img = picture();
  const [px, py] = [ev.clientX - drag.x, ev.clientY - drag.y];
  if (!img || (!drag.moved && Math.hypot(px, py) < 2)) return true;
  drag.moved = true;
  const b = frameOf(img);
  // Dans le repère du cadre : une photo de travers se glisse dans son propre sens.
  const a = (-b.rot * Math.PI) / 180;
  const [dx, dy] = [(px * Math.cos(a) - py * Math.sin(a)) / scale(), (px * Math.sin(a) + py * Math.cos(a)) / scale()];
  set(moveCrop(drag.from, b.w, b.h, img.naturalWidth, img.naturalHeight, dx, dy));
  return true;
}

export function cropUp(): boolean {
  const g = drag;
  if (!g) return false;
  drag = null;
  if (g.moved) store();
  drawCrop();
  return true;
}

function zoomTo(zoom: number) {
  const img = picture();
  if (!img?.naturalWidth) return;
  const b = frameOf(img);
  set(zoomCrop(now(), b.w, b.h, img.naturalWidth, img.naturalHeight, zoom));
}

/** Les flèches glissent l'image, + et − la grossissent, Entrée et Échap terminent. */
export function cropKey(ev: KeyboardEvent): boolean {
  if (!cropping() || ev.metaKey || ev.ctrlKey) return false;
  const img = picture();
  if (!img) return false;
  const step = ev.shiftKey ? 40 : 8;
  const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[ev.key];
  const b = frameOf(img);
  if (ev.key === 'Enter' || ev.key === 'Escape') stopCrop();
  else if (move) set(moveCrop(now(), b.w, b.h, img.naturalWidth, img.naturalHeight, move[0], move[1]));
  else if (ev.key === '+' || ev.key === '=') zoomTo(now().zoom * 1.05);
  else if (ev.key === '-') zoomTo(now().zoom / 1.05);
  else return false;
  if (on) storeSoon();
  ev.preventDefault();
  return true;
}

export function initCrop() {
  free.crop = drawCrop;
  free.cropStart = startCrop;
  const root = $('#view-atelier')!;
  root.addEventListener('wheel', (ev) => {
    if (!cropping() || !(ev.target as HTMLElement).closest('#cs-box')) return;
    ev.preventDefault();
    zoomTo(now().zoom * Math.exp(-(ev as WheelEvent).deltaY * 0.0025));
    storeSoon();
  }, { passive: false });
  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.matches('[data-cs-crop-zoom]')) zoomTo(Number(t.value));
  });
  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (!t.matches('[data-cs-crop-zoom]')) return;
    store();
    // Les touches reviennent à l'image : Entrée et Échap terminent.
    t.blur();
  });
}

export function onCropClick(t: HTMLElement): boolean {
  const start = t.closest<HTMLElement>('[data-cs-crop]')?.dataset.csCrop;
  if (start) return (cropping() ? stopCrop() : startCrop(start === 'slide' ? 'slide' : undefined)), true;
  if (t.closest('[data-cs-crop-done]')) return stopCrop(), true;
  if (!t.closest('[data-cs-crop-reset]')) return false;
  set({ focus: [50, 50], zoom: 1 });
  store();
  return true;
}
