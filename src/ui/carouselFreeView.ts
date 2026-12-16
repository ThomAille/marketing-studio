import type { Project } from './api';
import type { CarouselDetail, Element, SlideDesign, Template } from './carouselApi';
import { backdropBox } from './carouselBackdrop';
import { C } from './carouselState';
import { COLOR_NAMES, colorOf, curEl, elLabel, sizeOf, titleFont } from './carouselFree';
import { groupEls } from './carouselFreeGroup';
import { esc, fileUrl, secs, shortDay } from './format';
import { icon, type IconName } from './icons';
import { refsField } from './slideRefs';
import { layoutName, unitCrumb, unitFoot, unitHead, unitLabel, wholeCrumb } from './carouselWhole';
import { edSec, scopeClose, scopeHead, sheetHead, type Crumb } from './editorScope';
import { app } from './state';
import { isStory, stickerBox } from './storyView';
import { fieldLine, layoutOfType, typeSec } from './carouselModel';

/**
 * Le panneau d'une diapositive libre : l'élément choisi et ses réglages, ce qu'on peut ajouter, les éléments
 * (calques), le fond ; et l'onglet « Mises en page » (celles du projet, puis celles de départ), avec l'aperçu
 * de chacune déjà remplie des textes de la diapositive. Les clics passent par `data-fr-*` (carouselFreeEvents.ts).
 */

const TYPE: Record<Element['type'], [IconName, string]> = { text: ['type', 'Texte'], image: ['image', 'Image'], shape: ['shapes', 'Forme'], decor: ['leaf', 'Décor'] };

const row = (label: string, body: string) => `<div class="fr-prow"><span class="fr-plabel">${label}</span><div>${body}</div></div>`;
const seg = (prop: string, value: string | undefined, opts: [string, string][]) =>
  `<div class="fr-seg">${opts.map(([v, l]) => `<button class="${(value ?? '') === v ? 'on' : ''}" data-fr-set="${prop}" data-fr-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
const dots = (d: CarouselDetail, prop: string, value: string | undefined, auto = '') =>
  `<div class="fr-dots">${auto ? `<button class="cs-swatch auto ${value ? '' : 'on'}" data-fr-set="${prop}" data-fr-v="" title="${esc(auto)}">A</button>` : ''}${COLOR_NAMES.map(
    ([c, l]) => `<button class="fr-dot ${value === c ? 'on' : ''}" data-fr-set="${prop}" data-fr-v="${c}" title="${l}" style="--c:${esc(colorOf(d, c))}"></button>`,
  ).join('')}</div>`;
const range = (prop: string, value: number, min: number, max: number, step: number, unit: string) =>
  `<div class="fr-rng"><input type="range" data-fr-range="${prop}" min="${min}" max="${max}" step="${step}" value="${value}"><span class="cs-mono">${unit === '%' ? `${Math.round(value * 100)} %` : unit === '×' ? `×${value.toLocaleString('fr-FR')}` : `${Math.round(value)}${unit}`}</span></div>`;
const check = (prop: string, on: boolean | undefined, text: string) => `<label class="fr-chk"><input type="checkbox" data-fr-check="${prop}" ${on ? 'checked' : ''}> ${text}</label>`;
/** Placer sur la diapositive (`place`) ou aligner entre eux (`align`) : bords, centre, milieu. */
const SIDES: [string, IconName, string][] = [
  ['left', 'placeLeft', 'gauche'], ['center', 'placeCenter', 'centre (largeur)'], ['right', 'placeRight', 'droite'],
  ['top', 'placeTop', 'haut'], ['middle', 'placeMiddle', 'milieu (hauteur)'], ['bottom', 'placeBottom', 'bas'],
];
function sides(kind: 'place' | 'align', title: (side: string, i: number) => string) {
  const b = ([w, ic, s]: [string, IconName, string], i: number) => `<button class="icon-btn" data-fr-group="${kind}:${w}" title="${esc(title(s, i))}" aria-label="${esc(title(s, i))}">${icon(ic, 14)}</button>`;
  return `<span class="fr-sides"><span class="cs-btns">${SIDES.slice(0, 3).map(b).join('')}</span><span class="cs-btns">${SIDES.slice(3).map((x, i) => b(x, i + 3)).join('')}</span></span>`;
}
const placeTitle = (many: boolean) => (s: string, i: number) =>
  i === 1 ? `Centrer dans la largeur de la diapositive${many ? ', comme un seul bloc' : ''}`
  : i === 4 ? `Centrer dans la hauteur de la diapositive${many ? ', comme un seul bloc' : ''}`
  : `Contre la marge ${i === 0 ? 'gauche' : i === 2 ? 'droite' : i === 3 ? 'du haut' : 'du bas'}${many ? ', comme un seul bloc' : ''}`;
