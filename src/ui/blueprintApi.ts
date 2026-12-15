import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import type { CarouselDetail, Design } from './carouselApi';

/**
 * Les modèles de contenu (config/games/<projet>/models.json) : un carrousel, un post image, une story ou une vidéo
 * tout faits, que l'on remplit. Un modèle de diapositives est une suite de types (« Couverture », « Témoin » de 2
 * à 5 fois, « Verdict »), chacun une mise en page ; un calque y est un champ (il a un rôle de contenu) ou fixe.
 */

export type ModelFormat = 'carousel' | 'image' | 'story' | 'video';
export type SlideType = { id: string; name: string; layout: string; min: number; max: number; was?: string[] };
export type Blueprint = {
  id: string;
  name: string;
  by: 'app' | 'claude' | 'toi';
  format: ModelFormat;
  /** Quand s'en servir. */
  when?: string;
  pillar?: string;
  date?: string;
  types?: SlideType[];
  /** Vidéo : son style (video-styles.json) et son montage. */
  style?: string | null;
  montage?: string | null;
};
export type FieldInfo = { id: string; role: string; name: string; max: number | null; hint: string };
/** Un type de diapositive dans la galerie, dessiné avec ses textes d'exemple. */
export type Screen = { id: string; name: string; layout: string; min: number; max: number; html: string; fields: FieldInfo[]; fixed: string[] };
export type Tile = Blueprint & {
  used: number;
  /** Il remplace le modèle de départ du même id (on peut y revenir). */
  replaces: boolean;
  width: number;
  height: number;
  screens: Screen[];
  styleName: string | null;
  montageName: string | null;
  /** Une mise en page (« layout:<id> ») ou un style vidéo (« style:<id> ») du projet hors modèle : adopté à la première retouche. */
  loose: boolean;
};
export type Gallery = { css: string; models: Tile[]; formats: [ModelFormat, string][] };
/** Le modèle d'un contenu, vu de l'éditeur : le type de chaque diapositive (null : ajoutée à la main), les calques retouchés. */
export type Following = Blueprint & { slideTypes: (number | null)[]; touched: string[][]; fields: FieldInfo[][] };
export type Choice = { id: string; name: string; by: 'app' | 'claude' | 'toi'; when: string; types: string[] };
/** Le contenu dans un autre modèle : ses premières diapositives, leur nombre, ce qui n'y tient pas. */
export type Trial = { id: string; slides: string[]; count: number; dropped: string[] };
export type Saved = { id: string; updated: number; kept: number };

const assetBase = () => convertFileSrc('');

export const blueprintApi = {
  gallery: (gameId: string) => invoke<Gallery>('blueprints', { gameId, assetBase: assetBase() }),
  /** Un nouveau contenu dans ce modèle ; renvoie l'id du brouillon. */
  use: (gameId: string, model: string, channel: string | null = null) => invoke<string>('blueprint_use', { gameId, model, channel }),
  apply: (gameId: string, id: string, model: string) => invoke<CarouselDetail>('blueprint_apply', { gameId, id, model, assetBase: assetBase() }),
  trials: (gameId: string, id: string, design: Design) => invoke<Trial[]>('blueprint_trials', { gameId, id, design, assetBase: assetBase() }),
  /** Un modèle fait du contenu `id` (ou, avec `into`, ce modèle mis à jour) ; renvoie son id. */
  fromContent: (gameId: string, id: string, name: string, when: string | null, into: string | null = null) =>
    invoke<string>('blueprint_from_content', { gameId, id, name, when, into }),
  /** Un nouveau modèle ouvert dans l'éditeur ; renvoie l'id de son brouillon d'édition (d'une vidéo : l'id du modèle). */
  create: (gameId: string, format: ModelFormat, name: string, from: string | null = null) => invoke<string>('blueprint_new', { gameId, format, name, from }),
  edit: (gameId: string, model: string) => invoke<string>('blueprint_edit', { gameId, model }),
  save: (gameId: string, draftId: string, drafts: boolean) => invoke<Saved>('blueprint_save', { gameId, draftId, drafts }),
  /** Enregistre le brouillon d'édition dans une copie du modèle, que le brouillon retouche ensuite. */
  saveAs: (gameId: string, draftId: string, name: string) => invoke<Saved>('blueprint_save_as', { gameId, draftId, name }),
  close: (gameId: string, draftId: string) => invoke<void>('blueprint_close', { gameId, draftId }),
  /** Un champ absent ne change pas ; `style` et `montage` : seulement d'un modèle de vidéo. */
  settings: (gameId: string, model: string, settings: { name?: string; when?: string; pillar?: string; style?: string; montage?: string }) =>
    invoke<void>('blueprint_settings', { gameId, model, settings }),
  remove: (gameId: string, model: string) => invoke<void>('blueprint_remove', { gameId, model }),
  /** Le modèle lui-même (son id) : une mise en page ou un style hors modèle le devient. */
  adopt: (gameId: string, model: string) => invoke<string>('blueprint_adopt', { gameId, model }),
  /** Un modèle de vidéo ouvert dans l'Atelier : renvoie l'id de sa vidéo d'exemple. */
  editVideo: (gameId: string, model: string) => invoke<string>('blueprint_edit_video', { gameId, model }),
  saveVideo: (gameId: string, draftId: string, settings: { name?: string; when?: string; pillar?: string }) =>
    invoke<string>('blueprint_save_video', { gameId, draftId, settings }),
  closeVideo: (gameId: string, draftId: string) => invoke<void>('blueprint_close_video', { gameId, draftId }),
  /** La mise en page et le montage de la vidéo `id` dans un nouveau modèle `name`, ou dans le modèle `into`. */
  fromVideo: (gameId: string, id: string, name: string, into: string | null) => invoke<Blueprint>('blueprint_from_video', { gameId, id, name, into }),
  duplicate: (gameId: string, model: string, name: string | null = null) => invoke<string>('blueprint_duplicate', { gameId, model, name }),
  /** La diapositive `index` du contenu entre dans son modèle : la mise en page du type `part`, ou un nouveau type `name`. */
  takeSlide: (gameId: string, id: string, index: number, part: string | null, name: string | null, drafts: boolean) =>
    invoke<Saved>('blueprint_take_slide', { gameId, id, index, part, name, drafts }),
};

export const FORMAT_NAME: Record<ModelFormat, string> = { carousel: 'Carrousel', image: 'Post image', story: 'Story', video: 'Vidéo' };

/** « 1 », « 2 à 5 », « jusqu'à 6 », « 1 ou plus ». */
export function repeatLabel(t: { min: number; max: number }) {
  if (t.min === t.max) return `${t.min}`;
  if (t.min === 0) return `jusqu’à ${t.max}`;
  return `${t.min} à ${t.max}`;
}
