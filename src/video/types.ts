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
  video?: { start: number; muted: boolean; poster: string | null };
  /** Voix off : la phrase de la scène (fichier WAV) et sa durée en images ; elle commence après VOICE_LEAD images. */
  voice?: { src: string; frames: number };
};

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

export type VideoProps = {
  template?: Template;
  hook: string;
  scenes: SceneInput[];
  endCard: EndCardInput;
  brand: Brand;
  music: string | null;
};

export const totalFrames = (props: VideoProps): number =>
  props.scenes.reduce((sum, s) => sum + s.frames, 0) + props.endCard.frames;
