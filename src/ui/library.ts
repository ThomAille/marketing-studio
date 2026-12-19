import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import type { MediaItem, Project } from './api';
import { KIND_LABEL } from './atelierMedia';
import { createWith } from './create';
import { fileUrl } from './format';
import { analyse, analysingOf, dropWaiting, waitingOf, type Waiting } from './media';
import { app, currentProject, goProject, rerender, toast } from './state';

/**
 * La médiathèque rangée : des dossiers (un livre, une gamme, une série…) avec leur couverture et la note
 * que Claude lit, une grille qui garde le format de chaque image, la fiche d'un visuel dans un panneau,
 * la sélection et le rangement par glisser-déposer. Ici l'état et les actions ; l'affichage est dans
 * libraryView.ts et libraryPanel.ts.
 */

export type LibraryFolder = Project['folders'][number];

const libApi = {
  saveFolder: (gameId: string, id: string | null, name: string, note: string) => invoke<LibraryFolder>('media_folder_save', { gameId, id, name, note }),
  deleteFolder: (gameId: string, id: string) => invoke<void>('media_folder_delete', { gameId, id }),
  cover: (gameId: string, id: string, cover: string | null) => invoke<void>('media_folder_cover', { gameId, id, cover }),
  move: (gameId: string, keys: string[], folder: string | null) => invoke<void>('media_move', { gameId, keys, folder }),
  card: (gameId: string, key: string, description: string | null, tags: string[]) => invoke<void>('media_card', { gameId, key, description, tags }),
  remove: (gameId: string, keys: string[]) => invoke<number>('media_remove', { gameId, keys }),
  /** Retente la copie des visuels qui ont échoué ; renvoie combien échouent encore. */
  retrySync: (gameId: string) => invoke<number>('media_retry_sync', { gameId }),
};

/** Le dossier ouvert : tous les visuels, ceux sans dossier, ou l'id d'un dossier. */
export const ALL = '*';
export const NONE = '-';

/** Un élément de la grille : un visuel décrit par Claude (`m`) ou un fichier qui l'attend (`w`). */
export type Entry = {
  key: string;
  m: MediaItem | null;
  w: Waiting | null;
  folder: string | null;
  tags: string[];
  ratio: number;
  img: string | null;
  clip: number | null;
  scanning: boolean;
  used: number;
  /** Pour les filtres : son genre, « clip » ou « new ». */
  sort: string;
  label: string;
};

type Pop = 'move' | 'tag' | 'more' | 'remove' | null;

export const L = {
  search: new Map<string, string>(),
  filter: new Map<string, string>(),
  tag: new Map<string, string | null>(),
  selected: new Map<string, Set<string>>(),
  /** Le dernier visuel coché, pour cocher une plage avec ⇧. */
  last: null as string | null,
  /** Le visuel dont la fiche est ouverte. */
  open: null as string | null,
  zones: false,
  pop: null as Pop,
  newFolder: false,
  editNote: false,
  rename: false,
  confirmDelete: false,
  /** La fiche ouverte demande la confirmation de sa suppression. */
  removeOne: false,
  editDesc: false,
  pickCover: false,
  /** Ce qui est tapé et pas encore enregistré : survit à un rafraîchissement de la page. */
  drafts: new Map<string, string>(),
  busy: false,
  drag: null as string[] | null,
  /** Les visuels à ranger dans le dossier en cours de création (« Ranger dans… › Nouveau dossier »). */
  into: null as string[] | null,
  refresh: (async () => {}) as () => Promise<void>,
  /** Le dossier ouvert dans la fenêtre « Choisir un média » (mediaPicker.ts) ; null : elle est fermée. */
  picker: null as string | null,
};

/** Sans accents ni majuscules, pour chercher « foret » et trouver « Forêt ». */
export const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
export const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
export const draft = (name: string, fallback = '') => L.drafts.get(name) ?? fallback;
const ratioOf = (w: number | null | undefined, h: number | null | undefined) => (w && h ? Math.min(2.6, Math.max(0.42, w / h)) : 4 / 3);

/** Le dossier ouvert du projet (un dossier supprimé ramène à « Tous »). */
export function openFolder(p: Project): string {
  const saved = localStorage.getItem(`media-folder:${p.id}`) ?? ALL;
  return saved === ALL || saved === NONE || p.folders.some((f) => f.id === saved) ? saved : ALL;
}

