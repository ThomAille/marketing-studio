import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { esc, fileUrl } from './format';
import { icon, type IconName } from './icons';

/** Le chat de l'assistant, comme les discussions de nakiros-app : ce qui s'affiche. */

export type Mode = 'read' | 'plan' | 'manual' | 'editAuto';
export type Question = {
  question: string;
  header: string;
  options: { label: string; description: string }[];
  multiSelect: boolean;
};
export type Item =
  | { kind: 'text'; author: 'human' | 'claude'; text: string; at: string; skill?: string | null }
  | { kind: 'tool'; action: string; target: string }
  | { kind: 'permission'; tool: string; target: string; allowed: boolean; note?: string | null; always?: string | null }
  | { kind: 'questions'; questions: Question[] }
  | { kind: 'answers'; answers: { question: string; answer: string | null }[] }
  | { kind: 'plan'; plan: string }
  | { kind: 'images'; files: string[] }
  | { kind: 'notice'; text: string; error?: boolean };
export type PermissionRequest = {
  kind: 'permission';
  requestId: string;
  tool: string;
  target: string;
  description: string | null;
  detail: string | null;
  warning: string | null;
  suggestion: string | null;
  edit: boolean;
};
export type QuestionRequest = { kind: 'question'; requestId: string; questions: Question[] };
export type Request = PermissionRequest | QuestionRequest;

export const MODES: { id: Mode; label: string; icon: IconName; about: string }[] = [
  { id: 'read', label: 'Lecture', icon: 'eye', about: 'L’assistant lit tes projets et te conseille. Il ne modifie rien.' },
  { id: 'plan', label: 'Plan', icon: 'listChecks', about: 'Il explore et propose son plan. Il ne touche à rien avant que tu l’approuves.' },
  { id: 'manual', label: 'Manuel', icon: 'hand', about: 'Il demande avant chaque modification et chaque commande.' },
  {
    id: 'editAuto',
    label: 'Édition auto',
    icon: 'filePen',
    about: 'Il modifie la configuration des projets (config/games) sans demander. Il demande pour les commandes et les autres fichiers.',
  },
];
export const modeOf = (id: Mode) => MODES.find((m) => m.id === id) ?? MODES[3];

const TOOLS: Record<string, { icon: IconName; verb: string }> = {
  read: { icon: 'book', verb: 'a lu' },
  search: { icon: 'search', verb: 'a cherché' },
  command: { icon: 'terminal', verb: 'a lancé' },
  web: { icon: 'globe', verb: 'a consulté' },
  skill: { icon: 'sparkles', verb: 'a chargé la méthode' },
  edit: { icon: 'filePen', verb: 'a modifié' },
  task: { icon: 'users', verb: 'a délégué' },
  other: { icon: 'wrench', verb: 'a utilisé' },
};

export const md = (text: string) => DOMPurify.sanitize(marked.parse(text, { async: false, breaks: true }) as string);

const line = (iconName: IconName, cls: string, verb: string, target: string) =>
  `<div class="tool-line ${cls}">${icon(iconName, 12)}<span class="verb">${esc(verb)}</span><span class="target" title="${esc(target)}">${esc(target)}</span></div>`;

const skillTag = (skill?: string | null) => (skill ? `<span class="skill-tag">${icon('slash', 11)}${esc(skill)}</span>` : '');

/** État des cartes (ce que l'utilisateur est en train d'écrire ou de choisir). */
export type CardState = {
  note: string;
  always: string | null;
  step: number;
  choices: { picked: string[]; other: string; otherOn: boolean }[];
};

/** L'élément affiché dans le fil de Claude (bordure de couleur), ou à part. */
const claudeSide = (item: Item) =>
  (item.kind === 'text' && item.author === 'claude') ||
  item.kind === 'tool' ||
  item.kind === 'permission' ||
  item.kind === 'questions' ||
  item.kind === 'plan' ||
  item.kind === 'images';

type PlanView = { open: boolean; revising: string | null };

