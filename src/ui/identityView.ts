import type { MediaItem, Project } from './api';
import type { Preview } from './atelierApi';
import { esc, fileUrl } from './format';
import { icon } from './icons';
import { makesVideos } from './kinds';
import { identityTabs } from './shell';

/**
 * La page Identité en HTML : l'aperçu des formats en haut (identityBoard.ts), puis la charte en sections.
 * Couleurs, polices, logo et signature, partie vidéo ici ; style des visuels et ton dans identityCharter.ts.
 */

export type Look = {
  gold: string;
  accent: string;
  ink: string;
  parchment: string;
  shade: string | null;
  cardStyle: 'light' | 'dark';
  font: string;
  titleFont: string;
  icon: string | null;
  backdrop: string | null;
};
/** Un fond du projet : une image (photo, fond composé) ou une couleur avec un effet. */
export type Backdrop = {
  id: string; name: string; image?: string | null; color: string; color2?: string | null; effect?: string | null; veil?: number | null; focus?: [number, number] | null;
};
/** Sa vignette, dessinée par le moteur des diapositives. */
export type BackdropSwatch = { id: string; name: string; image: boolean; html: string };
export type Charter = {
  handle: string;
  logoOn: string[];
  style: { refs: string[]; text: string; avoid: string };
  tone: string;
  rules: { address?: 'tu' | 'vous'; emojis?: number; words: string[]; avoid: string[] };
  hashtags: string[];
  titleScale: number;
  textScale: number;
  backgrounds: Backdrop[];
  background: string | null;
  /** Les textes de l'écran de fin des vidéos, dans la langue principale ; titre vide : le nom du projet. */
  endTitle: string;
  endLines: string[];
};
export type FontChoice = { source: string; label: string; origin: 'projet' | 'ajoutée' | 'app'; path: string };
export type Identity = {
  look: Look;
  defaultShade: string;
  endTitle: string;
  endLines: string[];
  fonts: FontChoice[];
  preview: Preview | null;
  previewError: string | null;
  charter: Charter;
  defaultHandle: string;
};
export type Tile = { kind: 'carousel' | 'image' | 'story'; label: string; html: string; width: number; height: number };
export type Samples = {
  css: string;
  tiles: Tile[];
  caption: string | null;
  text: { network: string; body: string } | null;
  backdrops: BackdropSwatch[];
  /** Les mises en page du projet, puis celles de départ ; « libre » ou « strict » (identityLayouts.ts). */
  layouts: import('./identityLayouts').LayoutTile[];
  freedom: string;
};
export type Palette = { gold: string; accent: string; ink: string; parchment: string; shade: string };
export type ColorKey = 'gold' | 'accent' | 'ink' | 'parchment' | 'shade';
export type FontRole = 'font' | 'titleFont';
export type EndSlot = 'icon' | 'backdrop';
/** Les grilles de visuels qu'on ouvre dans la page : logo, fond de l'écran de fin, couleurs d'une image, références. */
export type Picker = EndSlot | 'palette' | 'refs';

export const ROLES: { key: ColorKey; label: string; use: string }[] = [
  { key: 'gold', label: 'Couleur vive', use: 'Mots en couleur, bandeau et « Glisse » des diapositives, bordure des cartes, accroche des vidéos' },
  { key: 'accent', label: 'Mise en avant', use: 'Fonds de couleur des diapositives et des stories, mots en couleur des cartes' },
  { key: 'ink', label: 'Encre', use: 'Texte sur fond clair, contour des accroches' },
  { key: 'parchment', label: 'Papier', use: 'Fonds clairs, texte sur fond sombre' },
  { key: 'shade', label: 'Fond sombre', use: 'Fonds sombres, voile sur les photos, fond de l’écran de fin' },
];

/** Les repères de la vidéo d'exemple. */
export const MOMENTS = [
  { id: 'hook', label: 'Accroche' },
  { id: 'top', label: 'Carte' },
  { id: 'end', label: 'Fin' },
] as const;

export const colorOf = (look: Look, key: ColorKey, defaultShade: string) => (key === 'shade' ? (look.shade ?? defaultShade) : look[key]);

const ORIGIN: Record<FontChoice['origin'], string> = { projet: 'dossier du projet', ajoutée: 'ajoutée', app: 'fournie avec l’app' };
const FONTS_SHOWN = 8;

