// « En stock », en haut de Contenus : les contenus validés sans date, tous formats confondus (stock.rs). On en
// coche plusieurs pour les envoyer d'un coup sur le téléphone, puis on les programme soi-même dans l'app du
// réseau ; ou on leur donne une date ici, et l'app s'en charge.
import { revealItemInDir } from '@tauri-apps/plugin-opener';
import { api, type Draft, type Project } from './api';
import type { CalendarPost, Listing } from './atelierApi';
import { thumbOf } from './atelierView';
import { carouselApi } from './carouselApi';
import { FORMAT_CHIP, menu, item, whenAt } from './editorBar';
import { dateShort, esc, hookHtml, plainHook, todayIso } from './format';
import { icon } from './icons';
import { VIDEO_NETS } from './kinds';
import { cleanTitle } from './lexicon';
import { netName, postThumb } from './posts';
import { currentProject, toast } from './state';
import { netAbbr } from './turn';
import { copyLater, dateIn, postMoment, videoLeaves, whenApi, whenOptions, words, type Moment } from './when';

type Kept = {
  id: string; format: string; title: string; titleHtml: string; open: string; thumb: string; nets: string[];
  phone: string | null; missed: string | null; post: Draft | null; moment: Moment;
};

const S = {
  picked: new Set<string>(),
  /** Un envoi ou un téléchargement en cours : combien de contenus. */
  busy: 0,
  doing: '' as '' | 'phone' | 'files',
};
let refresh: () => Promise<unknown> = async () => {};
let rerender = () => {};

const isKept = (d: Draft) => d.status === 'ready' && d.when === 'stock';
const key = (p: string, id: string) => `${p}|${id}`;

function videoKept(p: Project, c: CalendarPost): Kept {
  const nets = p.platforms.filter((n) => VIDEO_NETS.has(n));
  return {
    id: c.id, format: 'video', title: plainHook(c.hook), titleHtml: hookHtml(c.hook), open: `data-atelier-post="${esc(c.id)}"`,
    thumb: `<span class="kc-thumb video">${thumbOf(p, c.image)}</span>`, nets, phone: c.phone, missed: c.missed, post: null,
    moment: {
      gameId: p.id, id: c.id, format: 'video', state: 'validated', when: 'stock', queue: p.validation === 'auto', back: p.validation !== 'auto', ...videoLeaves(p),
    },
  };
}

const postKept = (d: Draft): Kept => ({
  id: d.id, format: d.format, title: cleanTitle(d.title, d.format), titleHtml: esc(cleanTitle(d.title, d.format)), open: `data-cs-open="${esc(d.id)}"`,
  thumb: postThumb(d), nets: [d.channel], phone: d.phone, missed: null, post: d, moment: postMoment(d),
});

/** Ce que le projet garde en stock : celles dont la date est passée d'abord, puis les vidéos et les posts. */
export function keptOf(p: Project, drafts: Draft[], listing: Listing | null): Kept[] {
  const videos = (listing?.calendar ?? []).filter((c) => c.shown && c.status === 'stock').map((c) => videoKept(p, c));
  const posts = drafts.filter((d) => d.gameId === p.id && d.post && isKept(d)).map(postKept);
  return [...videos, ...posts].sort((a, b) => Number(!!b.missed) - Number(!!a.missed));
}

/** Rien à envoyer sur un téléphone : un post texte sans image. */
const hasFiles = (k: Kept) => k.format !== 'text' || !!k.post?.image;
const inApp = (nets: string[]) => (nets.length === 1 ? netName(nets[0]) : 'l’app du réseau');

function card(p: Project, k: Kept) {
  const id = esc(key(p.id, k.id));
  const { e } = words(k.format);
  const on = S.picked.has(key(p.id, k.id));
  const [ic, label] = FORMAT_CHIP[k.format] ?? ['file', k.format];
  const state = k.missed ? `<small class="kc-when warn-text">${icon('alert', 11)} prévu${e} le ${esc(dateShort(k.missed))}, pas parti${e}</small>`
    : k.phone ? `<small class="kc-when sk-phone">${icon('check', 11)} sur ton téléphone</small>` : '';
  const outside = whenAt(`data-stock-outside="${id}"`, '', 'Noter', `min="${todayIso(new Date().toISOString())}T00:00"`, false, `Je l’ai programmé${e} dans ${inApp(k.nets)}`);
  const more = `<span class="ed-pop-label">Lui donner une date</span>${whenOptions(k.moment)}<div class="ed-sep"></div>
    <span class="ed-pop-label">Je m’en occupe</span>${outside}
    ${k.format === 'story' && !k.post?.stickers.length ? '' : item(`data-stock-copy="${id}"`, 'copy', k.format === 'text' ? 'Copier le texte' : k.format === 'story' ? 'Copier les stickers' : 'Copier la légende')}
    ${item(`data-stock-done="${id}"`, 'check', 'C’est publié')}
    ${k.moment.back ? item(`data-when-back="${id}"`, 'back', 'Repasser à valider') : ''}`;
  return `<div class="kc sk ${on ? 'on' : ''}">
    <label class="sk-pick" title="Choisir"><input type="checkbox" data-stock-pick="${id}" ${on ? 'checked' : ''} aria-label="Choisir « ${esc(k.title)} »" /></label>
    <button class="sk-open" ${k.open} title="Ouvrir dans l’éditeur">${k.thumb}<span class="kc-main"><span class="kc-fmt">${icon(ic, 12)} ${esc(label)}</span><span class="kc-tt">${k.titleHtml}</span>${state}</span></button>
    <span class="kc-f">${k.nets.map((n) => `<span class="net ${k.moment.byHand ? 'you' : ''}" title="${esc(netName(n))}"><i></i>${esc(netAbbr(n))}</span>`).join('')}
      ${menu(`stock-${k.id}`, `<span class="small sk-more">Dater ou publier ${icon('chevronDown', 12)}</span>`, more, 'right')}</span>
  </div>`;
}

