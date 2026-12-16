import type { StyleElement, StyleScreen, VideoProps } from '../video/types';
import { cropScene, renderCrop, toggleCrop } from './atelierCrop';
import { A, $, hooks } from './atelierState';
import { blockKey, blockScene, blocksOf, editEl, isBlock, sceneIndex, styled } from './atelierStyle';
import { sceneStart } from './atelierView';

/**
 * La mise en page sur l'aperçu de l'Atelier : le lecteur se pose sur l'écran retouché, un calque par-dessus
 * montre les éléments ; on en choisit un d'un clic, on le glisse (il s'aimante au centre et aux marges), on
 * l'agrandit par ses poignées, on le tourne. Pendant un geste, seul l'aperçu bouge (les props du lecteur) ;
 * la retouche est enregistrée dans la vidéo au relâché.
 */

const W = 1080;
const H = 1920;
const SNAP = 0.8;

/** On met en page : le niveau d'une scène (ou d'un calque) d'une vidéo qui a un style ou des blocs de texte, ou la couverture dessinée. */
export function editing(): boolean {
  const post = A.detail?.post;
  if (!post || !A.styles || !A.detail?.preview || A.playing) return false;
  if (A.screen === 'cover') return A.tab === 'texts' && post.cover?.kind === 'dessin';
  return A.tab === 'style' && cropScene() === null && (styled(post, A.styles) || blocksOf(post).length > 0);
}

/** L'image où l'écran retouché est entier (tout y est apparu). */
export function seekScreen() {
  const d = A.detail;
  const pv = d?.preview;
  const post = d?.post;
  if (!pv || !post || !A.player || A.screen === 'cover') return;
  A.player.pause();
  const last = (i: number) => sceneStart(d, i) + Math.max(0, pv.scenes[i] - 2);
  const frame = A.screen === 'hook' ? last(0) : A.screen === 'scene' ? last(sceneIndex(post)) : pv.frames - 2;
  A.player.seek(frame);
}

/** L'écran que le lecteur montre, dans ses props : c'est lui qu'un geste modifie. */
function liveScreen(props: VideoProps): StyleScreen | null {
  const post = A.detail?.post;
  if (!post) return null;
  if (A.screen === 'cover') return props.cover?.kind === 'dessin' ? { elements: props.cover.elements } : null;
  const s = props.style;
  if (!s) return null;
  if (A.screen === 'scene') {
    const i = String(sceneIndex(post));
    if (A.only && !s.only[i]) s.only[i] = structuredClone(s.scene);
    return s.only[i] ?? s.scene;
  }
  return s[A.screen];
}

/** Ce qu'on peut prendre sur l'aperçu, le dernier devant : les éléments de l'écran, puis les blocs de texte de la scène. */
type Item = { key: string; e: StyleElement };
function items(): Item[] {
  const props = A.detail?.preview?.props;
  const post = A.detail?.post;
  if (!props || !post) return [];
  const i = A.screen === 'cover' ? null : blockScene(post);
  return [
    ...(liveScreen(props)?.elements ?? []).map((e) => ({ key: e.id, e })),
    ...(i === null ? [] : props.scenes[i]?.blocks ?? []).map((e) => ({ key: blockKey(e.id), e })),
  ];
}
const liveEl = (key: string): StyleElement | null => items().find((x) => x.key === key)?.e ?? null;

/** La hauteur d'un élément en % : la sienne, ou celle de ses lignes pour un texte. */
function hPct({ key, e }: Item): number {
  if (e.type !== 'text' && e.h !== undefined) return e.h;
  // Un bloc et un calque peuvent avoir le même id : chacun est cherché chez lui (src/video/blocks.tsx).
  const nodes = [...($('#atelier-player')?.querySelectorAll<HTMLElement>(`[data-vel="${CSS.escape(e.id)}"]`) ?? [])];
  const node = nodes.find((n) => !!n.closest('[data-vblocks]') === isBlock(key));
  return node ? (node.offsetHeight / H) * 100 : 6;
}

// ---------------------------------------------------------------- le calque

