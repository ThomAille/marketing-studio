import { convertFileSrc } from '@tauri-apps/api/core';
import type { Counts, Project, Status } from './api';

export const esc = (s: string | null | undefined): string =>
  (s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Langue des vidéos d'un projet, pour « vidéos en … ». */
const LANG_NAMES = (() => {
  try {
    return new Intl.DisplayNames(['fr'], { type: 'language' });
  } catch {
    return null;
  }
})();

/** Nom d'une langue en français, pour tous les codes (« de » → « allemand », « pt-BR » → « portugais (Brésil) »). */
export const languageLabel = (code: string): string => {
  try {
    return LANG_NAMES?.of(code) ?? code;
  } catch {
    return code;
  }
};

/** Langues courantes, pour choisir la langue principale d'un nouveau projet. */
export const COMMON_LANGUAGES = ['fr', 'en', 'es', 'de', 'it', 'pt', 'pt-BR', 'nl', 'pl', 'sv', 'da', 'fi', 'cs', 'sk', 'hu', 'ro', 'bg', 'el', 'hr', 'sl', 'et', 'lv', 'lt', 'ja', 'ko', 'zh-Hans'];

/** « vidéos en français · anglais (en pause) » pour l'en-tête d'un projet. */
export const languagesLine = (p: Project): string =>
  `${!p.formats?.length || p.formats.includes('video') ? 'vidéos' : 'posts'} en ${(p.languages?.length ? p.languages : [{ lang: p.language, active: p.active, main: true }])
    .map((l) => `${languageLabel(l.lang)}${!l.main && !l.active ? ' (en pause)' : ''}`)
    .join(' · ')}`;

const numbers = new Intl.NumberFormat('fr-FR');

/** « 1 234 vues · 56 j’aime · 3 commentaires » ; vide quand le réseau n'a donné aucun chiffre. */
export const countsText = (c?: Counts | null): string =>
  c
    ? ([
        [c.views, 'vue', 'vues'],
        [c.likes, 'j’aime', 'j’aime'],
        [c.comments, 'commentaire', 'commentaires'],
        [c.shares, 'partage', 'partages'],
      ] as const)
        .filter(([n]) => n != null)
        .map(([n, one, many]) => `${numbers.format(n!)} ${n! > 1 ? many : one}`)
        .join(' · ')
    : '';

/** « Le roi est *mort* » → texte avec les mots mis en avant. */
export const hookHtml = (hook: string): string =>
  esc(hook)
    .split('*')
    .map((part, i) => (i % 2 ? `<em>${part}</em>` : part))
    .join('');

export const plainHook = (hook: string): string => hook.replace(/\*/g, '');

export const fileUrl = (path: string | null): string | null => (path ? convertFileSrc(path) : null);

/** 12,4 → « 0:12 » ; avec `tenths`, « 0:12,4 ». */
export const clipTime = (seconds: number, tenths = false): string => {
  const s = Math.max(0, seconds);
  const whole = Math.floor(s);
  const tail = tenths ? `,${Math.floor((s - whole) * 10 + 1e-6)}` : '';
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}${tail}`;
};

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

export const addDays = (isoDay: string, days: number) =>
  new Date(dayDate(isoDay).getTime() + days * 86400000).toISOString().slice(0, 10);

/** Un montant en dollars : « 0,42 $ », « 120 $ ». */
export const usd = (n: number): string => {
  if (n > 0 && n < 0.01) return '< 0,01 $';
  const digits = n >= 100 ? 0 : 2;
  return `${n.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} $`;
};

/** Un nombre de jetons, arrondi : « 850 », « 61 k », « 1,2 M ». */
export const tokenCount = (n: number): string =>
  n < 1000 ? String(n) : n < 1e6 ? `${Math.round(n / 1000)} k` : `${(n / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M`;

/** « claude-opus-5-5 » → « Opus 5.5 ». */
export const modelName = (id?: string | null): string => {
  const m = /(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d+))?/.exec(id ?? '');
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ''}` : (id ?? '');
};

export const dateTime = (iso: string | null) =>
  iso ? fmt({ weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '';

export const dateShort = (iso: string | null) =>
  iso ? fmt({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '';

export const todayIso = (nowIso: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowIso));

/** Une date telle qu'un champ « date et heure » la veut, à l'heure du studio : « 2026-12-18T18:00 ». */
export const localInput = (iso: string) =>
  `${todayIso(iso)}T${new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))}`;

/** Quand, en court : « à l’instant », « 14:05 » (aujourd’hui), « hier », « 11 déc. ». */
export const dateAgo = (iso: string | null) => {
  if (!iso) return '';
  const at = new Date(iso);
  const now = Date.now();
  if (now - at.getTime() < 60_000) return 'à l’instant';
  const day = todayIso(iso);
  if (day === todayIso(new Date(now).toISOString())) return fmt({ hour: '2-digit', minute: '2-digit' }).format(at);
  if (day === todayIso(new Date(now - 864e5).toISOString())) return 'hier';
  return fmt({ day: 'numeric', month: 'short' }).format(at);
};

export const STATUS_LABEL: Record<Status, string> = {
  planned: 'Programmé',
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

/** Une durée de vidéo : « 4,8 s ». */
export const secs = (t: number) => `${(Math.round(t * 10) / 10).toLocaleString('fr-FR')} s`;
