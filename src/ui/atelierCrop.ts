import type { Focus } from '../video/types';
import { zoneRect } from './atelierMedia';
import { save } from './atelierEdit';
import { $, A, hooks, inModel, paint } from './atelierState';
import { blockScene } from './atelierStyle';
import { seekScreen } from './atelierStage';
import { sceneAt } from './atelierView';
import { icon } from './icons';

/**
 * Recadrer le visuel d'une scène sur l'aperçu : on le glisse sous le cadre, la molette (ou le curseur) le grossit.
 * Pendant le geste seul l'aperçu bouge (les props du lecteur) ; le recadrage s'écrit dans la scène (`crop`) au
 * relâché, et passe avant le cadrage proposé par Iris.
 */

const MAX_ZOOM = 5;

/** La scène dont on recadre le visuel ; null quand on ne recadre pas. */
export function cropScene(): number | null {
  const post = A.detail?.post;
  if (!A.crop || !post || A.tab !== 'style' || A.el || A.playing || inModel()) return null;
  return blockScene(post);
}
const cropped = () => {
  const i = cropScene();
  return i === null ? null : A.detail?.preview?.props.scenes[i] ?? null;
};

export function toggleCrop(on = !A.crop) {
  const d = A.detail;
  A.crop = on;
  A.el = null;
  if (on && d?.post) {
    A.player?.pause();
    A.playing = false;
    // L'aperçu se pose sur la scène, s'il en montrait une autre.
    const i = blockScene(d.post);
    if (i !== null && sceneAt(d, A.frame) !== i + 1) seekScreen();
  }
  hooks.render();
}

/** Le cadrage déplacé de (dx, dy), en parts de l'écran, l'image restant sous tout le cadre. */
export function panned(f: Focus, w: number, h: number, dx: number, dy: number): Focus {
  const r = zoneRect({ name: '', ...f, fit: f.fit ?? null }, w, h);
  const [vw, vh] = f.fit === 'contain' ? [1000, Math.min(1180, (1000 * h) / w)] : [1080, 1920];
  const center = { x: r.x + r.w / 2 - ((dx * 1080) / vw) * r.w, y: r.y + r.h / 2 - ((dy * 1920) / vh) * r.h };
  return settled({ ...f, ...center }, w, h);
}

/** Le centre ramené là où l'image couvre tout le cadre, la valeur arrondie. */
export function settled(f: Focus, w: number, h: number): Focus {
  const zoom = Math.round(Math.min(MAX_ZOOM, Math.max(1, f.zoom)) * 100) / 100;
  const r = zoneRect({ name: '', x: f.x, y: f.y, zoom, fit: f.fit ?? null }, w, h);
  const r4 = (v: number) => Math.round(v * 10000) / 10000;
  return { x: r4(r.x + r.w / 2), y: r4(r.y + r.h / 2), zoom, ...(f.fit === 'contain' ? { fit: 'contain' as const } : {}) };
}

function live(f: Focus) {
  const s = cropped();
  if (!s) return;
  s.focus = settled(f, s.width, s.height);
  showZoom(s.focus.zoom);
  redraw();
}

function showZoom(zoom: number) {
  const range = $<HTMLInputElement>('[data-crop-zoom]');
  if (range && Number(range.value) !== zoom) range.value = String(zoom);
  const out = $('#crop-zoom-out');
  if (out) out.textContent = `×${zoom.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}`;
}

let asked = 0;
function redraw() {
  asked ||= requestAnimationFrame(() => {
    asked = 0;
    hooks.stage();
  });
}

function store() {
  const i = cropScene();
  const f = cropped()?.focus;
  const post = A.detail?.post;
  if (i === null || !f || !post) return;
  const crop = { x: f.x, y: f.y, zoom: f.zoom, ...(f.fit === 'contain' ? { fit: 'contain' } : {}) };
  void save((x) => {
    if (x.scenes[i]) x.scenes[i].crop = crop;
  }, `Scène ${i + 1} recadrée`);
}

let timer = 0;
const storeSoon = () => {
  window.clearTimeout(timer);
  timer = window.setTimeout(store, 450);
};

/** Revient au cadrage de la médiathèque. */
export function dropCrop(i: number) {
  const post = A.detail?.post;
  if (!post) return;
  void save((x) => void delete x.scenes[i]?.crop, `Cadrage d’origine de la scène ${i + 1}`);
}

