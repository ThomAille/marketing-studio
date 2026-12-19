import { invoke } from '@tauri-apps/api/core';
import type { StyleElement, StyleLook, StyleScreen, VideoProps } from '../video/types';
import type { MusicPick } from './api';

/** Types et commandes de l'Atelier (src-tauri/src/engine/atelier.rs). */

export type Scene = {
  image: string;
  zone?: string;
  text?: string | null;
  position?: 'top' | 'bottom';
  seconds?: number;
  reveal?: boolean;
  /** Clip vidéo : passage joué, ou début en secondes ; son d'origine gardé. */
  moment?: string;
  start?: number;
  sound?: boolean;
  /** Clip vidéo : sa vitesse (0.25 à 4) ; absente : normale. */
  speed?: number;
  /** Le cadrage fait à la main sur l'aperçu ; il passe avant `zone`. */
  crop?: { x: number; y: number; zoom: number; fit?: string };
  /** Les blocs de texte posés en plus sur cette scène, par-dessus le montage. */
  blocks?: StyleElement[];
  /** Voix off : la phrase dite sur la scène, quand ce n'est pas son texte (l'accroche sur la première). */
  say?: string;
  /** Comment elle arrive après la précédente (fondu, volet, coupe) ; absente : comme le veut le modèle. */
  transition?: string;
};

/** Un post au format de posts.json ; le reste (traductions, jours…) est gardé tel quel. */
export type Post = {
  id: string;
  pillar: string;
  /** Modèle de montage ; absent : le classique. */
  template?: string;
  /** Voix off ; absent : selon le modèle. */
  voice?: boolean;
  hook: string;
  scenes: Scene[];
  caption: string;
  question?: string;
  hashtags: string[];
  youtubeTitle: string;
  /** Style vidéo (engine/video_style.rs) ; absent : celui du projet, sinon le modèle. */
  style?: string;
  /** Les retouches de sa mise en page : un écran entier, ou celui d'une seule scène (`only`, par rang). */
  layout?: PostLayout;
  /** La couverture du Reel ; absente : celle du projet. */
  cover?: Cover;
  [key: string]: unknown;
};

export type ScreenId = 'hook' | 'scene' | 'end';
export type PostLayout = { hook?: StyleScreen; scene?: StyleScreen; end?: StyleScreen; only?: Record<string, StyleScreen> };
export type Cover = { kind: 'image' | 'dessin'; at?: number; elements?: StyleElement[] };

/** Un style vidéo : ses trois écrans. `by` : app (de départ), claude ou toi. */
export type VideoStyleDef = { id: string; name: string; by: string; note?: string; when?: string; hook: StyleScreen; scene: StyleScreen; end: StyleScreen };

/** Les styles du projet puis ceux de départ, et ses réglages. */
export type StyleCatalog = {
  freedom: string;
  default: string | null;
  cover: 'image' | 'dessin';
  coverDesign: StyleElement[];
  styles: VideoStyleDef[];
  used: Record<string, number>;
  colors: [string, string][];
  shapes: [string, string][];
  /** Ce que leurs éléments désignent par leur nom : pour les dessiner en miniature. */
  look: StyleLook | null;
};

export const stylesApi = {
  catalog: (gameId: string) => invoke<StyleCatalog>('video_styles', { gameId }),
  save: (gameId: string, id: string, name: string, into: string | null) => invoke<string>('video_style_save', { gameId, id, name, into }),
  rename: (gameId: string, id: string, name: string) => invoke<void>('video_style_rename', { gameId, id, name }),
  remove: (gameId: string, id: string) => invoke<void>('video_style_remove', { gameId, id }),
  set: (gameId: string, key: 'default' | 'freedom' | 'cover', value: string) => invoke<void>('video_style_set', { gameId, key, value }),
  coverDesign: (gameId: string, elements: StyleElement[]) => invoke<void>('video_cover_design', { gameId, elements }),
};

export type DraftSummary = {
  id: string;
  hook: string | null;
  image: string | null;
  scenes: number;
  /** Le début de la légende. */
  caption: string;
  updatedAt: string | null;
  versions: number;
  openNotes: number;
  postId: string | null;
  validatedAt: string | null;
  inSync: boolean;
  /** Sa fiche dans Contenus : une version en cours, pas encore validée. Sinon le contenu se montre par son post. */
  shown: boolean;
  /** La dernière fois que ce contenu est sorti, dans une version d'avant. */
  published: string | null;
  /** La version d'avant part à cette date si celle-ci n'est pas validée. */
  leaving: string | null;
};

