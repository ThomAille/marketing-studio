import type { StyleElement } from '../video/types';
import type { MediaItem } from './api';
import { pick } from './atelierEdit';
import { $, A, hooks, inModel, projectId } from './atelierState';
import { curEl, editEl, editScreen, isBackdrop, newId } from './atelierStyle';
import { prefillChat } from './chat';
import { openPicker, type Picked } from './mediaPicker';

/** Choisir un visuel dans la fenêtre Médiathèque (mediaPicker.ts) : celui d'une scène de la vidéo ouverte, ou une image posée sur un écran ou la couverture. */

/** Où va le visuel : une scène, une nouvelle, ou (null) ce que dira le bouton cliqué. */
export function pickMedia(to: number | 'new' | null) {
  const post = A.detail?.post;
  if (!post) return;
  const n = post.scenes.length;
  const scene = typeof to === 'number' ? to : to === null ? Math.min(A.selected ?? 0, n - 1) : null;
  const room = n < 6 && !inModel();
  openPicker({
    project: projectId(),
    kind: 'scene',
    target: to === 'new' ? 'une nouvelle scène' : to === null ? 'la vidéo' : inModel() ? 'l’exemple du modèle' : `la scène ${to + 1}`,
    use: scene === null ? 'Ajouter la scène' : inModel() ? 'Prendre ce visuel' : `Mettre dans la scène ${scene + 1}`,
    other: to === null && room ? 'Nouvelle scène' : undefined,
    current: typeof to === 'number' ? [post.scenes[to]?.image ?? ''] : [],
    actions: [{ label: 'Demander un visuel à Iris', icon: 'sparkles', run: () => prefillChat('Il me manque un visuel pour cette vidéo : ') }],
    cite,
    onPick: (p, other) => pick(p.key, other || scene === null ? 'new' : scene, p),
  });
}

/** Pose une image sur l'écran affiché, devant le reste et dans ses proportions ; sur une couverture, au-dessus du titre. */
function place(p: Picked) {
  const cover = A.screen === 'cover';
  // L'écran est en 9:16 : une même part de sa hauteur fait 16/9 fois plus de pixels que de sa largeur.
  const w = Math.min(cover ? 56 : 64, ((cover ? 22 : 34) * p.ratio * 16) / 9);
  const round = (v: number) => Math.round(v * 10) / 10;
  const e: StyleElement = { id: newId(), type: 'image', src: p.key, x: round(50 - w / 2), y: cover ? 13 : 45, w: round(w), h: round((w * 9) / 16 / p.ratio) };
  A.el = e.id;
  editScreen((s) => void s.elements.push(e), 'Image ajoutée');
}

/** Une autre image dans un calque : le cadrage de l'ancienne ne vaut plus. */
function swap(e: StyleElement, src: string | undefined) {
  if (src) e.src = src;
  else delete e.src;
  delete e.focus;
  delete e.zoom;
  delete e.hidden;
}

/** L'image de fond de la couverture ; celle de la vidéo lui laisse la place. */
function setBackdrop(src: string) {
  editScreen((s) => {
    const back = s.elements.find(isBackdrop);
    if (back) swap(back, src);
    else s.elements.unshift({ id: newId(), type: 'image', src, x: 0, y: 0, w: 100, h: 100 });
    A.el = (back ?? s.elements[0]).id;
  }, 'Image de fond de la couverture');
}

/** Une image de plus sur l'écran affiché ; sur une couverture, elle peut aussi en devenir le fond. */
export function pickNewImage() {
  const post = A.detail?.post;
  if (!post) return;
  const cover = A.screen === 'cover';
  openPicker({
    project: projectId(),
    kind: 'image',
    target: cover ? 'la couverture' : A.screen === 'end' ? 'l’écran de fin' : 'cet écran',
    use: cover ? 'Poser sur la couverture' : 'Poser sur l’écran',
    other: cover ? 'Mettre en fond' : undefined,
    onPick: (p, other) => (other ? setBackdrop(p.key) : place(p)),
  });
}

/** Une autre image pour le calque choisi ; le fond d'une couverture peut reprendre celle de la vidéo. */
export function pickOtherImage() {
  const e = curEl();
  if (e?.type !== 'image') return;
  const ofVideo = A.screen === 'cover' && e.role === 'image' && !!e.src;
  openPicker({
    project: projectId(),
    kind: 'image',
    target: A.screen === 'cover' && isBackdrop(e) ? 'le fond de la couverture' : 'ce calque',
    use: 'Prendre cette image',
    current: e.src ? [e.src] : [],
    none: ofVideo ? { label: 'Reprendre l’image de la vidéo', run: () => editEl((x) => swap(x, undefined), 'Image de la vidéo') } : undefined,
    onPick: (p) => editEl((x) => swap(x, p.key), 'Image changée'),
  });
}

/** Depuis l'onglet Publication : la couverture dessinée vient sur l'aperçu, et la fenêtre s'ouvre. */
export function pickCoverImage() {
  A.el = null;
  A.screen = 'cover';
  hooks.render();
  pickNewImage();
}

/** « Citer à Iris » : le visuel dans le message en cours. */
export function cite(m: MediaItem) {
  const input = $<HTMLTextAreaElement>('#chat-input');
  const before = input?.value.trim() ? `${input.value.trimEnd()} ` : '';
  const gist = m.description.split(/(?<=\.)\s/)[0] ?? '';
  prefillChat(`${before}le visuel « ${m.id} »${gist ? ` (${gist.length > 80 ? `${gist.slice(0, 79).trimEnd()}…` : gist})` : ''} `);
}
