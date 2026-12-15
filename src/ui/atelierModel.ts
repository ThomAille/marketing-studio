import type { Project } from './api';
import type { Detail } from './atelierApi';
import { templatePicker } from './atelierLevels';
import { A, fail, hooks, inModel, projectId } from './atelierState';
import { save } from './atelierEdit';
import { pushUndo, styleOf } from './atelierStyle';
import { thumbOf } from './atelierView';
import { blueprintApi } from './blueprintApi';
import { closeCreating, forgetCarousel } from './carouselState';
import { edSec, scopeHead } from './editorScope';
import { esc } from './format';
import { icon } from './icons';
import { loadBlueprints } from './identityBlueprints';
import { setFamily } from './identityFamilies';
import { loadVideoStyles } from './identityVideoStyles';
import { goProject, toast } from './state';
import { templates } from './templates';

/**
 * L'Atelier en éditeur d'un modèle de vidéo (docs/maquette/editeur, engine/blueprint/video.rs). Il montre la vidéo
 * d'exemple du modèle, cachée des contenus, avec les trois niveaux d'une vidéo : tout le modèle (ses écrans, son
 * montage, quand Iris le choisit), un écran (l'accroche, la scène, l'écran de fin) et un calque, réglés comme ceux
 * d'une vidéo (atelierLevels.ts). « Enregistrer le modèle » garde la mise en page dans son style et le montage dans
 * le modèle ; la vidéo d'exemple s'efface.
 */

const VM = { draft: '', name: '', when: '', pillar: '', busy: false, closing: false };

/** Ce qu'on règle du modèle (nom, quand s'en servir, pilier) : repris du modèle à l'ouverture de sa vidéo d'exemple. */
function settingsOf(d: Detail) {
  if (VM.draft !== d.id && d.model) Object.assign(VM, { draft: d.id, name: d.model.name, when: d.model.when ?? '', pillar: d.model.pillar ?? '', closing: false });
  return VM;
}

const touched = (d: Detail) =>
  d.versions.length > 1 || (!!d.model && (VM.name !== d.model.name || VM.when !== (d.model.when ?? '') || VM.pillar !== (d.model.pillar ?? '')));

/** Ouvre le modèle de vidéo `model` dans l'Atelier, sur sa vidéo d'exemple. */
export async function openVideoModel(project: string, model: string) {
  const draft = await blueprintApi.editVideo(project, model);
  closeCreating(project);
  forgetCarousel(project);
  localStorage.setItem(`atelier:${project}`, draft);
  goProject(project, 'atelier');
}

export function modelBar(d: Detail) {
  const s = settingsOf(d);
  return `<button class="ghost small" data-vm-close title="Fermer le modèle sans enregistrer">${icon('left', 15)} Identité</button>
    <span class="chip bp-chip">${icon('layers', 12)} Modèle</span>
    <input class="ed-title" data-vm-set="name" value="${esc(s.name)}" aria-label="Nom du modèle" maxlength="60" />
    <span class="chip fmt-chip">${icon('clapper', 12)} Vidéo · 9:16</span>
    <span class="bar-spacer"></span>
    <button class="primary small" data-vm-save ${VM.busy ? 'disabled' : ''}>${icon('check', 14)} Enregistrer le modèle</button>`;
}

const SCREENS: [string, string, string][] = [
  ['0', 'Accroche', 'Au début : l’accroche, sur le visuel de la scène 1'],
  ['1', 'Scène', 'Pour chaque scène : son visuel et son texte'],
  ['end', 'Écran de fin', 'À la fin : le titre et les lignes d’Identité'],
];