const box = (it: Item, on: boolean) => {
  const { key, e } = it;
  const handles = on
    ? `${(e.type === 'text' ? ['nw', 'ne', 'sw', 'se', 'w', 'e'] : ['nw', 'ne', 'sw', 'se', 'n', 's', 'w', 'e']).map((h) => `<i class="vh vh-${h}" data-vh="${h}"></i>`).join('')}<i class="vh vh-rot" data-vh="rot"></i>`
    : '';
  return `<div class="vbox ${on ? 'on' : ''}" data-vbox="${key}" style="left:${e.x}%;top:${e.y}%;width:${e.w}%;height:${hPct(it)}%;${e.rot ? `transform:rotate(${e.rot}deg);` : ''}">${handles}</div>`;
};

/** Redessine le calque : un cadre léger par élément, et les poignées de l'élément choisi. */
export function renderOverlay() {
  renderCrop();
  const layer = $('#atelier-vedit');
  if (!layer) return;
  const on = editing();
  layer.classList.toggle('on', on);
  layer.classList.toggle('cover', on && A.screen === 'cover');
  $('#atelier-pins')?.classList.toggle('hidden-by-edit', on || cropScene() !== null);
  if (!on || gesture) {
    if (!on) layer.innerHTML = '';
    return;
  }
  const list = items();
  if (!list.length) return void (layer.innerHTML = '');
  // Les hauteurs des textes se lisent dans le lecteur une fois qu'il a dessiné l'écran.
  requestAnimationFrame(() => {
    if (gesture) return;
    layer.innerHTML = list.filter((x) => !x.e.hidden).map((x) => box(x, x.key === A.el)).join('');
  });
}

// ---------------------------------------------------------------- les gestes

type Gesture = { kind: 'move' | 'resize' | 'rotate'; key: string; handle: string; sx: number; sy: number; orig: StyleElement; rect: DOMRect; h: number; moved: boolean };
let gesture: Gesture | null = null;
let frameAsked = 0;

/** L'aperçu suit le geste, une fois par image affichée. */
function redraw() {
  if (frameAsked) return;
  frameAsked = requestAnimationFrame(() => {
    frameAsked = 0;
    hooks.stage();
  });
}

/** Montre un réglage du calque choisi pendant qu'on le tire ; il s'enregistre au relâché. */
export function liveEdit(fn: (e: StyleElement) => void) {
  const e = A.el ? liveEl(A.el) : null;
  if (!e) return;
  fn(e);
  redraw();
}

const pct = (ev: PointerEvent, rect: DOMRect) => ({ x: ((ev.clientX - rect.left) / rect.width) * 100, y: ((ev.clientY - rect.top) / rect.height) * 100 });

/** Le point est dans l'élément (tourné ou non). */
function inside(it: Item, x: number, y: number): boolean {
  const { e } = it;
  const h = hPct(it);
  const cx = e.x + e.w / 2;
  const cy = e.y + h / 2;
  const a = (-(e.rot ?? 0) * Math.PI) / 180;
  // Dans des unités égales (pixels), puis retour en % pour comparer.
  const px = (x - cx) * W;
  const py = (y - cy) * H;
  const lx = (px * Math.cos(a) - py * Math.sin(a)) / W;
  const ly = (px * Math.sin(a) + py * Math.cos(a)) / H;
  return Math.abs(lx) <= e.w / 2 + 0.5 && Math.abs(ly) <= h / 2 + 0.5;
}

/** Aimante une position aux marges (5 %), au centre et aux bords. */
function snap(v: number, size: number): number {
  for (const target of [0, 5, 50 - size / 2, 95 - size, 100 - size]) if (Math.abs(v - target) < SNAP) return target;
  return Math.round(v * 10) / 10;
}

function onDown(ev: PointerEvent) {
  const layer = ev.currentTarget as HTMLElement;
  const list = items();
  if (!list.length || ev.button !== 0) return;
  const rect = layer.getBoundingClientRect();
  const handle = (ev.target as HTMLElement).dataset.vh;
  const p = pct(ev, rect);
  let it = handle && A.el ? list.find((x) => x.key === A.el) ?? null : null;
  if (!it) {
    it = [...list].reverse().find((x) => !x.e.hidden && inside(x, p.x, p.y)) ?? null;
    const changed = (it?.key ?? null) !== A.el;
    A.el = it?.key ?? null;
    if (changed) hooks.render();
  }
  if (!it || it.e.locked) return;
  ev.preventDefault();
  layer.setPointerCapture(ev.pointerId);
  gesture = { kind: handle === 'rot' ? 'rotate' : handle ? 'resize' : 'move', key: it.key, handle: handle ?? '', sx: p.x, sy: p.y, orig: structuredClone(it.e), rect, h: hPct(it), moved: false };
}

