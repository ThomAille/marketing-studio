import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { open as chooseFiles } from '@tauri-apps/plugin-dialog';
import { revealItemInDir } from '@tauri-apps/plugin-opener';
import { attachToChat, chatDropHint } from './chatFiles';
import { clipTime, esc } from './format';
import { icon } from './icons';
import { importFolder } from './library';
import { app, currentProject, rerender, toast } from './state';

/**
 * La médiathèque, partagée par sa page et par l'Atelier : ajouter des fichiers (bouton ou
 * glisser-déposer depuis le Finder), voir ceux qui attendent une analyse, et ceux que Claude regarde.
 */

/** `poster` et `duration` : seulement pour un clip vidéo. */
export type Waiting = { file: string; path: string; width: number; height: number; poster: string | null; duration: number | null; folder: string | null };
type Imported = { files: string[]; skipped: { name: string; reason: string }[] };

const mediaApi = {
  importFiles: (gameId: string, paths: string[], folder: string | null) => invoke<Imported>('media_import', { gameId, paths, folder }),
  candidates: (gameId: string) => invoke<Waiting[]>('media_candidates', { gameId }),
  scan: (gameId: string, files: string[] | null) => invoke<void>('scan_media', { gameId, files }),
  download: (gameId: string, file: string) => invoke<string>('media_download', { gameId, file }),
};

export const EXTENSIONS = ['png', 'jpg', 'jpeg', 'heic', 'heif', 'webp', 'tif', 'tiff', 'avif', 'gif', 'bmp'];
const VIDEOS = ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi'];

const M = {
  /** Fichiers que Claude regarde, par projet. */
  analysing: new Map<string, Set<string>>(),
  /** Fichiers pas encore analysés, par projet (chargés à la demande). */
  waiting: new Map<string, Waiting[]>(),
  loading: new Set<string>(),
  checked: new Set<string>(),
  refresh: (async () => {}) as () => Promise<void>,
};

/** Les fichiers que Claude regarde en ce moment. */
export const analysingOf = (project: string) => {
  let set = M.analysing.get(project);
  if (!set) M.analysing.set(project, (set = new Set()));
  return set;
};

async function loadWaiting(project: string) {
  if (M.loading.has(project)) return;
  M.loading.add(project);
  try {
    M.waiting.set(project, await mediaApi.candidates(project));
  } catch (e) {
    toast(String(e), 'error');
    M.waiting.set(project, []);
  }
  M.loading.delete(project);
  rerender();
}

/** Des fichiers en attente supprimés de la médiathèque : la liste les oublie. */
export function dropWaiting(project: string, files: string[]) {
  const list = M.waiting.get(project);
  if (list) M.waiting.set(project, list.filter((w) => !files.includes(w.file)));
}

/** Les fichiers en attente du projet ; null pendant le premier chargement. */
export function waitingOf(project: string): Waiting[] | null {
  const list = M.waiting.get(project);
  if (!list) void loadWaiting(project);
  return list ?? null;
}

/**
 * Les images pas encore analysées qu'un post peut déjà prendre : celles de Codex (`@generated/…`) et les
 * fichiers ajoutés (`@medias/…`). Null pendant le premier chargement.
 */
