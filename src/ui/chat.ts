import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { openUrl } from '@tauri-apps/plugin-opener';
import type { Project, Skill } from './api';
import { composerNote, matchingSkills, menuView, toolsBar } from './chatComposer';
import { onAttached, pickChatFiles, removeChatFile } from './chatFiles';
import { forgetMedia, initChatMedia, refreshMedia, repaint, resolveMedia } from './chatMedia';
import { emptyChat } from './chatSide';
import { cardOf, cards, chat, hooks, onCardInput, ui, type Agreement, type ChatEvent, type Status, type Store } from './chatState';
import { initConversations, loadConversations, projectOf } from './chatThreads';
import { answerOf, fileChip, itemsView, liveBody, liveView, modeOf, requestView, type Mode } from './chatView';
import { dateAgo, esc } from './format';
import { icon } from './icons';
import { initIris, irisColor, irisTurnDone, syncIris } from './iris';

export { chatSidebar } from './chatSide';

/**
 * L'assistant, comme les discussions de nakiros-app : Claude demande l'accord pour ce que son
 * mode ne laisse pas passer, pose ses questions à choix, propose ses plans ; le mode, le modèle et
 * la méthode se choisissent à côté de l'envoi ; un message écrit pendant la réponse part après.
 */

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const input = () => $<HTMLTextAreaElement>('#chat-input');

const nearBottom = (el: HTMLElement) => el.scrollHeight - el.scrollTop - el.clientHeight < 140;
const scrollDown = () => requestAnimationFrame(() => ($('#chat-log').scrollTop = $('#chat-log').scrollHeight));

function renderItems() {
  const el = $('#chat-items');
  if (!chat.items.length && !chat.busy) {
    el.innerHTML = hooks.emptyView(chat.context) ?? emptyChat(hooks.projects().find((p) => p.id === projectOf(chat.context)));
    return;
  }
  const view = itemsView(chat.items, {
    planOpen: !chat.busy && chat.requests.length === 0,
    revising: ui.revising,
    hideLastQuestions: chat.requests.some((r) => r.kind === 'question'),
    openSteps: ui.openSteps,
    live: chat.busy,
  });
  repaint(el, view);
  paintAvatars(el);
  void resolveMedia(mediaChanged);
}

/** Iris aux couleurs du projet de la conversation, jusque dans ses messages (les vignettes gardées d'un rendu aussi). */
function paintAvatars(el: Element) {
  const color = irisColor();
  for (const n of el.querySelectorAll('nakiros-iris.msg-iris')) if (n.getAttribute('color') !== color) n.setAttribute('color', color);
}

/** Change la hauteur du fil sans perdre sa fin de vue. */
function keepDown(change: () => void) {
  const stick = nearBottom($('#chat-log'));
  change();
  if (stick) scrollDown();
}
const mediaChanged = () => keepDown(renderItems);

/** Iris reste la même pendant la réponse : seul son texte change, pour que son animation continue. */
function renderLive() {
  const el = $('#chat-live');
  if (!chat.busy || (!chat.streaming && chat.requests.length)) return void (el.innerHTML = '');
  const body = el.querySelector('#chat-live-body');
  if (!body) {
    el.innerHTML = liveView(chat.streaming);
    return paintAvatars(el);
  }
  body.innerHTML = liveBody(chat.streaming);
  el.querySelector('nakiros-iris')?.setAttribute('state', chat.streaming ? 'awake' : 'thinking');
}

function renderRequests() {
  const queued = chat.queue
    .map(
      (q) =>
        `<div class="msg human queued"><div class="bubble">${q.files.length ? `<div class="file-chips">${q.files.map((f) => fileChip(f, false)).join('')}</div>` : ''}${esc(q.text)}<span class="queued-tag">partira à la fin de la réponse</span></div></div>`,
    )
    .join('');
  $('#chat-requests').innerHTML = chat.requests.map((r) => requestView(r, cardOf(r))).join('') + queued;
}

