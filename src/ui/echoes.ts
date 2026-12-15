// Échos (l'ancien Bilan) : chaque vidéo est une étoile (hauteur = vues, taille = commentaires,
// couleur = réseau), avec sa vue en tableau, et ce qu'Iris retient de sa dernière revue.
import type { Project, Review, ReviewStats } from './api';
import { PLATFORM_LABEL, esc, plainHook, shortDay } from './format';
import { icon } from './icons';

type Video = ReviewStats['videos'][number];

/**
 * Trois réseaux au plus dans un nuage de points : au-delà, les couleurs se confondent.
 * Couleur fixe par réseau (jamais par rang) ; les autres réseaux passent en gris, « Autres ».
 * Palette validée en clair et en sombre (tokens --net-*).
 */
const NET_VAR: Record<string, string> = { youtube: 'var(--net-yt)', instagram: 'var(--net-ig)', tiktok: 'var(--net-tt)' };
const colorOf = (n: string) => NET_VAR[n] ?? 'var(--net-other)';
const nameOf = (n: string) => (NET_VAR[n] ? (PLATFORM_LABEL[n] ?? n) : 'Autres');
/** Les étoiles d'un même jour s'écartent un peu, réseau par réseau. */
const NUDGE: Record<string, number> = { tiktok: 9, instagram: -9, youtube: 0 };

const NUM = new Intl.NumberFormat('fr-FR');
const COMPACT = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });
const DAY = 86_400_000;
const dayMs = (iso: string) => Date.parse(`${iso.slice(0, 10)}T12:00:00`);

/** Un pas de graduation « rond » : 1, 2, 5 × 10ⁿ. */
function niceStep(max: number, ticks = 4) {
  const raw = max / ticks;
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
}

/**
 * Le ciel, en éléments placés en pourcentage plutôt qu'en SVG : il remplit la hauteur de sa carte
 * (celle de « Ce que j'en retiens » à côté) sans déformer les étoiles, qui gardent leur taille en pixels.
 */
function chart(videos: Video[]) {
  const days = videos.map((v) => dayMs(v.date));
  let lo = Math.min(...days), hi = Math.max(...days);
  if (hi - lo < 2 * DAY) { lo -= DAY; hi += DAY; }
  const step = niceStep(Math.max(...videos.map((v) => v.views ?? 0)));
  const top = Math.max(step, Math.ceil(Math.max(...videos.map((v) => v.views ?? 0)) / step) * step);
  const xp = (ms: number) => 2 + ((ms - lo) / (hi - lo)) * 96;
  const yp = (n: number) => (1 - n / top) * 100;
  const at = (v: Video) => `left:calc(${xp(dayMs(v.date)).toFixed(2)}% + ${NUDGE[v.network] ?? 14}px);top:${yp(v.views ?? 0).toFixed(2)}%`;
  // Assez grosses pour se voir même sans commentaire (la maquette avait des dizaines de réponses par énigme).
  const r = (c: number) => Math.min(16, 6 + Math.sqrt(c) * 1.6);
  const grid = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step)
    .map((n) => `<i class="sky-g" style="top:${yp(n).toFixed(2)}%"><span>${n ? COMPACT.format(n) : '0'}</span></i>`)
    .join('');
  const span = Math.round((hi - lo) / DAY);
  const every = Math.max(1, Math.ceil(span / 6));
  const xs = Array.from({ length: Math.floor(span / every) + 1 }, (_, i) => new Date(lo + i * every * DAY).toISOString().slice(0, 10))
    .map((d) => `<span style="left:${xp(dayMs(d)).toFixed(2)}%">${esc(shortDay(d))}</span>`)
    .join('');
  // Les plus petites devant : une grosse étoile ne cache pas les autres.
  const order = videos.map((v, i) => ({ v, i })).sort((a, b) => (b.v.comments ?? 0) - (a.v.comments ?? 0));
  const dots = order
    .map(({ v, i }) => `<span class="star" data-star="${i}" tabindex="0" aria-label="${esc(`${plainHook(v.hook)}, ${nameOf(v.network)} : ${NUM.format(v.views ?? 0)} vues, ${v.comments ?? 0} commentaires`)}" style="${at(v)};--r:${r(v.comments ?? 0).toFixed(1)}px;--c:${colorOf(v.network)}"><i class="dot"></i></span>`)
    .join('');
  const best = videos.reduce((a, b) => ((b.views ?? 0) > (a.views ?? 0) ? b : a));
  const right = xp(dayMs(best.date)) > 50;
  const gap = r(best.comments ?? 0) + 8;
  const label = `<span class="sky-lbl${right ? ' r' : ''}" style="left:calc(${xp(dayMs(best.date)).toFixed(2)}% + ${(NUDGE[best.network] ?? 14) + (right ? -gap : gap)}px);top:${yp(best.views ?? 0).toFixed(2)}%">${esc(`${plainHook(best.hook).slice(0, 38)} · ${nameOf(best.network)} · ${COMPACT.format(best.views ?? 0)}`)}</span>`;
  const from = esc(shortDay(new Date(lo).toISOString().slice(0, 10)));
  const to = esc(shortDay(new Date(hi).toISOString().slice(0, 10)));
  return `<div class="sky-plot" role="img" aria-label="Vues de chaque vidéo par réseau, du ${from} au ${to}">${grid}${dots}${label}</div>
    <div class="sky-xs" aria-hidden="true">${xs}</div>
    <div class="sky-tip" hidden></div>`;
}