const alignTitle = (s: string, i: number) =>
  i === 1 ? 'Aligner leurs centres (dans la largeur)' : i === 4 ? 'Aligner leurs milieux (dans la hauteur)' : `Aligner leurs bords : ${s}`;

/** Le chemin d'un calque : le contenu › la diapositive (y revenir) › lui. */
const layerCrumbs = (d: CarouselDetail, label: string): Crumb[] =>
  [wholeCrumb(d), unitCrumb(d, 'data-fr-desel'), { label }].filter((c): c is Crumb => !!c);

/** Plusieurs éléments choisis ensemble : les placer comme un seul bloc, ou les aligner entre eux. */
function groupBox(d: CarouselDetail, els: Element[]) {
  const locked = els.filter((e) => e.locked).length;
  const head = scopeHead('layer', layerCrumbs(d, `${els.length} calques`), 'layers', `${els.length} calques choisis`,
    `Ne touche que ces calques, sur ${unitLabel(d)} : ${els.map((e) => esc(elLabel(d, e))).join(' · ')}.`,
    { close: scopeClose('data-fr-desel', 'Ne plus les choisir') });
  return `<div class="ed-top">${head}</div><div class="side-body">
    ${edSec('Place', `${row('Sur la diapo', sides('place', placeTitle(true)))}
      <p class="muted small-text">Ils se placent ensemble, comme un seul bloc : les écarts entre eux restent.</p>
      ${row('Entre eux', sides('align', alignTitle))}
      ${locked ? `<p class="muted small-text">${icon('lock', 11)} ${locked === 1 ? 'Un est verrouillé : il ne bouge pas.' : `${locked} sont verrouillés : ils ne bougent pas.`}</p>` : ''}`)}
    <p class="muted small-text">Maj-clic sur un calque l’ajoute ou le retire · glisse l’un d’eux : ils bougent ensemble · les flèches les poussent.</p>
  </div>
  <footer class="ed-foot"><button class="small" data-fr-group="dup">${icon('duplicate', 13)} Dupliquer</button><span class="bar-spacer"></span>
    <button class="ghost small danger" data-fr-group="del">${icon('trash', 13)} Supprimer les ${els.length}</button></footer>`;
}

const shapeSvg = (svg: string) => `<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">${svg}</svg>`;