function itemView(item: Item, plan: PlanView | null): string {
  switch (item.kind) {
    case 'text':
      return item.author === 'human'
        ? `<div class="msg human"><div class="bubble">${skillTag(item.skill)}${esc(item.text).replace(/\n/g, '<br>')}</div></div>`
        : `<div class="md">${md(item.text)}</div>`;
    case 'tool': {
      const t = TOOLS[item.action] ?? TOOLS.other;
      return line(t.icon, '', t.verb, item.target);
    }
    case 'permission':
      return `<div class="perm-line">
        ${line(item.allowed ? 'check' : 'x', item.allowed ? 'ok' : 'ko', `Tu as ${item.allowed ? 'autorisé' : 'refusé'} ${item.tool}`, item.target)}
        ${item.note ? `<p class="perm-note">« ${esc(item.note)} »</p>` : ''}
        ${item.always ? `<p class="perm-note">Toujours autorisé : <code>${esc(item.always)}</code></p>` : ''}
      </div>`;
    case 'questions':
      return `<div class="card asked">
        <p class="req-title">${icon('question', 14)} Claude t’a posé une question</p>
        ${item.questions.map((q) => `<p class="asked-q">${esc(q.question)}</p>${q.options.length ? `<p class="asked-o">${esc(q.options.map((o) => o.label).join(' · '))}</p>` : ''}`).join('')}
      </div>`;
    case 'answers':
      return `<div class="msg human"><div class="bubble answers">${item.answers
        .map((a) => `<p><span>${esc(a.question)}</span>${a.answer ? esc(a.answer) : '<em>Sans réponse</em>'}</p>`)
        .join('')}</div></div>`;
    case 'plan':
      return planCard(item.plan, plan ?? { open: false, revising: null });
    case 'images':
      return `<div class="gen-images">
        <p class="req-label">${icon('image', 13)} ${item.files.length > 1 ? `${item.files.length} images générées` : 'Image générée'} avec Codex</p>
        <div class="gen-grid">${item.files
          .map((f) => `<figure><img src="${fileUrl(f) ?? ''}" alt="" loading="lazy" /><figcaption title="${esc(f)}">${esc(f.split('/').pop() ?? f)}</figcaption></figure>`)
          .join('')}</div>
        <p class="req-hint">Rangée dans le dossier generated du projet : « Analyser les nouveaux visuels » dans la médiathèque la rend utilisable dans les vidéos.</p>
      </div>`;
    case 'notice':
      return `<div class="notice ${item.error ? 'error' : ''}">${md(item.text)}</div>`;
  }
}

function planCard(plan: string, view: PlanView) {
  const actions = !view.open
    ? ''
    : view.revising !== null
      ? `<textarea class="req-input" data-plan-note rows="2" placeholder="Dis à Claude ce qu’il faut changer">${esc(view.revising)}</textarea>
         <div class="req-actions"><button type="button" class="ghost small" data-plan="back">Retour</button>
         <button type="button" class="primary small" data-plan="send">Envoyer</button></div>`
      : `<div class="req-actions"><button type="button" class="ghost small" data-plan="revise">Modifier le plan</button>
         <button type="button" class="small" data-plan-approve="manual">Approuver, en Manuel</button>
         <button type="button" class="primary small" data-plan-approve="editAuto">Approuver, en Édition auto</button></div>`;
  return `<div class="card req plan"><p class="req-label">${icon('listChecks', 13)} Le plan de Claude</p><div class="md">${md(plan)}</div>${actions}</div>`;
}

/** Le fil : messages de l'utilisateur à droite, ce que fait Claude le long d'une ligne de couleur. */
export function itemsView(items: Item[], opts: { planOpen: boolean; revising: string | null; hideLastQuestions: boolean }) {
  const lastPlan = items.map((i) => i.kind).lastIndexOf('plan');
  // Le plan attend l'utilisateur tant qu'il n'a rien dit depuis (Claude peut ajouter une phrase).
  const lastHuman = items.reduce((at, i, n) => ((i.kind === 'text' && i.author === 'human') || i.kind === 'answers' ? n : at), -1);
  const lastQuestions = items.map((i) => i.kind).lastIndexOf('questions');
  const out: string[] = [];
  let group: string[] = [];
  let labelled = false;
  const close = () => {
    if (group.length) out.push(`<div class="turn">${group.join('')}</div>`);
    group = [];
    labelled = false;
  };
  items.forEach((item, i) => {
    if (item.kind === 'questions' && opts.hideLastQuestions && i === lastQuestions) return;
    const plan = item.kind === 'plan' ? { open: opts.planOpen && i === lastPlan && lastPlan > lastHuman, revising: opts.revising } : null;
    const html = itemView(item, plan);
    if (claudeSide(item)) {
      if (!labelled && item.kind === 'text') {
        group.push('<p class="author">Claude</p>');
        labelled = true;
      }
      group.push(html);
    } else {
      close();
      out.push(html);
    }
  });
  close();
  return out.join('');
}

export const liveView = (text: string) =>
  `<div class="turn live">${text ? `<p class="author">Claude</p><div class="md">${md(text)}</div>` : '<p class="thinking">Réflexion<span>.</span><span>.</span><span>.</span></p>'}</div>`;