export type CalendarPost = {
  id: string;
  hook: string;
  pillar: string;
  image: string | null;
  caption: string;
  /** pending : écrite par Claude, attend ton accord (projet où tu valides) ; planned : validée, dans la file d'attente ;
   *  stock : validée, sans date. */
  status: 'pending' | 'planned' | 'stock' | 'scheduled' | 'published' | 'failed' | 'skipped';
  slot: string | null;
  /** Dans la file d'attente : le créneau libre qu'elle prendra. */
  planned: string | null;
  validatedAt: string | null;
  /** Sa fiche dans Contenus : un contenu n'en a qu'une, celle de sa dernière version. */
  shown: boolean;
  published: string | null;
  /** En stock parce que sa date est passée sans qu'elle parte. */
  missed: string | null;
  /** Où elle est sur le téléphone, envoyée depuis le stock. */
  phone: string | null;
  /** Programmée par l'utilisateur dans l'app du réseau. */
  outside: boolean;
};

export type Listing = { drafts: DraftSummary[]; calendar: CalendarPost[] };

export type Note = { id: string; at: string; version: number; frame: number; x?: number; y?: number; text: string; sent: boolean };

/** `montage` : celui du projet (config/games/<projet>/montages/), compilé pour le lecteur ; absent : celui de l'app. */
export type Preview = {
  props: VideoProps;
  fps: number;
  frames: number;
  scenes: number[];
  endFrames: number;
  assetsDir: string;
  montage: { name: string; signature: string; code: string } | null;
};

export type Detail = {
  id: string;
  context: string;
  post: Post | null;
  problems: string[];
  preview: Preview | null;
  previewError: string | null;
  /** `state` : published (sortie sur les réseaux), validated (celle qui va partir). */
  versions: { n: number; at: string; by: string; label: string | null; state: 'published' | 'validated' | null }[];
  current: number | null;
  notes: Note[];
  postId: string | null;
  validatedAt: string | null;
  inSync: boolean;
  /** Où en est son post du calendrier, et quand il part ou est parti. */
  status: CalendarPost['status'] | null;
  slot: string | null;
  /** Le moment choisi (when.ts) : « maintenant », « stock » ou une date ; null : le prochain créneau libre. */
  when: string | null;
  /** Sa date est passée sans qu'elle parte. */
  missed: string | null;
  /** Le prochain créneau libre, et celui de la fin de la file (là où l'app publie seule). */
  free: string | null;
  last: string | null;
  phone: string | null;
  outside: boolean;
  /** La dernière fois que ce contenu est sorti, et le post de cette sortie. */
  published: string | null;
  publishedPost: string | null;
  /** Vidéo du calendrier qui attend ton accord : le bouton Valider le donne. */
  awaiting: boolean;
  /** Voix off : celle du projet (nom), le choix de la vidéo, et la phrase de chaque scène. */
  voice: VoiceState | null;
  /** Morceau à ajouter dans Instagram ou TikTok en publiant. */
  music: MusicPick | null;
  /** Les conversations tenues sur ce contenu dans ses copies d'avant. */
  talks: Talk[];
  /** La vidéo d'exemple d'un modèle de vidéo : l'Atelier devient l'éditeur de ce modèle (atelierModel.ts). */
  model?: import('./blueprintApi').Blueprint | null;
  /** Les modèles de vidéo du projet (« style:<id> » : un style du projet hors modèle), pour en choisir un. */
  models?: import('./blueprintApi').Blueprint[];
};

export type Talk = { id: string; origin: boolean; messages: number; updated: string | null };

export type VoiceLine = { text: string | null; src: string | null; seconds: number | null };
export type VoiceState = { name: string | null; on: boolean; byTemplate: boolean; lines: VoiceLine[] };

export const atelierApi = {
  list: (gameId: string) => invoke<Listing>('atelier_list', { gameId }),
  create: (gameId: string) => invoke<string>('atelier_create', { gameId }),
  /** Le contenu d'un post, publié ou non, à sa dernière version. */
  openPost: (gameId: string, postId: string) => invoke<string>('atelier_open_post', { gameId, postId }),
  detail: (gameId: string, id: string) => invoke<Detail>('atelier_detail', { gameId, id }),
  save: (gameId: string, id: string, post: Post, label: string | null) => invoke<Detail>('atelier_save', { gameId, id, post, label }),
  restore: (gameId: string, id: string, n: number) => invoke<Detail>('atelier_restore', { gameId, id, n }),
  addNote: (gameId: string, id: string, note: { frame: number; x: number | null; y: number | null; text: string }) =>
    invoke<Note[]>('atelier_note_add', { gameId, id, note }),
  removeNote: (gameId: string, id: string, noteId: string) => invoke<Note[]>('atelier_note_remove', { gameId, id, noteId }),
  notesSent: (gameId: string, id: string, ids: string[]) => invoke<Note[]>('atelier_notes_sent', { gameId, id, ids }),
  /** Retire le contenu (corbeille) ; renvoie ce qui a été fait. */
  remove: (gameId: string, id: string) => invoke<string>('atelier_remove', { gameId, id }),
};
