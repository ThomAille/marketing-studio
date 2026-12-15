import { invoke } from '@tauri-apps/api/core';
import { chat, hooks, ui } from './chatState';

/**
 * Plusieurs conversations par projet dans l'assistant. La première garde l'id du projet pour nom,
 * les suivantes s'appellent « projet#id » (voir src-tauri/src/engine/chat/threads.rs).
 */

export type Conversation = { context: string; title: string; updated: string | null };

/** Le projet d'une conversation de l'assistant : « studio », un projet, ou celui de « projet#id ». */
export const projectOf = (context: string) => context.split('#')[0];

/** Une conversation de l'assistant, pas celle d'un contenu (« projet/… »). */
const isAssistant = (context: string) => !context.includes('/');

const listOf = (project: string) => invoke<Conversation[]>('chat_conversations', { project }).catch(() => [] as Conversation[]);

/** Les conversations du projet ouvert, et celles des autres projets pour le menu latéral. */
export async function loadConversations() {
  const ids = ['studio', ...hooks.projects().map((p) => p.id)];
  const lists = await Promise.all(ids.map(listOf));
  chat.everywhere = Object.fromEntries(ids.map((id, i) => [id, lists[i]]));
  if (isAssistant(chat.context)) chat.conversations = chat.everywhere[projectOf(chat.context)] ?? (await listOf(projectOf(chat.context)));
}

const newContext = (project: string) => invoke<string>('chat_new', { project });

/** Une conversation vierge pour ce projet : celle ouverte si elle n'a pas commencé, sinon une nouvelle. */
export async function freshContext(project: string) {
  if (projectOf(chat.context) === project && isAssistant(chat.context) && !chat.items.length && !chat.busy) return chat.context;
  return newContext(project);
}

/** Ouvrir un projet : sa conversation la plus récente, ou une nouvelle s'il n'en a pas. */
async function latestOf(project: string) {
  return (await listOf(project))[0]?.context ?? newContext(project);
}

async function remove(context: string, open: (context: string) => Promise<void>) {
  ui.deleting = null;
  try {
    await invoke('chat_delete', { context });
  } catch (e) {
    chat.items.push({ kind: 'notice', text: String(e), error: true });
    return hooks.changed();
  }
  const project = projectOf(context);
  if (context === chat.context) await open(await latestOf(project));
  await loadConversations();
  hooks.changed();
}

/** Clics du menu des conversations ; `open` change la conversation ouverte. */
export function initConversations(open: (context: string) => Promise<void>) {
  document.addEventListener('click', async (ev) => {
    const t = ev.target as HTMLElement;
    const project = t.closest<HTMLElement>('[data-chat-project]')?.dataset.chatProject;
    if (project) {
      if (projectOf(chat.context) !== project || !isAssistant(chat.context)) await open(await latestOf(project));
      return;
    }
    const fresh = t.closest<HTMLElement>('[data-chat-new]');
    if (fresh) return void open(await freshContext(fresh.dataset.chatNew || projectOf(chat.context)));
    const ask = t.closest<HTMLElement>('[data-chat-delete]')?.dataset.chatDelete;
    if (ask !== undefined) {
      ui.deleting = ask || null;
      return hooks.changed();
    }
    const confirmed = t.closest<HTMLElement>('[data-chat-delete-confirm]')?.dataset.chatDeleteConfirm;
    if (confirmed) return void remove(confirmed, open);
  });
}
