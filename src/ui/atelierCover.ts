import type { Project } from './api';
import { stylesApi, type Detail } from './atelierApi';
import { save } from './atelierEdit';
import { pickCoverImage } from './atelierPick';
import { A, fail, hooks, projectId } from './atelierState';
import { loadStyles, screenOf } from './atelierStyle';
import { coverElProps } from './atelierStyleView';
import { sceneStart } from './atelierView';
import { fileUrl } from './format';
import { icon } from './icons';
import { toast } from './state';

/**
 * La couverture du Reel (onglet Publication) : une image de la vidéo, ou une couverture dessinée (l'image de la
 * scène 1 et l'accroche, retouchables sur l'aperçu comme un écran de la vidéo). Rendue avec la vidéo, elle part
 * avec le Reel sur un compte relié, et va dans Photos à côté de la vidéo pour une publication à la main.
 */

const seconds = (d: Detail) => (d.preview ? d.preview.frames / d.preview.fps : 0);

/** L'onglet Publication montre-t-il la couverture dessinée sur l'aperçu ? */
export const coverOnStage = () => A.tab === 'texts' && A.screen === 'cover' && A.detail?.post?.cover?.kind === 'dessin';

export function coverGroup(p: Project, d: Detail): string {
  const post = d.post!;
  const cat = A.styles;
  const kind = post.cover?.kind ?? (cat?.cover === 'dessin' ? 'dessin' : 'image');
  const own = !!post.cover;
  const pv = d.preview;
  const tabs = `<div class="vs-seg wide"><button class="${kind === 'image' ? 'on' : ''}" data-cover-kind="image">Une image de la vidéo</button><button class="${kind === 'dessin' ? 'on' : ''}" data-cover-kind="dessin">Une couverture dessinée</button></div>`;
  let body = '';
  if (kind === 'image') {
    const at = post.cover?.at ?? 0;
    const strip = pv
      ? `<div class="vs-strip">${post.scenes
          .map((s, i) => {
            const t = (sceneStart(d, i) + Math.min(pv.scenes[i] - 1, 20)) / pv.fps;
            const m = p.media.find((x) => x.id === s.image);
            const url = m ? fileUrl(m.thumb) : null;
            return `<button class="${Math.abs(at - t) < 0.4 ? 'on' : ''}" data-cover-at="${t.toFixed(1)}" title="Scène ${i + 1}">${url ? `<img src="${url}" alt="" />` : i + 1}</button>`;
          })
          .join('')}</div>`
      : '';
    body = `${strip}
      <label class="vs-row"><span>Moment</span><input type="range" min="0" max="${Math.max(0.1, seconds(d) - 0.1).toFixed(1)}" step="0.1" value="${at}" data-cover-slider /><output>${at.toFixed(1)} s</output></label>
      <p class="muted small-text">L’aperçu montre l’image choisie. Sans choix, la première image de la vidéo (l’accroche). Pour y poser une image ou un texte, passe à « Une couverture dessinée ».</p>`;
  } else if (cat) {
    const editingCover = A.screen === 'cover';
    body = `<p class="muted small-text">L’image de la scène 1, l’accroche et ce que tu y poses, dans le cadre que la grille de ton profil montre (3:4, au milieu).</p>
      <div class="row">${editingCover ? `<button class="small" data-cover-edit="off">${icon('check', 13)} Revenir à la vidéo</button>` : `<button class="small primary" data-cover-edit="on">${icon('hand', 13)} Retoucher sur l’aperçu</button><button class="small" data-cover-act="image">${icon('image', 13)} Ajouter une image</button>`}
        <button class="ghost small" data-cover-act="project" title="Les vidéos qui choisissent une couverture dessinée partiront avec celle-ci">Garder pour le projet</button>
        ${post.cover?.elements ? `<button class="ghost small" data-cover-act="reset">Reprendre celle du projet</button>` : ''}</div>
      ${editingCover ? coverElProps(d, cat) : ''}`;
  }
  const how = `<ul class="vs-how">
      <li><b>Instagram relié :</b> elle part avec le Reel.</li>
      <li><b>À la main :</b> elle va dans Photos à côté de la vidéo ; dans Instagram, « Modifier la couverture › Ajouter depuis la pellicule ».</li>
      <li><b>TikTok :</b> la couverture se choisit dans l’app TikTok. <b>YouTube :</b> la première image.</li></ul>`;
  const fallback = !own && cat ? `<p class="muted small-text">Celle du projet pour l’instant (Identité › Vidéos).</p>` : '';
  return `<div class="pub-group vs-cover"><span class="new-label">Couverture du Reel</span>${tabs}${fallback}${body}${how}</div>`;
}

