import { convertFileSrc } from '@tauri-apps/api/core';
import type { VideoProps } from '../video/types';
import { stylesApi, type Preview, type StyleCatalog, type VideoStyleDef } from './atelierApi';
import { $, paint } from './atelierState';
import { esc, shortDay } from './format';
import { icon } from './icons';
import { sec } from './identityView';
import { currentProject, toast } from './state';
import { mountThumbs } from './styleThumbs';

/**
 * Identité › Styles vidéo : la mise en page des textes des vidéos, comme les mises en page des carrousels. Les
 * styles du projet (les tiens, ceux qu'Iris a faits) et ceux de départ, dessinés sur la vidéo d'exemple ; le
 * style des nouvelles vidéos ; la couverture des Reels par défaut ; ce qu'Iris peut faire (libre ou strict).
 * Un style se crée dans l'Atelier (onglet Mise en page › Nouveau style), ou en le demandant à Iris.
 */

const V = { project: '', cat: null as StyleCatalog | null, renaming: null as string | null, removing: null as string | null };
const hooks = {
  /** La vidéo d'exemple de la page (ses props, avec les couleurs en cours de réglage). */
  preview: () => null as { pv: Preview; props: VideoProps } | null,
  /** L'aperçu de la page refait (le style par défaut a changé). */
  reload: () => {},
};

const day = (w: string) => (/^\d{4}-\d{2}-\d{2}$/.test(w) ? shortDay(w) : w);
const fail = (e: unknown) => toast(String(e), 'error');

function tile(t: VideoStyleDef, cat: StyleCatalog) {
  const own = t.by !== 'app';
  const used = cat.used[t.id] ?? 0;
  const isDefault = cat.default === t.id;
  const name = V.renaming === t.id
    ? `<form class="cs-row" data-vst-rename="${esc(t.id)}"><input data-vst-name value="${esc(t.name)}" maxlength="60" aria-label="Nom du style"><button class="small primary" type="submit">OK</button></form>`
    : `<span class="nm">${esc(t.name)}${isDefault ? ' <small class="vst-default">par défaut</small>' : ''}</span>`;
  const meta = [own ? (t.by === 'claude' ? 'Fait par Iris' : 'Enregistré par toi') : '', own && t.when ? day(t.when) : '', used ? `${used} vidéo${used > 1 ? 's' : ''}` : '']
    .filter(Boolean)
    .join(' · ');
  const acts = V.removing === t.id
    ? `<button class="small danger" data-vst-remove="${esc(t.id)}">Vraiment supprimer ?</button><button class="ghost small" data-vst-keep>Garder</button>`
    : `${isDefault ? '' : `<button class="ghost small" data-vst-default="${esc(t.id)}">Pour les nouvelles vidéos</button>`}${
        own ? `<button class="ghost small" data-vst-rename-open="${esc(t.id)}">Renommer</button><button class="ghost small danger" data-vst-remove-ask="${esc(t.id)}" title="Les vidéos qui le suivent gardent leur modèle">${icon('trash', 12)}</button>` : ''}`;
  const thumbs = (['hook', 'scene', 'end'] as const).map((s) => `<span class="vst-thumb" data-vthumb="${esc(t.id)}|${s}"></span>`).join('');
  return `<div class="vst" title="${esc(t.note ?? '')}"><div class="vst-thumbs">${thumbs}</div>${name}${meta ? `<span class="meta">${esc(meta)}</span>` : ''}${own && t.note ? `<span class="meta">${esc(t.note)}</span>` : ''}<div class="acts">${acts}</div></div>`;
}