/** L'étagère « En stock » ; rien quand elle est vide. */
export function stockView(p: Project, kept: Kept[]) {
  if (!kept.length) return '';
  const n = kept.filter((k) => S.picked.has(key(p.id, k.id))).length;
  const all = n === kept.length;
  const busy = S.busy ? 'disabled' : '';
  const files = kept.some(hasFiles);
  return `<section class="stock" aria-label="En stock">
    <header><div><h2>En stock <span class="mono">${kept.length}</span></h2>
        <p>Validés, sans date : rien ne part tout seul. Coche ceux que tu veux sur ton téléphone pour les programmer toi-même, ou donne-leur une date ici.</p></div>
      <span class="stock-acts"><button class="ghost small" data-stock-all="${all ? 0 : 1}">${all ? 'Tout décocher' : 'Tout cocher'}</button>
      ${files ? `<button class="small" data-stock-files ${n ? busy : 'disabled'} title="Dans Téléchargements sur ce Mac">${icon('download', 13)} ${S.doing === 'files' ? 'Téléchargement…' : 'Télécharger'}</button>
      <button class="primary small" data-stock-phone-all ${n ? busy : 'disabled'} title="Dans Photos, album « Marketing Studio », avec leur légende">${icon('phone', 13)} ${S.doing === 'phone' ? `Envoi de ${S.busy}…` : `Envoyer sur le téléphone${n ? ` (${n})` : ''}`}</button>` : ''}</span></header>
    <div class="stock-row">${kept.map((k) => card(p, k)).join('')}</div>
  </section>`;
}

// ------------------------------------------------------------------ les gestes

let shown: { project: string; list: Kept[] } = { project: '', list: [] };
/** Ce que la page montre : les gestes portent dessus, et une coche d'un contenu parti s'oublie. */
export function noteKept(p: Project, kept: Kept[]) {
  shown = { project: p.id, list: kept };
  const alive = new Set(kept.map((k) => key(p.id, k.id)));
  for (const k of S.picked) if (k.startsWith(`${p.id}|`) && !alive.has(k)) S.picked.delete(k);
}
const picked = () => shown.list.filter((k) => S.picked.has(key(shown.project, k.id)));

/** Envoie sur le téléphone, l'un après l'autre ; un échec n'arrête pas les suivants. */
async function toPhone(gameId: string, ids: string[]) {
  if (S.busy) return toast('Un envoi est déjà en cours', 'error');
  Object.assign(S, { busy: ids.length, doing: 'phone' });
  rerender();
  toast(ids.length > 1 ? `J’envoie ${ids.length} contenus sur ton téléphone : une vidéo pas encore montée prend une à deux minutes` : 'J’envoie sur ton téléphone…');
  try {
    const sent = await whenApi.toPhone(gameId, ids);
    const ok = sent.filter((s) => s.place);
    const ko = sent.filter((s) => s.error);
    if (ko.length) {
      // Les autres sont arrivés : on nomme ceux qui manquent (ils restent cochés, prêts à repartir).
      const names = ko.map((s) => shown.list.find((k) => k.id === s.id)?.title).filter(Boolean).map((n) => `« ${n} »`).join(', ');
      toast(`${ok.length ? `${ok.length} sur ${sent.length} sur ton téléphone. ` : ''}Pas parti : ${names || ko[0].id} (${ko[0].error})`, 'error');
    } else toast(`Sur ton téléphone : ${ok.length > 1 ? `${ok.length} contenus, ` : ''}${ok[0]?.place ?? ''}, avec ${ok.length > 1 ? 'leur' : 'sa'} légende`);
    for (const s of ok) S.picked.delete(key(gameId, s.id));
  } catch (e) {
    toast(String(e), 'error');
  } finally {
    Object.assign(S, { busy: 0, doing: '' });
  }
  await refresh();
}

