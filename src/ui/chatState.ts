import type { Project, Skill } from './api';
import type { Menu } from './chatComposer';
import type { Conversation } from './chatThreads';
import type { CardState, Item, Mode, Request } from './chatView';

/** L'état du chat de l'assistant, partagé par son menu latéral et sa page. */

export type Store = { items: Item[]; mode: Mode | null; model: string | null; effort: string | null };
export type ChatEvent =
  | { kind: 'delta'; text: string }
  | { kind: 'item'; item: Item }
  | Request
  | { kind: 'mode'; mode: Mode }
  | { kind: 'done'; edited: boolean }
  | { kind: 'error'; message: string };
export type Status = { busy: boolean; context: string | null; pending: Request[] };
export type Agreement = { pattern: string; at: string };

export const chat = {
  items: [] as Item[],
  streaming: '',
  busy: false,
  context: localStorage.getItem('chat-context') ?? 'studio',
  mode: 'editAuto' as Mode,
  model: null as string | null,
  effort: null as string | null,
  skills: [] as Skill[],
  /** La méthode lancée avec le prochain message. */
  skill: null as string | null,
  requests: [] as Request[],
  queue: [] as { text: string; skill: string | null; files: string[] }[],
  /** Fichiers joints au prochain message (copies déjà rangées dans data/chat/files). */
  files: [] as string[],
  agreements: [] as Agreement[],
  /** Les conversations commencées du projet ouvert, la plus récente d'abord. */
  conversations: [] as Conversation[],
};
export const cards = new Map<string, CardState>();
/** Le texte de « Modifier le plan », quand il est ouvert, le menu ouvert de la zone de saisie, les
 *  volets d'étapes dépliés (par position du premier élément du tour) et la conversation dont la
 *  suppression attend confirmation. */
export const ui = { revising: null as string | null, menu: null as Menu, openSteps: new Set<number>(), deleting: null as string | null };
export const hooks = {
  projects: (() => []) as () => Project[],
  changed: (() => {}) as () => void,
  edited: (() => {}) as () => void,
  /** Accueil d'une conversation vide propre à une autre partie de l'app (l'atelier), sinon null. */
  emptyView: ((_context: string) => null) as (context: string) => string | null,
};

export const cardOf = (r: Request): CardState => {
  let s = cards.get(r.requestId);
  if (!s) {
    s = { note: '', always: null, step: 0, choices: r.kind === 'question' ? r.questions.map(() => ({ picked: [], other: '', otherOn: false })) : [] };
    cards.set(r.requestId, s);
  }
  return s;
};

