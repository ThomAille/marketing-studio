import { sendChat } from './chat';
import { chat, hooks as chatHooks } from './chatState';
import { esc } from './format';
import { icon } from './icons';
import { toast } from './state';

/**
 * Iris dans les éditeurs (vidéo, carrousel, image, story, post texte) : la conversation, sur le côté. Ouverte au départ,
 * elle se replie en une fine colonne qui dit où en est Iris, et se rouvre d'elle-même dès qu'une demande part, qu'un
 * message se prépare dans la saisie ou qu'Iris attend une réponse. Au-dessus de la saisie : des retouches en un clic, et
 * ce sur quoi porte la demande (une diapositive, une scène, un calque).
 */

export type AskKind = 'video' | 'slides' | 'text';

/** [nom, demande, `true` si elle n'a de sens que sur ce qui est ouvert]. */
const CHIPS: Record<AskKind, [string, string, true?][]> = {
  video: [
    ['Plus court', 'Raccourcis la vidéo : garde le meilleur, coupe le reste.'],
    ['Autre accroche', 'Propose une accroche plus forte et mets-la à la place.'],
    ['Autres visuels', 'Change les visuels des scènes avec d’autres de la médiathèque.'],
    ['Plus de suspense', 'Rends-la plus mystérieuse : garde la réponse pour la fin.'],
  ],
  slides: [
    ['Plus court', 'Raccourcis les textes : un coup d’œil doit suffire.'],
    ['Autre accroche', 'Propose une accroche plus forte pour la première image et mets-la à la place.'],
    ['Autre visuel', 'Change le visuel avec un autre de la médiathèque.', true],
    ['Plus mystérieux', 'Rends-le plus mystérieux : donne envie d’aller jusqu’au bout.'],
  ],
  text: [
    ['Plus court', 'Raccourcis le post sans perdre l’idée.'],
    ['Autre accroche', 'Réécris les deux premières lignes : une accroche plus forte.'],
    ['Plus personnel', 'Rends-le plus personnel : du vécu, des chiffres réels.'],
    ['Finir par une question', 'Termine par une question qui fait commenter.'],
  ],
};

const KEY = 'ed-talk-side';
const PLACEHOLDER = 'Réponds à Iris… ( / pour une méthode )';
let kind: AskKind = 'slides';

/** Ce que l'éditeur a de choisi, et si la prochaine demande porte dessus : oui dès que l'utilisateur choisit autre chose,
 *  non une fois la demande partie (répondre « oui » à Iris ne parle pas d'une diapositive). */
let about: string | null = null;
let picked: string | null = null;
let armed = false;

/** La classe à poser sur `.atelier-work` au montage. */
export const talkClass = () => (localStorage.getItem(KEY) === 'closed' ? '' : 'talk-open');

/** En tête de la colonne : Iris, ce qu'elle fait, et le bouton qui replie ; repliée, la colonne entière la rouvre. */
export const talkHead = (k: AskKind, color: string) => {
  // Un éditeur se monte : rien n'est encore choisi.
  kind = k;
  about = picked = null;
  armed = false;
  const iris = (id: string, w: number) => `<nakiros-iris id="${id}" bare color="${esc(color)}" style="width:${w}px"></nakiros-iris>`;
  return `<header class="ed-talk-head">${iris('ed-iris', 36)}<span class="ed-talk-who"><b>Iris</b><span id="ed-iris-says"></span></span>
      <button class="ghost small" data-ed-talk title="Replier la conversation">${icon('left', 14)} Replier</button></header>
    <button class="ed-rail" data-ed-talk title="Ouvrir la conversation avec Iris">${iris('ed-rail-iris', 34)}${icon('message', 15)}<span id="ed-rail-says"></span></button>`;
};

/** « de la diapositive 2 », « de l’écran 1 », « de la scène 3 › titre ». */
const of = (label: string) => (/^(diapositive|scène)/.test(label) ? `de la ${label}` : /^[aeiouyéè]/.test(label) ? `de l’${label}` : `de ${label}`);

export function setAbout(label: string | null) {
  if (about === label) return;
  about = label;
  // Le premier choix est celui de l'éditeur qui s'ouvre ; les suivants viennent de l'utilisateur.
  if (label && picked && label !== picked) armed = true;
  if (label) picked = label;
  paintQuick();
}

const workNow = () => document.querySelector('#atelier-chat')?.closest('.atelier-work') ?? null;

/** Iris répond dans une autre conversation (l'éditeur l'écrit dans sa note) : rien ne part d'ici. */
const elsewhere = () => !!document.querySelector('#atelier-chat-note')?.textContent?.trim();

