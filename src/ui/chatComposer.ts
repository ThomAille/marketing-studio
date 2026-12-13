import type { Skill } from './api';
import { esc } from './format';
import { icon } from './icons';
import { MODES, modeOf, type Mode } from './chatView';

/** La zone de saisie du chat : à côté de l'envoi, le mode, le modèle et la méthode, comme dans nakiros-app. */

export type Menu = { kind: 'mode' } | { kind: 'model' } | { kind: 'skill'; query: string; highlight: number } | null;

/** Sans choix, l'app prend Sonnet (DEFAULT_MODEL, chat/defaults.rs) : plus de choix « automatique ». */
export const MODELS: { id: string; label: string; about: string }[] = [
  { id: 'fable', label: 'Fable', about: 'le plus capable, pour le plus difficile' },
  { id: 'opus', label: 'Opus', about: 'très capable, pour les tâches difficiles' },
  { id: 'sonnet', label: 'Sonnet', about: 'rapide et solide, pour presque tout (par défaut)' },
  { id: 'haiku', label: 'Haiku', about: 'le plus rapide, pour les petites tâches' },
];

export const EFFORTS: { id: string | null; label: string }[] = [
  { id: null, label: 'automatique' },
  { id: 'low', label: 'bas' },
  { id: 'medium', label: 'moyen' },
  { id: 'high', label: 'élevé' },
  { id: 'xhigh', label: 'très élevé' },
  { id: 'max', label: 'max' },
];

const modelLabel = (id: string | null) => MODELS.find((m) => m.id === id)?.label ?? id ?? 'Sonnet';
const effortLabel = (id: string | null) => EFFORTS.find((e) => e.id === id)?.label ?? id;

export function toolsBar(mode: Mode, model: string | null, effort: string | null) {
  const m = modeOf(mode);
  const chevron = icon('chevronDown', 12);
  return `
    <button type="button" class="tool-btn" data-attach title="Joindre des fichiers (ou dépose-les ici)" aria-label="Joindre des fichiers">${icon('paperclip', 13)}</button>
    <button type="button" class="tool-btn" data-menu="mode" title="${esc(m.about)}">${icon(m.icon, 13)} ${esc(m.label)} ${chevron}</button>
    <button type="button" class="tool-btn" data-menu="model" title="Le modèle de Claude et sa réflexion">${icon('brain', 13)} Modèle : ${esc(modelLabel(model))}${effort ? ` · ${esc(effortLabel(effort) ?? '')}` : ''} ${chevron}</button>
    <button type="button" class="tool-btn" data-menu="skill" title="Lancer une méthode OpenClaudia (ou tape / au début du message)">${icon('slash', 13)} Méthode</button>`;
}

/** Les méthodes dont le nom contient la recherche, les conseillées d'abord. */
export function matchingSkills(skills: Skill[], query: string) {
  const q = query.toLowerCase();
  return skills
    .filter((k) => k.name.toLowerCase().includes(q))
    .sort((a, b) => Number(b.featured) - Number(a.featured) || a.name.localeCompare(b.name))
    .slice(0, 9);
}

type State = { mode: Mode; model: string | null; effort: string | null; skills: Skill[] };

export function menuView(menu: NonNullable<Menu>, s: State) {
  if (menu.kind === 'mode') {
    return `<p class="menu-title">Ce que Claude peut faire</p>
      ${MODES.map(
        (m) => `<button type="button" class="menu-item ${m.id === s.mode ? 'on' : ''}" data-set-mode="${m.id}">
          ${icon(m.icon, 14)}<span><span class="menu-label">${esc(m.label)}</span><span class="menu-about">${esc(m.about)}</span></span>
          ${m.id === s.mode ? icon('check', 13) : ''}</button>`,
      ).join('')}
      <p class="menu-note">Le mode vaut pour cette conversation. Ce qui touche au fichier des secrets (.env) et les commandes risquées se demandent toujours.</p>`;
  }
  if (menu.kind === 'model') {
    return `<p class="menu-title">Le modèle de Claude et sa réflexion</p>
      ${MODELS.map(
        (m) => `<button type="button" class="menu-item ${m.id === s.model ? 'on' : ''}" data-set-model="${esc(m.id ?? '')}">
          <span><span class="menu-label">${esc(m.label)}</span><span class="menu-about">${esc(m.about)}</span></span>
          ${m.id === s.model ? icon('check', 13) : ''}</button>`,
      ).join('')}
      <p class="menu-title">Réflexion</p>
      <div class="effort-chips">${EFFORTS.map((e) => `<button type="button" class="chip-btn ${e.id === s.effort ? 'on' : ''}" data-set-effort="${esc(e.id ?? '')}">${esc(e.label)}</button>`).join('')}</div>
      <p class="menu-note">Pour cette conversation. Plus de réflexion, c’est mieux sur un problème difficile, mais plus lent et plus de ton forfait.</p>`;
  }
  const options = matchingSkills(s.skills, menu.query);
  if (!options.length) return '<p class="menu-note">Aucune méthode ne correspond.</p>';
  return `<p class="menu-title">Méthodes OpenClaudia</p>
    ${options
      .map(
        (k, i) => `<button type="button" class="menu-item ${i === menu.highlight ? 'on' : ''}" data-pick-skill="${esc(k.name)}">
          ${icon(k.featured ? 'sparkles' : 'slash', 13)}<span><span class="menu-label">${esc(k.name)}</span><span class="menu-about">${esc(k.description.slice(0, 120))}</span></span></button>`,
      )
      .join('')}`;
}
