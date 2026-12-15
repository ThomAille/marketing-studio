import { makesVideos } from './kinds';
import { listen } from '@tauri-apps/api/event';
import { atelierApi, type Detail } from './atelierApi';
import { onClipClick } from './atelierClip';
import { autoVoice, onVoiceClick, stopVoice } from './atelierVoice';
import { addNote, pick, save, sendNotes, setPostField, setSceneField, toCalendar } from './atelierEdit';
import { $, A, fail, hooks, paint, painted, projectId } from './atelierState';
import { coverComponent, montageOf, mountPlayer, playerProps } from './atelierPlayer';
import { loadStyles } from './atelierStyle';
import { levelUp, onLevelClick, stageMarks } from './atelierLevels';
import { onStyleChange, onStyleClick, onStyleInput, onStyleKey, onStyleSubmit, ui as styleUi } from './atelierStyleEvents';
import { editing, renderOverlay, seekScreen, wireOverlay } from './atelierStage';
import { coverOnStage, onCoverChange, onCoverClick, onCoverInput } from './atelierCover';
import {
  barView, clock, emptyChat, notesView, pinsView, sideView, transportView, videoMusic, workView, type SideTab,
} from './atelierView';
import { boardView } from './board';
import { draftList } from './drafts';
import { analyse } from './media';
import { prefillChat, setChatContext } from './chat';
import { chat, hooks as chatHooks, type ChatEvent } from './chatState';
import { PILLAR_LABEL, esc } from './format';
import { app, currentProject } from './state';
import { onMusicClick, onMusicSubmit } from './musicPick';
import { onFollowClick } from './atelierFollow';
import { onModelClick, onModelInput } from './atelierModel';

/**
 * L'Atelier d'un projet : la liste de ses vidéos en création, et l'espace de travail d'une vidéo —
 * sa conversation avec Claude (le chat de l'assistant, déplacé ici), l'aperçu joué sans rendu,
 * les commentaires posés sur un moment ou un endroit, et ses scènes, textes et visuels.
 */

// ---------------------------------------------------------------- chargement

async function loadListing() {
  if (!A.project) return;
  try {
    A.listing = await atelierApi.list(A.project);
  } catch (e) {
    fail(e);
  }
  renderAtelier();
}

async function loadDetail() {
  if (!A.project || !A.open) return;
  const id = A.open;
  try {
    const d = await atelierApi.detail(A.project, id);
    if (A.open !== id) return;
    A.detail = d;
  } catch (e) {
    fail(e);
    close();
    return;
  }
  renderAtelier();
  void ensureChat();
  autoVoice();
}

let reloadTimer = 0;

/** Pendant que Claude écrit la vidéo : l'aperçu suit, sans attendre la fin de sa réponse. */
const reloadSoon = () => {
  window.clearTimeout(reloadTimer);
  reloadTimer = window.setTimeout(() => void loadDetail(), 350);
};

function open(id: string) {
  stopVoice();
  A.open = id;
  A.detail = null;
  A.pin = null;
  A.selected = null;
  A.pickFor = null;
  A.sheet = null;
  A.confirmRemove = false;
  A.tab = 'scenes';
  Object.assign(A, { el: null, undo: [], screen: 'hook', only: false });
  if (A.project) localStorage.setItem(`atelier:${A.project}`, id);
  renderAtelier();
  void loadDetail();
}

function close() {
  stopVoice();
  A.open = null;
  A.detail = null;
  if (A.project) localStorage.removeItem(`atelier:${A.project}`);
  unmountWork();
  renderAtelier();
  void loadListing();
}

// ---------------------------------------------------------------- chat déplacé dans l'atelier

const chatPanel = () => $('#view-assistant .assistant-inner') ?? $('#atelier-chat .assistant-inner');

export function attachChat() {
  const panel = chatPanel();
  const slot = $('#atelier-chat');
  if (panel && slot && panel.parentElement !== slot) slot.appendChild(panel);
}

export function detachChat() {
  const panel = chatPanel();
  const home = $('#view-assistant');
  if (panel && home && panel.parentElement !== home) home.appendChild(panel);
}

async function ensureChat() {
  const d = A.detail;
  if (!d) return;
  if (chat.context !== d.context) await setChatContext(d.context);
  paint(
    $('#atelier-chat-note'),
    chat.context === d.context ? '' : '<p class="chat-elsewhere">Iris répond dans une autre conversation : celle de cette vidéo s’ouvrira à la fin de sa réponse.</p>',
  );
}

