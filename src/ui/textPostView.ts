import type { Draft, Project } from './api';
import { chatHandle, sideHandle } from './columns';
import { edBar, item, validateMenu, whenAt, whenOption } from './editorBar';
import { esc, fileUrl, shortDay } from './format';
import { formatMenu } from './formatSwitch';
import { waitingPicks } from './media';
import { icon } from './icons';
import { cleanTitle, postStep, whenOf } from './lexicon';
import { COMPOSE, netName } from './posts';
import { initials } from './shell';

/** Les morceaux de l'éditeur d'un post texte : la barre, l'aperçu et ses vérifications, le panneau de droite. */

/** Longueur maximale d'un post, par réseau. */
export const MAX: Record<string, number> = { linkedin: 3000, x: 280, threads: 500, bluesky: 300, instagram: 2200, facebook: 63206 };
/** Réseaux où part un post texte (comme le moteur, creation::TEXT_NETWORKS). */
export const TEXT_NETWORKS = ['linkedin', 'x', 'threads', 'bluesky', 'facebook'];

type Check = { ok: boolean; label: string; text: string };
/** L'image d'un post texte, telle que le brouillon la désigne, et son fichier s'il existe. */
type Pic = { image: string | null; imageSrc: string | null };

/** Les images que LinkedIn reçoit par son API (comme le moteur, linkedin::IMAGE_TYPES). */
const LINKEDIN_IMAGES = ['jpg', 'jpeg', 'png', 'gif'];
const extOf = (path: string) => path.split('.').pop()?.toLowerCase() ?? '';