/** Le calque de recadrage, par-dessus l'aperçu. */
export function renderCrop() {
  const layer = $('#atelier-crop');
  if (!layer) return;
  const s = cropped();
  const post = A.detail?.post;
  layer.classList.toggle('on', !!s);
  $('#atelier-crop-btn')?.toggleAttribute('hidden', !!s || !post || !A.detail?.preview || A.tab !== 'style' || A.playing || !!A.el || blockScene(post) === null);
  if (!s) return paint(layer, '');
  const i = cropScene()!;
  const own = !!A.detail?.post?.scenes[i]?.crop;
  const fit = s.focus.fit === 'contain';
  paint(layer, `<i class="crop-grid"></i><p class="crop-tip">Glisse l’image · molette pour grossir</p>
    <div class="crop-bar"><label><input type="range" aria-label="Grossissement" min="1" max="${MAX_ZOOM}" step="0.02" data-crop-zoom /><output id="crop-zoom-out"></output></label>
      <div class="crop-acts"><button class="${fit ? '' : 'on'}" data-crop-fit="cover" title="L’image remplit l’écran">Plein cadre</button><button class="${fit ? 'on' : ''}" data-crop-fit="contain" title="L’image entière, sur son propre fond flouté">Image entière</button>
        ${own ? `<button data-crop-reset title="Revenir au cadrage proposé par Iris" aria-label="Revenir au cadrage proposé par Iris">${icon('undo', 13)}</button>` : ''}<button class="primary" data-crop-done>${icon('check', 13)} Terminé</button></div></div>`);
  // Hors du HTML comparé : le curseur garde la main pendant qu'on le tire.
  showZoom(Math.max(1, s.focus.zoom));
}

// ---------------------------------------------------------------- gestes

let drag: { x: number; y: number; rect: DOMRect; from: Focus; moved: boolean } | null = null;

export function wireCrop() {
  const layer = $('#atelier-crop');
  if (!layer || layer.dataset.wired) return;
  layer.dataset.wired = '1';
  layer.addEventListener('pointerdown', (ev) => {
    const s = cropped();
    if (!s || ev.button !== 0 || (ev.target as HTMLElement).closest('.crop-bar')) return;
    ev.preventDefault();
    layer.setPointerCapture(ev.pointerId);
    drag = { x: ev.clientX, y: ev.clientY, rect: layer.getBoundingClientRect(), from: { ...s.focus }, moved: false };
    layer.classList.add('dragging');
  });
  layer.addEventListener('pointermove', (ev) => {
    const s = cropped();
    if (!drag || !s) return;
    const [dx, dy] = [(ev.clientX - drag.x) / drag.rect.width, (ev.clientY - drag.y) / drag.rect.height];
    if (!drag.moved && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 2) return;
    drag.moved = true;
    live(panned(drag.from, s.width, s.height, dx, dy));
  });
  const up = () => {
    const g = drag;
    drag = null;
    layer.classList.remove('dragging');
    if (g?.moved) store();
  };
  layer.addEventListener('pointerup', up);
  layer.addEventListener('pointercancel', up);
  layer.addEventListener('wheel', (ev) => {
    const s = cropped();
    if (!s) return;
    ev.preventDefault();
    live({ ...s.focus, zoom: Math.max(1, s.focus.zoom) * Math.exp(-ev.deltaY * 0.0025) });
    storeSoon();
  }, { passive: false });
  layer.addEventListener('input', (ev) => {
    const t = ev.target as HTMLInputElement;
    const s = cropped();
    if (s && t.matches('[data-crop-zoom]')) live({ ...s.focus, zoom: Number(t.value) });
  });
  layer.addEventListener('change', (ev) => {
    ev.stopPropagation();
    if ((ev.target as HTMLElement).matches('[data-crop-zoom]')) store();
  });
}

export function onCropClick(t: HTMLElement): boolean {
  if (t.closest('[data-crop-toggle]')) return toggleCrop(), true;
  if (t.closest('[data-crop-done]')) return toggleCrop(false), true;
  const drop = t.closest<HTMLElement>('[data-crop-drop]')?.dataset.cropDrop;
  if (drop) return dropCrop(Number(drop)), true;
  const i = cropScene();
  if (i === null) return false;
  if (t.closest('[data-crop-reset]')) return dropCrop(i), true;
  const fit = t.closest<HTMLElement>('[data-crop-fit]')?.dataset.cropFit;
  const s = cropped();
  if (fit && s) {
    live({ ...s.focus, zoom: 1, fit: fit === 'contain' ? 'contain' : null });
    return store(), true;
  }
  return false;
}

/** Les flèches déplacent l'image, + et − la grossissent, Entrée termine (Échap aussi, atelierLevels.ts › levelUp). */
export function onCropKey(ev: KeyboardEvent): boolean {
  const s = cropped();
  if (!s || ev.metaKey || ev.ctrlKey) return false;
  if (ev.key === 'Enter') return toggleCrop(false), true;
  const step = ev.shiftKey ? 0.05 : 0.01;
  const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[ev.key];
  const zoom = { '+': 1.05, '=': 1.05, '-': 1 / 1.05 }[ev.key];
  if (move) live(panned(s.focus, s.width, s.height, move[0], move[1]));
  else if (zoom) live({ ...s.focus, zoom: Math.max(1, s.focus.zoom) * zoom });
  else return false;
  storeSoon();
  return true;
}
