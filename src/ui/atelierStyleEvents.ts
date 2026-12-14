import type { StyleElement } from '../video/types';
import { A, hooks } from './atelierState';
import {
  baseOfTemplate, chooseStyle, curEl, dropOwnScene, editEl, editScreen, newId, revertToStyle, saveStyle, screenOf, styleOf, undo,
} from './atelierStyle';
import { seekScreen } from './atelierStage';
import { toast } from './state';

/** Les clics, réglages et touches du panneau « Mise en page » (`data-vs-*`) et de la couverture dessinée. */

export const ui = { naming: false };

/** Les formes qui s'étirent à leur cadre : leur taille de départ (en % de la largeur et de la hauteur). */
const SHAPE_SIZE: Record<string, [number, number]> = { scotch: [24, 3.8], carte: [70, 22], vague: [40, 4], bulle: [50, 18], rond: [20, 11.25] };

function added(kind: string): StyleElement | null {
  const id = newId();
  if (kind === 'text') return { id, type: 'text', text: 'Ton texte', x: 10, y: 44, w: 80, size: 64, weight: 700, color: 'blanc', align: 'center', bg: { style: 'contour', color: 'encre' } };
  if (kind === 'handle') return { id, type: 'text', role: 'handle', x: 22, y: 86, w: 56, size: 36, weight: 700, color: 'blanc', align: 'center', bg: { style: 'pastille', color: 'vive' } };
  if (kind === 'logo') return { id, type: 'image', role: 'logo', src: '@logo', fit: 'contain', x: 30, y: 40, w: 40, h: 12 };
  if (kind.startsWith('shape:')) {
    const shape = kind.slice(6);
    const [w, h] = SHAPE_SIZE[shape] ?? [20, 11.25];
    return { id, type: 'shape', shape, color: shape === 'carte' ? 'papier' : 'accent', x: 50 - w / 2, y: 45, w, h };
  }
  return null;
}

function addElement(kind: string) {
  const e = added(kind);
  if (!e) return;
  A.el = e.id;
  editScreen((s) => void s.elements.push(e), 'Élément ajouté');
}

function layer(how: string, id: string) {
  editScreen((s) => {
    const i = s.elements.findIndex((e) => e.id === id);
    if (i < 0) return;
    if (how === 'hide') s.elements[i].hidden = !s.elements[i].hidden || undefined;
    else {
      const j = how === 'up' ? i + 1 : i - 1;
      if (j < 0 || j >= s.elements.length) return;
      [s.elements[i], s.elements[j]] = [s.elements[j], s.elements[i]];
    }
  }, how === 'hide' ? 'Élément caché ou montré' : 'Ordre des éléments');
}

function removeEl() {
  const id = A.el;
  if (!id) return;
  A.el = null;
  editScreen((s) => void (s.elements = s.elements.filter((e) => e.id !== id)), 'Élément retiré');
}

function duplicate() {
  const e = curEl();
  if (!e) return;
  const copy = { ...structuredClone(e), id: newId(), x: e.x + 3, y: e.y + 2 };
  // Une copie d'un texte de la vidéo devient un texte libre : il n'y a qu'une accroche.
  if (copy.type === 'text' && copy.role && copy.role !== 'handle') {
    delete copy.role;
    copy.text = 'Ton texte';
  }
  A.el = copy.id;
  editScreen((s) => void s.elements.push(copy), 'Élément dupliqué');
}

/** Un réglage de l'élément choisi (ou de l'écran) : `prop` et sa valeur telle que le champ la donne. */
function setProp(prop: string, value: string, checked: boolean) {
  if (prop === 'veil') return editScreen((s) => void (value ? (s.veil = value as 'haut' | 'bas') : delete s.veil), 'Voile de l’écran');
  if (prop === 'only') {
    A.only = value === '1';
    return hooks.render();
  }
  const n = Number(value);
  editEl((e) => {
    switch (prop) {
      case 'font':
      case 'align':
      case 'fit':
        (e as Record<string, unknown>)[prop] = value;
        break;
      case 'size':
      case 'weight':
        if (Number.isFinite(n)) e[prop] = n;
        break;
      case 'rot':
        if (Number.isFinite(n) && n) e.rot = ((((n + 180) % 360) + 360) % 360) - 180;
        else delete e.rot;
        break;
      case 'veil':
        if (n > 0) e.veil = n;
        else delete e.veil;
        break;
      case 'frame':
        if (value) e.frame = value;
        else delete e.frame;
        break;
      case 'bg':
        if (value) e.bg = { style: value, color: e.bg?.color ?? (value === 'carte' ? 'papier' : value === 'contour' ? 'encre' : 'vive') };
        else delete e.bg;
        break;
      case 'mark':
        e.mark = { style: value, ...(e.mark?.font ? { font: e.mark.font } : {}) };
        break;
      case 'markfont':
        e.mark = { style: e.mark?.style ?? 'couleur', ...(checked ? { font: 'titre' as const } : {}) };
        break;
      case 'effect':
        if (value) e.anim = { effect: value, ...(e.anim?.by && value !== 'machine' ? { by: e.anim.by } : {}) };
        else delete e.anim;
        break;
      case 'by':
        if (e.anim) e.anim = { effect: e.anim.effect, ...(value !== 'tout' ? { by: value } : {}) };
        break;
      case 'shadow':
        if (checked) e.shadow = true;
        else delete e.shadow;
        break;
      case 'text':
        e.text = value;
        break;
    }
  });
}