function setOpen(project: string, folder: string) {
  localStorage.setItem(`media-folder:${project}`, folder);
  // La sélection ne suit pas d'un dossier à l'autre (sauf pour la ranger dans un dossier à créer).
  if (!L.into) L.selected.get(project)?.clear();
  Object.assign(L, { open: null, pop: null, newFolder: false, editNote: false, rename: false, confirmDelete: false, editDesc: false, pickCover: false });
  document.querySelector('.main')?.scrollTo(0, 0);
}

/** Le dossier qui reçoit les fichiers ajoutés : celui ouvert dans la fenêtre de choix ou dans la médiathèque affichée (sinon aucun). */
export function importFolder(project: string): LibraryFolder | null {
  const r = app.route;
  const p = app.projects.find((x) => x.id === project);
  if (p && L.picker !== null) return p.folders.find((f) => f.id === L.picker) ?? null;
  if (!p || r.view !== 'project' || r.id !== project || r.page !== 'media') return null;
  return p.folders.find((f) => f.id === openFolder(p)) ?? null;
}

export const folderName = (p: Project, id: string | null) => p.folders.find((f) => f.id === id)?.name ?? null;

/** Tous les éléments du projet : les fichiers qui attendent Claude d'abord, puis les visuels décrits. */
export function entries(p: Project): Entry[] {
  const busy = analysingOf(p.id);
  const waiting: Entry[] = (waitingOf(p.id) ?? []).map((w) => ({
    key: w.file, m: null, w, folder: w.folder ?? null, tags: [], ratio: ratioOf(w.width, w.height), img: convertFileSrc(w.poster ?? w.path),
    clip: w.duration, scanning: busy.has(w.file), used: 0, sort: w.duration != null ? 'clip' : 'new', label: w.duration != null ? 'Clip vidéo' : 'Nouveau',
  }));
  const media: Entry[] = p.media.map((m) => ({
    key: m.id, m, w: null, folder: m.folder, tags: m.tags, ratio: ratioOf(m.width, m.height), img: fileUrl(m.thumb), clip: m.video?.duration ?? null,
    scanning: false, used: m.usedBy, sort: m.video ? 'clip' : (m.kind ?? 'capture'), label: m.video ? 'Clip vidéo' : (KIND_LABEL[m.kind ?? ''] ?? 'Capture'),
  }));
  return [...waiting, ...media];
}

export const inFolder = (list: Entry[], folder: string) => (folder === ALL ? list : list.filter((e) => (folder === NONE ? !e.folder : e.folder === folder)));

/** La couverture d'un dossier : celle choisie, sinon un visuel étiqueté « couverture », sinon le premier. */
export function coverOf(list: Entry[], folder: LibraryFolder): Entry | null {
  const inside = list.filter((e) => e.folder === folder.id && e.img);
  return inside.find((e) => e.key === folder.cover) ?? inside.find((e) => e.tags.some((t) => /couverture|cover/i.test(t))) ?? inside.find((e) => e.m) ?? inside[0] ?? null;
}

/** Ce que la recherche parcourt pour un élément. */
export const searchKey = (p: Project, e: Entry) => fold([e.m?.description ?? '', e.key, e.label, ...e.tags, folderName(p, e.folder) ?? ''].join(' '));

const words = (project: string) => fold(L.search.get(project) ?? '').split(/\s+/).filter(Boolean);
const matches = (key: string, query: string[]) => query.every((w) => key.includes(w));

/** Les éléments du dossier ouvert qui passent les filtres ; `shown` : ils répondent aussi à la recherche. */
export function scoped(p: Project, list = entries(p)) {
  const filter = L.filter.get(p.id) ?? 'all';
  const tag = L.tag.get(p.id) ?? null;
  const query = words(p.id);
  return inFolder(list, openFolder(p))
    .filter((e) => filter === 'all' || (filter === 'libre' ? !!e.m && !e.used : e.sort === filter))
    .filter((e) => !tag || e.tags.includes(tag))
    .map((e) => ({ e, shown: matches(searchKey(p, e), query) }));
}

const visible = (p: Project) => scoped(p).filter((x) => x.shown).map((x) => x.e);

