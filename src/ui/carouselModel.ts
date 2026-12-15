import type { Choice, FieldInfo, Following, SlideType } from './blueprintApi';
import { FORMAT_NAME, repeatLabel } from './blueprintApi';
import type { CarouselDetail, Element, SlideDesign, Template } from './carouselApi';
import { C } from './carouselState';
import { elLabel } from './carouselFree';
import { edSec, sheetHead } from './editorScope';
import { esc } from './format';
import { icon } from './icons';
import { isStory, unitOf } from './storyView';

/**
 * Ce que l'éditeur des carrousels, posts image et stories dit du modèle d'un contenu (docs/maquette/editeur) : le
 * contenu entier montre son modèle (le changer, le modifier, en faire un nouveau) ; une diapositive dit de quel
 * type elle est et si on l'a retouchée ; un calque, s'il est un champ du modèle ou fixe. Dans le brouillon où l'on
 * retouche un modèle (`d.editing`), les mêmes niveaux règlent le modèle : ses types, ses champs.
 * Les clics et saisies sont dans carouselModelEvents.ts.
 */

/** Les rôles qu'un contenu remplit : un calque qui en a un est un champ du modèle. */
export const FIELD_ROLES = ['title', 'text', 'kicker', 'number', 'note', 'image', 'illustration'];
export const isField = (e: Element) => !!e.role && FIELD_ROLES.includes(e.role);

const story = (d: CarouselDetail) => isStory(d);
const kindU = (d: CarouselDetail) => (story(d) ? 'Type d’écran' : 'Type de diapositive');
const theU = (d: CarouselDetail) => (story(d) ? 'l’écran' : 'la diapositive');
const thisU = (d: CarouselDetail) => (story(d) ? 'cet écran' : 'cette diapositive');
const units = (d: CarouselDetail) => (story(d) ? 'écrans' : 'diapositives');
const byName = (by: string) => (by === 'app' ? 'de départ' : by === 'claude' ? 'par Iris' : 'par toi');

/** Le type d'une diapositive dans le modèle du contenu (null : ajoutée à la main, hors modèle). */
export function typeOf(d: CarouselDetail, i = C.slide): { m: Following; t: SlideType; n: number } | null {
  const m = d.model;
  const n = m?.slideTypes[i];
  if (!m || n == null || !m.types?.[n]) return null;
  return { m, t: m.types[n], n };
}

/** La mise en page que dessine un type. */
export const layoutOfType = (d: CarouselDetail, t: SlideType): Template | undefined => d.templates.find((x) => x.id === t.layout);

/** Le champ du modèle qu'un calque remplit, s'il en remplit un. */
export function fieldOf(d: CarouselDetail, id: string, i = C.slide): FieldInfo | null {
  const ty = typeOf(d, i);
  return ty ? (d.model?.fields[ty.n]?.find((f) => f.id === id) ?? null) : null;
}

/** Sous le nom d'une diapositive, dans la liste du contenu entier : son type, retouchée, ou libre. */
export function modelRow(d: CarouselDetail, i: number): string | null {
  if (!d.model) return null;
  const ty = typeOf(d, i);
  if (!ty) return '<span class="bp-free">Libre · hors modèle</span>';
  return `${esc(ty.t.name)}${d.model.touched[i]?.length ? ' · <span class="bp-warn">retouchée</span>' : ''}`;
}