function onMove(ev: PointerEvent) {
  const g = gesture;
  if (!g) return;
  const e = liveEl(g.key);
  if (!e) return;
  const p = pct(ev, g.rect);
  const dx = p.x - g.sx;
  const dy = p.y - g.sy;
  if (!g.moved && Math.abs(dx) + Math.abs(dy) < 0.4) return;
  g.moved = true;
  const o = g.orig;
  if (g.kind === 'move') {
    e.x = snap(o.x + dx, o.w);
    e.y = snap(o.y + dy, g.h);
  } else if (g.kind === 'rotate') {
    const cx = o.x + o.w / 2;
    const cy = o.y + g.h / 2;
    let a = (Math.atan2((p.y - cy) * H, (p.x - cx) * W) * 180) / Math.PI + 90;
    a = ((a + 540) % 360) - 180;
    for (const t of [0, 90, -90, 180, -180]) if (Math.abs(a - t) < 4) a = t;
    e.rot = Math.round(a);
  } else {
    const hd = g.handle;
    const west = hd.includes('w');
    const north = hd.includes('n');
    const w = Math.max(3, o.w + (west ? -dx : hd.includes('e') ? dx : 0));
    if (e.type === 'text') {
      // Un coin agrandit le texte avec sa boîte ; un côté change sa largeur.
      if (hd.length === 2) e.size = Math.max(12, Math.round((o.size ?? 60) * (w / o.w)));
      e.w = Math.round(w * 10) / 10;
      if (west) e.x = Math.round((o.x + o.w - w) * 10) / 10;
    } else {
      const h0 = o.h ?? g.h;
      let h = Math.max(2, h0 + (north ? -dy : hd.includes('s') ? dy : 0));
      // Un coin garde les proportions.
      if (hd.length === 2) h = (h0 * w) / o.w;
      e.w = Math.round(w * 10) / 10;
      e.h = Math.round(h * 10) / 10;
      if (west) e.x = Math.round((o.x + o.w - w) * 10) / 10;
      if (north || (hd.length === 2 && hd.startsWith('n'))) e.y = Math.round((o.y + h0 - h) * 10) / 10;
    }
  }
  const b = $('#atelier-vedit')?.querySelector<HTMLElement>(`[data-vbox="${CSS.escape(g.key)}"]`);
  if (b) {
    b.style.left = `${e.x}%`;
    b.style.top = `${e.y}%`;
    b.style.width = `${e.w}%`;
    if (e.h !== undefined && e.type !== 'text') b.style.height = `${e.h}%`;
    b.style.transform = e.rot ? `rotate(${e.rot}deg)` : '';
  }
  redraw();
}

function onUp() {
  const g = gesture;
  gesture = null;
  if (!g?.moved) return renderOverlay();
  const e = liveEl(g.key);
  if (!e) return;
  const keys = ['x', 'y', 'w', 'h', 'rot', 'size'] as const;
  const done = Object.fromEntries(keys.map((k) => [k, e[k]]));
  editEl((x) => {
    for (const k of keys) {
      const v = done[k];
      if (v === undefined || (k === 'rot' && !v)) delete x[k];
      else (x as Record<string, unknown>)[k] = v;
    }
  }, g.kind === 'move' ? 'Élément déplacé' : g.kind === 'rotate' ? 'Élément tourné' : 'Élément agrandi');
}

/** Double-clic sur un texte : son champ dans le panneau, prêt à écrire ; à côté, sur le visuel : on le recadre. */
function onDouble() {
  if (!A.el && A.screen !== 'cover') return toggleCrop(true);
  const field = document.querySelector<HTMLTextAreaElement>('#atelier-side .vs-props textarea, #atelier-side .side-body textarea');
  field?.focus();
  field?.select();
}

/** Branche le calque (une fois par espace de travail monté). */
export function wireOverlay() {
  const layer = $('#atelier-vedit');
  if (!layer || layer.dataset.wired) return;
  layer.dataset.wired = '1';
  layer.addEventListener('pointerdown', onDown);
  layer.addEventListener('pointermove', onMove);
  layer.addEventListener('pointerup', onUp);
  layer.addEventListener('pointercancel', onUp);
  layer.addEventListener('dblclick', onDouble);
}
