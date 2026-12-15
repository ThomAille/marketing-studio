import type { Project } from './api';
import type { CarouselDetail, Layout, SlideDesign } from './carouselApi';
import { backdropBox } from './carouselBackdrop';
import { C } from './carouselState';
import { chatHandle, sideHandle } from './columns';
import { askBar, talkClass, talkClose } from './editorAsk';
import { starfield } from './iris';
import { fixedBanner, freeSlideTab, layoutsTab } from './carouselFreeView';
import { modelBar, modelsSheet, saveModelSheet, saveSheet } from './carouselModel';
import { layoutName, unitCrumb, unitFoot, unitHead, unitLabel, wholeCrumb, wholeView } from './carouselWhole';
import { editModes, pubHead, scopeClose, scopeHead, sheetHead } from './editorScope';
import { dateShort, esc, fileUrl, secs } from './format';
import { formatMenu } from './formatSwitch';
import { waitingPicks } from './media';
import { icon } from './icons';
import { edBar, item, validateMenu, whenAt, whenOption } from './editorBar';
import { cleanTitle, postStep, whenOf } from './lexicon';
import { postPublishTab } from './publishTab';
import { refsField } from './slideRefs';
import { app } from './state';
import { MAX_SCREENS, isStory, stickerBox, storyEmptyChat, storyEmptyStage, unitOf } from './storyView';

/** Les morceaux de l'Atelier des carrousels en HTML : la liste, la barre, la pellicule, le panneau de droite. */

export const BLOCK_LABEL: Record<string, string> = { kicker: 'surtitre', title: 'titre', text: 'texte', number: 'chiffre', image: 'image', sticker: 'sticker' };
const COLOR_LABEL: Record<string, string> = { clair: 'Clair', sombre: 'Sombre', vive: 'Couleur vive', accent: 'Mise en avant', encre: 'Encre', papier: 'Papier', blanc: 'Blanc' };

/** Le texte d'un bloc comme le rendu l'écrit : `**mot**` en couleur, retours à la ligne gardés. */
export const rich = (s: string) =>
  esc(s.trim())
    .split('**')
    .map((part, i) => (i % 2 ? `<mark>${part}</mark>` : part))
    .join('')
    .replace(/\n/g, '<br>');

export const layoutOf = (d: CarouselDetail, s: SlideDesign | undefined): Layout => d.layouts.find((l) => l.id === s?.layout) ?? d.layouts[1];

// ---------------------------------------------------------------- espace de travail

/** Squelette posé une fois par carrousel ouvert : le chat y reste monté. */
export const workView = (p: Project) => `
  <div class="atelier-work cs-work ${talkClass()}" style="--project:${esc(p.color)}">
    <div class="atelier-bar" id="cs-bar"></div>
    <div class="atelier-cols">
      <section class="atelier-chat" id="atelier-chat" aria-label="Conversation du carrousel">${talkClose}<div id="atelier-chat-note"></div></section>
      ${chatHandle}
      <section class="atelier-stage cs-stage" aria-label="Diapositive">${starfield(40, 3)}
        <div class="cs-tools" id="cs-tools"></div>
        <div class="stage-box" id="cs-box"><span class="cs-scope-tag" id="cs-scope-tag" hidden></span><div class="cs-frame" id="cs-frame"></div></div>
        <p class="cs-hint" id="cs-hint"></p>
        <div class="cs-strip" id="cs-strip"></div>
      </section>
      ${sideHandle}
      <aside class="atelier-side" id="cs-side" aria-label="Mise en page, textes et images"></aside>
    </div>
    ${askBar('slides', p.color)}
  </div>`;

