import { convertFileSrc } from '@tauri-apps/api/core';
import type { Status } from './api';

export const esc = (s: string | null | undefined): string =>
  (s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Langue des vidéos d'un projet, pour « vidéos en … ». */
export const languageLabel = (code: string): string =>
  ({ en: 'anglais', es: 'espagnol' } as Record<string, string>)[code] ?? 'français';

/** « Le roi est *mort* » → texte avec les mots mis en avant. */
export const hookHtml = (hook: string): string =>
  esc(hook)
    .split('*')
    .map((part, i) => (i % 2 ? `<em>${part}</em>` : part))
    .join('');

export const plainHook = (hook: string): string => hook.replace(/\*/g, '');

export const fileUrl = (path: string | null): string | null => (path ? convertFileSrc(path) : null);

let tz = 'Europe/Paris';
export const setTimezone = (zone: string) => {
  tz = zone;
};

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { timeZone: tz, ...opts });

// Les dates « AAAA-MM-JJ » sont des jours locaux : midi UTC évite tout décalage de fuseau.
const dayDate = (isoDay: string) => new Date(`${isoDay}T12:00:00Z`);

export const dayLabel = (isoDay: string) => {
  const d = dayDate(isoDay);
  return {
    weekday: new Intl.DateTimeFormat('fr-FR', { weekday: 'short', timeZone: 'UTC' }).format(d),
    day: new Intl.DateTimeFormat('fr-FR', { day: 'numeric', timeZone: 'UTC' }).format(d),
  };
};

export const shortDay = (isoDay: string) =>
  new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(dayDate(isoDay));

export const weekRange = (startIso: string) => {
  const start = dayDate(startIso);
  const end = new Date(start.getTime() + 6 * 86400000);
  const f = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return `${f.format(start)} – ${f.format(end)}`;
};

export const addDays = (isoDay: string, days: number) =>
  new Date(dayDate(isoDay).getTime() + days * 86400000).toISOString().slice(0, 10);

export const dateTime = (iso: string | null) =>
  iso ? fmt({ weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '';

export const dateShort = (iso: string | null) =>
  iso ? fmt({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '';

export const todayIso = (nowIso: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowIso));

export const STATUS_LABEL: Record<Status, string> = {
  planned: 'Prévu',
  scheduled: 'Programmé',
  published: 'Publié',
  failed: 'Échec',
  skipped: 'Retiré',
};

export const PLATFORM_LABEL: Record<string, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  facebook: 'Facebook',
  x: 'X',
  discord: 'Discord',
  reddit: 'Reddit',
  threads: 'Threads',
  linkedin: 'LinkedIn',
};

export const PILLAR_LABEL: Record<string, string> = {
  enigme: 'Énigme',
  reponse: 'Solution',
  gameplay: 'Gameplay',
  fonctionnalite: 'Fonctionnalité',
  coulisses: 'Coulisses',
  humour: 'Humour',
  defi: 'Défi',
  univers: 'Univers',
  communaute: 'Communauté',
};
