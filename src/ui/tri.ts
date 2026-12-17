// Le tri : ton tour, une carte à la fois. À gauche l'aperçu, à droite ce qui se passera après ton
// geste ; en bas trois boutons au clavier (→ plus tard, R retouche ou copie, V le geste principal).
// Les boutons reprennent les actions d'Aujourd'hui (data-post, data-draft, data-open…), rien de neuf côté moteur.
import type { Draft } from './api';
import { actions as messageActions, commentBlock, key as draftKey, md } from './drafts';
import { esc, fileUrl, hookHtml, todayIso } from './format';
import { icon } from './icons';
import { starfield } from './iris';
import { handDetails, handTools, kindLabel, netName, pasteOf, postKey, whenLine } from './posts';
import { projectMark } from './shell';
import { app } from './state';
import { choiceOf, momentText, postMoment, whenQuick } from './when';
import { dueOf, formatOf, minutesOf, networkOf, projectOf, titleOf, turnItems, verbOf, type Turn } from './turn';

const T = {
  open: false,
  ids: [] as string[],
  i: 0,
  done: {} as Record<string, 'ok' | 'later'>,
  /** La carte affichée au dernier rendu : une autre entre avec son animation. */
  shown: '',
};
/** Iris, à côté de la remarque de chaque carte et à la fin. */
const iris = document.createElement('nakiros-iris');
iris.classList.add('follow');

export const triOpen = () => T.open && app.route.view === 'drafts';

export function openTri(index = 0) {
  const turns = turnItems();
  if (!turns.length) return;
  T.open = true;
  T.ids = turns.map((t) => t.id);
  T.i = Math.max(0, Math.min(index, turns.length - 1));
  T.done = {};
  T.shown = '';
  repaint();
}

function closeTri() {
  T.open = false;
  repaint();
}

let repaint = () => {};
export const setTriPainter = (fn: () => void) => (repaint = fn);

/** La carte du moment : les éléments réglés entre-temps (validés, envoyés, publiés) sont passés. */
function current(turns: Turn[]): Turn | null {
  const byId = new Map(turns.map((t) => [t.id, t]));
  while (T.i < T.ids.length && !byId.has(T.ids[T.i])) {
    T.done[T.ids[T.i]] ??= 'ok';
    T.i += 1;
  }
  return T.i < T.ids.length ? byId.get(T.ids[T.i])! : null;
}

// ------------------------------------------------------------------ l'aperçu

function postPreview(d: Draft) {
  const first = d.slides[0];
  if (d.format === 'text')
    return `<div class="li-prev"><header><span class="li-av" style="--project:${esc(d.gameColor)}"></span><div><b>${esc(d.gameName)}</b><small>${esc(netName(d.channel))}</small></div></header>
      <p class="li-body">${esc(d.body.slice(0, 260)).replace(/\n/g, '<br>')}${d.body.length > 260 ? '<span class="li-more">… voir plus</span>' : ''}</p>
      ${d.imageSrc ? `<img class="li-img" src="${fileUrl(d.imageSrc)}" alt="" />` : ''}</div>`;
  const img = fileUrl(first?.imageSrc ?? null);
  const story = d.format === 'story';
  return `<div class="ig-prev ${story ? 'story' : ''}"><header><span class="li-av" style="--project:${esc(d.gameColor)}"></span><b>${esc(d.gameName)}</b><span class="faint">${esc(netName(d.channel))}</span></header>
    <div class="ig-slide" ${img ? `style="background-image:url('${img}')"` : ''}><p>${esc(first?.title || d.title)}</p>${d.slides.length > 1 ? `<span class="ig-n">1/${d.slides.length}</span>` : ''}</div>
    ${story ? '' : `<p class="ig-cap">${esc(d.caption.slice(0, 160))}${d.caption.length > 160 ? '…' : ''}</p>`}</div>`;
}

function preview(t: Turn) {
  if (t.kind === 'video') {
    const it = t.v.item;
    const img = fileUrl(it.poster ?? it.thumb);
    const src = fileUrl(it.video);
    const song = it.music ? `<p class="tt-song">${icon('music', 12)} ${esc(it.music.title)} — ${esc(it.music.artist)}</p>` : '';
    // La vidéo montée elle-même, sans le son au départ (les commandes le remettent) ; son accroche est dans l'image.
    if (src)
      return `<div class="tt-prev"><video class="tt-video" src="${esc(src)}" ${img ? `poster="${esc(img)}"` : ''} autoplay loop muted playsinline controls></video>
        ${song ? `<div class="tt-ov top">${song}</div>` : ''}</div>`;
    return `<div class="tt-prev" ${img ? `style="background-image:url('${img}')"` : ''}><div class="tt-ov"><p class="tt-hook">${hookHtml(it.hook)}</p>${song}</div></div>`;
  }
  if (t.kind === 'message') {
    if (t.d.comment) return `<div class="cm-prev card">${commentBlock(t.d)}</div>`;
    return `<div class="paper-prev"><h3>${esc(t.d.title)}</h3><div class="md">${md(t.d.body)}</div></div>`;
  }
  return postPreview(t.d);
}