function table(videos: Video[]) {
  const rows = [...videos]
    .sort((a, b) => b.date.localeCompare(a.date) || (b.views ?? 0) - (a.views ?? 0))
    .map((v) => `<tr><td>${esc(plainHook(v.hook))}</td><td>${esc(shortDay(v.date))}</td><td><span class="sky-key" style="--c:${colorOf(v.network)}"></span>${esc(PLATFORM_LABEL[v.network] ?? v.network)}</td>
      <td class="num">${v.url ? `<a href="${esc(v.url)}" data-link>${v.views == null ? '—' : NUM.format(v.views)}</a>` : v.views == null ? '—' : NUM.format(v.views)}</td><td class="num">${v.comments ?? '—'}</td><td class="num">${v.likes ?? '—'}</td></tr>`)
    .join('');
  return `<table class="table sky-table-t"><thead><tr><th>Vidéo</th><th>Date</th><th>Réseau</th><th class="num">Vues</th><th class="num">Comm.</th><th class="num">J’aime</th></tr></thead><tbody>${rows}</tbody></table>`;
}

/** « Chaque vidéo, une étoile » : le graphique, sa légende et sa vue en tableau. */
export function skyCard(stats: ReviewStats | null) {
  const videos = (stats?.videos ?? []).filter((v) => v.views != null && v.date);
  const head = `<div class="sec-head"><div><h2>Chaque vidéo, une étoile</h2><p>Plus elle est haute, plus elle a été vue. Plus elle est grosse, plus elle a fait parler.</p></div>
    ${videos.length > 1 ? `<button class="ghost small" data-sky-toggle>${icon('listChecks', 13)} Voir en tableau</button>` : ''}</div>`;
  if (videos.length < 2)
    return `<section class="card sky-card">${head}<p class="muted">${stats ? 'Encore trop peu de chiffres pour un graphique : ils arrivent quelques heures après chaque publication.' : 'Calcul des chiffres…'}</p></section>`;
  const nets = [...new Set(videos.map((v) => (NET_VAR[v.network] ? v.network : 'other')))];
  const legend = nets.map((n) => `<span><i style="background:${n === 'other' ? 'var(--net-other)' : colorOf(n)}"></i>${esc(n === 'other' ? 'Autres réseaux' : nameOf(n))}</span>`).join('');
  return `<section class="card sky-card">${head}
    <div class="sky-legend">${legend}<span class="faint">taille = commentaires</span></div>
    <div class="sky" data-videos="${esc(JSON.stringify(videos.map((v) => [plainHook(v.hook), nameOf(v.network), v.views ?? 0, v.comments ?? 0, shortDay(v.date)])))}">${chart(videos)}</div>
    <div class="sky-table" hidden>${table(videos)}</div></section>`;
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Une leçon en titre + texte, comme la maquette : le titre est ce qui précède « : » quand c'est court
 * (« Régularité : … »), sinon la première phrase quand elle est courte ; sinon pas de titre.
 */
function splitLesson(l: string): [string, string] {
  const colon = l.indexOf(' : ');
  if (colon > 0 && colon <= 40) return [l.slice(0, colon), cap(l.slice(colon + 3).trim())];
  const dot = l.search(/[.!?](\s|$)/);
  if (dot > 0 && dot <= 90 && dot < l.length - 1) return [l.slice(0, dot + 1), l.slice(dot + 1).trim()];
  return ['', l];
}

/** Au-delà, le texte d'une leçon est coupé à trois lignes, avec « Lire la suite ». */
const LONG = 150;
/** Les leçons montrées d'emblée ; les autres sont repliées. */
const FIRST = 3;

/** « Ce que j'en retiens » : les leçons de la dernière revue, chacune applicable en un clic avec Iris. */
export function lessonsCard(p: Project, r: Review | null) {
  if (!r)
    return `<aside class="card lessons"><nakiros-iris state="waiting" color="${esc(p.color)}" class="lessons-iris follow"></nakiros-iris><h2>Ce que j’en retiens</h2>
      <p class="muted">Je n’ai pas encore fait le point sur ${esc(p.name)}. Je regarde ce qui a marché, ce qui n’a pas marché, et je te dis ce que je change.</p>
      <button class="primary magic small" data-build="review">${icon('sparkles', 13)} Faire le point avec Iris</button></aside>`;
  const apply = (lesson: string) =>
    `Dans les échos de ${p.name}, j’ai retenu : « ${lesson} ». Propose-moi ce que ça change dans ce que tu sais du projet (stratégie de contenu, idées, rythme), et attends mon accord avant d’écrire quoi que ce soit.`;
  const insight = (l: string) => {
    const [title, body] = splitLesson(l);
    const long = body.length > LONG;
    return `<div class="insight${long ? ' long' : ''}">${title ? `<b>${esc(title)}</b>` : ''}<p>${esc(body)}</p>
      ${long ? '<button class="more-link" data-insight-more>Lire la suite</button>' : ''}
      <button class="small" data-ask-iris="${esc(apply(l))}">${icon('sparkles', 12)} En tenir compte</button></div>`;
  };
  const rest = r.learnings.slice(FIRST);
  const n = r.decisions.length;
  return `<aside class="card lessons"><nakiros-iris state="ready" color="${esc(p.color)}" class="lessons-iris follow"></nakiros-iris><h2>Ce que j’en retiens</h2>
    <p class="faint">Revue · ${esc(r.period)}</p>
    ${r.learnings.slice(0, FIRST).map(insight).join('')}
    ${rest.length ? `<details class="lessons-more"><summary>${icon('right', 13)} ${rest.length} autre${rest.length > 1 ? 's' : ''} leçon${rest.length > 1 ? 's' : ''}</summary><div class="lessons-more-body">${rest.map(insight).join('')}</div></details>` : ''}
    ${n ? `<details class="lessons-more"><summary>${icon('right', 13)} Ce que je change · ${n} décision${n > 1 ? 's' : ''}</summary>
      <ul class="decided">${r.decisions.map((d) => `<li>${icon('check', 13)}<span>${esc(d)}</span></li>`).join('')}</ul></details>` : ''}
    <button class="ghost small" data-build="review">${icon('refresh', 13)} Refaire le point</button></aside>`;
}

// « Lire la suite » : le texte entier d'une leçon, sans redessiner la page.
document.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-insight-more]');
  if (!b) return;
  const open = b.closest('.insight')!.classList.toggle('open');
  b.textContent = open ? 'Réduire' : 'Lire la suite';
});

