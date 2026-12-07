import type { Draft, Project } from './api';
import { edBar, item, validateMenu, whenAt, whenOption } from './editorBar';
import { esc, shortDay } from './format';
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

/** Ce que l'app vérifie avant publication : règles du réseau, puis celles de la fiche (LinkedIn). */
export function checks(channel: string, text: string): Check[] {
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
      <div class="li-actions"><span>J’aime</span><span>Commenter</span><span>Republier</span><span>Envoyer</span></div>
    </article>
    <p class="hint">Aperçu approché de ${esc(netName(d.channel))} : ce qui est au-dessus de « voir plus » est ce que tout le monde lit.</p>`;
}

/** Squelette posé une fois par post ouvert : le chat y reste monté. */
export const textWork = (p: Project) => `
  <div class="atelier-work tp-work" style="--project:${esc(p.color)}">
    <div class="atelier-bar" id="tp-bar"></div>
    <div class="atelier-cols">
      <section class="atelier-chat" id="atelier-chat" aria-label="Conversation du post"><div id="atelier-chat-note"></div></section>
      <section class="atelier-stage tp-stage" id="tp-preview" aria-label="Aperçu du post"></section>
      <aside class="atelier-side" id="tp-side" aria-label="Texte et publication"></aside>
    </div>
  </div>`;

export function textBar(_p: Project, d: Draft, confirmRemove: boolean) {
  const k = esc(`${d.gameId}|${d.id}`);
  const empty = !d.body.trim();
  const step = postStep(d);
  const more = `${item(`data-post="copy|${k}" ${empty ? 'disabled' : ''}`, 'copy', 'Copier le texte')}
    ${COMPOSE[d.channel] ? item(`data-post="open|${k}"`, 'external', `Ouvrir ${netName(d.channel)}`) : ''}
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
    nets: [d.channel],
    step,
    stepDetail: step === 'programme' || step === 'publie' ? whenOf(d) : '',
    more,
    openMenu: confirmRemove ? 'more' : undefined,
    validate,
  });
}

/** L'onglet Texte : le post tel qu'il partira. */
export function textTab(d: Draft, text: string) {
  const max = MAX[d.channel];
  const n = [...text].length;
  return `<div class="side-body">
    <label>Texte du post ${max ? `<span class="counter ${n > max ? 'over' : ''}">${n}/${max}</span>` : ''}
      <textarea data-tp-text rows="18" placeholder="Le texte du post, tel qu’il partira" ${d.status === 'done' ? 'readonly' : ''}>${esc(text)}</textarea></label>
    <p class="muted small-text">Texte brut : ${esc(netName(d.channel))} n’affiche pas le Markdown. Tes retouches s’enregistrent toutes seules ; Claude relit le fichier avant de le changer.</p>
  </div>`;
}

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