export const sec = (ic: Parameters<typeof icon>[0], title: string, body: string, extra = '') =>
  `<section class="card identity-card"><header class="id-sec-h"><h3>${icon(ic, 15)} ${title}</h3>${extra}</header>${body}</section>`;

export const skeleton = (p: Project) => `
  <div class="page identity-page" style="--project:${esc(p.color)}">
    <header class="page-head">
      <div><p class="eyebrow">${esc(p.name)}</p><h1>Identité</h1>
        <p class="lead">La charte de tout ce que publie le projet : l’éditeur et Claude la suivent pour chaque visuel et chaque texte. Tout se règle ici à la main ; l’aperçu montre tes derniers posts avec elle, à chaque changement.</p></div>
      <div class="page-actions"><button data-ask="identity|${esc(p.id)}">${icon('sparkles', 15)} Proposer une charte avec Claude</button></div>
    </header>
    ${identityTabs(p, 'identity')}
    <section class="idb" id="identity-board">
      <div class="idb-head" id="identity-board-head"></div>
      <div class="idb-row">
        ${makesVideos(p.formats) ? `<figure class="idb-tile video"><div class="idb-box" style="--w:1080;--h:1920"><div class="stage-player" id="identity-player"></div><div class="stage-message" id="identity-message"></div></div>
          <figcaption><span>Vidéo</span><span class="idb-moments" id="identity-moments"></span></figcaption></figure>` : ''}
        <div class="idb-tiles" id="identity-tiles"></div>
      </div>
    </section>
    <div class="identity-form" id="identity-form"><p class="muted">Chargement…</p></div>
  </div>`;

export const momentsView = (playing: boolean, current: string | null) => `
  <button class="ghost icon-btn" data-identity-play title="${playing ? 'Pause' : 'Lecture'}">${icon(playing ? 'pause' : 'play', 12)}</button>
  ${MOMENTS.map((m) => `<button class="ghost ${current === m.id ? 'on' : ''}" data-moment="${m.id}">${esc(m.label)}</button>`).join('')}`;

/** Une grille de visuels de la médiathèque à choisir (les clips vidéo n'en font pas partie). */
export function mediaGrid(media: MediaItem[], attr: string, chosen: string[], none?: string) {
  if (!media.length && none === undefined) return '<p class="muted small-text">La médiathèque du projet est vide : dépose d’abord ton logo et tes visuels dans la Médiathèque.</p>';
  return `<div class="end-grid">
    ${none !== undefined ? `<button class="end-choice none ${chosen.length ? '' : 'on'}" ${attr}="">${esc(none)}</button>` : ''}
    ${media.map((x) => `<button class="end-choice ${chosen.includes(x.id) ? 'on' : ''}" ${attr}="${esc(x.id)}" title="${esc(x.description)}">${x.thumb ? `<img src="${fileUrl(x.thumb)}" alt="" loading="lazy" />` : esc(x.id)}</button>`).join('')}
  </div>`;
}

/** Les visuels d'abord pour cet usage : logos et éléments graphiques pour un logo, visuels utilisables sinon. */
export function mediaFor(p: Project, logoFirst: boolean) {
  const rank = (x: MediaItem) => (logoFirst ? (x.endCard || x.kind === 'asset' || x.kind === 'marketing' ? 0 : 1) : x.usable ? 0 : 1);
  return p.media.filter((x) => !x.video).sort((a, b) => rank(a) - rank(b));
}

function colorsCard(p: Project, look: Look, defaultShade: string, picker: Picker | null, undo: string | null, shadeDefault: string) {
  const rows = ROLES.map((r) => {
    const value = colorOf(look, r.key, defaultShade);
    const reset = r.key === 'shade' && look.shade ? `<button class="ghost icon-btn" data-shade-reset title="Revenir au fond d’origine">${icon('undo', 13)}</button>` : '';
    return `<div class="color-row">
      <input type="color" data-color="${r.key}" value="${esc(value)}" aria-label="${esc(r.label)}" />
      <div class="color-text"><strong>${esc(r.label)}</strong><span class="muted">${esc(r.use)}${r.key === 'shade' && !look.shade ? ` · ${shadeDefault}` : ''}</span></div>
      <input class="hex" data-hex="${r.key}" value="${esc(value)}" spellcheck="false" maxlength="7" />${reset}
    </div>`;
  }).join('');
  const extract = picker === 'palette'
    ? `<div class="id-pick"><p class="muted small-text">Choisis une image : l’app y prend cinq couleurs qui vont ensemble et les range par usage.</p>${mediaGrid(mediaFor(p, true), 'data-palette-from', [])}</div>`
    : '';
  const undone = undo ? `<p class="id-undo small-text">${icon('palette', 13)} Couleurs tirées de « ${esc(undo)} » <button class="ghost small" data-palette-undo>Annuler</button></p>` : '';
  return sec('palette', 'Couleurs', `${extract}${undone}
    <div class="palette">${ROLES.map((r) => `<span style="background:${esc(colorOf(look, r.key, defaultShade))}" title="${esc(r.label)}"></span>`).join('')}</div>${rows}`,
  `<button class="ghost small" data-pick="palette">${icon('image', 13)} ${picker === 'palette' ? 'Fermer' : 'Tirer les couleurs d’une image'}</button>`);
}

