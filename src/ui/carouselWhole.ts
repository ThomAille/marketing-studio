import type { CarouselDetail, SlideDesign } from './carouselApi';
import { C } from './carouselState';
import { edSec, scopeHead, type Crumb } from './editorScope';
import { esc, secs } from './format';
import { icon, type IconName } from './icons';
import { MAX_SCREENS, isStory, unitOf } from './storyView';
import { modelRow, modelSec, modelWhole, typeOf } from './carouselModel';
import { repeatLabel } from './blueprintApi';

/**
 * Le niveau « tout le contenu » de l'éditeur des carrousels et des stories (docs/maquette/editeur) : les
 * diapositives dans l'ordre, ce qui vaut pour toutes (charte dans Identité, animation, export). Un clic sur une
 * diapositive, ici, sur l'image ou dans la pellicule, revient à elle seule.
 */

export const wholeName = (d: CarouselDetail) => (d.editing ? `Modèle ${d.model?.name ?? ''}` : isStory(d) ? 'Story' : d.format === 'image' ? 'Post image' : 'Carrousel');
export const wholeIcon = (d: CarouselDetail): IconName => (d.editing ? 'layers' : isStory(d) ? 'phone' : d.format === 'image' ? 'image' : 'carousel');
const units = (d: CarouselDetail) => (isStory(d) ? 'écrans' : 'diapositives');
/** « la diapositive 2 », « l'écran 3 », « l'image ». */
export const unitLabel = (d: CarouselDetail, i = C.slide) => (d.format === 'image' && d.design.slides.length <= 1 ? 'l’image' : isStory(d) ? `l’écran ${i + 1}` : `la diapositive ${i + 1}`);

/** Le nom de la mise en page d'une diapositive : celle d'où vient une diapositive libre, sinon « Libre ». */
export const layoutName = (d: CarouselDetail, s: SlideDesign | undefined) =>
  s?.elements ? (d.templates.find((t) => t.id === s.layout)?.name ?? 'Libre') : ((d.layouts.find((l) => l.id === s?.layout) ?? d.layouts[1])?.label ?? '');

/** Le premier pas du chemin : le contenu entier (cliquable, sauf pour un post image d'une seule image). */
export const wholeCrumb = (d: CarouselDetail): Crumb => ({
  label: wholeName(d),
  icon: wholeIcon(d),
  attr: d.format === 'image' && d.design.slides.length <= 1 ? undefined : 'data-cs-scope="whole"',
});

/** Le deuxième pas : la diapositive affichée ; cliquable depuis un calque (`attr`). */
export const unitCrumb = (d: CarouselDetail, attr?: string): Crumb | null =>
  d.format === 'image' && d.design.slides.length <= 1 ? null : { label: `${unitOf(d)} ${C.slide + 1}`, attr };

