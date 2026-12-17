// Aujourd'hui, le brief d'Iris : ce qui t'attend (ton tour), ta journée en une frise, ce qu'Iris
// fait sans toi et ce qui est revenu. Le tri (tri.ts) passe ton tour en revue, une carte à la fois.
import '../styles/today.css';
import type { Draft, Item } from './api';
import { setChatContext, sendChat } from './chat';
import { chat } from './chatState';
import { card, draftList, setDraftsPainter } from './drafts';
import { FORMAT_CHIP } from './editorBar';
import { PLATFORM_LABEL, addDays, esc, fileUrl, plainHook, shortDay, todayIso } from './format';
import { icon } from './icons';
import { cleanTitle } from './lexicon';
import { alertsSection } from './planning';
import { netName } from './posts';
import { projectMark, shortName } from './shell';
import { app, go } from './state';
import { openTri, setTriPainter, triIris, triOpen, triView } from './tri';
import { dueOf, imageOf, minutesOf, netAbbr, netKeyOf, networkOf, projectOf, titleOf, turnItems, verbOf, type Turn } from './turn';
import { toneOf } from './week';

const LONG = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const NUM = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });

/** La grande Iris du salut, gardée d'un rendu à l'autre (son animation ne repart pas à zéro). */
const hero = document.createElement('nakiros-iris');
hero.className = 'hello-iris-el follow';
/** Les alertes repoussées à plus tard, le temps de la session. */
let noticeLater = '';

const now = () => (app.overview ? new Date(app.overview.now) : new Date());
const clock = (d: Date) =>
  new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: app.overview?.timezone }).format(d);
