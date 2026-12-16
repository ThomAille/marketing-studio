import { revealItemInDir } from '@tauri-apps/plugin-opener';
import { api } from './api';
import { attachChat, detachChat, suspendAtelier } from './atelier';
import { $, paint, painted } from './atelierState';
import { carouselApi, type CarouselDetail, type Design, type SlideDesign } from './carouselApi';
import { blockSize, fitFrame, renderStage, sizesNow } from './carouselCanvas';
import { C, creatingIn, forgetCarousel, openCarouselOf, type SideTab } from './carouselState';
import { fromTemplate } from './carouselFreeActs';
import { ensurePreviews } from './carouselFreeEvents';
import { ensureTrials } from './carouselModelEvents';
import { newId } from './carouselFree';
import { groupEls } from './carouselFreeGroup';
import { BLOCK_LABEL, barView, sideView, stripView, toolsView, workView } from './carouselView';
import { setAbout } from './editorAsk';
import { setChatContext } from './chat';
import { chat } from './chatState';
import { draftList } from './drafts';
import { shortDay } from './format';
import { makesVideos } from './kinds';
import { netName } from './posts';
import { refsOf } from './slideRefs';
import { app, currentProject, toast } from './state';
import { MAX_SCREENS, isStory, unitOf } from './storyView';
import { alsoValidated } from './twins';

/**
 * L'Atelier d'un carrousel : Claude le monte dans la conversation, l'aperçu montre les diapositives
 * telles qu'elles partiront, et tout se retouche à la main (textes, mises en page, blocs, images).
 * Chaque retouche est enregistrée (versions dans data/carousels) ; ⌘Z annule.
 */

export const hooks = { refresh: async () => {}, rerender: () => {} };
export const fail = (e: unknown) => toast(String(e), 'error');

/** Un carrousel est ouvert dans l'Atelier du projet affiché. */
export const carouselShown = () => {
  const p = currentProject();
  if (!p || app.route.view !== 'project' || app.route.page !== 'atelier' || creatingIn(p.id)) return false;
  const id = openCarouselOf(p.id);
  // Un post texte ouvert a son propre éditeur (textPost.ts).
  return !!id && draftList().find((d) => d.gameId === p.id && d.id === id)?.format !== 'text';
};

// ---------------------------------------------------------------- chargement

export async function load() {
  if (!C.project || !C.open) return;
  const id = C.open;
  try {
    const d = await carouselApi.detail(C.project, id);
    if (C.open !== id) return;
    take(d, true);
  } catch (e) {
    fail(e);
    close();
    return;
  }
  renderCarousel();
  void ensureChat();
}

/** Nouvelle version venue du moteur ; `outside` : Claude, Codex ou un retour en arrière (l'historique d'annulation repart de là). */
export function take(d: CarouselDetail, outside: boolean) {
  C.detail = d;
  if (C.goSlide != null) C.slide = C.goSlide;
  C.goSlide = null;
  C.slide = Math.min(C.slide, Math.max(0, d.design.slides.length - 1));
  if (outside) {
    C.undo = [];
    C.redo = [];
    lastKey = '';
  }
}

let reloadTimer = 0;
export const reloadSoon = () => {
  window.clearTimeout(reloadTimer);
  reloadTimer = window.setTimeout(() => void load(), 400);
};

let refreshTimer = 0;
/** La liste des brouillons (Planning, À valider) suit, sans se recharger à chaque retouche. */
const refreshSoon = () => {
  window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => void hooks.refresh(), 1500);
};

function reset(project: string, id: string | null) {
  Object.assign(C, {
    project, open: id, detail: null, slide: 0, block: null, editing: null, tab: 'slide' as SideTab, whole: false, commenting: false, pin: null,
    undo: [], redo: [], confirmRemove: false, filter: '', el: null, shapes: false, naming: false, previews: null,
  });
  lastKey = '';
}

export function close() {
  if (C.project) forgetCarousel(C.project);
  unmount();
  C.open = null;
  C.detail = null;
  hooks.rerender();
}

// ---------------------------------------------------------------- retouches

let lastKey = '';
let edits = 0;
let saveTimer = 0;
let pendingLabel: string | null = null;

const snapshotOf = (d: CarouselDetail) => JSON.stringify({ design: d.design, caption: d.caption });

/** Garde l'état d'avant pour ⌘Z ; une saisie continue dans un même champ ne fait qu'un pas. */
export function snapshot(key = '') {
  const d = C.detail;
  if (!d || (key && key === lastKey)) return;
  lastKey = key;
  C.undo.push(snapshotOf(d));
  if (C.undo.length > 100) C.undo.shift();
  C.redo = [];
}

