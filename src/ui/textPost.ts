import { listen } from '@tauri-apps/api/event';
import { open as chooseFiles } from '@tauri-apps/plugin-dialog';
import { api, type Draft } from './api';
import { attachChat, detachChat, suspendAtelier } from './atelier';
import { $, paint, painted } from './atelierState';
import { carouselApi } from './carouselApi';
import { creatingIn, forgetCarousel, openCarouselOf } from './carouselState';
import { setChatContext } from './chat';
import { chat, hooks as chatHooks, type ChatEvent } from './chatState';
import { draftList } from './drafts';
import { beforeFormatChange } from './formatSwitch';
import { addFiles, EXTENSIONS, onMediaDropped, refreshWaiting } from './media';
import { makesVideos } from './kinds';
import { netName } from './posts';
import { app, currentProject, toast } from './state';
import { shortDay } from './format';
import { textPublishTab } from './publishTab';
import { addTwin, alsoValidated, sendToPhone } from './twins';
import { checks, checksHint, pickItems, preview, textBar, textEmptyChat, textPubHead, textTab, textTabs, textWork } from './textPostView';

/**
 * L'éditeur d'un post texte, dans l'Atelier : sa conversation avec Claude (contexte « <projet>/post/<id> »),
 * l'aperçu comme sur le réseau avec ses vérifications, le texte retouchable à la main (enregistré tout seul)
 * et son image, facultative (un visuel de la médiathèque, ou un fichier importé ou glissé sur l'app).
 */

const T = {
  mounted: '',
  /** Texte retouché pas encore enregistré. */
  buffer: null as string | null,
  more: false,
  confirmRemove: false,
  tab: 'text' as 'text' | 'pub',
  /** Le choix de l'image est ouvert, et sa recherche. */
  picking: false,
  filter: '',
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
    chat.context === context ? '' : '<p class="chat-elsewhere">Iris répond dans une autre conversation : celle de ce post s’ouvrira à la fin de sa réponse.</p>',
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
    Object.assign(T, { mounted: key, buffer: null, more: false, confirmRemove: false, tab: d.body.trim() ? T.tab : 'text', picking: false, filter: '' });
    document.body.classList.add('atelier-open');
    attachChat();
  }
  void ensureChat(d);
  const text = T.buffer ?? d.body;
  paint($('#tp-bar'), textBar(p, d, T.confirmRemove));
  paintPreview(d, text);
  const side = $('#tp-side');
  if (!typing(side)) paint(side, `${T.picking && T.tab === 'text' ? '' : textTabs(T.tab)}${T.tab === 'pub' ? `${textPubHead(d)}${textPublishTab(p, d, text, makesVideos(p.formats))}` : textTab(p, d, text, T.picking, T.filter)}`);
  else if (T.buffer === null) {
    // Claude a réécrit le post pendant que le champ avait la main : le nouveau texte s'y met.
    const area = side!.querySelector<HTMLTextAreaElement>('[data-tp-text]');
    if (area && area.value !== d.body && document.activeElement !== area) area.value = d.body;
  }
}

