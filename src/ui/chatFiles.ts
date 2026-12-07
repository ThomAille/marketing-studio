import { invoke } from '@tauri-apps/api/core';
import { open as chooseFiles } from '@tauri-apps/plugin-dialog';
import { chat } from './chatState';

/** Fichiers joints au prochain message de l'assistant : au trombone, ou déposés sur sa page. */

const MAX = 10;
let refresh: (error?: string) => void = () => {};

/** Ce que le chat redessine quand la liste change (et l'erreur à montrer). */
export const onAttached = (f: typeof refresh) => (refresh = f);

/** Copie les fichiers dans data/chat/files tout de suite, pour en montrer les vignettes. */
export async function attachToChat(paths: string[]) {
  if (!paths.length) return;
  try {
    const copies = await invoke<string[]>('chat_attach', { context: chat.context, paths });
    chat.files = [...chat.files, ...copies.filter((c) => !chat.files.includes(c))].slice(0, MAX);
    refresh();
  } catch (e) {
    refresh(String(e));
  }
}

export const pickChatFiles = () =>
  chooseFiles({ multiple: true, title: 'Joindre des fichiers à la conversation' }).then((p) => (p ? attachToChat(p) : undefined));

export function removeChatFile(path: string) {
  chat.files = chat.files.filter((f) => f !== path);
  refresh();
}

/** La page de l'assistant est ouverte : un dépôt de fichiers va dans la conversation. */
export const chatDropHint = (on: boolean) => document.querySelector('#chat-form')?.classList.toggle('dropping', on);
