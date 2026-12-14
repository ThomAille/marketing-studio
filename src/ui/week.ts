// Planning « Régie » : chaque post en vignette 9:16, un seul code de statut, la réserve par projet.
import type { Health, Item, Overview } from './api';
import { PLATFORM_LABEL, dayLabel, esc, fileUrl, hookHtml, plainHook, shortDay, todayIso } from './format';
import { netStatus } from './views';

const SHORT: Record<string, string> = { tiktok: 'TT', instagram: 'IG', youtube: 'YT', x: 'X', facebook: 'FB', linkedin: 'LI' };

/**
 * Où en est un post du Planning, avec sa couleur : À valider · Programmé · À la main · Publié · Échec.
 * « plan » ne sert qu'aux puces réseau : ce réseau n'a pas encore reçu le post.
 */
export type Tone = 'val' | 'plan' | 'prog' | 'hand' | 'pub' | 'fail';
export const TONE_LABEL: Record<Tone, string> = { val: 'À valider', plan: 'Programmé', prog: 'Programmé', hand: 'À la main', pub: 'Publié', fail: 'Échec' };

/** Brouillon ou Reel « à la main » dont l'heure est passée : il attend que tu le publies. */
const handNet = (item: Item): string | null => {
  if (!item.slot || Date.parse(item.slot) > Date.now()) return null;
  const hit = Object.entries(item.direct).find(
    ([net, d]) => (d.manual || d.unlinked || net === 'tiktok') && (d.state === 'draft' || d.state === 'waiting'),
  );
  return hit ? hit[0] : null;
};

export const toneOf = (item: Item): Tone => {
  if (item.status === 'failed' || item.platforms.some((p) => netStatus(item, p).cls === 'fail')) return 'fail';
  if (item.status !== 'skipped' && handNet(item)) return 'hand';
  if (item.status === 'published') return 'pub';
  return 'prog';
};

const compact = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });
const views = (item: Item) => Object.values(item.stats ?? {}).reduce((n, c) => n + (c?.views ?? 0), 0);

/** Ce qu'on lit sous la vignette : où en est le post, en quelques mots. */
const lineOf = (item: Item, tone: Tone) => {
  if (tone === 'fail') {
    const net = item.platforms.find((p) => netStatus(item, p).cls === 'fail');
    return net ? `Échec sur ${PLATFORM_LABEL[net] ?? net}` : 'Échec';
  }
  if (tone === 'hand') {
    const net = handNet(item)!;
    return `À publier sur ${PLATFORM_LABEL[net] ?? net}`;
  }
  if (tone === 'pub') {
    const v = views(item);
    return v ? `Publié · ${compact.format(v)} vue${v > 1 ? 's' : ''}` : 'Publié';
  }
  return TONE_LABEL[tone];
};

/** Pastille d'un réseau sous la vignette, colorée par son état. */
const netChip = (item: Item, p: string, tone: Tone) => {
  const s = netStatus(item, p);
  const key: Tone = s.cls === 'ok' ? 'pub' : s.cls === 'fail' ? 'fail' : s.cls === 'warn' ? 'hand' : tone === 'prog' && item.status === 'scheduled' ? 'prog' : 'plan';
  return `<span class="net t-${key}" title="${esc(s.text)}">${esc(SHORT[p] ?? p.slice(0, 2).toUpperCase())}</span>`;
};

const projectVars = (color: string) => `--project:${esc(color)};--project-light:color-mix(in oklch, ${esc(color)} 55%, white)`;

/** Un post du calendrier : sa vidéo en 9:16 (l'affiche porte déjà l'accroche), l'heure et son statut. */
export const tile = (item: Item, past: boolean, nets: string[] = item.platforms) => {
  const tone = toneOf(item);
  const poster = fileUrl(item.poster);
  const thumb = poster ? null : fileUrl(item.thumb);
  const frame = poster
    ? `<img src="${poster}" alt="" loading="lazy" />`
    : `${thumb ? `<img src="${thumb}" alt="" loading="lazy" />` : ''}<span class="tile-shade"></span><span class="tile-hook">${hookHtml(item.hook)}</span>`;
  const label = `${item.gameName}, ${item.localTime ?? ''} : ${plainHook(item.hook)} (${lineOf(item, tone)})`;
  return `
  <button class="tile ${past && tone === 'pub' ? 'done' : ''} ${isOpen(item) ? 'open' : ''}" data-open="${esc(item.key)}" style="${projectVars(item.gameColor)}" aria-label="${esc(label)}">
    <span class="tile-frame ${poster ? '' : 'raw'}">${frame}
      <span class="tile-top"><span class="tile-time">${esc(item.localTime ?? '')}</span><span class="tile-dot t-${tone}"></span></span>
      ${item.error && item.status !== 'published' ? '<span class="tile-warn" title="Voir le détail">!</span>' : ''}
    </span>
    <span class="tile-nets"><span class="project-dot"></span>${item.locale ? `<span class="net lang">${esc(item.locale.toUpperCase())}</span>` : ''}${nets.map((p) => netChip(item, p, tone)).join('')}</span>
    <span class="tile-line">${esc(lineOf(item, tone))}</span>
  </button>`;
};