export function barView(_p: Project, d: CarouselDetail) {
  if (d.editing) return modelBar(d);
  const image = d.format === 'image';
  const story = isStory(d);
  const n = d.design.slides.length;
  const step = postStep(d, n > 0);
  const versions = d.versions
    .slice()
    .reverse()
    .map((v) => `<option value="${v.n}">v${v.n} · ${v.by === 'claude' ? 'Iris' : v.by === 'codex' ? 'Codex' : 'toi'} · ${esc(dateShort(v.at))}${v.label ? ` · ${esc(v.label)}` : ''}</option>`)
    .join('');
  const off = C.exporting || !n ? 'disabled' : '';
  const moving = d.durations.some((t) => t != null);
  const exports = image
    ? item(`data-cs-export="png" ${off}`, 'download', C.exporting ? 'Export…' : 'Télécharger l’image')
    : `${story ? '' : item(`data-cs-export="pdf" ${off}`, 'download', C.exporting === 'pdf' ? 'PDF…' : 'Télécharger le PDF (LinkedIn)')}${item(`data-cs-export="png" ${off}`, 'download', C.exporting === 'png' ? (moving ? 'Images et vidéos…' : 'Images…') : `Télécharger les images${moving ? ' et les vidéos' : ''}${story ? ' (sans les stickers)' : ''}`)}${item(`data-cs-export="mp4" ${off}`, 'play', C.exporting === 'mp4' ? 'Vidéo…' : 'Télécharger en une vidéo (Reel, TikTok)')}`;
  const more = `${exports}${d.status === 'ready' && !d.auto ? item('data-cs-done', 'check', 'C’est publié') : ''}<div class="ed-sep"></div>
    ${item('data-cs-remove', 'trash', C.confirmRemove ? 'Vraiment à la corbeille ?' : 'Supprimer', 'danger')}`;
  const options = d.slot ? whenOption('data-cs-validate', d.planned ? 'Au prochain créneau libre' : 'À l’heure choisie', whenOf(d)) : '';
  const later = d.problems.length ? `<span class="ed-blocked">${d.problems.length} point${d.problems.length > 1 ? 's' : ''} à revoir : <button class="link-btn" data-cs-tab="post">voir Publication</button></span>` : '';
  const validate =
    d.status === 'done' ? ''
    : d.status === 'ready' ? '<button class="small" data-cs-unvalidate>Repasser en brouillon</button>'
    : validateMenu(`${options}${whenAt('data-cs-validate-at', d.slot && !d.planned ? `${d.localDate}T${d.localTime ?? '12:00'}` : '')}${later}`, !n, d.slot ? whenOf(d) : '');
  return edBar({
    back: 'data-cs-back',
    titleAttr: 'data-cs-set="title"',
    title: cleanTitle(d.title, d.format),
    format: d.format,
    formatMenu: formatMenu(d),
    nets: [d.channel],
    step,
    stepDetail: step === 'programme' || step === 'publie' ? whenOf(d) : '',
    versions: d.versions.length > 1 ? `<select class="version-select" data-cs-version title="Revenir à une version (la version actuelle reste dans la liste)"><option selected>Versions…</option>${versions}</select>` : '',
    undo: `<button class="ghost icon-btn" data-cs-undo title="Annuler (⌘Z)" ${C.undo.length ? '' : 'disabled'}>${icon('back', 15)}</button>
      <button class="ghost icon-btn" data-cs-redo title="Rétablir (⇧⌘Z)" ${C.redo.length ? '' : 'disabled'}>${icon('redo', 15)}</button>`,
    story: story ? undefined
      : n ? `data-story-from="${esc(`${d.gameId}|${d.id}`)}" title="Une story Instagram à partir de ce contenu : elle s’ouvre à côté, à retoucher puis valider (le contenu ne change pas)"`
      : 'disabled title="Ajoute d’abord une diapositive"',
    more,
    openMenu: C.confirmRemove ? 'more' : undefined,
    validate,
  });
}

/** Lire l'animation de la diapositive affichée (elle devient une vidéo à l'export). */
function play(d: CarouselDetail, i: number) {
  const t = d.durations[i];
  if (t == null) return '';
  const still = d.format === 'image' ? ' · l’image du post reste fixe' : '';
  return `<button class="small" data-cs-play title="Rejouer les apparitions : ${isStory(d) ? 'l’écran' : 'la diapositive'} part en vidéo de ${secs(t)}${still}">${icon('play', 13)} Lire · ${secs(t)}</button>`;
}

