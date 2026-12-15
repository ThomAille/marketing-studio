import { convertFileSrc } from '@tauri-apps/api/core';
import type { VideoProps } from '../video/types';
import { stylesApi, type Preview, type StyleCatalog } from './atelierApi';
import { $, paint } from './atelierState';
import { currentProject, toast } from './state';
import { mountThumbs } from './styleThumbs';

/**
 * Identité › Vidéos : les styles vidéo du projet (video-styles.json). Un style est la mise en page des trois écrans
 * d'un modèle de vidéo (l'accroche, la scène, l'écran de fin) : la galerie des modèles (identityBlueprints.ts) les
 * dessine sur la vidéo d'exemple de la page, et l'éditeur d'un modèle (atelierModel.ts) les retouche. Ici : le
 * catalogue relu, ces miniatures, et la couverture des Reels par défaut, dans le bloc Vidéo de la charte.
 */

const V = { project: '', cat: null as StyleCatalog | null };
const hooks = {
  /** La vidéo d'exemple de la page (ses props, avec les couleurs en cours de réglage). */
  preview: () => null as { pv: Preview; props: VideoProps } | null,
  /** Redessine la galerie des modèles (ses miniatures attendent le catalogue). */
  repaint: () => {},
};

const fail = (e: unknown) => toast(String(e), 'error');

export const videoCatalog = () => V.cat;

/** La couverture des Reels par défaut, dans le bloc Vidéo de la charte. */
export function coverBlock(): string {
  const cat = V.cat;
  if (!cat) return '';
  const radio = (v: string, title: string, text: string) =>
    `<label><input type="radio" name="vst-cover" data-vst-cover value="${v}" ${cat.cover === v ? 'checked' : ''}><span><b>${title}</b>${text}</span></label>`;
  return `<div class="id-field"><span class="font-role">Couverture des Reels</span><div class="id-tpl-radios">
      ${radio('image', 'Une image de la vidéo', 'L’accroche, telle qu’elle apparaît au début ; chaque vidéo peut en choisir une autre (Atelier › Publication).')}
      ${radio('dessin', 'Une couverture dessinée', 'L’image de la scène 1 et l’accroche sur une carte, dans le cadre que montre la grille du profil.')}
    </div></div>`;
}

export const mountVideoThumbs = (box: HTMLElement) => mountThumbs(box, thumbProps);

/** Les props de la vidéo d'exemple dessinée avec un style, et l'image de l'écran à montrer. */
function thumbProps(key: string) {
  const [id, screen] = key.split('|');
  const cat = V.cat;
  const t = cat?.styles.find((s) => s.id === id);
  const sample = hooks.preview();
  if (!t || !sample || !cat?.look) return null;
  const { pv, props } = sample;
  // Les images des éléments (le logo), en adresses que la fenêtre de l'app sait lire.
  const images = Object.fromEntries(Object.entries(cat.look.images).map(([k, v]) => [k, convertFileSrc(`${pv.assetsDir}/${v}`)]));
  const p: VideoProps = { ...props, style: { hook: t.hook, scene: t.scene, end: t.end, only: {} }, look: { ...cat.look, images }, music: null };
  const start = (i: number) => pv.scenes.slice(0, i).reduce((a, b) => a + b, 0);
  const frame = screen === 'hook' ? Math.max(0, pv.scenes[0] - 2) : screen === 'scene' ? start(1) + Math.max(0, (pv.scenes[1] ?? 2) - 2) : pv.frames - 2;
  return { props: p, frame, frames: pv.frames };
}

export function renderVideoStyles() {
  paint($('#identity-vcover'), coverBlock());
  hooks.repaint();
}

/** Relit les styles du projet affiché. */
export async function loadVideoStyles(force = false) {
  const p = currentProject()?.id;
  if (!p || (V.project === p && V.cat && !force)) return renderVideoStyles();
  V.project = p;
  try {
    V.cat = await stylesApi.catalog(p);
  } catch (e) {
    fail(e);
  }
  renderVideoStyles();
}

export function initVideoStyles(root: HTMLElement, h: typeof hooks) {
  Object.assign(hooks, h);
  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLInputElement;
    const p = currentProject()?.id;
    if (!p || !t.matches('[data-vst-cover]') || !t.checked) return;
    void stylesApi
      .set(p, 'cover', t.value)
      .then(() => toast(t.value === 'dessin' ? 'Les Reels partent avec la couverture dessinée.' : 'Les Reels partent avec une image de la vidéo.'))
      .then(() => loadVideoStyles(true))
      .catch(fail);
  });
}
