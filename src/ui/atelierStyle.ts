import type { StyleElement, StyleScreen } from '../video/types';
import { stylesApi, type Post, type StyleCatalog, type VideoStyleDef } from './atelierApi';
import { blueprintApi } from './blueprintApi';
import { save } from './atelierEdit';
import { A, fail, hooks, projectId } from './atelierState';
import { toast } from './state';

/**
 * La mise en page d'une vidéo (src-tauri/src/engine/video_style.rs), comme les mises en page des carrousels :
 * la vidéo suit un style (le sien, sinon celui du projet, sinon son modèle), et garde ses propres retouches,
 * écran par écran (l'accroche, les scènes, l'écran de fin), pour toutes ses scènes ou pour une seule.
 * La couverture dessinée du Reel se retouche de la même façon. Ici : ce que montre chaque écran, et les
 * retouches enregistrées dans la vidéo (atelierEdit.save) ; le panneau est dans atelierStyleView.ts.
 */

export type EditScreen = 'hook' | 'scene' | 'end' | 'cover';
/** Le style d'une vidéo qui garde son modèle, même quand le projet a un style par défaut. */
export const MODEL = 'modele';

/** Le style de départ qui reprend un modèle de montage (video_style.rs › base_of_template). */
export const baseOfTemplate = (t?: string) => (t === 'liste' || t === 'tuto' ? 'liste' : t === 'recit' ? 'recit' : 'classique');

const hasLayout = (post: Post) => !!post.layout && Object.values(post.layout).some((v) => v && (typeof v !== 'object' || Object.keys(v).length));

/** L'id du style suivi : le sien, sinon celui du projet ; null : la vidéo garde son modèle. */
export function styleId(post: Post, cat: StyleCatalog): string | null {
  const id = post.style ?? cat.default ?? null;
  return id === MODEL ? null : id;
}

/** La vidéo est mise en page avec des éléments (un style, ou ses retouches). */
export const styled = (post: Post, cat: StyleCatalog) => !!styleId(post, cat) || hasLayout(post);

/** Le style dont viennent les écrans : celui suivi, sinon celui de départ qui reprend son modèle. */
export function styleOf(post: Post, cat: StyleCatalog): VideoStyleDef {
  const find = (id: string | null) => (id ? cat.styles.find((s) => s.id === id) : undefined);
  return find(styleId(post, cat)) ?? find(baseOfTemplate(post.template)) ?? cat.styles[cat.styles.length - 1];
}

/** La scène retouchée : celle ouverte dans l'éditeur, sinon la 2e (la 1re est l'accroche). */
export const sceneIndex = (post: Post) => Math.max(1, Math.min(post.scenes.length - 1, A.selected ?? 1));
/** La scène choisie a sa propre mise en page. */
export const ownScene = (post: Post) => !!post.layout?.only?.[String(sceneIndex(post))];

/** L'écran tel que la vidéo le montre : ses retouches, sinon son style. */
export function screenOf(post: Post, cat: StyleCatalog, which: EditScreen = A.screen): StyleScreen {
  if (which === 'cover') return { elements: post.cover?.kind === 'dessin' && post.cover.elements ? post.cover.elements : cat.coverDesign };
  const st = styleOf(post, cat);
  const l = post.layout ?? {};
  if (which === 'scene') return l.only?.[String(sceneIndex(post))] ?? l.scene ?? st.scene;
  return l[which] ?? st[which];
}

/** Écrit l'écran retouché dans la vidéo : la couverture, une seule scène, ou l'écran pour toutes ses scènes. */
function put(post: Post, cat: StyleCatalog, screen: StyleScreen) {
  if (A.screen === 'cover') {
    post.cover = { kind: 'dessin', elements: screen.elements };
    return;
  }
  // Une vidéo qui gardait son modèle prend le style qui lui ressemble.
  if (!styleId(post, cat)) post.style = baseOfTemplate(post.template);
  const l = (post.layout ??= {});
  if (A.screen === 'scene' && (A.only || ownScene(post))) (l.only ??= {})[String(sceneIndex(post))] = screen;
  else l[A.screen] = screen;
}