export function toolsView(d: CarouselDetail) {
  const n = d.design.slides.length;
  const i = Math.min(C.slide, Math.max(0, n - 1));
  const lay = n ? layoutName(d, d.design.slides[i]) : null;
  const comment = `<button class="small ${C.commenting ? 'on' : ''}" data-cs-comment ${n ? '' : 'disabled'} title="Clique ensuite sur ${d.format === 'image' ? 'l’image' : 'la diapositive'} : ton retour part dans le message à Iris">${icon('notePlus', 13)} Commenter</button>`;
  if (d.format === 'image' && n <= 1)
    return `<span class="cs-count">Post image${lay ? ` · ${esc(lay)}` : ''}</span><span class="bar-spacer"></span><span class="cs-over" id="cs-over"></span>${play(d, i)}${comment}`;
  return `
    <button class="icon-btn" data-cs-go="${i - 1}" ${i > 0 ? '' : 'disabled'} aria-label="Diapositive précédente">${icon('left', 14)}</button>
    <span class="cs-count">${n ? `${unitOf(d)} ${i + 1} / ${n} · ${esc(lay!)}` : isStory(d) ? 'Pas encore d’écran' : 'Pas encore de diapositive'}</span>
    <button class="icon-btn" data-cs-go="${i + 1}" ${i < n - 1 ? '' : 'disabled'} aria-label="Diapositive suivante">${icon('right', 14)}</button>
    <span class="bar-spacer"></span>
    <span class="cs-over" id="cs-over"></span>
    ${play(d, i)}
    <button class="small ${C.commenting ? 'on' : ''}" data-cs-comment ${n ? '' : 'disabled'} title="Clique ensuite sur ${isStory(d) ? 'l’écran' : 'la diapositive'} : ton retour part dans le message à Iris">${icon('notePlus', 13)} Commenter</button>`;
}

export function stripView(d: CarouselDetail) {
  if (d.format === 'image' && d.design.slides.length <= 1) return '';
  const k = 64 / d.width;
  const thumbs = d.slides
    .map(
      (html, i) => `<div class="cs-thumb ${i === C.slide ? 'on' : ''}" data-cs-go="${i}" draggable="true" data-cs-drag="${i}" title="${unitOf(d)} ${i + 1} · glisse pour ${isStory(d) ? 'le' : 'la'} déplacer">
        <span class="cs-mini" style="width:${Math.round(d.width * k)}px;height:${Math.round(d.height * k)}px"><span class="cs-scale" style="--k:${k};transform:scale(${k})">${html}</span></span>
        <span class="cs-thumb-n">${i + 1}</span>${d.durations[i] != null ? `<span class="cs-thumb-anim" title="Animée : une vidéo de ${secs(d.durations[i]!)}">${icon('play', 9)}</span>` : ''}
        ${d.problems.some((p) => p.slide === i) ? `<span class="cs-thumb-warn" title="${esc(d.problems.filter((p) => p.slide === i).map((p) => p.text).join(' · '))}">${icon('alert', 11)}</span>` : ''}
      </div>`,
    )
    .join('');
  const full = d.format === 'image' || (isStory(d) && d.design.slides.length >= MAX_SCREENS);
  return `${thumbs}${full ? '' : `<button class="cs-add" data-cs-add title="Ajouter ${isStory(d) ? 'un écran après celui-ci' : 'une diapositive après celle-ci'}">${icon('plus', 18)}</button>`}`;
}

export const emptyStage = (d: CarouselDetail) => isStory(d) ? storyEmptyStage() : `<div class="cs-empty">
    <p>Décris le carrousel à Iris dans la conversation : elle le monte ici, diapositive par diapositive, aux couleurs du projet.</p>
    <button class="small" data-cs-add>${icon('plus', 13)} Ou ajoute une diapositive toi-même</button>
  </div>`;