/** Ce que l'app vérifie avant publication : règles du réseau, puis celles de la fiche (LinkedIn), puis l'image. */
export function checks(channel: string, text: string, pic: Pic = { image: null, imageSrc: null }): Check[] {
  const max = MAX[channel];
  const n = [...text].length;
  const out: Check[] = [];
  if (max) out.push({ ok: n <= max, label: 'Longueur', text: `${n.toLocaleString('fr-FR')} caractères sur ${max.toLocaleString('fr-FR')} possibles` });
  out.push({ ok: !/\*\*|^#+ |^\s*[-*] \[/m.test(text), label: 'Texte brut', text: `${netName(channel)} n’affiche pas le Markdown` });
  if (channel === 'linkedin') {
    const hook = text.split('\n').filter((l) => l.trim()).slice(0, 2).join('\n');
    out.push({ ok: [...hook].length <= 210, label: 'Accroche', text: 'les 2 premières lignes tiennent avant « voir plus » (environ 210 caractères)' });
    out.push({ ok: !/https?:\/\//.test(text), label: 'Lien', text: 'aucun lien dans le post : il va dans le premier commentaire' });
    out.push({ ok: /\?\s*$/.test(text.trim()), label: 'Question', text: 'le post finit par une vraie question' });
  }
  if (pic.image && !pic.imageSrc) out.push({ ok: false, label: 'Image', text: `introuvable dans la médiathèque (${pic.image}) : choisis-en une autre ou retire-la` });
  else if (pic.imageSrc && channel === 'linkedin' && !LINKEDIN_IMAGES.includes(extOf(pic.imageSrc)))
    out.push({ ok: false, label: 'Image', text: `LinkedIn n’accepte que JPG, PNG ou GIF (celle-ci est en .${extOf(pic.imageSrc)})` });
  return out;
}

/** Sous l'aperçu : combien de points à revoir (le détail est dans l'onglet Publication). */
export const checksHint = (list: Check[]) => {
  const ko = list.filter((c) => !c.ok).length;
  return ko ? `<button class="link-btn checks-hint" data-tp-tab="pub">${icon('alert', 13)} ${ko} point${ko > 1 ? 's' : ''} à revoir avant publication</button>` : '';
};

/** Aperçu approché d'un post texte : ce qui est au-dessus de « voir plus » est ce que tout le monde lit. */
export function preview(p: Project, d: Draft, text: string, more: boolean) {
  const long = [...text].length > 210;
  const shown = long && !more ? `${[...text].slice(0, 210).join('').trimEnd()}…` : text;
  return `<article class="li-card">
      <div class="li-head"><span class="li-avatar" style="--project:${esc(p.color)}">${esc(initials(p.name))}</span>
        <span><strong>${esc(p.name)}</strong><span class="muted">${esc(d.localDate ? `${shortDay(d.localDate)} ${d.localTime ?? ''}` : 'Pas encore d’heure')} · visible par tous</span></span></div>
      <div class="li-text">${text.trim() ? esc(shown) : '<span class="muted">Le texte du post s’écrit ici : demande-le à Claude, ou écris-le à droite.</span>'}${long ? ` <button class="link-btn" data-tp-more>${more ? 'voir moins' : 'voir plus'}</button>` : ''}</div>
      ${previewImage(d)}
      <div class="li-actions"><span>J’aime</span><span>Commenter</span><span>Republier</span><span>Envoyer</span></div>
    </article>
    <p class="hint">Aperçu approché de ${esc(netName(d.channel))} : ce qui est au-dessus de « voir plus » est ce que tout le monde lit.</p>`;
}

/** L'image sous le texte, comme sur le réseau ; sans image, de quoi en ajouter une. */
function previewImage(d: Draft) {
  if (d.imageSrc) return `<img class="li-image" src="${fileUrl(d.imageSrc)}" alt="" />`;
  if (d.image) return `<button class="li-image-add missing" data-tp-pick>${icon('alert', 14)} Image introuvable : en choisir une autre</button>`;
  return d.status === 'done' ? '' : `<button class="li-image-add" data-tp-pick>${icon('image', 14)} Ajouter une image</button>`;
}

/** Squelette posé une fois par post ouvert : le chat y reste monté. */
export const textWork = (p: Project) => `
  <div class="atelier-work tp-work" style="--project:${esc(p.color)}">
    <div class="atelier-bar" id="tp-bar"></div>
    <div class="atelier-cols">
      <section class="atelier-chat" id="atelier-chat" aria-label="Conversation du post"><div id="atelier-chat-note"></div></section>
      ${chatHandle}
      <section class="atelier-stage tp-stage" id="tp-preview" aria-label="Aperçu du post"></section>
      ${sideHandle}
      <aside class="atelier-side" id="tp-side" aria-label="Texte et publication"></aside>
    </div>
  </div>`;

export function textBar(_p: Project, d: Draft, confirmRemove: boolean) {
  const k = esc(`${d.gameId}|${d.id}`);
  const empty = !d.body.trim();
  const step = postStep(d);
  const more = `${item(`data-post="copy|${k}" ${empty ? 'disabled' : ''}`, 'copy', 'Copier le texte')}
    ${COMPOSE[d.channel] ? item(`data-post="open|${k}"`, 'external', `Ouvrir ${netName(d.channel)}`) : ''}
    ${d.imageSrc ? item(`data-post="photo|${k}"`, 'image', 'Montrer l’image dans le Finder') : ''}
    ${d.status === 'ready' && (!d.auto || d.error) ? item('data-tp-done', 'check', 'C’est publié') : ''}<div class="ed-sep"></div>
    ${item('data-tp-remove', 'trash', confirmRemove ? 'Vraiment à la corbeille ?' : 'Supprimer', 'danger')}`;
  const options = d.slot ? whenOption(`data-post="validate|${k}"`, d.planned ? 'Au prochain créneau libre' : 'À l’heure choisie', whenOf(d)) : '';
  const validate =
    d.status === 'done' ? ''
    : d.status === 'ready' ? `<button class="small" data-post="undo|${k}">Repasser en brouillon</button>`
    : validateMenu(`${options}${whenAt('data-tp-validate-at', d.slot && !d.planned ? `${d.localDate}T${d.localTime ?? '12:00'}` : '')}`, empty);
  return edBar({
    back: 'data-tp-back',
    titleAttr: 'data-tp-set="title"',
    title: cleanTitle(d.title, d.format),
    format: 'text',
    formatMenu: formatMenu(d),
    nets: [d.channel],
    step,
    stepDetail: step === 'programme' || step === 'publie' ? whenOf(d) : '',
    more,
    openMenu: confirmRemove ? 'more' : undefined,
    validate,
  });
}

/** L'onglet Texte : le post tel qu'il partira, et son image. */
export function textTab(p: Project, d: Draft, text: string, picking: boolean, filter: string) {
  const max = MAX[d.channel];
  const n = [...text].length;
  return `<div class="side-body">
    <label>Texte du post ${max ? `<span class="counter ${n > max ? 'over' : ''}">${n}/${max}</span>` : ''}
      <textarea data-tp-text rows="14" placeholder="Le texte du post, tel qu’il partira" ${d.status === 'done' ? 'readonly' : ''}>${esc(text)}</textarea></label>
    <p class="muted small-text">Texte brut : ${esc(netName(d.channel))} n’affiche pas le Markdown. Tes retouches s’enregistrent toutes seules ; Claude relit le fichier avant de le changer.</p>
    ${imageGroup(p, d, picking, filter)}
  </div>`;
}

/** L'image du post, facultative : un visuel de la médiathèque, ou un fichier importé. */
function imageGroup(p: Project, d: Draft, picking: boolean, filter: string) {
  const done = d.status === 'done';
  const current = d.image
    ? `<div class="cs-imgrow"><span class="cs-imgthumb">${d.imageSrc ? `<img src="${fileUrl(d.imageSrc)}" alt="" />` : icon('alert', 18)}</span>
        <span class="cs-imgacts">${done ? '' : `<button class="small" data-tp-pick>${picking ? 'Fermer' : 'Changer'}</button><button class="ghost small" data-tp-noimage>Retirer</button>`}</span></div>`
    : done ? '<p class="muted small-text">Pas d’image.</p>'
    : `<div class="cs-row"><button class="small" data-tp-pick>${icon('image', 13)} ${picking ? 'Fermer' : 'Ajouter une image'}</button></div>`;
  const how = d.channel === 'linkedin' ? 'Elle part avec le post.' : `Sur ${esc(netName(d.channel))}, tu la joins en publiant.`;
  return `<div class="pub-group tp-image"><span class="new-label">Image · facultative</span>${current}
    ${!done && picking ? picker(p, d, filter) : ''}
    <p class="muted small-text">Sous le texte, comme sur le réseau. ${how} Pour une image travaillée (titre, couleurs), passe le post en format Image.</p></div>`;
}

/** Les visuels de la médiathèque du projet, filtrés par leur description. */
export function pickItems(p: Project, d: Draft, filter: string) {
  const q = filter.trim().toLowerCase();
  const items = p.media.filter((m) => !m.video && m.thumb && (!q || m.id.includes(q) || m.description.toLowerCase().includes(q)));
  // Les images de Codex et les fichiers ajoutés se choisissent avant même l'analyse de Claude.
  const fresh = waitingPicks(p.id, 'data-tp-use', d.image, filter);
  const known = items
    .map(
      (m) => `<button class="pick ${d.image === m.id || d.image === m.file ? 'on' : ''}" data-tp-use="${esc(m.id)}" title="${esc(m.description || m.id)}">
        <span class="atelier-thumb cs-pick-thumb"><img src="${fileUrl(m.thumb!)}" alt="" loading="lazy" /></span><span class="pick-text">${esc(m.description || m.id)}</span></button>`,
    )
    .join('');
  if (fresh) return `${fresh}${known ? `<p class="pick-label">Médiathèque</p>${known}` : ''}`;
  return known || `<p class="muted">${q ? 'Aucun visuel ne correspond.' : 'Pas encore de visuel : importe un fichier.'}</p>`;
}

const picker = (p: Project, d: Draft, filter: string) => `<div class="tp-picker">
    <div class="cs-row"><div class="media-search">${icon('search', 14)}<input type="search" data-tp-filter placeholder="Chercher dans la médiathèque" value="${esc(filter)}" /></div>
      <button class="small" data-tp-import title="Un fichier du Mac : il entre dans la médiathèque du projet">${icon('plus', 13)} Importer…</button></div>
    <div class="pick-grid" id="tp-pick-grid">${pickItems(p, d, filter)}</div>
  </div>`;

export const textTabs = (tab: 'text' | 'pub') =>
  `<div class="side-tabs">${([['text', 'Texte'], ['pub', 'Publication']] as const)
    .map(([k, l]) => `<button class="side-tab ${tab === k ? 'active' : ''}" data-tp-tab="${k}">${l}</button>`)
    .join('')}</div>`;

export const textEmptyChat = (d: Draft) => {
  const ideas = d.body.trim()
    ? ['Propose 3 accroches plus directes', 'Raccourcis-le de moitié, même idée', 'Finis sur une vraie question pour faire commenter']
    : ['Écris-le d’après la stratégie de contenu : propose-moi d’abord l’angle', 'Raconte une coulisse du projet', 'Partage une leçon apprise cette semaine'];
  return `<div class="chat-empty">
    <p>${d.body.trim() ? 'Dis à Claude ce qu’il faut changer, ou retouche le texte toi-même à droite.' : 'Dis à Claude de quoi parler : il écrit le post, et tu le vois tout de suite à côté, comme sur le réseau.'}</p>
    <div class="suggestions">${ideas.map((s) => `<button class="suggestion" data-suggest="${esc(s)}">${esc(s)}</button>`).join('')}</div>
  </div>`;
};
