// Quand un contenu part : le même choix pour la vidéo, le carrousel, l'image, la story et le post texte
// (moment.rs). Trois endroits, les mêmes mots partout : « Quand » (onglet Publication), le bouton « Valider ▾ »
// (il dit le moment, et permet d'en changer), puis « Changer le moment ▾ » une fois le contenu validé.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Draft, Project } from './api';
import type { CarouselDetail } from './carouselApi';
import { item, menu, validateMenu, whenAt, whenOption } from './editorBar';
import { dateShort, esc, localInput, todayIso } from './format';
import { icon } from './icons';
import { app, toast } from './state';
import { accountOf, connectionOf, isDirect, modeOf } from './direct';
import { VIDEO_NETS } from './kinds';
import { netName } from './posts';

/** Ce qu'un choix a donné : validé ou seulement noté, sa date (absente : en stock, ou à son tour dans la file). */
export type WhenSet = { validated: boolean; at: string | null; stock: boolean; postId: string | null };
export type Sent = { id: string; place: string | null; error: string | null };

export const whenApi = {
  /** `when` : maintenant, libre, suite, stock, ou « 2026-12-18T18:00 » ; null : le moment qu'il a déjà. */
  set: (gameId: string, id: string, when: string | null, validate: boolean) => invoke<WhenSet>('content_when', { gameId, id, when, validate }),
  unvalidate: (gameId: string, id: string) => invoke<void>('content_unvalidate', { gameId, id }),
  toPhone: (gameId: string, ids: string[]) => invoke<Sent[]>('content_to_phone', { gameId, ids }),
  caption: (gameId: string, id: string) => invoke<string>('content_caption', { gameId, id }),
  /** Programmé par l'utilisateur lui-même, dans l'app du réseau, à cette heure. */
  outside: (gameId: string, id: string, at: string) => invoke<void>('content_outside', { gameId, id, at }),
  published: (gameId: string, id: string) => invoke<void>('content_published', { gameId, id }),
};

/** Un contenu, vu par son moment. */
export type Moment = {
  gameId: string;
  id: string;
  format: string;
  state: 'open' | 'validated' | 'done';
  /** « maintenant », « stock », une date (ISO) ; null : le prochain créneau libre. */
  when: string | null;
  /** Le prochain créneau libre (null : le projet n'en a pas ; absent : pas calculé ici). */
  free?: string | null;
  /** Là où l'app publie seule : le créneau de la fin de la file, et celui que la vidéo a déjà dans la file. */
  last?: string | null;
  place?: string | null;
  queue?: boolean;
  /** Sa date est passée sans qu'il parte. */
  missed?: string | null;
  /** Programmé par l'utilisateur dans l'app du réseau. */
  outside?: boolean;
  nets: string[];
  /** Ceux qu'il finit lui-même dans leur app (un brouillon l'y attend). */
  yours?: string[];
  /** L'utilisateur le publie lui-même partout (l'app le lui prépare). */
  byHand: boolean;
  /** Ce qui se passe quand il part, en une phrase. */
  now: string;
  /** « Repasser à valider » est possible. */
  back: boolean;
};

/** Comment une vidéo part, réseau par réseau : par Iris, ou préparée pour que tu la finisses. */
export function videoRoutes(p: Project): { net: string; iris: boolean; text: string }[] {
  return p.platforms.filter((n) => VIDEO_NETS.has(n)).map((net) => {
    if (p.validation === 'hand') return { net, iris: false, text: 'elle arrive dans Photos sur ton téléphone, avec sa légende, et tu la publies' };
    const linked = isDirect(net) && !!connectionOf(app.health, net, accountOf(p));
    const draft = isDirect(net) && modeOf(net, p.publishModes ?? {}) === 'draft';
    if (net === 'instagram' && (draft || !linked)) return { net, iris: false, text: 'elle arrive dans Photos sur ton téléphone, avec sa légende : tu finis dans Instagram' };
    if (!linked) return { net, iris: false, text: 'pas de compte relié : elle n’y part pas' };
    if (net === 'tiktok') return { net, iris: false, text: 'un brouillon arrive dans ta boîte de réception TikTok, à finir là-bas' };
    return draft ? { net, iris: false, text: 'une vidéo privée déjà titrée, à rendre publique dans YouTube Studio' } : { net, iris: true, text: 'Iris la publie seule' };
  });
}