export function selectedOf(p: Project): Set<string> {
  let set = L.selected.get(p.id);
  if (!set) L.selected.set(p.id, (set = new Set()));
  return set;
}

/** Les éléments cochés qui existent encore (un fichier décrit par Claude change de clé). */
export const selection = (p: Project, list = entries(p)) => {
  const set = selectedOf(p);
  return list.filter((e) => set.has(e.key));
};

/** La fiche ouverte : l'élément, et sa place dans la grille affichée. */
export function opened(p: Project) {
  const e = L.open ? entries(p).find((x) => x.key === L.open) ?? null : null;
  const list = visible(p);
  return { e, index: e ? list.findIndex((x) => x.key === e.key) : -1, count: list.length };
}

// ---------------------------------------------------------------- actions

/** Une modification : les boutons attendent, la page se relit ensuite. Undefined en cas d'échec. */
async function run<T>(what: () => Promise<T>, done?: string): Promise<{ value: T } | undefined> {
  L.busy = true;
  rerender();
  try {
    const value = await what();
    if (done) toast(done);
    return { value };
  } catch (e) {
    toast(String(e), 'error');
    return undefined;
  } finally {
    L.busy = false;
    await L.refresh();
  }
}

function move(p: Project, keys: string[], folder: string | null) {
  if (!keys.length) return;
  L.pop = null;
  keys.forEach((k) => selectedOf(p).delete(k));
  // Un dossier qu'on vient de créer n'est que dans le projet relu.
  const where = folder ? `dans « ${folderName(currentProject() ?? p, folder)} »` : 'hors dossier';
  void run(() => libApi.move(p.id, keys, folder), `${plural(keys.length, 'visuel')} rangé${keys.length > 1 ? 's' : ''} ${where}`);
}

/** Les étiquettes d'un visuel, en gardant sa description (corrigée ou celle de Claude). */
const saveTags = (p: Project, m: MediaItem, tags: string[]) => libApi.card(p.id, m.id, m.edited ? m.description : null, tags);

async function addTag(p: Project, list: Entry[], tag: string) {
  const items = list.filter((e) => e.m && !e.tags.some((t) => fold(t) === fold(tag)));
  if (!items.length) return toast(list.some((e) => e.m) ? `Déjà étiqueté #${tag}` : 'Ces visuels attendent encore Iris : on les étiquette une fois décrits', 'error');
  await run(() => Promise.all(items.map((e) => saveTags(p, e.m!, [...e.tags, tag]))), `#${tag} ajoutée à ${plural(items.length, 'visuel')}`);
}

/** Ouvre « Créer un contenu » avec ces visuels (et la note de leur dossier). */
function createPost(p: Project, list: Entry[]) {
  const ids = list.filter((e) => e.m).map((e) => `\`${e.key}\``);
  if (!ids.length) return toast('Ces visuels attendent encore Iris : fais-les décrire d’abord', 'error');
  const folders = [...new Set(list.map((e) => e.folder).filter((f): f is string => !!f))].map((f) => `« ${folderName(p, f)} »`);
  const text = `Je veux un contenu avec ${ids.length > 1 ? 'ces visuels' : 'ce visuel'} de la médiathèque : ${ids.join(', ')}${
    folders.length ? ` (dossier ${folders.join(', ')} : relis sa note dans media.json)` : ''
  }. Propose-moi le format et l’angle, puis on le crée.`;
  selectedOf(p).clear();
  L.open = null;
  createWith(p.id, text);
  goProject(p.id, 'atelier');
}

/** Ce qu'on peut supprimer : pas un fichier qu'Iris regarde, ni l'écran de fin des vidéos. */
export const removable = (list: Entry[]) => list.filter((e) => !e.scanning && !e.m?.endCard);

/** « Réessayer » : refait la copie des visuels qui ont échoué, et dit ce qu'il en reste. */
async function retrySync(p: Project) {
  const done = await run(() => libApi.retrySync(p.id));
  if (!done) return;
  const left = done.value;
  toast(left ? `${plural(left, 'visuel')} toujours pas prêt${left > 1 ? 's' : ''} : ouvre-le pour voir pourquoi` : 'Tous les visuels sont prêts pour les vidéos', left ? 'error' : undefined);
}

