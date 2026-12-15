import type { Detail, Listing, Post, StyleCatalog } from './atelierApi';
import type { PlayerHandle } from './atelierPlayer';
import type { SideTab } from './atelierView';
import { toast } from './state';

/** État de l'Atelier, partagé par son rendu (atelier.ts) et ses modifications (atelierEdit.ts). */

export const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T | null;

export const A = {
  project: null as string | null,
  listing: null as Listing | null,
  open: null as string | null,
  detail: null as Detail | null,
  mounted: null as string | null,
  player: null as PlayerHandle | null,
  playerKey: '',
  frame: 0,
  playing: false,
  pin: null as { frame: number; x: number | null; y: number | null } | null,
  tab: 'scenes' as SideTab,
  selected: null as number | null,
  pickFor: null as number | 'new' | null,
  filter: '',
  confirmRemove: false,
  /** La fiche du visuel ouverte dans l'onglet Médiathèque, son cadrage choisi, et les visuels exclus montrés. */
  sheet: null as string | null,
  zone: null as string | null,
  /** Le passage choisi dans la fiche d'un clip. */
  moment: null as string | null,
  showAll: false,
  /** Images générées par Codex pendant la réponse en cours, analysées à la fin. */
  generated: [] as string[],
  /** Mise en page : l'écran retouché, une seule scène plutôt que toutes, l'élément choisi, les styles du projet. */
  screen: 'hook' as 'hook' | 'scene' | 'end' | 'cover',
  only: false,
  el: null as string | null,
  styles: null as StyleCatalog | null,
  /** Les versions d'avant les retouches de mise en page, pour ⌘Z. */
  undo: [] as Post[],
};

/** Branché par atelier.ts au démarrage. */
export const hooks = {
  render: () => {},
  /** Redessine seulement l'aperçu (le lecteur suit un geste de mise en page). */
  stage: () => {},
  loadDetail: async () => {},
  refresh: async () => {},
};

export const painted = new WeakMap<HTMLElement, string>();
/** Remplace le contenu seulement s'il a changé (garde le focus d'un champ en cours de saisie). */
export function paint(el: HTMLElement | null, html: string) {
  if (!el || painted.get(el) === html) return;
  painted.set(el, html);
  el.innerHTML = html;
}

export const fail = (e: unknown) => toast(String(e), 'error');
/** L'Atelier montre la vidéo d'exemple d'un modèle : il en est l'éditeur (atelierModel.ts). */
export const inModel = () => !!A.detail?.model;
export const projectId = () => A.project ?? '';
