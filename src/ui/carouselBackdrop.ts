import type { Project } from './api';
import type { CarouselDetail, SlideDesign } from './carouselApi';
import { C } from './carouselState';
import { esc, fileUrl } from './format';
import { icon } from './icons';

/**
 * Le fond d'une diapositive dans l'éditeur : une couleur du projet (avec un effet), un des fonds du projet
 * (page Identité), une photo de la médiathèque, ou l'image de la diapositive en plein cadre ; sur une image,
 * le voile qui garde le texte lisible. Le moteur fait le rendu (carousel/backdrop.rs).
 */

const COLOR_LABEL: Record<string, string> = { clair: 'Clair', sombre: 'Sombre', vive: 'Couleur vive', accent: 'Mise en avant' };

/** La diapositive a-t-elle une image en fond (pour régler le voile) ou une couleur (pour l'effet) ? */
function backKind(d: CarouselDetail, s: SlideDesign): 'image' | 'color' {
  // Une diapositive libre porte ses images en éléments (chacune son voile) : son fond est une couleur, un fond ou une photo.
  const picture = !s.elements && !!d.pictures[C.slide];
  const bg = s.background ?? '';
  if (picture && (['plein-cadre', 'photo'].includes(s.layout) || bg === 'image' || (s.layout === 'couverture' && !bg))) return 'image';
  if (bg.startsWith('photo:')) return 'image';
  const fond = bg.startsWith('fond:') ? bg.slice(5) : !bg ? d.defaultBackdrop : null;
  return fond && d.backdrops.find((b) => b.id === fond)?.image ? 'image' : 'color';
}

/** La vignette d'un fond du projet (une diapositive vide de 1080 × 1350 réduite). */
const swatch = (d: CarouselDetail, id: string, html: string, name: string, on: boolean) =>
  `<button class="cs-bk ${on ? 'on' : ''}" data-cs-bg="fond:${esc(id)}" title="${esc(name)}${d.defaultBackdrop === id ? ' · fond par défaut' : ''}">
    <span class="cs-bk-thumb"><span class="cs-bk-scale">${html}</span></span>${d.defaultBackdrop === id ? `<span class="cs-bk-star">${icon('star', 9)}</span>` : ''}</button>`;

function photoRow(p: Project, s: SlideDesign) {
  const bg = s.background ?? '';
  const ref = bg.startsWith('photo:') ? bg.slice(6) : null;
  const m = ref ? p.media.find((x) => x.id === ref) : null;
  const thumb = ref ? `<span class="cs-imgthumb">${m?.thumb ? `<img src="${fileUrl(m.thumb)}" alt="" />` : icon('image', 16)}</span>` : '';
  return `<div class="cs-row wrap">${thumb}<button class="small ${ref ? 'on' : ''}" data-cs-pick="fond">${icon('image', 13)} ${ref ? 'Changer la photo de fond' : 'Une photo en fond…'}</button>${ref && s.elements ? `<button class="small" data-cs-crop="slide" title="Glisser et grossir la photo sous les textes">${icon('crop', 13)} Recadrer</button>` : ''}${ref ? '<button class="ghost small" data-cs-bg="">Retirer</button>' : ''}</div>`;
}

function effectRow(d: CarouselDetail, s: SlideDesign) {
  const bg = s.background ?? '';
  // Un fond du projet a son propre effet, réglé dans Identité.
  if (bg.startsWith('fond:') || (!bg && d.defaultBackdrop)) return '';
  const e = s.effect ?? '';
  return `<div class="cs-row wrap"><span class="cs-sub">Effet</span>${[['', 'Uni'], ...d.effects]
    .map(([id, label]) => `<button class="small ${e === id ? 'on' : ''}" data-cs-effect="${id}">${esc(label)}</button>`)
    .join('')}</div>`;
}

function veilRow(s: SlideDesign) {
  const v = s.veil ?? null;
  return `<div class="cs-row"><span class="cs-sub">Voile</span><span class="muted small-text">clair</span>
    <input type="range" min="-85" max="85" step="5" value="${Math.round((v ?? 0) * 100)}" data-cs-veil aria-label="Voile sur l’image" /><span class="muted small-text">sombre</span>
    <button class="small ${v === null ? 'on' : ''}" data-cs-veil-auto title="Le plus léger qui rend le texte lisible">Auto</button></div>`;
}

/** Le groupe « Fond » du panneau de la diapositive. */
export function backdropBox(p: Project, d: CarouselDetail, s: SlideDesign) {
  const bg = s.background ?? '';
  const own = d.backdrops.map((b) => swatch(d, b.id, b.html, b.name, bg === `fond:${b.id}`)).join('');
  const auto = d.defaultBackdrop ? `Le fond par défaut du projet (${d.backdrops.find((b) => b.id === d.defaultBackdrop)?.name ?? ''})` : 'Celui de la mise en page';
  return `<div class="cs-group"><span class="cs-label">Fond</span>
    <div class="cs-row"><button class="cs-swatch auto ${bg ? '' : 'on'}" data-cs-bg="" title="${esc(auto)}">A</button>${d.backgrounds
      .map(([name, c]) => `<button class="cs-swatch ${bg === name ? 'on' : ''}" style="--c:${esc(c)}" data-cs-bg="${esc(name)}" title="${esc(COLOR_LABEL[name] ?? name)}"></button>`)
      .join('')}${s.elements ? '' : `<button class="small ${bg === 'image' ? 'on' : ''}" data-cs-bg="image" ${s.image ? '' : 'disabled title="Choisis d’abord une image"'}>${icon('image', 13)} Son image</button>`}</div>
    ${own ? `<div class="cs-bks">${own}</div>` : ''}
    ${photoRow(p, s)}
    ${backKind(d, s) === 'image' ? veilRow(s) : effectRow(d, s)}
    <p class="muted small-text">${own ? 'Les fonds du projet' : 'Tes fonds (photos, fonds composés, couleurs avec effet)'} se règlent dans <button class="link-btn" data-page="identity" data-identity-fam="slides">Identité</button>.</p>
  </div>`;
}