/** Supprime des visuels ; ceux ajoutés ou générés dans l'app vont à sa corbeille. */
function remove(p: Project, list: Entry[]) {
  const keys = removable(list).map((e) => e.key);
  L.pop = null;
  L.removeOne = false;
  if (!keys.length) return toast('Rien à supprimer : l’écran de fin et les visuels qu’Iris regarde restent', 'error');
  keys.forEach((k) => selectedOf(p).delete(k));
  if (L.open && keys.includes(L.open)) L.open = null;
  const done = `${plural(keys.length, 'visuel')} supprimé${keys.length > 1 ? 's' : ''}`;
  return run(() => libApi.remove(p.id, keys).then(() => dropWaiting(p.id, keys)), done);
}

const editing = () => L.newFolder || L.editNote || L.rename || L.confirmDelete || L.removeOne || L.editDesc || L.pickCover || !!L.pop;

/** Abandonne ce qui est en cours : formulaires (et ce qui y était tapé), menus, choix de la couverture. */
function cancel() {
  L.into = null;
  Object.assign(L, { newFolder: false, editNote: false, rename: false, confirmDelete: false, removeOne: false, editDesc: false, pickCover: false, pop: null });
  L.drafts.clear();
}

/** Le visuel précédent ou suivant dans la grille affichée. */
function step(p: Project, by: number) {
  const list = visible(p);
  const next = list[list.findIndex((e) => e.key === L.open) + by];
  if (!next) return;
  Object.assign(L, { open: next.key, editDesc: false, removeOne: false });
  rerender();
}

/** Cache ce qui ne répond pas à la recherche, sans redessiner la page (le champ garde la main). */
function applySearch(p: Project) {
  const query = words(p.id);
  let shown = 0;
  document.querySelectorAll<HTMLElement>('.lib-grid .lib-tile[data-search]').forEach((el) => {
    el.hidden = !matches(el.dataset.search ?? '', query);
    if (!el.hidden) shown += 1;
  });
  document.querySelector<HTMLElement>('.lib-none')?.toggleAttribute('hidden', shown > 0);
}

/** Coche un élément ; avec ⇧, toute la plage depuis le dernier coché. */
function tick(p: Project, key: string, range: boolean) {
  const set = selectedOf(p);
  const list = visible(p).map((e) => e.key);
  const [a, b] = [list.indexOf(L.last ?? ''), list.indexOf(key)].sort((x, y) => x - y);
  if (range && a >= 0) list.slice(a, b + 1).forEach((k) => set.add(k));
  else if (set.has(key)) set.delete(key);
  else set.add(key);
  L.last = key;
  rerender();
}

