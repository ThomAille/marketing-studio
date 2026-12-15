import { sendChat } from './chat';
import { chat, hooks as chatHooks } from './chatState';
import { esc } from './format';
import { icon } from './icons';
import { toast } from './state';

/**
 * La barre du bas des éditeurs (vidéo, carrousel, image, story, post texte), comme dans la maquette :
 * « Demande une retouche à Iris… », des retouches en un clic, et la dernière réponse d'Iris au-dessus.
 * La conversation entière reste là, repliée à gauche : elle se déplie d'un clic, et d'elle-même quand
 * Iris attend une réponse (une question, une autorisation). Le choix replié/déplié reste d'une fois sur l'autre.
 */

export type AskKind = 'video' | 'slides' | 'text';

const CHIPS: Record<AskKind, [string, string][]> = {
  video: [
    ['Plus court', 'Raccourcis la vidéo : garde le meilleur, coupe le reste.'],
    ['Autre accroche', 'Propose une accroche plus forte et mets-la à la place.'],
    ['Autres visuels', 'Change les visuels des scènes avec d’autres de la médiathèque.'],
    ['Plus de suspense', 'Rends-la plus mystérieuse : garde la réponse pour la fin.'],
  ],
  slides: [
    ['Plus court', 'Raccourcis les textes : un coup d’œil doit suffire.'],
    ['Autre accroche', 'Propose une accroche plus forte pour la première image et mets-la à la place.'],
    ['Autre visuel', 'Change le visuel de la diapositive ouverte avec un autre de la médiathèque.'],
    ['Plus mystérieux', 'Rends-le plus mystérieux : donne envie de faire glisser jusqu’au bout.'],
  ],
  text: [
    ['Plus court', 'Raccourcis le post sans perdre l’idée.'],
    ['Autre accroche', 'Réécris les deux premières lignes : une accroche plus forte.'],
    ['Plus personnel', 'Rends-le plus personnel : du vécu, des chiffres réels.'],
    ['Finir par une question', 'Termine par une question qui fait commenter.'],
  ],
};

const KEY = 'ed-talk';
/** La réponse d'Iris fermée à la main (sa date) : elle ne revient pas. */
let dismissed = '';

export const talkOpen = () => localStorage.getItem(KEY) === 'open';
/** La classe à poser sur `.atelier-work` au montage. */
export const talkClass = () => (talkOpen() ? 'talk-open' : '');

/** Dans la colonne de la conversation : la replier. */
export const talkClose = `<button class="ghost small ed-talk-close" data-ed-talk title="Replier la conversation">${icon('left', 14)} Replier</button>`;

/** Ce que l'éditeur a de choisi (une diapositive, une scène, un calque) : la barre le montre, et la demande le précise à Iris. */
let about: string | null = null;

export function setAbout(label: string | null) {
  if (about === label) return;
  about = label;
  const chip = document.querySelector<HTMLElement>('#ed-about');
  if (!chip) return;
  chip.hidden = !label;
  chip.innerHTML = label ? `<span class="muted">à propos de</span> ${esc(label)}` : '';
}

/** Sous les colonnes de l'éditeur : la dernière réponse d'Iris et la barre de retouche (posée au montage : rien n'est encore choisi). */
export const askBar = (kind: AskKind, color: string) => ((about = null), `
  <div class="ed-ask-wrap">
    <div class="ed-reply" id="ed-reply" hidden></div>
    <form class="ed-ask" id="ed-ask">
      <nakiros-iris id="ed-iris" bare color="${esc(color)}" style="width:30px"></nakiros-iris>
      <span class="ed-about" id="ed-about" hidden title="Ta demande portera là-dessus (Échap pour remonter au contenu entier)"></span>
      <input name="q" placeholder="Demande une retouche à Iris…" aria-label="Demander une retouche à Iris" autocomplete="off" />
      <span class="ed-chips">${CHIPS[kind].map(([l, say]) => `<button type="button" class="chip-btn" data-ed-retouch="${esc(say)}">${esc(l)}</button>`).join('')}</span>
      <button type="button" class="ghost icon-btn ed-talk-btn" data-ed-talk title="La conversation avec Iris">${icon('message', 15)}<span id="ed-talk-count"></span></button>
      <button class="primary icon-btn ed-send" type="submit" aria-label="Envoyer">${icon('send', 14)}</button>
    </form>
  </div>`);