export function pickableWaiting(project: string): Waiting[] | null {
  const list = waitingOf(project);
  return list && list.filter((w) => w.duration == null && /^@(generated|medias)\//.test(w.file));
}

/**
 * Les vignettes à choisir des images pas encore analysées, pour un éditeur (`attr` : data-tp-use, data-cs-use) ;
 * `selected` : l'image déjà choisie. Vide s'il n'y en a pas.
 */
export function waitingPicks(project: string, attr: string, selected: string | null | undefined, filter: string) {
  const list = pickableWaiting(project);
  if (!list) return '<p class="pick-label">Recherche des nouvelles images…</p>';
  const q = filter.trim().toLowerCase();
  const label = (w: Waiting) => (w.file.startsWith('@generated/') ? `Codex · ${shortName(w.file)}` : shortName(w.file));
  const shown = list.filter((w) => !q || label(w).toLowerCase().includes(q));
  if (!shown.length) return '';
  return `<p class="pick-label">Nouvelles · pas encore analysées</p>${shown
    .map(
      (w) => `<button class="pick ${selected === w.file ? 'on' : ''}" ${attr}="${esc(w.file)}" title="${esc(label(w))} · ${w.width}×${w.height}">
        <span class="atelier-thumb cs-pick-thumb"><img src="${convertFileSrc(w.path)}" alt="" loading="lazy" /></span><span class="pick-text">${esc(label(w))}</span></button>`,
    )
    .join('')}`;
}

/** Une copie du fichier dans Téléchargements, montrée dans le Finder. */
export async function downloadMedia(project: string, file: string) {
  try {
    const path = await mediaApi.download(project, file);
    void revealItemInDir(path);
    toast(`Copié dans Téléchargements : ${path.split('/').pop()}`);
  } catch (e) {
    toast(String(e), 'error');
  }
}

/** Le bouton « Télécharger » d'un élément de la médiathèque (son id, ou son fichier s'il attend l'analyse). */
export const downloadButton = (project: string, file: string, compact = false) =>
  `<button class="${compact ? 'icon-btn media-dl' : 'ghost small'}" data-media-download="${esc(project)}|${esc(file)}" title="Une copie dans Téléchargements">${icon('download', compact ? 12 : 13)}${compact ? '' : ' Télécharger'}</button>`;

const forget = (project: string) => {
  M.waiting.delete(project);
};

/** Relit les fichiers en attente au prochain affichage (une image de Codex vient peut-être d'arriver). */
export const refreshWaiting = (project: string) => forget(project);

/** Claude regarde ces fichiers (tous les nouveaux si `files` est null). */
export async function analyse(project: string, files: string[] | null) {
  const set = analysingOf(project);
  const all = files ?? (waitingOf(project) ?? []).map((w) => w.file);
  all.forEach((f) => set.add(f));
  all.forEach((f) => M.checked.delete(`${project}|${f}`));
  rerender();
  try {
    await mediaApi.scan(project, files);
  } catch (e) {
    all.forEach((f) => set.delete(f));
    toast(String(e), 'error');
    rerender();
  }
}

/** Fin d'une analyse (évènement "media-finished"). */
export function mediaFinished(r: { gameId: string; files?: string[] | null }) {
  const set = analysingOf(r.gameId);
  if (r.files) r.files.forEach((f) => set.delete(f));
  else set.clear();
  forget(r.gameId);
}

/**
 * Copie des fichiers dans la médiathèque du projet, rangés dans le dossier ouvert ; Claude les analyse
 * aussitôt. Renvoie les fichiers ajoutés (`@medias/…`).
 */
export async function addFiles(project: string, paths: string[]): Promise<string[]> {
  if (!paths.length) return [];
  let files: string[] = [];
  const folder = importFolder(project);
  toast(`Ajout de ${paths.length > 1 ? `${paths.length} éléments` : 'l’élément'}${folder ? ` dans « ${folder.name} »` : ''}…`);
  try {
    const r = await mediaApi.importFiles(project, paths, folder?.id ?? null);
    files = r.files;
    r.files.forEach((f) => analysingOf(project).add(f));
    const added = r.files.length;
    const skipped = r.skipped.map((s) => `${s.name} : ${s.reason}`);
    if (added) toast(`${added} fichier${added > 1 ? 's' : ''} ajouté${added > 1 ? 's' : ''} : Iris les regarde${skipped.length ? ` · ${skipped.length} ignoré${skipped.length > 1 ? 's' : ''} (${skipped.join(' ; ')})` : ''}`);
    else toast(skipped.length ? `Rien d’ajouté — ${skipped.join(' ; ')}` : 'Rien d’ajouté', 'error');
  } catch (e) {
    toast(String(e), 'error');
  }
  forget(project);
  await M.refresh();
  return files;
}

async function pickAndAdd(project: string) {
  const chosen = await chooseFiles({ multiple: true, title: 'Ajouter à la médiathèque', filters: [{ name: 'Images et vidéos', extensions: [...EXTENSIONS, ...VIDEOS] }] });
  if (chosen) await addFiles(project, Array.isArray(chosen) ? chosen : [chosen]);
}

// ---------------------------------------------------------------- vues

/** Bouton d'ajout et rappel du glisser-déposer ; `folder` : le dossier qui les reçoit. */
export const addBox = (compact: boolean, folder?: string) => `<div class="media-add ${compact ? 'compact' : ''}">
    <button class="small" data-media-add>${icon('plus', 14)} ${folder ? `Ajouter dans « ${esc(folder)} »` : 'Ajouter des fichiers'}</button>
    <span class="muted">ou glisse-les ici depuis le Finder (images, photos d’iPhone, clips vidéo)</span>
  </div>`;

/** Le badge d'un clip sur sa vignette : sa durée. */
export const clipBadge = (seconds: number) => `<span class="clip-badge">${icon('play', 10)}${clipTime(seconds)}</span>`;

const waitThumb = (w: Waiting, box: string) =>
  `<span class="wait-thumb"><img src="${convertFileSrc(w.poster ?? w.path)}" alt="" loading="lazy" />${w.duration != null ? clipBadge(w.duration) : ''}${box}</span>`;

const shortName = (file: string) => file.replace(/^@(medias|generated)\//, '').split('/').pop() ?? file;

/** Ce que Claude regarde, puis les fichiers pas encore analysés, à cocher. */
export function waitingBlock(project: string) {
  const list = waitingOf(project);
  if (!list) return '';
  const busy = analysingOf(project);
  const now = list.filter((w) => busy.has(w.file));
  const rest = list.filter((w) => !busy.has(w.file));
  const pending = [...busy].filter((f) => !list.some((w) => w.file === f)).length;
  const checked = rest.filter((w) => M.checked.has(`${project}|${w.file}`));
  const watching = now.length || pending
    ? `<div class="media-busy"><p><span class="spinner"></span> Iris regarde ${now.length + pending} visuel${now.length + pending > 1 ? 's' : ''} : description, genre, cadrages et passages des clips…</p>
        <div class="wait-grid">${now.map((w) => `<span class="wait-item busy" title="${esc(shortName(w.file))}">${waitThumb(w, '')}</span>`).join('')}</div></div>`
    : '';
  const waiting = rest.length
    ? `<div class="media-waiting">
        <p><strong>${rest.length} visuel${rest.length > 1 ? 's' : ''} pas encore analysé${rest.length > 1 ? 's' : ''}</strong>
          <span class="muted">coche ceux à faire entrer dans la médiathèque</span></p>
        <div class="wait-grid">${rest
          .map((w) => {
            const on = M.checked.has(`${project}|${w.file}`);
            return `<label class="wait-item ${on ? 'on' : ''}" title="${esc(shortName(w.file))} · ${w.width}×${w.height}">${waitThumb(w, `<input type="checkbox" data-media-check="${esc(project)}|${esc(w.file)}" ${on ? 'checked' : ''} />${downloadButton(project, w.file, true)}`)}</label>`;
          })
          .join('')}</div>
        <div class="row">
          <button class="small ${checked.length ? 'primary' : ''}" data-media-analyse="${esc(project)}" ${checked.length ? '' : 'disabled'}>${icon('sparkles', 13)} Analyser ${checked.length ? `la sélection (${checked.length})` : 'la sélection'}</button>
          <button class="ghost small" data-media-check-all="${esc(project)}">${checked.length === rest.length ? 'Tout décocher' : 'Tout cocher'}</button>
        </div>
      </div>`
    : '';
  return watching + waiting;
}

// ---------------------------------------------------------------- évènements

/** Le projet qui reçoit un dépôt de fichiers : sa médiathèque ou son atelier est affiché. */
const dropTarget = () => {
  const r = app.route;
  return r.view === 'project' && (r.page === 'media' || r.page === 'atelier') ? currentProject() : null;
};

function dropOverlay(show: boolean) {
  let el = document.getElementById('media-drop');
  const p = show ? dropTarget() : null;
  if (!p) return el?.classList.remove('show');
  if (!el) {
    el = document.createElement('div');
    el.id = 'media-drop';
    document.body.appendChild(el);
  }
  const folder = importFolder(p.id);
  el.innerHTML = `<div>${icon('image', 30)}<p>Dépose pour ajouter à la médiathèque de <strong>${esc(p.name)}</strong>${folder ? `, dans « ${esc(folder.name)} »` : ''}</p><span>Iris regarde chaque image ou clip et propose ses cadrages</span></div>`;
  el.classList.add('show');
}

const dropped: ((project: string, files: string[]) => void)[] = [];
/** Après un dépôt de fichiers dans la médiathèque : l'éditeur ouvert peut s'en servir (l'image d'un post texte). */
export const onMediaDropped = (fn: (project: string, files: string[]) => void) => dropped.push(fn);

export async function initMedia(refresh: () => Promise<void>) {
  M.refresh = refresh;
  document.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    const p = currentProject();
    if (t.closest('[data-media-add]') && p) return void pickAndAdd(p.id).catch((e) => toast(String(e), 'error'));
    const dl = t.closest<HTMLElement>('[data-media-download]');
    if (dl) {
      // Dans une vignette à cocher : le clic télécharge, il ne coche pas.
      ev.preventDefault();
      const [project, ...file] = dl.dataset.mediaDownload!.split('|');
      return void downloadMedia(project, file.join('|'));
    }
    const go = t.closest<HTMLElement>('[data-media-analyse]');
    if (go) {
      const project = go.dataset.mediaAnalyse!;
      const files = [...M.checked].filter((k) => k.startsWith(`${project}|`)).map((k) => k.slice(project.length + 1));
      if (files.length) void analyse(project, files);
      return;
    }
    const all = t.closest<HTMLElement>('[data-media-check-all]');
    if (all) {
      const project = all.dataset.mediaCheckAll!;
      const busy = analysingOf(project);
      const rest = (M.waiting.get(project) ?? []).filter((w) => !busy.has(w.file)).map((w) => `${project}|${w.file}`);
      const every = rest.every((k) => M.checked.has(k));
      rest.forEach((k) => (every ? M.checked.delete(k) : M.checked.add(k)));
      rerender();
    }
  });
  document.addEventListener('change', (ev) => {
    const box = ev.target as HTMLInputElement;
    const key = box.dataset.mediaCheck;
    if (!key) return;
    if (box.checked) M.checked.add(key);
    else M.checked.delete(key);
    rerender();
  });
  window.addEventListener('focus', () => {
    const p = dropTarget();
    if (p) forget(p.id);
  });
  await getCurrentWebview().onDragDropEvent((ev) => {
    const e = ev.payload;
    // Sur la page de l'assistant, les fichiers déposés se joignent à la conversation.
    const toChat = app.route.view === 'assistant';
    if (e.type === 'enter') {
      dropOverlay(e.paths.length > 0);
      chatDropHint(toChat && e.paths.length > 0);
    } else if (e.type === 'leave') {
      dropOverlay(false);
      chatDropHint(false);
    } else if (e.type === 'drop') {
      dropOverlay(false);
      chatDropHint(false);
      const p = dropTarget();
      if (p && e.paths.length) void addFiles(p.id, e.paths).then((files) => dropped.forEach((fn) => fn(p.id, files)));
      else if (toChat && e.paths.length) void attachToChat(e.paths);
      else if (e.paths.length) toast('Ouvre la médiathèque ou l’atelier d’un projet pour y ajouter des fichiers, ou Discuter pour les joindre à la conversation.', 'error');
    }
  });
}