/** Le post ouvert dans le tiroir garde un liseré (réglé par planning.ts). */
let openKey: string | null = null;
export const setOpenTile = (key: string | null) => (openKey = key);
const isOpen = (item: Item) => openKey === item.key;

/** Vignettes d'un jour venues d'ailleurs que la file des vidéos (posts texte, carrousels), avec leur heure. */
export type Extra = { time: string; html: string };

/** `netsOf` : réseaux d'un post pas encore programmé (ceux de sa langue dans le projet). */
export const weekView = (
  ov: Overview,
  visible: (gameId: string) => boolean,
  netsOf: (item: Item) => string[] = (i) => i.platforms,
  extras: (date: string) => Extra[] = () => [],
) => {
  const today = todayIso(ov.now);
  return ov.days
    .map((day) => {
      const items = day.items.filter((i) => visible(i.gameId));
      const { weekday, day: num } = dayLabel(day.date);
      const past = day.date < today;
      const tiles = [...items.map((i) => ({ time: i.localTime ?? '', html: tile(i, past, netsOf(i)) })), ...extras(day.date)].sort((a, b) => a.time.localeCompare(b.time));
      return `
      <div class="day ${day.date === today ? 'today' : ''}">
        <div class="day-head"><span class="dow">${esc(weekday)}</span><span class="num">${esc(num)}</span></div>
        ${tiles.length ? tiles.map((t) => t.html).join('') : `<p class="day-empty">${past ? '—' : 'Rien de prévu'}</p>`}
      </div>`;
    })
    .join('');
};

/** « 9 posts sur 3 réseaux · 4 déjà publiés partout » pour la semaine affichée. */
/** `others` : posts texte et carrousels de la semaine (leur réseau, publiés ou non). */
export const weekLead = (
  ov: Overview,
  visible: (gameId: string) => boolean,
  netsOf: (item: Item) => string[] = (i) => i.platforms,
  others: { net: string; done: boolean }[] = [],
) => {
  const items = ov.days.flatMap((d) => d.items).filter((i) => visible(i.gameId));
  const total = items.length + others.length;
  if (!total) return 'Rien de prévu cette semaine.';
  const nets = new Set([...items.flatMap((i) => netsOf(i)), ...others.map((o) => o.net)]).size;
  const done = items.filter((i) => toneOf(i) === 'pub').length + others.filter((o) => o.done).length;
  return `${total} post${total > 1 ? 's' : ''} sur ${nets} réseau${nets > 1 ? 'x' : ''}${done ? ` · ${done} déjà publié${done > 1 ? 's' : ''}` : ''}. Clique un post pour le voir, relire ses textes ou le retirer.`;
};

const HORIZON_DAYS = 21;

/** Réserve de chaque projet : jusqu'où elle tient, et si l'assistant va bientôt écrire. */
export const reserveView = (health: Health, visible: (gameId: string) => boolean, nowIso: string, colors: Map<string, string>) => {
  const today = Date.parse(todayIso(nowIso));
  const rows = health.runway
    .filter((r) => visible(r.gameId))
    .map((r) => {
      const days = r.until ? Math.max(0, Math.round((Date.parse(r.until) - today) / 86_400_000)) : 0;
      const pct = Math.min(100, Math.round((days / HORIZON_DAYS) * 100));
      const low = r.emptySoon > 0;
      const label = r.queued
        ? `${r.queued} post${r.queued > 1 ? 's' : ''} · jusqu’au ${esc(shortDay(r.until!))}${low ? (health.claude && r.writes ? ', écriture au prochain passage' : ', presque vide') : ''}`
        : 'Rien en réserve';
      return `<div class="reserve-row ${low ? 'low' : ''} ${r.queued ? '' : 'none'}" style="--project:${esc(colors.get(r.gameId) ?? '#868b98')}">
        <span class="reserve-name"><span class="project-dot"></span>${esc(r.gameName)}</span>
        <span class="reserve-bar"><i style="width:${pct}%"></i></span>
        <span class="reserve-label">${label}</span>
      </div>`;
    });
  if (!rows.length) return '';
  return `<section class="card reserve" aria-label="Réserve de posts">
    <div class="reserve-head"><h2>Réserve de posts</h2><span class="muted">Sous 5 jours de réserve, Claude écrit de nouveaux posts au passage du matin, dans le format de chaque projet. Sauf là où tu valides chaque post : rien ne s’écrit sans ta demande.</span></div>
    ${rows.join('')}
  </section>`;
};

/** Prochain post à partir, pour la barre du haut : « 18:00 » aujourd'hui, « lun. 12:00 » sinon. */
export const nextPublication = (ov: Overview | null): string | null => {
  if (!ov) return null;
  const now = Date.parse(ov.now);
  const today = todayIso(ov.now);
  const next = ov.days
    .flatMap((d) => d.items)
    .filter((i) => i.slot && Date.parse(i.slot) > now && (i.status === 'scheduled' || i.status === 'planned'))
    .sort((a, b) => Date.parse(a.slot!) - Date.parse(b.slot!))[0];
  if (!next) return null;
  return next.localDate === today ? (next.localTime ?? '') : `${dayLabel(next.localDate ?? today).weekday} ${next.localTime ?? ''}`;
};