/** Le niveau « tout le modèle ». */
export function modelWhole(p: Project, d: Detail) {
  const post = d.post!;
  const s = settingsOf(d);
  const cat = A.styles;
  const head = scopeHead('whole', [{ label: 'Modèle', icon: 'layers' }], 'layers', 'Tout le modèle <span class="muted">· 3 écrans</span>',
    `Ce que tu règles ici vaut pour chaque vidéo faite avec « ${esc(s.name)} ». Clique un écran (ici ou sur l’aperçu) pour régler sa mise en page.`);
  const rows = SCREENS.map(([go, name, hint]) => {
    const thumb = go === 'end' ? icon('star', 16) : thumbOf(p, post.scenes[Number(go)]?.image ?? null);
    return `<button type="button" class="ed-srow" data-ve-go="${go}"><span class="atelier-thumb ed-vthumb ${go === 'end' ? 'end' : ''}">${thumb}</span>
      <span class="ed-srow-t"><b>${name}</b><small>${hint}</small></span></button>`;
  }).join('');
  const st = cat ? styleOf(post, cat) : null;
  // Un choix par jeu d'écrans : deux modèles qui les partagent n'en font qu'un.
  const seen = new Set<string>();
  const others = (d.models ?? []).filter((m) => m.id !== d.model?.id && m.style && !seen.has(m.style) && seen.add(m.style));
  const restart = others.length
    ? `<div class="vs-chips">${others.map((m) => `<button class="vs-chip ${st?.id === m.style ? 'on' : ''}" data-vm-screens="${esc(m.id)}" title="${esc(m.when ?? '')}">${esc(m.name)}${m.by === 'app' ? '' : ' <small>projet</small>'}</button>`).join('')}</div>
      <p class="muted small-text">Ses trois écrans remplacent ceux de ce modèle ; le montage ne change pas. ⌘Z pour revenir.</p>`
    : '<p class="muted small-text">Pas d’autre modèle de vidéo dans le projet.</p>';
  return `<div class="ed-top">${head}</div><div class="side-body">
    ${edSec('Écrans du modèle', `<div class="ed-srows">${rows}</div><p class="muted small-text">L’écran « Scène » sert pour chaque scène de la vidéo ; chacune y met son visuel et son texte.</p>`)}
    ${templates.length ? edSec('Montage', templatePicker(post, [], d.preview?.montage?.name ?? null)) : ''}
    ${edSec('Quand Iris le choisit', `<textarea data-vm-set="when" rows="3" maxlength="240" placeholder="Une question en accroche, trois indices, la réponse en commentaire.">${esc(s.when)}</textarea>
      <label class="id-field"><span class="font-role">Pilier <span class="muted">· facultatif</span></span><input data-vm-set="pillar" value="${esc(s.pillar)}" maxlength="60" placeholder="Énigme"></label>
      <p class="muted small-text">Iris lit ce texte pour proposer un modèle à une nouvelle vidéo. Elle propose ; c’est toi qui valides.</p>`)}
    ${edSec('Reprendre les écrans d’un autre modèle', restart)}
    ${edSec('Identité', `<p class="muted small-text">Le modèle ne retient que des rôles (« Couleur vive », « Titres ») : il suit l’identité des vidéos. <button class="link-btn" data-vm-close>Identité › Vidéos</button></p>`)}
  </div>`;
}

/** Retour à Identité › Vidéos, la galerie relue. */
function leave(p: string, done: string) {
  localStorage.removeItem(`atelier:${p}`);
  Object.assign(A, { open: null, detail: null });
  VM.draft = '';
  setFamily(p, 'video');
  goProject(p, 'identity');
  void loadBlueprints(true);
  void loadVideoStyles(true);
  if (done) toast(done);
}

async function saveModel() {
  const d = A.detail;
  const p = projectId();
  if (!d?.model || !p || VM.busy) return;
  VM.busy = true;
  hooks.render();
  try {
    await blueprintApi.saveVideo(p, d.id, { name: VM.name.trim() || d.model.name, when: VM.when, pillar: VM.pillar });
    leave(p, `Modèle « ${VM.name.trim() || d.model.name} » enregistré.`);
  } catch (e) {
    fail(e);
  } finally {
    VM.busy = false;
  }
}

async function closeModel() {
  const d = A.detail;
  const p = projectId();
  if (!d?.model || !p) return;
  if (touched(d) && !VM.closing) {
    VM.closing = true;
    toast('Tes retouches du modèle ne sont pas enregistrées : clique encore « Identité » pour fermer sans les garder.', 'error');
    window.setTimeout(() => (VM.closing = false), 6000);
    return;
  }
  try {
    await blueprintApi.closeVideo(p, d.id);
  } catch (e) {
    fail(e);
  }
  leave(p, '');
}

/** Les trois écrans d'un autre modèle remplacent ceux-ci (⌘Z pour revenir). */
function takeScreens(id: string) {
  const d = A.detail;
  const m = d?.models?.find((x) => x.id === id);
  if (!d?.post || !m?.style) return;
  pushUndo(d.post);
  A.el = null;
  void save((post) => {
    post.style = m.style ?? undefined;
    delete post.layout;
  }, `Écrans de « ${m.name} »`).then(() => toast(`Les écrans de « ${m.name} » remplacent ceux du modèle. ⌘Z pour revenir.`));
}

export function onModelClick(t: HTMLElement): boolean {
  if (!inModel()) return false;
  const screens = t.closest<HTMLElement>('[data-vm-screens]')?.dataset.vmScreens;
  if (screens) return takeScreens(screens), true;
  if (t.closest('[data-vm-save]')) return void saveModel(), true;
  if (t.closest('[data-vm-close]')) return void closeModel(), true;
  return false;
}

/** Le nom, l'usage et le pilier tapés : gardés jusqu'à « Enregistrer le modèle ». */
export function onModelInput(t: HTMLInputElement): boolean {
  const k = t.dataset.vmSet as 'name' | 'when' | 'pillar' | undefined;
  if (!k || !inModel()) return false;
  VM[k] = t.value;
  return true;
}