function permissionCard(r: PermissionRequest, s: CardState) {
  const head = `<p class="req-title">${icon('shieldQuestion', 15)} Claude demande à utiliser <strong>${esc(r.tool)}</strong></p>
    ${r.description ? `<p class="req-desc">${esc(r.description)}</p>` : ''}
    ${r.warning ? `<p class="req-warn">${icon('alert', 13)} ${esc(r.warning)}</p>` : ''}
    ${r.target ? `<pre class="req-target">${esc(r.target)}</pre>` : ''}
    ${r.detail ? `<pre class="req-detail">${esc(r.detail)}</pre>` : ''}`;
  if (s.always !== null) {
    return `<div class="card req perm" data-req="${esc(r.requestId)}">${head}
      <p class="req-label">Autoriser toujours ce qui correspond à :</p>
      <input class="req-input mono" data-req-always value="${esc(s.always)}" aria-label="Ce que l’accord couvre" />
      <p class="req-hint">* remplace n’importe quel texte : « npm run * » couvre toutes les commandes npm run. Tu peux retirer l’accord dans le menu de l’assistant.</p>
      <div class="req-actions"><button type="button" class="ghost small" data-req-act="back">Retour</button>
      <button type="button" class="primary small" data-req-act="always" ${s.always.trim() ? '' : 'disabled'}>Autoriser toujours</button></div>
    </div>`;
  }
  return `<div class="card req perm" data-req="${esc(r.requestId)}">${head}
    <input class="req-input" data-req-note value="${esc(s.note)}" placeholder="Ou dis à Claude quoi faire à la place (facultatif)" />
    <div class="req-actions">
      <button type="button" class="ghost small" data-req-act="deny">Refuser</button>
      ${r.edit ? '<button type="button" class="ghost small" data-req-act="switch">Passer en Édition auto</button>' : ''}
      ${r.suggestion ? '<button type="button" class="small" data-req-act="ask-always">Toujours…</button>' : ''}
      <button type="button" class="primary small" data-req-act="allow">Autoriser</button>
    </div>
  </div>`;
}

/** Réponse à une question : les choix cochés, puis « Autre » s'il est écrit. */
export const answerOf = (c: CardState['choices'][number]) =>
  [...c.picked, ...(c.otherOn && c.other.trim() ? [c.other.trim()] : [])].join(', ');

function questionCard(r: QuestionRequest, s: CardState) {
  const q = r.questions[s.step];
  const c = s.choices[s.step];
  const last = s.step === r.questions.length - 1;
  const mark = (on: boolean) => `<span class="mark ${q.multiSelect ? 'box' : 'dot'} ${on ? 'on' : ''}">${on ? icon('check', 10) : ''}</span>`;
  const options = q.options
    .map((o, i) => {
      const on = c.picked.includes(o.label);
      return `<button type="button" class="opt ${on ? 'on' : ''}" data-q-pick="${i}">${mark(on)}<span><span class="opt-label">${esc(o.label)}</span>${o.description ? `<span class="opt-desc">${esc(o.description)}</span>` : ''}</span></button>`;
    })
    .join('');
  return `<div class="card req question" data-req="${esc(r.requestId)}">
    <div class="req-row"><p class="req-label">${icon('question', 13)} Claude te pose une question ${q.header ? `<span class="q-header">${esc(q.header)}</span>` : ''}</p>
      ${r.questions.length > 1 ? `<span class="q-step">${s.step + 1} / ${r.questions.length}</span>` : ''}</div>
    <p class="q-text">${esc(q.question)}</p>
    ${q.multiSelect ? '<p class="req-hint">Plusieurs choix possibles.</p>' : ''}
    <div class="opts">${options}
      <button type="button" class="opt ${c.otherOn ? 'on' : ''}" data-q-other>${mark(c.otherOn)}<span class="opt-label">Autre…</span></button>
      ${c.otherOn ? `<textarea class="req-input" data-q-other-text rows="2" placeholder="Ta réponse">${esc(c.other)}</textarea>` : ''}
    </div>
    <div class="req-row">
      <button type="button" class="ghost small" data-q-act="skip">Passer</button>
      <div class="req-actions">
        ${s.step > 0 ? '<button type="button" class="ghost small" data-q-act="prev">Précédent</button>' : ''}
        <button type="button" class="primary small" data-q-act="${last ? 'send' : 'next'}" ${answerOf(c) ? '' : 'disabled'}>${last ? 'Répondre' : 'Suivant'}</button>
      </div>
    </div>
  </div>`;
}

export const requestView = (r: Request, s: CardState) => (r.kind === 'permission' ? permissionCard(r, s) : questionCard(r, s));