function onClick(ev: MouseEvent) {
  const t = ev.target as HTMLElement;
  const p = currentProject();
  if (!p || app.route.view !== 'project' || app.route.page !== 'media' || !t.closest('#view-project, #sidebar')) return;
  const attr = (name: string) => t.closest<HTMLElement>(`[${name}]`)?.getAttribute(name) ?? null;
  // Un clic hors d'un menu ouvert le referme.
  const closed = !!L.pop && !t.closest('.lib-pop, .lib-selpop, [data-lib-pop]');
  if (closed) L.pop = null;
  const openTo = attr('data-lib-open');
  if (openTo !== null) {
    setOpen(p.id, openTo);
    return rerender();
  }
  const tile = t.closest<HTMLElement>('[data-lib-key]');
  const ticked = attr('data-lib-tick');
  if (ticked !== null || (tile && (ev.metaKey || ev.ctrlKey || ev.shiftKey))) return tick(p, ticked ?? tile!.dataset.libKey!, ev.shiftKey);
  const folder = p.folders.find((f) => f.id === openFolder(p)) ?? null;
  if (tile) {
    const key = tile.dataset.libKey!;
    if (L.pickCover && folder) {
      L.pickCover = false;
      return void run(() => libApi.cover(p.id, folder.id, key), 'Couverture choisie');
    }
    Object.assign(L, { open: L.open === key ? null : key, editDesc: false, zones: false, removeOne: false });
    return rerender();
  }
  const filter = attr('data-lib-filter');
  if (filter) return L.filter.set(p.id, L.filter.get(p.id) === filter ? 'all' : filter), rerender();
  const tag = attr('data-lib-tag');
  if (tag !== null) return L.tag.set(p.id, L.tag.get(p.id) === tag ? null : tag), rerender();
  const pop = attr('data-lib-pop') as Pop;
  if (pop) {
    L.pop = L.pop === pop ? null : pop;
    rerender();
    return document.querySelector<HTMLInputElement>('.lib-selpop input')?.focus();
  }
  const to = attr('data-lib-move-to');
  if (to !== null) return move(p, selection(p).map((e) => e.key), to === NONE ? null : to);
  const { e: open } = opened(p);
  const untag = attr('data-lib-untag');
  if (untag !== null && open?.m) return void run(() => saveTags(p, open.m!, open.tags.filter((x) => x !== untag)));
  const act = attr('data-lib-act');
  const chosen = selection(p);
  const waitingIn = (list: Entry[]) => list.filter((e) => e.w && !e.scanning).map((e) => e.key);
  const acts: Record<string, () => unknown> = {
    'new-folder': () => {
      L.into = L.pop === 'move' ? chosen.map((e) => e.key) : null;
      setOpen(p.id, ALL);
      L.newFolder = true;
    },
    cancel: () => cancel(),
    'edit-note': () => (L.editNote = true),
    rename: () => Object.assign(L, { rename: true, pop: null }),
    'ask-delete': () => Object.assign(L, { confirmDelete: true, pop: null }),
    delete: () => folder && (setOpen(p.id, ALL), run(() => libApi.deleteFolder(p.id, folder.id), 'Dossier supprimé ; ses visuels restent dans la médiathèque')),
    'pick-cover': () => {
      Object.assign(L, { pickCover: true, pop: null, open: null });
      toast('Clique sur le visuel à prendre comme couverture');
    },
    'cover-this': () => open && folder && run(() => libApi.cover(p.id, folder.id, open.key), 'Couverture du dossier choisie'),
    close: () => Object.assign(L, { open: null, removeOne: false }),
    prev: () => step(p, -1),
    next: () => step(p, 1),
    zones: () => (L.zones = !L.zones),
    'edit-desc': () => (L.editDesc = true),
    'reset-desc': () => open?.m && run(() => libApi.card(p.id, open.key, null, open.tags), 'Description d’Iris remise'),
    unselect: () => {
      selectedOf(p).clear();
      L.pop = null;
    },
    'analyse-scope': () => analyse(p.id, waitingIn(inFolder(entries(p), openFolder(p)))),
    'analyse-one': () => open?.w && analyse(p.id, [open.key]),
    'analyse-sel': () => {
      const files = waitingIn(chosen);
      files.forEach((f) => selectedOf(p).delete(f));
      return analyse(p.id, files);
    },
    'post-folder': () => folder && createPost(p, inFolder(entries(p), folder.id)),
    'post-sel': () => createPost(p, chosen),
    'post-one': () => open && createPost(p, [open]),
    'retry-sync': () => retrySync(p),
    'ask-remove-one': () => (L.removeOne = true),
    'remove-one': () => open && remove(p, [open]),
    'remove-sel': () => remove(p, chosen),
  };
  const fn = act ? acts[act] : undefined;
  if (!fn) return void (closed && rerender());
  if (!(fn() instanceof Promise)) rerender();
  if (act === 'new-folder') document.querySelector<HTMLInputElement>('[data-lib-form="folder"] input')?.focus();
  if (act === 'edit-note' || act === 'edit-desc' || act === 'rename') document.querySelector<HTMLElement>('[data-lib-form] [autofocus]')?.focus();
}

