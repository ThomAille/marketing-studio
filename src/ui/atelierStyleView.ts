import type { StyleElement, StyleScreen } from '../video/types';
import type { Detail, Post, StyleCatalog } from './atelierApi';
import { A, inModel } from './atelierState';
import { blockKey, curEl, isBackdrop, ownScene, sceneIndex, screenOf, type EditScreen } from './atelierStyle';
import { edSec } from './editorScope';
import { esc } from './format';
import { icon } from './icons';
import { currentProject } from './state';

/** La mise en page d'une vidéo, en morceaux que l'éditeur pose à chaque niveau (atelierLevels.ts) : le style de la
 *  vidéo entière, la mise en page d'une scène et ses calques, les réglages d'un calque. */
const COLOR_NAMES: Record<string, string> = { encre: 'Encre', papier: 'Papier', vive: 'Couleur vive', accent: 'Mise en avant', sombre: 'Fond sombre', blanc: 'Blanc' };
const FRAMES: [string, string][] = [['', 'Aucun'], ['contour', 'Contour'], ['carte', 'Carte'], ['pastille', 'Pastille'], ['bandeau', 'Bandeau'], ['surligne', 'Surligné']];
const MARKS: [string, string][] = [['couleur', 'En couleur'], ['surligne', 'Surligné'], ['souligne', 'Souligné à la main'], ['entoure', 'Entouré']];
const EFFECTS: [string, string][] = [['', 'Aucune'], ['fondu', 'Fondu'], ['montee', 'Montée'], ['glisse', 'Glissé'], ['zoom', 'Zoom'], ['machine', 'Machine à écrire']];
const BY: [string, string][] = [['tout', 'D’un bloc'], ['mot', 'Mot par mot'], ['point', 'Ligne par ligne']];
const PHOTO: [string, string][] = [['', 'Sans cadre'], ['arrondi', 'Arrondi'], ['polaroid', 'Polaroïd'], ['rond', 'Rond'], ['arche', 'Arche']];

/** Le nom d'un élément selon l'écran : le rôle « titre » est l'accroche, ou le titre de fin. */
export function elName(e: StyleElement, screen: EditScreen, cat: StyleCatalog | null): string {
  const r = e.role;
  if (r === 'handle') return 'compte';
  if (r === 'logo') return 'logo';
  if (e.type === 'shape') return (cat?.shapes.find(([id]) => id === e.shape)?.[1] ?? 'forme').toLowerCase();
  if (e.type === 'image' && screen === 'cover' && r === 'image' && !e.src) return 'image de la vidéo';
  if (e.type === 'image' || e.type === 'decor') return screen === 'cover' && isBackdrop(e) ? 'image de fond' : 'image';
  if (r === 'title') return screen === 'end' ? 'titre de fin' : 'accroche';
  if (r === 'text' && screen === 'scene') return 'texte de la scène';
  if (r === 'text' && screen === 'end') return 'lignes de fin';
  if (r === 'number' && screen === 'scene') return 'numéro de la scène';
  return 'texte libre';
}

/** Une image de la médiathèque : le début de sa description, sinon son nom de fichier. */
function pictureName(src: string | undefined): string {
  if (!src || src === '@logo') return '';
  return (currentProject()?.media.find((m) => m.id === src)?.description || src.split('/').pop()!).slice(0, 40);
}

/** Ce que l'élément montre, en court, dans la liste des éléments. */
function shown(e: StyleElement, screen: EditScreen, post: Post, d: Detail): string {
  const plain = (t: string) => t.replace(/\*/g, '').slice(0, 40);
  if (e.type === 'image') return pictureName(e.src);
  if (e.type !== 'text') return '';
  if (e.role === 'title' && (screen === 'hook' || screen === 'cover')) return plain(post.hook);
  if (e.role === 'text' && screen === 'scene') return plain(post.scenes[sceneIndex(post)]?.text ?? '(pas de texte sur cette scène)');
  if (e.role === 'title' && screen === 'end') return plain(d.preview?.props.endCard.title ?? '');
  if (e.role === 'handle') return d.preview?.props.look?.handle ?? '';
  return plain(e.text ?? '');
}

const swatches = (cat: StyleCatalog, prop: string, current: string | undefined, none?: string) =>
  `<div class="vs-swatches">${none ? `<button class="vs-sw none ${!current ? 'on' : ''}" data-vs-color="${prop}|" title="${esc(none)}">${icon('x', 11)}</button>` : ''}${cat.colors
    .map(([n, hex]) => `<button class="vs-sw ${current === n ? 'on' : ''}" style="--sw:${esc(hex)}" data-vs-color="${prop}|${n}" title="${esc(COLOR_NAMES[n] ?? n)}"></button>`)
    .join('')}</div>`;

