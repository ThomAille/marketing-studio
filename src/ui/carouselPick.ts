import { currentProject } from './state';
import { changeSlide } from './carousel';
import { curEl, freeSlide } from './carouselFree';
import { useMedia } from './carouselFreeActs';
import { C } from './carouselState';
import { layoutOf } from './carouselView';
import { unitLabel } from './carouselWhole';
import { openPicker } from './mediaPicker';

/** Choisir une image pour la diapositive (ou l'écran) affichée, dans la fenêtre Médiathèque (mediaPicker.ts). */

/** L'image d'une mise en page fixe : elle passe en « Image en haut » si sa mise en page n'en a pas. */
function setImage(src: string) {
  const d = C.detail;
  if (freeSlide()) return useMedia(src);
  return changeSlide((s) => {
    s.image = src;
    s.focus = s.zoom = undefined;
    if (d && !layoutOf(d, s).blocks.includes('image')) s.layout = 'image-haut';
  }, 'image choisie');
}

function setPhoto(src: string) {
  changeSlide((s) => {
    s.background = `photo:${src}`;
    // Le cadrage de l'ancienne photo ne vaut plus ; celui d'une mise en page fixe est celui de son image.
    if (s.elements) s.focus = s.zoom = undefined;
  }, 'photo de fond');
}

/** `what` : l'image choisie (ou une nouvelle), une nouvelle image, ou la photo de fond. */
export function pickSlideImage(what: 'image' | 'add' | 'fond') {
  const d = C.detail;
  const s = d?.design.slides[C.slide];
  const p = currentProject();
  if (!d || !s || !p) return;
  if (what === 'add') C.el = null;
  const unit = unitLabel(d);
  if (what === 'fond') {
    const now = s.background?.startsWith('photo:') ? s.background.slice(6) : null;
    return openPicker({
      project: d.gameId,
      kind: 'image',
      target: `le fond de ${unit}`,
      use: 'Mettre en fond',
      other: s.elements ? 'Poser comme image' : 'Mettre comme image',
      current: now ? [now] : [],
      none: { label: 'Retirer la photo de fond', run: () => changeSlide((x) => void (x.background = undefined), 'fond') },
      onPick: (picked, other) => (other ? setImage(picked.key) : setPhoto(picked.key)),
    });
  }
  const e = curEl();
  const chosen = e && (e.type === 'image' || e.type === 'decor') ? e : null;
  const now = s.elements ? chosen?.src : s.image;
  openPicker({
    project: d.gameId,
    kind: 'image',
    target: s.elements ? (chosen ? `l’image choisie sur ${unit}` : `une nouvelle image sur ${unit}`) : `l’image de ${unit}`,
    use: chosen || !s.elements ? 'Prendre cette image' : 'Poser sur la diapositive',
    current: now ? [now] : [],
    onPick: (picked) => setImage(picked.key),
  });
}