/** Retouche la couverture dessinée sur l'aperçu, ou revient à la vidéo. */
function editCover(on: boolean) {
  A.el = null;
  A.screen = on ? 'cover' : 'hook';
  hooks.render();
}

/** Les réglages du calque qu'on vient de choisir sur la couverture : ils viennent sous les yeux, au milieu de la Publication. */
let shown: string | null = null;
export function revealCoverEl(side: HTMLElement | null) {
  const props = A.tab === 'texts' ? side?.querySelector('.vs-props') : null;
  if (props && A.el !== shown) props.scrollIntoView({ block: 'nearest' });
  shown = props ? A.el : null;
}

export function onCoverClick(t: HTMLElement): boolean {
  const data = (sel: string) => t.closest<HTMLElement>(`[${sel}]`)?.getAttribute(sel) ?? null;
  const d = A.detail;
  if (!d?.post) return false;
  const kind = data('data-cover-kind');
  if (kind) {
    void save((post) => {
      post.cover = kind === 'dessin' ? { kind: 'dessin', ...(post.cover?.elements ? { elements: post.cover.elements } : {}) } : { kind: 'image', ...(post.cover?.at ? { at: post.cover.at } : {}) };
    }, kind === 'dessin' ? 'Couverture dessinée' : 'Couverture : une image de la vidéo').then(() => editCover(kind === 'dessin'));
    return true;
  }
  const at = data('data-cover-at');
  if (at) return setAt(Number(at)), true;
  const edit = data('data-cover-edit');
  if (edit) return editCover(edit === 'on'), true;
  const act = data('data-cover-act');
  if (act === 'image') return pickCoverImage(), true;
  if (act === 'reset') {
    void save((post) => void (post.cover = { kind: 'dessin' }), 'Couverture du projet');
    return true;
  }
  if (act === 'project' && A.styles) {
    const els = screenOf(d.post, A.styles, 'cover').elements;
    void stylesApi
      .coverDesign(projectId(), els)
      .then(() => loadStyles(true))
      .then(() => toast('Couverture gardée pour le projet : les vidéos à couverture dessinée la prennent.'))
      .catch(fail);
    return true;
  }
  return false;
}

function setAt(at: number) {
  const pv = A.detail?.preview;
  void save((post) => void (post.cover = { kind: 'image', at: Math.round(at * 10) / 10 }), 'Image de couverture').then(() => {
    if (pv) {
      A.player?.pause();
      A.player?.seek(Math.round(at * pv.fps));
    }
  });
}

/** Le curseur du moment : l'aperçu suit pendant qu'on le tire, l'image est gardée au relâché. */
export function onCoverInput(t: HTMLInputElement): boolean {
  if (!t.matches('[data-cover-slider]')) return false;
  const pv = A.detail?.preview;
  const out = t.parentElement?.querySelector('output');
  if (out) out.textContent = `${Number(t.value).toFixed(1)} s`;
  if (pv) {
    A.player?.pause();
    A.player?.seek(Math.round(Number(t.value) * pv.fps));
  }
  return true;
}

export function onCoverChange(t: HTMLInputElement): boolean {
  if (!t.matches('[data-cover-slider]')) return false;
  setAt(Number(t.value));
  return true;
}