/** Les réseaux d'une vidéo, et ce qui se passe quand elle part : publiée par Iris, ou à finir par toi (`yours`). */
export function videoLeaves(p: Project): Pick<Moment, 'nets' | 'yours' | 'byHand' | 'now'> {
  const routes = videoRoutes(p);
  const iris = routes.filter((r) => r.iris).map((r) => r.net);
  const you = routes.filter((r) => !r.iris && !r.text.startsWith('pas de compte')).map((r) => r.net);
  const now = p.validation === 'hand' || (!iris.length && you.length === 1 && you[0] === 'instagram') ? 'elle arrive dans Photos sur ton téléphone, prête à publier'
    : [iris.length ? `Iris la publie sur ${netsText(iris)}` : '', you.length ? `elle t’attend en brouillon pour ${netsText(you)}` : ''].filter(Boolean).join(', ') || 'aucun compte relié pour l’instant';
  return { nets: iris.length + you.length ? [...iris, ...you] : routes.map((r) => r.net), yours: you, byHand: p.validation === 'hand', now };
}

const SHE = new Set(['video', 'story', 'image']);
/** Les accords : une vidéo, une story et une image ; un carrousel et un post. */
export const words = (format: string) => (SHE.has(format) ? { e: 'e', il: 'elle', le: 'la' } : { e: '', il: 'il', le: 'le' });
const and = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} et ${list[list.length - 1]}` : (list[0] ?? ''));
export const netsText = (nets: string[]) => and(nets.map(netName));
const keyOf = (m: { gameId: string; id: string }) => `${m.gameId}|${m.id}`;

type Choice = 'now' | 'stock' | 'date' | 'free';
export const choiceOf = (m: Pick<Moment, 'when'>): Choice => (m.when === 'maintenant' ? 'now' : m.when === 'stock' ? 'stock' : m.when ? 'date' : 'free');

/** Le moment en deux mots, pour un bouton ou une fiche : « 22 déc. 18:00 », « maintenant », « en stock ». */
export function momentText(m: Pick<Moment, 'when' | 'free' | 'place'>): string {
  const c = choiceOf(m);
  if (c === 'now') return 'maintenant';
  if (c === 'stock') return 'en stock';
  const at = c === 'date' ? m.when : (m.place ?? m.free);
  return at ? dateShort(at) : '';
}

/** Le moment d'un post (carrousel, image, story, post texte). */
export function postMoment(d: Draft | CarouselDetail): Moment {
  const { e, il } = words(d.format);
  const nets = [d.channel, ...d.twins.filter((t) => t.status !== 'done').map((t) => t.channel)];
  const visual = d.format !== 'text' || !!(d as Draft).image;
  return {
    gameId: d.gameId,
    id: d.id,
    format: d.format,
    state: d.status === 'done' ? 'done' : d.status === 'ready' ? 'validated' : 'open',
    when: d.when ?? (d.slot && !d.planned ? d.slot : null),
    free: d.free,
    outside: d.outside,
    nets,
    byHand: !d.auto,
    now: d.auto ? `Iris ${words(d.format).le} publie sur ${netsText(nets)} dans la minute`
      : visual ? `${il} arrive dans Photos sur ton téléphone, prêt${e} à publier`
      : 'prêt à copier tout de suite, dans Aujourd’hui',
    back: true,
  };
}

// ------------------------------------------------------------------ les options

type Opt = { id: Choice | 'place' | 'last'; when: string | null; label: string; hint: string; off?: boolean };

function optionsOf(m: Moment): Opt[] {
  const cur = choiceOf(m);
  const done = m.state === 'validated';
  const { e } = words(m.format);
  const out: Opt[] = [];
  if (!done && cur === 'date') out.push({ id: 'date', when: null, label: `Le ${dateShort(m.when)}`, hint: 'la date prévue' });
  if (!done && m.place !== undefined) out.push({ id: 'place', when: null, label: 'À sa place dans la file', hint: m.place ? dateShort(m.place) : 'à son tour' });
  // Déjà sur ce créneau : rien à proposer de plus.
  if (!done || !m.free || m.free !== m.when)
    out.push({
      id: 'free', when: 'libre', label: 'Au prochain créneau libre',
      hint: m.free ? `${dateShort(m.free)}${m.queue ? ' · avant les vidéos de la file' : ''}` : m.free === null && !m.queue ? 'aucun créneau libre : choisis une date' : 'le premier du projet',
      off: m.free === null && !m.queue,
    });
  if (m.last) out.push({ id: 'last', when: 'suite', label: 'À la fin de la file', hint: dateShort(m.last) });
  out.push({ id: 'now', when: 'maintenant', label: 'Publier maintenant', hint: m.now });
  if (!(done && cur === 'stock')) out.push({ id: 'stock', when: 'stock', label: 'Garder en stock', hint: `validé${e}, sans date : rien ne part tant que tu ne le décides pas` });
  return out;
}

const attr = (m: Moment, when: string | null, validate: boolean) => `data-when="${esc(`${keyOf(m)}|${when ?? ''}|${validate ? 1 : 0}`)}"`;
const dateValue = (m: Moment) => (choiceOf(m) === 'date' ? localInput(m.when!) : '');
/** Une date complète et à venir ; sinon le champ passe en rouge et on dit pourquoi. */
function goodDate(input: HTMLInputElement, past = 'Cette heure est passée : choisis-en une à venir, ou « Maintenant »') {
  const why = !input.value ? 'Choisis un jour et une heure' : input.value < localInput(new Date().toISOString()) ? past : '';
  input.classList.toggle('bad', !!why);
  if (why) toast(why, 'error');
  return !why;
}

/** La date d'un formulaire « À une date précise », ou null si elle manque ou est passée (c'est dit à l'écran). */
export function dateIn(form: HTMLFormElement, past?: string) {
  const input = form.elements.namedItem('at') as HTMLInputElement;
  return goodDate(input, past) ? input.value : null;
}

const dayMin = () => `min="${todayIso(new Date().toISOString())}T00:00"`;

/** Les entrées du menu : un clic valide (ou change) pour ce moment. `off` : un point empêche encore de valider. */
export function whenOptions(m: Moment, off = false) {
  known.set(keyOf(m), m);
  const cur = choiceOf(m);
  const open = m.state === 'open';
  const on = (o: Opt) => open && (o.id === cur || (o.id === 'place' && cur === 'free')) && !(o.id === 'free' && m.place !== undefined);
  const list = optionsOf(m);
  const at = list.findIndex((o) => o.id === 'now') + 1;
  const row = (o: Opt) => whenOption(`${attr(m, o.when, true)} ${off || o.off ? 'disabled' : ''}`, o.label, o.hint, on(o));
  return `${list.slice(0, at).map(row).join('')}${whenAt(`data-when-at="${esc(`${keyOf(m)}|1`)}"`, dateValue(m), open ? 'Valider' : cur === 'stock' ? 'Programmer' : 'Changer', dayMin(), off)}${list.slice(at).map(row).join('')}`;
}

/**
 * La partie droite de la barre d'un éditeur : « Valider · 22 déc. 18:00 ▾ », puis « Changer le moment ▾ ».
 * `empty` : rien à valider encore ; `off` et `note` : ce qui bloque, avec la phrase qui le dit.
 */
export function whenMenu(m: Moment, o: { empty?: boolean; off?: boolean; note?: string } = {}) {
  known.set(keyOf(m), m);
  if (m.state === 'done') return '';
  if (leaving.has(keyOf(m))) return `<button class="small" disabled>${icon('send', 13)} Envoi en cours…</button>`;
  if (m.state === 'open') return validateMenu(`${whenOptions(m, o.off)}${o.note ?? ''}`, o.empty, momentText(m));
  const cur = choiceOf(m);
  const label = m.outside ? `Programmé par toi · ${dateShort(m.when)}` : cur === 'stock' ? 'En stock, sans date' : m.when ? `Prévu le ${dateShort(m.when)}` : 'Dans la file';
  return menu('validate', `<span class="small ed-change">${icon('calendar', 14)} ${cur === 'stock' ? 'Donner une date' : 'Changer le moment'} ${icon('chevronDown', 13)}</span>`,
    `<span class="ed-pop-label">${esc(label)}</span>${whenOptions(m, o.off)}${m.back ? `<div class="ed-sep"></div>${item(`data-when-back="${esc(keyOf(m))}"`, 'back', 'Repasser à valider')}` : ''}`, 'right');
}

/** « Quand », dans l'onglet Publication : le moment où il partira, choisi avant ou après l'avoir validé. */
export function whenGroup(m: Moment, note = '') {
  known.set(keyOf(m), m);
  const group = (body: string) => `<div class="pub-group"><span class="new-label">Quand</span>${body}${note ? `<p class="muted small-text">${esc(note)}</p>` : ''}</div>`;
  const { e, il, le } = words(m.format);
  if (m.state === 'done') return group(`<p class="muted small-text">Publié${e}${m.when && choiceOf(m) === 'date' ? ` le ${esc(dateShort(m.when))}` : ''}.</p>`);
  const cur = choiceOf(m);
  const done = m.state === 'validated';
  const radio = (id: Choice, when: string, label: string, hint: string, off = false) =>
    `<button class="pub-radio ${cur === id ? 'on' : ''}" ${attr(m, when, done)} ${cur === id || off ? 'disabled' : ''}><span class="o"></span><span><strong>${esc(label)}</strong><span class="hint">${esc(hint)}</span></span></button>`;
  const at = m.place ?? m.free;
  const free = m.free === undefined ? 'le premier du projet' : at ? `${dateShort(at)}${done ? '' : ' pour l’instant'}` : m.queue ? 'à son tour dans la file' : 'ce projet n’en a pas : choisis une date, ou garde-le en stock';
  // Validé, « maintenant » part tout de suite : un vrai bouton, pas une case à cocher.
  const now = done
    ? `<div class="pub-radio"><span class="o none">${icon('send', 12)}</span><span class="grow"><strong>Maintenant</strong><span class="hint">${esc(m.now)}</span></span><button class="small" ${attr(m, 'maintenant', true)}>Publier</button></div>`
    : radio('now', 'maintenant', 'Maintenant', `dès que tu valides : ${m.now}`);
  const key = esc(keyOf(m));
  const date = `<form class="pub-radio ${cur === 'date' ? 'on' : ''}" data-when-at="${key}|${done ? 1 : 0}" novalidate><span class="o"></span><span class="grow"><strong>Date précise</strong>
      <span class="ed-when-row"><input type="datetime-local" name="at" ${done ? '' : `data-when-date="${key}"`} value="${esc(dateValue(m))}" ${dayMin()} aria-label="Date et heure" />${done ? `<button class="small" type="submit">${cur === 'stock' ? 'Programmer' : 'Changer'}</button>` : ''}</span></span></form>`;
  const notes = [
    m.missed ? `<p class="hint warn-text">${icon('alert', 13)} Prévu${e} le ${esc(dateShort(m.missed))}, ${il} n’est pas parti${e} (Mac éteint ou en veille). Donne-lui un autre moment.</p>` : '',
    m.outside ? `<p class="hint">${icon('check', 13)} Tu l’as programmé${e} toi-même dans ${esc(netsText(m.nets))} : l’app n’envoie rien. Pense à ${le} déplacer là-bas aussi.</p>` : '',
  ].join('');
  return group(`${notes}${radio('free', 'libre', m.place !== undefined && !done ? 'À sa place dans la file' : 'Prochain créneau libre', free, !at && m.free !== undefined && !m.queue)}${now}${date}${radio('stock', 'stock', 'En stock', `validé${e}, sans date : rien ne part tant que tu ne le décides pas`)}`);
}

/** Les deux gestes rapides du tri, sans ouvrir l'éditeur : publier maintenant, garder en stock. */
export function whenQuick(m: Moment, main: Choice) {
  known.set(keyOf(m), m);
  return [
    main === 'now' ? '' : `<button class="small" ${attr(m, 'maintenant', true)} title="${esc(m.now)}">${icon('send', 13)} Publier maintenant</button>`,
    main === 'stock' ? '' : `<button class="small" ${attr(m, 'stock', true)} title="Validé, sans date : rien ne part tant que tu ne le décides pas">${icon('folder', 13)} Garder en stock</button>`,
  ].join('');
}

// ------------------------------------------------------------------ les gestes

/** Le dernier moment affiché de chaque contenu : de quoi dire ce qui va se passer. */
const known = new Map<string, Moment>();
/** Contenus qui partent maintenant (montage et envoi en cours). */
const leaving = new Map<string, Moment>();

/** Branchés par les éditeurs : enregistrer une frappe en cours avant, se recharger après. */
export const whenHooks = { before: [] as (() => Promise<unknown>)[], after: [] as (() => Promise<unknown>)[] };
let refresh: () => Promise<unknown> = async () => {};
const reload = async () => {
  await refresh();
  for (const f of whenHooks.after) await f();
};

/** Copie un texte qui arrive plus tard : la demande part pendant le clic, sinon la fenêtre refuse. */
export async function copyLater(text: Promise<string>): Promise<boolean> {
  text.catch(() => {});
  try {
    const blob = text.then((t) => (t.trim() ? new Blob([t], { type: 'text/plain' }) : Promise.reject(new Error('vide'))));
    blob.catch(() => {});
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
    return true;
  } catch {
    return false;
  }
}

/** Ce qui vient de se passer, dit une fois. */
function said(m: Moment, set: WhenSet, now: boolean, copied: boolean) {
  const { e, il } = words(m.format);
  const head = m.state === 'validated' ? 'C’est changé' : `Validé${e}`;
  if (set.stock) return `${head} : en stock, sans date. Retrouve-${words(m.format).le} en haut de Contenus.`;
  if (now) return `${m.state === 'validated' ? 'C’est parti' : head} : ${m.now}${m.format === 'video' ? ' (le temps de monter la vidéo)' : ''}${copied ? ' · légende copiée' : ''}`;
  if (!set.at) return `${head} : ${il} prend le prochain créneau libre de la file.`;
  return `${head} : ${m.byHand ? `à publier sur ${netsText(m.nets)}` : `${il} part sur ${netsText(m.nets)}`} le ${dateShort(set.at)}`;
}

/** Choisit un moment (null : celui qu'il a) et, si `validate`, valide le contenu : le même geste pour tous. */
export async function applyWhen(m: Moment, when: string | null, validate: boolean) {
  const k = keyOf(m);
  if (leaving.has(k)) return;
  const now = validate && (when === 'maintenant' || (when === null && m.when === 'maintenant'));
  const work = (async () => {
    for (const f of whenHooks.before) await f();
    return whenApi.set(m.gameId, m.id, when, validate);
  })();
  // À coller depuis le téléphone (presse-papiers partagé) ou depuis ce Mac.
  const copy = now && m.byHand && m.format !== 'story' ? copyLater(work.then(() => whenApi.caption(m.gameId, m.id))) : Promise.resolve(false);
  try {
    const set = await work;
    if (set.validated) {
      if (now) leaving.set(k, m);
      toast(said(m, set, now, await copy));
    }
  } catch (e) {
    toast(String(e), 'error');
  }
  await reload();
}

async function goBack(k: string) {
  const [gameId, id] = k.split('|');
  try {
    await whenApi.unvalidate(gameId, id);
    const { e, il } = words(known.get(k)?.format ?? '');
    toast(`À valider de nouveau : ${il} n’est plus programmé${e}`);
  } catch (e) {
    toast(String(e), 'error');
  }
  await reload();
}

const parse = (v: string) => {
  const [gameId, id, ...rest] = v.split('|');
  return { m: known.get(`${gameId}|${id}`), rest };
};

/** La fin d'un lancement (launch.rs) : parti, sur le téléphone, ou en échec. */
/** Ce qu'on dit une fois parti : où c'est en ligne, et où il reste un geste. */
function sent(m: Moment) {
  if (m.byHand) return `${m.format === 'text' ? 'Il t’attend dans Aujourd’hui' : 'Sur ton téléphone, dans Photos'} : publie, puis dis « C’est publié »`;
  const { e, le } = words(m.format);
  const gone = m.nets.filter((n) => !m.yours?.includes(n));
  const finish = m.yours?.length ? `à toi de ${le} finir dans ${netsText(m.yours)}` : '';
  return gone.length ? `Envoyé${e} sur ${netsText(gone)}${finish ? ` ; ${finish}` : ''}` : `C’est prêt : ${finish}`;
}

async function launched(p: { gameId: string; id: string; error: string | null }) {
  const m = leaving.get(`${p.gameId}|${p.id}`);
  leaving.delete(`${p.gameId}|${p.id}`);
  await reload();
  if (p.error) toast(p.error, 'error');
  else if (m) toast(sent(m));
}

export function initWhen(after: () => Promise<unknown>) {
  refresh = after;
  document.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    const pick = t.closest<HTMLElement>('[data-when]');
    if (pick) {
      const { m, rest } = parse(pick.dataset.when!);
      if (m) void applyWhen(m, rest[0] || null, rest[1] === '1');
      return;
    }
    const back = t.closest<HTMLElement>('[data-when-back]')?.dataset.whenBack;
    if (back) void goBack(back);
  });
  document.addEventListener('submit', (ev) => {
    const form = ev.target as HTMLFormElement;
    const v = form.dataset?.whenAt;
    if (!v) return;
    ev.preventDefault();
    const at = dateIn(form);
    const { m, rest } = parse(v);
    if (m && at) void applyWhen(m, at, rest[0] === '1');
  });
  // Avant de valider, la date s'enregistre dès qu'elle est complète ; une heure passée attend d'être corrigée.
  document.addEventListener('change', (ev) => {
    const t = ev.target as HTMLInputElement;
    const v = t.dataset?.whenDate;
    if (!v || !t.value) return;
    const { m } = parse(v);
    if (m && goodDate(t)) void applyWhen(m, t.value, false);
  });
  void listen<{ gameId: string; id: string; error: string | null }>('content-launched', (ev) => void launched(ev.payload));
}

