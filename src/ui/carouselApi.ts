import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import type { MusicPick, Twin } from './api';

/** Les carrousels : leur maquette (diapositives, mises en page, retouches) et les commandes du moteur. */

/** Retouche d'un bloc : position et largeur en % de la diapositive, taille en px (sur 1080 de large). */
export type BlockEdit = { x?: number; y?: number; w?: number; h?: number; size?: number; align?: string; color?: string };
/** Le sticker d'un écran de story, posé dans Instagram (publication : un post du projet en partage, `post` ; sondage, quiz, question, curseur, compte-a-rebours, lien, mention). */
export type Sticker = { kind: string; text?: string; options?: string[]; answer?: number; url?: string; post?: string; emoji?: string; date?: string };
/** Le fond d'un texte : une pastille, un bandeau ou un surlignage. */
export type TextBg = { style: string; color?: string };
/**
 * Un élément d'une diapositive libre, posé en % de la diapositive (un texte prend la hauteur de ses lignes).
 * Couleurs : encre, papier, vive, accent, sombre, blanc, #rrggbb, ou « hi » (la mise en avant lisible sur le fond).
 */
export type Element = {
  id: string;
  type: 'text' | 'image' | 'shape' | 'decor';
  /** title, text, kicker, number, note, handle (texte) ; image, logo, illustration (image) ; decor. */
  role?: string;
  x: number;
  y: number;
  w: number;
  h?: number;
  rot?: number;
  opacity?: number;
  shadow?: boolean;
  /** Verrouillé : il ne bouge plus, et Claude n'y touche pas. */
  locked?: boolean;
  hidden?: boolean;
  text?: string;
  /** « titre » ou « texte » : la police des titres ou des textes du projet. */
  font?: string;
  /** En px sur 1080 de large, avant la taille réglée dans l'identité. */
  size?: number;
  weight?: number;
  color?: string;
  hi?: string;
  align?: string;
  lh?: number;
  ls?: number;
  upper?: boolean;
  bg?: TextBg;
  list?: boolean;
  /** Image ou décor : un visuel de la médiathèque, `@generated/…`, `@medias/…` ou `@logo`. */
  src?: string;
  /** Ce que l'image ou le décor montre : la consigne donnée à Codex. */
  prompt?: string;
  frame?: string;
  fit?: string;
  focus?: [number, number];
  /** Recadrage : l'image agrandie dans son cadre autour de `focus` (1 à 5). */
  zoom?: number;
  veil?: number;
  /** Forme : scotch, rond, carte, etoile, fleche, vague, coeur, bulle, guillemet, flocon. */
  shape?: string;
  /** Son apparition quand la diapositive devient une vidéo : un effet, d'un bloc, point par point ou mot par mot. */
  anim?: Anim;
  /** Dans un modèle : ce que ce champ attend (un calque avec un rôle de contenu est un champ, les autres sont fixes). */
  field?: Field;
};
/** Un champ d'un modèle : son nom (« Déposition »), sa limite en mots, la consigne pour Iris. */
export type Field = { name?: string; max?: number; hint?: string };
/** Un type de diapositive d'un modèle, dans le brouillon où l'on retouche ce modèle. */
export type Part = { id?: string; name: string; min: number; max: number };
export type Anim = { effect: string; by?: string };
/** Une mise en page : une diapositive libre type (du projet, ou de départ). */
export type Template = { id: string; name: string; by: 'app' | 'claude' | 'toi'; note?: string; when?: string; background?: string; effect?: string; foot?: boolean; elements: Element[] };
export type ShapeInfo = { id: string; label: string; stretch: boolean; svg: string };
/** Une mise en page appliquée à la diapositive affichée : son aperçu, la diapositive obtenue, les contenus qui n'y tiennent pas. */
export type LayoutPreview = { id: string; html: string; slide: SlideDesign; dropped: string[] };

