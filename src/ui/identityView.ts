import type { MediaItem, Project } from './api';
import type { Preview } from './atelierApi';
import { esc, fileUrl } from './format';
import { icon } from './icons';
import { identityTabs } from './shell';

/** La page Identité visuelle en HTML : couleurs, polices, cartes de texte, écran de fin, et l'aperçu. */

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
export type FontChoice = { source: string; label: string; origin: 'projet' | 'ajoutée' | 'app'; path: string };
export type Identity = {
  look: Look;
  defaultShade: string;
  endTitle: string;
  endLines: string[];
  fonts: FontChoice[];
  preview: Preview | null;
  previewError: string | null;
};
export type ColorKey = 'gold' | 'accent' | 'ink' | 'parchment' | 'shade';
export type FontRole = 'font' | 'titleFont';
export type EndSlot = 'icon' | 'backdrop';

export const ROLES: { key: ColorKey; label: string; use: string }[] = [
  { key: 'gold', label: 'Couleur vive', use: 'Mots en couleur de l’accroche, bordure des cartes et du logo, lignes de l’écran de fin' },
  { key: 'accent', label: 'Mise en avant', use: 'Mots en couleur dans les cartes de texte' },
  { key: 'ink', label: 'Encre', use: 'Contour des titres, texte des cartes claires' },
  { key: 'parchment', label: 'Papier', use: 'Fond des cartes claires, texte des cartes sombres, titre de l’écran de fin' },
  { key: 'shade', label: 'Fond sombre', use: 'Voile derrière l’accroche, fond des images et de l’écran de fin' },
];

/** Les repères de l'aperçu : un moment de chaque partie de la vidéo d'exemple. */
export const MOMENTS = [
  { id: 'hook', label: 'Accroche' },
  { id: 'top', label: 'Carte haut' },
  { id: 'bottom', label: 'Carte bas' },
  { id: 'end', label: 'Fin' },
] as const;

export const colorOf = (look: Look, key: ColorKey, defaultShade: string) => (key === 'shade' ? (look.shade ?? defaultShade) : look[key]);

const ORIGIN: Record<FontChoice['origin'], string> = { projet: 'dossier du projet', ajoutée: 'ajoutée', app: 'fournie avec l’app' };
const FONTS_SHOWN = 8;

export const skeleton = (p: Project) => `
  <div class="page identity-page" style="--project:${esc(p.color)}">
    <header class="page-head">
      <div><p class="eyebrow">${esc(p.name)}</p><h1>Identité</h1>
        <p class="lead">Les couleurs, les polices et l’écran de fin de toutes les vidéos du projet, que reprennent aussi ses carrousels, images et stories. L’aperçu se met à jour à chaque changement ; les vidéos déjà prêtes du calendrier seront refaites avec la nouvelle identité.</p></div>
      <div class="page-actions"><button data-ask="identity|${esc(p.id)}">${icon('sparkles', 15)} Proposer une identité avec Claude</button></div>
    </header>
    ${identityTabs(p, 'identity')}
    <div class="identity-cols">
      <div class="identity-form" id="identity-form"><p class="muted">Chargement…</p></div>
      <aside class="identity-preview">
        <div class="identity-stage"><div class="identity-frame" id="identity-frame"><div class="stage-player" id="identity-player"></div><div class="stage-message" id="identity-message"></div></div></div>
        <div class="identity-moments" id="identity-moments"></div>
        <p class="muted small-text">Une vidéo d’exemple avec tes visuels et des textes de démonstration.</p>
      </aside>
    </div>
  </div>`;

export const momentsView = (playing: boolean, current: string | null) => `
  <button class="icon-btn play-btn" data-identity-play title="${playing ? 'Pause' : 'Lecture'}">${icon(playing ? 'pause' : 'play', 15)}</button>
  ${MOMENTS.map((m) => `<button class="small ${current === m.id ? 'on' : ''}" data-moment="${m.id}">${esc(m.label)}</button>`).join('')}`;

function colorsCard(look: Look, defaultShade: string) {
  const rows = ROLES.map((r) => {
    const value = colorOf(look, r.key, defaultShade);
    const reset = r.key === 'shade' && look.shade
      ? `<button class="ghost icon-btn" data-shade-reset title="Revenir au fond d’origine">${icon('undo', 13)}</button>`
      : '';
    return `<div class="color-row">
      <input type="color" data-color="${r.key}" value="${esc(value)}" aria-label="${esc(r.label)}" />
      <div class="color-text"><strong>${esc(r.label)}</strong><span class="muted">${esc(r.use)}${r.key === 'shade' && !look.shade ? ' · celui d’origine' : ''}</span></div>
      <input class="hex" data-hex="${r.key}" value="${esc(value)}" spellcheck="false" maxlength="7" />${reset}
    </div>`;
  }).join('');
  return `<section class="card identity-card"><h3>${icon('palette', 15)} Couleurs</h3>
    <div class="palette">${ROLES.map((r) => `<span style="background:${esc(colorOf(look, r.key, defaultShade))}" title="${esc(r.label)}"></span>`).join('')}</div>
    ${rows}</section>`;
}

