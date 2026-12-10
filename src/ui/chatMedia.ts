import { invoke } from '@tauri-apps/api/core';
import { chat } from './chatState';
import { clipTime, esc, fileUrl } from './format';
import { icon, type IconName } from './icons';
import { mediaUrl, nameOf, openViewer, type Kind, type MediaFile } from './viewer';

/**
 * Images, vidéos et sons dans le fil de l'assistant : ceux que Claude a créés, ceux qu'il cite par leur
 * chemin, ceux que l'utilisateur joint. Une vignette s'ouvre en grand (viewer.ts) ; un son s'écoute sur
 * place, dans un lecteur à part du fil, qui se redessine à chaque étape de Claude sans couper l'écoute.
 */

type Cited = { cite: string; folder: boolean; files: MediaFile[] };

const EXT: Record<Kind, string> = { image: 'png|jpe?g|webp|gif|svg', video: 'mp4|mov|m4v|webm', audio: 'mp3|wav|m4a|aac|flac|aiff' };
const ANY = `(?:${Object.values(EXT).join('|')})`;
const MEDIA = new RegExp(`\\.${ANY}$`, 'i');
/** Un chemin ou un nom de média écrit tel quel dans une phrase. */
const BARE = new RegExp(`[^\\s"'\`«»()<>\\[\\]{},;]+\\.${ANY}(?![\\w/-])`, 'gi');
const KINDS: Record<Kind, { icon: IconName; names: [string, string] }> = {
  image: { icon: 'image', names: ['image', 'images'] },
  video: { icon: 'clapper', names: ['vidéo', 'vidéos'] },
  audio: { icon: 'music', names: ['son', 'sons'] },
};
/** Vignettes d'un même bloc ; les suivantes se voient en grand. */
const SHOWN = 12;
/** Un dossier cité montre ses vignettes jusque-là ; plus fourni, il s'ouvre seulement d'un clic. */
const FOLDER_SHOWN = 6;

export const isMedia = (path: string) => MEDIA.test(path);
const kindOf = (path: string) => (Object.keys(EXT) as Kind[]).find((k) => new RegExp(`\\.(?:${EXT[k]})$`, 'i').test(path)) ?? 'image';

/* ——— Ce que désignent les chemins ——— */

let context = '';
const found = new Map<string, Cited>();
const wanted = new Set<string>();
const ratios = new Map<string, number>();
const durations = new Map<string, number>();

const look = (cite: string): Cited | undefined => {
  if (context !== chat.context) {
    context = chat.context;
    found.clear();
    wanted.clear();
  }
  const c = found.get(cite);
  if (!c) wanted.add(cite);
  return c;
};

/** Un fichier créé ou joint : null s'il n'existe plus, undefined le temps de le savoir. */
const fileAt = (path: string): MediaFile | null | undefined => {
  const c = look(path);
  return c && (c.files[0] ?? null);
};
const guess = (path: string): MediaFile => ({ path, kind: kindOf(path), stamp: 0, poster: null });

async function ask(cites: string[]): Promise<boolean> {
  const asked = chat.context;
  const answers = await invoke<Cited[]>('chat_media', { context: asked, cites }).catch(() =>
    cites.map((cite): Cited => ({ cite, folder: false, files: cite.startsWith('/') && isMedia(cite) ? [guess(cite)] : [] })),
  );
  if (asked !== chat.context || asked !== context) return false;
  const changed = answers.filter((a) => JSON.stringify(a) !== JSON.stringify(found.get(a.cite)));
  changed.forEach((a) => found.set(a.cite, a));
  return changed.some((a) => a.files.length > 0 || isMedia(a.cite));
}

/** Cherche les chemins rencontrés au dernier rendu ; `again` redessine s'il y a du nouveau. */
export async function resolveMedia(again: () => void) {
  const cites = [...wanted];
  wanted.clear();
  if (cites.length && (await ask(cites))) again();
}

/** Fin d'une réponse : des fichiers déjà cités ont pu être créés, refaits ou supprimés. */
export async function refreshMedia(again: () => void) {
  if (found.size && (await ask([...found.keys()]))) again();
}

/** Ces fichiers viennent d'être (re)faits : leur date est à relire. */
export const forgetMedia = (paths: string[]) => paths.forEach((p) => found.delete(p));

/* ——— Vignettes et lecteurs ——— */

const key = (f: MediaFile) => `${f.path}@${f.stamp}`;

/** « 2 vidéos · 1 son » */
const countText = (files: MediaFile[]) =>
  (Object.keys(KINDS) as Kind[])
    .map((k) => [files.filter((f) => f.kind === k).length, KINDS[k].names] as const)
    .filter(([n]) => n)
    .map(([n, [one, many]]) => `${n} ${n > 1 ? many : one}`)
    .join(' · ');