async function onSubmit(ev: SubmitEvent) {
  const form = ev.target as HTMLFormElement;
  const kind = form.dataset.libForm;
  const p = currentProject();
  if (!kind || !p) return;
  ev.preventDefault();
  const data = new FormData(form);
  const field = (name: string) => String(data.get(name) ?? '').trim();
  const folder = p.folders.find((f) => f.id === openFolder(p)) ?? null;
  const done = (...drafts: string[]) => {
    drafts.forEach((n) => L.drafts.delete(n));
    Object.assign(L, { newFolder: false, editNote: false, rename: false, editDesc: false, pop: null });
    rerender();
  };
  if (kind === 'folder') {
    const made = await run(() => libApi.saveFolder(p.id, null, field('name'), field('note')), 'Dossier créé');
    if (!made) return;
    const into = L.into;
    L.into = null;
    setOpen(p.id, made.value.id);
    done('folder-name', 'folder-note');
    if (into?.length) move(p, into, made.value.id);
  } else if (kind === 'note' && folder) {
    if (await run(() => libApi.saveFolder(p.id, folder.id, folder.name, field('note')), 'Note enregistrée : Iris la lira')) done(`note:${folder.id}`);
  } else if (kind === 'rename' && folder) {
    if (await run(() => libApi.saveFolder(p.id, folder.id, field('name'), folder.note ?? ''), 'Dossier renommé')) done(`rename:${folder.id}`);
  } else if (kind === 'desc') {
    const { e } = opened(p);
    if (e?.m && (await run(() => libApi.card(p.id, e.key, field('desc') || null, e.tags), 'Description enregistrée'))) done(`desc:${e.key}`);
  } else if (kind === 'tag-sel' && field('tag')) {
    await addTag(p, selection(p), field('tag'));
    done('tag-sel');
  }
}

export function initLibrary(refresh: () => Promise<void>) {
  L.refresh = refresh;
  document.addEventListener('click', onClick);
  document.addEventListener('submit', (ev) => void onSubmit(ev));
  document.addEventListener('input', (ev) => {
    const el = ev.target as HTMLInputElement;
    const p = currentProject();
    if (!p) return;
    if (el.dataset.libSearch !== undefined) {
      L.search.set(p.id, el.value);
      return applySearch(p);
    }
    if (el.dataset.libDraft) L.drafts.set(el.dataset.libDraft, el.value);
  });
  document.addEventListener('change', (ev) => {
    const el = ev.target as HTMLSelectElement;
    const p = currentProject();
    if (p && el.dataset.libMoveOne) move(p, [el.dataset.libMoveOne], el.value || null);
  });
  document.addEventListener('keydown', (ev) => {
    const p = currentProject();
    const el = ev.target as HTMLElement;
    if (!p || app.route.view !== 'project' || app.route.page !== 'media') return;
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
    if (el.dataset?.libTagIn !== undefined && ev.key === 'Enter') {
      ev.preventDefault();
      const value = (el as HTMLInputElement).value.trim();
      const { e } = opened(p);
      if (value && e) void addTag(p, [e], value).then(() => document.querySelector<HTMLInputElement>('[data-lib-tag-in]')?.focus());
    } else if (ev.key === 'Escape' && (L.open || editing())) {
      // D'abord ce qui est en cours (formulaire, menu, choix de la couverture), puis la fiche.
      if (editing()) cancel();
      else L.open = null;
      rerender();
    } else if (!typing && L.open && (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft')) step(p, ev.key === 'ArrowRight' ? 1 : -1);
  });
  // Ranger en glissant : des vignettes (ou toute la sélection) vers un dossier, dans le menu ou sur l'étagère.
  document.addEventListener('dragstart', (ev) => {
    const tile = (ev.target as HTMLElement).closest?.<HTMLElement>('[data-lib-key]');
    const p = currentProject();
    if (!tile || !p) return;
    const key = tile.dataset.libKey!;
    L.drag = selectedOf(p).has(key) ? selection(p).map((e) => e.key) : [key];
    ev.dataTransfer?.setData('text/plain', L.drag.join('\n'));
    document.body.classList.add('lib-dragging');
  });
  const unmark = (keep?: Element | null) => document.querySelectorAll('.lib-drop-on').forEach((x) => x !== keep && x.classList.remove('lib-drop-on'));
  document.addEventListener('dragover', (ev) => {
    const target = (ev.target as HTMLElement).closest?.('[data-lib-drop]');
    unmark(target);
    if (!target || !L.drag) return;
    ev.preventDefault();
    target.classList.add('lib-drop-on');
  });
  document.addEventListener('dragend', () => {
    document.body.classList.remove('lib-dragging');
    unmark();
    L.drag = null;
  });
  document.addEventListener('drop', (ev) => {
    const target = (ev.target as HTMLElement).closest?.<HTMLElement>('[data-lib-drop]');
    const p = currentProject();
    if (!target || !L.drag || !p) return;
    ev.preventDefault();
    const to = target.dataset.libDrop!;
    const keys = L.drag;
    L.drag = null;
    document.body.classList.remove('lib-dragging');
    unmark();
    move(p, keys, to === NONE ? null : to);
  });
}