/** Au-dessus de la saisie, dans un éditeur seulement. */
function paintQuick() {
  const quick = document.querySelector<HTMLElement>('#chat-quick');
  const input = document.querySelector<HTMLTextAreaElement>('#chat-input');
  if (!quick || !input) return;
  const here = !!quick.closest('#atelier-chat');
  input.placeholder = here ? 'Demande une retouche à Iris…' : PLACEHOLDER;
  quick.hidden = !here || chat.busy || chat.requests.length > 0;
  const on = armed && !!about;
  // Une conversation vide propose déjà ses propres idées.
  const html = !here ? '' : `${about ? `<button type="button" class="chip-btn ed-about ${on ? 'on' : ''}" data-ed-about aria-pressed="${on}" title="${on ? 'Ta prochaine demande portera là-dessus. Clique pour parler du contenu entier.' : 'Clique pour que ta prochaine demande porte là-dessus.'}">${icon(on ? 'x' : 'plus', 11)} à propos ${esc(of(about))}</button>` : ''}
    ${(chat.items.length ? CHIPS[kind] : []).map(([l, say, open]) => `<button type="button" class="chip-btn" data-ed-retouch="${esc(say)}" ${open ? 'data-ed-open' : ''}>${esc(l)}</button>`).join('')}`;
  if (quick.innerHTML !== html) quick.innerHTML = html;
}

function setTalk(work: Element, open: boolean, remember = true) {
  work.classList.toggle('talk-open', open);
  if (remember) localStorage.setItem(KEY, open ? 'open' : 'closed');
  if (!open) return;
  const log = document.querySelector('#chat-log');
  if (log) log.scrollTop = log.scrollHeight;
}

/** Où en est Iris, en tête de la conversation et sur la colonne repliée (après chaque rendu du chat et de l'app). */
export function paintAsk() {
  paintQuick();
  const work = workNow() as HTMLElement | null;
  if (!work) return;
  const away = elsewhere();
  // Une demande part, ou Iris attend une réponse : la conversation s'ouvre, une fois (la replier ensuite reste possible).
  const turn = away ? '' : chat.requests.length ? 'asks' : chat.busy ? 'busy' : '';
  if (turn && work.dataset.turn !== turn && !work.classList.contains('talk-open')) setTalk(work, true, false);
  // Repliée pendant qu'Iris travaillait : la colonne dit qu'elle a répondu, jusqu'à ce qu'on l'ouvre.
  if (turn || work.classList.contains('talk-open')) delete work.dataset.answered;
  else if (work.dataset.turn && !away) work.dataset.answered = '1';
  work.dataset.turn = turn;
  const answered = !!work.dataset.answered;
  const state = away ? 'sleeping' : turn === 'busy' ? (chat.streaming ? 'flying' : 'thinking') : answered ? 'ready' : 'awake';
  const says: [string, string] = away ? ['répond dans une autre conversation', 'Iris est occupée ailleurs']
    : turn === 'asks' ? ['attend ta réponse', 'Iris attend ta réponse']
    : turn === 'busy' ? ['y travaille…', 'Iris y travaille…']
    : answered ? ['a répondu', 'Iris a répondu'] : ['t’écoute', 'Parler à Iris'];
  for (const id of ['#ed-iris', '#ed-rail-iris']) work.querySelector(id)?.setAttribute('state', state);
  for (const [id, text] of [['#ed-iris-says', says[0]], ['#ed-rail-says', says[1]]] as const) {
    const el = work.querySelector(id);
    if (el && el.textContent !== text) el.textContent = text;
  }
}

/** La demande, avec ce sur quoi elle porte. Un message déjà situé (« [diapo 3 · titre] … ») ou une méthode part tel quel. */
function framed(text: string, force = false) {
  const said = text.trim();
  const on = about && (armed || force) && !!workNow() && !elsewhere() && said && !/^[[/]/.test(said);
  armed = false;
  return on ? `À propos ${of(about!)} : ${said}` : text;
}

function ask(text: string, force: boolean) {
  if (elsewhere()) return toast('Iris répond dans une autre conversation : attends la fin de sa réponse', 'error');
  void sendChat(framed(text, force));
}

export function initEditorAsk() {
  const rendered = chatHooks.rendered;
  chatHooks.rendered = () => {
    rendered();
    paintAsk();
  };
  chatHooks.framed = (text) => framed(text);
  // Un message se prépare (un commentaire, un calque, un visuel) : la saisie doit se voir.
  chatHooks.wanted = () => {
    const work = workNow();
    if (work && !work.classList.contains('talk-open')) setTalk(work, true, false);
    paintAsk();
  };
  document.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    const work = t.closest('.atelier-work');
    if (!work) return;
    if (t.closest('[data-ed-talk]')) {
      setTalk(work, !work.classList.contains('talk-open'));
      return paintAsk();
    }
    if (t.closest('[data-ed-about]')) {
      armed = !armed;
      paintQuick();
      return document.querySelector<HTMLElement>('#chat-input')?.focus();
    }
    const retouch = t.closest<HTMLElement>('[data-ed-retouch]');
    if (retouch) ask(retouch.dataset.edRetouch ?? '', retouch.dataset.edOpen !== undefined);
  });
}
