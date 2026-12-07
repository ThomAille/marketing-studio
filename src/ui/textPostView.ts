import type { Draft, Project } from './api';
import { stateLine } from './carouselView';
import { esc, shortDay } from './format';
import { icon } from './icons';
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

export const checksView = (list: Check[]) =>
  `<div class="post-checks"><span class="new-label">Vérifié avant publication</span>
    ${list.map((c) => `<span class="check-line ${c.ok ? 'ok' : 'ko'}">${icon(c.ok ? 'ok' : 'alert', 13)}<span><strong>${esc(c.label)}</strong> · ${esc(c.text)}</span></span>`).join('')}</div>`;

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

export function textBar(p: Project, d: Draft, confirmRemove: boolean) {
  const line = stateLine(d);
  const k = esc(`${d.gameId}|${d.id}`);
  const empty = !d.body.trim();
  const status =
    d.status === 'draft'
      ? `<button class="primary small" data-post="validate|${k}" ${d.slot && !empty ? '' : `disabled title="${empty ? 'Le post est encore vide' : 'Choisis d’abord une heure'}"`}>${icon('check', 14)} Valider</button>`
      : d.status === 'ready'
        ? `${d.auto && !d.error ? '' : '<button class="primary small" data-tp-done>C’est publié</button>'}<button class="ghost small" data-post="undo|${k}">Remettre à relire</button>`
        : '';
  return `
    <button class="ghost small" data-tp-back title="Toutes les créations de l'atelier">${icon('left', 15)} Atelier</button>
    <span class="project-dot"></span>
    <h1 class="atelier-title">${esc(d.title)}</h1>
    <span class="badge t-${line.tone}">${esc(netName(d.channel))} · ${esc(line.text)}</span>
    <span class="bar-spacer"></span>
    <button class="small" data-post="copy|${k}" ${empty ? 'disabled' : ''}>${icon('copy', 13)} Copier le texte</button>
    ${COMPOSE[d.channel] ? `<button class="small" data-post="open|${k}">${icon('external', 13)} Ouvrir ${esc(netName(d.channel))}</button>` : ''}
    ${status}
    <button class="${confirmRemove ? 'danger small' : 'ghost icon-btn'}" data-tp-remove title="Mettre le post à la corbeille">${icon('trash', 15)}${confirmRemove ? ' Supprimer ?' : ''}</button>
    <span class="muted bar-project">${esc(p.name)}</span>`;
}

export function textSide(p: Project, d: Draft, text: string, videoProject: boolean) {
  const max = MAX[d.channel];
  const n = [...text].length;
  const slot = d.localDate && !d.planned ? `${d.localDate}T${d.localTime ?? '12:00'}` : '';
  const when = d.planned && d.localDate
    ? `Sans heure fixée, il part ${shortDay(d.localDate)} à ${d.localTime} (prochain créneau libre).`
    : videoProject ? 'Les créneaux du projet sont ceux des vidéos : choisis l’heure de ce post.' : 'Vide : le prochain créneau libre du projet.';
  const nets = [...new Set([d.channel, ...p.platforms.filter((x) => TEXT_NETWORKS.includes(x))])];
  return `<div class="side-body">
    <label>Texte du post ${max ? `<span class="counter ${n > max ? 'over' : ''}">${n}/${max}</span>` : ''}
      <textarea data-tp-text rows="16" placeholder="Le texte du post, tel qu’il partira" ${d.status === 'done' ? 'readonly' : ''}>${esc(text)}</textarea></label>
    <p class="muted small-text">Texte brut, retours à la ligne gardés. Tes retouches s’enregistrent toutes seules ; Claude relit le fichier avant de le changer.</p>
    <label>Titre (pour toi)<input data-tp-set="title" value="${esc(d.title)}" /></label>
    <div class="cs-row two">
      <label>Réseau<select data-tp-set="channel" ${d.status === 'done' ? 'disabled' : ''}>${nets.map((x) => `<option value="${esc(x)}" ${x === d.channel ? 'selected' : ''}>${esc(netName(x))}</option>`).join('')}</select></label>
      <label>Publication<input type="datetime-local" data-tp-set="slot" value="${esc(slot)}" ${d.status === 'done' ? 'disabled' : ''} /></label>
    </div>
    <p class="muted small-text">${esc(when)}${d.status === 'ready' ? ' Validé : il garde cette heure.' : ''}</p>
    ${d.status === 'ready' && d.error ? `<p class="hint warn-text">${icon('alert', 13)} Envoi automatique arrêté : ${esc(d.error)}</p>` : ''}
  </div>`;
}

export const textEmptyChat = (d: Draft) => {
  const ideas = d.body.trim()
    ? ['Propose 3 accroches plus directes', 'Raccourcis-le de moitié, même idée', 'Finis sur une vraie question pour faire commenter']
    : ['Écris-le d’après la stratégie de contenu : propose-moi d’abord l’angle', 'Raconte une coulisse du projet', 'Partage une leçon apprise cette semaine'];
  return `<div class="chat-empty">
    <p>${d.body.trim() ? 'Dis à Claude ce qu’il faut changer, ou retouche le texte toi-même à droite.' : 'Dis à Claude de quoi parler : il écrit le post, et tu le vois tout de suite à côté, comme sur le réseau.'}</p>
    <div class="suggestions">${ideas.map((s) => `<button class="suggestion" data-suggest="${esc(s)}">${esc(s)}</button>`).join('')}</div>
  </div>`;
};