/** La carte, sous les mises en page des carrousels. */
export function videoStylesCard(): string {
  const cat = V.cat;
  if (!cat) return '';
  const own = cat.styles.filter((t) => t.by !== 'app');
  const base = cat.styles.filter((t) => t.by === 'app');
  const radio = (name: string, attr: string, v: string, cur: string, title: string, text: string) =>
    `<label><input type="radio" name="${name}" ${attr} value="${v}" ${cur === v ? 'checked' : ''}><span><b>${title}</b>${text}</span></label>`;
  return sec('clapper', 'Styles vidéo', `
    <p class="muted small-text">Les textes des vidéos (accroche, texte des scènes, écran de fin) sont faits d’éléments que tu déplaces à la souris, comme les diapositives : dans l’Atelier, onglet « Mise en page ». Un style garde cette mise en page pour d’autres vidéos.</p>
    <p class="cs-label">Style des nouvelles vidéos</p>
    <div class="vs-chips">${[['', 'Le modèle de chaque vidéo'] as [string, string], ...cat.styles.map((t) => [t.id, t.name] as [string, string])]
      .map(([id, n]) => `<button class="vs-chip ${(cat.default ?? '') === id ? 'on' : ''}" data-vst-default="${esc(id)}">${esc(n)}</button>`)
      .join('')}</div>
    <p class="cs-label">Couverture des Reels</p>
    <div class="id-tpl-radios">
      ${radio('vst-cover', 'data-vst-cover', 'image', cat.cover, 'Une image de la vidéo', 'L’accroche, telle qu’elle apparaît au début ; chaque vidéo peut en choisir une autre (Atelier › Publication).')}
      ${radio('vst-cover', 'data-vst-cover', 'dessin', cat.cover, 'Une couverture dessinée', 'L’image de la scène 1 et l’accroche sur une carte, dans le cadre que montre la grille du profil.')}
    </div>
    <p class="cs-label">Ce qu’Iris peut faire</p>
    <div class="id-tpl-radios">
      ${radio('vst-freedom', 'data-vst-freedom', 'libre', cat.freedom, 'Composer un style quand tu le demandes (conseillé)', 'Iris crée le style que tu décris (« refais mon style carnet »), dans ta charte, et l’ajoute ici.')}
      ${radio('vst-freedom', 'data-vst-freedom', 'strict', cat.freedom, 'S’en tenir aux styles d’ici', 'Iris choisit seulement parmi ces styles et n’en invente pas.')}
    </div>
    <p class="cs-label">Du projet · ${own.length}</p>
    ${own.length ? `<div class="vst-list">${own.map((t) => tile(t, cat)).join('')}</div>` : '<p class="muted small-text">Pas encore de style à toi : dans l’Atelier, retouche la mise en page d’une vidéo puis « Nouveau style… » ; ou demande à Iris de t’en composer un.</p>'}
    <p class="cs-label">De départ · ${base.length}</p>
    <div class="vst-list small">${base.map((t) => tile(t, cat)).join('')}</div>`);
}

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
  const box = $('#identity-vstyles');
  if (!box) return;
  paint(box, videoStylesCard());
  mountThumbs(box, thumbProps);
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

async function run(job: () => Promise<void>, done: string, reload = false) {
  try {
    await job();
    toast(done);
    await loadVideoStyles(true);
    if (reload) hooks.reload();
  } catch (e) {
    fail(e);
  }
}

export function initVideoStyles(root: HTMLElement, h: typeof hooks) {
  Object.assign(hooks, h);
  const project = () => currentProject()?.id ?? '';
  root.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    const q = (sel: string) => t.closest<HTMLElement>(sel);
    const def = q('[data-vst-default]')?.dataset.vstDefault;
    if (def !== undefined) {
      const name = V.cat?.styles.find((s) => s.id === def)?.name;
      return void run(() => stylesApi.set(project(), 'default', def), def ? `Les vidéos qui ne choisissent pas de style prennent « ${name} ».` : 'Chaque vidéo garde son modèle.', true);
    }
    const open = q('[data-vst-rename-open]')?.dataset.vstRenameOpen;
    if (open) {
      Object.assign(V, { renaming: open, removing: null });
      renderVideoStyles();
      $<HTMLInputElement>('[data-vst-name]')?.select();
      return;
    }
    const ask = q('[data-vst-remove-ask]')?.dataset.vstRemoveAsk;
    if (ask) return void ((V.removing = ask), renderVideoStyles());
    if (q('[data-vst-keep]')) return void ((V.removing = null), renderVideoStyles());
    const remove = q('[data-vst-remove]')?.dataset.vstRemove;
    if (remove) {
      V.removing = null;
      void run(() => stylesApi.remove(project(), remove), 'Style supprimé : les vidéos qui le suivaient reprennent leur modèle.', true);
    }
  });
  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.matches('[data-vst-cover]') && t.checked)
      void run(() => stylesApi.set(project(), 'cover', t.value), t.value === 'dessin' ? 'Les Reels partent avec la couverture dessinée.' : 'Les Reels partent avec une image de la vidéo.');
    if (t.matches('[data-vst-freedom]') && t.checked)
      void run(() => stylesApi.set(project(), 'freedom', t.value), t.value === 'strict' ? 'Iris s’en tient aux styles du projet.' : 'Iris compose un style quand tu le demandes.');
  });
  root.addEventListener('submit', (ev) => {
    const form = ev.target as HTMLFormElement;
    const id = form.dataset.vstRename;
    if (!id) return;
    ev.preventDefault();
    const name = form.querySelector<HTMLInputElement>('[data-vst-name]')?.value.trim() ?? '';
    V.renaming = null;
    if (!name) return renderVideoStyles();
    void run(() => stylesApi.rename(project(), id, name), `Style renommé « ${name} »`);
  });
}