// ------------------------------------------------------------------ ce qui se passera

/** La phrase « après ton geste » et les vérifications : seulement des faits que l'app connaît. */
function after(t: Turn): { text: string; checks: [boolean, string][]; note: string } {
  const day = todayIso(app.overview?.now ?? new Date().toISOString());
  if (t.kind === 'valider') {
    const d = t.d;
    const checks: [boolean, string][] = [
      [!!d.slot || !!d.when, d.when ? `Moment : ${momentText(postMoment(d))}` : d.slot ? `Créneau : ${whenLine(d, day)}` : 'Pas de créneau libre : publie-le maintenant, garde-le en stock, ou « Retoucher » pour choisir une date'],
      [d.auto, d.auto ? `${netName(d.channel)} relié : Iris le publie seule` : `${netName(d.channel)} pas relié : tu le postes toi-même`],
    ];
    if (d.format !== 'text') checks.push([true, kindLabel(d)]);
    if (d.format === 'story' && d.stickers.length) checks.push([false, 'Stickers à poser à la main dans Instagram']);
    if (d.music) checks.push([true, `Morceau : « ${d.music.title} » — ${d.music.artist}`]);
    const at = whenLine(d, day);
    const m = postMoment(d);
    const text = choiceOf(m) === 'stock' || !d.slot && !d.when ? 'Après ton accord, il reste en stock, sans date : tu l’envoies sur ton téléphone ou lui donnes une date quand tu veux, en haut de Contenus.'
      : choiceOf(m) === 'now' ? `Après ton accord, ${m.now}.`
      : d.auto ? `Après ton accord, Iris le publie seule ${at} sur ${netName(d.channel)}.`
      : d.format === 'story' && d.stickers.length ? `Après ton accord, elle t’attendra ici ${at} : tu la publies depuis ton téléphone, avec ses stickers.`
      : `Après ton accord, il t’attendra ici ${at} : tu le colles toi-même sur ${netName(d.channel)}.`;
    return { text: esc(text), checks, note: '' };
  }
  if (t.kind === 'hand') {
    const paste = pasteOf(t.d);
    return {
      text: `${paste ? `${paste.label} (C), colle-le sur ${esc(netName(t.d.channel))} et publie. ` : `Publie-la depuis ton téléphone. `}Puis « C’est publié » : l’app ne peut pas le voir seule.`,
      checks: [],
      note: handDetails(t.d),
    };
  }
  if (t.kind === 'message') {
    const c = t.d.channel;
    return {
      text: c === 'comment' ? 'Iris a écrit cette réponse : retouche-la si tu veux, puis envoie-la.'
        : c === 'discord' ? 'Le message part tel quel sur le salon Discord du projet.'
        : c === 'reddit' ? 'Reddit s’ouvre avec le post pré-rempli : vérifie les règles de la communauté, publie, puis « Marquer publié ».'
        : 'L’article part sur le blog choisi, publié ou en brouillon.',
      checks: [],
      note: '',
    };
  }
  const { net, byHand, where } = t.v;
  return {
    text: byHand
      ? `Publie-la sur ${esc(netName(net))} avec sa légende (depuis Photos sur ton téléphone, ou en la téléchargeant ici), puis « C’est publié ».`
      : net === 'tiktok' ? 'Le brouillon est dans ta boîte de réception TikTok : ajoute un son si tu veux, colle la légende et publie. L’app voit seule qu’il est parti.'
      : 'Ouvre le brouillon dans l’app du réseau, colle la légende et publie. L’app voit seule qu’il est parti.',
    checks: [],
    note: `<span class="hand-meta">${where}</span>`,
  };
}

// ------------------------------------------------------------------ les gestes

type Btn = { label: string; kbd: string; attr: string; cls?: string; disabled?: boolean };

