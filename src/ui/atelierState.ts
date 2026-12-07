import type { Detail, Listing } from './atelierApi';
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
};

/** Branché par atelier.ts au démarrage. */
export const hooks = {
  render: () => {},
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
export const projectId = () => A.project ?? '';