export const pinForm = (x: number, y: number) => `<form class="pin-form cs-pin-form ${x > 0.6 ? 'flip' : ''}" data-cs-pin-form style="left:${x * 100}%;top:${y * 100}%">
    <textarea data-cs-pin-text rows="3" placeholder="Ton retour pour Iris sur cet endroit…"></textarea>
    <div class="row"><button class="primary small" type="submit">Ajouter au message</button><button class="ghost small" type="button" data-cs-pin-cancel>Annuler</button></div>
  </form><span class="pin new" style="left:${x * 100}%;top:${y * 100}%">+</span>`;

export const emptyChat = (d: CarouselDetail) => {
  if (isStory(d)) return storyEmptyChat(d);
  if (d.format === 'image') {
    const ideas = ['Propose-moi une image pour cette semaine, d’après la stratégie de contenu', 'Choisis la meilleure capture de la médiathèque et écris la légende', 'Une citation forte sur fond aux couleurs du projet'];
    return `<div class="chat-empty"><p>Décris le post image que tu veux : Iris choisit ou fait dessiner l’image, écrit la légende, et tu les vois tout de suite à côté.</p>
      <div class="suggestions">${ideas.map((x) => `<button class="suggestion" data-suggest="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`;
  }
  const ideas = d.design.slides.length
    ? ['Rends la couverture plus accrocheuse : propose 3 accroches', 'Raccourcis les textes : 25 mots au plus par diapositive', 'Varie les mises en page et mets des images de la médiathèque']
    : ['Propose-moi un carrousel pour cette semaine, d’après la stratégie de contenu', 'Un carrousel « 5 choses à savoir » sur le projet', 'Un carrousel qui raconte une coulisse du projet'];
  return `<div class="chat-empty">
    <p>${d.design.slides.length ? 'Dis à Iris ce qu’il faut changer, ou commente directement une diapositive. Tu peux aussi tout retoucher à la souris.' : 'Décris le carrousel que tu veux : Iris écrit les diapositives et la légende, et tu les vois tout de suite à côté.'}</p>
    <div class="suggestions">${ideas.map((s) => `<button class="suggestion" data-suggest="${esc(s)}">${esc(s)}</button>`).join('')}</div>
  </div>`;
};

// ---------------------------------------------------------------- panneau de droite

/** Petit croquis d'une mise en page, pour la choisir. */
const sketch = (l: Layout) => {
  const parts: Record<string, string> = {
    couverture: '<i class="sk-fill dark"></i><i class="sk-line w70 low"></i><i class="sk-line w50 low2"></i>',
    texte: '<i class="sk-line w40 mid0"></i><i class="sk-line w80 mid"></i><i class="sk-line w60 mid2"></i>',
    'image-haut': '<i class="sk-img"></i><i class="sk-line w70 low"></i><i class="sk-line w50 low2"></i>',
    'plein-cadre': '<i class="sk-fill pic"></i><i class="sk-line w70 low light"></i><i class="sk-line w50 low2 light"></i>',
    photo: '<i class="sk-fill pic"></i>',
    chiffre: '<i class="sk-num">27</i><i class="sk-line w60 low"></i>',
    citation: '<i class="sk-quote">“</i><i class="sk-line w80 mid"></i><i class="sk-line w40 mid2"></i>',
    liste: '<i class="sk-dot d1"></i><i class="sk-dot d2"></i><i class="sk-dot d3"></i>',
    fin: '<i class="sk-logo"></i><i class="sk-line w60 c low"></i>',
  };
  return `<span class="cs-sketch">${parts[l.id] ?? ''}</span>`;
};

/** La taille d'un bloc, à côté de son champ : celle retouchée, sinon celle que la diapositive affiche. */
function sizeControl(name: string, set: number | undefined, sizes: Record<string, number>) {
  const now = Math.round(set ?? sizes[name] ?? 0);
  if (!now) return '';
  return `<span class="cs-fsize" title="Taille du texte${set ? ' (retouchée)' : ''}"><button class="icon-btn" type="button" data-cs-fsize="${name}|-4" aria-label="Plus petit">${icon('minus', 11)}</button><span class="cs-mono ${set ? 'set' : ''}">${now}</span><button class="icon-btn" type="button" data-cs-fsize="${name}|4" aria-label="Plus grand">${icon('plus', 11)}</button></span>`;
}