function fontsBlock(role: FontRole, title: string, sample: string, fonts: FontChoice[], current: string, family: (f: FontChoice) => string, all: boolean) {
  const chosen = fonts.find((f) => f.source === current);
  const rest = fonts.filter((f) => f !== chosen);
  const list = [...(chosen ? [chosen] : []), ...(all ? rest : rest.slice(0, FONTS_SHOWN - 1))];
  const more = rest.length - (FONTS_SHOWN - 1);
  return `<div class="font-block"><p class="font-role">${title}</p>
    <div class="font-grid">${list
      .map((f) => `<button class="font-card ${f.source === current ? 'on' : ''}" data-font="${role}|${esc(f.source)}" title="${esc(f.source)}">
        <span class="font-sample" style="font-family:'${family(f)}'">${esc(sample)}</span>
        <span class="muted small-text">${esc(f.label)} · ${ORIGIN[f.origin]}</span></button>`)
      .join('')}</div>
    ${!chosen ? `<p class="muted small-text">Police actuelle : <code>${esc(current)}</code></p>` : ''}
    <div class="row">${more > 0 ? `<button class="ghost small" data-fonts-all="${role}">${all ? 'Moins de polices' : more === 1 ? 'Voir l’autre police' : `Voir les ${more} autres`}</button>` : ''}
      <button class="ghost small" data-font-add="${role}">${icon('plus', 13)} Ajouter une police…</button></div>
  </div>`;
}

function endSlot(p: Project, slot: EndSlot, current: string | null, open: boolean, label: string, use: string) {
  const m = current ? p.media.find((x) => x.id === current) : null;
  const url = m?.thumb ? fileUrl(m.thumb) : null;
  return `<div class="end-slot">
      <span class="end-thumb ${slot}">${url ? `<img src="${url}" alt="" />` : '<span class="muted small-text">Aucun</span>'}</span>
      <div class="color-text"><strong>${label}</strong><span class="muted">${use}</span></div>
      <button class="small" data-pick="${slot}">${open ? 'Fermer' : current ? 'Changer' : 'Choisir'}</button>
    </div>${open ? mediaGrid(mediaFor(p, slot === 'icon'), 'data-end-pick', current ? [current] : [], 'Aucun') : ''}`;
}

/** Les places du logo qui ont un sens pour ce que publie le projet. */
function places(p: Project) {
  const slides = ['carousel', 'photo', 'text'].some((f) => p.formats.includes(f)) || !makesVideos(p.formats);
  return ([['fin', 'Dernière diapositive', slides], ['coin', 'Coin des diapositives et des images', slides], ['video', 'Écran de fin des vidéos', makesVideos(p.formats)]] as const).filter(([, , on]) => on);
}

function logoCard(p: Project, look: Look, c: Charter, defaultHandle: string, picker: Picker | null) {
  const chips = places(p)
    .map(([k, label]) => `<button class="chip-btn ${c.logoOn.includes(k) ? 'on' : ''}" data-logo-on="${k}">${c.logoOn.includes(k) ? icon('check', 12) : ''}${label}</button>`)
    .join('');
  return sec('star', 'Logo et signature', `
    ${endSlot(p, 'icon', look.icon, picker === 'icon', 'Logo', look.icon ? 'Un visuel de la médiathèque' : 'Sans logo, la dernière diapositive garde son titre seul')}
    <div class="id-field"><span class="font-role">Où il apparaît</span><div class="id-chips">${chips}</div></div>
    ${places(p).some(([k]) => k !== 'video') ? `<label class="id-field"><span class="font-role">Signature <span class="muted">· en bas de chaque diapositive ; vide : le compte du projet sur chaque réseau</span></span>
      <input data-charter-handle value="${esc(c.handle)}" placeholder="${esc(defaultHandle)}" spellcheck="false" /></label>` : ''}`);
}

