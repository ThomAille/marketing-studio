import { listen } from '@tauri-apps/api/event';
import { api, type Draft } from './api';
import { attachChat, detachChat, suspendAtelier } from './atelier';
import { $, paint, painted } from './atelierState';
import { carouselApi } from './carouselApi';
import { creatingIn, forgetCarousel, openCarouselOf } from './carouselState';
import { setChatContext } from './chat';
import { chat, hooks as chatHooks, type ChatEvent } from './chatState';
import { draftList } from './drafts';
import { makesVideos } from './kinds';
import { netName } from './posts';
import { app, currentProject, toast } from './state';
import { checks, checksView, preview, textBar, textEmptyChat, textSide, textWork } from './textPostView';

/**
 * L'éditeur d'un post texte, dans l'Atelier : sa conversation avec Claude (contexte « <projet>/post/<id> »),
 * l'aperçu comme sur le réseau avec ses vérifications, et le texte retouchable à la main (enregistré tout seul).
 */

const T = {
  mounted: '',
  /** Texte retouché pas encore enregistré. */
  buffer: null as string | null,
  more: false,
  confirmRemove: false,
};
const hooks = { refresh: async () => {}, rerender: () => {} };
const fail = (e: unknown) => toast(String(e), 'error');

const contextOf = (d: Draft) => `${d.gameId}/post/${d.id}`;

/** Le post texte ouvert dans l'Atelier du projet affiché. */
function openDraft(): Draft | null {
  const p = currentProject();
  if (!p || app.route.view !== 'project' || app.route.page !== 'atelier' || creatingIn(p.id)) return null;
  const id = openCarouselOf(p.id);
  const d = id ? draftList().find((x) => x.gameId === p.id && x.id === id) : undefined;
  return d?.format === 'text' ? d : null;
}

export const textShown = () => !!openDraft();

function unmount() {
  if (!T.mounted) return;
  T.mounted = '';
  T.buffer = null;
  detachChat();
  document.body.classList.remove('atelier-open');
}

/** Changement de page : le chat retourne à l'assistant. */
export function textRouteChanged() {
  if (!textShown()) unmount();
}

async function ensureChat(d: Draft) {
  const context = contextOf(d);
  if (chat.context !== context) await setChatContext(context);
  paint(
    $('#atelier-chat-note'),
    chat.context === context ? '' : '<p class="chat-elsewhere">Claude répond dans une autre conversation : celle de ce post s’ouvrira à la fin de sa réponse.</p>',
  );
}

const typing = (el: HTMLElement | null) => {
  const a = document.activeElement as HTMLElement | null;
  return !!el && !!a && el.contains(a) && a.matches('input, textarea');
};

/** Page de l'Atelier quand un post texte y est ouvert (appelée à chaque rendu de l'app). */
export function renderTextPost() {
  const root = $('#view-atelier');
  const p = currentProject();
  const d = openDraft();
  if (!root || !p || !d) return;
  const key = `${p.id}/${d.id}`;
  if (T.mounted !== key) {
    suspendAtelier();
    painted.delete(root);
    root.innerHTML = textWork(p);
    Object.assign(T, { mounted: key, buffer: null, more: false, confirmRemove: false });
    document.body.classList.add('atelier-open');
    attachChat();
  }
  void ensureChat(d);
  const text = T.buffer ?? d.body;
  paint($('#tp-bar'), textBar(p, d, T.confirmRemove));
  paintPreview(d, text);
  const side = $('#tp-side');
  if (!typing(side)) paint(side, textSide(p, d, text, makesVideos(p.formats)));
  else if (T.buffer === null) {
    // Claude a réécrit le post pendant que le champ avait la main : le nouveau texte s'y met.
    const area = side!.querySelector<HTMLTextAreaElement>('[data-tp-text]');
    if (area && area.value !== d.body && document.activeElement !== area) area.value = d.body;
  }
}

function paintPreview(d: Draft, text: string) {
  const p = currentProject();
  if (p) paint($('#tp-preview'), `<div class="tp-preview">${preview(p, d, text, T.more)}${checksView(checks(d.channel, text))}</div>`);
}

// ---------------------------------------------------------------- retouches

let saveTimer = 0;