const setOf = (files: MediaFile[]) => `data-cm-set="${esc(JSON.stringify(files))}"`;

function tile(f: MediaFile) {
  const name = nameOf(f.path);
  const url = esc(mediaUrl(f));
  const length = durations.get(key(f));
  // L'affiche du rendu dit mieux la vidéo que sa première image ; le lecteur caché en donne la durée.
  const cover = f.kind === 'image' ? url : f.poster && esc(`${fileUrl(f.poster)}?v=${f.stamp}`);
  const view =
    (cover ? `<img src="${cover}" alt="" />` : '') +
    (f.kind === 'video'
      ? `<video src="${url}#t=0.1" preload="metadata" muted playsinline tabindex="-1" ${cover ? 'hidden' : ''}></video>
         <span class="cm-badge">${icon('play', 18)}</span><span class="cm-length" data-cm-length>${length ? clipTime(length) : ''}</span>`
      : '');
  return `<button type="button" class="cm-tile" data-cm-key="${esc(key(f))}" data-cm-open="${esc(f.path)}" style="--ratio: ${ratios.get(key(f)) ?? 1}" title="${esc(name)}" aria-label="Voir ${esc(name)} en grand">
    <span class="cm-frame">${view}</span><span class="cm-name">${esc(name)}</span></button>`;
}

function soundRow(f: MediaFile) {
  const name = nameOf(f.path);
  const on = P.file && key(P.file) === key(f) ? P.audio : null;
  const length = durations.get(key(f)) ?? 0;
  const playing = !!on && !on.paused;
  const at = on && length ? Math.round((on.currentTime / length) * 1000) : 0;
  return `<div class="cm-sound ${playing ? 'on' : ''}" data-cm-key="${esc(key(f))}" data-cm-sound="${esc(JSON.stringify(f))}">
    <button type="button" class="cm-play" data-cm-play aria-label="${playing ? 'Pause' : 'Écouter'} ${esc(name)}">${icon(playing ? 'pause' : 'play', 14)}</button>
    <span class="cm-sound-body"><button type="button" class="cm-name" data-cm-open="${esc(f.path)}" title="${esc(name)}">${esc(name)}</button>
      <input type="range" min="0" max="1000" value="${at}" style="--at: ${at / 10}%" data-cm-seek aria-label="Position dans ${esc(name)}" /></span>
    <span class="cm-time"><span data-cm-now>${clipTime(on?.currentTime ?? 0)}</span> / <span data-cm-length>${length ? clipTime(length) : '–:––'}</span></span>
    <audio src="${esc(mediaUrl(f))}" preload="metadata" hidden></audio>
  </div>`;
}

/** Les médias d'un bloc : vignettes d'abord, puis les sons ; `gone` nomme ceux qui n'existent plus. */
function strip(files: MediaFile[], label: string, gone: string[] = []) {
  if (!files.length && !gone.length) return '';
  const seen = files.filter((f) => f.kind !== 'audio');
  const sounds = files.filter((f) => f.kind === 'audio');
  const more = seen.length - SHOWN;
  return `<div class="cm-strip" ${setOf([...seen, ...sounds])}>
    <p class="req-label">${icon(KINDS[(seen[0] ?? sounds[0])?.kind ?? 'image'].icon, 13)} ${esc([label, countText(files)].filter(Boolean).join(' · '))}</p>
    ${seen.length ? `<div class="cm-tiles">${seen.slice(0, SHOWN).map(tile).join('')}${more > 0 ? `<button type="button" class="cm-more" data-cm-open="${esc(seen[SHOWN].path)}">+ ${more}</button>` : ''}</div>` : ''}
    ${sounds.map(soundRow).join('')}
    ${gone.map((p) => `<p class="req-hint">${esc(nameOf(p))} n’existe plus à cet endroit.</p>`).join('')}
  </div>`;
}

/** Ce que Claude a créé pendant un tour. */
export function madeView(paths: string[]) {
  const files = paths.map(fileAt);
  const visuals = files.some((f) => f && f.kind !== 'audio' && /\/generated\/[^/]+$/.test(f.path));
  return (
    strip(files.filter((f) => !!f), 'Créé par Claude', paths.filter((_, i) => files[i] === null)) +
    (visuals ? '<p class="req-hint">Dans le dossier generated du projet : « Analyser les nouveaux visuels », dans la médiathèque, permet de s’en servir dans les vidéos.</p>' : '')
  );
}

/* ——— Le texte de Claude ——— */

const local = (url: string | null) => !!url && !/^(?!file:)[a-z][\w+.-]*:|^#|^\/\//i.test(url);
const decoded = (url: string) => {
  try {
    return decodeURI(url);
  } catch {
    return url;
  }
};