/** Une retouche de la maquette : appliquée tout de suite, enregistrée aussitôt (ou après `delay` ms). */
export function change(fn: (d: Design) => void, o: { key?: string; label?: string; delay?: number } = {}) {
  const d = C.detail;
  if (!d) return;
  snapshot(o.key);
  fn(d.design);
  save(o.delay ?? 0, o.label ?? null);
  renderCarousel();
}

/** Retouche de la diapositive affichée. */
export function changeSlide(fn: (s: SlideDesign) => void, label?: string, key?: string) {
  change((design) => {
    const s = design.slides[C.slide];
    if (s) fn(s);
  }, { label, key, delay: key ? 500 : 0 });
}

export function save(delay: number, label: string | null) {
  edits += 1;
  if (label) pendingLabel = label;
  window.clearTimeout(saveTimer);
  pendingSave = true;
  if (delay) saveTimer = window.setTimeout(() => void persist(), delay);
  else void persist();
}

/** Enregistre tout de suite une retouche en attente (avant un changement de format). */
export async function flush() {
  window.clearTimeout(saveTimer);
  if (pendingSave && C.detail) await persist();
}

let pendingSave = false;
let playing = false;

/** Rejoue les apparitions de la diapositive affichée (sans `.playing`, elle montre son état final). */
export function playSlide() {
  const s = document.querySelector<HTMLElement>('#cs-frame .cs');
  if (!s) return;
  s.classList.remove('playing');
  void s.offsetWidth;
  s.classList.add('playing');
}

/** Rejoue les apparitions dès que le moteur a rendu la retouche en cours. */
export function playOnSave() {
  playing = true;
}

async function persist() {
  pendingSave = false;
  const d = C.detail;
  if (!d) return;
  const mark = edits;
  const label = pendingLabel;
  pendingLabel = null;
  try {
    const fresh = await carouselApi.save(d.gameId, d.id, d.design, d.caption, label);
    // Une retouche plus récente part derrière : celle-ci ne repeint rien.
    if (mark !== edits || C.detail?.id !== fresh.id) return;
    const caption = C.detail.caption;
    take(fresh, false);
    C.detail!.caption = caption;
    renderCarousel();
    if (playing) {
      playing = false;
      playSlide();
    }
    refreshSoon();
  } catch (e) {
    fail(e);
  }
}

/** Va à cette version : rien ne s'ajoute à la liste tant qu'on n'y change rien, et ⌘Z en revient. */
export async function goVersion(n: number) {
  await flush();
  const d = C.detail;
  if (!d) return;
  try {
    const fresh = await carouselApi.restore(d.gameId, d.id, n);
    if (C.detail?.id !== fresh.id) return;
    snapshot();
    take(fresh, false);
    Object.assign(C, { block: null, el: null, editing: null });
    refreshSoon();
  } catch (e) {
    fail(e);
    // La liste revient sur la version où l'on est resté.
    painted.delete($('#cs-bar')!);
  }
  painted.delete($('#cs-side')!);
  renderCarousel(true);
}

export function undoRedo(back: boolean) {
  const d = C.detail;
  const from = back ? C.undo : C.redo;
  const to = back ? C.redo : C.undo;
  if (!d || !from.length) return;
  to.push(snapshotOf(d));
  const s = JSON.parse(from.pop()!) as { design: Design; caption: string };
  d.design = s.design;
  d.caption = s.caption;
  lastKey = '';
  C.block = null;
  C.slide = Math.min(C.slide, Math.max(0, d.design.slides.length - 1));
  // Le moteur retrouve la version qui dit la même chose : annuler n'en ajoute pas.
  save(0, null);
  painted.delete($('#cs-side')!);
  renderCarousel();
}

/**
 * Nouvelle diapositive (ou nouvel écran de story) après celle affichée, libre, d'après une mise en page de
 * départ : la première est une couverture, les suivantes un titre et un texte.
 */