function renderComposer() {
  $('#chat-tools').innerHTML = toolsBar();
  $('#chat-skill-chip').innerHTML = chat.skill
    ? `<span class="skill-chip">${icon('slash', 12)} ${esc(chat.skill)}<button type="button" class="ghost" data-skill-clear aria-label="Retirer la méthode">${icon('x', 12)}</button></span>`
    : '';
  $('#chat-files').innerHTML = chat.files.map((f) => fileChip(f, true)).join('');
  const m = $('#chat-menu');
  m.hidden = !ui.menu;
  m.innerHTML = ui.menu ? menuView(ui.menu, chat) : '';
  $('#chat-stop').hidden = !chat.busy;
  const hint = $('#chat-hint');
  if (chat.requests.length) hint.textContent = 'Iris attend ta réponse ci-dessus.';
  else if (chat.busy) hint.textContent = 'Ton message partira à la fin de la réponse · ■ arrête Iris';
  else hint.innerHTML = composerNote(chat.mode, chat.model, chat.effort);
}

function render() {
  const stick = nearBottom($('#chat-log'));
  renderItems();
  renderLive();
  renderRequests();
  renderComposer();
  const project = hooks.projects().find((p) => p.id === projectOf(chat.context));
  const conv = chat.conversations.find((c) => c.context === chat.context);
  $('#chat-title').textContent = conv?.title ?? (chat.items.length ? 'Conversation' : 'Nouvelle conversation');
  $('#chat-sub').innerHTML = `<span class="project-dot" style="--project:${esc(project?.color ?? 'var(--iris)')}"></span>${esc(project ? project.name : 'Tout le studio')}${conv?.updated ? ` · ${esc(dateAgo(conv.updated))}` : ''}`;
  syncIris();
  if (stick || chat.busy) scrollDown();
  hooks.rendered();
}

async function loadHistory() {
  try {
    const store = await invoke<Store>('chat_history', { context: chat.context });
    chat.items = store.items ?? [];
    chat.mode = store.mode ?? 'editAuto';
    chat.model = store.model;
    chat.effort = store.effort;
  } catch {
    chat.items = [];
  }
  ui.revising = null;
  ui.openSteps.clear();
  ui.deleting = null;
  await loadConversations();
}

async function loadAgreements() {
  try {
    chat.agreements = await invoke<Agreement[]>('chat_agreements');
  } catch {
    chat.agreements = [];
  }
}

const notice = (text: string, error = false) => chat.items.push({ kind: 'notice', text, error });

async function send(text: string, skill: string | null = null, files: string[] = []) {
  text = text.trim();
  const typed = /^\/([\w.:-]+)(?:\s+([\s\S]*))?$/.exec(text);
  if (!skill && typed && chat.skills.some((k) => k.name === typed[1])) {
    skill = typed[1];
    text = (typed[2] ?? '').trim();
  }
  if (!text && skill) text = `Lance la méthode ${skill}.`;
  if (!text && !files.length) return;
  if (chat.busy) {
    chat.queue.push({ text, skill, files });
    renderRequests();
    scrollDown();
    return;
  }
  ui.revising = null;
  chat.items.push({ kind: 'text', author: 'human', text, at: new Date().toISOString(), skill, files });
  chat.busy = true;
  chat.streaming = '';
  hooks.changed();
  render();
  scrollDown();
  try {
    await invoke('chat_send', { text, context: chat.context, skill, files });
    void loadConversations().then(hooks.changed);
  } catch (e) {
    notice(String(e), true);
    chat.busy = false;
    hooks.changed();
    render();
  }
}

function finishTurn(edited: boolean) {
  chat.busy = false;
  chat.streaming = '';
  chat.requests = [];
  cards.clear();
  if (edited) {
    notice('✓ Configuration mise à jour : les changements sont visibles dans l’app.');
    hooks.edited();
  }
  void Promise.all([loadAgreements(), loadConversations()]).then(hooks.changed);
  render();
  void refreshMedia(mediaChanged);
  hooks.changed();
  const next = chat.queue.shift();
  if (next) void send(next.text, next.skill, next.files);
}

async function answer(requestId: string, payload: Record<string, unknown>) {
  try {
    await invoke('chat_answer', { answer: { requestId, ...payload } });
    chat.requests = chat.requests.filter((r) => r.requestId !== requestId);
    cards.delete(requestId);
  } catch (e) {
    notice(String(e), true);
  }
  render();
  hooks.changed();
}