function cardsTiles(look: Look, defaultShade: string) {
  const tile = (style: 'light' | 'dark', label: string) => {
    const css = style === 'dark'
      ? `background:${look.shade ?? defaultShade};border:1px solid ${look.gold};border-radius:5px;color:${look.parchment}`
      : `background:${look.parchment};border:3px solid ${look.gold};border-radius:12px;color:${look.ink}`;
    return `<button class="card-tile ${look.cardStyle === style ? 'on' : ''}" data-card-style="${style}">
      <span class="card-demo" style="${esc(css)}">Une carte, <b style="color:${esc(look.accent)}">en couleur</b></span>
      <span class="small-text">${label}</span></button>`;
  };
  return `<div class="card-tiles">${tile('light', 'Claires, coins arrondis')}${tile('dark', 'Sombres, coins nets')}</div>`;
}

function videoCard(p: Project, d: Identity, look: Look, c: Charter, picker: Picker | null) {
  const others = p.languages.length > 1
    ? '<p class="muted small-text">Dans la langue principale ; chaque autre langue a les siens dans <button class="link-btn" data-page="settings">Réglages du projet</button>.</p>'
    : '';
  return sec('clapper', 'Vidéo', `
    <div class="id-field"><span class="font-role">Cartes de texte</span>${cardsTiles(look, d.defaultShade)}</div>
    ${endSlot(p, 'backdrop', look.backdrop, picker === 'backdrop', 'Fond de l’écran de fin', look.backdrop ? 'Plein écran, sous un voile du fond sombre' : 'Sans fond : un dégradé de la couleur vive')}
    <label class="id-field"><span class="font-role">Titre de l’écran de fin <span class="muted">· vide : le nom du projet</span></span>
      <input data-charter="endTitle" value="${esc(c.endTitle)}" placeholder="${esc(p.name)}" /></label>
    <label class="id-field"><span class="font-role">Lignes sous le titre <span class="muted">· une par ligne, la première en grand</span></span>
      <textarea rows="2" data-charter="endLines" placeholder="Le lien est dans la bio">${esc(c.endLines.join('\n'))}</textarea></label>
    ${others}
    <div class="row"><button class="ghost small" data-page="voice">${icon('mic', 13)} Voix off</button><button class="ghost small" data-page="music">${icon('music', 13)} Musique</button></div>`,
  '<span class="muted small-text">Seulement dans les vidéos</span>');
}

export type FormState = { family: (f: FontChoice) => string; allFonts: Set<FontRole>; picker: Picker | null; undo: string | null };

/** La colonne de gauche : couleurs, polices (et taille des textes), fonds des visuels, logo et signature. */
export function leftColumn(p: Project, d: Identity, look: Look, c: Charter, o: FormState, slides: { sizes: string; backdrops: string }) {
  // Sans fond choisi, les vidéos prennent le violet nuit d'origine et les diapositives l'encre.
  return `${colorsCard(p, look, makesVideos(p.formats) ? d.defaultShade : look.ink, o.picker, o.undo, makesVideos(p.formats) ? 'celui d’origine' : 'l’encre')}
    ${sec('type', 'Polices', `
      ${fontsBlock('titleFont', 'Titres <span class="muted">· couvertures, titres des diapositives, écran de fin</span>', c.endTitle || p.name, d.fonts, look.titleFont, o.family, o.allFonts.has('titleFont'))}
      ${fontsBlock('font', 'Textes <span class="muted">· textes, cartes, accroches, légendes</span>', 'Ton accroche, avec un mot en couleur', d.fonts, look.font, o.family, o.allFonts.has('font'))}
      ${slides.sizes}`)}
    ${slides.backdrops}
    ${logoCard(p, look, c, d.defaultHandle, o.picker)}`;
}

export const videoColumn = (p: Project, d: Identity, look: Look, c: Charter, picker: Picker | null) => (makesVideos(p.formats) ? videoCard(p, d, look, c, picker) : '');
