import type { Detail, Post } from './atelierApi';
import { openVideoModel } from './atelierModel';
import { A, projectId } from './atelierState';
import { MODEL, pushUndo, saveStyle, styleId, styleOf } from './atelierStyle';
import { save } from './atelierEdit';
import type { Blueprint } from './blueprintApi';
import { esc } from './format';
import { icon } from './icons';
import { toast } from './state';
import { templateName } from './templates';

/**
 * Le modèle d'une vidéo, vu de son éditeur (Toute la vidéo › Modèle, docs/maquette/editeur) : comme un carrousel,
 * une vidéo suit un modèle (ses trois écrans et son montage). On en change, on ouvre le modèle pour le modifier,
 * on met les retouches de la vidéo dans le modèle, ou on fait de la vidéo un nouveau modèle.
 */

const loose = (m: Blueprint) => m.id.startsWith('style:');
const tplOf = (post: Post) => (typeof post.template === 'string' ? post.template : 'classique');
const retouched = (post: Post) => !!post.layout && Object.keys(post.layout).length > 0;

/** Le modèle que la vidéo suit : même montage et mêmes écrans (un style hors modèle : mêmes écrans). */
export function followed(d: Detail): Blueprint | null {
  const post = d.post;
  const cat = A.styles;
  if (!post || !cat) return null;
  const sid = styleId(post, cat);
  if (!sid) return null;
  const models = d.models ?? [];
  return models.find((m) => !loose(m) && m.style === sid && (m.montage ?? 'classique') === tplOf(post)) ?? models.find((m) => loose(m) && m.style === sid) ?? null;
}

export function modelSection(d: Detail, advised: string[], naming: boolean): string {
  const post = d.post!;
  const cat = A.styles;
  if (!cat) return '<p class="muted small-text">Chargement des modèles…</p>';
  const m = followed(d);
  const sid = styleId(post, cat);
  const touched = retouched(post);
  const state = m
    ? `Elle suit le modèle « ${esc(m.name)} »${touched ? ', retouché pour cette vidéo' : ''}. Tu retouches ici sans changer le modèle.`
    : sid
    ? `Hors modèle : le montage ${esc(templateName(tplOf(post)))} et les écrans de « ${esc(styleOf(post, cat).name)} »${touched ? ', retouchés pour cette vidéo' : ''}.`
    : `Les écrans de son montage ${esc(templateName(tplOf(post)))} : ses textes ne se déplacent pas. Choisis un modèle, ou retouche-les à la main.`;
  const chips = (d.models ?? [])
    .map((x) => {
      const tip = `${x.when ?? ''}${x.montage ? ` · montage ${templateName(x.montage)}` : ''}`;
      const star = x.montage && advised.includes(x.montage) ? `<i title="Conseillé pour ce pilier par la stratégie de contenu">${icon('sparkles', 11)}</i>` : '';
      return `<button class="vs-chip ${m?.id === x.id ? 'on' : ''}" data-vf-model="${esc(x.id)}" title="${esc(tip)}">${esc(x.name)}${star}${x.by === 'app' ? '' : ' <small>projet</small>'}${cat.default && x.style === cat.default ? ' <small>par défaut</small>' : ''}</button>`;
    })
    .join('');
  const origin = `<button class="vs-chip ${sid ? '' : 'on'}" data-vs-style="${MODEL}" title="Les textes du montage, sans écrans à déplacer">Écrans du montage</button>`;
  const actions = !sid
    ? `<button class="small primary" data-vs-act="start">${icon('hand', 13)} Retoucher à la main</button>`
    : `${m && !loose(m) ? `<button class="ghost small" data-vf-edit="${esc(m.id)}">${icon('filePen', 13)} Modifier le modèle</button>` : ''}
       ${touched && m ? `<button class="ghost small" data-vf-into="${esc(m.id)}">Mettre dans « ${esc(m.name)} »</button>` : ''}
       ${touched ? `<button class="ghost small" data-vs-act="revert">Revenir au modèle</button>` : ''}
       <button class="ghost small" data-vs-act="name">${icon('plus', 13)} Enregistrer comme modèle…</button>`;
  const form = naming
    ? `<form class="vs-name" data-vs-name><input name="name" placeholder="Nom du modèle (« Énigme »…)" maxlength="60" autofocus /><button class="primary small">Enregistrer</button><button type="button" class="ghost small" data-vs-act="name-cancel">Annuler</button></form>`
    : '';
  const montage = d.preview?.montage?.name ? `<p class="muted small-text">Montage du projet : « ${esc(d.preview.montage.name)} » (dossier montages/ du projet). L’aperçu et la vidéo montée l’utilisent tous deux.</p>` : '';
  return `<div class="vs-chips">${chips}${origin}</div>
    <p class="muted small-text">${state}</p>${montage}
    <div class="row vs-actions">${actions}</div>${form}`;
}

/** La vidéo prend le modèle : ses écrans et son montage (un style hors modèle : ses écrans seuls) ; ⌘Z pour revenir. */
function apply(m: Blueprint) {
  const post = A.detail?.post;
  if (!post) return;
  pushUndo(post);
  A.el = null;
  void save((p) => {
    p.style = m.style ?? undefined;
    if (m.montage) p.template = m.montage;
    delete p.layout;
  }, `Modèle « ${m.name} »`).then(() => toast(`La vidéo prend le modèle « ${m.name} ». ⌘Z pour revenir.`));
}

export function onFollowClick(t: HTMLElement): boolean {
  const data = (sel: string) => t.closest<HTMLElement>(`[${sel}]`)?.getAttribute(sel) ?? null;
  const pick = data('data-vf-model');
  if (pick) {
    const m = A.detail?.models?.find((x) => x.id === pick);
    if (m) apply(m);
    return true;
  }
  const edit = data('data-vf-edit');
  if (edit) {
    void openVideoModel(projectId(), edit).catch((e) => toast(String(e), 'error'));
    return true;
  }
  const into = data('data-vf-into');
  if (into) {
    void saveStyle('', into);
    return true;
  }
  return false;
}