// ---------------------------------------------------------------- rendu

/** Un carrousel s'ouvre à la place : la vidéo rend la main (elle revient au prochain affichage de l'Atelier). */
export function suspendAtelier() {
  unmountWork();
  Object.assign(A, { project: null, open: null, detail: null });
}

function unmountWork() {
  A.player?.destroy();
  A.player = null;
  A.playerKey = '';
  A.playing = false;
  A.mounted = null;
  detachChat();
  document.body.classList.remove('atelier-open');
}

function fitFrame() {
  const box = $('#atelier-stage-box');
  const frame = $('#atelier-frame');
  if (!box || !frame) return;
  // De la place autour pour le cadre blanc de la scène réglée et son nom (editor-scope.css).
  const h = Math.max(120, Math.min(box.clientHeight - 30, ((box.clientWidth - 16) * 16) / 9));
  frame.style.height = `${h}px`;
  frame.style.width = `${(h * 9) / 16}px`;
}
const resizer = new ResizeObserver(fitFrame);

function renderStage(d: Detail) {
  const pv = d.preview;
  const message = $('#atelier-message');
  // Le montage du projet (montages/) est compilé à part : son erreur prend la place de l'aperçu.
  let montage, error = d.previewError;
  try {
    montage = pv ? montageOf(pv) : null;
  } catch (e) {
    error = String(e);
  }
  if (!pv || !montage) {
    A.player?.destroy();
    A.player = null;
    A.playerKey = '';
    paint(message, `<p>${d.post ? `Aperçu impossible : ${esc(error ?? 'vidéo incomplète')}` : 'L’aperçu apparaîtra ici dès qu’Iris aura écrit la vidéo.'}</p>`);
    paint($('#atelier-transport'), '');
    paint($('#atelier-pins'), '');
    return;
  }
  paint(message, '');
  const props = playerProps(pv);
  // La couverture dessinée du Reel se retouche dans le même lecteur : une seule image.
  const cover = coverOnStage();
  const component = cover ? coverComponent : montage;
  const frames = cover ? 1 : pv.frames;
  const key = JSON.stringify(props) + frames + (cover ? 'couverture' : pv.montage?.signature ?? '');
  const el = $('#atelier-player');
  if (!A.player && el) {
    A.player = mountPlayer(el, props, frames, pv.fps, {
      frame: onFrame,
      state: (playing) => {
        A.playing = playing;
        renderTransport();
        renderOverlay();
      },
      error: (msg) => paint($('#atelier-message'), `<p>Aperçu impossible : ${msg}</p>`),
    }, component);
  } else if (A.player && key !== A.playerKey) {
    A.player.update(props, frames, component);
  }
  A.playerKey = key;
  renderTransport();
  renderPins();
  renderOverlay();
}

function renderTransport() {
  if (A.detail) paint($('#atelier-transport'), transportView(A.detail, A.frame, A.playing));
}

function renderPins() {
  if (!A.detail) return;
  paint($('#atelier-pins'), pinsView(A.detail, A.frame, A.pin));
  $('#atelier-pins')?.classList.toggle('armed', !A.playing);
}

function onFrame(f: number) {
  A.frame = f;
  const d = A.detail;
  if (!d?.preview) return;
  const time = $('#atelier-time');
  if (time) time.textContent = clock(f, d.preview.fps);
  const head = $('#atelier-playhead');
  if (head) head.style.left = `${(f / d.preview.frames) * 100}%`;
  renderPins();
}

function renderSide(d: Detail, p: NonNullable<ReturnType<typeof currentProject>>) {
  paint(
    $('#atelier-side'),
    sideView(p, d, A.tab, {
      selected: A.selected, pickFor: A.pickFor, filter: A.filter, pillars: Object.keys(PILLAR_LABEL), sheet: A.sheet, zone: A.zone, moment: A.moment, all: A.showAll,
      styles: A.styles, naming: styleUi.naming,
      advised: (app.strategyFor === p.id && app.strategy?.content?.pillars.find((x) => x.id === d.post?.pillar)?.formats) || [],
    }),
  );
  stageMarks();
}

