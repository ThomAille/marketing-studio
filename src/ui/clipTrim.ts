import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import type { Moment } from './api';
import { clipTime, esc } from './format';
import { icon } from './icons';

/**
 * Le curseur d'un clip : sa pellicule entière, et dessus le passage gardé, qu'on glisse ou dont on tire le début et
 * la fin. Un long clip a une seconde barre, agrandie autour du passage, pour viser à l'image près. Sert dans l'éditeur
 * d'une vidéo (la scène choisie) et dans la fenêtre Médiathèque (avant de prendre le clip) : chacun branche ses
 * réactions avec `onTrim`. Les temps sont ceux du clip ; `speed` ne change que la durée à l'écran.
 */

type Strip = { path: string; frames: number; from: number; to: number; ratio: number };
export type Edge = 'start' | 'end' | 'move';
type Host = {
  /** Pendant le geste : l'instant à montrer. */
  live: (start: number, end: number, edge: Edge) => void;
  done: (start: number, end: number, edge: Edge) => void;
};

export type Trim = {
  /** Qui écoute (onTrim). */
  id: string;
  game: string;
  image: string;
  duration: number;
  start: number;
  end: number;
  speed?: number;
  moments: Moment[];
  /** Le passage nommé qu'on suit tel quel, s'il y en a un. */
  moment: string | null;
};

/** Une scène dure de 1,2 à 10 s à l'écran (engine/media/video.rs › MAX_SCENE_SECONDS). */
export const MIN_SECONDS = 1.2;
export const MAX_SECONDS = 10;
/** Au-delà, un passage ne fait que quelques pixels sur la barre entière : une seconde barre l'agrandit. */
const LONG = 30;

const hosts = new Map<string, Host>();
export const onTrim = (id: string, host: Host) => void hosts.set(id, host);

const r1 = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** La plus courte et la plus longue partie du clip qu'on peut garder à cette vitesse. */
export const limits = (duration: number, speed = 1) => ({ min: Math.min(duration, MIN_SECONDS * speed), max: Math.min(duration, MAX_SECONDS * speed) });

/** La partie du clip que montre la barre agrandie : le passage au milieu, sur un nombre rond de secondes. */
export function zoomSpan(duration: number, start: number, end: number): [number, number] {
  const size = Math.min(duration, Math.max(LONG, Math.ceil(((end - start) * 1.5) / 10) * 10));
  const from = clamp(Math.round(((start + end) / 2 - size / 2) / 5) * 5, 0, duration - size);
  return [r1(from), r1(Math.min(duration, from + size))];
}

/** Le passage après un geste : une poignée tirée trop loin pousse l'autre, le tout reste dans le clip. */
export function moved(edge: Edge, at: number, start: number, end: number, duration: number, speed = 1): [number, number] {
  const { min, max } = limits(duration, speed);
  if (edge === 'move') {
    const s = clamp(at, 0, duration - (end - start));
    return [s, s + (end - start)];
  }
  if (edge === 'start') {
    const s = clamp(at, 0, duration - min);
    return [s, clamp(end, s + min, Math.min(duration, s + max))];
  }
  const e = clamp(at, min, duration);
  return [clamp(start, Math.max(0, e - max), e - min), e];
}

// ---------------------------------------------------------------- affichage

const pct = (v: number, from: number, to: number) => clamp(((v - from) / (to - from)) * 100, 0, 100);

function times(t: { start: number; end: number; speed: number }) {
  const kept = t.end - t.start;
  return `<b>${clipTime(t.start, true)}</b><i>→</i><b>${clipTime(t.end, true)}</b>
    <span class="muted">${r1(kept).toLocaleString('fr-FR')} s${t.speed !== 1 ? ` du clip, ${r1(kept / t.speed).toLocaleString('fr-FR')} s à l’écran` : ''}</span>`;
}

function bar(t: Trim, from: number, to: number, kind: 'whole' | 'zoom', handles: boolean) {
  const [a, b] = [pct(t.start, from, to), pct(t.end, from, to)];
  const handle = (edge: 'start' | 'end', v: number, label: string) =>
    `<span class="trim-h ${edge}" role="slider" tabindex="0" data-trim-edge="${edge}" aria-label="${label}" aria-valuemin="0" aria-valuemax="${r1(t.duration)}" aria-valuenow="${r1(v)}" aria-valuetext="${clipTime(v, true)}"></span>`;
  const marks = t.moments
    .filter((m) => m.end > from && m.start < to)
    .map((m) => `<i class="trim-mark" style="left:${pct(m.start, from, to)}%;width:${pct(m.end, from, to) - pct(m.start, from, to)}%"></i>`)
    .join('');
  return `<div class="trim-bar ${kind}" data-trim-bar="${from}|${to}"><div class="trim-film"></div>
      <i class="trim-out l" style="width:${a}%"></i><i class="trim-out r" style="width:${100 - b}%"></i>
      <div class="trim-win ${handles ? '' : 'slim'}" data-trim-edge="move" style="left:${a}%;width:${b - a}%">${handles ? handle('start', t.start, 'Début du passage') + handle('end', t.end, 'Fin du passage') : ''}</div>
      <div class="trim-marks">${marks}</div><i class="trim-head" hidden></i></div>`;
}

