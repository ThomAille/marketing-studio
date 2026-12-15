// Projets de tout type : ce qu'ils sont, où ils publient, sous quels formats, avec quelles méthodes OpenClaudia.
import type { Project, ProjectKind } from './api';

export type SourceId = 'code' | 'site' | 'media' | 'docs' | 'other';

export type Kind = {
  id: ProjectKind;
  label: string;
  /** Pour l'en-tête du projet : « Marque perso · français ». */
  short: string;
  example: string;
  nets: string[];
  sources: SourceId[];
  objective: string;
};

export const KINDS: Kind[] = [
  { id: 'jeu', label: 'Un jeu', short: 'Jeu', example: 'Mon jeu d’enquête sort sur mobile : je veux des joueurs qui reviennent chaque jour.', nets: ['tiktok', 'instagram', 'youtube'], sources: ['code', 'site', 'media'], objective: 'Téléchargements, puis joueurs qui reviennent' },
  { id: 'logiciel', label: 'Une app ou un logiciel', short: 'Logiciel', example: 'Un outil open source pour les développeurs qui utilisent Claude Code.', nets: ['x', 'reddit', 'linkedin'], sources: ['code'], objective: 'Installations ou inscriptions' },
  { id: 'perso', label: 'Toi, ta marque perso', short: 'Marque perso', example: 'Moi, développeur indé : je raconte ce que je construis avec Claude.', nets: ['linkedin'], sources: ['other', 'docs'], objective: 'Abonnés et messages reçus' },
  { id: 'activite', label: 'Une activité, une boutique', short: 'Activité', example: 'Des livres écrits en classe, pour les enseignants du primaire.', nets: ['instagram', 'facebook'], sources: ['site', 'media'], objective: 'Demandes, inscriptions ou commandes' },
  { id: 'page', label: 'Une page, une communauté', short: 'Page', example: 'Une page Instagram autour de l’écriture et des histoires.', nets: ['instagram'], sources: ['media', 'docs'], objective: 'Abonnés et partages' },
];

export const kindOf = (id: string | null | undefined): Kind => KINDS.find((k) => k.id === id) ?? KINDS[0];

/** Jeux et logiciels ont un statut (sorti, beta…) et un lancement à préparer. */
export const hasRelease = (kind: string) => kind === 'jeu' || kind === 'logiciel';

/** Réseaux que le moteur sait servir (publication par l'API du réseau, navigateur ou brouillon). */
export const ALL_NETWORKS: { id: string; label: string }[] = [
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'threads', label: 'Threads' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'x', label: 'X' },
  { id: 'bluesky', label: 'Bluesky' },
  { id: 'reddit', label: 'Reddit' },
  { id: 'discord', label: 'Discord' },
];
export const MANUAL_NETWORKS = new Set(['reddit', 'discord']);

export const FORMATS: { id: string; label: string }[] = [
  { id: 'video', label: 'Vidéo 9:16' },
  { id: 'text', label: 'Post texte' },
  { id: 'carousel', label: 'Carrousel' },
  { id: 'photo', label: 'Photo' },
  { id: 'story', label: 'Story 9:16' },
];
export const formatLabel = (id: string) => FORMATS.find((f) => f.id === id)?.label ?? id;

/** Formats que chaque réseau accueille (le Reel d'Instagram est une vidéo 9:16). */
const NET_FORMATS: Record<string, string[]> = {
  linkedin: ['text', 'carousel'],
  instagram: ['carousel', 'photo', 'video', 'story'],
  facebook: ['text', 'photo'],
  threads: ['text'],
  tiktok: ['video'],
  youtube: ['video'],
  x: ['text'],
  bluesky: ['text'],
  reddit: ['text'],
  discord: ['text'],
};

/** Formats proposés pour ces réseaux ; un jeu garde la vidéo, ce que l'app fait de mieux pour lui. */
export function suggestFormats(kind: string, nets: string[]): string[] {
  const all = FORMATS.map((f) => f.id).filter((f) => nets.some((n) => NET_FORMATS[n]?.includes(f)));
  if (kind === 'jeu' && all.includes('video')) return ['video'];
  return all;
}

export const VIDEO_NETS = new Set(['tiktok', 'youtube', 'instagram']);
const SOCIAL_NETS = new Set(['instagram', 'tiktok', 'youtube', 'facebook', 'threads']);

