// Planning : où en est chaque post (un seul code de statut) et ses pastilles de réseau.
import type { Item, Overview } from './api';
import { PLATFORM_LABEL, dayLabel, esc, todayIso } from './format';
import { netStatus } from './views';

const SHORT: Record<string, string> = { tiktok: 'TT', instagram: 'IG', youtube: 'YT', x: 'X', facebook: 'FB', linkedin: 'LI' };

/**
 * Où en est un post du Planning, avec sa couleur : À valider · Programmé · À la main · Publié · Échec.
 * « plan » ne sert qu'aux puces réseau : ce réseau n'a pas encore reçu le post.
 */
export type Tone = 'val' | 'plan' | 'prog' | 'hand' | 'pub' | 'fail';
export const TONE_LABEL: Record<Tone, string> = { val: 'À valider', plan: 'Programmé', prog: 'Programmé', hand: 'À publier toi-même', pub: 'Publié', fail: 'Échec' };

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
export const lineOf = (item: Item, tone: Tone) => {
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
  const own = Object.entries(item.direct).find(([, d]) => d.unlinked && d.state === 'scheduled');
  return own ? `Programmé dans ${PLATFORM_LABEL[own[0]] ?? own[0]}` : TONE_LABEL[tone];
};

/** Pastille d'un réseau sous la vignette, colorée par son état. */
export const netChip = (item: Item, p: string, tone: Tone) => {
  const s = netStatus(item, p);
  const key: Tone = s.cls === 'ok' ? 'pub' : s.cls === 'fail' ? 'fail' : s.cls === 'warn' ? 'hand' : tone === 'prog' && item.status === 'scheduled' ? 'prog' : 'plan';
  return `<span class="net t-${key}" title="${esc(s.text)}">${esc(SHORT[p] ?? p.slice(0, 2).toUpperCase())}</span>`;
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
