import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { attachedSet, citedView, isMedia, madeView, pathView, withMedia } from './chatMedia';
import { esc, fileUrl, modelName, tokenCount, usd } from './format';
import { icon, type IconName } from './icons';
import type { MediaFile } from './viewer';

/** Le chat de l'assistant, comme les discussions de nakiros-app : ce qui s'affiche. */

export type Mode = 'read' | 'plan' | 'manual' | 'editAuto' | 'auto';
export type Question = {
  question: string;
  header: string;
  options: { label: string; description: string }[];
  multiSelect: boolean;
};
export type Item =
  | { kind: 'text'; author: 'human' | 'claude'; text: string; at: string; skill?: string | null; files?: string[] }
  | { kind: 'tool'; action: string; target: string }
  | { kind: 'permission'; tool: string; target: string; allowed: boolean; note?: string | null; always?: string | null }
  | { kind: 'questions'; questions: Question[] }
  | { kind: 'answers'; answers: { question: string; answer: string | null }[] }
  | { kind: 'plan'; plan: string }
  | { kind: 'images'; files: string[] }
  | { kind: 'notice'; text: string; error?: boolean }
  | { kind: 'cost'; usd: number; model?: string | null; tokens: number };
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
  /** « Passer en Auto » la laisserait passer. */
  auto: boolean;
};
export type QuestionRequest = { kind: 'question'; requestId: string; questions: Question[] };
export type Request = PermissionRequest | QuestionRequest;