// Bascule graphique ↔ tableau, et l'infobulle d'une étoile (sans redessiner la page).
document.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-sky-toggle]');
  if (!b) return;
  const card = b.closest('.sky-card')!;
  const chartBox = card.querySelector<HTMLElement>('.sky')!;
  const tableBox = card.querySelector<HTMLElement>('.sky-table')!;
  const toTable = !chartBox.hidden;
  chartBox.hidden = toTable;
  card.querySelector<HTMLElement>('.sky-legend')!.hidden = toTable;
  tableBox.hidden = !toTable;
  b.innerHTML = toTable ? `${icon('chart', 13)} Voir le graphique` : `${icon('listChecks', 13)} Voir en tableau`;
});

function showTip(g: Element) {
  const box = g.closest<HTMLElement>('.sky')!;
  const tip = box.querySelector<HTMLElement>('.sky-tip')!;
  const rows = JSON.parse(box.dataset.videos ?? '[]') as [string, string, number, number, string][];
  const [hook, net, views, comments, day] = rows[Number((g as HTMLElement).dataset.star)] ?? [];
  if (hook == null) return;
  const c = g.querySelector('.dot')!.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  tip.innerHTML = `<b>${esc(hook)}</b><span>${esc(net)} · ${esc(day)}</span><span class="num">${NUM.format(views)} vues · ${comments} commentaire${comments > 1 ? 's' : ''}</span>`;
  tip.style.left = `${c.left - b.left + c.width / 2}px`;
  tip.style.top = `${c.top - b.top}px`;
  tip.hidden = false;
  box.querySelectorAll('.star.hot').forEach((x) => x.classList.remove('hot'));
  g.classList.add('hot');
}
function hideTip(box: Element | null) {
  if (!box) return;
  box.querySelector<HTMLElement>('.sky-tip')!.hidden = true;
  box.querySelectorAll('.star.hot').forEach((x) => x.classList.remove('hot'));
}
document.addEventListener('pointerover', (ev) => {
  const g = (ev.target as Element).closest?.('.sky .star');
  if (g) showTip(g);
});
document.addEventListener('pointerout', (ev) => {
  const from = (ev.target as Element).closest?.('.sky .star');
  const to = (ev.relatedTarget as Element | null)?.closest?.('.sky .star');
  if (from && !to) hideTip(from.closest('.sky'));
});
document.addEventListener('focusin', (ev) => {
  const g = (ev.target as Element).closest?.('.sky .star');
  if (g) showTip(g);
});
document.addEventListener('focusout', (ev) => {
  const g = (ev.target as Element).closest?.('.sky .star');
  if (g) hideTip(g.closest('.sky'));
});