function fontsBlock(role: FontRole, title: string, sample: string, fonts: FontChoice[], current: string, family: (f: FontChoice) => string, all: boolean) {
  const chosen = fonts.find((f) => f.source === current);
  const rest = fonts.filter((f) => f !== chosen);
  const list = [...(chosen ? [chosen] : []), ...(all ? rest : rest.slice(0, FONTS_SHOWN - 1))];
  const more = rest.length - (FONTS_SHOWN - 1);
  return `<div class="font-block"><p class="font-role">${esc(title)}</p>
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

function cardsCard(look: Look, defaultShade: string) {
  const tile = (style: 'light' | 'dark', label: string) => {
    const dark = style === 'dark';
    const css = dark
      ? `background:${look.shade ?? defaultShade};border:1px solid ${look.gold};border-radius:5px;color:${look.parchment}`
      : `background:${look.parchment};border:3px solid ${look.gold};border-radius:12px;color:${look.ink}`;
    return `<button class="card-tile ${look.cardStyle === style ? 'on' : ''}" data-card-style="${style}">
      <span class="card-demo" style="${esc(css)}">Une carte, <b style="color:${esc(look.accent)}">en couleur</b></span>
      <span class="small-text">${label}</span></button>`;
  };
  return `<section class="card identity-card"><h3>${icon('message', 15)} Cartes de texte</h3>
    <div class="card-tiles">${tile('light', 'Claires, coins arrondis')}${tile('dark', 'Sombres, coins nets')}</div></section>`;
}

function endSlot(p: Project, slot: EndSlot, current: string | null, open: boolean) {
  const m = current ? p.media.find((x) => x.id === current) : null;
  const url = m ? fileUrl(m.thumb) : null;
  const [label, use] = slot === 'icon' ? ['Logo', 'Au centre, avec un contour couleur vive'] : ['Fond', 'Plein écran, sous un voile du fond sombre'];
  // Logos et éléments graphiques d'abord pour le logo ; les visuels utilisables d'abord pour le fond.
  const rank = (x: MediaItem) => (slot === 'icon' ? (x.kind === 'asset' || x.kind === 'marketing' ? 0 : 1) : x.usable ? 0 : 1);
  const media = p.media.filter((x) => !x.video).sort((a, b) => rank(a) - rank(b));
  const grid = open
    ? `<div class="end-grid">
        <button class="end-choice none ${current ? '' : 'on'}" data-end-pick="${slot}|">Aucun</button>
        ${media.map((x) => `<button class="end-choice ${x.id === current ? 'on' : ''}" data-end-pick="${slot}|${esc(x.id)}" title="${esc(x.description)}">${x.thumb ? `<img src="${fileUrl(x.thumb)}" alt="" loading="lazy" />` : esc(x.id)}</button>`).join('')}
      </div>`
    : '';
  return `<div class="end-slot">
      <span class="end-thumb ${slot}">${url ? `<img src="${url}" alt="" />` : '<span class="muted small-text">Aucun</span>'}</span>
      <div class="color-text"><strong>${label}</strong><span class="muted">${use}${slot === 'backdrop' && !current ? ' · sans fond : un dégradé de la couleur vive' : ''}</span></div>
      <button class="small" data-end-open="${slot}">${open ? 'Fermer' : 'Changer'}</button>
    </div>${grid}`;
}

export function formView(p: Project, d: Identity, look: Look, o: { family: (f: FontChoice) => string; allFonts: Set<FontRole>; endOpen: EndSlot | null }) {
  const lines = [d.endTitle, ...d.endLines].filter(Boolean).map((x) => `« ${esc(x)} »`).join(' · ');
  return `
    ${colorsCard(look, d.defaultShade)}
    <section class="card identity-card"><h3>${icon('type', 15)} Polices</h3>
      ${fontsBlock('font', 'Textes : accroche, cartes, lignes de l’écran de fin', 'Ton accroche', d.fonts, look.font, o.family, o.allFonts.has('font'))}
      ${fontsBlock('titleFont', 'Titre de l’écran de fin', d.endTitle || p.name, d.fonts, look.titleFont, o.family, o.allFonts.has('titleFont'))}
    </section>
    ${cardsCard(look, d.defaultShade)}
    <section class="card identity-card"><h3>${icon('clapper', 15)} Écran de fin</h3>
      ${endSlot(p, 'icon', look.icon, o.endOpen === 'icon')}
      ${endSlot(p, 'backdrop', look.backdrop, o.endOpen === 'backdrop')}
      <p class="muted small-text">Textes : ${lines || 'aucun'}. Ils changent avec chaque langue : <button class="link-btn" data-page="settings">Réglages du projet</button>.</p>
    </section>`;
}