/** Les fichiers de chaque contenu coché, dans Téléchargements. */
async function download(list: Kept[]) {
  const files = list.filter(hasFiles);
  if (S.busy || !files.length) return;
  Object.assign(S, { busy: files.length, doing: 'files' });
  rerender();
  let last = '';
  let failed = '';
  for (const k of files) {
    try {
      if (k.format === 'text') await revealItemInDir(k.post!.imageSrc!);
      else last = k.post ? await carouselApi.images(shown.project, k.id) : await api.downloadVideo(shown.project, k.id, null);
    } catch (e) {
      failed = `« ${k.title} » : ${String(e)}`;
    }
  }
  Object.assign(S, { busy: 0, doing: '' });
  if (last) {
    void revealItemInDir(last);
    toast(`${files.length > 1 ? `${files.length} contenus` : 'Fichiers'} dans ${last.replace(/^\/Users\/[^/]+/, '~').replace(/\/[^/]+$/, '')}`);
  }
  if (failed) toast(failed, 'error');
  rerender();
}

async function act(run: () => Promise<unknown>, done: string) {
  try {
    await run();
    toast(done);
  } catch (e) {
    toast(String(e), 'error');
  }
  await refresh();
}

export function initStock(after: () => Promise<unknown>, paint: () => void) {
  refresh = after;
  rerender = paint;
  const of = (v: string) => {
    const [gameId, id] = v.split('|');
    return { gameId, id, kept: shown.list.find((k) => shown.project === gameId && k.id === id) };
  };
  document.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    const data = (sel: string) => t.closest<HTMLElement>(`[${sel}]`)?.getAttribute(sel) ?? null;
    const all = data('data-stock-all');
    if (all !== null) {
      for (const k of shown.list) S.picked[all === '1' ? 'add' : 'delete'](key(shown.project, k.id));
      return rerender();
    }
    // Un contenu, depuis le menu de son éditeur.
    const one = data('data-stock-phone');
    if (one) return void toPhone(of(one).gameId, [of(one).id]);
    if (t.closest('[data-stock-phone-all]')) {
      const list = picked();
      const some = list.filter(hasFiles);
      if (!some.length) return toast('Un post texte sans image n’a rien à envoyer : copie son texte', 'error');
      return void toPhone(shown.project, some.map((k) => k.id));
    }
    if (t.closest('[data-stock-files]')) return void download(picked());
    const copy = data('data-stock-copy');
    if (copy) {
      const { gameId, id, kept } = of(copy);
      const text = kept?.format === 'story' ? Promise.resolve(kept.post!.stickers.join('\n')) : whenApi.caption(gameId, id);
      return void copyLater(text).then((ok) => toast(ok ? (kept?.format === 'text' ? 'Texte copié' : kept?.format === 'story' ? 'Stickers copiés' : 'Légende copiée') : 'Rien à copier : ce contenu n’a pas encore de légende', ok ? 'info' : 'error'));
    }
    const done = data('data-stock-done');
    if (done) {
      const { gameId, id, kept } = of(done);
      return void act(() => whenApi.published(gameId, id), `« ${kept?.title ?? ''} » est publié${words(kept?.format ?? '').e}`);
    }
    // « Remettre en stock » une vidéo à publier toi-même (Aujourd'hui).
    const back = data('data-stock-back');
    if (back) {
      const { gameId, id } = of(back);
      return void act(() => whenApi.set(gameId, id, 'stock', true), 'Elle reste validée, sans date : retrouve-la en haut de Contenus');
    }
    const file = data('data-video-download');
    const p = currentProject();
    if (file && p)
      return void api.downloadVideo(p.id, file, null).then((path) => {
        void revealItemInDir(path);
        toast(`Vidéo enregistrée : ${path.replace(/^\/Users\/[^/]+/, '~')}`);
      }, (e) => toast(String(e).includes('pas encore rendue') ? 'La vidéo n’est pas encore montée : « Envoyer sur le téléphone » la monte d’abord, ou attends le prochain passage' : String(e), 'error'));
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target as HTMLInputElement;
    const v = t.dataset?.stockPick;
    if (!v) return;
    S.picked[t.checked ? 'add' : 'delete'](v);
    rerender();
  });
  document.addEventListener('submit', (ev) => {
    const form = ev.target as HTMLFormElement;
    const v = form.dataset?.stockOutside;
    if (!v) return;
    ev.preventDefault();
    const at = dateIn(form, 'Cette heure est passée : s’il est déjà en ligne, choisis « C’est publié »');
    const { gameId, id, kept } = of(v);
    if (at) void act(() => whenApi.outside(gameId, id, at), `Noté : programmé${words(kept?.format ?? '').e} dans ${kept ? inApp(kept.nets) : 'l’app du réseau'}, je n’envoie rien. Tu ${words(kept?.format ?? '').le} retrouves au Planning.`);
  });
}