export function addSlide() {
  const d = C.detail;
  if (!d) return;
  const image = d.format === 'image';
  if (image && d.design.slides.length) return;
  if (isStory(d) && d.design.slides.length >= MAX_SCREENS) return toast(`Une story garde ${MAX_SCREENS} écrans au plus`, 'error');
  const first = !d.design.slides.length;
  const title = d.title.replace(/^(Carrousel|Story|Image) · /, '') || 'Ton accroche ici';
  const s: SlideDesign | null = image
    ? { layout: 'photo', foot: false, elements: [{ id: newId(), type: 'image', role: 'image', x: 0, y: 0, w: 100, h: 100 }] }
    : first
      ? fromTemplate(d, 'couverture', { title })
      : fromTemplate(d, 'texte', { title: 'Titre', text: isStory(d) ? 'Une phrase.' : 'Deux phrases au plus.' });
  const legacy: SlideDesign = first ? { layout: 'couverture', title } : { layout: 'texte', title: 'Titre', text: 'Deux phrases au plus.' };
  // Dans un modèle qu'on retouche, une diapositive ajoutée est un nouveau type.
  const slide = s ?? legacy;
  if (d.editing) slide.part = { name: `Type ${d.design.slides.length + 1}`, min: 1, max: 1 };
  change((design) => {
    const at = first ? 0 : C.slide + 1;
    design.slides.splice(at, 0, slide);
    C.slide = at;
  }, { label: isStory(d) ? 'écran ajouté' : 'diapositive ajoutée' });
  Object.assign(C, { block: null, el: null });
}

export function moveSlide(from: number, to: number) {
  const n = C.detail?.design.slides.length ?? 0;
  if (from === to || to < 0 || to >= n) return;
  change((design) => design.slides.splice(to, 0, ...design.slides.splice(from, 1)), { label: 'diapositives réordonnées' });
  C.slide = to;
}

// ---------------------------------------------------------------- chat

export async function ensureChat() {
  const d = C.detail;
  if (!d) return;
  if (chat.context !== d.context) await setChatContext(d.context);
  paint(
    $('#atelier-chat-note'),
    chat.context === d.context ? '' : '<p class="chat-elsewhere">Iris répond dans une autre conversation : celle de ce carrousel s’ouvrira à la fin de sa réponse.</p>',
  );
}

// ---------------------------------------------------------------- rendu

const resizer = new ResizeObserver(() => fitFrame());

function unmount() {
  if (!C.mounted) return;
  C.mounted = '';
  C.editing = null;
  resizer.disconnect();
  detachChat();
  document.body.classList.remove('atelier-open');
}

/** Un champ du panneau en cours de saisie : le panneau ne se redessine pas sous les doigts. */
const typingIn = (el: HTMLElement | null) => {
  const a = document.activeElement as HTMLElement | null;
  return !!el && !!a && el.contains(a) && a.matches('input:not([type=range]):not([type=checkbox]), textarea');
};

/** Page de l'Atelier quand un carrousel y est ouvert (appelée à chaque rendu de l'app). */
export function renderCarousel(stale = false) {
  const root = $('#view-atelier');
  const p = currentProject();
  if (!root || !p) return;
  const id = openCarouselOf(p.id);
  if (!id) return;
  if (C.project !== p.id || C.open !== id) {
    unmount();
    reset(p.id, id);
    void load();
  }
  const key = `${p.id}/${id}`;
  if (C.mounted !== key) {
    suspendAtelier();
    painted.delete(root);
    root.innerHTML = workView(p);
    C.mounted = key;
    document.body.classList.add('atelier-open');
    attachChat();
    resizer.disconnect();
    resizer.observe($('#cs-box')!);
  }
  const d = C.detail;
  if (!d) {
    paint($('#cs-bar'), '<span class="muted">Chargement…</span>');
    return;
  }
  if (stale) painted.delete($('#cs-frame')!);
  paint($('#cs-bar'), barView(p, d));
  paint($('#cs-tools'), toolsView(d));
  renderStage(d);
  paint($('#cs-strip'), stripView(d));
  scopeMarks(d);
  if (C.tab === 'layouts') ensurePreviews();
  if (C.tab === 'models') ensureTrials();
  const side = $('#cs-side');
  if (!typingIn(side)) paint(side, sideView(p, d, d.caption, blockSize(), makesVideos(p.formats), sizesNow()));
}

/** Ce que le panneau règle, montré sur l'image : la diapositive (cadre blanc et son nom), un calque (cadre bleu,
 *  posé par le canevas), ou tout le contenu (toute la pellicule). */
/** Le calque choisi, nommé comme dans le panneau : son rôle, le bloc d'une mise en page fixe, ou le nombre choisi. */
function layerName(d: CarouselDetail) {
  const n = groupEls().length;
  if (n > 1) return `${n} calques`;
  if (C.block) return `bloc ${BLOCK_LABEL[C.block] ?? C.block}`;
  const e = d.design.slides[C.slide]?.elements?.find((x) => x.id === C.el);
  const role = e?.role ? [...d.textRoles, ...d.imageRoles].find(([id]) => id === e.role)?.[1] : null;
  return (role ?? { text: 'texte', image: 'image', shape: 'forme', decor: 'décor' }[e?.type ?? 'text'] ?? 'calque').toLowerCase();
}

