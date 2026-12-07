import type { Project } from './api';
import { chat, hooks, ui } from './chatState';
import { projectOf, type Conversation } from './chatThreads';
import { dateShort, esc } from './format';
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

/** Une conversation du projet ouvert : l'ouvrir, ou la supprimer (après confirmation). */
const threadRow = (c: Conversation) => {
  const active = c.context === chat.context;
  if (ui.deleting === c.context) {
    return `<div class="conv-thread confirm"><span class="label">Supprimer « ${esc(c.title)} » ?</span>
      <button class="ghost small" data-chat-delete="">Garder</button><button class="small danger" data-chat-delete-confirm="${esc(c.context)}">Supprimer</button></div>`;
  }
  const busy = chat.busy ? 'disabled' : '';
  return `<div class="conv-thread ${active ? 'active' : ''}">
    <button class="conv-open" data-chat-context="${esc(c.context)}" title="${esc(c.title)}" ${busy}><span class="label">${esc(c.title)}</span>${c.updated ? `<span class="when">${esc(dateShort(c.updated))}</span>` : ''}</button>
    ${c.updated ? `<button class="ghost icon-btn conv-del" data-chat-delete="${esc(c.context)}" title="Supprimer cette conversation" aria-label="Supprimer cette conversation" ${busy}>${icon('x', 12)}</button>` : ''}
  </div>`;
};

/** Menu latéral : les projets, les conversations de celui qui est ouvert, les réglages de Claude. */
export function chatSidebar() {
  const projects = hooks.projects();
  const current = projectOf(chat.context);
  if (current !== 'studio' && !chat.context.includes('/') && !projects.some((p) => p.id === current)) chat.context = 'studio';
  const badge = (id: string) =>
    chat.busy && projectOf(chat.context) === id ? `<span class="state-badge ${chat.requests.length ? 'waiting' : ''}">${chat.requests.length ? 'T’attend' : 'En cours'}</span>` : '';
  // La conversation ouverte figure dans la liste même avant son premier message.
  const threads = chat.conversations.some((c) => c.context === chat.context) || chat.context.includes('/')
    ? chat.conversations
    : [{ context: chat.context, title: 'Nouvelle conversation', updated: null }, ...chat.conversations];
  const conv = (id: string, name: string, color: string) =>
    `<button class="side-item conv-item ${projectOf(chat.context) === id ? 'active' : ''}" data-chat-project="${esc(id)}" style="--project:${esc(color)}" ${chat.busy ? 'disabled' : ''}><span class="project-dot"></span><span class="label">${esc(name)}</span>${badge(id)}</button>
    ${projectOf(chat.context) === id && !chat.context.includes('/') ? `<div class="conv-threads">${threads.map(threadRow).join('')}</div>` : ''}`;
  return `
    <div class="side-head"><h2>${icon('sparkles', 16)} Claude</h2><p>Avec les méthodes marketing OpenClaudia. Autant de conversations que tu veux par projet.</p></div>
    <div class="side-group"><div class="side-label">Conversations</div>
      ${conv('studio', 'Tout le studio', 'var(--accent)')}
      ${projects.map((p) => conv(p.id, p.name, p.color)).join('')}
    </div>
    <div class="side-group"><div class="side-label">Réglages</div>
      <button class="side-item" data-settings-section="claude">${icon('sliders', 15)}<span class="label">Modèle, droits et commandes</span><span class="count">${chat.agreements.length || ''}</span></button></div>
    <div class="side-foot"><button class="small" data-chat-new ${chat.busy || !chat.items.length ? 'disabled' : ''}>${icon('plus', 14)} Nouvelle conversation</button></div>`;
}