export type SlideDesign = {
  layout: string;
  /** clair, sombre, vive, accent, image, #rrggbb, `fond:<id>` (un fond du projet) ou `photo:<visuel>`. */
  background?: string;
  /** Effet sur un fond de couleur (dégradé, grain…). */
  effect?: string;
  /** Voile sur un fond d'image : de -0.85 (clair) à 0.85 (sombre) ; absent : automatique. */
  veil?: number;
  kicker?: string;
  title?: string;
  text?: string;
  number?: string;
  image?: string;
  imagePrompt?: string;
  fit?: string;
  /** Le cadrage de l'image d'une mise en page fixe, ou de la photo de fond d'une diapositive libre. */
  focus?: [number, number];
  zoom?: number;
  edits?: Record<string, BlockEdit>;
  /** Diapositive libre : ses éléments (le dernier est devant) ; absent, une mise en page fixe et ses blocs. */
  elements?: Element[];
  /** false : sans pied de page. */
  foot?: boolean;
  sticker?: Sticker;
  /** Écran de story fait d'une vidéo du projet (`<unité>/<post>`) : elle passe telle qu'elle est montée, 60 s au plus. */
  video?: string;
  /** Seulement dans le brouillon d'édition d'un modèle : le type de diapositive qu'elle dessine. */
  part?: Part;
};
/** `model` : le modèle que suit le contenu (ses diapositives disent leur type par leur mise en page). */
export type Design = { ratio: string; slides: SlideDesign[]; model?: string | null };
export type Layout = { id: string; label: string; role: string; blocks: string[]; background: string; hint: string };
export type Problem = { slide: number | null; text: string };
export type Version = { n: number; at: string; by: string; label: string | null };

export type CarouselDetail = {
  gameId: string;
  id: string;
  title: string;
  channel: string;
  status: string;
  /** « carousel », « image » (un post d'une seule diapositive) ou « story » (Instagram, 1 à 7 écrans). */
  format: string;
  slot: string | null;
  localDate: string | null;
  localTime: string | null;
  planned: boolean;
  /** Son moment (when.ts) : « stock » ou « maintenant », le prochain créneau libre, programmé dans l'app du réseau. */
  when: string | null;
  free: string | null;
  outside: boolean;
  auto: boolean;
  caption: string;
  /** Morceau à ajouter sur le réseau en publiant (story : celui du premier écran). */
  music: MusicPick | null;
  /** Story : les morceaux des écrans suivants (« 2 », « 3 »… → morceau). */
  musicScreens?: Record<string, MusicPick>;
  design: Design;
  width: number;
  height: number;
  /** Feuille de style des diapositives (polices et couleurs du projet). */
  css: string;
  /** HTML de chaque diapositive. */
  slides: string[];
  /** Fichier de l'image de chaque diapositive, s'il existe. */
  pictures: (string | null)[];
  problems: Problem[];
  layouts: Layout[];
  /** Les mises en page des diapositives libres : celles du projet, puis celles de départ. */
  templates: Template[];
  /** « libre » : Claude compose dans la charte ; « strict » : il s'en tient aux mises en page du projet. */
  freedom: string;
  shapes: ShapeInfo[];
  /** [id, nom] des cadres d'image, des fonds de texte, des rôles d'un texte et d'une image. */
  frames: [string, string][];
  textBgs: [string, string][];
  textRoles: [string, string][];
  imageRoles: [string, string][];
  /** Les apparitions : effets et morceaux (id, nom) ; la durée de la vidéo de chaque diapositive animée (null : une image). */
  animEffects: [string, string][];
  animBy: [string, string][];
  durations: (number | null)[];
  /** Le compte du projet, tel que le pied de page l'écrit. */
  handle: string;
  /** Story : le contenu dont elle vient, tel qu'il se partage sur Instagram (`video:<unité>/<post>` ou un brouillon). */
  from: string | null;
  /** [id, nom] des stickers qu'un écran de story peut prévoir. */
  stickerKinds: [string, string][];
  /** [nom, couleur] : fonds et couleurs de texte de l'identité visuelle. */
  backgrounds: [string, string][];
  colors: [string, string][];
  /** Les fonds du projet (page Identité), avec leur vignette, et celui des diapositives qui n'en choisissent pas. */
  backdrops: { id: string; name: string; image: boolean; html: string }[];
  defaultBackdrop: string | null;
  /** [id, nom] des effets d'un fond de couleur. */
  effects: [string, string][];
  networks: string[];
  twins: Twin[];
  phone: string | null;
  phoneError: string | null;
  versions: Version[];
  /** La version qu'on a sous les yeux (null : aucune ne dit la même chose). */
  current: number | null;
  /** Le modèle que suit le contenu, et ceux de son format qu'il pourrait prendre. */
  model: import('./blueprintApi').Following | null;
  models: import('./blueprintApi').Choice[];
  /** Brouillon d'édition d'un modèle : l'id du modèle retouché. */
  editing: string | null;
  context: string;
  error: string | null;
};