function buttons(t: Turn): { mid: Btn | null; ok: Btn; skip: Btn; tools: string } {
  const later: Btn = { label: 'Plus tard', kbd: '→', attr: 'data-tri="later"' };
  if (t.kind === 'valider') {
    const k = esc(postKey(t.d));
    const m = postMoment(t.d);
    return {
      skip: later,
      mid: { label: 'Retoucher', kbd: 'R', attr: `data-post="atelier|${k}" data-tri-leave` },
      ok: choiceOf(m) === 'stock' || (!t.d.slot && !t.d.when) ? { label: 'Garder en stock', kbd: 'V', attr: `data-post="stock|${k}"` }
        : { label: choiceOf(m) === 'now' ? 'Publier maintenant' : 'Valider', kbd: 'V', attr: `data-post="validate|${k}"` },
      tools: `${whenQuick(m, !t.d.slot && !t.d.when ? 'stock' : choiceOf(m))}<button class="ghost small danger" data-draft="delete|${k}">Écarter</button>`,
    };
  }
  if (t.kind === 'hand') {
    const k = esc(postKey(t.d));
    const paste = pasteOf(t.d);
    return {
      skip: later,
      mid: paste ? { label: paste.label, kbd: 'C', attr: `data-post="copy|${k}"` } : null,
      ok: { label: 'C’est publié', kbd: 'V', attr: `data-post="published|${k}"` },
      tools: handTools(t.d, false),
    };
  }
  if (t.kind === 'message') {
    const k = esc(draftKey(t.d));
    const c = t.d.channel;
    if (c === 'comment')
      return {
        skip: { label: 'Ne pas répondre', kbd: '⌫', attr: `data-draft="dismiss|${k}"` },
        mid: { label: 'Modifier', kbd: 'R', attr: 'data-tri="focus"' },
        ok: { label: `Envoyer la réponse`, kbd: 'V', attr: `data-draft="reply|${k}"` },
        tools: '',
      };
    if (c === 'discord')
      return { skip: later, mid: { label: 'Copier', kbd: 'C', attr: `data-draft="copy|${k}"` }, ok: { label: 'Envoyer sur Discord', kbd: 'V', attr: `data-draft="discord|${k}"` }, tools: `<button class="ghost small danger" data-draft="dismiss|${k}">Écarter</button>` };
    if (c === 'reddit')
      return { skip: later, mid: { label: 'Ouvrir sur Reddit', kbd: 'R', attr: `data-draft="reddit|${k}"` }, ok: { label: 'Marquer publié', kbd: 'V', attr: `data-draft="done|${k}"` }, tools: `<button class="ghost small danger" data-draft="dismiss|${k}">Écarter</button>` };
    // Article : le choix du blog et ses boutons, tels qu'Aujourd'hui les montrait.
    return { skip: later, mid: { label: 'Copier', kbd: 'C', attr: `data-draft="copy|${k}"` }, ok: { label: 'Voir les boutons ci-dessus', kbd: '', attr: '', disabled: true }, tools: `<div class="draft-actions">${messageActions(t.d)}</div>` };
  }
  const key = esc(t.v.item.key);
  if (t.v.byHand)
    return { skip: later, mid: { label: 'Légende et vidéo', kbd: 'R', attr: `data-open="${key}"` }, ok: { label: 'C’est publié', kbd: 'V', attr: `data-by-hand="${key}|${esc(t.v.net)}"` }, tools: `<div class="tri-row">${t.v.html}</div>` };
  return { skip: later, mid: null, ok: { label: 'Légende et vidéo', kbd: 'V', attr: `data-open="${key}"` }, tools: '' };
}

const button = (b: Btn, cls: string) =>
  `<button class="${cls}" ${b.attr} ${b.disabled ? 'disabled' : ''}>${cls.includes('primary') ? icon('check', 16) : ''}${esc(b.label)}${b.kbd ? `<kbd>${esc(b.kbd)}</kbd>` : ''}</button>`;

// ------------------------------------------------------------------ l'écran

function progress(n: number) {
  return `${T.ids.map((id, k) => `<i class="${T.done[id] === 'ok' ? 'done' : T.done[id] === 'later' ? 'later' : k === T.i ? 'on' : ''}"></i>`).join('')}<span>${Math.min(T.i + 1, T.ids.length)} sur ${T.ids.length}</span>${n ? `<span class="faint">· ≈ ${n} min</span>` : ''}`;
}

function cardView(t: Turn) {
  const p = projectOf(t);
  const a = after(t);
  const b = buttons(t);
  const logo = app.projects.find((x) => x.id === p.id)?.logo ?? null;
  const enter = T.shown !== t.id ? 'enter' : '';
  T.shown = t.id;
  return {
    card: `<article class="tri-card ${enter}" style="--project:${esc(p.color)}">
      <div class="tri-prev">${preview(t)}</div>
      <div class="tri-info">
        <p class="eyebrow"><span class="t-mark ${logo ? 'has-logo' : ''}">${projectMark({ name: p.name, logo })}</span>${esc(p.name)} · ${esc(formatOf(t))}</p>
        <h1>${esc(titleOf(t))}</h1>
        <p class="tri-when">${icon('calendar', 14)}<b>${dueOf(t) || '—'}</b><span>· ${esc(networkOf(t))}</span></p>
        <p class="tri-do">${icon('hand', 14)} ${esc(verbOf(t))}</p>
        <p class="tri-after">${a.text}</p>
        ${a.note ? `<div class="tri-note"><span id="tri-iris-slot"></span><div class="bubble">${a.note}</div></div>` : ''}
        ${a.checks.length ? `<ul class="checks">${a.checks.map(([ok, txt]) => `<li class="${ok ? 'ok' : 'warn'}">${icon(ok ? 'check' : 'alert', 14)}${esc(txt)}</li>`).join('')}</ul>` : ''}
        ${b.tools ? `<div class="tri-tools">${b.tools}</div>` : ''}
      </div>
    </article>`,
    acts: `${button(b.skip, 'ghost big')}${b.mid ? button(b.mid, 'big') : ''}${button(b.ok, 'primary big')}`,
  };
}

