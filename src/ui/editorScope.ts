import { esc } from './format';
import { icon, type IconName } from './icons';

/**
 * Le haut du panneau des éditeurs (carrousel, image, story, vidéo, post texte), comme dans docs/maquette/editeur :
 * deux modes (Édition, Publication), puis ce que tu touches, à trois niveaux jamais mélangés : le contenu entier,
 * une diapositive (un écran, une scène), un calque. Le chemin ramène à chaque niveau ; la couleur du niveau est
 * celle de son cadre sur l'image (blanc pour la diapositive, bleu pour le calque).
 */

export type ScopeKind = 'whole' | 'unit' | 'layer';
/** Une étape du chemin ; `attr` la rend cliquable (« data-cs-scope="whole" »). */
export type Crumb = { label: string; icon?: IconName; attr?: string };

export function scopeHead(kind: ScopeKind, crumbs: Crumb[], ic: IconName, title: string, says: string, opts: { aside?: string; close?: string } = {}) {
  const path = crumbs
    .map((c) => {
      const inner = `${c.icon ? icon(c.icon, 12) : ''}${esc(c.label)}`;
      return c.attr ? `<button type="button" ${c.attr}>${inner}</button>` : `<span>${inner}</span>`;
    })
    .join(icon('right', 11));
  return `<header class="ed-scope s-${kind}"><nav class="ed-crumbs" aria-label="Ce que tu règles">${path}</nav>
    <div class="ed-scope-row"><span class="ed-scope-ic">${icon(ic, 15)}</span><h3>${title}</h3>${opts.aside ?? ''}${opts.close ?? ''}</div>
    <p class="ed-scope-says">${says}</p></header>`;
}

/** Le bouton qui remonte d'un niveau (Échap fait pareil). */
export const scopeClose = (attr: string, title: string) => `<button type="button" class="ghost icon-btn" ${attr} title="${esc(title)} (Échap)" aria-label="${esc(title)}">${icon('x', 14)}</button>`;

/** Édition (ce qui se voit) ou Publication (ce qui part avec : où, quand, légende…). */
export const editModes = (pub: boolean, attr: string, edit: string, post: string) => `<div class="pseg ed-modes" role="tablist" aria-label="Panneau">
    <button type="button" role="tab" aria-selected="${!pub}" class="${pub ? '' : 'on'}" ${attr}="${edit}">${icon('sliders', 13)} Édition</button>
    <button type="button" role="tab" aria-selected="${pub}" class="${pub ? 'on' : ''}" ${attr}="${post}">${icon('send', 13)} Publication</button></div>`;

/** Le haut d'une feuille posée sur le panneau (médiathèque, mises en page) : revenir, et pour quoi on choisit. */
export const sheetHead = (back: string, label: string, target: string, extra = '') => `<div class="ed-sheet-h"><button type="button" class="ghost small" ${back}>${icon('left', 14)} Retour</button><span class="bar-spacer"></span>${extra}</div>
  <div class="ed-sheet-for"><span class="muted">${esc(label)}</span><b>${esc(target)}</b></div>`;

/** Une section du panneau, sous un titre simple. */
export const edSec = (title: string, body: string, aside = '') => `<section class="ed-sec"><header><h4>${title}</h4>${aside}</header>${body}</section>`;

/** L'en-tête de la Publication : tout y vaut pour le contenu entier. */
export const pubHead = (crumb: Crumb, what: string) =>
  scopeHead('whole', [crumb, { label: 'Publication' }], 'send', `Ce qui part avec ${what}`, 'Où, quand, la légende : tout ici vaut pour le contenu entier, sur chacun de ses réseaux.');