/** Une ligne d'état : quelles diapositives suivent le modèle, lesquelles sont libres ou retouchées. */
function status(d: CarouselDetail, m: Following) {
  const n = d.design.slides.length;
  const free = m.slideTypes.map((t, i) => (t == null ? i + 1 : 0)).filter(Boolean);
  const touched = m.touched.map((t, i) => (t.length ? i + 1 : 0)).filter(Boolean);
  const list = (xs: number[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} et ${xs[xs.length - 1]}` : `${xs[0]}`);
  if (!n) return 'Pas encore de diapositive.';
  if (free.length === n) return `Aucune ${story(d) ? 'n’est' : 'diapositive n’est'} d’un type du modèle : elles sont toutes libres.`;
  const base = free.length ? `${unitOf(d)}${free.length > 1 ? 's' : ''} ${list(free)} : ${free.length > 1 ? 'libres' : 'libre'}, hors modèle ; les autres le suivent.` : `${n > 1 ? `Les ${n} ${units(d)} suivent` : 'Elle suit'} ce modèle.`;
  return `${base}${touched.length ? ` Retouchée${touched.length > 1 ? 's' : ''} : ${list(touched)}.` : ''}`;
}

function typeChips(m: Following) {
  return `<span class="bp-chips">${(m.types ?? []).map((t) => `<span class="chip">${esc(t.name)}${t.max > 1 || t.min !== t.max ? ` <small>×${esc(repeatLabel(t))}</small>` : ''}</span>`).join('')}</span>`;
}

/** Le niveau « tout le contenu » : son modèle. */
export function modelSec(d: CarouselDetail) {
  if (d.editing) return '';
  const m = d.model;
  const link = '<button class="link-btn small-text" data-page="identity" data-identity-fam="slides">Identité › Modèles</button>';
  if (!m) {
    const n = d.models.length;
    return edSec('Modèle', `<p class="muted small-text">Ce contenu ne suit pas de modèle.${n ? ` ${n} modèle${n > 1 ? 's' : ''} pour ce format : un clic en applique un, tes textes et tes images passent dans ses champs.` : ''}</p>
      <div class="row">${n ? `<button class="small" data-cs-tab="models">${icon('layers', 13)} Choisir un modèle…</button>` : ''}<button class="ghost small" data-cs-tab="save-model">${icon('plus', 13)} Enregistrer comme modèle…</button></div>`, link);
  }
  return edSec('Modèle', `<div class="bp-card"><span class="bp-card-ic">${icon('layers', 18)}</span><span class="bp-card-b"><b>${esc(m.name)}</b>
      <small class="muted">${FORMAT_NAME[m.format]} · ${byName(m.by)}</small>${typeChips(m)}</span></div>
    <p class="muted small-text">${status(d, m)} Tu retouches ici sans changer le modèle.</p>
    <div class="row"><button class="small" data-cs-tab="models">${icon('layers', 13)} Changer de modèle…</button><button class="ghost small" data-bp-edit="${esc(m.id)}">${icon('filePen', 13)} Modifier le modèle</button></div>
    <div class="row"><button class="ghost small" data-cs-tab="save-model">${icon('plus', 13)} Enregistrer comme modèle…</button></div>`, link);
}

/** Le niveau « une diapositive » d'un contenu qui suit un modèle : son type. Null : pas de modèle (la mise en page s'affiche). */
export function typeSec(d: CarouselDetail, s: SlideDesign): string | null {
  if (d.editing) return partSec(d, s);
  const m = d.model;
  if (!m) return null;
  const ty = typeOf(d);
  const foot = story(d) ? '' : `<label class="fr-chk"><input type="checkbox" data-fr-check="slide.foot" ${s.foot !== false ? 'checked' : ''}> Pied de page (le compte et « Glisse »)</label>`;
  if (!ty) {
    const name = d.templates.find((t) => t.id === s.layout)?.name ?? 'Libre';
    return edSec(kindU(d), `<div class="cs-row fr-curlay"><span class="grow"><b>Libre</b><small class="muted"> · ${esc(name)} · ajoutée à la main, hors du modèle ${esc(m.name)}</small></span><button class="small" data-cs-tab="layouts">${icon('layout', 13)} Changer…</button></div>
      <form class="cs-row" data-bp-addtype><input name="name" placeholder="Nom du type (« Rappel »)" maxlength="40" aria-label="Nom du nouveau type"><button class="ghost small" type="submit" ${C.bpBusy ? 'disabled' : ''}>${icon('plus', 13)} Ajouter au modèle comme type</button></form>${foot}`);
  }
  const touched = m.touched[C.slide] ?? [];
  const list = s.elements ?? [];
  const names = touched.map((id) => {
    const e = list.find((x) => x.id === id);
    return e ? elLabel(d, e) : 'un calque retiré';
  });
  const say = touched.length
    ? `<p class="bp-warn-p small-text">${icon('alert', 12)} Retouchée ici : ${esc([...new Set(names)].join(', '))}. Les autres « ${esc(ty.t.name)} » suivent le modèle.</p>
      <div class="row"><button class="small" data-bp-back="slide">Revenir au modèle</button><button class="ghost small" data-bp-take ${C.bpBusy ? 'disabled' : ''}>Mettre dans le modèle</button></div>`
    : `<p class="muted small-text">Ce que tu changes ici ne touche que ${thisU(d)} : le modèle ne bouge pas.</p>`;
  return edSec(kindU(d), `<div class="cs-row fr-curlay"><span class="grow"><b>${esc(ty.t.name)}</b><small class="muted"> · du modèle ${esc(m.name)} · ${ty.t.min === ty.t.max ? `${ty.t.min} fois` : `se répète ${esc(repeatLabel(ty.t))} fois`}</small></span><button class="small" data-cs-tab="layouts">${icon('layout', 13)} Changer…</button></div>
    ${say}
    <div class="row"><button class="ghost small" data-bp-edit="${esc(m.id)}" data-bp-type="${ty.n}">${icon('filePen', 13)} Modifier « ${esc(ty.t.name)} » dans le modèle</button></div>${foot}`);
}

/** Sous l'en-tête d'un calque d'un contenu : champ du modèle, fixe, ou ajouté à la main. */
export function fieldLine(d: CarouselDetail, e: Element) {
  if (d.editing) return fieldSec(d, e);
  const ty = typeOf(d);
  if (!d.model || !ty) return '';
  const te = layoutOfType(d, ty.t)?.elements.find((x) => x.id === e.id);
  const open = `<button class="link-btn" data-bp-edit="${esc(d.model.id)}" data-bp-type="${ty.n}">dans le modèle</button>`;
  if (!te) return `<div class="bp-line">${icon('hand', 12)} <span>Ajouté à la main · hors modèle.</span></div>`;
  if (!isField(te)) return `<div class="bp-line x">${icon('lock', 12)} <span>Fixe : le même sur chaque contenu du modèle. Le changer ${open} ; ici, il ne change que sur ${thisU(d)}.</span></div>`;
  const f = fieldOf(d, e.id);
  const touched = (d.model.touched[C.slide] ?? []).includes(e.id);
  return `<div class="bp-line f">${icon('type', 12)} <span>Champ « ${esc(f?.name ?? elLabel(d, e))} » du modèle ${esc(d.model.name)}${f?.max ? ` · ${f.max} mots au plus` : ''}.
    ${touched ? 'Style retouché ici · <button class="link-btn" data-bp-back="layer">revenir au modèle</button>' : `Son style se règle ${open}, ou ici pour ce contenu seulement.`}</span></div>`;
}

// ---------------------------------------------------------------- feuilles

/** « Changer de modèle » : le contenu dans chaque modèle de son format. */
export function modelsSheet(d: CarouselDetail) {
  const what = story(d) ? 'toute la story' : d.format === 'image' ? 'le post image' : 'tout le carrousel';
  const k = 0.1;
  const trial = (c: Choice) => {
    const t = C.trials?.list.find((x) => x.id === c.id);
    const shots = t
      ? t.slides.map((html) => `<span class="cs-mini" style="width:${Math.round(d.width * k)}px;height:${Math.round(d.height * k)}px"><span class="cs-scale" style="transform:scale(${k})">${html}</span></span>`).join('')
      : '<span class="fr-tpl-wait"></span>';
    const lost = t?.dropped.length ? `<small class="bp-warn">Sans place : ${esc(t.dropped.join(', '))}</small>` : '';
    return `<button class="bp-trial ${d.model?.id === c.id ? 'on' : ''}" data-bp-apply="${esc(c.id)}" ${C.bpBusy ? 'disabled' : ''} title="${esc(c.when)}">
      <span class="bp-shots">${shots}</span><b>${esc(c.name)}</b><small class="muted">${byName(c.by)} · ${esc(c.types.join(' · '))}${t ? ` · ${t.count} ${units(d)}` : ''}</small>${lost}</button>`;
  };
  return `<div class="side-body ed-sheet">${sheetHead('data-cs-tab="slide"', 'Modèle pour', what, '<button class="ghost small" data-page="identity" data-identity-fam="slides">Tous les modèles</button>')}
    <p class="muted small-text">Chaque aperçu montre ton contenu dans ce modèle. Un clic l’applique : tes textes et tes images passent dans ses champs, une diapositive par type ; ⌘Z revient en arrière.</p>
    <div class="bp-trials">${d.models.map(trial).join('') || '<p class="muted small-text">Pas encore de modèle pour ce format.</p>'}</div></div>`;
}

/** Les suites de diapositives de même mise en page : chacune deviendra un type du modèle. */
function groups(d: CarouselDetail) {
  const out: { name: string; from: number; to: number }[] = [];
  d.design.slides.forEach((s, i) => {
    const last = out[out.length - 1];
    if (last && d.design.slides[last.from].layout === s.layout) last.to = i;
    else out.push({ name: d.templates.find((t) => t.id === s.layout)?.name ?? `${unitOf(d)} ${i + 1}`, from: i, to: i });
  });
  return out;
}

/** « Enregistrer comme modèle » : un nouveau modèle fait de ce contenu, ou son modèle mis à jour. */
export function saveModelSheet(d: CarouselDetail) {
  const g = groups(d);
  const u = unitOf(d).toLowerCase();
  const rows = g.map((x) => `<div class="bp-urow"><b>${esc(x.name)}</b><span class="muted grow">${x.from === x.to ? `${u} ${x.from + 1}` : `${u}s ${x.from + 1} à ${x.to + 1}, se répète`}</span></div>`).join('');
  const own = d.model && d.model.by !== 'app' ? d.model : null;
  return `<div class="side-body ed-sheet">${sheetHead('data-cs-tab="slide"', 'Enregistrer comme modèle', d.title)}
    <form data-bp-fromcontent>
      <label class="id-field"><span class="font-role">Nom du modèle</span><input name="name" value="${esc(d.model ? `${d.model.name} (variante)` : d.title)}" maxlength="60" required></label>
      <label class="id-field"><span class="font-role">Quand t’en servir <span class="muted">· Iris le lit pour proposer un modèle</span></span><textarea name="when" rows="2" placeholder="Une énigme en trois temps : la question, un témoin par diapositive, le verdict."></textarea></label>
      ${edSec(`Ses types de ${story(d) ? 'écran' : 'diapositive'}`, `<div class="bp-urows">${rows || '<p class="muted small-text">Ajoute d’abord une diapositive.</p>'}</div>
        <p class="muted small-text">Les ${units(d)} qui se suivent avec la même mise en page deviennent un seul type qui se répète. Les titres, textes et images deviennent des champs, remplis par chaque contenu ; le logo, les formes et les textes sans rôle restent fixes. Tout se reprend dans le modèle.</p>`, '<span class="muted small-text">trouvés par l’app</span>')}
      <div class="row"><button class="primary small" type="submit" ${C.bpBusy || !g.length ? 'disabled' : ''}>${icon('check', 14)} Créer le modèle</button>
        ${own ? `<button class="ghost small" type="button" data-bp-replace="${esc(own.id)}" ${C.bpBusy ? 'disabled' : ''}>Remplacer « ${esc(own.name)} »</button>` : ''}</div>
      <p class="muted small-text">Ce contenu suivra ensuite le modèle ; il ne change pas.</p>
    </form></div>`;
}

// ---------------------------------------------------------------- édition d'un modèle

/** Le haut de l'éditeur quand il retouche un modèle. */
export function modelBar(d: CarouselDetail) {
  const name = d.model?.name ?? '';
  return `<button class="ghost small" data-bp-close title="Fermer le modèle sans enregistrer">${icon('left', 15)} Identité</button>
    <span class="chip bp-chip">${icon('layers', 12)} Modèle</span>
    <input class="ed-title" data-bp-set="name" value="${esc(name)}" aria-label="Nom du modèle" maxlength="60" />
    <span class="chip fmt-chip">${esc(FORMAT_NAME[(d.model?.format ?? 'carousel') as keyof typeof FORMAT_NAME])} · ${esc(d.design.ratio)}</span>
    <span class="bar-spacer"></span>
    <button class="ghost icon-btn" data-cs-undo title="Annuler (⌘Z)" ${C.undo.length ? '' : 'disabled'}>${icon('back', 15)}</button>
    <button class="ghost icon-btn" data-cs-redo title="Rétablir (⇧⌘Z)" ${C.redo.length ? '' : 'disabled'}>${icon('redo', 15)}</button>
    <button class="primary small" data-cs-tab="bp-save">${icon('check', 14)} Enregistrer le modèle</button>`;
}

/** Le niveau « tout le modèle ». */
export function modelWhole(d: CarouselDetail) {
  const m = d.model;
  if (!d.editing || !m) return '';
  return `${edSec('Quand Iris le choisit', `<textarea data-bp-set="when" rows="3" placeholder="Une énigme en trois temps : la question, un témoin par diapositive, le verdict.">${esc(m.when ?? '')}</textarea>
      <label class="id-field"><span class="font-role">Pilier <span class="muted">· facultatif</span></span><input data-bp-set="pillar" value="${esc(m.pillar ?? '')}" maxlength="60" placeholder="Énigme"></label>
      <p class="muted small-text">Iris lit ce texte pour proposer un modèle à un nouveau contenu. Elle propose ; c’est toi qui valides.</p>`)}
    ${edSec('Identité', `<p class="muted small-text">Le modèle ne retient que des rôles (« Couleur vive », « Titres ») : il suit l’identité ${m.format === 'video' ? 'des vidéos' : 'des carrousels, images et stories'}. <button class="link-btn" data-page="identity" data-identity-fam="${m.format === 'video' ? 'video' : 'slides'}">Identité</button></p>`)}`;
}

/** Le niveau « un type » : son nom, combien de fois il revient. */
function partSec(d: CarouselDetail, s: SlideDesign) {
  const p = s.part;
  const one = !p || (p.min === 1 && p.max === 1);
  const image = d.format === 'image';
  const body = !p
    ? `<p class="muted small-text">${unitOf(d)} ajoutée : nomme son type, elle deviendra un type du modèle à l’enregistrement.</p><input data-bp-part="name" placeholder="Nom du type (« Rappel »)" maxlength="40">`
    : `<label class="id-field"><span class="font-role">Nom</span><input data-bp-part="name" value="${esc(p.name)}" maxlength="40"></label>
      ${image ? '' : `<div class="fr-prow"><span class="fr-plabel">Combien</span><div class="fr-seg"><button class="${one ? 'on' : ''}" data-bp-repeat="1">Une fois</button><button class="${one ? '' : 'on'}" data-bp-repeat="n">Plusieurs fois</button></div></div>
      ${one ? '' : `<div class="fr-prow"><span class="fr-plabel">De … à</span><div><input type="number" class="bp-num" data-bp-part="min" min="0" max="20" value="${p.min}"> à <input type="number" class="bp-num" data-bp-part="max" min="1" max="20" value="${p.max}"></div></div>`}`}`;
  const layout = `<div class="cs-row fr-curlay"><span class="grow">Mise en page : <b>${esc(d.templates.find((t) => t.id === s.layout)?.name ?? 'Libre')}</b></span><button class="small" data-cs-tab="layouts">${icon('layout', 13)} Changer…</button></div>`;
  return edSec(kindU(d), `${body}${layout}<p class="muted small-text">${image ? 'Un post image n’a qu’une image.' : `Un nouveau contenu suit l’ordre des types ; un type qui se répète donne autant de ${units(d)} qu’il faut.`} Ce que tu changes ici vaut pour ${theU(d)} « ${esc(p?.name ?? '')} » de chaque nouveau contenu.</p>`);
}

/** Le niveau « un calque » d'un modèle : champ (son nom, sa limite, la consigne pour Iris) ou fixe. */
function fieldSec(d: CarouselDetail, e: Element) {
  const field = isField(e);
  const canSwitch = e.type === 'text' || e.type === 'image';
  const sw = canSwitch ? `<div class="fr-prow"><span class="fr-plabel">Ce calque est</span><div class="fr-seg"><button class="${field ? 'on' : ''}" data-bp-kind="field">Un champ</button><button class="${field ? '' : 'on'}" data-bp-kind="fixed">Fixe</button></div></div>` : '';
  if (!field) return edSec('Dans le modèle', `${sw}<p class="muted small-text">Fixe : le même sur chaque contenu fait avec ce modèle${e.type === 'text' ? ' (son texte aussi)' : ''}.</p>`);
  const f = e.field ?? {};
  return edSec('Champ du modèle', `${sw}
    <label class="id-field"><span class="font-role">Nom du champ</span><input data-bp-field="name" value="${esc(f.name ?? '')}" placeholder="${esc(elLabel(d, e))}" maxlength="40"></label>
    ${e.type === 'text' ? `<div class="fr-prow"><span class="fr-plabel">Au plus</span><div><input type="number" class="bp-num" data-bp-field="max" min="1" max="500" value="${f.max ?? ''}" placeholder="—"> mots</div></div>` : ''}
    <label class="id-field"><span class="font-role">Consigne pour Iris <span class="muted">· facultative</span></span><textarea data-bp-field="hint" rows="2" maxlength="240" placeholder="${e.type === 'image' ? 'Ce que l’image doit montrer : un portrait serré, à la bougie…' : 'Ce que ce champ doit dire : le nom du témoin, sans article…'}">${esc(f.hint ?? '')}</textarea></label>
    <p class="muted small-text">Chaque contenu y met ${e.type === 'image' ? 'son image' : 'son texte'} ; le texte d’ici sert d’exemple dans les aperçus.</p>`);
}

/** « Enregistrer le modèle » : pour les nouveaux contenus seulement, ou aussi pour les brouillons qui le suivent. */
export function saveSheet(d: CarouselDetail) {
  const m = d.model;
  return `<div class="side-body ed-sheet">${sheetHead('data-cs-tab="slide"', 'Enregistrer', `le modèle « ${m?.name ?? ''} »`)}
    <p class="muted small-text">À quoi s’appliquent tes changements ?</p>
    <label class="bp-opt"><input type="radio" name="bp-apply" value="new" ${C.bpDrafts ? '' : 'checked'} data-bp-drafts="0"><span><b>Aux nouveaux contenus</b><small class="muted">Ceux que tu crées, et ceux qu’Iris te propose, à partir de maintenant.</small></span></label>
    <label class="bp-opt"><input type="radio" name="bp-apply" value="drafts" ${C.bpDrafts ? 'checked' : ''} data-bp-drafts="1"><span><b>Aussi aux brouillons qui le suivent</b><small class="muted">Leurs textes, leurs images et leurs retouches restent : seules les ${units(d)} qu’ils n’ont pas retouchées prennent la nouvelle mise en page.</small></span></label>
    <p class="muted small-text">Les contenus validés ou publiés ne changent jamais.</p>
    <div class="row"><button class="primary small" data-bp-save ${C.bpBusy ? 'disabled' : ''}>${icon('check', 14)} Enregistrer</button><button class="ghost small" data-bp-saveas ${C.bpBusy ? 'disabled' : ''}>En faire un nouveau modèle</button></div></div>`;
}
