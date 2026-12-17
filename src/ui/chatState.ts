import type { Project, Skill } from './api';
import type { Menu } from './chatComposer';
import type { Conversation } from './chatThreads';
import { answerOf, type CardState, type Item, type Mode, type Request } from './chatView';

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
  /** Celles de chaque projet (« studio » compris), pour le menu latéral. */
  everywhere: {} as Record<string, Conversation[]>,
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
  /** Après chaque rendu de la conversation (la page Créer avec Iris en tire ses pistes). */
  rendered: (() => {}) as () => void,
  /** Le message écrit dans la saisie, avant de partir (dans un éditeur : sur quoi il porte). */
  framed: ((text: string) => text) as (text: string) => string,
  /** Un message se prépare dans la saisie (dans un éditeur : la conversation repliée s'ouvre). */
  wanted: (() => {}) as () => void,
};

export const cardOf = (r: Request): CardState => {
  let s = cards.get(r.requestId);
  if (!s) {
    s = { note: '', always: null, step: 0, choices: r.kind === 'question' ? r.questions.map(() => ({ picked: [], other: '', otherOn: false })) : [] };
    cards.set(r.requestId, s);
  }
  return s;
};

/** Ce qui s'écrit dans les cartes : gardé sans tout redessiner. */
export function onCardInput(t: HTMLInputElement | HTMLTextAreaElement) {
  if (t.matches('[data-plan-note]')) return void (ui.revising = t.value);
  const card = t.closest<HTMLElement>('[data-req]');
  const r = card && chat.requests.find((x) => x.requestId === card.dataset.req);
  if (!r) return;
  const s = cardOf(r);
  if (t.matches('[data-req-note]')) s.note = t.value;
  if (t.matches('[data-req-always]')) {
    s.always = t.value;
    card.querySelector<HTMLButtonElement>('[data-req-act="always"]')!.disabled = !t.value.trim();
  }
  if (t.matches('[data-q-other-text]') && r.kind === 'question') {
    s.choices[s.step].other = t.value;
    const next = card.querySelector<HTMLButtonElement>('[data-q-act="send"], [data-q-act="next"]');
    if (next) next.disabled = !answerOf(s.choices[s.step]);
  }
}
