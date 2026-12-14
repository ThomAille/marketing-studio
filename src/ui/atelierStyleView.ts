import type { StyleElement, StyleScreen } from '../video/types';
import type { Detail, Post, StyleCatalog } from './atelierApi';
import { A } from './atelierState';
import { MODEL, curEl, ownScene, sceneIndex, screenOf, styled, styleId, styleOf, type EditScreen } from './atelierStyle';
import { esc } from './format';
import { icon } from './icons';

/** Le panneau « Mise en page » de l'Atelier : le style de la vidéo, ses écrans, leurs éléments et leurs réglages. */

const SCREENS: [EditScreen, string][] = [['hook', 'Accroche'], ['scene', 'Scènes'], ['end', 'Écran de fin']];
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
  if (e.type === 'image' || e.type === 'decor') return r === 'image' && screen === 'cover' ? 'image de la vidéo' : 'image';
  if (r === 'title') return screen === 'end' ? 'titre de fin' : 'accroche';
  if (r === 'text' && screen === 'scene') return 'texte de la scène';
  if (r === 'text' && screen === 'end') return 'lignes de fin';
  if (r === 'number' && screen === 'scene') return 'numéro de la scène';
  return 'texte libre';
}

/** Ce que l'élément montre, en court, dans la liste des éléments. */
function shown(e: StyleElement, screen: EditScreen, post: Post, d: Detail): string {
  const plain = (t: string) => t.replace(/\*/g, '').slice(0, 40);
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

function imageProps(e: StyleElement): string {
  return `<div class="vs-row"><span>Ajustement</span>${seg('fit', [['cover', 'Remplir'], ['contain', 'Entière']], e.fit ?? (e.role === 'logo' ? 'contain' : 'cover'))}</div>
    <div class="vs-row"><span>Cadre</span>${select('frame', PHOTO, e.frame ?? '')}</div>
    <label class="vs-row"><span>Voile</span><input type="range" min="0" max="0.9" step="0.05" value="${e.veil ?? 0}" data-vs-prop="veil" /></label>`;
}

function elProps(cat: StyleCatalog, e: StyleElement, screen: EditScreen, post: Post): string {
  const kindProps = e.type === 'text' ? textProps(cat, e, screen, post) : e.type === 'shape' ? `<div class="vs-row"><span>Couleur</span>${swatches(cat, 'color', e.color)}</div>` : imageProps(e);
  const anim = screen === 'cover' ? '' : `<div class="vs-sub"><span class="new-label">Apparition</span>${select('effect', EFFECTS, e.anim?.effect ?? '')}${
    e.anim && e.type === 'text' && e.anim.effect !== 'machine' ? select('by', BY, e.anim.by ?? 'tout') : ''}</div>`;
  return `<div class="pub-group vs-props"><span class="new-label">${esc(elName(e, screen, cat))}</span>
    ${kindProps}
    ${anim}
    <div class="vs-row"><span>Rotation</span><input type="number" step="1" value="${Math.round(e.rot ?? 0)}" data-vs-prop="rot" /> °</div>
    <label class="check"><input type="checkbox" data-vs-prop="shadow" ${e.shadow ? 'checked' : ''} /> Ombre</label>
    <div class="row"><button class="ghost small" data-vs-act="dup">${icon('duplicate', 13)} Dupliquer</button><button class="ghost small danger" data-vs-act="delete">${icon('trash', 13)} Retirer</button></div>
  </div>`;
}

function layers(cat: StyleCatalog, screen: StyleScreen, which: EditScreen, post: Post, d: Detail): string {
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
  return `<div class="pub-group"><span class="new-label">Éléments</span>
    <div class="vs-layers">${rows || '<p class="muted small-text">Aucun élément sur cet écran.</p>'}</div>
    <div class="vs-add">
      <button class="ghost small" data-vs-add="text">${icon('plus', 12)} Texte</button>
      <button class="ghost small" data-vs-add="handle">${icon('plus', 12)} Compte</button>
      <button class="ghost small" data-vs-add="logo">${icon('plus', 12)} Logo</button>
      <select data-vs-add-shape><option value="">+ Forme…</option>${shapes}</select>
    </div>
  </div>`;
}

function backgroundGroup(cat: StyleCatalog, screen: StyleScreen, which: EditScreen): string {
  if (which === 'cover') return '';
  const image = which === 'end' ? 'Image de fin' : 'Image de la scène';
  return `<div class="vs-row"><span>Fond</span><div class="vs-swatches"><button class="vs-sw img ${!screen.background ? 'on' : ''}" data-vs-color="background|" title="${image}">${icon('image', 12)}</button>${cat.colors
    .map(([n, hex]) => `<button class="vs-sw ${screen.background === n ? 'on' : ''}" style="--sw:${esc(hex)}" data-vs-color="background|${n}" title="${esc(COLOR_NAMES[n] ?? n)}"></button>`)
    .join('')}</div></div>
    ${screen.background ? '' : `<div class="vs-row"><span>Voile</span>${seg('veil', [['', 'Aucun'], ['haut', 'En haut'], ['bas', 'En bas']], screen.veil ?? '')}</div>`}`;
}

/** Le choix du style, et ce qu'on fait des retouches de la vidéo. */
function styleGroup(cat: StyleCatalog, post: Post, naming: boolean): string {
  const id = styleId(post, cat);
  const on = styled(post, cat);
  const st = styleOf(post, cat);
  const retouched = !!post.layout && Object.keys(post.layout).length > 0;
  const chips = cat.styles
    .map((s) => `<button class="vs-chip ${on && st.id === s.id ? 'on' : ''}" data-vs-style="${esc(s.id)}" title="${esc(s.note ?? '')}">${esc(s.name)}${s.by === 'app' ? '' : ' <small>projet</small>'}${cat.default === s.id ? ' <small>par défaut</small>' : ''}</button>`)
    .join('');
  const model = `<button class="vs-chip ${on ? '' : 'on'}" data-vs-style="${MODEL}" title="Les textes du modèle de montage, sans éléments à déplacer">Modèle d’origine</button>`;
  const state = !on
    ? 'La vidéo garde son modèle de montage : ses textes ne se déplacent pas. Choisis un style, ou retouche le modèle à la main.'
    : `Elle suit le style « ${esc(st.name)} »${id && id === cat.default && !post.style ? ', celui du projet' : ''}${retouched ? ', retouché pour cette vidéo' : ''}.`;
  const project = cat.styles.some((s) => s.id === st.id && s.by !== 'app');
  const actions = !on
    ? `<button class="small primary" data-vs-act="start">${icon('hand', 13)} Retoucher à la main</button>`
    : `${retouched && project ? `<button class="ghost small" data-vs-act="save-into">Enregistrer dans « ${esc(st.name)} »</button>` : ''}
       <button class="ghost small" data-vs-act="name">Nouveau style…</button>
       ${retouched ? `<button class="ghost small" data-vs-act="revert">Revenir au style</button>` : ''}`;
  const form = naming
    ? `<form class="vs-name" data-vs-name><input name="name" placeholder="Nom du style (« Carnet »…)" maxlength="60" autofocus /><button class="primary small">Enregistrer</button><button type="button" class="ghost small" data-vs-act="name-cancel">Annuler</button></form>`
    : '';
  return `<div class="pub-group"><span class="new-label">Style</span>
    <div class="vs-chips">${chips}${model}</div>
    <p class="muted small-text">${state}</p>
    <div class="row vs-actions">${actions}</div>${form}</div>`;
}

function screenGroup(cat: StyleCatalog, post: Post, screen: StyleScreen): string {
  const scenes = post.scenes.length > 1
    ? `<div class="vs-scenes">${post.scenes
        .slice(1)
        .map((_, k) => {
          const i = k + 1;
          return `<button class="${sceneIndex(post) === i ? 'on' : ''}" data-vs-scene="${i}" title="Scène ${i + 1}">${i + 1}${post.layout?.only?.[String(i)] ? '<i></i>' : ''}</button>`;
        })
        .join('')}</div>`
    : '';
  const scope = A.screen !== 'scene' || post.scenes.length < 2
    ? ''
    : ownScene(post)
      ? `<p class="muted small-text">La scène ${sceneIndex(post) + 1} a sa propre mise en page. <button class="link-btn" data-vs-act="drop-own">Reprendre celle des autres scènes</button></p>`
      : `<div class="vs-row"><span>Retouches</span>${seg('only', [['', 'Toutes les scènes'], ['1', 'Cette scène seulement']], A.only ? '1' : '')}</div>`;
  return `<div class="pub-group"><span class="new-label">Écran</span>
    <div class="vs-seg wide">${SCREENS.map(([id, l]) => `<button class="${A.screen === id ? 'on' : ''}" data-vs-screen="${id}">${l}</button>`).join('')}</div>
    ${A.screen === 'scene' ? scenes : ''}${scope}
    ${backgroundGroup(cat, screen, A.screen)}</div>`;
}

export type StyleOpts = { naming: boolean };

/** L'onglet « Mise en page ». */
export function styleTab(d: Detail, cat: StyleCatalog | null, opts: StyleOpts): string {
  const post = d.post!;
  if (!cat) return '<p class="muted">Chargement des styles…</p>';
  if (post.scenes.length === 0) return '<p class="muted">Ajoute d’abord des scènes (onglet Scènes).</p>';
  const head = styleGroup(cat, post, opts.naming);
  if (!styled(post, cat)) return head;
  if (A.screen === 'cover') A.screen = 'hook';
  const screen = screenOf(post, cat);
  const e = curEl();
  return `${head}
    ${screenGroup(cat, post, screen)}
    ${layers(cat, screen, A.screen, post, d)}
    ${e ? elProps(cat, e, A.screen, post) : '<p class="muted small-text vs-hint">Clique un élément sur l’aperçu pour le régler. Glisse-le pour le déplacer, tire ses poignées pour l’agrandir ou le tourner. ⌘Z annule, Suppr retire l’élément choisi.</p>'}`;
}

/** Les réglages d'un élément de la couverture dessinée (onglet Publication). */
export function coverElProps(d: Detail, cat: StyleCatalog): string {
  const e = curEl();
  const post = d.post!;
  const screen = screenOf(post, cat, 'cover');
  return `${layers(cat, screen, 'cover', post, d)}${e ? elProps(cat, e, 'cover', post) : '<p class="muted small-text vs-hint">Clique un élément sur l’aperçu pour le régler, glisse-le pour le déplacer.</p>'}`;
}