export type Method = { section: string; title: string; skills: string[]; text: string; on: boolean };

/** Les méthodes OpenClaudia d'un projet, selon ce qu'il est et où il publie. */
export function methodPlan(kind: string, nets: string[]): Method[] {
  const has = (n: string) => nets.includes(n);
  // content-calendar d'abord : c'est lui qui écrit la stratégie de contenu (piliers, rythme), les autres l'adaptent à chaque réseau.
  const content = [
    'content-calendar',
    ...(has('linkedin') ? ['linkedin-content'] : []),
    ...(nets.some((n) => SOCIAL_NETS.has(n)) ? ['social-content'] : []),
    ...(has('reddit') ? ['reddit-marketing'] : []),
    ...(has('x') || has('bluesky') ? ['thread-writer'] : []),
  ];
  const perso = kind === 'perso';
  const release = hasRelease(kind);
  return [
    { section: 'positioning', title: 'Positionnement', skills: perso ? ['icp-builder'] : ['product-marketing', 'icp-builder'], text: perso ? 'Qui doit te lire, ce que tu leur apportes, ce que tu ne dis jamais.' : 'Pour qui, en quoi c’est différent, et 3 promesses avec leurs preuves.', on: true },
    { section: 'content', title: 'Stratégie de contenu', skills: content, text: 'Piliers, rythme et formats, réseau par réseau.', on: true },
    { section: 'launch', title: 'Lancement', skills: ['launch-strategy'], text: release ? 'Le plan de la sortie, phase par phase.' : 'Pas proposé : rien à lancer pour l’instant.', on: release },
    { section: 'growth', title: 'Croissance', skills: ['growth-strategy'], text: 'La métrique qui compte et les expériences à tenter.', on: true },
    { section: 'ideas', title: 'Calendrier et bilan', skills: ['content-calendar'], text: 'La réserve d’idées, puis un bilan chaque semaine.', on: true },
  ];
}

/** Méthode principale d'une section pour ce projet (celle que l'assistant charge). */
export function skillFor(section: string, p: Pick<Project, 'kind' | 'platforms'>): string {
  const plan = methodPlan(p.kind, p.platforms);
  if (section === 'review') return 'content-calendar';
  const m = plan.find((x) => x.section === section);
  return m?.skills[0] ?? 'marketing-ideas';
}

/** Les autres méthodes à utiliser en plus de la principale. */
export function extraSkills(section: string, p: Pick<Project, 'kind' | 'platforms'>): string[] {
  if (section === 'review') return [];
  return methodPlan(p.kind, p.platforms).find((x) => x.section === section)?.skills.slice(1) ?? [];
}

/** L'utilisateur publie lui-même ce projet (copier-coller) : l'app n'envoie rien. */
export const byHand = (p: Pick<Project, 'validation'>) => p.validation === 'hand';

/**
 * Un projet a besoin du passage automatique : il monte des vidéos, ou des posts partent seuls. Un projet
 * de posts publiés à la main n'en a pas besoin (rien à préparer la nuit, rien à envoyer).
 */
export const needsSchedule = (projects: Project[]) => projects.some((p) => p.active && (makesVideos(p.formats) || !byHand(p)));

/** Le projet a-t-il besoin de l'atelier vidéo, de l'éditeur de posts, ou des deux ? */
export const makesVideos = (formats: string[]) => !formats.length || formats.includes('video');
export const makesPosts = (formats: string[]) => formats.some((f) => f !== 'video');

/** Ce que les réseaux choisis demandent comme atelier. */
export function atelierText(formats: string[]) {
  const v = formats.includes('video');
  const p = makesPosts(formats);
  return v && p ? 'Montage vidéo et éditeur de posts' : v ? 'Montage vidéo' : p ? 'Éditeur de posts et de carrousels' : '—';
}

export const hasVideoNet = (nets: string[]) => nets.some((n) => VIDEO_NETS.has(n));

/** « Sorti », « Beta », « En développement » pour un jeu ou un logiciel ; « Marque perso », « Activité »… sinon. */
export const statusLabel = (p: Pick<Project, 'kind' | 'status'>) =>
  hasRelease(p.kind) ? (p.status === 'sorti' ? 'Sorti' : p.status === 'beta' ? 'Beta' : 'En développement') : kindOf(p.kind).short;
