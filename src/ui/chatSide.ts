import type { Project } from './api';
import { chat, hooks, ui } from './chatState';
import { projectOf, type Conversation } from './chatThreads';
import { dateAgo, esc } from './format';
import { icon } from './icons';

export const suggestions = (project: Project | undefined) =>
  project
    ? [
        `Écris 5 nouveaux posts pour ${project.name} et ajoute-les à la réserve`,
        `Prépare une annonce Discord sur les dernières nouveautés de ${project.name}`,
        `Écris un post Reddit pour faire découvrir ${project.name} sans passer pour du spam`,
        `Rédige un article de blog sur les coulisses de ${project.name}`,
      ]
    : [
        'Quelles sont les 3 actions marketing les plus utiles cette semaine pour le studio ?',
        'Fais le point sur la réserve de posts de chaque projet',
        'Comment trouver mes premiers joueurs sur Reddit sans passer pour du spam ?',
        'Propose un plan de lancement pour mon prochain jeu',
      ];

/** Une conversation pas encore commencée : des idées pour la lancer. */
export const emptyChat = (project: Project | undefined) => `<div class="chat-empty">
  <h2>Sur quoi travaille-t-on aujourd’hui ?</h2>
  <p>Choisis une idée ou pose ta question. Iris utilise les méthodes OpenClaudia et respecte les autorisations du mode choisi.</p>
  <div class="suggestions">${suggestions(project).map((s) => `<button class="suggestion" data-suggest="${esc(s)}">${esc(s)}</button>`).join('')}</div>
</div>`;

/** Une conversation : l'ouvrir, ou la supprimer (après confirmation). Iris y travaille : sa
 *  pastille remplace la date. */
const threadRow = (c: Conversation) => {
  const active = c.context === chat.context;
  if (ui.deleting === c.context) {
    return `<div class="conv-thread confirm"><span class="label">Supprimer « ${esc(c.title)} » ?</span>
      <button class="ghost small" data-chat-delete="">Garder</button><button class="small danger" data-chat-delete-confirm="${esc(c.context)}">Supprimer</button></div>`;
  }
  const busy = chat.busy ? 'disabled' : '';
  const live = active && chat.busy
    ? chat.requests.length ? '<span class="conv-wait">T’attend</span>' : '<span class="blob" title="Iris y travaille"></span>'
    : c.updated ? `<span class="when">${esc(dateAgo(c.updated))}</span>` : '';
  return `<div class="conv-thread ${active ? 'active' : ''}">
    <button class="conv-open" data-chat-context="${esc(c.context)}" title="${esc(c.title)}" ${busy}><span class="label">${esc(c.title)}</span>${live}</button>
    ${c.updated && !(active && chat.busy) ? `<button class="ghost icon-btn conv-del" data-chat-delete="${esc(c.context)}" title="Supprimer cette conversation" aria-label="Supprimer cette conversation" ${busy}>${icon('x', 12)}</button>` : ''}
  </div>`;
};

/** Menu latéral : les conversations de chaque projet, comme dans la maquette « La messagère ». Le nom
 *  d'un projet rouvre sa dernière conversation ; son + en commence une autre. */
export function chatSidebar() {
  const projects = hooks.projects();
  const current = projectOf(chat.context);
  if (current !== 'studio' && !chat.context.includes('/') && !projects.some((p) => p.id === current)) chat.context = 'studio';
  const busy = chat.busy ? 'disabled' : '';
  const group = (id: string, name: string, color: string | null) => {
    const list = (id === current ? chat.conversations : chat.everywhere[id]) ?? [];
    // La conversation ouverte figure dans la liste même avant son premier message.
    const rows = id === current && !chat.context.includes('/') && !list.some((c) => c.context === chat.context)
      ? [{ context: chat.context, title: 'Nouvelle conversation', updated: null }, ...list]
      : list;
    const dot = color ? `<span class="project-dot" style="--project:${esc(color)}"></span>` : '';
    return `<div class="conv-group ${id === current ? 'current' : ''}">
      <div class="conv-label"><button class="s-label" data-chat-project="${esc(id)}" title="Rouvrir la dernière conversation" ${busy}>${dot}<span>${esc(name)}</span></button>
        <button class="ghost icon-btn conv-add" data-chat-new="${esc(id)}" title="Nouvelle conversation · ${esc(name)}" aria-label="Nouvelle conversation · ${esc(name)}" ${busy}>${icon('plus', 13)}</button></div>
      ${rows.length ? `<div class="conv-threads">${rows.map(threadRow).join('')}</div>` : ''}
    </div>`;
  };
  return `
    <div class="side-head"><h2>Discuter avec Iris</h2><p>Une conversation par sujet. L’île en haut rouvre la dernière, depuis n’importe quel écran.</p></div>
    <button class="magic conv-new" data-chat-new ${chat.busy || !chat.items.length ? 'disabled' : ''}>${icon('plus', 15)} Nouvelle conversation</button>
    <div class="conv-groups">
      ${group('studio', 'Tout le studio', null)}
      ${projects.map((p) => group(p.id, p.name, p.color)).join('')}
    </div>`;
}