/** Page Atelier du projet affiché (appelée à chaque rendu de l'app). */
export function renderAtelier() {
  const root = $('#view-atelier');
  const p = currentProject();
  // Un projet sans vidéo a son propre atelier (posts.ts).
  if (!root || !p || !makesVideos(p.formats)) return;
  if (A.project !== p.id) {
    unmountWork();
    Object.assign(A, { project: p.id, listing: null, open: localStorage.getItem(`atelier:${p.id}`), detail: null, filter: '', styles: null, undo: [], el: null, screen: 'hook', only: false });
    void loadListing();
    if (A.open) void loadDetail();
  }
  if (!A.open) {
    unmountWork();
    paint(root, boardView(p, draftList(), A.listing, app.strategyFor === p.id ? app.strategy : null, true));
    return;
  }
  document.body.classList.add('atelier-open');
  const key = `${p.id}/${A.open}`;
  if (A.mounted !== key) {
    detachChat();
    A.player?.destroy();
    A.player = null;
    A.playerKey = '';
    painted.delete(root);
    root.innerHTML = workView(p);
    A.mounted = key;
    wireOverlay();
    attachChat();
    resizer.disconnect();
    resizer.observe($('#atelier-stage-box')!);
    fitFrame();
  }
  const d = A.detail;
  if (!d) {
    paint($('#atelier-bar'), '<span class="muted">Chargement…</span>');
    return;
  }
  paint($('#atelier-bar'), barView(p, d, A.confirmRemove, A.listing?.calendar.filter((c) => c.status === 'planned').length ?? 0));
  // Les styles vidéo du projet : pour la mise en page et la couverture.
  if (!A.styles && d.post) void loadStyles();
  renderStage(d);
  paint($('#atelier-notes'), d.preview && !d.model ? notesView(d, A.pin) : '');
  renderSide(d, p);
}

/** Changement de page : l'atelier rend le chat à l'assistant et arrête le lecteur. */
export function atelierRouteChanged() {
  const r = app.route;
  if (r.view === 'project' && r.page === 'atelier') return;
  unmountWork();
  A.project = null;
  if (chat.context.includes('/') && !chat.busy) void setChatContext(localStorage.getItem('chat-context') ?? 'studio');
}

// ---------------------------------------------------------------- événements

/** Le morceau de la vidéo ouverte (encart Musique de l'onglet Publication). */
const musicTarget = () => {
  const p = currentProject();
  return p && A.detail?.post ? videoMusic(p, A.detail) : null;
};

function onClick(t: HTMLElement) {
  if (onModelClick(t) || onFollowClick(t) || onLevelClick(t) || onVoiceClick(t)) return;
  if (onStyleClick(t) || onCoverClick(t)) return;
  if (onMusicClick(t, musicTarget(), () => void loadDetail())) return;
  const data = (sel: string) => t.closest<HTMLElement>(`[${sel}]`)?.getAttribute(sel) ?? null;
  const p = projectId();
  const openId = data('data-atelier-open');
  if (openId) return open(openId);
  const post = data('data-atelier-post');
  if (post) {
    const [id, how] = post.split('|');
    return void atelierApi.openPost(p, id, how === 'copy').then(open).catch(fail);
  }
  if (t.closest('[data-atelier-back]')) return close();
  const cal = data('data-atelier-calendar');
  if (cal) return void toCalendar(cal);
  if (t.closest('[data-atelier-remove]')) {
    if (!A.confirmRemove) {
      A.confirmRemove = true;
      return renderAtelier();
    }
    return void atelierApi.remove(p, A.open!).then(close).catch(fail);
  }
  if (t.closest('[data-atelier-play]')) return A.player?.toggle();
  const template = data('data-template');
  if (template) return setPostField('template', template);
  const seek = data('data-seek');
  if (seek !== null) {
    A.player?.pause();
    return A.player?.seek(Number(seek));
  }
  if (t.closest('[data-atelier-note-here]')) {
    A.player?.pause();
    A.pin = { frame: A.frame, x: null, y: null };
    renderAtelier();
    return $<HTMLTextAreaElement>('[data-pin-text]')?.focus();
  }
  if (t.closest('[data-pin-cancel]')) {
    A.pin = null;
    return renderAtelier();
  }
  if (t.closest('[data-notes-send]')) return void sendNotes();
  const remove = data('data-note-remove');
  if (remove && A.detail && A.open) {
    const d = A.detail;
    return void atelierApi.removeNote(p, A.open, remove).then((notes) => ((d.notes = notes), renderAtelier())).catch(fail);
  }
  const tab = data('data-side-tab');
  if (tab) {
    A.tab = tab as SideTab;
    if (tab !== 'media') A.pickFor = null;
    // La couverture se retouche dans Publication ; la mise en page montre l'écran retouché.
    if (tab !== 'texts' && A.screen === 'cover') A.screen = 'hook';
    A.el = null;
    renderAtelier();
    if (tab === 'style') seekScreen();
    return;
  }
  const pickFor = data('data-pick-for');
  if (pickFor) {
    A.pickFor = pickFor === 'new' ? 'new' : Number(pickFor);
    A.tab = 'media';
    A.sheet = null;
    return renderAtelier();
  }
  const image = data('data-pick');
  if (image) return pick(image);
  if (onMediaClick(t, data)) return null;
  const move = data('data-scene-move');
  if (move) {
    const [i, dir] = move.split('|').map(Number);
    A.selected = i + dir;
    if (A.tab === 'style') A.screen = A.selected === 0 ? 'hook' : 'scene';
    return void save((post) => post.scenes.splice(i + dir, 0, ...post.scenes.splice(i, 1)), 'Scènes réordonnées');
  }
  const drop = data('data-scene-remove');
  if (drop !== null) {
    Object.assign(A, { selected: null, tab: A.tab === 'style' ? 'scenes' : A.tab });
    return void save((post) => void post.scenes.splice(Number(drop), 1), `Scène ${Number(drop) + 1} retirée`);
  }
  if (t.closest('[data-atelier-ask-visual]')) return prefillChat('Il me manque un visuel pour cette vidéo : ');
  return null;
}