export const MODES: { id: Mode; label: string; icon: IconName; about: string }[] = [
  { id: 'read', label: 'Lecture seule', icon: 'eye', about: 'Iris lit tes projets et te conseille. Elle ne modifie rien.' },
  { id: 'plan', label: 'Plan d’abord', icon: 'listChecks', about: 'Elle explore et propose son plan. Elle ne touche à rien avant que tu l’approuves.' },
  { id: 'manual', label: 'Demande avant tout', icon: 'hand', about: 'Elle demande avant chaque modification et chaque commande.' },
  {
    id: 'editAuto',
    label: 'Iris modifie directement',
    icon: 'filePen',
    about: 'Elle écrit et modifie tes projets et leurs brouillons sans demander. Elle demande pour les commandes et les autres fichiers. Le réglage conseillé.',
  },
  {
    id: 'auto',
    label: 'Iris avance seule',
    icon: 'zap',
    about: 'Elle avance sans rien demander, sauf pour le fichier des secrets, les commandes risquées (suppression, git push, sudo…) et le code de l’app.',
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

/** Blocs de code à part : ```contenu (une fiche de « Créer un contenu ») devient la carte que donne ce rendu (null : bloc laissé tel quel). */
export const fences: { contenu?: (body: string) => string | null } = {};

export const md = (text: string) => {
  const cards: string[] = [];
  const src = fences.contenu
    ? text.replace(/```contenu[^\n]*\n([\s\S]*?)```/g, (all, body: string) => {
        const card = fences.contenu!(body);
        if (card === null) return all;
        cards.push(card);
        return `\n\nFICHE${cards.length - 1}FICHE\n\n`;
      })
    : text;
  let html = DOMPurify.sanitize(marked.parse(src, { async: false, breaks: true }) as string);
  // Les cartes sont écrites par l'app (textes échappés) : elles se posent après le nettoyage.
  cards.forEach((card, i) => (html = html.replace(`<p>FICHE${i}FICHE</p>`, card)));
  return html;
};

const line = (iconName: IconName, cls: string, verb: string, target: string, view = esc(target)) =>
  `<div class="tool-line ${cls}">${icon(iconName, 12)}<span class="verb">${esc(verb)}</span><span class="target" title="${esc(target)}">${view}</span></div>`;

const skillTag = (skill?: string | null) => (skill ? `<span class="skill-tag">${icon('slash', 11)}${esc(skill)}</span>` : '');

const IMAGE = /\.(png|jpe?g|gif|webp)$/i;

/** Un fichier joint : vignette pour une image, icône sinon ; un média s'ouvre en grand ; `removable` dans la zone de saisie. */
export function fileChip(path: string, removable: boolean) {
  const name = path.split('/').pop() ?? path;
  const thumb = IMAGE.test(name) ? `<img src="${fileUrl(path) ?? ''}" alt="" />` : icon('file', 13);
  const remove = removable ? `<button type="button" class="ghost" data-file-remove="${esc(path)}" aria-label="Retirer ${esc(name)}">${icon('x', 12)}</button>` : '';
  const body = `${thumb}<span class="file-name">${esc(name)}</span>`;
  return `<span class="file-chip" title="${esc(name)}">${isMedia(name) ? `<button type="button" class="file-open" data-cm-open="${esc(path)}">${body}</button>` : body}${remove}</span>`;
}

const fileChips = (files?: string[]) => (files?.length ? `<div class="file-chips" ${attachedSet(files)}>${files.map((f) => fileChip(f, false)).join('')}</div>` : '');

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
  item.kind === 'images' ||
  item.kind === 'cost';

type PlanView = { open: boolean; revising: string | null };

/** `cited` reçoit les médias que le texte de Claude cite. */
function itemView(item: Item, plan: PlanView | null, cited?: Map<string, MediaFile>): string {
  switch (item.kind) {
    case 'text':
      return item.author === 'human'
        ? `<div class="msg human"><div class="bubble">${skillTag(item.skill)}${fileChips(item.files)}${item.text ? `<span>${esc(item.text).replace(/\n/g, '<br>')}</span>` : ''}</div></div>`
        : withMedia(md(item.text), cited);
    case 'tool': {
      const t = TOOLS[item.action] ?? TOOLS.other;
      return line(t.icon, '', t.verb, item.target, item.action === 'read' ? pathView(item.target) : undefined);
    }
    case 'permission':
      return `<div class="perm-line">
        ${line(item.allowed ? 'check' : 'x', item.allowed ? 'ok' : 'ko', `Tu as ${item.allowed ? 'autorisé' : 'refusé'} ${item.tool}`, item.target)}
        ${item.note ? `<p class="perm-note">« ${esc(item.note)} »</p>` : ''}
        ${item.always ? `<p class="perm-note">Toujours autorisé : <code>${esc(item.always)}</code></p>` : ''}
      </div>`;
    case 'questions':
      return `<div class="card asked">
        <p class="req-title">${icon('question', 14)} Iris t’a posé une question</p>
        ${item.questions.map((q) => `<p class="asked-q">${esc(q.question)}</p>${q.options.length ? `<p class="asked-o">${esc(q.options.map((o) => o.label).join(' · '))}</p>` : ''}`).join('')}
      </div>`;
    case 'answers':
      return `<div class="msg human"><div class="bubble answers">${item.answers
        .map((a) => `<p><span>${esc(a.question)}</span>${a.answer ? esc(a.answer) : '<em>Sans réponse</em>'}</p>`)
        .join('')}</div></div>`;
    case 'plan':
      return planCard(item.plan, plan ?? { open: false, revising: null });
    case 'images':
      return madeView(item.files);
    case 'notice':
      return `<div class="notice ${item.error ? 'error' : ''}">${md(item.text)}</div>`;
    case 'cost': {
      const about = `Ce que ce tour coûterait au prix de l’API Claude${item.model ? ` (${modelName(item.model)})` : ''}. Avec un abonnement Claude, rien n’est facturé en plus.`;
      return `<p class="turn-cost" title="${esc(about)}">≈ ${usd(item.usd)} · ${tokenCount(item.tokens)} jetons</p>`;
    }
  }
}

function planCard(plan: string, view: PlanView) {
  const actions = !view.open
    ? ''
    : view.revising !== null
      ? `<textarea class="req-input" data-plan-note rows="2" placeholder="Dis à Iris ce qu’il faut changer">${esc(view.revising)}</textarea>
         <div class="req-actions"><button type="button" class="ghost small" data-plan="back">Retour</button>
         <button type="button" class="primary small" data-plan="send">Envoyer</button></div>`
      : `<div class="req-actions"><button type="button" class="ghost small" data-plan="revise">Modifier le plan</button>
         <button type="button" class="small" data-plan-approve="manual">Approuver, en Manuel</button>
         <button type="button" class="small" data-plan-approve="editAuto">Approuver, et le laisser modifier</button>
         <button type="button" class="primary small" data-plan-approve="auto">Approuver, en Auto</button></div>`;
  return `<div class="card req plan"><p class="req-label">${icon('listChecks', 13)} Le plan d’Iris</p><div class="md">${md(plan)}</div>${actions}</div>`;
}

/** Ce que résume le volet replié d'un tour, par sorte d'étape (singulier, pluriel). */
const STEP_NAMES: Record<string, [string, string]> = {
  read: ['lecture', 'lectures'],
  search: ['recherche', 'recherches'],
  command: ['commande', 'commandes'],
  web: ['page web', 'pages web'],
  edit: ['modification', 'modifications'],
  skill: ['méthode', 'méthodes'],
  task: ['délégation', 'délégations'],
  other: ['outil', 'outils'],
  permission: ['autorisation', 'autorisations'],
  text: ['message', 'messages'],
};

const plural = (n: number, [one, many]: [string, string]) => `${n} ${n > 1 ? many : one}`;

function stepsSummary(steps: Item[], live: boolean) {
  const counts = new Map<string, number>();
  for (const s of steps) {
    const key = s.kind === 'tool' ? (STEP_NAMES[s.action] ? s.action : 'other') : s.kind;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const parts = Object.keys(STEP_NAMES)
    .filter((k) => counts.has(k))
    .map((k) => plural(counts.get(k)!, STEP_NAMES[k]));
  // Une seule sorte d'étape : son nombre suffit (« 4 lectures ») ; sinon le total, puis le détail.
  const total = parts.length === 1 ? parts : [plural(steps.length, ['étape', 'étapes']), ...parts];
  return [...total, ...(live ? ['en cours'] : [])].join(' · ');
}

/** Reste visible dans un tour replié : la dernière réponse de Claude, ses questions, plans et médias créés. */
const kept = (item: Item) => item.kind === 'questions' || item.kind === 'plan' || item.kind === 'images' || item.kind === 'cost';

type Opts = { planOpen: boolean; revising: string | null; hideLastQuestions: boolean; openSteps: Set<number>; live: boolean };

/** Un tour de Claude : son texte, et ce qu'il a fait pour y arriver dans un volet « N étapes ». */
function turnView(group: { item: Item; i: number }[], items: Item[], opts: Opts) {
  const lastPlan = items.map((i) => i.kind).lastIndexOf('plan');
  // Le plan attend l'utilisateur tant qu'il n'a rien dit depuis (Claude peut ajouter une phrase).
  const lastHuman = items.reduce((at, i, n) => ((i.kind === 'text' && i.author === 'human') || i.kind === 'answers' ? n : at), -1);
  const answer = group.map((g) => g.item.kind).lastIndexOf('text');
  // Un média refait pendant le tour ne se montre qu'une fois, à sa dernière version.
  const made = new Set<string>();
  const last = new Map<Item, string[]>();
  for (const { item } of [...group].reverse()) {
    if (item.kind !== 'images') continue;
    last.set(item, item.files.filter((f) => !made.has(f)));
    item.files.forEach((f) => made.add(f));
  }
  const cited = new Map<string, MediaFile>();
  const view = ({ item, i }: { item: Item; i: number }) => {
    if (item.kind === 'images') return madeView(last.get(item)!);
    const plan = item.kind === 'plan' ? { open: opts.planOpen && i === lastPlan && lastPlan > lastHuman, revising: opts.revising } : null;
    return itemView(item, plan, cited);
  };
  const shown = group.filter((g, n) => n === answer || kept(g.item));
  const steps = group.filter((g, n) => n !== answer && !kept(g.item));
  const first = group[0].i;
  const live = opts.live && group[group.length - 1].i >= items.length - 1;
  const folded = steps.length
    ? `<details class="ai-steps" data-steps="${first}" ${opts.openSteps.has(first) ? 'open' : ''}>
        <summary>${icon('right', 12)}<span>${esc(stepsSummary(steps.map((g) => g.item), live))}</span></summary>
        <div class="steps-body">${steps.map(view).join('')}</div>
      </details>`
    : '';
  return `<div class="msg iris turn">${avatar(`iris:${first}`)}<div class="turn-body">${folded}${shown.map(view).join('')}${citedView(cited, made)}</div></div>`;
}

/** Iris à gauche de chacun de ses tours, figée ; la clé la garde d'un rendu à l'autre (voir repaint). */
const avatar = (key: string) => `<nakiros-iris class="msg-iris" bare still data-cm-key="${key}" aria-hidden="true"></nakiros-iris>`;

/** Le fil : messages de l'utilisateur à droite, ceux d'Iris à gauche avec elle en vignette. */
export function itemsView(items: Item[], opts: Opts) {
  const lastQuestions = items.map((i) => i.kind).lastIndexOf('questions');
  const out: string[] = [];
  let group: { item: Item; i: number }[] = [];
  const close = () => {
    if (group.length) out.push(turnView(group, items, opts));
    group = [];
  };
  items.forEach((item, i) => {
    if (item.kind === 'questions' && opts.hideLastQuestions && i === lastQuestions) return;
    if (claudeSide(item)) {
      group.push({ item, i });
    } else {
      close();
      out.push(itemView(item, null));
    }
  });
  close();
  return out.join('');
}

/** La réponse en cours : Iris réfléchit, puis son texte s'écrit à côté d'elle. */
export const liveBody = (text: string) =>
  text ? withMedia(md(text)) : '<p class="thinking">Iris réfléchit<span>.</span><span>.</span><span>.</span></p>';
export const liveView = (text: string) =>
  `<div class="msg iris turn live"><nakiros-iris class="msg-iris" bare state="${text ? 'awake' : 'thinking'}" aria-hidden="true"></nakiros-iris><div class="turn-body" id="chat-live-body">${liveBody(text)}</div></div>`;

function permissionCard(r: PermissionRequest, s: CardState) {
  const head = `<p class="req-title">${icon('shieldQuestion', 15)} Iris demande à utiliser <strong>${esc(r.tool)}</strong></p>
    ${r.description ? `<p class="req-desc">${esc(r.description)}</p>` : ''}
    ${r.warning ? `<p class="req-warn">${icon('alert', 13)} ${esc(r.warning)}</p>` : ''}
    ${r.target ? `<pre class="req-target">${esc(r.target)}</pre>` : ''}
    ${r.detail ? `<pre class="req-detail">${esc(r.detail)}</pre>` : ''}`;
  if (s.always !== null) {
    return `<div class="card req perm" data-req="${esc(r.requestId)}">${head}
      <p class="req-label">Autoriser toujours ce qui correspond à :</p>
      <input class="req-input mono" data-req-always value="${esc(s.always)}" aria-label="Ce que l’accord couvre" />
      <p class="req-hint">* remplace n’importe quel texte : « npm run * » couvre toutes les commandes npm run. Tu peux retirer l’accord dans Réglages › Iris.</p>
      <div class="req-actions"><button type="button" class="ghost small" data-req-act="back">Retour</button>
      <button type="button" class="primary small" data-req-act="always" ${s.always.trim() ? '' : 'disabled'}>Autoriser toujours</button></div>
    </div>`;
  }
  return `<div class="card req perm" data-req="${esc(r.requestId)}">${head}
    <input class="req-input" data-req-note value="${esc(s.note)}" placeholder="Ou dis à Iris quoi faire à la place (facultatif)" />
    <div class="req-actions">
      <button type="button" class="ghost small" data-req-act="deny">Refuser</button>
      ${r.edit ? '<button type="button" class="ghost small" data-req-act="switch">Le laisser modifier directement</button>' : ''}
      ${r.auto ? '<button type="button" class="ghost small" data-req-act="switch-auto" title="Autorise, et la suite de la conversation avance sans demander">Passer en Auto</button>' : ''}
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
    <div class="req-row"><p class="req-label">${icon('question', 13)} Iris te pose une question ${q.header ? `<span class="q-header">${esc(q.header)}</span>` : ''}</p>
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