/** Ce qu'une image montre, pour la reconnaître dans le panneau. */
function picture(p: Project, src: string | undefined) {
  if (!src) return { url: '', name: 'Pas encore d’image' };
  if (src === '@logo') return { url: '', name: 'Le logo du projet (Identité)' };
  const m = p.media.find((x) => x.id === src);
  return { url: m?.thumb ?? '', name: m?.description || src.replace(/^@(generated|medias)\//, '') };
}

function drawForm(p: Project, d: CarouselDetail, e: Element) {
  const key = `${d.gameId}|${d.id}|${C.slide}|${e.id}`;
  const busy = C.drawing.has(key);
  if (!app.health?.codex) return '<p class="muted small-text">Pour faire dessiner, installe Codex dans le Terminal : <code>npm install -g @openai/codex</code>, puis <code>codex login</code>.</p>';
  const decor = e.type === 'decor';
  return `<form class="cs-draw" data-cs-draw="${esc(key)}">
    <span class="cs-sub">${decor ? 'Codex dessine le décor, sur fond transparent, jamais de texte' : 'Faire dessiner par Codex, sans texte dans l’image'}</span>
    <textarea name="wish" rows="2" placeholder="${decor ? 'Un brin de houx, un ruban, une tache d’aquarelle…' : 'Ce que l’image montre : un bureau en désordre la nuit, vu de dessus…'}" ${busy ? 'disabled' : ''}>${esc(e.prompt ?? '')}</textarea>
    ${refsField(p, key, busy)}
    <button class="small" type="submit" ${busy ? 'disabled' : ''}>${icon('sparkles', 13)} ${busy ? 'Codex dessine… (30 s à 3 min)' : e.src ? 'Redessiner avec Codex' : 'Dessiner avec Codex'}</button>
  </form>`;
}

function elementBox(p: Project, d: CarouselDetail, e: Element) {
  const roles = e.type === 'text' ? d.textRoles : e.type === 'image' ? d.imageRoles : [];
  const [ic, kind] = TYPE[e.type];
  const role = roles.length
    ? `<select class="fr-role" data-fr-role title="Son rôle : ce qu’il est pour Iris et pour les mises en page (le titre reste le titre quand on change de mise en page)">${roles.map(([v, l]) => `<option value="${v}" ${e.role === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
    : '';
  let body = '';
  if (e.type === 'text') {
    const lines = (e.text ?? '').split('\n').length;
    body = edSec('Texte', `<label class="fr-text"><textarea data-fr-text rows="${Math.min(6, lines + 1)}">${esc(e.text ?? '')}</textarea><span class="muted small-text">**mot** le met en couleur · ou double-clic sur la diapositive</span></label>`)
      + edSec('Style', `${row('Police', seg('font', titleFont(e) ? 'titre' : 'texte', [['titre', 'Des titres'], ['texte', 'Des textes']]))}
      ${row('Taille', `<span class="cs-fsize"><button class="icon-btn" data-fr-act="size" data-fr-arg="-4" aria-label="Plus petit">${icon('minus', 11)}</button><span class="cs-mono">${Math.round(sizeOf(e))}</span><button class="icon-btn" data-fr-act="size" data-fr-arg="4" aria-label="Plus grand">${icon('plus', 11)}</button></span>`)}
      ${row('Couleur', dots(d, 'color', e.color, 'Lisible sur le fond'))}
      ${(e.text ?? '').includes('**') ? row('Mots en couleur', dots(d, 'hi', e.hi, 'La mise en avant')) : ''}
      ${row('Alignement', seg('align', e.align ?? 'left', [['left', 'Gauche'], ['center', 'Centre'], ['right', 'Droite']]))}
      ${row('Fond', seg('bg.style', e.bg?.style, [['', 'Aucun'], ...d.textBgs]))}
      ${e.bg?.style ? row('', dots(d, 'bg.color', e.bg.color ?? 'accent')) : ''}
      ${row('', check('list', e.list, 'Une ligne par point') + check('upper', e.upper, 'Majuscules') + check('shadow', e.shadow, 'Ombre'))}`);
  } else if (e.type === 'image') {
    const pic = picture(p, e.src);
    const focus = e.focus ?? [50, 50];
    body = edSec(e.src === '@logo' ? 'Logo' : 'Image', `<div class="fr-pick"><span class="cs-imgthumb">${pic.url ? `<img src="${fileUrl(pic.url)}" alt="" />` : icon('image', 18)}</span><div><b>${esc(pic.name)}</b><button class="small" data-fr-act="replace">${icon('image', 13)} ${e.src ? 'Changer d’image' : 'Choisir dans la médiathèque'}</button></div></div>
      ${row('Cadre', seg('frame', e.frame, [['', 'Aucun'], ...d.frames]))}
      ${row('Remplir', seg('fit', e.fit ?? 'cover', [['cover', 'Tout le cadre'], ['contain', 'Image entière']]))}
      ${e.src && e.src !== '@logo' && !e.locked ? row('Cadrage', `<button class="small" data-fr-act="crop">${icon('crop', 13)} Recadrer sur l’image</button>`) : ''}
      ${e.src && e.fit !== 'contain' ? row('Zoom', range('zoom', e.zoom ?? 1, 1, 5, 0.05, '×')) + row('Horizontal', range('focus.0', focus[0], 0, 100, 1, ' %')) + row('Vertical', range('focus.1', focus[1], 0, 100, 1, ' %')) : ''}
      ${row('', check('shadow', e.shadow, 'Ombre portée'))}`)
      + (e.src === '@logo' ? '' : edSec('Faire dessiner par Codex', drawForm(p, d, e)));
  } else if (e.type === 'shape') {
    body = edSec('Forme', `${row('Forme', `<div class="fr-shapes">${d.shapes.map((s) => `<button class="${e.shape === s.id ? 'on' : ''}" data-fr-set="shape" data-fr-v="${s.id}" title="${esc(s.label)}">${shapeSvg(s.svg)}</button>`).join('')}</div>`)}
      ${row('Couleur', dots(d, 'color', e.color, 'Celle du texte'))}
      ${row('Opacité', range('opacity', e.opacity ?? 1, 0.1, 1, 0.05, '%'))}
      ${row('', check('shadow', e.shadow, 'Ombre portée'))}`);
  } else {
    body = edSec('Décor', `<p class="muted small-text">Un dessin de Codex sur fond transparent, jamais de texte dedans : tout ce qui se lit reste du texte.</p>
      ${drawForm(p, d, e)}
      ${row('Opacité', range('opacity', e.opacity ?? 1, 0.1, 1, 0.05, '%'))}
      ${row('', check('shadow', e.shadow, 'Ombre portée'))}`);
  }
  const short = e.type === 'text' ? (e.text ?? '').replace(/\*\*/g, '').split('\n')[0].slice(0, 40) : '';
  const what = e.type === 'text' ? 'ce texte' : e.type === 'image' ? 'cette image' : e.type === 'shape' ? 'cette forme' : 'ce décor';
  const head = scopeHead('layer', layerCrumbs(d, elLabel(d, e)), ic, `${esc(kind)}${short ? ` <q>${esc(short)}</q>` : ''}`,
    `Ne touche que ${what}, sur ${unitLabel(d)}.${e.locked ? ' Il est verrouillé : il ne bouge pas, et Iris n’y touche pas.' : ''}`,
    { aside: role, close: scopeClose('data-fr-desel', `Revenir à ${unitLabel(d)}`) });
  return `<div class="ed-top">${head}</div><div class="side-body fr-el">
    ${fieldLine(d, e)}
    ${body}
    ${edSec('Place', `${row('Sur la diapo', sides('place', placeTitle(false)))}
      ${row('Rotation', range('rot', e.rot ?? 0, -45, 45, 1, '°'))}
      ${row('Ordre', `<button class="small" data-fr-act="front" title="Passer devant">${icon('arrowUp', 13)} Devant</button><button class="small" data-fr-act="back" title="Passer derrière">${icon('arrowDown', 13)} Derrière</button>`)}`)}
    ${edSec('Apparition', animRows(d, e), '<span class="muted small-text">quand la diapositive part en vidéo</span>')}
  </div>
  <footer class="ed-foot">
    <button class="small magic" data-fr-act="claude">${icon('sparkles', 13)} Demander à Iris</button><span class="bar-spacer"></span>
    <button class="icon-btn" data-fr-act="dup" title="Dupliquer ce calque" aria-label="Dupliquer ce calque">${icon('duplicate', 14)}</button>
    <button class="icon-btn ${e.locked ? 'on' : ''}" data-fr-act="lock" title="${e.locked ? 'Verrouillé : il ne bouge plus, et Iris n’y touche pas. Clique pour le libérer' : 'Verrouiller : il ne bouge plus, et Iris n’y touche pas'}" aria-label="${e.locked ? 'Déverrouiller' : 'Verrouiller'}" aria-pressed="${!!e.locked}">${icon(e.locked ? 'lock' : 'unlock', 14)}</button>
    <button class="icon-btn danger" data-fr-act="del" title="Supprimer ce calque" aria-label="Supprimer ce calque">${icon('trash', 14)}</button>
  </footer>`;
}

/** Son apparition, quand la diapositive devient une vidéo ; un texte arrive d'un bloc, point par point ou mot par mot. */
function animRows(d: CarouselDetail, e: Element) {
  const fx = e.anim?.effect ?? '';
  const byParts = e.type === 'text' && fx && fx !== 'machine' && fx !== 'zoom';
  const by = d.animBy.filter(([v]) => v !== 'point' || e.list);
  // La machine à écrire n'écrit que du texte : une image, une forme ou un décor n'ont que les autres effets.
  const effects = e.type === 'text' ? d.animEffects : d.animEffects.filter(([v]) => v !== 'machine');
  return `${row('Effet', seg('anim.effect', fx, [['', 'Aucune'], ...effects]))}
    ${byParts ? row('Arrivée', seg('anim.by', e.anim?.by ?? 'tout', by)) : ''}`;
}

/** L'animation de la diapositive : sa durée en vidéo, la rejouer, tout animer d'un coup ou tout retirer. */
function motionBox(d: CarouselDetail, s: SlideDesign) {
  const list = (s.elements ?? []).filter((e) => !e.hidden);
  if (!list.length) return '';
  const t = d.durations[C.slide];
  const n = list.filter((e) => e.anim).length;
  const unit = isStory(d) ? 'L’écran' : 'La diapositive';
  const still = d.format === 'image' ? ' L’image du post, elle, reste fixe : la vidéo sert à l’export.' : '';
  const said = t == null
    ? `Fais apparaître ses éléments l’un après l’autre : ${unit.toLowerCase()} devient une courte vidéo (dans Photos, une story, l’export).`
    : `${unit} part en vidéo de ${secs(t)} : ${n} élément${n > 1 ? 's' : ''} ${n > 1 ? 'apparaissent' : 'apparaît'}, dans l’ordre de lecture.${still}`;
  return `<div class="cs-group"><span class="cs-label">Animation</span><p class="muted small-text">${said}</p>
    <div class="cs-row wrap">
      ${t == null ? '' : `<button class="small" data-cs-play>${icon('play', 13)} Lire</button>`}
      <button class="small" data-fr-act="animate">${icon('sparkles', 13)} ${t == null ? 'Animer' : 'Tout animer'}</button>
      ${t == null ? '' : '<button class="ghost small" data-fr-act="still">Sans animation</button>'}
    </div></div>`;
}

function addBox(d: CarouselDetail) {
  const shapes = C.shapes ? `<div class="fr-shapes wide">${d.shapes.map((s) => `<button data-fr-add="shape:${s.id}" title="${esc(s.label)}">${shapeSvg(s.svg)}</button>`).join('')}</div>` : '';
  const b = (what: string, ic: IconName, label: string, on = false) => `<button class="small ${on ? 'on' : ''}" data-fr-add="${what}">${icon(ic, 13)} ${label}</button>`;
  return `<div class="fr-addrow"><span class="muted small-text">Ajouter</span>${b('text', 'type', 'Texte')}${b('image', 'image', 'Image')}${b('shapes', 'shapes', 'Forme', C.shapes)}${b('decor', 'leaf', 'Décor')}</div>${shapes}`;
}

function layersBox(d: CarouselDetail, s: SlideDesign) {
  const list = s.elements ?? [];
  const together = new Set(groupEls().map((e) => e.id));
  const name = (e: Element) =>
    e.type === 'text' ? (e.text ?? '').replace(/\*\*/g, '').split('\n')[0] || 'Texte vide'
    : e.type === 'image' ? (e.src === '@logo' ? 'Logo' : e.src ? 'Image' : 'Image à choisir')
    : e.type === 'decor' ? e.prompt || 'Décor'
    : (d.shapes.find((x) => x.id === e.shape)?.label ?? 'Forme');
  const rows = list
    .slice()
    .reverse()
    .map(
      (e) => `<div class="fr-lyr ${C.el === e.id || together.has(e.id) ? 'on' : ''} ${e.hidden ? 'off' : ''}" data-fr-layer="${esc(e.id)}">
        ${icon(TYPE[e.type][0], 13)}<span class="rl">${esc(elLabel(d, e))}</span><span class="nm">${esc(name(e))}</span>
        <span class="ib ${e.locked ? 'on' : ''}" data-fr-layer-act="lock" title="${e.locked ? 'Déverrouiller' : 'Verrouiller'}">${icon(e.locked ? 'lock' : 'unlock', 12)}</span>
        <span class="ib" data-fr-layer-act="hide" title="${e.hidden ? 'Montrer' : 'Cacher (il ne part pas à la publication)'}">${icon(e.hidden ? 'eyeOff' : 'eye', 12)}</span></div>`,
    )
    .join('');
  const hint = list.length
    ? '<p class="muted small-text">Clique un calque (ici ou sur l’image) pour le régler seul, double-clic sur un texte pour l’écrire. Pour en placer plusieurs d’un coup : Maj-clic sur chacun, un cadre tracé à la souris, ou ⌘A.</p>'
    : '<p class="muted small-text">Pas encore de calque : ajoute un texte, une image, une forme ou un décor.</p>';
  return edSec(`Calques <span class="muted">· ${list.length}</span>`, `${rows ? `<div class="fr-layers">${rows}</div>` : ''}${addBox(d)}${hint}`, list.length > 1 ? '<span class="muted small-text">le premier est devant</span>' : '');
}

/** La mise en page de la diapositive : laquelle, en changer, la garder ; le pied de page. */
function layoutBox(d: CarouselDetail, s: SlideDesign) {
  const foot = isStory(d) ? '' : `<div class="cs-row">${check('slide.foot', s.foot !== false, 'Pied de page (le compte et « Glisse »)')}</div>`;
  return edSec('Mise en page', `<div class="cs-row fr-curlay"><span class="grow"><b>${esc(layoutName(d, s))}</b></span><button class="small" data-cs-tab="layouts">${icon('layout', 13)} Changer…</button></div>
    ${saveLayout(s)}${foot}`);
}

/** Garder la diapositive affichée comme mise en page du projet. */
const saveLayout = (s: SlideDesign) => !s.elements ? ''
  : C.naming
    ? `<form class="fr-save" data-fr-save><input data-fr-name value="Ma mise en page" aria-label="Nom de la mise en page" maxlength="60"><button class="primary small" type="submit">Enregistrer</button><button class="ghost small" type="button" data-fr-name-cancel>Annuler</button></form>`
    : `<button class="ghost small" data-fr-save-open>${icon('plus', 13)} Enregistrer comme mise en page</button>`;

/** Le panneau d'une diapositive libre : un calque choisi (ou plusieurs), sinon la diapositive elle-même. */
export function freeSlideTab(p: Project, d: CarouselDetail, s: SlideDesign) {
  const e = curEl();
  const many = groupEls();
  if (many.length) return groupBox(d, many);
  if (e) return elementBox(p, d, e);
  return `<div class="ed-top">${unitHead(d, s)}</div><div class="side-body">
    ${layersBox(d, s)}
    ${typeSec(d, s) ?? layoutBox(d, s)}
    ${backdropBox(p, d, s)}
    ${motionBox(d, s)}
    ${isStory(d) ? stickerBox(d, s) : ''}
  </div>${unitFoot(d)}`;
}

/** Une diapositive en mise en page fixe : on peut la rendre libre (les blocs deviennent des éléments). */
export const fixedBanner = (d: CarouselDetail) => `<div class="cs-group fr-banner">
    <span class="cs-label">${icon('layout', 13)} Mise en page fixe</span>
    <p class="muted small-text">Rends-la libre : chaque texte et chaque image deviennent des éléments à déplacer, agrandir et tourner, et toutes les mises en page du projet s’y appliquent.</p>
    <div class="cs-row wrap"><button class="small" data-fr-makefree="one">${icon('layers', 13)} Rendre libre</button>${d.design.slides.filter((s) => !s.elements).length > 1 ? '<button class="ghost small" data-fr-makefree="all">Tout le carrousel</button>' : ''}</div>
  </div>`;

// ---------------------------------------------------------------- mises en page

const when = (t: Template) => (t.by === 'claude' ? 'par Iris' : 'par toi') + (t.when ? ` · ${/^\d{4}-\d{2}-\d{2}$/.test(t.when) ? shortDay(t.when) : t.when}` : '');

function card(d: CarouselDetail, t: Template, base: boolean, k: number) {
  const s = d.design.slides[C.slide];
  const html = C.previews?.list.find((x) => x.id === t.id)?.html;
  const w = Math.round(d.width * k);
  const h = Math.round(d.height * k);
  return `<button class="fr-tpl ${s?.layout === t.id ? 'on' : ''}" data-fr-tpl="${esc(t.id)}" title="Appliquer « ${esc(t.name)} » à ${isStory(d) ? 'l’écran' : 'la diapositive'} ${C.slide + 1}${t.note ? ` · ${esc(t.note)}` : ''}">
    <span class="cs-mini fr-tpl-mini" style="width:${w}px;height:${h}px">${html ? `<span class="cs-scale" style="transform:scale(${k})">${html}</span>` : '<span class="fr-tpl-wait"></span>'}</span>
    <span class="fr-tpl-name">${esc(t.name)}</span>${base ? '' : `<span class="fr-tpl-by">${esc(when(t))}</span>`}</button>`;
}

/** L'onglet « Mises en page » : un clic applique la mise en page, les textes et l'image de la diapositive restent. */
export function layoutsTab(d: CarouselDetail) {
  const s = d.design.slides[C.slide];
  if (!s) return '<div class="side-empty"><p class="muted">Ajoute d’abord une diapositive.</p></div>';
  const own = d.templates.filter((t) => t.by !== 'app');
  const base = d.templates.filter((t) => t.by === 'app');
  const save = saveLayout(s);
  const freedom = d.freedom === 'strict' ? 'Iris s’en tient aux mises en page du projet.' : 'Iris compose librement dans la charte, et ajoute ici les styles qu’elle invente.';
  const m = d.editing ? null : d.model;
  const kinds = (m?.types ?? []).map((ty) => ({ ty, t: layoutOfType(d, ty) })).filter((x): x is { ty: typeof x.ty; t: Template } => !!x.t);
  const fromModel = m && kinds.length
    ? `<div class="cs-group"><span class="cs-label">Du modèle ${esc(m.name)} · ${kinds.length}</span><div class="fr-tpls">${kinds.map((x) => card(d, { ...x.t, name: x.ty.name }, true, 0.138)).join('')}</div>
      <p class="muted small-text">Les autres mises en page font sortir ${unitLabel(d)} du modèle : elle devient libre.</p></div>`
    : '';
  return `<div class="side-body ed-sheet">${sheetHead('data-cs-tab="slide"', 'Mise en page pour', unitLabel(d))}
    <div class="cs-group"><p class="muted small-text">Un clic l’applique à ${unitLabel(d)} : ses textes et son image restent, seule leur place change ; ${isStory(d) ? 'les autres écrans ne bougent pas' : 'les autres diapositives ne bougent pas'}. Les aperçus montrent déjà tes textes.${s.elements ? '' : ' La diapositive devient libre.'}</p></div>
    ${fromModel}
    <div class="cs-group"><span class="cs-label">Du projet · ${own.length}</span>
      ${own.length ? `<div class="fr-tpls">${own.map((t) => card(d, t, false, 0.138)).join('')}</div>` : '<p class="muted small-text">Pas encore de mise en page à toi : enregistre une diapositive qui te plaît, ou demande à Iris un style.</p>'}
      ${save}
      <p class="muted small-text">${freedom} <button class="link-btn" data-page="identity" data-identity-fam="slides">Identité › Modèles</button></p></div>
    <div class="cs-group"><span class="cs-label">De départ · ${base.length}</span><div class="fr-tpls small">${base.map((t) => card(d, t, true, 0.088)).join('')}</div></div>
  </div>`;
}
