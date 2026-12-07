import type { Project } from './api';
import { chat, hooks } from './chatState';
import { esc } from './format';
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

/** Menu latéral : une conversation par projet, et les accords « Toujours » donnés aux commandes. */
export function chatSidebar() {
  const projects = hooks.projects();
  if (chat.context !== 'studio' && !chat.context.includes('/') && !projects.some((p) => p.id === chat.context)) chat.context = 'studio';
  const badge = (id: string) =>
    chat.busy && chat.context === id ? `<span class="state-badge ${chat.requests.length ? 'waiting' : ''}">${chat.requests.length ? 'T’attend' : 'En cours'}</span>` : '';
  const conv = (id: string, name: string, color: string) =>
    `<button class="side-item conv-item ${chat.context === id ? 'active' : ''}" data-chat-context="${esc(id)}" style="--project:${esc(color)}" ${chat.busy ? 'disabled' : ''}><span class="project-dot"></span><span class="label">${esc(name)}</span>${badge(id)}</button>`;
  const agreements = chat.agreements.length
    ? chat.agreements
        .map((a) => `<div class="agreement"><code title="${esc(a.pattern)}">${esc(a.pattern)}</code><button class="ghost icon-btn" data-agreement-remove="${esc(a.pattern)}" title="Retirer l’accord">${icon('x', 12)}</button></div>`)
        .join('')
    : '<p class="side-hint">Aucun. « Toujours… » sur une demande de commande en ajoute un.</p>';
  return `
    <div class="side-head"><h2>${icon('sparkles', 16)} Assistant</h2><p>Claude avec les méthodes OpenClaudia. Une conversation par projet.</p></div>
    <div class="side-group"><div class="side-label">Conversations</div>
      ${conv('studio', 'Tout le studio', 'var(--accent)')}
      ${projects.map((p) => conv(p.id, p.name, p.color)).join('')}
    </div>
    <div class="side-group"><div class="side-label">${icon('shieldCheck', 12)} Commandes toujours autorisées</div>${agreements}</div>
    <div class="side-foot"><button class="small" data-chat-reset ${chat.busy || !chat.items.length ? 'disabled' : ''}>${icon('plus', 14)} Nouvelle conversation</button></div>`;
}

