import type { MediaItem, Project } from './api';
import { $, paint, painted } from './atelierState';
import { clipStoreFailed, momentApi } from './clipMoments';
import { onTrim, paintTrims, trimHead } from './clipTrim';
import { ALL, L, NONE, entries, fold, inFolder, searchKey, type Entry } from './library';
import { analyse, refreshWaiting } from './media';
import { footView, gridView, infoView, pictureView, railView, shelfView, shellView, toolsView, zonesView } from './mediaPickerView';
import { app } from './state';

/**
 * La fenêtre « Choisir un média » : la médiathèque du projet avec ses dossiers, ses filtres, ses étiquettes et sa
 * recherche, ouverte par tous les éditeurs (une scène, une image de diapositive, un fond, un logo, des références).
 * Un clic montre le visuel à droite (cadrages, passage d'un clip) ; le bouton, Entrée ou un double-clic le prend.
 * Ici l'état et les gestes ; l'affichage est dans mediaPickerView.ts.
 */

/** Ce qui a été choisi : un visuel décrit (`m`) ou un fichier qui attend encore Iris (`key` : `@medias/…`). */
export type Picked = {
  key: string;
  m: MediaItem | null;
  /** Largeur sur hauteur. */
  ratio: number;
  /** Son cadrage, et pour un clip le passage nommé, ou le début et la fin réglés au curseur (en secondes du clip). */
  zone?: string;
  moment?: string;
  start?: number;
  end?: number;
};

type Action = { label: string; icon?: 'plus' | 'sparkles' | 'image' | 'paperclip'; run: () => void };

export type PickOptions = {
  project: string;
  /** « la scène 2 », « le fond de la diapositive 3 » : le titre dit « Choisir un média pour … ». */
  target: string;
  /** Scène de vidéo : clips compris, seulement les visuels qu'Iris a décrits et cadrés. Image : pas de clip. */
  kind: 'scene' | 'image';
  /** Seulement les visuels qu'Iris a décrits (l'identité garde leur id) ; les fichiers en attente se montrent, sans se prendre. */
  described?: boolean;
  /** Le bouton qui prend le visuel (« Mettre dans la scène 2 »), et un second s'il y a deux endroits où le mettre. */
  use: string;
  other?: string;
  current?: string[];
  /** Plusieurs visuels (des références) : chaque clic en ajoute ou en retire un. */
  many?: { max: number; toggle: (key: string) => string[] };
  /** « Aucun » : retire le visuel. */
  none?: { label: string; run: () => void };
  /** Les visuels d'abord pour cet usage (un logo, un élément graphique). */
  first?: (m: MediaItem) => boolean;
  actions?: Action[];
  /** « Citer à Iris » : écrit le visuel dans la conversation. */
  cite?: (m: MediaItem) => void;
  onPick?: (picked: Picked, other: boolean) => void;
};

export const P = {
  opts: null as PickOptions | null,
  folder: ALL,
  filter: 'all',
  tag: null as string | null,
  query: '',
  /** Le visuel montré à droite, son cadrage et son passage. */
  open: null as string | null,
  zone: null as string | null,
  moment: null as string | null,
  trim: null as { start: number; end: number } | null,
  /** Montre aussi les visuels exclus des vidéos. */
  all: false,
  chosen: [] as string[],
  busy: false,
  back: null as HTMLElement | null,
};

export const pickerOpen = () => !!P.opts;
export const pickerProject = (): Project | null => app.projects.find((p) => p.id === P.opts?.project) ?? null;

// ---------------------------------------------------------------- ce qu'on peut choisir

