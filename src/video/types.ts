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
};

export type Brand = {
  ink: string;
  accent: string;
  parchment: string;
  gold: string;
  font: string;
  titleFont: string;
  /** light : carte claire (par défaut) ; dark : carte sombre, texte clair. */
  cardStyle?: 'light' | 'dark';
};

export type EndCardInput = {
  icon: string | null;
  backdrop: string | null;
  title: string;
  lines: string[];
  frames: number;
};

export type VideoProps = {
  hook: string;
  scenes: SceneInput[];
  endCard: EndCardInput;
  brand: Brand;
  music: string | null;
};

export const totalFrames = (props: VideoProps): number =>
  props.scenes.reduce((sum, s) => sum + s.frames, 0) + props.endCard.frames;