export function pushUndo(post: Post) {
  A.undo.push(structuredClone(post));
  if (A.undo.length > 60) A.undo.shift();
}

/** ⌘Z : la vidéo d'avant la dernière retouche de mise en page. */
export function undo() {
  const prev = A.undo.pop();
  if (!prev) return toast('Rien à annuler.');
  void save((post) => {
    for (const k of Object.keys(post)) delete post[k];
    Object.assign(post, prev);
  }, 'Retouche annulée');
}

/** Retouche l'écran affiché. */
export function editScreen(fn: (s: StyleScreen) => void, label: string) {
  const cat = A.styles;
  const d = A.detail;
  if (!cat || !d?.post) return;
  pushUndo(d.post);
  void save((post) => {
    const s = structuredClone(screenOf(post, cat));
    fn(s);
    put(post, cat, s);
  }, label);
}

/** Retouche l'élément choisi. */
export const editEl = (fn: (e: StyleElement) => void, label = 'Mise en page retouchée') =>
  editScreen((s) => {
    const e = s.elements.find((x) => x.id === A.el);
    if (e) fn(e);
  }, label);

/** L'élément choisi, dans l'écran affiché. */
export function curEl(): StyleElement | null {
  const post = A.detail?.post;
  if (!post || !A.styles || !A.el) return null;
  return screenOf(post, A.styles).elements.find((e) => e.id === A.el) ?? null;
}

let counter = 0;
export const newId = () => `v${Date.now().toString(36)}${(counter++).toString(36)}`;

// ---------------------------------------------------------------- styles

export async function loadStyles(force = false) {
  const p = projectId();
  if (!p || (A.styles && !force)) return;
  try {
    A.styles = await stylesApi.catalog(p);
  } catch (e) {
    fail(e);
  }
  hooks.render();
}

/** Applique un style à la vidéo : ses retouches s'en vont (⌘Z pour revenir). */
export function chooseStyle(id: string) {
  const d = A.detail;
  const cat = A.styles;
  if (!d?.post || !cat) return;
  pushUndo(d.post);
  A.el = null;
  const name = id === MODEL ? 'son modèle' : `le style « ${cat.styles.find((s) => s.id === id)?.name ?? id} »`;
  void save((post) => {
    post.style = id;
    delete post.layout;
  }, id === MODEL ? 'Modèle d’origine' : `Style « ${cat.styles.find((s) => s.id === id)?.name ?? id} »`).then(() => toast(`La vidéo prend ${name}. ⌘Z pour revenir.`));
}

/** Les retouches de la vidéo s'en vont : elle reprend son style tel qu'il est. */
export function revertToStyle() {
  const d = A.detail;
  if (!d?.post) return;
  pushUndo(d.post);
  A.el = null;
  void save((post) => void delete post.layout, 'Retour au style');
}

/** La mise en page et le montage de la vidéo dans un modèle : un nouveau nommé `name`, ou le modèle `into` mis à jour
 * (engine/blueprint/video.rs › from_video). La vidéo le suit ensuite, sans retouches à elle. */
export async function saveStyle(name: string, into: string | null) {
  const p = projectId();
  if (!p || !A.open) return;
  try {
    const m = await blueprintApi.fromVideo(p, A.open, name, into);
    await loadStyles(true);
    await save((post) => {
      post.style = m.style ?? undefined;
      if (m.montage) post.template = m.montage;
      delete post.layout;
    }, into ? `Modèle « ${m.name} » mis à jour` : `Nouveau modèle « ${m.name} »`);
    toast(into ? `Modèle « ${m.name} » mis à jour : les vidéos qui le suivent sont refaites avec.` : `Modèle « ${m.name} » enregistré : il est dans Identité › Vidéos.`);
  } catch (e) {
    fail(e);
  }
}

/** Une scène reprend la mise en page des autres scènes. */
export function dropOwnScene() {
  const d = A.detail;
  if (!d?.post) return;
  const i = String(sceneIndex(d.post));
  pushUndo(d.post);
  A.only = false;
  void save((post) => {
    delete post.layout?.only?.[i];
  }, `Scène ${Number(i) + 1} comme les autres`);
}