const field = (name: string, label: string, value: string, rows: number, size = '') => {
  const head = `<span class="cs-field-head"><span>${label}</span>${size}</span>`;
  return rows > 1
    ? `<label>${head}<textarea data-cs-field="${name}" rows="${rows}">${esc(value)}</textarea></label>`
    : `<label>${head}<input data-cs-field="${name}" value="${esc(value)}" /></label>`;
};

/** Placer le bloc par rapport à la diapositive (ses marges), pas seulement son texte dans son cadre. */
const PLACES = [
  [
    ['left', 'placeLeft', 'Contre la marge gauche de la diapositive'],
    ['center', 'placeCenter', 'Centré dans la largeur de la diapositive'],
    ['right', 'placeRight', 'Contre la marge droite de la diapositive'],
  ],
  [
    ['top', 'placeTop', 'Contre la marge du haut'],
    ['middle', 'placeMiddle', 'Centré dans la hauteur de la diapositive'],
    ['bottom', 'placeBottom', 'Contre la marge du bas, au-dessus du pied de page'],
  ],
] as const;

function blockBox(d: CarouselDetail, s: SlideDesign, sizeNow: number | null) {
  const b = C.block;
  if (!b) return '';
  const e = s.edits?.[b] ?? {};
  const text = b !== 'image' && b !== 'sticker';
  const size = Math.round(e.size ?? sizeNow ?? 0);
  return `<div class="cs-group cs-blockbox"><span class="cs-label">Style et place</span>
    ${
      text
        ? `<div class="cs-row"><span class="cs-sub">Taille</span>
        <button class="icon-btn" data-cs-size="-4" aria-label="Plus petit">${icon('minus', 13)}</button>
        <input type="range" min="16" max="320" step="2" value="${size}" data-cs-size-range aria-label="Taille du texte" />
        <button class="icon-btn" data-cs-size="4" aria-label="Plus grand">${icon('plus', 13)}</button><span class="cs-mono">${size} px</span></div>
      <div class="cs-row"><span class="cs-sub">Texte</span>${(
        [
          ['left', 'alignLeft', 'Texte aligné à gauche dans son cadre'],
          ['center', 'alignCenter', 'Texte centré dans son cadre'],
          ['right', 'alignRight', 'Texte aligné à droite dans son cadre'],
        ] as const
      )
        .map(([a, ic, t]) => `<button class="icon-btn ${(e.align ?? '') === a ? 'on' : ''}" data-cs-align="${a}" title="${t}" aria-label="${t}">${icon(ic, 14)}</button>`)
        .join('')}</div>
      <div class="cs-row"><span class="cs-sub">Couleur</span><button class="cs-swatch auto ${e.color ? '' : 'on'}" data-cs-color="" title="Celle de la mise en page">A</button>${d.colors
        .map(([n, c]) => `<button class="cs-swatch ${e.color === n ? 'on' : ''}" style="--c:${esc(c)}" data-cs-color="${esc(n)}" title="${esc(COLOR_LABEL[n] ?? n)}"></button>`)
        .join('')}</div>`
        : ''
    }
    <div class="cs-row"><span class="cs-sub">Sur la diapo</span>${PLACES.map((g) => `<span class="cs-btns">${g.map(([w, ic, t]) => `<button class="icon-btn" data-cs-place="${w}" title="${t}" aria-label="${t}">${icon(ic, 14)}</button>`).join('')}</span>`).join('')}</div>
    ${Object.keys(e).length ? `<button class="ghost small" data-cs-unplace>${icon('undo', 13)} Remettre ce bloc comme la mise en page</button>` : '<p class="muted small-text">Glisse le bloc pour le déplacer (il s’aimante au centre et aux marges, ⌥ pour l’en empêcher), tire la poignée bleue pour l’agrandir.</p>'}
  </div>`;
}