/** Les passages nommés (ceux qu'Iris a repérés, ceux gardés à la main) : un clic en prend un. */
const chips = (t: Trim) =>
  t.moments.length
    ? `<div class="trim-chips" role="group" aria-label="Passages repérés">${t.moments
        .map((m) => `<button type="button" class="trim-chip ${m.name === t.moment ? 'on' : ''}" data-trim-moment="${esc(m.name)}" title="${esc(m.description || m.name)}">${icon('play', 10)}<b>${clipTime(m.start)}</b><span>${esc(m.description || m.name)}</span></button>`)
        .join('')}</div>`
    : '';

export function trimView(t: Trim): string {
  const speed = t.speed ?? 1;
  const long = t.duration > LONG;
  const [a, b] = zoomSpan(t.duration, t.start, t.end);
  const data = `data-trim="${esc(t.id)}" data-trim-clip="${esc(t.game)}|${esc(t.image)}" data-trim-at="${t.start}|${t.end}|${t.duration}|${speed}"`;
  return `<div class="trim" ${data}>
    <div class="trim-times"><span class="trim-now">${times({ ...t, speed })}</span><span class="muted">sur ${clipTime(t.duration)}</span></div>
    ${bar(t, 0, t.duration, 'whole', !long)}
    ${long ? `${bar(t, a, b, 'zoom', true)}<p class="trim-legend muted"><span>${clipTime(a)}</span><span>la partie autour du passage, agrandie</span><span>${clipTime(b)}</span></p>` : ''}
    ${chips(t)}
  </div>`;
}

// ---------------------------------------------------------------- pellicule

const strips = new Map<string, Strip | Promise<Strip | null> | null>();

function stripOf(game: string, image: string, from: number, to: number, whole: boolean): Strip | Promise<Strip | null> | null {
  const key = `${game}|${image}|${whole ? '' : `${from}-${to}`}`;
  const known = strips.get(key);
  if (known !== undefined) return known;
  const asked = invoke<Strip>('media_clip_strip', { gameId: game, imageId: image, from: whole ? null : from, to: whole ? null : to })
    .catch(() => null)
    .then((s) => {
      strips.set(key, s);
      return s;
    });
  strips.set(key, asked);
  return asked;
}

/** Autant d'images que la barre en tient à leur vrai format, prises à intervalles réguliers. */
function film(box: HTMLElement, s: Strip) {
  const [w, h] = [box.clientWidth, box.clientHeight];
  if (!w || !h) return;
  const n = Math.max(1, Math.min(s.frames, Math.round(w / (h * s.ratio))));
  const key = `${s.path}|${n}`;
  if (box.dataset.film === key) return;
  box.dataset.film = key;
  const url = convertFileSrc(s.path);
  box.innerHTML = Array.from({ length: n }, (_, i) => {
    const k = Math.min(s.frames - 1, Math.floor(((i + 0.5) * s.frames) / n));
    return `<i style="background-image:url('${url}');background-size:${s.frames * 100}% 100%;background-position:${s.frames > 1 ? (k / (s.frames - 1)) * 100 : 0}% 0"></i>`;
  }).join('');
}

/** À appeler après avoir posé des curseurs dans la page : leurs pellicules se remplissent quand elles sont prêtes. */
export function paintTrims(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-trim]').forEach((el) => {
    const [game, image] = el.dataset.trimClip!.split('|');
    el.querySelectorAll<HTMLElement>('[data-trim-bar]').forEach((b) => {
      const [from, to] = b.dataset.trimBar!.split('|').map(Number);
      const box = b.querySelector<HTMLElement>('.trim-film')!;
      const s = stripOf(game, image, from, to, b.classList.contains('whole'));
      if (s instanceof Promise) void s.then((x) => x && box.isConnected && film(box, x));
      else if (s) film(box, s);
    });
  });
}

/** Le trait de lecture : l'instant du clip que montre l'aperçu (null : il n'est pas sur ce clip). */
export function trimHead(id: string, at: number | null) {
  document.querySelectorAll<HTMLElement>(`[data-trim="${id}"] [data-trim-bar]`).forEach((b) => {
    const head = b.querySelector<HTMLElement>('.trim-head')!;
    const [from, to] = b.dataset.trimBar!.split('|').map(Number);
    head.hidden = at === null || at < from || at > to;
    if (!head.hidden) head.style.left = `${pct(at!, from, to)}%`;
  });
}

// ---------------------------------------------------------------- gestes

type Drag = { el: HTMLElement; bar: HTMLElement; edge: Edge; from: number; to: number; rect: DOMRect; grab: number; start: number; end: number; duration: number; speed: number; moved: boolean; sx: number };
let drag: Drag | null = null;

const read = (el: HTMLElement) => {
  const [start, end, duration, speed] = el.dataset.trimAt!.split('|').map(Number);
  return { start, end, duration, speed };
};

