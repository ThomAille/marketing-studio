import { convertFileSrc, invoke } from '@tauri-apps/api/core';

/** Les carrousels : leur maquette (diapositives, mises en page, retouches) et les commandes du moteur. */

/** Retouche d'un bloc : position et largeur en % de la diapositive, taille en px (sur 1080 de large). */
export type BlockEdit = { x?: number; y?: number; w?: number; h?: number; size?: number; align?: string; color?: string };
/** Le sticker d'un écran de story, posé dans Instagram (sondage, quiz, question, curseur, compte-a-rebours, lien, mention). */
export type Sticker = { kind: string; text?: string; options?: string[]; answer?: number; url?: string; emoji?: string; date?: string };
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
  focus?: [number, number];
  edits?: Record<string, BlockEdit>;
  sticker?: Sticker;
};
export type Design = { ratio: string; slides: SlideDesign[] };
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
  auto: boolean;
  caption: string;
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
  versions: Version[];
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
  return { ratio: d.ratio, slides };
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
  pdf: (gameId: string, id: string) => invoke<string>('draft_carousel_pdf', { gameId, id }),
  draw: (gameId: string, id: string, index: number, wish: string, references: string[]) =>
    invoke<string>('draft_slide_image', { gameId, id, index, wish, references }),
};