/** Le texte sans sa mise en forme Markdown, pour un aperçu. */
const plainText = (s: string) => s.replace(/[*_`#>]+/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

// ------------------------------------------------------------------ ce qui part seul

type Going = { date: string; time: string; title: string; sub: string; color: string; id: string; name: string; open: string; done: boolean };

/** Aujourd'hui et demain : ce qu'Iris publie seule (vidéos programmées, posts validés et reliés), et ce qui est déjà parti. */
function goingAlone(): Going[] {
  const day = todayIso(now().toISOString());
  const days = new Set([day, addDays(day, 1)]);
  const out: Going[] = [];
  for (const d of app.overview?.days ?? []) {
    if (!days.has(d.date)) continue;
    for (const i of d.items) {
      if (app.hidden.has(i.gameId)) continue;
      const tone = toneOf(i);
      if (tone !== 'prog' && tone !== 'pub') continue;
      // Publiée à la main (« Je publie moi-même », ou programmée dans l'app du réseau) : elle ne part pas d'ici.
      const direct = Object.values(i.direct);
      if (tone === 'prog' && direct.length && direct.every((x) => x.unlinked)) continue;
      out.push({
        date: d.date, time: i.localTime ?? '', title: plainHook(i.hook), color: i.gameColor, id: i.gameId, name: i.gameName, open: `data-open="${esc(i.key)}"`,
        sub: i.platforms.map((p) => PLATFORM_LABEL[p] ?? p).join(', '), done: tone === 'pub',
      });
    }
  }
  for (const x of draftList()) {
    if (!x.post || !x.localDate || !days.has(x.localDate) || app.hidden.has(x.gameId)) continue;
    const alone = x.status === 'ready' && x.auto && !x.error;
    if (!alone && x.status !== 'done') continue;
    out.push({
      date: x.localDate, time: x.localTime ?? '', title: cleanTitle(x.title, x.format), color: x.gameColor, id: x.gameId, name: x.gameName,
      open: `data-open-post="${esc(`${x.gameId}|${x.id}`)}"`, sub: `${FORMAT_CHIP[x.format]?.[1] ?? x.format} · ${netName(x.channel)}`, done: x.status === 'done',
    });
  }
  return out.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
}

// ------------------------------------------------------------------ le salut

function hello(turns: Turn[]) {
  const n = turns.length;
  const day = todayIso(now().toISOString());
  const later = goingAlone().filter((g) => !g.done && (g.date > day || g.time >= clock(now()))).length;
  const hour = Number(clock(now()).slice(0, 2));
  const rest = later ? `Le reste part tout seul : ${plural(later, 'publication', 'publications')} d’ici demain soir.` : 'Rien d’autre ne part d’ici demain soir.';
  return `<section class="hello">
    <div class="hello-iris" id="hello-iris-slot"></div>
    <div class="hello-txt">
      <p class="kicker">${esc(cap(LONG.format(now())))} · ${esc(clock(now()))}</p>
      <h1 class="hello-h">${hour >= 18 ? 'Bonsoir.' : 'Bonjour.'}</h1>
      <p class="hello-say">${n ? `<b>${n} chose${n > 1 ? 's t’attendent' : ' t’attend'}</b>, environ ${plural(minutesOf(turns), 'minute', 'minutes')}.` : '<b>Rien ne t’attend.</b> Iris s’occupe du reste.'}<br>
        <span class="muted">${esc(rest)}</span></p>
      <div class="hello-acts">
        ${n ? `<button class="magic big" data-tri-open="0">${icon('hand', 16)} Commencer le tri <kbd>T</kbd></button>` : ''}
        <button class="big ${n ? 'ghost' : ''}" data-go="planning">${icon('calendar', 15)} Voir le planning</button>
      </div>
    </div>
  </section>`;
}

// ------------------------------------------------------------------ ta journée

/** Position sur la frise de 7 h à 23 h, en %. */
const at = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return Math.max(1.5, Math.min(98.5, ((h + (m || 0) / 60 - 7) / 16) * 100));
};

type Ev = { at: string; who: 'iris' | 'you' | 'done'; label: string; sub: string };

function dayEvents(turns: Turn[]): Ev[] {
  const day = todayIso(now().toISOString());
  const evs: Ev[] = goingAlone()
    .filter((g) => g.date === day && g.time)
    .map((g) => ({ at: g.time, who: g.done ? 'done' : 'iris', label: g.title, sub: g.sub }));
  for (const t of turns) {
    const date = t.kind === 'video' ? t.v.item.localDate : t.kind === 'message' ? null : t.d.localDate;
    const time = t.kind === 'video' ? t.v.item.localTime : t.kind === 'message' ? null : t.d.localTime;
    if (date === day && time) evs.push({ at: time, who: 'you', label: titleOf(t), sub: networkOf(t) });
  }
  return evs.sort((a, b) => a.at.localeCompare(b.at));
}

function dayline(turns: Turn[]) {
  const evs = dayEvents(turns);
  const nowAt = at(clock(now()));
  // Deux rangées (Iris et fait au-dessus, toi en dessous) ; trop près du précédent, seul le point reste.
  const last = { up: -99, low: -99 };
  const marks = evs.map((e) => {
    const x = at(e.at);
    const row = e.who === 'you' ? 'low' : 'up';
    const crowded = x - last[row] < 11;
    if (!crowded) last[row] = x;
    const mark = e.who === 'you' ? icon('hand', 10) : e.who === 'done' ? icon('check', 10) : '';
    return `<div class="dl-ev ${e.who} ${row === 'low' ? 'low' : ''} ${crowded ? 'dot' : ''} ${x < 9 ? 'edge-l' : x > 91 ? 'edge-r' : ''}" style="left:${x}%" title="${esc(`${e.at} · ${e.label} · ${e.sub}`)}">
      <i>${mark}</i><b>${esc(e.label)}</b><span>${esc(e.at)} · ${esc(e.sub)}</span></div>`;
  });
  return `<section class="dayline card" aria-label="Ta journée">
    <div class="dl-head"><h2>Ta journée</h2>
      <div class="dl-legend"><span class="who iris"><span class="blob"></span>Iris</span><span class="who you">${icon('hand', 12)}Toi</span><span class="who done">${icon('check', 12)}Fait</span></div></div>
    ${evs.length ? '' : '<p class="dl-empty">Rien n’est prévu aujourd’hui.</p>'}
    <div class="dl-track">
      <div class="dl-axis"></div><div class="dl-past" style="width:${nowAt}%"></div>
      ${['08:00', '12:00', '16:00', '20:00'].filter((t) => Math.abs(at(t) - nowAt) > 5).map((t) => `<span class="dl-tick" style="left:${at(t)}%">${t.slice(0, 2)} h</span>`).join('')}
      <div class="dl-now" style="left:${nowAt}%"><span>maintenant</span></div>
      ${marks.join('')}
    </div>
  </section>`;
}

// ------------------------------------------------------------------ ton tour

function tourMedia(t: Turn) {
  if (t.kind === 'message') {
    const c = t.d.comment;
    if (c)
      return `<div class="tc-comment"><p><b>${esc(c.author)}</b> ${esc(c.said)}</p>
        <p class="tc-rep"><span class="blob"></span><span>${esc(t.d.body)}</span></p></div>`;
    return `<div class="tc-paper">${esc(plainText(t.d.body).split('\n').find((l) => l.trim()) ?? t.d.title)}<span>…</span></div>`;
  }
  const img = fileUrl(imageOf(t));
  if (!img && t.kind !== 'video') return `<div class="tc-paper">${esc((t.d.format === 'text' ? t.d.body : t.d.caption).split('\n').find((l) => l.trim()) ?? t.d.title)}<span>…</span></div>`;
  const tall = t.kind === 'video' || t.d.format === 'story';
  return img
    ? `<div class="tc-blur" style="background-image:url('${img}')"></div><img class="tc-thumb ${tall ? 'tall' : ''}" src="${img}" alt="" loading="lazy" />`
    : `<span class="tc-thumb tall empty">${icon('clapper', 18)}</span>`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Le logo du projet (ses initiales sinon), en petit, comme sur la maquette. */
const mark = (id: string, name: string) => {
  const p = app.projects.find((x) => x.id === id);
  return `<span class="t-mark ${p?.logo ? 'has-logo' : ''}">${projectMark(p ?? { name, logo: null })}</span>`;
};

function tourCard(t: Turn, i: number) {
  const p = projectOf(t);
  return `<button class="tcard" data-tri-open="${i}" style="--project:${esc(p.color)}">
    <div class="tc-media">${tourMedia(t)}</div>
    <div class="tc-body">
      <p class="tc-meta">${mark(p.id, p.name)}<span>${esc(shortName(p.name))}</span><span class="net you" title="${esc(networkOf(t))}"><i></i>${esc(netAbbr(netKeyOf(t)))}</span></p>
      <h3>${esc(titleOf(t))}</h3>
      <p class="tc-do">${icon('hand', 13)}<b>${esc(verbOf(t))}</b><span>${dueOf(t)}</span></p>
    </div>
  </button>`;
}

// ------------------------------------------------------------------ Iris s'en charge, ce qui est revenu

function irisList() {
  const day = todayIso(now().toISOString());
  const rows = goingAlone().filter((g) => !g.done);
  const group = (date: string, label: string) => {
    const these = rows.filter((g) => g.date === date);
    return these.length
      ? `<p class="ig">${label}</p>${these
          .map((g) => `<button class="irow" ${g.open} style="--project:${esc(g.color)}"><span class="t">${esc(g.time)}</span>${mark(g.id, g.name)}
            <span class="grow"><b>${esc(g.title)}</b><small>${esc(shortName(g.name))} · ${esc(g.sub)}</small></span><span class="who-chip iris"><span class="blob"></span>part seule</span></button>`)
          .join('')}`
      : '';
  };
  const running = app.running
    ? `<p class="ig">En cours</p><div class="irow"><span class="t"><nakiros-iris state="thinking" bare style="width:30px"></nakiros-iris></span>
        <span class="grow"><b>Passage en cours</b><small>${esc(app.liveLog.at(-1) ?? 'Iris prépare la suite')}</small></span></div>`
    : '';
  const low = (app.health?.runway ?? []).filter((r) => r.emptySoon > 0 && !app.hidden.has(r.gameId));
  const writes = low.length
    ? `<p class="ig">Bientôt</p>${low
        // Depuis la 0.5.3, rien ne s'écrit seul : une réserve qui baisse se remplit à la demande.
        .map((r) => `<div class="irow"><span class="t">${icon('alert', 14)}</span><span class="grow"><b>Réserve presque vide · ${esc(shortName(r.gameName))}</b><small>${r.until ? `Dernier post ${esc(shortDay(r.until))}. ` : ''}Rien ne s’écrit seul : demande-moi la suite dans Contenus</small></span></div>`)
        .join('')}`
    : '';
  const body = group(day, 'Aujourd’hui') + group(addDays(day, 1), 'Demain') + running + writes;
  return `<div class="ilist card">${body || '<p class="ig-empty">Rien ne part seul aujourd’hui ni demain.</p>'}
    <p class="ig-foot">Les commentaires arrivent tels quels ; Iris ne les lit que quand tu lances « Analyser les commentaires » (Échos du projet).</p></div>`;
}

const total = (i: Item, k: 'views' | 'comments') => Object.values(i.stats ?? {}).reduce((n, c) => n + (c?.[k] ?? 0), 0);

function echoes() {
  const day = todayIso(now().toISOString());
  const videos = (app.overview?.days ?? [])
    .filter((d) => d.date <= day)
    .flatMap((d) => d.items.filter((i) => i.status === 'published' && !app.hidden.has(i.gameId)).map((i) => ({ i, date: d.date })));
  const posts = draftList().filter((x: Draft) => x.post && x.status === 'done' && x.localDate && x.localDate <= day && !app.hidden.has(x.gameId));
  const rows = [
    ...videos.map(({ i, date }) => {
      const views = total(i, 'views');
      const comments = total(i, 'comments');
      const img = fileUrl(i.poster ?? i.thumb);
      const counts = views || comments ? `${NUM.format(views)} vues · ${plural(comments, 'commentaire', 'commentaires')}` : 'chiffres au prochain relevé';
      return { date, html: `<button class="erow" data-open="${esc(i.key)}" style="--project:${esc(i.gameColor)}">${img ? `<img class="e-thumb" src="${img}" alt="" loading="lazy" />` : '<span class="e-thumb"></span>'}
        <span class="grow"><b>${esc(plainHook(i.hook))}</b><small>${esc(shortName(i.gameName))} · ${esc(counts)}</small></span><span class="e-when">${esc(date === day ? 'aujourd’hui' : shortDay(date))}</span></button>` };
    }),
    ...posts.map((x) => ({
      date: x.localDate ?? '',
      html: `<button class="erow" data-open-post="${esc(`${x.gameId}|${x.id}`)}" style="--project:${esc(x.gameColor)}"><span class="e-thumb">${icon(FORMAT_CHIP[x.format]?.[0] ?? 'file', 14)}</span>
        <span class="grow"><b>${esc(cleanTitle(x.title, x.format))}</b><small>${esc(shortName(x.gameName))} · publié sur ${esc(netName(x.channel))}</small></span><span class="e-when">${esc(x.localDate === day ? 'aujourd’hui' : shortDay(x.localDate ?? ''))}</span></button>`,
    })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);
  return `<div class="echo-list card">${rows.length ? rows.map((r) => r.html).join('') : '<p class="ig-empty">Rien n’est encore revenu cette semaine : les chiffres arrivent au passage du matin.</p>'}</div>`;
}

/** Ce qui empêche de publier, dit par Iris, avec « Plus tard » pour la session. */
function notice() {
  const rows = alertsSection();
  if (!rows || rows === noticeLater) return '';
  return `<section class="today-notice card">
    <nakiros-iris state="waiting" still style="width:52px"></nakiros-iris>
    <div class="grow"><div class="notice-head"><b>Iris a besoin de toi pour ça</b><button class="ghost small" data-today="later">Plus tard</button></div><div class="notice-rows">${rows}</div></div>
  </section>`;
}

// ------------------------------------------------------------------ la page

function view() {
  const turns = turnItems();
  const sent = draftList().filter((x) => !x.post && x.status === 'done').slice(0, 20);
  return `<div class="page today">
    ${hello(turns)}
    ${app.projects.length ? '' : `<section class="card first-card">
      <span class="wz-ic">${icon('plus', 22)}</span>
      <div><h2>Crée ton premier projet</h2><p>Quatre questions : ce que c’est, où tu publies, ce que tu publies, ce qu’Iris peut lire. Deux minutes.</p></div>
      <button class="primary" data-new-project>${icon('sparkles', 14)} Commencer</button>
    </section>`}
    ${notice()}
    ${dayline(turns)}
    <section class="t-sec"><div class="t-sec-head"><h2>Ton tour</h2><span class="who-chip you">${icon('hand', 12)}${turns.length}</span><p>Ce qui ne part pas sans toi.</p></div>
      ${turns.length ? `<div class="tour">${turns.map(tourCard).join('')}</div>` : '<p class="kcol-empty">Rien ne t’attend. Ce que tu publies toi-même apparaîtra ici le jour venu.</p>'}</section>
    <div class="t-two">
      <section class="t-sec"><div class="t-sec-head"><h2>Iris s’en charge</h2><p>Tu n’as rien à faire.</p><button class="ghost small t-more" data-go="planning">Tout le planning ${icon('right', 13)}</button></div>${irisList()}</section>
      <section class="t-sec"><div class="t-sec-head"><h2>Ce qui est revenu</h2><p>cette semaine</p></div>${echoes()}</section>
    </div>
    ${sent.length ? `<details class="t-sec t-sent"><summary><h2>Déjà envoyés <span class="count">${sent.length}</span></h2></summary>${sent.map(card).join('')}</details>` : ''}
    <form class="t-ask" data-today-ask><nakiros-iris bare still style="width:30px"></nakiros-iris><input name="q" placeholder="Demande quelque chose à Iris…" autocomplete="off" /><button class="primary icon-btn" aria-label="Envoyer">${icon('send', 15)}</button></form>
  </div>
  ${triOpen() ? triView() : ''}`;
}

export function renderToday() {
  const root = document.querySelector<HTMLElement>('#view-drafts');
  if (!root) return;
  const scroll = root.scrollTop;
  // La vidéo du tri continue d'un rendu à l'autre : on garde son lecteur s'il montre la même vidéo.
  const playing = root.querySelector<HTMLVideoElement>('.tri video.tt-video');
  root.innerHTML = view();
  const fresh = root.querySelector<HTMLVideoElement>('.tri video.tt-video');
  if (playing && fresh && playing.getAttribute('src') === fresh.getAttribute('src')) fresh.replaceWith(playing);
  root.scrollTop = scroll;
  hero.setAttribute('state', 'awake');
  hero.setAttribute('color', 'nakiros');
  root.querySelector('#hello-iris-slot')?.append(hero);
  triIris();
}
setDraftsPainter(renderToday);
setTriPainter(renderToday);

export function initToday() {
  document.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    const open = t.closest<HTMLElement>('[data-tri-open]');
    if (open) return openTri(Number(open.dataset.triOpen));
    if (t.closest('[data-today="later"]')) {
      noticeLater = alertsSection();
      renderToday();
    }
  });
  document.addEventListener('submit', async (ev) => {
    const form = (ev.target as HTMLElement).closest<HTMLFormElement>('[data-today-ask]');
    if (!form) return;
    ev.preventDefault();
    const q = (form.elements.namedItem('q') as HTMLInputElement).value.trim();
    if (chat.context.includes('/')) await setChatContext('studio');
    go({ view: 'assistant' });
    if (q) void sendChat(q);
  });
  document.addEventListener('keydown', (ev) => {
    if (app.route.view !== 'drafts' || triOpen() || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const typing = (ev.target as HTMLElement).closest('input, textarea, select, [contenteditable]');
    if (!typing && ev.key.toLowerCase() === 't' && turnItems().length) {
      ev.preventDefault();
      openTri(0);
    }
  });
}