function setColor(prop: string, name: string) {
  if (prop === 'background') return editScreen((s) => void (name ? (s.background = name) : delete s.background), 'Fond de l’écran');
  editEl((e) => {
    if (prop === 'bgcolor') {
      if (e.bg) e.bg.color = name;
    } else if (prop === 'color' || prop === 'hi') {
      if (name) e[prop] = name;
      else delete e[prop];
    }
  }, 'Couleur');
}

export function onStyleClick(t: HTMLElement): boolean {
  const data = (sel: string) => t.closest<HTMLElement>(`[${sel}]`)?.getAttribute(sel) ?? null;
  const style = data('data-vs-style');
  if (style) return chooseStyle(style), true;
  const screen = data('data-vs-screen');
  if (screen) {
    A.screen = screen as typeof A.screen;
    A.el = null;
    seekScreen();
    return hooks.render(), true;
  }
  const scene = data('data-vs-scene');
  if (scene) {
    A.selected = Number(scene);
    A.el = null;
    seekScreen();
    return hooks.render(), true;
  }
  const lay = data('data-vs-layer');
  if (lay) {
    const [how, id] = lay.split('|');
    return layer(how, id), true;
  }
  const el = data('data-vs-el');
  if (el) {
    A.el = el;
    return hooks.render(), true;
  }
  const add = data('data-vs-add');
  if (add) return addElement(add), true;
  const color = data('data-vs-color');
  if (color !== null) {
    const [prop, name] = color.split('|');
    return setColor(prop, name), true;
  }
  const set = data('data-vs-set');
  if (set !== null) {
    const [prop, value] = set.split('|');
    return setProp(prop, value, false), true;
  }
  const act = data('data-vs-act');
  if (!act) return false;
  const post = A.detail?.post;
  const cat = A.styles;
  if (!post || !cat) return true;
  if (act === 'start') chooseStyle(baseOfTemplate(post.template));
  else if (act === 'save-into') void saveStyle('', styleOf(post, cat).id);
  else if (act === 'name') ((ui.naming = true), hooks.render());
  else if (act === 'name-cancel') ((ui.naming = false), hooks.render());
  else if (act === 'revert') revertToStyle();
  else if (act === 'drop-own') dropOwnScene();
  else if (act === 'dup') duplicate();
  else if (act === 'delete') removeEl();
  return true;
}

export function onStyleChange(t: HTMLInputElement): boolean {
  if (t.matches('[data-vs-add-shape]')) {
    if (t.value) addElement(`shape:${t.value}`);
    t.value = '';
    return true;
  }
  const prop = t.dataset.vsProp;
  if (!prop) return false;
  setProp(prop, t.value, t.checked);
  return true;
}

/** Pendant qu'on tire la taille : le chiffre suit. */
export function onStyleInput(t: HTMLInputElement): boolean {
  if (t.dataset.vsProp !== 'size') return false;
  const out = t.parentElement?.querySelector('output');
  if (out) out.textContent = t.value;
  return true;
}

export function onStyleSubmit(form: HTMLFormElement): boolean {
  if (!form.matches('[data-vs-name]')) return false;
  const name = (form.elements.namedItem('name') as HTMLInputElement | null)?.value.trim() ?? '';
  if (!name) return toast('Donne un nom au style.', 'error'), true;
  ui.naming = false;
  void saveStyle(name, null);
  return true;
}

/** ⌘Z, Suppr, Échap et les flèches, quand on met en page (sur l'aperçu ou dans le panneau). */
export function onStyleKey(ev: KeyboardEvent, editing: boolean): boolean {
  if (!editing) return false;
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z' && !ev.shiftKey) return undo(), true;
  if (ev.metaKey || ev.ctrlKey) return false;
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && A.el) return removeEl(), true;
  if (ev.key === 'Escape' && A.el) {
    A.el = null;
    return hooks.render(), true;
  }
  const step = ev.shiftKey ? 2 : 0.5;
  const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  const m = move[ev.key];
  if (m && A.el && A.detail?.post && A.styles && screenOf(A.detail.post, A.styles).elements.some((e) => e.id === A.el)) {
    editEl((e) => {
      e.x = Math.round((e.x + m[0]) * 10) / 10;
      e.y = Math.round((e.y + m[1]) * 10) / 10;
    }, 'Élément déplacé');
    return true;
  }
  return false;
}
