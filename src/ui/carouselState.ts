import type { CarouselDetail } from './carouselApi';

/** L'état de l'Atelier des carrousels, partagé par son rendu, ses retouches et les pages qui l'ouvrent. */

/** `models` : changer de modèle ; `save-model` : en faire un modèle ; `bp-save` : enregistrer le modèle qu'on retouche. */
export type SideTab = 'slide' | 'layouts' | 'post' | 'media' | 'models' | 'save-model' | 'bp-save';

export const C = {
  project: null as string | null,
  /** Le carrousel ouvert. */
  open: null as string | null,
  detail: null as CarouselDetail | null,
  /** Squelette posé pour ce carrousel (le chat y reste monté). */
  mounted: '',
  slide: 0,
  /** Bloc choisi sur la diapositive (« title », « image »…), et celui qu'on écrit directement dessus. */
  block: null as string | null,
  editing: null as string | null,
  tab: 'slide' as SideTab,
  /** Le panneau montre tout le contenu (les diapositives dans l'ordre, l'export) au lieu d'une diapositive. */
  whole: false,
  /** Ce que la médiathèque choisit : l'image de la diapositive, ou sa photo de fond. */
  mediaFor: 'image' as 'image' | 'fond',
  /** Mode commentaire : un clic sur la diapositive pose un retour pour Claude. */
  commenting: false,
  pin: null as { x: number; y: number; block: string | null } | null,
  /** Instantanés { design, caption } pour annuler et rétablir. */
  undo: [] as string[],
  redo: [] as string[],
  confirmRemove: false,
  filter: '',
  /** Diapositive libre : l'élément choisi (son id). Celui qu'on écrit directement est dans `editing`. */
  el: null as string | null,
  /** Plusieurs éléments choisis ensemble (Maj-clic, cadre tracé, ⌘A) : leurs ids, sur `<brouillon>|<diapositive>`. */
  group: { at: '', ids: [] as string[] },
  /** Le choix des formes est ouvert (« Ajouter › Forme ») ; le nom de la mise en page qu'on enregistre. */
  shapes: false,
  naming: false,
  /** Les aperçus des mises en page sur la diapositive affichée, et ce qu'ils montrent (`key`). */
  previews: null as { key: string; list: import('./carouselApi').LayoutPreview[] } | null,
  /** Diapositives dont Codex dessine l'image (`<projet>|<id>|<index>`, et `|<élément>` pour un élément). */
  drawing: new Set<string>(),
  exporting: null as 'pdf' | 'png' | 'mp4' | null,
  /** Modèles (carouselModel.ts) : un appel en cours ; l'enregistrement du modèle vaut aussi pour les brouillons ;
   *  le contenu essayé dans chaque modèle (`key` : la version essayée) ; la diapositive à montrer au prochain chargement. */
  bpBusy: false,
  bpDrafts: false,
  trials: null as { key: string; list: import('./blueprintApi').Trial[] } | null,
  goSlide: null as number | null,
};

// Ce que l'Atelier d'un projet montre, gardé d'une session à l'autre : la page « Créer un contenu »,
// ou un brouillon ouvert (carrousel, post image ou post texte ; la vidéo ouverte a sa propre clé).
const key = (project: string) => `carousel:${project}`;
const creatingKey = (project: string) => `creating:${project}`;

/** Le brouillon (carrousel, image ou post texte) ouvert dans l'Atelier de ce projet, s'il y en a un. */
export const openCarouselOf = (project: string) => localStorage.getItem(key(project));

/** La page « Créer un contenu » est ouverte dans l'Atelier de ce projet. */
export const creatingIn = (project: string) => localStorage.getItem(creatingKey(project)) === '1';

export function openCreating(project: string) {
  localStorage.setItem(creatingKey(project), '1');
  forgetCarousel(project);
}

export const closeCreating = (project: string) => localStorage.removeItem(creatingKey(project));

/** Ouvre un brouillon dans l'Atelier de son projet (la page s'affiche au prochain rendu). */
export function openCarousel(project: string, id: string) {
  closeCreating(project);
  localStorage.setItem(key(project), id);
  if (C.project === project && C.open !== id) {
    C.open = null;
    C.detail = null;
  }
}

export function forgetCarousel(project: string) {
  localStorage.removeItem(key(project));
}