/** Ce visuel peut être pris ici. Une image pas encore décrite sert dans un post, pas dans une vidéo (ses cadrages manquent). */
export function pickable(e: Entry): boolean {
  if (e.scanning) return false;
  if (P.opts?.kind === 'scene') return !!e.m && e.m.usable && e.m.zoneDefs.length > 0;
  return e.clip == null && (e.m ? !!e.m.thumb : !P.opts?.described && /^@(generated|medias)\//.test(e.key));
}

/** Tout ce que la fenêtre montre du projet : sans les clips quand on cherche une image, sans les exclus des vidéos. */
export function shownEntries(p: Project): Entry[] {
  const o = P.opts!;
  const list = entries(p).filter((e) => {
    if (o.kind === 'image') return e.clip == null;
    return P.all || !e.m || (e.m.usable && e.m.zoneDefs.length > 0);
  });
  return o.first ? [...list.filter((e) => e.m && o.first!(e.m)), ...list.filter((e) => !e.m || !o.first!(e.m))] : list;
}

const words = () => fold(P.query).split(/\s+/).filter(Boolean);

/** Les visuels du dossier ouvert qui passent les filtres et la recherche. */
export function found(p: Project, list: Entry[], folder = P.folder): Entry[] {
  const q = words();
  return inFolder(list, folder)
    .filter((e) => P.filter === 'all' || (P.filter === 'libre' ? !!e.m && !e.used : e.sort === P.filter))
    .filter((e) => !P.tag || e.tags.includes(P.tag))
    .filter((e) => !q.length || q.every((w) => searchKey(p, e).includes(w)));
}

export const openEntry = (list: Entry[]): Entry | null => (P.open ? list.find((e) => e.key === P.open) ?? null : null);

// ---------------------------------------------------------------- affichage

/** Redessine la fenêtre (appelée à chaque rendu de l'app : une analyse finie, des fichiers ajoutés). */
export function renderPicker() {
  const p = pickerProject();
  if (!P.opts) return;
  if (!p) return closePicker();
  const all = shownEntries(p);
  const list = found(p, all);
  paint($('#mp-rail'), railView(p, all));
  paint($('#mp-shelf'), shelfView(p, all));
  paint($('#mp-tools'), toolsView(inFolder(all, P.folder)));
  paint($('#mp-grid'), gridView(p, list, all));
  const e = openEntry(all);
  // Le visuel montré et ceux choisis : marqués sans redessiner la grille (ses images ne clignotent pas).
  document.querySelectorAll<HTMLElement>('.mp-tile').forEach((el) => {
    const key = el.dataset.mpKey!;
    el.classList.toggle('opened', key === e?.key);
    el.classList.toggle('sel', P.chosen.includes(key));
    el.setAttribute('aria-selected', String(key === e?.key));
  });
  $('.mp')?.classList.toggle('with-panel', !!e);
  // L'image (ou le lecteur d'un clip) reste en place quand on change de cadrage ou de passage.
  paint($('#mp-view'), e ? pictureView(e) : '');
  paint($('#mp-zones'), e ? zonesView(e) : '');
  paint($('#mp-info'), e ? infoView(p, e) : '');
  paint($('#mp-foot'), footView(p, e));
  paintTrims($('#mp-info')!);
}

const repaint = (sel: string) => {
  const el = $(sel);
  if (el) painted.delete(el);
};

export function openPicker(opts: PickOptions) {
  P.back = document.activeElement as HTMLElement | null;
  const p = app.projects.find((x) => x.id === opts.project);
  const saved = localStorage.getItem(`picker-folder:${opts.project}`) ?? ALL;
  Object.assign(P, {
    opts, folder: saved === NONE || p?.folders.some((f) => f.id === saved) ? saved : ALL,
    filter: 'all', tag: null, query: '', open: null, zone: null, moment: null, trim: null, all: false, chosen: [...(opts.current ?? [])], busy: false,
  });
  L.picker = P.folder;
  // Une image de Codex vient peut-être d'arriver.
  refreshWaiting(opts.project);
  const root = $('#media-picker')!;
  root.innerHTML = shellView(opts, p?.color ?? '');
  root.classList.add('show');
  $('.app')?.setAttribute('inert', '');
  // Le visuel en place est montré d'emblée, dans son dossier.
  const here = opts.many ? null : shownEntries(p!).find((e) => e.key === opts.current?.[0]);
  if (here) {
    if (P.folder !== ALL && !inFolder([here], P.folder).length) P.folder = ALL;
    show(here);
  }
  renderPicker();
  $<HTMLInputElement>('#mp-search')?.focus();
  window.setTimeout(() => document.querySelector('.mp-tile.opened')?.scrollIntoView({ block: 'center' }), 0);
}

export function closePicker() {
  if (!P.opts) return;
  P.opts = null;
  L.picker = null;
  const root = $('#media-picker');
  if (root) {
    root.classList.remove('show');
    root.innerHTML = '';
  }
  $('.app')?.removeAttribute('inert');
  if (P.back?.isConnected) P.back.focus({ preventScroll: true });
}

/** Montre un visuel à droite : son premier cadrage, et pour un clip son premier passage. */
function show(e: Entry) {
  P.open = e.key;
  P.zone = e.m?.zoneDefs[0]?.name ?? null;
  const first = e.m?.video?.moments[0] ?? null;
  P.moment = first?.name ?? null;
  P.trim = null;
}

// ---------------------------------------------------------------- prendre

function pick(e: Entry | null, other = false) {
  const o = P.opts;
  if (!o || !e || !pickable(e)) return;
  if (o.many) return toggle(e.key);
  const clip = e.m?.video;
  const picked: Picked = { key: e.key, m: e.m, ratio: e.ratio };
  if (o.kind === 'scene') {
    if (P.open !== e.key) show(e);
    picked.zone = P.zone ?? undefined;
    if (clip && P.trim) Object.assign(picked, P.trim);
    else if (clip) picked.moment = P.moment ?? undefined;
  }
  closePicker();
  o.onPick?.(picked, other);
}

function toggle(key: string) {
  P.chosen = P.opts!.many!.toggle(key);
  renderPicker();
}

const video = () => $<HTMLVideoElement>('#mp-view video');

/** Joue le passage choisi, et s'arrête à sa fin. */
function play(start: number, end: number) {
  const v = video();
  if (!v) return;
  const stop = () => {
    if (v.currentTime < end) return;
    v.pause();
    v.removeEventListener('timeupdate', stop);
  };
  v.currentTime = start;
  v.addEventListener('timeupdate', stop);
  void v.play().catch(() => {});
}

/** Garde le passage du curseur dans la fiche du clip (un nouveau, ou celui choisi remis à sa place). */
async function keepMoment(p: Project, e: Entry, into: string | null) {
  if (!P.trim || P.busy) return;
  P.busy = true;
  renderPicker();
  try {
    P.moment = await momentApi.set(p.id, e.key, into, P.trim.start, P.trim.end);
    P.trim = null;
    await L.refresh();
  } catch (err) {
    clipStoreFailed(err);
  }
  P.busy = false;
  renderPicker();
}

async function dropMoment(p: Project, e: Entry, name: string) {
  try {
    await momentApi.remove(p.id, e.key, name);
    if (P.moment === name) P.moment = null;
    await L.refresh();
  } catch (err) {
    clipStoreFailed(err);
  }
  renderPicker();
}

// ---------------------------------------------------------------- évènements

function openTo(folder: string) {
  P.folder = folder;
  P.filter = 'all';
  P.tag = null;
  L.picker = folder;
  localStorage.setItem(`picker-folder:${P.opts!.project}`, folder);
  $('#mp-main')?.scrollTo(0, 0);
  renderPicker();
}

/** Le dernier visuel cliqué, pour reconnaître un double-clic. */
let last = { key: '', at: 0, x: 0, y: 0 };
function onClick(ev: MouseEvent) {
  const t = ev.target as HTMLElement;
  const p = pickerProject();
  if (!p || !P.opts) return;
  if (t.id === 'media-picker' || t.closest('[data-mp-close]')) return closePicker();
  const attr = (name: string) => t.closest<HTMLElement>(`[${name}]`)?.getAttribute(name) ?? null;
  const list = shownEntries(p);
  // Un double-clic prend le visuel du premier clic : celui-ci a ouvert le panneau, et les vignettes se sont décalées.
  if (!P.opts.many && Date.now() - last.at < 400 && Math.hypot(ev.clientX - last.x, ev.clientY - last.y) < 8) {
    last.at = 0;
    return pick(list.find((e) => e.key === last.key) ?? null);
  }
  const folder = attr('data-mp-open');
  if (folder !== null) return openTo(folder);
  const filter = attr('data-mp-filter');
  if (filter) return (P.filter = P.filter === filter ? 'all' : filter), renderPicker();
  const tag = attr('data-mp-tag');
  if (tag !== null) return (P.tag = P.tag === tag ? null : tag), renderPicker();
  if (t.closest('[data-mp-analyse]')) return void analyse(p.id, inFolder(list, P.folder).filter((e) => e.w && !e.scanning).map((e) => e.key));
  if (t.closest('[data-mp-all]')) return (P.all = !P.all), renderPicker();
  const quick = attr('data-mp-take');
  if (quick !== null) return pick(list.find((e) => e.key === quick) ?? null);
  const key = attr('data-mp-key');
  if (key !== null) {
    const e = list.find((x) => x.key === key);
    if (!e) return;
    if (P.opts.many && pickable(e)) toggle(key);
    last = { key, at: Date.now(), x: ev.clientX, y: ev.clientY };
    if (P.open === key) return;
    show(e);
    return renderPicker();
  }
  const act = attr('data-mp-act');
  if (act?.startsWith('action:')) {
    const run = P.opts.actions?.[Number(act.slice(7))]?.run;
    closePicker();
    return run?.();
  }
  if (act === 'none') {
    const run = P.opts.none?.run;
    closePicker();
    return run?.();
  }
  const e = openEntry(list);
  if (!e) return;
  const zone = attr('data-mp-zone');
  if (zone) return (P.zone = zone), renderPicker();
  const moment = attr('data-trim-moment');
  if (moment) {
    P.moment = moment;
    P.trim = null;
    repaint('#mp-info');
    renderPicker();
    const m = e.m?.video?.moments.find((x) => x.name === moment);
    return void (m && play(m.start, m.end));
  }
  if (act === 'use') pick(e);
  else if (act === 'other') pick(e, true);
  else if (act === 'analyse') void analyse(p.id, [e.key]);
  else if (act === 'keep') void keepMoment(p, e, null);
  else if (act === 'update' && P.moment) void keepMoment(p, e, P.moment);
  else if (act === 'forget' && P.moment) void dropMoment(p, e, P.moment);
  else if (act === 'play') {
    const m = P.trim ?? e.m?.video?.moments.find((x) => x.name === P.moment);
    if (m) play(m.start, m.end);
  } else if (act === 'cite' && e.m) {
    const { cite } = P.opts;
    const m = e.m;
    closePicker();
    cite?.(m);
  }
}

/** Échap ferme, Entrée prend, les flèches passent d'un visuel à l'autre ; rien ne va à l'éditeur derrière. */
function onKey(ev: KeyboardEvent) {
  const p = pickerProject();
  if (!P.opts || !p) return;
  const t = ev.target as HTMLElement;
  const typing = t.id === 'mp-search';
  if (ev.key === 'Escape') {
    ev.preventDefault();
    ev.stopPropagation();
    if (typing && P.query) {
      P.query = '';
      (t as HTMLInputElement).value = '';
      return renderPicker();
    }
    return closePicker();
  }
  const inside = !!t.closest?.('#media-picker');
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
  const field = t.matches?.('input, select, textarea, video, [role="slider"]');
  const browse = typing ? ev.key === 'ArrowDown' || ev.key === 'ArrowUp' : !field;
  if (step && browse) {
    const list = found(p, shownEntries(p));
    const next = list[Math.max(0, Math.min(list.length - 1, list.findIndex((e) => e.key === P.open) + step))];
    if (next) show(next);
    ev.preventDefault();
    renderPicker();
    document.querySelector('.mp-tile.opened')?.scrollIntoView({ block: 'nearest' });
  } else if (ev.key === 'Enter' && (typing || t.closest?.('.mp-tile') || !inside)) {
    ev.preventDefault();
    pick(openEntry(shownEntries(p)));
  }
  ev.stopPropagation();
}

export function initPicker() {
  const root = $('#media-picker')!;
  root.addEventListener('click', onClick);
  root.addEventListener('input', (ev) => {
    const el = ev.target as HTMLInputElement;
    if (el.id !== 'mp-search') return;
    P.query = el.value;
    renderPicker();
  });
  root.addEventListener('timeupdate', (ev) => trimHead('picker', (ev.target as HTMLVideoElement).currentTime), true);
  document.addEventListener('keydown', (ev) => pickerOpen() && onKey(ev), true);
  onTrim('picker', {
    live: (start, end, edge) => {
      const v = video();
      if (!v) return;
      v.pause();
      v.currentTime = edge === 'end' ? Math.max(0, end - 0.05) : start;
    },
    done: (start, end) => {
      P.trim = { start, end };
      repaint('#mp-info');
      renderPicker();
    },
  });
}