export function wholeView(d: CarouselDetail) {
  const n = d.design.slides.length;
  const k = 40 / d.width;
  const rows = d.slides
    .map((html, i) => {
      const s = d.design.slides[i];
      const t = d.durations[i];
      const warn = d.problems.filter((x) => x.slide === i).map((x) => `<small class="warn">${icon('alert', 11)} ${esc(x.text)}</small>`).join('');
      return `<button type="button" class="ed-srow ${i === C.slide ? 'on' : ''}" data-cs-go="${i}" data-cs-scope="slide">
        <span class="cs-mini" style="width:${Math.round(d.width * k)}px;height:${Math.round(d.height * k)}px"><span class="cs-scale" style="transform:scale(${k})">${html}</span></span>
        <span class="ed-srow-t"><b>${unitOf(d)} ${i + 1}</b><small>${rowName(d, s, i)}${t != null ? ` · animée, ${secs(t)}` : ''}${s?.sticker ? ' · sticker' : ''}</small>${warn}</span></button>`;
    })
    .join('');
  const full = isStory(d) && n >= MAX_SCREENS;
  const fixed = d.design.slides.filter((s) => !s.elements).length;
  const moving = d.durations.filter((t) => t != null).length;
  const off = C.exporting || !n ? 'disabled' : '';
  const story = isStory(d);
  const title = d.editing
    ? `Tout le modèle <span class="muted">· ${n} type${n > 1 ? 's' : ''}</span>`
    : story ? `Toute la story <span class="muted">· ${n} écran${n > 1 ? 's' : ''}</span>` : `Tout le carrousel <span class="muted">· ${n} diapositive${n > 1 ? 's' : ''}</span>`;
  const head = scopeHead('whole', [wholeCrumb(d)], wholeIcon(d), title,
    d.editing
      ? `Ce que tu règles ici vaut pour chaque contenu fait avec « ${esc(d.model?.name ?? '')} ». Chaque ${story ? 'écran' : 'diapositive'} ici est un type : clique-le pour le régler seul.`
      : story
      ? 'Ce que tu règles ici vaut pour tous les écrans. Clique un écran (ici, sur l’image ou dans la pellicule) pour le régler seul.'
      : 'Ce que tu règles ici vaut pour toutes les diapositives. Clique une diapositive (ici, sur l’image ou dans la pellicule) pour la régler seule.');
  const exports = `${story ? '' : `<button class="small" data-cs-export="pdf" ${off}>${icon('download', 13)} PDF (LinkedIn)</button>`}
    <button class="small" data-cs-export="png" ${off}>${icon('download', 13)} ${moving ? 'Images et vidéos' : 'Les images'}${story ? ' (sans les stickers)' : ''}</button>
    <button class="small" data-cs-export="mp4" ${off}>${icon('play', 13)} Une vidéo (Reel, TikTok)</button>`;
  return `<div class="ed-top">${head}</div><div class="side-body">
    ${modelSec(d)}
    ${edSec(d.editing ? (story ? 'Écrans du modèle' : 'Diapositives du modèle') : story ? 'Écrans' : 'Diapositives', `<div class="ed-srows">${rows || `<p class="muted small-text">Pas encore ${story ? 'd’écran' : 'de diapositive'}.</p>`}</div>
      <div class="row">${full ? '' : `<button class="small" data-cs-add>${icon('plus', 13)} Ajouter ${story ? 'un écran' : 'une diapositive'}</button>`}</div>
      <p class="muted small-text">Glisse une vignette sous l’image pour changer l’ordre.</p>`)}
    ${fixed ? edSec('Mise en page fixe', `<p class="muted small-text">${fixed > 1 ? `${fixed} ${units(d)} ont une mise en page fixe` : `${story ? 'Un écran a' : 'Une diapositive a'} une mise en page fixe`} : rends-les libres pour déplacer chaque texte et chaque image à la souris.</p>
      <div class="row"><button class="small" data-fr-makefree="all">${icon('layers', 13)} Tout rendre libre</button></div>`) : ''}
    ${edSec('Couleurs, polices et tailles', '<p class="muted small-text">Elles valent pour tous les contenus du projet et se règlent dans <button class="link-btn" data-page="identity" data-identity-fam="slides">Identité</button>. Ici, chaque calque peut s’en écarter.</p>')}
    ${edSec('Animation', `<p class="muted small-text">${moving ? `${moving} ${story ? 'écran' : 'diapositive'}${moving > 1 ? 's' : ''} sur ${n} ${moving > 1 ? (story ? 'sont animés' : 'sont animées') : story ? 'est animé' : 'est animée'} : ${story ? 'chacun part' : 'chacune part'} en courte vidéo à l’export.` : 'Aucune animation : tout part en images. Une diapositive s’anime depuis son panneau.'}</p>`)}
    ${d.editing ? modelWhole(d) : edSec('Télécharger', `<div class="row">${exports}</div>`)}
  </div>`;
}

/** Sous le numéro d'une diapositive : son type dans le modèle (retouchée, libre), sinon sa mise en page. */
function rowName(d: CarouselDetail, s: SlideDesign | undefined, i: number) {
  if (d.editing) return s?.part ? `${esc(s.part.name)} · ${s.part.min === s.part.max ? `${s.part.min} fois` : `${esc(repeatLabel(s.part))} fois`}` : 'Nouveau type, à nommer';
  return modelRow(d, i) ?? esc(layoutName(d, s));
}

/** L'en-tête du niveau « une diapositive » (un écran, l'image d'un post image). */
export function unitHead(d: CarouselDetail, s?: SlideDesign) {
  const single = d.format === 'image' && d.design.slides.length <= 1;
  const crumbs = [wholeCrumb(d), unitCrumb(d)].filter((c): c is Crumb => !!c);
  const kind = d.editing ? (s?.part?.name ?? 'Nouveau type') : s ? (typeOf(d)?.t.name ?? layoutName(d, s)) : '';
  const name = s ? ` <span class="muted">· ${esc(kind)}</span>` : '';
  const title = single ? `L’image${name}` : `${unitOf(d)} ${C.slide + 1}${name}`;
  const says = single
    ? 'Ce que tu règles ici change l’image du post. Clique un calque sur l’image pour le régler seul.'
    : `Ne touche que ${unitLabel(d)}. Clique un calque sur l’image pour le régler seul.`;
  return scopeHead('unit', crumbs, 'layout', title, says);
}

/** Le pied du niveau « une diapositive » : la déplacer, la dupliquer, la supprimer. */
export function unitFoot(d: CarouselDetail) {
  const n = d.design.slides.length;
  if (d.format === 'image' && n <= 1) return '';
  const full = d.format === 'image' || (isStory(d) && n >= MAX_SCREENS);
  return `<footer class="ed-foot"><span class="muted small-text">Place</span>
    <button class="icon-btn" data-cs-move="-1" ${C.slide > 0 ? '' : 'disabled'} title="Avancer d’une place" aria-label="Avancer d’une place">${icon('left', 14)}</button>
    <button class="icon-btn" data-cs-move="1" ${C.slide < n - 1 ? '' : 'disabled'} title="Reculer d’une place" aria-label="Reculer d’une place">${icon('right', 14)}</button>
    ${full ? '' : `<button class="small" data-cs-dup>${icon('duplicate', 13)} Dupliquer</button>`}
    <button class="icon-btn danger" data-cs-delete title="Supprimer ${unitLabel(d)}" aria-label="Supprimer ${unitLabel(d)}">${icon('trash', 14)}</button></footer>`;
}