function typed(d: Draft, value: string) {
  T.buffer = value;
  paintPreview(d, value);
  const counter = $('#tp-side')?.querySelector('.counter');
  if (counter) {
    const max = Number(counter.textContent?.split('/')[1] ?? 0);
    counter.textContent = `${[...value].length}/${max}`;
    counter.classList.toggle('over', [...value].length > max);
  }
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void persist(d), 800);
}

async function persist(d: Draft) {
  const text = T.buffer;
  if (text === null) return;
  try {
    await api.draftSave(d.gameId, d.id, d.title, text, null);
    if (T.buffer === text) T.buffer = null;
    await hooks.refresh();
  } catch (e) {
    fail(e);
  }
}

async function setting(d: Draft, field: 'title' | 'channel' | 'slot', value: string) {
  try {
    if (T.buffer !== null) await persist(d);
    await carouselApi.settings(d.gameId, d.id, { [field]: value });
    await hooks.refresh();
  } catch (e) {
    fail(e);
    renderTextPost();
  }
}

// ---------------------------------------------------------------- événements

async function onClick(t: HTMLElement) {
  const d = openDraft();
  if (!d || !t.closest('.tp-work')) return;
  if (!t.closest('[data-tp-remove]') && T.confirmRemove) {
    T.confirmRemove = false;
    renderTextPost();
  }
  if (t.closest('[data-tp-back]')) {
    if (T.buffer !== null) await persist(d);
    forgetCarousel(d.gameId);
    return hooks.rerender();
  }
  if (t.closest('[data-tp-more]')) {
    T.more = !T.more;
    return paintPreview(d, T.buffer ?? d.body);
  }
  if (t.closest('[data-tp-remove]')) {
    if (!T.confirmRemove) {
      T.confirmRemove = true;
      return renderTextPost();
    }
    try {
      await api.draftDelete(d.gameId, d.id);
      toast(`« ${d.title} » est à la corbeille`);
      forgetCarousel(d.gameId);
      await hooks.refresh();
    } catch (e) {
      fail(e);
    }
    return;
  }
  if (t.closest('[data-tp-done]')) {
    try {
      await api.draftStatus(d.gameId, d.id, 'done', null, null);
      toast(`« ${d.title} » est publié sur ${netName(d.channel)}`);
      await hooks.refresh();
    } catch (e) {
      fail(e);
    }
  }
}

export async function initTextPost(refresh: () => Promise<void>, rerender: () => void) {
  hooks.refresh = refresh;
  hooks.rerender = rerender;
  const before = chatHooks.emptyView;
  chatHooks.emptyView = (context) => {
    const d = openDraft();
    return d && context === contextOf(d) ? textEmptyChat(d) : (before?.(context) ?? null);
  };
  document.addEventListener('click', (ev) => void onClick(ev.target as HTMLElement));
  const root = $('#view-atelier')!;
  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLTextAreaElement;
    const d = openDraft();
    if (d && t.matches('.tp-work [data-tp-text]')) typed(d, t.value);
  });
  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLInputElement;
    const field = t.dataset.tpSet as 'title' | 'channel' | 'slot' | undefined;
    const d = openDraft();
    if (d && field && t.closest('.tp-work')) void setting(d, field, t.value);
  });
  root.addEventListener('focusout', (ev) => {
    const d = openDraft();
    if (d && (ev.target as HTMLElement).matches('[data-tp-text]') && T.buffer !== null) {
      window.clearTimeout(saveTimer);
      void persist(d);
    }
  });
  let toolTimer = 0;
  await listen<ChatEvent>('chat-event', (ev) => {
    const d = openDraft();
    if (!d || !T.mounted) return;
    const e = ev.payload;
    if (e.kind === 'done' || e.kind === 'error') {
      if (chat.context === contextOf(d)) void hooks.refresh();
      else window.setTimeout(() => void ensureChat(d), 50);
    } else if (e.kind === 'item' && e.item.kind === 'tool' && chat.context === contextOf(d)) {
      // Claude vient d'écrire : l'aperçu suit sans attendre la fin de sa réponse.
      window.clearTimeout(toolTimer);
      toolTimer = window.setTimeout(() => void hooks.refresh(), 400);
    }
  });
}
