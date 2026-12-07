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
  return `
    <div class="side-head"><h2>${icon('sparkles', 16)} Claude</h2><p>Avec les méthodes marketing OpenClaudia. Une conversation par projet.</p></div>
    <div class="side-group"><div class="side-label">Conversations</div>
      ${conv('studio', 'Tout le studio', 'var(--accent)')}
      ${projects.map((p) => conv(p.id, p.name, p.color)).join('')}
    </div>
    <div class="side-group"><div class="side-label">Réglages</div>
      <button class="side-item" data-settings-section="claude">${icon('sliders', 15)}<span class="label">Modèle, droits et commandes</span><span class="count">${chat.agreements.length || ''}</span></button></div>
    <div class="side-foot"><button class="small" data-chat-reset ${chat.busy || !chat.items.length ? 'disabled' : ''}>${icon('plus', 14)} Nouvelle conversation</button></div>`;
}