const select = (prop: string, list: [string, string][], value: string) =>
  `<select data-vs-prop="${prop}">${list.map(([v, l]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;

const seg = (prop: string, list: [string, string][], value: string) =>
  `<div class="vs-seg">${list.map(([v, l]) => `<button class="${v === value ? 'on' : ''}" data-vs-set="${prop}|${esc(v)}">${esc(l)}</button>`).join('')}</div>`;

/** Ce qu'on écrit dans un texte : l'accroche et le texte des scènes appartiennent à la vidéo, le reste à l'élément. */
function textField(e: StyleElement, screen: EditScreen, post: Post): string {
  if (e.role === 'handle') return '<p class="muted small-text">Le compte du projet sur Instagram (Identité › signature).</p>';
  if (screen === 'end' && (e.role === 'title' || e.role === 'text'))
    return '<p class="muted small-text">Le titre et les lignes de fin sont ceux de l’écran de fin du projet (Identité), pour toutes ses vidéos.</p>';
  if (e.role === 'title' && (screen === 'hook' || screen === 'cover'))
    return `<label>Accroche de la vidéo<textarea rows="2" data-post-field="hook">${esc(post.hook)}</textarea><span class="muted small-text">*mot* pour le faire ressortir</span></label>`;
  if (e.role === 'text' && screen === 'scene') {
    const i = sceneIndex(post);
    return `<label>Texte de la scène ${i + 1}<textarea rows="2" data-scene-field="${i}|text">${esc(post.scenes[i]?.text ?? '')}</textarea><span class="muted small-text">*mot* pour le faire ressortir</span></label>`;
  }
  if (e.role === 'number') return '<p class="muted small-text">Le numéro de chaque scène, écrit par l’app.</p>';
  return `<label>Texte<textarea rows="2" data-vs-prop="text">${esc(e.text ?? '')}</textarea></label>`;
}

function textProps(cat: StyleCatalog, e: StyleElement, screen: EditScreen, post: Post): string {
  const titled = e.font ? e.font === 'titre' : ['title', 'number', 'note'].includes(e.role ?? '');
  return `${textField(e, screen, post)}
    <div class="vs-row"><span>Police</span>${seg('font', [['titre', 'Titres'], ['texte', 'Textes']], titled ? 'titre' : 'texte')}</div>
    <label class="vs-row"><span>Taille</span><input type="range" min="20" max="220" step="2" value="${e.size ?? 60}" data-vs-prop="size" /><output>${Math.round(e.size ?? 60)}</output></label>
    <div class="vs-row"><span>Graisse</span>${select('weight', [['400', 'Normale'], ['500', 'Moyenne'], ['600', 'Demi-grasse'], ['700', 'Grasse'], ['800', 'Très grasse'], ['900', 'Noire']], String(e.weight ?? (titled ? 700 : 500)))}</div>
    <div class="vs-row"><span>Alignement</span>${seg('align', [['left', 'Gauche'], ['center', 'Centre'], ['right', 'Droite']], e.align ?? 'left')}</div>
    <div class="vs-row"><span>Couleur</span>${swatches(cat, 'color', e.color, 'Celle que le fond rend lisible')}</div>
    <div class="vs-sub"><span class="new-label">Encadré</span>${select('bg', FRAMES, e.bg?.style ?? '')}${e.bg ? swatches(cat, 'bgcolor', e.bg.color) : ''}</div>
    <div class="vs-sub"><span class="new-label">Mots entre *astérisques*</span>${select('mark', MARKS, e.mark?.style ?? 'couleur')}${swatches(cat, 'hi', e.hi, 'La couleur vive')}
      <label class="check"><input type="checkbox" data-vs-prop="markfont" ${e.mark?.font === 'titre' ? 'checked' : ''} /> dans la police des titres</label></div>`;
}

export const percent = (v: number | string) => `${Math.round(Number(v))} %`;
export const zoomLabel = (v: number | string) => `×${Number(v).toLocaleString('fr-FR')}`;

const slider = (label: string, prop: string, value: number, [min, max, step]: [number, number, number], shown: string) =>
  `<label class="vs-row"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-vs-prop="${prop}" /><output>${shown}</output></label>`;

function imageProps(e: StyleElement): string {
  const [x, y] = e.focus ?? [50, 50];
  const own = e.src !== '@logo' && e.role !== 'logo';
  // Le cadrage ne vaut que pour une image qui remplit son cadre ; celle de la vidéo garde celui de la scène.
  const crop = own && e.src && e.fit !== 'contain'
    ? slider('Zoom', 'zoom', e.zoom ?? 1, [1, 5, 0.05], zoomLabel(e.zoom ?? 1)) + slider('Horizontal', 'fx', x, [0, 100, 1], percent(x)) + slider('Vertical', 'fy', y, [0, 100, 1], percent(y))
    : '';
  return `${own ? `<div class="row"><button class="small" data-vs-act="image">${icon('image', 13)} Changer l’image</button></div>` : ''}
    <div class="vs-row"><span>Ajustement</span>${seg('fit', [['cover', 'Remplir'], ['contain', 'Entière']], e.fit ?? (e.role === 'logo' ? 'contain' : 'cover'))}</div>
    <div class="vs-row"><span>Cadre</span>${select('frame', PHOTO, e.frame ?? '')}</div>
    ${crop}${slider('Voile', 'veil', e.veil ?? 0, [0, 0.9, 0.05], percent((e.veil ?? 0) * 100))}`;
}

const kindProps = (cat: StyleCatalog, e: StyleElement, screen: EditScreen, post: Post) =>
  e.type === 'text' ? textProps(cat, e, screen, post) : e.type === 'shape' ? `<div class="vs-row"><span>Couleur</span>${swatches(cat, 'color', e.color)}</div>` : imageProps(e);
const animProps = (e: StyleElement) =>
  `${select('effect', EFFECTS, e.anim?.effect ?? '')}${e.anim && e.type === 'text' && e.anim.effect !== 'machine' ? select('by', BY, e.anim.by ?? 'tout') : ''}`;
const placeProps = (e: StyleElement) => `<div class="vs-row"><span>Rotation</span><input type="number" step="1" value="${Math.round(e.rot ?? 0)}" data-vs-prop="rot" /> °</div>
    <label class="check"><input type="checkbox" data-vs-prop="shadow" ${e.shadow ? 'checked' : ''} /> Ombre</label>`;

/** Les réglages d'un calque, en sections (niveau calque de l'éditeur). */
export function elSections(cat: StyleCatalog, e: StyleElement, screen: EditScreen, post: Post): string {
  const title = e.type === 'text' ? 'Texte et style' : e.type === 'shape' ? 'Forme' : 'Image';
  return `${edSec(title, kindProps(cat, e, screen, post))}
    ${edSec('Place', `${placeProps(e)}<p class="muted small-text">Glisse-le sur l’aperçu, tire ses poignées pour l’agrandir ou le tourner ; les flèches le poussent.</p>`)}
    ${screen === 'cover' ? '' : edSec('Apparition', `<div class="vs-sub">${animProps(e)}</div>`)}`;
}

/** Les réglages d'un élément de la couverture dessinée (Publication). */
function elProps(cat: StyleCatalog, e: StyleElement, screen: EditScreen, post: Post): string {
  const anim = screen === 'cover' ? '' : `<div class="vs-sub"><span class="new-label">Apparition</span>${animProps(e)}</div>`;
  return `<div class="pub-group vs-props"><span class="new-label">${esc(elName(e, screen, cat))}</span>
    ${kindProps(cat, e, screen, post)}
    ${anim}
    ${placeProps(e)}
    <div class="row"><button class="ghost small" data-vs-act="dup">${icon('duplicate', 13)} Dupliquer</button><button class="ghost small danger" data-vs-act="delete">${icon('trash', 13)} Retirer</button></div>
  </div>`;
}

/** Les calques d'un écran, devant d'abord, et de quoi en ajouter. */
export function layerRows(cat: StyleCatalog, screen: StyleScreen, which: EditScreen, post: Post, d: Detail): string {
  const rows = screen.elements
    .map((e, i) => ({ e, i }))
    .reverse()
    .map(({ e, i }) => {
      const what = shown(e, which, post, d);
      return `<div class="vs-layer ${e.id === A.el ? 'on' : ''} ${e.hidden ? 'off' : ''}" data-vs-el="${esc(e.id)}">
        <span class="vs-layer-name">${esc(elName(e, which, cat))}${what ? ` <em>${esc(what)}</em>` : ''}</span>
        <button class="icon-btn" data-vs-layer="hide|${esc(e.id)}" title="${e.hidden ? 'Montrer' : 'Cacher'}">${icon(e.hidden ? 'eyeOff' : 'eye', 13)}</button>
        <button class="icon-btn" data-vs-layer="up|${esc(e.id)}" title="Devant" ${i === screen.elements.length - 1 ? 'disabled' : ''}>${icon('arrowUp', 13)}</button>
        <button class="icon-btn" data-vs-layer="down|${esc(e.id)}" title="Derrière" ${i === 0 ? 'disabled' : ''}>${icon('arrowDown', 13)}</button>
      </div>`;
    })
    .join('');
  const shapes = cat.shapes.map(([id, label]) => `<option value="${esc(id)}">${esc(label)}</option>`).join('');
  return `<div class="vs-layers">${rows || '<p class="muted small-text">Aucun élément sur cet écran.</p>'}</div>
    <div class="vs-add"><span class="muted small-text">Ajouter</span>
      <button class="ghost small" data-vs-add="text">${icon('type', 12)} Texte</button>
      <button class="ghost small" data-vs-add="image">${icon('image', 12)} Image</button>
      <button class="ghost small" data-vs-add="handle">${icon('plus', 12)} Compte</button>
      <button class="ghost small" data-vs-add="logo">${icon('plus', 12)} Logo</button>
      <select data-vs-add-shape aria-label="Ajouter une forme"><option value="">+ Forme…</option>${shapes}</select>
    </div>`;
}

/** Les blocs de texte d'une scène, dans l'ordre de l'empilement : le dernier ajouté est devant. */
export const blockRows = (list: StyleElement[]) =>
  `<div class="vs-layers">${list
    .map((e, i) => ({ e, i }))
    .reverse()
    .map(({ e, i }) => {
      const key = esc(blockKey(e.id));
      return `<div class="vs-layer ${blockKey(e.id) === A.el ? 'on' : ''} ${e.hidden ? 'off' : ''}" data-vs-el="${key}">
        <span class="vs-layer-name">${esc((e.text ?? '').replace(/\*/g, '').slice(0, 60) || 'bloc vide')}</span>
        <button class="icon-btn" data-vs-layer="hide|${key}" title="${e.hidden ? 'Montrer' : 'Cacher'}">${icon(e.hidden ? 'eyeOff' : 'eye', 13)}</button>
        <button class="icon-btn" data-vs-layer="up|${key}" title="Devant" ${i === list.length - 1 ? 'disabled' : ''}>${icon('arrowUp', 13)}</button>
        <button class="icon-btn" data-vs-layer="down|${key}" title="Derrière" ${i === 0 ? 'disabled' : ''}>${icon('arrowDown', 13)}</button>
      </div>`;
    })
    .join('')}</div>`;

const layers = (cat: StyleCatalog, screen: StyleScreen, which: EditScreen, post: Post, d: Detail) =>
  `<div class="pub-group"><span class="new-label">Éléments</span>${layerRows(cat, screen, which, post, d)}</div>`;

export function backgroundGroup(cat: StyleCatalog, screen: StyleScreen, which: EditScreen): string {
  if (which === 'cover') return '';
  const image = which === 'end' ? 'Image de fin' : 'Image de la scène';
  return `<div class="vs-row"><span>Fond</span><div class="vs-swatches"><button class="vs-sw img ${!screen.background ? 'on' : ''}" data-vs-color="background|" title="${image}">${icon('image', 12)}</button>${cat.colors
    .map(([n, hex]) => `<button class="vs-sw ${screen.background === n ? 'on' : ''}" style="--sw:${esc(hex)}" data-vs-color="background|${n}" title="${esc(COLOR_NAMES[n] ?? n)}"></button>`)
    .join('')}</div></div>
    ${screen.background ? '' : `<div class="vs-row"><span>Voile</span>${seg('screenveil', [['', 'Aucun'], ['haut', 'En haut'], ['bas', 'En bas']], screen.veil ?? '')}</div>`}`;
}

/** « Vaut pour » : une retouche d'une scène vaut pour toutes les scènes, ou pour celle-ci seulement. */
export function vautPour(post: Post): string {
  // Un modèle n'a qu'un écran « Scène », pour toutes.
  if (A.screen !== 'scene' || post.scenes.length < 2 || inModel()) return '';
  const n = sceneIndex(post) + 1;
  return ownScene(post)
    ? `<p class="muted small-text ed-vaut">La scène ${n} a sa propre mise en page. <button class="link-btn" data-vs-act="drop-own">Reprendre celle des autres scènes</button></p>`
    : `<div class="vs-row ed-vaut"><span>Vaut pour</span>${seg('only', [['', 'Toutes les scènes'], ['1', `Scène ${n} seulement`]], A.only ? '1' : '')}</div>`;
}

/** Les réglages d'un élément de la couverture dessinée (onglet Publication). */
export function coverElProps(d: Detail, cat: StyleCatalog): string {
  const e = curEl();
  const post = d.post!;
  const screen = screenOf(post, cat, 'cover');
  return `${layers(cat, screen, 'cover', post, d)}${e ? elProps(cat, e, 'cover', post) : '<p class="muted small-text vs-hint">Clique un élément sur l’aperçu pour le régler, glisse-le pour le déplacer.</p>'}`;
}