function imageBox(p: Project, d: CarouselDetail, s: SlideDesign) {
  const lay = layoutOf(d, s);
  if (!lay.blocks.includes('image') && s.background !== 'image') return '';
  const picture = d.pictures[C.slide];
  const key = `${d.gameId}|${d.id}|${C.slide}`;
  const busy = C.drawing.has(key);
  const focus = s.focus ?? [50, 50];
  return `<div class="cs-group"><span class="cs-label">Image</span>
    <div class="cs-imgrow"><span class="cs-imgthumb">${picture ? `<img src="${fileUrl(picture)}" alt="" />` : icon('image', 18)}</span>
      <span class="cs-imgacts"><button class="small" data-cs-tab="media">${picture ? 'Changer' : 'Choisir'} dans la médiathèque</button>
      ${s.image ? `<button class="ghost small" data-cs-noimage>Retirer</button>` : ''}</span></div>
    ${
      picture
        ? `<div class="cs-row"><span class="cs-sub">Cadre</span><button class="small ${s.fit === 'contain' ? '' : 'on'}" data-cs-fit="cover">Remplir</button><button class="small ${s.fit === 'contain' ? 'on' : ''}" data-cs-fit="contain">Image entière</button></div>
      <label class="cs-range">Cadrage horizontal<input type="range" min="0" max="100" value="${focus[0]}" data-cs-focus="0" /></label>
      <label class="cs-range">Cadrage vertical<input type="range" min="0" max="100" value="${focus[1]}" data-cs-focus="1" /></label>`
        : ''
    }
    ${app.health?.codex ? `<form class="cs-draw" data-cs-draw="${esc(key)}">
      <span class="cs-sub">Faire dessiner par Codex</span>
      <textarea name="wish" rows="2" placeholder="Ce que l’image montre : un bureau en désordre la nuit, vu de dessus…" ${busy ? 'disabled' : ''}>${esc(s.imagePrompt ?? '')}</textarea>
      ${refsField(p, key, busy)}
      <button class="small" type="submit" ${busy ? 'disabled' : ''}>${icon('sparkles', 13)} ${busy ? 'Codex dessine… (30 s à 3 min)' : s.image ? 'Redessiner avec Codex' : 'Dessiner avec Codex'}</button>
    </form>` : '<p class="muted small-text">Pour faire dessiner une image, installe Codex dans le Terminal : <code>npm install -g @openai/codex</code>, puis <code>codex login</code>.</p>'}
  </div>`;
}