/** La fiche d'un visuel dans l'onglet Médiathèque : ouvrir, choisir un cadrage, l'utiliser, le citer. */
function onMediaClick(t: HTMLElement, data: (sel: string) => string | null) {
  const sheet = data('data-media-sheet');
  if (sheet) {
    A.sheet = sheet;
    A.zone = null;
    A.moment = null;
    return renderAtelier(), true;
  }
  if (onClipClick(t, data)) return true;
  if (t.closest('[data-sheet-close]')) return (A.sheet = null), renderAtelier(), true;
  const zone = data('data-sheet-zone');
  if (zone) return (A.zone = zone), renderAtelier(), true;
  const use = data('data-sheet-use');
  if (use && A.sheet) {
    const m = currentProject()?.media.find((x) => x.id === A.sheet);
    const z = m?.zoneDefs.find((x) => x.name === A.zone) ?? m?.zoneDefs[0];
    const moment = m?.video?.moments.find((x) => x.name === A.moment) ?? m?.video?.moments[0];
    A.sheet = null;
    pick(m?.id ?? '', z?.name, use === 'new' ? 'new' : Number(use), moment?.name);
    return true;
  }
  const cite = data('data-media-cite');
  if (cite) {
    const m = currentProject()?.media.find((x) => x.id === cite);
    const input = $<HTMLTextAreaElement>('#chat-input');
    const before = input?.value.trim() ? `${input.value.trimEnd()} ` : '';
    const gist = m?.description.split(/(?<=\.)\s/)[0] ?? '';
    prefillChat(`${before}le visuel « ${cite} »${gist ? ` (${gist.length > 80 ? `${gist.slice(0, 79).trimEnd()}…` : gist})` : ''} `);
    return true;
  }
  if (t.closest('[data-media-all]')) return (A.showAll = !A.showAll), renderAtelier(), true;
  return false;
}