/** Le curseur suit le geste, sans attendre l'enregistrement. */
function show(el: HTMLElement, start: number, end: number) {
  const { duration, speed } = read(el);
  el.dataset.trimAt = `${start}|${end}|${duration}|${speed}`;
  el.querySelector('.trim-now')!.innerHTML = times({ start, end, speed });
  el.querySelectorAll('.trim-chip.on').forEach((c) => c.classList.remove('on'));
  el.querySelectorAll<HTMLElement>('[data-trim-bar]').forEach((b) => {
    const [from, to] = b.dataset.trimBar!.split('|').map(Number);
    const [a, z] = [pct(start, from, to), pct(end, from, to)];
    b.querySelector<HTMLElement>('.trim-out.l')!.style.width = `${a}%`;
    b.querySelector<HTMLElement>('.trim-out.r')!.style.width = `${100 - z}%`;
    Object.assign(b.querySelector<HTMLElement>('.trim-win')!.style, { left: `${a}%`, width: `${z - a}%` });
    b.querySelectorAll<HTMLElement>('[role="slider"]').forEach((h) => {
      const v = h.dataset.trimEdge === 'start' ? start : end;
      h.setAttribute('aria-valuenow', String(r1(v)));
      h.setAttribute('aria-valuetext', clipTime(v, true));
    });
  });
}

const at = (g: { rect: DOMRect; from: number; to: number }, x: number) => g.from + ((x - g.rect.left) / g.rect.width) * (g.to - g.from);

function onDown(ev: PointerEvent) {
  const b = (ev.target as HTMLElement).closest?.<HTMLElement>('[data-trim-bar]');
  const el = b?.closest<HTMLElement>('[data-trim]');
  if (!b || !el || ev.button !== 0) return;
  ev.preventDefault();
  const [from, to] = b.dataset.trimBar!.split('|').map(Number);
  const t = read(el);
  const edge = (ev.target as HTMLElement).closest<HTMLElement>('[data-trim-edge]')?.dataset.trimEdge as Edge | undefined;
  const g: Drag = { el, bar: b, edge: edge ?? 'move', from, to, rect: b.getBoundingClientRect(), grab: 0, ...t, moved: false, sx: ev.clientX };
  const x = at(g, ev.clientX);
  if (edge) g.grab = x - (edge === 'end' ? t.end : t.start);
  else {
    // Un clic ailleurs sur la pellicule : le passage y vient, centré dessus.
    g.grab = (t.end - t.start) / 2;
    g.moved = true;
  }
  drag = g;
  b.setPointerCapture(ev.pointerId);
  el.classList.add('dragging');
  (ev.target as HTMLElement).closest<HTMLElement>('[role="slider"]')?.focus({ preventScroll: true });
  if (!edge) follow(ev.clientX);
}

function follow(x: number) {
  const g = drag!;
  const [s, e] = moved(g.edge, at(g, x) - g.grab, g.start, g.end, g.duration, g.speed).map(r1) as [number, number];
  show(g.el, s, e);
  hosts.get(g.el.dataset.trim!)?.live(s, e, g.edge);
}

function onMove(ev: PointerEvent) {
  if (!drag) return;
  if (!drag.moved && Math.abs(ev.clientX - drag.sx) < 2) return;
  drag.moved = true;
  follow(ev.clientX);
}

function onUp() {
  const g = drag;
  drag = null;
  if (!g) return;
  g.el.classList.remove('dragging');
  if (!g.moved) return;
  const { start, end } = read(g.el);
  hosts.get(g.el.dataset.trim!)?.done(start, end, g.edge);
}

/** Les flèches déplacent la poignée choisie de 0,1 s (1 s avec ⇧) ; l'enregistrement attend la dernière. */
let keyTimer = 0;
function onKey(ev: KeyboardEvent) {
  const h = (ev.target as HTMLElement).closest?.<HTMLElement>('.trim-h');
  const el = h?.closest<HTMLElement>('[data-trim]');
  if (!h || !el || !['ArrowLeft', 'ArrowRight'].includes(ev.key)) return;
  ev.preventDefault();
  ev.stopPropagation();
  const edge = h.dataset.trimEdge as Edge;
  const t = read(el);
  const v = (edge === 'start' ? t.start : t.end) + (ev.key === 'ArrowLeft' ? -1 : 1) * (ev.shiftKey ? 1 : 0.1);
  const [s, e] = moved(edge, v, t.start, t.end, t.duration, t.speed).map(r1) as [number, number];
  show(el, s, e);
  const host = hosts.get(el.dataset.trim!);
  host?.live(s, e, edge);
  window.clearTimeout(keyTimer);
  keyTimer = window.setTimeout(() => {
    host?.done(s, e, edge);
    // La page s'est peut-être redessinée : la poignée garde la main.
    window.setTimeout(() => document.querySelector<HTMLElement>(`[data-trim="${el.dataset.trim}"] .trim-h.${edge}`)?.focus({ preventScroll: true }), 60);
  }, 500);
}

/** Le passage est en train d'être réglé : la page attend avant de se redessiner. */
export const trimming = () => drag !== null;

export function initTrim() {
  document.addEventListener('pointerdown', onDown);
  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', onUp);
  // Avant les raccourcis de l'éditeur (les flèches y avancent la vidéo).
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', () => paintTrims());
}