/** Un bloc choisi sur une diapositive à mise en page fixe : le niveau du calque. */
function blockLevel(p: Project, d: CarouselDetail, s: SlideDesign, sizeNow: number | null, sizes: Record<string, number>) {
  const b = C.block!;
  const label = BLOCK_LABEL[b] ?? b;
  const lay = layoutOf(d, s);
  const value = b === 'kicker' ? s.kicker : b === 'number' ? s.number : b === 'title' ? s.title : b === 'text' ? s.text : null;
  const name = b === 'title' && lay.id === 'citation' ? 'Citation' : b === 'text' && lay.id === 'liste' ? 'Points (un par ligne)' : `${label.charAt(0).toUpperCase()}${label.slice(1)}`;
  const text = value !== null && value !== undefined ? `<div class="cs-group cs-fields"><span class="cs-label">Texte</span>${field(b, name, value ?? '', b === 'title' ? 2 : b === 'text' ? 4 : 1, sizeControl(b, s.edits?.[b]?.size, sizes))}
    <p class="muted small-text">**mot** met un mot en couleur · double-clic sur la diapositive pour écrire dessus.</p></div>` : '';
  const crumbs = [wholeCrumb(d), unitCrumb(d, 'data-cs-scope="slide"'), { label: `Bloc · ${label}` }].filter((c) => !!c);
  const head = scopeHead('layer', crumbs as NonNullable<(typeof crumbs)[number]>[], b === 'image' ? 'image' : b === 'sticker' ? 'notePlus' : 'type', `Bloc <q>${esc(label)}</q>`,
    `Ne touche que ce bloc, sur ${unitLabel(d)}. Glisse-le sur l’image pour le déplacer, tire la poignée pour l’agrandir.`,
    { close: scopeClose('data-cs-scope="slide"', `Revenir à ${unitLabel(d)}`) });
  return `<div class="ed-top">${head}</div><div class="side-body">${text}${blockBox(d, s, sizeNow)}${b === 'image' ? imageBox(p, d, s) : ''}</div>`;
}
function slideTab(p: Project, d: CarouselDetail, sizeNow: number | null, sizes: Record<string, number>) {
  const s = d.design.slides[C.slide];
  if (!s)
    return `<div class="ed-top">${unitHead(d)}</div>${isStory(d)
      ? `<div class="side-empty"><p class="muted">Pas encore d’écran.</p><button class="small" data-cs-add>${icon('plus', 13)} Ajouter un écran</button></div>`
      : `<div class="side-empty"><p class="muted">Pas encore de diapositive.</p><button class="small" data-cs-add>${icon('plus', 13)} Ajouter une diapositive</button></div>`}`;
  // Écran vidéo : la vidéo couvre tout l'écran, il n'y a ni texte ni image à régler.
  if (s.video) return `<div class="ed-top">${unitHead(d, s)}</div><div class="side-body">${stickerBox(d, s)}</div>${unitFoot(d)}`;
  if (s.elements) return freeSlideTab(p, d, s);
  if (C.block) return blockLevel(p, d, s, sizeNow, sizes);
  const lay = layoutOf(d, s);
  const sz = (b: string) => sizeControl(b, s.edits?.[b]?.size, sizes);
  const fields = lay.blocks
    .filter((b) => b !== 'image')
    .map((b) =>
      b === 'kicker' ? field('kicker', 'Surtitre', s.kicker ?? '', 1, sz(b))
      : b === 'number' ? field('number', 'Chiffre', s.number ?? '', 1, sz(b))
      : b === 'title' ? field('title', lay.id === 'citation' ? 'Citation' : 'Titre', s.title ?? '', 2, sz(b))
      : field('text', lay.id === 'liste' ? 'Points (un par ligne)' : lay.id === 'citation' ? 'Auteur' : 'Texte', s.text ?? '', lay.id === 'liste' ? 5 : 4, sz(b)),
    )
    .join('');
  return `<div class="ed-top">${unitHead(d, s)}</div><div class="side-body">
    ${fields ? `<div class="cs-group cs-fields"><span class="cs-label">Textes</span>${fields}
      <p class="muted small-text">**mot** met un mot en couleur · − et + changent la taille d’un texte ; celle de tous les visuels se règle dans Identité · clique un bloc sur la diapositive pour le régler seul, double-clic pour écrire dessus.</p></div>` : ''}
    ${imageBox(p, d, s)}
    <div class="cs-group"><span class="cs-label">Mise en page</span>
      <div class="cs-layouts">${d.layouts.map((l) => `<button class="cs-layout ${l.id === lay.id ? 'on' : ''}" data-cs-layout="${l.id}" title="${esc(`${l.role} : ${l.hint}`)}">${sketch(l)}<span>${esc(l.label)}</span></button>`).join('')}</div>
      <button class="ghost small" data-cs-tab="layouts">${icon('layout', 13)} Les mises en page du projet…</button>
    </div>
    ${fixedBanner(d)}
    ${backdropBox(p, d, s)}
    ${isStory(d) ? stickerBox(d, s) : ''}
    ${s.edits && Object.keys(s.edits).length ? `<div class="cs-group"><button class="ghost small" data-cs-reset>${icon('undo', 13)} Remettre tous les blocs comme la mise en page</button></div>` : ''}
  </div>${unitFoot(d)}`;
}