function paintPreview(d: Draft, text: string) {
  const p = currentProject();
  if (p) paint($('#tp-preview'), `<div class="tp-preview">${preview(p, d, text, T.more)}${checksHint(checks(d.channel, text, d))}</div>`);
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

/** L'image du post : un visuel de la médiathèque, `@medias/…`, ou null pour la retirer. */
async function setImage(d: Draft, image: string | null) {
  try {
    if (T.buffer !== null) await persist(d);
    await api.postImage(d.gameId, d.id, image);
    T.picking = false;
    toast(image ? 'Image ajoutée au post' : 'Image retirée');
    await hooks.refresh();
  } catch (e) {
    fail(e);
  }
}

const isImage = (file: string) => EXTENSIONS.includes(file.split('.').pop()?.toLowerCase() ?? '');

/** Un fichier du Mac : il entre dans la médiathèque du projet, puis devient l'image du post. */
async function importImage(d: Draft) {
  const chosen = await chooseFiles({ multiple: false, title: 'Image du post', filters: [{ name: 'Images', extensions: EXTENSIONS }] });
  const path = Array.isArray(chosen) ? chosen[0] : chosen;
  if (!path) return;
  const files = await addFiles(d.gameId, [path]);
  const file = files.find(isImage);
  if (file) await setImage(d, file);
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
  const tab = t.closest<HTMLElement>('[data-tp-tab]')?.dataset.tpTab;
  if (tab === 'text' || tab === 'pub') {
    if (T.buffer !== null) await persist(d);
    T.tab = tab;
    return renderTextPost();
  }
  if (t.closest('[data-tp-slot-free]')) return void setting(d, 'slot', '');
  const twin = t.closest<HTMLElement>('[data-twin-add]')?.dataset.twinAdd;
  const phone = t.closest<HTMLButtonElement>('[data-phone-send]');
  if ((twin || phone || t.closest('[data-open-post]')) && T.buffer !== null) await persist(d);
  if (twin) return void addTwin(d, twin, () => hooks.refresh());
  if (phone) return void sendToPhone(d, phone, () => hooks.refresh());
  if (t.closest('[data-tp-pick]')) {
    T.picking = T.tab !== 'text' || !T.picking;
    T.tab = 'text';
    if (T.picking) refreshWaiting(d.gameId);
    return renderTextPost();
  }
  const use = t.closest<HTMLElement>('[data-tp-use]')?.dataset.tpUse;
  if (use) return void setImage(d, use);
  if (t.closest('[data-tp-noimage]')) return void setImage(d, null);
  if (t.closest('[data-tp-import]')) return void importImage(d).catch(fail);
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

/** « Valider » à une date précise, depuis le menu de la barre. */
async function validateAt(d: Draft, at: string) {
  try {
    if (T.buffer !== null) await persist(d);
    await api.draftStatus(d.gameId, d.id, 'ready', at, null);
    const [day, time] = at.split('T');
    toast((d.auto ? `Validé : Iris le publie sur ${netName(d.channel)} le ${shortDay(day)} à ${time}` : `Validé : à publier le ${shortDay(day)} à ${time}`) + alsoValidated(d));
    await hooks.refresh();
  } catch (e) {
    fail(e);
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
  // Échap referme la médiathèque posée sur le panneau, comme « Retour ».
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || !T.picking || !textShown() || (ev.target as HTMLElement).closest?.('textarea, input:not([type="search"])')) return;
    T.picking = false;
    renderTextPost();
  });
  const root = $('#view-atelier')!;
  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLTextAreaElement;
    const d = openDraft();
    if (d && t.matches('.tp-work [data-tp-text]')) typed(d, t.value);
    const p = currentProject();
    if (d && p && t.matches('.tp-work [data-tp-filter]')) {
      T.filter = t.value;
      const grid = $('#tp-pick-grid');
      if (grid) grid.innerHTML = pickItems(p, d, T.filter);
    }
  });
  // Changer de format : le texte en cours de frappe s'enregistre d'abord.
  beforeFormatChange(async () => {
    const d = openDraft();
    if (d && T.buffer !== null) {
      window.clearTimeout(saveTimer);
      await persist(d);
    }
  });
  // Une image glissée sur l'app pendant que le post est ouvert devient son image.
  onMediaDropped((project, files) => {
    const d = openDraft();
    const file = files.find(isImage);
    if (d && d.gameId === project && d.status !== 'done' && file) void setImage(d, file);
  });
  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLInputElement;
    const field = t.dataset.tpSet as 'title' | 'channel' | 'slot' | undefined;
    const d = openDraft();
    if (d && field && t.closest('.tp-work')) void setting(d, field, t.value);
  });
  root.addEventListener('submit', (ev) => {
    const form = ev.target as HTMLFormElement;
    const d = openDraft();
    if (!d || !form.matches('.tp-work [data-tp-validate-at]')) return;
    ev.preventDefault();
    const at = (form.elements.namedItem('at') as HTMLInputElement).value;
    if (at) void validateAt(d, at);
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
