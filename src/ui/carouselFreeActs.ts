import type { CarouselDetail, Element, SlideDesign } from './carouselApi';
import { C } from './carouselState';
import { $ } from './atelierState';
import { prefillChat } from './chat';
import { toast } from './state';
import { curEl, drawFree, elLabel, expect, free, freeSlide, newId, r1, show, sizeOf, startEdit, titleFont, weightOf } from './carouselFree';

/** Les retouches d'un élément d'une diapositive libre : sa barre flottante, son panneau et le clavier. */

export function onEl(fn: (e: Element, list: Element[]) => void, label?: string, key?: string) {
  const id = C.el;
  if (!id) return;
  free.slide((s) => {
    const list = s.elements ?? [];
    const e = list.find((x) => x.id === id);
    if (e) fn(e, list);
  }, label, key);
}

const cycle = (order: string[], now: string | undefined) => order[(order.indexOf(now ?? '') + 1) % order.length] || undefined;

export function askClaude(d: CarouselDetail, e: Element) {
  const name = elLabel(d, e);
  const twin = (freeSlide()?.elements ?? []).some((x) => x.id !== e.id && elLabel(d, x) === name);
  const input = $<HTMLTextAreaElement>('#chat-input');
  const before = input?.value.trim() ? `${input.value.trimEnd()}\n` : '';
  prefillChat(`${before}[diapo ${C.slide + 1} · ${name}${twin ? ` ${e.id}` : ''}] `);
}

export function act(name: string, arg = '') {
  const d = C.detail;
  const e = curEl();
  if (!d || !e) return;
  const label = elLabel(d, e);
  switch (name) {
    case 'del':
      onEl((x, list) => void list.splice(list.indexOf(x), 1), `suppression · ${label}`);
      C.el = null;
      return;
    case 'dup': {
      const id = newId();
      onEl((x, list) => void list.splice(list.indexOf(x) + 1, 0, { ...structuredClone(x), id, x: r1(x.x + 3), y: r1(x.y + 3), locked: undefined }), `copie · ${label}`);
      C.el = id;
      return;
    }
    case 'front':
    case 'back':
      return onEl((x, list) => {
        const i = list.indexOf(x);
        const j = name === 'front' ? i + 1 : i - 1;
        if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
      }, `${name === 'front' ? 'devant' : 'derrière'} · ${label}`);
    case 'size': {
      const size = Math.max(8, Math.round(sizeOf(e) + Number(arg)));
      show({ ...e, size });
      return onEl((x) => void (x.size = size), undefined, `fr-size-${C.slide}-${e.id}`);
    }
    case 'color':
      return onEl((x) => void (x.color = arg || undefined), 'couleur');
    case 'font':
      return onEl((x) => void (x.font = titleFont(x) ? 'texte' : 'titre'), 'police');
    case 'bold':
      return onEl((x) => void (x.weight = weightOf(x) >= 700 ? 500 : 700), 'gras');
    case 'bgcycle':
      return onEl((x) => {
        const next = cycle(['', ...d.textBgs.map(([id]) => id)], x.bg?.style);
        x.bg = next ? { style: next, color: x.bg?.color ?? 'accent' } : undefined;
      }, 'fond du texte');
    case 'framecycle':
      return onEl((x) => void (x.frame = cycle(['', ...d.frames.map(([id]) => id)], x.frame)), 'cadre');
    case 'rot0':
      return onEl((x) => void (x.rot = undefined), `redressement · ${label}`);
    case 'lock':
      return onEl((x) => void (x.locked = !x.locked || undefined), `${e.locked ? 'déverrouillage' : 'verrouillage'} · ${label}`);
    case 'hide':
      return onEl((x) => void (x.hidden = !x.hidden || undefined), `${e.hidden ? 'affichage' : 'masquage'} · ${label}`);
    case 'replace':
      Object.assign(C, { tab: 'media', mediaFor: 'image' });
      free.redraw();
      return toast('Choisis l’image dans la médiathèque, à droite.');
    case 'redraw':
      C.tab = 'slide';
      free.redraw();
      window.setTimeout(() => $<HTMLTextAreaElement>('[data-cs-draw] textarea')?.focus(), 0);
      return;
    case 'claude':
      return askClaude(d, e);
  }
}