function mediaTab(p: Project, d: CarouselDetail) {
  const s = d.design.slides[C.slide];
  if (!s) return '<div class="side-empty"><p class="muted">Ajoute d’abord une diapositive.</p></div>';
  const items = p.media.filter((m) => !m.video && m.thumb);
  const q = C.filter.trim().toLowerCase();
  const shown = q ? items.filter((m) => m.id.includes(q) || m.description.toLowerCase().includes(q)) : items;
  // Les images de Codex et les fichiers ajoutés se choisissent avant même l'analyse de Claude.
  const fond = C.mediaFor === 'fond';
  const chosen = fond ? (s.background?.startsWith('photo:') ? s.background.slice(6) : undefined) : s.elements ? s.elements.find((e) => e.id === C.el)?.src : s.image;
  const fresh = waitingPicks(p.id, 'data-cs-use', chosen, C.filter);
  const known = shown
    .map(
      (m) => `<button class="pick ${m.usable ? '' : 'off'} ${chosen === m.id ? 'on' : ''}" data-cs-use="${esc(m.id)}" title="${esc(m.description || m.id)}${m.usable ? '' : ' (exclu des vidéos)'}">
        <span class="atelier-thumb cs-pick-thumb"><img src="${fileUrl(m.thumb)}" alt="" loading="lazy" /></span><span class="pick-text">${esc(m.description || m.id)}</span></button>`,
    )
    .join('');
  const target = fond ? `le fond de ${unitLabel(d)}`
    : s.elements ? (C.el && s.elements.some((e) => e.id === C.el && (e.type === 'image' || e.type === 'decor')) ? 'l’image choisie' : `une nouvelle image sur ${unitLabel(d)}`)
    : `l’image de ${unitLabel(d)}`;
  return `<div class="side-body ed-sheet">${sheetHead('data-cs-tab="slide"', 'Choisir une image pour', target)}
    <p class="muted small-text">${fond
      ? `La photo choisie va <strong>en fond</strong> ${isStory(d) ? 'de l’écran' : 'de la diapositive'} ${C.slide + 1}, sous les textes. <button class="link-btn" data-cs-media-image>Choisir plutôt son image</button>`
      : s.elements
        ? C.el && s.elements.some((e) => e.id === C.el && (e.type === 'image' || e.type === 'decor')) ? 'Un clic remplace l’image choisie.' : `Un clic pose l’image sur ${isStory(d) ? 'l’écran' : 'la diapositive'} ${C.slide + 1} ; choisis d’abord une image pour la remplacer.`
        : `L’image choisie va sur ${isStory(d) ? 'l’écran' : 'la diapositive'} ${C.slide + 1}${layoutOf(d, s).blocks.includes('image') ? '' : ' (elle passe en « Image en haut »)'}.`}</p>
    <div class="media-search">${icon('search', 14)}<input type="search" data-cs-filter placeholder="Chercher dans les descriptions" value="${esc(C.filter)}" /></div>
    <div class="pick-grid">${fresh}${fresh && known ? '<p class="pick-label">Médiathèque</p>' : ''}${known || (fresh ? '' : '<p class="muted">Pas de visuel : ajoute des fichiers dans la médiathèque du projet.</p>')}</div>
  </div>`;
}

export function sideView(p: Project, d: CarouselDetail, caption: string, sizeNow: number | null, videoProject: boolean, sizes: Record<string, number> = {}) {
  const pub = C.tab === 'post' && !d.editing;
  // Un modèle ne se publie pas : son éditeur n'a pas de Publication.
  const modes = d.editing ? '' : editModes(pub, 'data-cs-tab', 'slide', 'post');
  const error = d.error ? `<div class="problems"><strong>${icon('alert', 13)} La maquette écrite ne se lit pas</strong><span>${esc(d.error)}</span><span>L’aperçu montre la dernière version gardée.</span></div>` : '';
  if (C.tab === 'media') return mediaTab(p, d);
  if (C.tab === 'layouts') return layoutsTab(d);
  if (C.tab === 'models') return modelsSheet(d);
  if (C.tab === 'save-model') return saveModelSheet(d);
  if (C.tab === 'bp-save' && d.editing) return saveSheet(d);
  if (pub) {
    const what = isStory(d) ? 'toute la story' : d.format === 'image' ? 'le post image' : 'tout le carrousel';
    return `${modes}<div class="ed-top">${pubHead(wholeCrumb(d), what)}</div>${error}${postPublishTab(p, d, caption, videoProject)}`;
  }
  const whole = C.whole && !C.el && !C.block && !(d.format === 'image' && d.design.slides.length <= 1);
  return `${modes}${error}${whole ? wholeView(d) : slideTab(p, d, sizeNow, sizes)}`;
}