/** Préfixe des fichiers locaux dans la page (« asset://localhost/ »). */
const assetBase = () => convertFileSrc('');

/** Retire les champs vides avant l'envoi (le moteur attend des textes, pas des null). */
export function clean(d: Design): Design {
  const slides = d.slides.map((s) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(s)) {
      if (v === null || v === undefined || v === '') continue;
      if (k === 'edits' && !Object.keys(v as object).length) continue;
      out[k] = v;
    }
    return out as SlideDesign;
  });
  return d.model ? { ratio: d.ratio, slides, model: d.model } : { ratio: d.ratio, slides };
}

/** Ce que « Créer un contenu » sait faire. */
export type ContentKind = 'video' | 'carousel' | 'image' | 'story' | 'text';
/** Le contenu créé, et sa conversation (celle de création y est passée si `moved`). */
export type Created = { kind: ContentKind; id: string; context: string; moved: boolean };

export const carouselApi = {
  create: (gameId: string, channel?: string, kind: 'carousel' | 'image' | 'story' = 'carousel') => invoke<string>('carousel_create', { gameId, channel: channel ?? null, kind }),
  /** Crée la vidéo, le carrousel, l'image, la story ou le post texte, qui reprend la conversation de création. */
  createContent: (gameId: string, kind: ContentKind, o: { channel?: string | null; title?: string | null; idea?: string | null } = {}) =>
    invoke<Created>('content_create', { gameId, kind, channel: o.channel ?? null, title: o.title ?? null, idea: o.idea ?? null }),
  detail: (gameId: string, id: string) => invoke<CarouselDetail>('carousel_detail', { gameId, id, assetBase: assetBase() }),
  save: (gameId: string, id: string, design: Design, caption: string | null, label: string | null) =>
    invoke<CarouselDetail>('carousel_save', { gameId, id, design: clean(design), caption, label, assetBase: assetBase() }),
  restore: (gameId: string, id: string, n: number) => invoke<CarouselDetail>('carousel_restore', { gameId, id, n, assetBase: assetBase() }),
  settings: (gameId: string, id: string, s: { title?: string; channel?: string; slot?: string }) =>
    invoke<void>('carousel_settings', { gameId, id, title: s.title ?? null, channel: s.channel ?? null, slot: s.slot ?? null }),
  images: (gameId: string, id: string) => invoke<string>('carousel_images', { gameId, id }),
  /** Le carrousel en une seule vidéo MP4 (les diapositives animées jouent leur animation). */
  video: (gameId: string, id: string) => invoke<string>('carousel_video', { gameId, id }),
  pdf: (gameId: string, id: string) => invoke<string>('draft_carousel_pdf', { gameId, id }),
  /** Codex dessine l'image de la diapositive, ou celle de son élément `element` (une image, un décor). */
  draw: (gameId: string, id: string, index: number, wish: string, references: string[], element: string | null = null) =>
    invoke<string>('draft_slide_image', { gameId, id, index, element, wish, references }),
  /** Chaque mise en page appliquée à la diapositive `index` de la maquette en cours. */
  previews: (gameId: string, id: string, design: Design, index: number) =>
    invoke<LayoutPreview[]>('carousel_layout_previews', { gameId, id, design: clean(design), index, assetBase: assetBase() }),
  /** Les diapositives en mise en page fixe deviennent libres (toutes, ou celle de rang `index`). */
  makeFree: (gameId: string, id: string, design: Design, index: number | null) => invoke<Design>('carousel_make_free', { gameId, id, design: clean(design), index }),
};

/** Les mises en page du projet (les types des modèles d'Identité, et l'éditeur). */
export const layoutsApi = {
  /** Un brouillon d'une diapositive, depuis la mise en page `from`, pour en composer une à la main ; renvoie son id. */
  compose: (gameId: string, from: string) => invoke<string>('layouts_compose', { gameId, from }),
  saveSlide: (gameId: string, name: string, slide: SlideDesign) => invoke<string>('layouts_save_slide', { gameId, name, slide }),
  rename: (gameId: string, id: string, name: string) => invoke<void>('layouts_rename', { gameId, id, name }),
  remove: (gameId: string, id: string) => invoke<void>('layouts_remove', { gameId, id }),
  freedom: (gameId: string, freedom: string) => invoke<void>('layouts_freedom', { gameId, freedom }),
};