/** Ajoute un élément au milieu de la diapositive, puis le choisit. */
export function add(what: string) {
  const s = freeSlide();
  if (!s) return;
  if (what === 'shapes') {
    C.shapes = !C.shapes;
    return free.redraw();
  }
  if (what === 'image') {
    Object.assign(C, { tab: 'media', mediaFor: 'image', el: null });
    free.redraw();
    return toast('Choisis une image dans la médiathèque : elle se pose au milieu de la diapositive.');
  }
  const id = newId();
  const kind = what.split(':')[1] ?? 'rond';
  const e: Element =
    what === 'text' ? { id, type: 'text', role: 'text', text: 'Ton texte', size: 44, x: 20, y: 46, w: 60, align: 'center' }
    : what === 'decor' ? { id, type: 'decor', role: 'decor', x: 35, y: 38, w: 30, h: 22 }
    : { id, type: 'shape', shape: kind, color: 'accent', x: 40, y: 42, w: 20, h: kind === 'scotch' ? 4.4 : 16 };
  Object.assign(C, { el: id, shapes: false });
  if (what === 'text' || what === 'decor') expect(id, what === 'text' ? 'edit' : 'draw');
  free.slide((x) => void (x.elements ??= []).push(e), what === 'text' ? 'texte ajouté' : what === 'decor' ? 'décor ajouté' : 'forme ajoutée');
}

/** Une image de la médiathèque : elle remplace celle de l'élément choisi, sinon elle se pose sur la diapositive. */
export function useMedia(src: string) {
  const s = freeSlide();
  const e = curEl();
  if (!s) return;
  C.tab = 'slide';
  if (e && (e.type === 'image' || e.type === 'decor')) return onEl((x) => void (x.src = src), 'nouvelle image');
  const id = newId();
  const main = (s.elements ?? []).some((x) => x.type === 'image' && x.role === 'image');
  C.el = id;
  free.slide((x) => void (x.elements ??= []).push({ id, type: 'image', role: main ? 'illustration' : 'image', src, x: 25, y: 22, w: 50, h: 40 }), 'image ajoutée');
}

/** Les flèches, ⌫, ⌘D, Entrée et Échap sur l'élément choisi ; `true` : la touche est prise. */
export function freeKey(ev: KeyboardEvent): boolean {
  const e = curEl();
  if (!freeSlide() || C.editing || !e) return false;
  const cmd = ev.metaKey || ev.ctrlKey;
  if (cmd && ev.key.toLowerCase() === 'd') {
    ev.preventDefault();
    act('dup');
    return true;
  }
  if (cmd) return false;
  if (ev.key === 'Backspace' || ev.key === 'Delete') {
    ev.preventDefault();
    act('del');
    return true;
  }
  if (ev.key === 'Escape') {
    C.el = null;
    free.redraw();
    return true;
  }
  if (ev.key === 'Enter' && e.type === 'text') {
    ev.preventDefault();
    startEdit(e.id);
    return true;
  }
  const step = ev.shiftKey ? 2 : 0.5;
  const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  const m = move[ev.key];
  if (!m || e.locked) return !!m;
  ev.preventDefault();
  const x = r1(e.x + m[0]);
  const y = r1(e.y + m[1]);
  show({ ...e, x, y });
  onEl((t) => Object.assign(t, { x, y }), undefined, `fr-nudge-${C.slide}-${e.id}`);
  drawFree();
  return true;
}

/**
 * Une nouvelle diapositive libre d'après une mise en page de départ : seuls les rôles de `fill` sont gardés,
 * avec leur texte (une image vide est gardée si `image` le demande).
 */
export function fromTemplate(d: CarouselDetail, id: string, fill: Record<string, string>, image = false): SlideDesign | null {
  const t = d.templates.find((x) => x.id === id && x.by === 'app');
  if (!t) return null;
  const elements = t.elements
    .filter((e) => (e.type === 'text' ? e.role! in fill : e.type === 'image' ? image || !!e.src : true))
    .map((e) => ({ ...structuredClone(e), id: newId(), ...(e.type === 'text' ? { text: fill[e.role!] } : {}) }));
  return { layout: t.id, background: t.background, effect: t.effect, foot: t.foot, elements };
}