function end() {
  const ok = Object.values(T.done).filter((x) => x === 'ok').length;
  const later = Object.values(T.done).filter((x) => x === 'later').length;
  return `<div class="tri-end"><span id="tri-iris-slot" class="end"></span>
    <h1>${later ? 'Fin du tri' : 'C’est tout pour aujourd’hui !'}</h1>
    <p class="lead">${ok} sur ${T.ids.length} réglé${ok > 1 ? 's' : ''}${later ? `, ${later} pour plus tard` : ''}. Iris s’occupe du reste.</p>
    <div class="tri-end-acts"><button class="primary big" data-tri="close">Retour à Aujourd’hui</button><button class="ghost big" data-go="planning" data-tri-leave>Voir le planning</button></div></div>`;
}

export function triView() {
  const turns = turnItems();
  const t = current(turns);
  const left = t ? minutesOf(turns.filter((x) => T.ids.indexOf(x.id) >= T.i)) : 0;
  const c = t ? cardView(t) : null;
  return `<div class="tri" role="dialog" aria-label="Le tri">${starfield()}
    <header class="tri-top"><button class="ghost" data-tri="close">${icon('x', 15)} Fermer <kbd>Échap</kbd></button>
      <div class="tri-prog">${progress(left)}</div><span></span></header>
    <main class="tri-stage">${c ? c.card : end()}</main>
    <footer class="tri-acts">${c ? c.acts : ''}</footer>
  </div>`;
}

/** Après le rendu : Iris dans sa place (remarque ou fin). */
export function triIris() {
  const slot = document.querySelector('#tri-iris-slot');
  if (!slot) return;
  const ending = slot.classList.contains('end');
  iris.setAttribute('state', ending ? 'ready' : 'awake');
  iris.setAttribute('color', ending ? 'nakiros' : (document.querySelector<HTMLElement>('.tri-card')?.style.getPropertyValue('--project') || 'nakiros'));
  iris.style.width = ending ? '180px' : '54px';
  slot.append(iris);
}

/** Plus tard : la carte glisse, la suivante arrive ; rien ne change côté moteur. */
function later() {
  if (T.i >= T.ids.length) return;
  T.done[T.ids[T.i]] = 'later';
  T.i += 1;
  document.querySelector('.tri-card')?.classList.add('skip');
  window.setTimeout(repaint, 220);
}

export function initTri() {
  document.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (!T.open) return;
    if (t.closest('[data-tri-leave]')) T.open = false;
    const act = t.closest<HTMLElement>('[data-tri]')?.dataset.tri;
    if (!act) {
      // Le geste principal : Iris s'envole avec la carte, le rendu suivant montre la suite.
      if (t.closest('.tri-acts .primary')) {
        iris.setAttribute('state', 'flying');
        document.querySelector('.tri-card')?.classList.add('leaving');
      }
      return;
    }
    if (act === 'close') return closeTri();
    if (act === 'focus') return void document.querySelector<HTMLTextAreaElement>('.tri textarea')?.focus();
    if (act === 'later') later();
  });
  document.addEventListener('keydown', (ev) => {
    if (!triOpen() || document.body.classList.contains('drawer-open') || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const target = ev.target as HTMLElement;
    if (target.closest('input, textarea, select, [contenteditable]')) {
      if (ev.key === 'Escape') target.blur();
      return;
    }
    const press = (sel: string) => {
      const el = document.querySelector<HTMLButtonElement>(sel);
      if (!el || el.disabled) return false;
      el.click();
      return true;
    };
    const k = ev.key.toLowerCase();
    const done =
      k === 'escape' ? (closeTri(), true)
      : k === 'arrowright' ? (later(), true)
      : k === 'backspace' ? press('.tri-acts [data-draft^="dismiss"]')
      : k === 'v' || k === 'enter' ? press('.tri-acts .primary')
      : k === 'r' || k === 'c' ? press('.tri-acts .big:not(.ghost):not(.primary)')
      : false;
    if (done) ev.preventDefault();
  });
}