/** Un clic sur l'aperçu : pause, puis (à l'arrêt) un commentaire à cet endroit. */
function onPinsClick(ev: MouseEvent, pins: HTMLElement) {
  if (!A.detail?.preview) return;
  if (A.playing) return A.player?.pause();
  if (ev.target !== pins) return;
  const r = pins.getBoundingClientRect();
  A.pin = { frame: A.frame, x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
  renderAtelier();
  $<HTMLTextAreaElement>('[data-pin-text]')?.focus();
}

/** Compteur de caractères à côté d'un champ, pendant la saisie. */
function liveCounter(t: HTMLInputElement | HTMLTextAreaElement) {
  const counter = t.closest('label')?.querySelector('.counter');
  if (!counter) return;
  const max = Number(counter.textContent?.split('/')[1] ?? 0);
  const n = [...t.value].length;
  counter.textContent = `${n}/${max}`;
  counter.classList.toggle('over', n > max);
}

const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('input, textarea, select, [contenteditable]');

export async function initAtelier(refresh: () => Promise<void>) {
  hooks.refresh = refresh;
  hooks.render = renderAtelier;
  hooks.stage = () => {
    if (A.detail) renderStage(A.detail);
  };
  hooks.loadDetail = loadDetail;
  chatHooks.emptyView = (context) => (A.detail && context === A.detail.context ? emptyChat(A.detail.post, A.detail.talks) : null);
  const root = $('#view-atelier')!;
  root.addEventListener('click', (ev) => onClick(ev.target as HTMLElement));
  root.addEventListener('click', (ev) => {
    const pins = $('#atelier-pins');
    const t = ev.target as HTMLElement;
    if (pins && (t === pins || t.classList.contains('pin'))) onPinsClick(ev, pins);
  });
  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (onStyleChange(t) || onCoverChange(t)) return;
    if (t.matches('[data-atelier-version]') && A.open) {
      return void atelierApi.restore(projectId(), A.open, Number(t.value)).then((d) => ((A.detail = d), renderAtelier())).catch(fail);
    }
    const scene = t.dataset.sceneField;
    if (scene) {
      const [i, field] = scene.split('|');
      return setSceneField(Number(i), field, t.type === 'checkbox' ? String(t.checked) : t.value);
    }
    if (t.dataset.postField) setPostField(t.dataset.postField, t.type === 'checkbox' ? String(t.checked) : t.value);
  });
  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.matches('[data-media-filter]')) {
      A.filter = t.value;
      const q = t.value.trim().toLowerCase();
      root.querySelectorAll<HTMLElement>('.pick').forEach((el) => (el.hidden = !!q && !(el.title.toLowerCase().includes(q) || (el.dataset.pickId ?? '').includes(q))));
      return;
    }
    if (t.matches('[data-scene-field], [data-post-field]')) liveCounter(t);
    else onModelInput(t) || onStyleInput(t) || onCoverInput(t);
  });
  root.addEventListener('submit', (ev) => {
    if (onMusicSubmit(ev.target as HTMLFormElement, musicTarget(), () => void loadDetail())) return ev.preventDefault();
    if (onStyleSubmit(ev.target as HTMLFormElement)) return ev.preventDefault();
    const form = (ev.target as HTMLElement).closest('[data-pin-form]');
    if (!form) return;
    ev.preventDefault();
    void addNote(form.querySelector<HTMLTextAreaElement>('[data-pin-text]')?.value ?? '');
  });
  root.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t.matches('[data-pin-text]')) return;
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      t.closest<HTMLFormElement>('[data-pin-form]')?.requestSubmit();
    } else if (ev.key === 'Escape') {
      A.pin = null;
      renderAtelier();
    }
  });
  document.addEventListener('keydown', (ev) => {
    if (document.body.dataset.view !== 'atelier' || typing(ev.target)) return;
    // Mise en page : ⌘Z, Suppr, Échap et les flèches retouchent l'élément choisi ; Échap remonte d'un niveau.
    if ((A.player && onStyleKey(ev, editing())) || (ev.key === 'Escape' && levelUp())) return ev.preventDefault();
    if (!A.player) return;
    if (ev.metaKey || ev.ctrlKey) return;
    const fps = A.detail?.preview?.fps ?? 30;
    if (ev.key === ' ') A.player.toggle();
    else if (ev.key === 'ArrowLeft') A.player.seek(A.frame - fps / 2);
    else if (ev.key === 'ArrowRight') A.player.seek(A.frame + fps / 2);
    else return;
    ev.preventDefault();
  });
  await listen<ChatEvent>('chat-event', (ev) => {
    const d = A.detail;
    if (!d) return;
    const e = ev.payload;
    if (e.kind === 'done' || e.kind === 'error') {
      if (chat.context === d.context) {
        void loadDetail();
        void loadListing();
        // Les images générées pendant la réponse rejoignent la médiathèque : Claude les décrit et les cadre.
        const fresh = A.generated.splice(0);
        if (fresh.length && A.project) void analyse(A.project, fresh);
      } else window.setTimeout(() => void ensureChat(), 50);
    } else if (e.kind === 'item' && e.item.kind === 'tool' && chat.context === d.context) reloadSoon();
    else if (e.kind === 'item' && e.item.kind === 'images' && chat.context === d.context) {
      const dir = `/config/games/${A.project}/generated/`;
      // Ni les sons, ni les essais rangés dans un sous-dossier.
      const names = e.item.files.map((f) => f.split(dir)[1]).filter((n) => /^[^/]+\.(png|jpe?g|webp|mp4|mov|m4v|webm)$/i.test(n ?? ''));
      A.generated.push(...names.map((n) => `@generated/${n}`).filter((n) => !A.generated.includes(n)));
    }
  });
}