const fragment = (html: string) => {
  const t = document.createElement('template');
  t.innerHTML = html;
  return t.content;
};

/** Le nom suffit à la lecture ; le chemin complet est dans l'infobulle. */
const shortPath = (cite: string) => cite.replace(/\/+$/, '').split('/').pop() + (cite.endsWith('/') ? '/' : '');

/** Un chemin cité devient un bouton : il ouvre le fichier, ou les médias du dossier. */
const mention = (c: Cited, inner = esc(shortPath(c.cite))) =>
  `<button type="button" class="cm-cite" data-cm-open="${esc(c.files[0].path)}" ${setOf(c.files)} title="${esc(c.folder ? `${c.cite} · ${countText(c.files)}` : c.cite)}">${icon(c.folder ? 'folder' : KINDS[c.files[0].kind].icon, 12)}${inner}</button>`;

/** Un chemin seul (le fichier que Claude a ouvert) : cliquable s'il désigne un média. */
export function pathView(path: string) {
  const c = isMedia(path) ? look(path) : undefined;
  return c?.files.length ? mention(c, esc(path)) : esc(path);
}

/** Les médias cités dans un tour, sans ceux qu'il montre déjà (`made`) : en bas du tour, où ils restent quand Claude ajoute un message. */
export const citedView = (cited: Map<string, MediaFile>, made: Set<string>) => strip([...cited.values()].filter((f) => !made.has(f.path)), '');

/** Le HTML d'un message de Claude, ses chemins de médias rendus cliquables ; `cited` reçoit ces médias. */
export function withMedia(html: string, cited = new Map<string, MediaFile>()) {
  // Ni chemin, ni nom de média : rien à chercher.
  if (!/[^<]\/|<img/.test(html) && html.search(BARE) < 0) return `<div class="md">${html}</div>`;
  const body = fragment(html);
  const use = (cite: string) => {
    const c = look(cite);
    if (!c?.files.length) return null;
    if (!c.folder || c.files.length <= FOLDER_SHOWN) c.files.forEach((f) => cited.set(f.path, f));
    return c;
  };
  for (const img of body.querySelectorAll('img')) {
    const src = img.getAttribute('src');
    if (!local(src)) continue;
    use(decoded(src!));
    // L'image est montrée en bas du tour, avec les autres : ici, son nom.
    img.replaceWith(fragment(`<code>${esc(decoded(src!))}</code>`));
  }
  for (const a of body.querySelectorAll('a')) {
    const href = a.getAttribute('href');
    const c = local(href) && !a.closest('button') ? use(decoded(href!)) : null;
    if (c) a.replaceWith(fragment(mention(c, esc(a.textContent))));
  }
  for (const code of body.querySelectorAll('code')) {
    const text = code.textContent ?? '';
    if (text.length > 400 || !(text.includes('/') || isMedia(text)) || code.closest('pre, button, a')) continue;
    const c = use(text);
    if (c) code.replaceWith(fragment(mention(c)));
  }
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  for (const node of texts) {
    if (node.parentElement?.closest('pre, code, button, a')) continue;
    let touched = false;
    const out = esc(node.data).replace(BARE, (cite) => {
      const c = use(cite);
      touched ||= !!c;
      return c ? mention(c) : cite;
    });
    if (touched) node.replaceWith(fragment(out));
  }
  const box = document.createElement('div');
  box.append(body);
  return `<div class="md">${box.innerHTML}</div>`;
}

/* ——— Le fil se redessine : les médias déjà chargés restent ——— */

/** Redessine `el` en y remettant les vignettes et lecteurs déjà là : rien ne recharge ni ne clignote. */
export function repaint(el: HTMLElement, html: string) {
  const old = new Map<string, Element[]>();
  for (const n of el.querySelectorAll<HTMLElement>('[data-cm-key]')) old.set(n.dataset.cmKey!, [...(old.get(n.dataset.cmKey!) ?? []), n]);
  el.innerHTML = html;
  for (const n of el.querySelectorAll<HTMLElement>('[data-cm-key]')) {
    const same = old.get(n.dataset.cmKey!)?.shift();
    if (same) n.replaceWith(same);
  }
}

/* ——— Écoute sur place ——— */

const P = { file: null as MediaFile | null, audio: null as HTMLAudioElement | null };

const rows = (f: MediaFile) => [...document.querySelectorAll<HTMLElement>('.cm-sound')].filter((r) => r.dataset.cmKey === key(f));