const permission = (requestId: string, allowed: boolean, extra: Record<string, unknown> = {}) =>
  answer(requestId, { kind: 'permission', allowed, note: null, always: null, switchMode: null, ...extra });

async function setMode(mode: Mode) {
  try {
    await invoke('chat_set_mode', { context: chat.context, mode });
    chat.mode = mode;
  } catch (e) {
    notice(String(e), true);
    renderItems();
  }
  ui.menu = null;
  renderComposer();
}

async function setChoice(model: string | null, effort: string | null) {
  try {
    await invoke('chat_set_choice', { context: chat.context, model, effort });
    chat.model = model;
    chat.effort = effort;
  } catch (e) {
    notice(String(e), true);
    renderItems();
  }
  renderComposer();
}

function pickSkill(name: string) {
  chat.skill = name;
  const el = input();
  el.value = el.value.replace(/^\/[\w.:-]*\s*/, '');
  ui.menu = null;
  renderComposer();
  el.focus();
}

/** Change de projet (et de conversation). */
export async function setChatContext(context: string) {
  if (chat.busy || context === chat.context) return;
  chat.context = context;
  // La conversation d'un contenu (« projet/… ») ne devient pas celle de l'assistant.
  if (!context.includes('/')) localStorage.setItem('chat-context', context);
  await loadHistory();
  hooks.changed();
  render();
}

/** Efface une conversation (« Effacer et repartir » de Créer avec Iris). */
export const resetChat = (context: string) =>
  invoke('chat_reset', { context }).then(async () => void (chat.context === context && (await loadHistory(), hooks.changed(), render())));

/** Choisit la méthode OpenClaudia lancée avec le prochain message. */
export function setChatSkill(name: string) {
  if (!chat.skills.some((k) => k.name === name)) return;
  chat.skill = name;
  renderComposer();
}

const autoGrow = (el: HTMLTextAreaElement) => {
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
};

function onLogClick(ev: MouseEvent) {
  const t = ev.target as HTMLElement;
  const suggestion = t.closest<HTMLElement>('[data-suggest]');
  if (suggestion) return void send(suggestion.dataset.suggest ?? '');
  const link = t.closest('a[href]')?.getAttribute('href');
  // Un lien s'ouvre dans le navigateur, jamais à la place de l'app.
  if (link) ev.preventDefault();
  if (link) return void (/^https?:/.test(link) && openUrl(link));
  const card = t.closest<HTMLElement>('[data-req]');
  const r = card && chat.requests.find((x) => x.requestId === card.dataset.req);
  if (r && r.kind === 'permission') {
    const s = cardOf(r);
    const act = t.closest<HTMLElement>('[data-req-act]')?.dataset.reqAct;
    if (act === 'allow') void permission(r.requestId, true);
    else if (act === 'deny') void permission(r.requestId, false, { note: s.note.trim() || null });
    else if (act === 'switch') void permission(r.requestId, true, { switchMode: 'editAuto' });
    else if (act === 'switch-auto') void permission(r.requestId, true, { switchMode: 'auto' });
    else if (act === 'always' && s.always?.trim()) void permission(r.requestId, true, { always: s.always.trim() });
    else if (act === 'ask-always' || act === 'back') {
      s.always = act === 'back' ? null : r.suggestion;
      renderRequests();
      $<HTMLInputElement>(`[data-req="${CSS.escape(r.requestId)}"] [data-req-always]`)?.focus();
    }
    return;
  }
  if (r && r.kind === 'question') {
    const s = cardOf(r);
    const q = r.questions[s.step];
    const c = s.choices[s.step];
    const pick = t.closest<HTMLElement>('[data-q-pick]');
    const act = t.closest<HTMLElement>('[data-q-act]')?.dataset.qAct;
    if (pick) {
      const label = q.options[Number(pick.dataset.qPick)].label;
      if (q.multiSelect) c.picked = c.picked.includes(label) ? c.picked.filter((x) => x !== label) : [...c.picked, label];
      else Object.assign(c, { picked: [label], otherOn: false });
    } else if (t.closest('[data-q-other]')) {
      if (q.multiSelect) c.otherOn = !c.otherOn;
      else Object.assign(c, { picked: [], otherOn: true });
    } else if (act === 'skip') return void answer(r.requestId, { kind: 'question', answers: null });
    else if (act === 'send') return void answer(r.requestId, { kind: 'question', answers: s.choices.map(answerOf) });
    else if (act === 'next' || act === 'prev') s.step += act === 'next' ? 1 : -1;
    else return;
    renderRequests();
    return;
  }
  const plan = t.closest<HTMLElement>('[data-plan]')?.dataset.plan;
  const approve = t.closest<HTMLElement>('[data-plan-approve]')?.dataset.planApprove as Mode | undefined;
  if (approve) {
    void setMode(approve).then(() => send(`J’approuve ton plan, en ${modeOf(approve).label} : mets-le en œuvre.`));
  } else if (plan === 'revise' || plan === 'back') {
    ui.revising = plan === 'revise' ? '' : null;
    renderItems();
    $<HTMLTextAreaElement>('[data-plan-note]')?.focus();
  } else if (plan === 'send' && ui.revising?.trim()) {
    void send(ui.revising);
  }
}

