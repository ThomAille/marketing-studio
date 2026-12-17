// « Ton tour » : tout ce qui ne part pas sans toi, dans le même ordre pour Aujourd'hui et le tri.
// Les mêmes ensembles que turnCount (drafts.ts) : à valider, messages à relire, posts et vidéos à publier toi-même.
import type { Draft } from './api';
import { CHANNEL, draftList, waiting } from './drafts';
import { FORMAT_CHIP } from './editorBar';
import { PLATFORM_LABEL, dateShort, esc, plainHook, shortDay, todayIso } from './format';
import { cleanTitle } from './lexicon';
import { videoRows } from './planning';
import { duePosts, netName } from './posts';
import { app } from './state';
import type { VideoTodo } from './views';

export type Turn =
  | { kind: 'valider'; id: string; d: Draft }
  | { kind: 'message'; id: string; d: Draft }
  | { kind: 'hand'; id: string; d: Draft }
  | { kind: 'video'; id: string; v: VideoTodo };

const today = () => todayIso(app.overview?.now ?? new Date().toISOString());
const dkey = (d: Draft) => `${d.gameId}|${d.id}`;

/** Tout ce qui t'attend : à publier toi-même (en retard d'abord), à valider (par heure), puis les messages. */
export function turnItems(): Turn[] {
  const shown = (gameId: string) => !app.hidden.has(gameId);
  const day = today();
  const list = draftList();
  const by = (a: string, b: string) => a.localeCompare(b);
  const at = (d: { localDate: string | null; localTime: string | null }) => `${d.localDate ?? '9999'} ${d.localTime ?? ''}`;
  const hand: (Turn & { at: string })[] = [
    ...duePosts(list, day).filter((d) => shown(d.gameId)).map((d) => ({ kind: 'hand' as const, id: `hand:${dkey(d)}`, d, at: at(d) })),
    ...videoRows().filter((v) => shown(v.item.gameId)).map((v) => ({ kind: 'video' as const, id: `video:${v.item.key}:${v.net}`, v, at: at(v.item) })),
  ].sort((a, b) => by(a.at, b.at));
  const valider = list.filter((d) => d.post && waiting(d) && shown(d.gameId)).sort((a, b) => by(at(a), at(b)));
  const messages = list.filter((d) => !d.post && waiting(d) && shown(d.gameId));
  return [
    ...hand.map(({ at: _, ...t }) => t as Turn),
    ...valider.map((d) => ({ kind: 'valider' as const, id: `valider:${dkey(d)}`, d })),
    ...messages.map((d) => ({ kind: 'message' as const, id: `message:${dkey(d)}`, d })),
  ];
}

/** Environ combien de minutes : une par validation ou message, deux par publication à la main. */
export const minutesOf = (turns: Turn[]) => turns.reduce((n, t) => n + (t.kind === 'hand' || t.kind === 'video' ? 2 : 1), 0);

/** Le projet d'un élément : nom, couleur. */
export const projectOf = (t: Turn) => (t.kind === 'video' ? { id: t.v.item.gameId, name: t.v.item.gameName, color: t.v.item.gameColor } : { id: t.d.gameId, name: t.d.gameName, color: t.d.gameColor });

export const titleOf = (t: Turn) =>
  t.kind === 'video' ? plainHook(t.v.item.hook)
  : t.kind === 'message' && t.d.comment ? `Réponse à ${t.d.comment.author}`
  : cleanTitle(t.d.title, t.d.format);

/** Le réseau, en clair. */
export const networkOf = (t: Turn) =>
  t.kind === 'video' ? PLATFORM_LABEL[t.v.net] ?? t.v.net
  : t.kind === 'message' ? (t.d.comment ? netName(t.d.comment.network) : CHANNEL[t.d.channel] ?? t.d.channel)
  : netName(t.d.channel);

/** Le réseau, en abrégé comme sur la maquette : IG, TT, YT… */
const ABBR: Record<string, string> = { youtube: 'YT', tiktok: 'TT', instagram: 'IG', linkedin: 'in', x: 'X', facebook: 'FB', threads: 'TH', bluesky: 'BS', discord: 'DC', reddit: 'RD' };
export const netKeyOf = (t: Turn) =>
  t.kind === 'video' ? t.v.net : t.kind === 'message' ? (t.d.comment?.network ?? t.d.channel) : t.d.channel;
export const netAbbr = (key: string) => ABBR[key] ?? key.slice(0, 2).toUpperCase();

/** Le format, en clair : Vidéo, Carrousel, Post texte, Commentaire… */
export const formatOf = (t: Turn) =>
  t.kind === 'video' ? 'Vidéo' : t.kind === 'message' ? CHANNEL[t.d.channel] ?? t.d.channel : FORMAT_CHIP[t.d.format]?.[1] ?? t.d.format;

/** Le geste à faire, en un verbe. */
export function verbOf(t: Turn) {
  if (t.kind === 'valider') return 'Valider';
  if (t.kind === 'hand') return `Publier sur ${netName(t.d.channel)}`;
  if (t.kind === 'message')
    return t.d.channel === 'comment' ? 'Relire la réponse' : t.d.channel === 'discord' ? 'Envoyer sur Discord' : t.d.channel === 'reddit' ? 'Publier sur Reddit' : 'Publier l’article';
  const { net, byHand, direct } = t.v;
  if (net === 'tiktok') return 'Finir dans TikTok';
  if (net === 'instagram') return byHand ? 'Publier sur Instagram' : direct.state === 'draft' ? 'Finir dans Instagram' : 'Publier sur Instagram';
  return `Publier sur ${PLATFORM_LABEL[net] ?? net}`;
}

/** Pour quand : « aujourd'hui 18:00 », « en retard · prévu lun. 7 », « mar. 16 08:00 ». HTML. */
export function dueOf(t: Turn) {
  const day = today();
  const when = (date: string | null, time: string | null) => {
    if (!date) return 'sans créneau';
    const label = date === day ? 'aujourd’hui' : shortDay(date);
    return date < day ? `<span class="late">en retard · prévu ${esc(label)}</span>` : `${esc(label)} ${esc(time ?? '')}`.trim();
  };
  if (t.kind === 'video') return when(t.v.item.localDate, t.v.item.localTime);
  if (t.kind === 'message') return t.d.modified ? `proposé ${esc(dateShort(t.d.modified))}` : '';
  if (!t.d.localDate && t.d.when) return t.d.when === 'stock' ? 'pour le stock' : 'part aussitôt';
  return when(t.d.localDate, t.d.localTime);
}

/** La première image d'un élément, s'il en a une. */
export function imageOf(t: Turn): string | null {
  if (t.kind === 'video') return t.v.item.poster ?? t.v.item.thumb;
  if (t.kind === 'message') return null;
  return t.d.format === 'text' ? t.d.imageSrc : t.d.slides.find((s) => s.imageSrc)?.imageSrc ?? null;
}
