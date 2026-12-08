import type { Project } from './api';
import { esc, fileUrl } from './format';
import { icon } from './icons';
import { mediaFor, mediaGrid, sec, type Charter, type Picker } from './identityView';

/** Les deux sections de la charte qui guident Claude et Codex : le style des visuels et le ton. */

const NEW = '<span class="id-new">Nouveau</span>';

export function styleCard(p: Project, c: Charter, picker: Picker | null) {
  const refs = c.style.refs
    .map((id) => {
      const m = p.media.find((x) => x.id === id);
      return `<span class="id-ref" title="${esc(m?.description ?? id)}">${m?.thumb ? `<img src="${fileUrl(m.thumb)}" alt="" />` : `<span class="muted small-text">${esc(id)}</span>`}
        <button class="id-ref-x" data-ref-remove="${esc(id)}" title="Retirer">${icon('x', 11)}</button></span>`;
    })
    .join('');
  const empty = c.style.refs.length ? '' : '<p class="id-warn small-text">Choisis 3 à 6 images qui ressemblent au projet : c’est ce qui guide le mieux Claude et Codex.</p>';
  return sec('image', `Style des visuels ${NEW}`, `
    <p class="muted small-text">Claude choisit les visuels des posts dans ce style. Quand Codex dessine une image, ces images lui servent de références si tu n’en choisis pas d’autres.</p>
    <div class="id-refs">${refs}<button class="id-ref add" data-pick="refs">${icon(picker === 'refs' ? 'check' : 'plus', 15)}<span>${picker === 'refs' ? 'Terminé' : 'Depuis la médiathèque'}</span></button></div>
    ${picker === 'refs' ? mediaGrid(mediaFor(p, false), 'data-ref-toggle', c.style.refs) : empty}
    <label class="id-field"><span class="font-role">Ce qui ressemble au projet</span>
      <textarea rows="3" data-charter="style.text" placeholder="Illustrations aux couleurs chaudes, photos des produits en situation, lumière douce…">${esc(c.style.text)}</textarea></label>
    <label class="id-field"><span class="font-role">À éviter</span>
      <input data-charter="style.avoid" value="${esc(c.style.avoid)}" placeholder="Images génériques d’IA, fonds blancs de catalogue…" /></label>`);
}

const seg = (attr: string, value: string, label: string, on: boolean) => `<button class="id-seg ${on ? 'on' : ''}" ${attr}="${value}">${label}</button>`;

function words(list: string[], key: 'words' | 'avoid', placeholder: string) {
  return `<div class="id-chips">${list
    .map((w, i) => `<span class="id-word ${key === 'avoid' ? 'no' : ''}">${esc(w)}<button data-word-remove="${key}|${i}" title="Retirer">${icon('x', 10)}</button></span>`)
    .join('')}<input class="id-word-in" data-word-add="${key}" placeholder="${esc(placeholder)}" /></div>`;
}

export function toneCard(c: Charter) {
  const r = c.rules;
  return sec('message', `Ton ${NEW}`, `
    <label class="id-field"><span class="font-role">Comment le projet parle</span>
      <textarea rows="3" data-charter="tone" placeholder="Complice et concret, phrases courtes, jamais de fausse promesse…">${esc(c.tone)}</textarea></label>
    <div class="id-tone">
      <span class="font-role">On s’adresse</span>
      <div class="id-segs">${seg('data-address', 'tu', 'En « tu »', r.address === 'tu')}${seg('data-address', 'vous', 'En « vous »', r.address === 'vous')}${seg('data-address', '', 'Au choix', !r.address)}</div>
      <span class="font-role">Emojis</span>
      <div class="id-segs">${(['Aucun', 'Un ou deux', 'Volontiers'] as const).map((l, i) => seg('data-emojis', String(i), l, r.emojis === i)).join('')}${seg('data-emojis', '', 'Au choix', r.emojis === undefined || r.emojis === null)}</div>
      <span class="font-role">Nos mots</span>${words(r.words, 'words', 'Ajouter un mot…')}
      <span class="font-role">À ne jamais écrire</span>${words(r.avoid, 'avoid', 'Ajouter…')}
      <span class="font-role">Hashtags</span><input data-charter="hashtags" value="${esc(c.hashtags.join(' '))}" placeholder="#projet #thème" spellcheck="false" />
    </div>
    <p class="muted small-text">Claude écrit chaque légende, chaque post et chaque texte de diapositive ou de vidéo avec ce ton. Les hashtags vont sur chaque post.</p>`);
}