function onComposerKey(ev: KeyboardEvent) {
  if (ev.isComposing) return;
  if (ui.menu?.kind === 'skill') {
    const options = matchingSkills(chat.skills, ui.menu.query);
    if (options.length && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
      ev.preventDefault();
      ui.menu.highlight = (ui.menu.highlight + (ev.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length;
      return renderComposer();
    }
    if (options.length && (ev.key === 'Enter' || ev.key === 'Tab')) {
      ev.preventDefault();
      return pickSkill(options[Math.min(ui.menu.highlight, options.length - 1)].name);
    }
  }
  if (ev.key === 'Escape' && ui.menu) {
    ui.menu = null;
    return renderComposer();
  }
  if (ev.key === 'Enter' && !ev.shiftKey) {
    ev.preventDefault();
    $<HTMLFormElement>('#chat-form').requestSubmit();
  }
}

function onComposerClick(t: HTMLElement) {
  if (t.closest('[data-attach]')) return void pickChatFiles();
  const file = t.closest<HTMLElement>('[data-file-remove]')?.dataset.fileRemove;
  if (file) return removeChatFile(file);
  const open = t.closest<HTMLElement>('[data-menu]')?.dataset.menu;
  if (open) {
    ui.menu = ui.menu?.kind === open ? null : open === 'skill' ? { kind: 'skill', query: '', highlight: 0 } : { kind: open as 'mode' | 'model' };
    renderComposer();
    if (open === 'skill') input().focus();
    return;
  }
  const mode = t.closest<HTMLElement>('[data-set-mode]')?.dataset.setMode;
  if (mode) return void setMode(mode as Mode);
  const model = t.closest<HTMLElement>('[data-set-model]');
  if (model) return void setChoice(model.dataset.setModel || null, chat.effort);
  const effort = t.closest<HTMLElement>('[data-set-effort]');
  if (effort) return void setChoice(chat.model, effort.dataset.setEffort || null);
  const skill = t.closest<HTMLElement>('[data-pick-skill]')?.dataset.pickSkill;
  if (skill) return pickSkill(skill);
  if (t.closest('[data-skill-clear]')) {
    chat.skill = null;
    renderComposer();
  }
}

export async function initChat(edited: () => void, projects: () => Project[], changed: () => void) {
  hooks.projects = projects;
  hooks.changed = changed;
  hooks.edited = edited;
  initIris();
  try {
    chat.skills = await invoke<Skill[]>('skills');
  } catch {
    chat.skills = [];
  }
  const status = await invoke<Status>('chat_status').catch(() => null);
  if (status?.busy && status.context) {
    chat.context = status.context;
    chat.busy = true;
    chat.requests = status.pending;
  }
  await Promise.all([loadHistory(), loadAgreements()]);
  hooks.changed();
  render();
  initConversations(setChatContext);

  await listen<ChatEvent>('chat-event', (ev) => {
    const e = ev.payload;
    if (e.kind === 'delta') {
      const stick = nearBottom($('#chat-log'));
      const first = !chat.streaming;
      chat.streaming += e.text;
      if (first) syncIris();
      renderLive();
      if (stick) scrollDown();
    } else if (e.kind === 'item') {
      if (e.item.kind === 'text' && e.item.author === 'claude') chat.streaming = '';
      if (e.item.kind === 'images') forgetMedia(e.item.files);
      chat.items.push(e.item);
      render();
    } else if (e.kind === 'permission' || e.kind === 'question') {
      if (!chat.requests.some((r) => r.requestId === e.requestId)) chat.requests.push(e);
      render();
      hooks.changed();
    } else if (e.kind === 'mode') {
      chat.mode = e.mode;
      renderComposer();
    } else if (e.kind === 'done') {
      irisTurnDone(e.edited);
      finishTurn(e.edited);
    } else if (e.kind === 'error') {
      notice(e.message, true);
      finishTurn(false);
    }
  });

  document.addEventListener('click', async (ev) => {
    const t = ev.target as HTMLElement;
    const conv = t.closest<HTMLElement>('[data-chat-context]');
    if (conv) return void setChatContext(conv.dataset.chatContext!);
    const remove = t.closest<HTMLElement>('[data-agreement-remove]');
    if (remove) {
      await invoke('chat_agreement_remove', { pattern: remove.dataset.agreementRemove }).catch((e) => notice(String(e), true));
      await loadAgreements();
      return hooks.changed();
    }
    // La note sous la saisie ouvre les mêmes menus (mode, modèle) que la saisie.
    if (t.closest('#chat-hint [data-menu]')) return onComposerClick(t);
    // Un bouton redessiné par le clic n'est plus dans la page : ce n'est pas un clic à côté.
    if (ui.menu && t.isConnected && !t.closest('#chat-form')) {
      ui.menu = null;
      renderComposer();
    }
  });

  const log = $('#chat-log');
  log.addEventListener('click', onLogClick);
  initChatMedia(log, keepDown);
  log.addEventListener('input', (ev) => onCardInput(ev.target as HTMLInputElement));
  // Les volets d'étapes restent ouverts d'un rendu à l'autre (« toggle » ne remonte pas : capture).
  const toggled = (d: HTMLDetailsElement) => ui.openSteps[d.open ? 'add' : 'delete'](Number(d.dataset.steps));
  log.addEventListener('toggle', (ev) => (ev.target as HTMLElement).matches?.('details[data-steps]') && toggled(ev.target as HTMLDetailsElement), true);
  onAttached((error) => {
    if (error) notice(error, true);
    render();
    input().focus();
  });
  log.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement;
    if (ev.key === 'Enter' && t.matches('[data-req-always]')) {
      ev.preventDefault();
      t.closest('[data-req]')?.querySelector<HTMLButtonElement>('[data-req-act="always"]')?.click();
    }
  });

  const form = $<HTMLFormElement>('#chat-form');
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const el = input();
    const skill = chat.skill;
    const files = chat.files;
    if (!el.value.trim() && !skill && !files.length) return;
    const text = el.value;
    el.value = '';
    chat.skill = null;
    chat.files = [];
    ui.menu = null;
    autoGrow(el);
    renderComposer();
    void send(skill ? text : hooks.framed(text), skill, files);
  });
  form.addEventListener('click', (ev) => onComposerClick(ev.target as HTMLElement));
  $('#chat-stop').addEventListener('click', () => void invoke('chat_stop'));
  const el = input();
  el.addEventListener('keydown', onComposerKey);
  el.addEventListener('input', () => {
    autoGrow(el);
    const typing = /^\/([\w.:-]*)$/.exec(el.value);
    if (typing) ui.menu = { kind: 'skill', query: typing[1], highlight: 0 };
    else if (ui.menu?.kind === 'skill' && el.value) ui.menu = null;
    renderComposer();
  });
}

export const focusChat = () => input().focus();

/** Envoie un message dans la conversation ouverte (il attend la fin d'une réponse en cours). */
export const sendChat = (text: string) => send(text);

/** Prépare un message dans la zone de saisie (l'utilisateur relit puis envoie). */
export const prefillChat = (text: string) => {
  hooks.wanted();
  const el = input();
  el.value = text;
  autoGrow(el);
  el.focus();
  el.setSelectionRange(text.length, text.length);
};
