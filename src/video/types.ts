// Props d'une vidéo courte. Construites par l'app Rust (src-tauri/src/core/render.rs),
// les chemins sont relatifs au dossier public (data/assets).

/** cover : plein cadre recadré. contain : image entière sur fond flouté (captures 16:9). */
export type Focus = { x: number; y: number; zoom: number; fit?: 'cover' | 'contain' | null };
/** Rectangle en coordonnées relatives de l'image (0–1). */
export type Rect = { x: number; y: number; w: number; h: number };

export type SceneInput = {
  src: string;
  width: number;
  height: number;
  focus: Focus;
  /** Zones floutées (réponse cachée). */
  hide: Rect[];
  text: string | null;
  position: 'top' | 'bottom';
  frames: number;
  /** Clip vidéo : `src` est la vidéo, jouée à partir de `start` secondes ; `poster` sert au fond flouté. */
  /** `speed` : 2 va deux fois plus vite, 0.5 au ralenti ; absent : la vitesse du clip. `start` reste en temps du clip. */
  video?: { start: number; muted: boolean; poster: string | null; speed?: number };
  /** Voix off : la phrase de la scène (fichier WAV) et sa durée en images ; elle commence après VOICE_LEAD images. */
  voice?: { src: string; frames: number };
  /** Les blocs de texte posés en plus sur cette scène, par-dessus n'importe quel montage (blocks.tsx). */
  blocks?: StyleElement[];
  /** Comment elle arrive après la précédente, quand ce n'est pas comme le veut le modèle (transitionOf). */
  transition?: Transition;
};

/** fondu : la scène apparaît en fondu avec un léger zoom ; volet : elle glisse sur la précédente ; coupe : sans effet. */
export type Transition = 'fondu' | 'volet' | 'coupe';

/** Silence avant la phrase de la voix off, dans sa scène (src-tauri/src/engine/voice : LEAD_FRAMES). */
export const VOICE_LEAD = 4;

export type Brand = {
  ink: string;
  accent: string;
  parchment: string;
  gold: string;
  font: string;
  titleFont: string;
  /** light : carte claire (par défaut) ; dark : carte sombre, texte clair. */
  cardStyle?: 'light' | 'dark';
  /** Fond sombre (voile de l'accroche, fond des images et de l'écran de fin) ; absent : le violet nuit d'origine. */
  shade?: string;
};

export type EndCardInput = {
  icon: string | null;
  backdrop: string | null;
  title: string;
  lines: string[];
  frames: number;
};

/** Modèle de montage (src-tauri/src/engine/templates.rs) ; absent : le classique. */
export type Template = 'classique' | 'liste' | 'tuto' | 'defi' | 'recit' | 'avant-apres';

/**
 * Un élément d'un style vidéo, comme une diapositive libre de carrousel (src-tauri/src/engine/carousel/element.rs) :
 * position et taille en % de l'écran, rôle (le texte de la vidéo qu'il montre), couleurs de la charte par leur nom.
 */
export type StyleElement = {
  id: string;
  type: 'text' | 'image' | 'shape' | 'decor';
  role?: string;
  x: number;
  y: number;
  w: number;
  h?: number;
  rot?: number;
  opacity?: number;
  shadow?: boolean;
  locked?: boolean;
  hidden?: boolean;
  text?: string;
  font?: 'titre' | 'texte';
  size?: number;
  weight?: number;
  color?: string;
  hi?: string;
  align?: 'left' | 'center' | 'right';
  lh?: number;
  ls?: number;
  upper?: boolean;
  bg?: { style: string; color?: string };
  /** Comment les mots entre astérisques ressortent : couleur, surligne, souligne, entoure. */
  mark?: { style: string; font?: 'titre' };
  list?: boolean;
  src?: string;
  prompt?: string;
  frame?: string;
  fit?: 'cover' | 'contain';
  focus?: [number, number];
  /** Recadrage : l'image agrandie dans son cadre autour de `focus`. */
  zoom?: number;
  veil?: number;
  shape?: string;
  anim?: { effect: string; by?: string };
};

/** Un écran : son fond (absent : l'image de la scène), un voile, ses éléments. */
export type StyleScreen = { background?: string; veil?: 'haut' | 'bas'; elements: StyleElement[] };

/** Le style de la vidéo (src-tauri/src/engine/video_style.rs) : ses trois écrans, et ceux d'une seule scène. */
export type VideoStyle = { hook: StyleScreen; scene: StyleScreen; end: StyleScreen; only: Record<string, StyleScreen> };

/** Ce que les éléments désignent par leur nom : couleurs de la charte, tailles, compte, images, formes. */
export type StyleLook = {
  colors: Record<string, string>;
  titleScale: number;
  textScale: number;
  handle: string;
  images: Record<string, string>;
  shapes?: Record<string, { svg: string; stretch: boolean }>;
};

/** La couverture du Reel : une image de la vidéo, ou une couverture dessinée. */
export type CoverInput = { kind: 'image'; frame: number } | { kind: 'dessin'; elements: StyleElement[] };

export type VideoProps = {
  template?: Template;
  hook: string;
  scenes: SceneInput[];
  endCard: EndCardInput;
  brand: Brand;
  music: string | null;
  style?: VideoStyle;
  cover?: CoverInput;
  look?: StyleLook;
};

/** Comment la scène `i` arrive (src-tauri/src/engine/templates.rs) : la sienne, sinon le volet de l'Avant / après, sinon
 *  le fondu ; null pour la première, qui ouvre la vidéo. */
export const transitionOf = (props: VideoProps, i: number): Transition | null =>
  i === 0 ? null : props.scenes[i]?.transition ?? (props.template === 'avant-apres' ? 'volet' : 'fondu');

export const totalFrames = (props: VideoProps): number =>
  props.scenes.reduce((sum, s) => sum + s.frames, 0) + props.endCard.frames;