function scopeMarks(d: CarouselDetail) {
  const single = d.format === 'image' && d.design.slides.length <= 1;
  const layer = !!(C.el || C.block || groupEls().length);
  const level = C.tab === 'post' || !d.design.slides.length ? '' : layer ? 'layer' : C.whole && !single ? 'whole' : 'unit';
  $('#cs-box')?.setAttribute('data-scope', level);
  $('#cs-strip')?.setAttribute('data-scope', level);
  const tag = $('#cs-scope-tag');
  if (!tag) return;
  const unit = single ? 'L’image' : `${unitOf(d)} ${C.slide + 1}`;
  const text = level === 'unit' ? unit : level === 'whole' ? (isStory(d) ? 'Toute la story' : 'Tout le carrousel') : '';
  setAbout(level === 'unit' ? unit.toLowerCase() : level === 'layer' ? `${unit.toLowerCase()} › ${layerName(d)}` : null);
  tag.hidden = !text;
  if (tag.textContent !== text) tag.textContent = text;
}

/** Changement de page : le chat retourne à l'assistant. */
export function carouselRouteChanged() {
  if (carouselShown()) return;
  unmount();
}

// ---------------------------------------------------------------- actions

export async function exportAs(kind: 'pdf' | 'png' | 'mp4') {
  const d = C.detail;
  if (!d || C.exporting) return;
  C.exporting = kind;
  renderCarousel();
  try {
    const path = kind === 'pdf' ? await carouselApi.pdf(d.gameId, d.id) : kind === 'mp4' ? await carouselApi.video(d.gameId, d.id) : await carouselApi.images(d.gameId, d.id);
    void revealItemInDir(path);
    toast(`${kind === 'pdf' ? 'PDF prêt' : kind === 'mp4' ? 'Vidéo prête' : 'Images prêtes'} : ${path.replace(/^\/Users\/[^/]+/, '~')}`);
  } catch (e) {
    fail(e);
  } finally {
    C.exporting = null;
    renderCarousel();
  }
}

/** Valide (à son heure, ou à `slot`, « 2026-12-08T18:00 »), repasse en brouillon, ou marque publié. */
export async function status(to: 'ready' | 'draft' | 'done', slot?: string) {
  const d = C.detail;
  if (!d) return;
  try {
    await api.draftStatus(d.gameId, d.id, to, to === 'ready' ? (slot ?? d.slot) : null, null);
    const [day, time] = slot ? slot.split('T') : [d.localDate, d.localTime];
    const at = day ? ` ${shortDay(day)} à ${time ?? ''}` : '';
    if (to === 'ready') toast((d.auto ? `Validé : Iris le publie sur ${netName(d.channel)}${at}` : `Validé : à publier sur ${netName(d.channel)}${at}`) + alsoValidated(d));
    if (to === 'done') toast(`« ${d.title} » est publié sur ${netName(d.channel)}`);
    await hooks.refresh();
    await load();
  } catch (e) {
    fail(e);
  }
}

export async function settings(field: 'title' | 'channel' | 'slot', value: string) {
  const d = C.detail;
  if (!d) return;
  try {
    await carouselApi.settings(d.gameId, d.id, { [field]: value });
    await hooks.refresh();
    const fresh = await carouselApi.detail(d.gameId, d.id);
    if (C.open === fresh.id) take(fresh, false);
    renderCarousel();
  } catch (e) {
    fail(e);
    renderCarousel(true);
  }
}

export async function draw(form: HTMLFormElement) {
  const d = C.detail;
  const key = form.dataset.csDraw!;
  // `<projet>|<id>|<index>`, et `|<élément>` pour l'image ou le décor d'une diapositive libre.
  const [, , at, element] = key.split('|');
  const index = Number(at);
  const wish = (form.elements.namedItem('wish') as HTMLTextAreaElement).value.trim();
  if (!d || C.drawing.has(key)) return;
  if (!wish) return toast('Décris d’abord ce que l’image doit montrer', 'error');
  C.drawing.add(key);
  renderCarousel();
  const decor = !!element && d.design.slides[index]?.elements?.find((e) => e.id === element)?.type === 'decor';
  toast(`Codex dessine ${decor ? 'le décor' : 'l’image'} de la diapositive ${index + 1} : de 30 secondes à 3 minutes.`);
  try {
    await carouselApi.draw(d.gameId, d.id, index, wish, refsOf(key), element ?? null);
    toast(`${decor ? 'Décor placé' : 'Image placée'} dans la diapositive ${index + 1}`);
  } catch (e) {
    fail(e);
  } finally {
    C.drawing.delete(key);
    if (C.open === d.id) await load();
  }
}