function paintSound(f: MediaFile, audio: HTMLAudioElement) {
  const all = rows(f);
  // Le lecteur n'est plus à l'écran (autre page, autre conversation) : le son s'arrête avec lui.
  if (!audio.paused && !all.some((r) => r.offsetParent)) return audio.pause();
  const length = audio.duration || durations.get(key(f)) || 0;
  for (const row of all) {
    row.classList.toggle('on', !audio.paused);
    const play = row.querySelector<HTMLElement>('[data-cm-play]')!;
    const state = audio.paused ? 'Écouter' : 'Pause';
    if (!play.ariaLabel?.startsWith(state)) {
      play.innerHTML = icon(audio.paused ? 'play' : 'pause', 14);
      play.ariaLabel = `${state} ${nameOf(f.path)}`;
    }
    row.querySelector('[data-cm-now]')!.textContent = clipTime(audio.currentTime);
    const seek = row.querySelector<HTMLInputElement>('[data-cm-seek]')!;
    seek.value = String(length ? Math.round((audio.currentTime / length) * 1000) : 0);
    seek.style.setProperty('--at', `${Number(seek.value) / 10}%`);
  }
}

export const pauseSound = () => P.audio?.pause();

function soundOf(f: MediaFile) {
  if (P.file && P.audio && key(P.file) === key(f)) return P.audio;
  pauseSound();
  const audio = new Audio(mediaUrl(f));
  for (const ev of ['play', 'pause', 'timeupdate', 'ended']) audio.addEventListener(ev, () => paintSound(f, audio));
  Object.assign(P, { file: f, audio });
  return audio;
}

const rowFile = (t: Element) => JSON.parse(t.closest<HTMLElement>('[data-cm-sound]')!.dataset.cmSound!) as MediaFile;

function open(t: HTMLElement) {
  const path = t.dataset.cmOpen!;
  // Les flèches passent d'un média à l'autre dans le bloc du clic, sinon dans celui du tour qui le montre.
  const around = t.closest<HTMLElement>('.steps-body, .turn, .bubble, .composer')?.querySelectorAll<HTMLElement>('.cm-strip[data-cm-set], .file-chips[data-cm-set]') ?? [];
  const own = t.closest<HTMLElement>('[data-cm-set]');
  const sets = [own, ...around].filter((e) => e !== null).map((e) => JSON.parse(e.dataset.cmSet!) as MediaFile[]);
  const having = sets.filter((s) => s.some((f) => f.path === path));
  const set = having.sort((a, b) => b.length - a.length)[0] ?? [fileAt(path) ?? guess(path)];
  pauseSound();
  openViewer(set, Math.max(0, set.findIndex((f) => f.path === path)));
}

/** Les pièces jointes qui s'ouvrent en grand, pour passer de l'une à l'autre. */
export const attachedSet = (paths: string[]) => {
  const files = paths.filter(isMedia).map(fileAt).filter((f) => !!f);
  return files.length ? setOf(files) : '';
};

/** `keepDown` garde le fil en bas quand une vignette prend sa vraie largeur. */
export function initChatMedia(log: HTMLElement, keepDown: (change: () => void) => void) {
  document.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t.closest('[data-cm-play]')) {
      const audio = soundOf(rowFile(t));
      if (audio.paused) void audio.play().catch(() => {});
      else audio.pause();
      return;
    }
    const el = t.closest<HTMLElement>('[data-cm-open]');
    if (el) open(el);
  });
  log.addEventListener('input', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (!t.matches('[data-cm-seek]')) return;
    const f = rowFile(t);
    const audio = soundOf(f);
    const length = audio.duration || durations.get(key(f)) || 0;
    if (length) audio.currentTime = (Number(t.value) / 1000) * length;
    t.style.setProperty('--at', `${Number(t.value) / 10}%`);
  });
  // Dimensions et durées, lues du fichier (ces événements ne remontent pas : capture).
  const measured = (ev: Event) => {
    const t = ev.target as HTMLElement;
    const box = t.closest?.<HTMLElement>('[data-cm-key]');
    if (!box) return;
    const id = box.dataset.cmKey!;
    if (t instanceof HTMLMediaElement && Number.isFinite(t.duration)) {
      durations.set(id, t.duration);
      box.querySelector('[data-cm-length]')!.textContent = clipTime(t.duration);
    }
    const [w, h] = t instanceof HTMLImageElement ? [t.naturalWidth, t.naturalHeight] : t instanceof HTMLVideoElement ? [t.videoWidth, t.videoHeight] : [0, 0];
    if (!w || !h) return;
    const ratio = Math.min(2, Math.max(0.5, w / h));
    ratios.set(id, ratio);
    keepDown(() => box.style.setProperty('--ratio', String(ratio)));
  };
  log.addEventListener('load', measured, true);
  log.addEventListener('loadedmetadata', measured, true);
}