/** Iris répond dans une autre conversation (l'éditeur l'écrit dans sa note) : rien ne part d'ici. */
const elsewhere = () => !!document.querySelector('#atelier-chat-note')?.textContent?.trim();

/** Le texte d'une réponse, sans Markdown ni blocs de code, coupé court. */
function plain(text: string) {
  const t = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_#>`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > 260 ? `${t.slice(0, 259).trimEnd()}…` : t;
}

function setTalk(work: Element, open: boolean, remember = true) {
  work.classList.toggle('talk-open', open);
  if (remember) localStorage.setItem(KEY, open ? 'open' : 'closed');
}

/** Redessine la bulle, l'état d'Iris et le compteur (après chaque rendu du chat et de l'app). */
export function paintAsk() {
  const form = document.querySelector<HTMLFormElement>('#ed-ask');
  const work = form?.closest('.atelier-work');
  if (!form || !work) return;
  const away = elsewhere();
  const last = [...chat.items].reverse().find((i) => i.kind === 'text');
  const answered = !away && !chat.busy && last?.kind === 'text' && last.author === 'claude' ? last : null;
  const iris = form.querySelector('#ed-iris');
  iris?.setAttribute('state', away ? 'sleeping' : chat.busy ? (chat.streaming ? 'flying' : 'thinking') : answered ? 'ready' : 'awake');
  const count = away ? 0 : chat.items.filter((i) => i.kind === 'text').length;
  const badge = form.querySelector('#ed-talk-count');
  if (badge) badge.textContent = count ? String(count) : '';
  // Iris attend une réponse : la conversation se déplie (sans changer le choix gardé).
  if (!away && chat.requests.length && !work.classList.contains('talk-open')) setTalk(work, true, false);
  const reply = document.querySelector<HTMLElement>('#ed-reply');
  if (!reply) return;
  let html = '';
  if (away) html = `<p>${esc(document.querySelector('#atelier-chat-note')?.textContent?.trim() ?? '')}</p>`;
  else if (chat.busy) html = `<p class="muted">Iris y travaille… tu vois le résultat dans l’aperçu dès qu’elle a fini.</p><button type="button" class="link-btn" data-ed-talk>Suivre dans la conversation</button>`;
  else if (answered && answered.at !== dismissed && plain(answered.text)) {
    html = `<p>${esc(plain(answered.text))}</p><button type="button" class="link-btn" data-ed-talk>Voir la conversation</button>
      <button type="button" class="ghost icon-btn" data-ed-reply-close="${esc(answered.at)}" aria-label="Fermer">${icon('x', 13)}</button>`;
  }
  reply.hidden = !html || work.classList.contains('talk-open');
  if (reply.innerHTML !== html) reply.innerHTML = html;
}

function ask(text: string) {
  text = text.trim();
  if (!text) return;
  if (elsewhere()) return toast('Iris répond dans une autre conversation : attends la fin de sa réponse', 'error');
  dismissed = '';
  void sendChat(about ? `À propos de ${about} : ${text}` : text);
  paintAsk();
}

export function initEditorAsk() {
  const rendered = chatHooks.rendered;
  chatHooks.rendered = () => {
    rendered();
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
    const close = t.closest<HTMLElement>('[data-ed-reply-close]');
    if (close) {
      dismissed = close.dataset.edReplyClose ?? '';
      return paintAsk();
    }
    const retouch = t.closest<HTMLElement>('[data-ed-retouch]');
    if (retouch) ask(retouch.dataset.edRetouch ?? '');
  });
  document.addEventListener('submit', (ev) => {
    const form = ev.target as HTMLFormElement;
    if (form.id !== 'ed-ask') return;
    ev.preventDefault();
    const input = form.querySelector<HTMLInputElement>('input[name=q]');
    if (!input?.value.trim()) return;
    ask(input.value);
    input.value = '';
  });
}
