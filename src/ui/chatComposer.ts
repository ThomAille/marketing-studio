import type { Skill } from './api';
import { esc } from './format';
import { icon } from './icons';
import { MODES, modeOf, type Mode } from './chatView';

/** La zone de saisie du chat : le trombone, la méthode et l'envoi ; le mode et le modèle se changent dans la note dessous. */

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

export function toolsBar() {
  return `
    <button type="button" class="tool-btn" data-attach title="Joindre des fichiers (ou dépose-les ici)" aria-label="Joindre des fichiers">${icon('paperclip', 15)}</button>
    <button type="button" class="tool-btn" data-menu="skill" title="Lancer une méthode OpenClaudia (ou tape / au début du message)" aria-label="Méthodes OpenClaudia">${icon('slash', 15)}</button>`;
}

/** Ce que le mode laisse faire, en une phrase, pour la note sous la saisie. */
const SAYS: Record<Mode, string> = {
  read: 'Iris lit et te conseille, sans rien modifier.',
  plan: 'Iris propose son plan avant de toucher à quoi que ce soit.',
  manual: 'Iris demande avant chaque modification.',
  editAuto: 'Iris écrit et modifie les brouillons sans demander.',
  auto: 'Iris avance seule ; elle demande seulement pour ce qui est risqué.',
};

/** La note sous la saisie (maquette « La messagère ») : ce qu'Iris fait sans demander, son modèle, et où ça se règle. */
export function composerNote(mode: Mode, model: string | null, effort: string | null) {
  return `${icon('shieldCheck', 13)} ${esc(SAYS[mode] ?? modeOf(mode).about)}
    <button type="button" class="link-btn" data-menu="mode">Changer pour cette conversation</button> ·
    <button type="button" class="link-btn" data-menu="model">${esc(modelLabel(model))}${effort ? `, réflexion ${esc(effortLabel(effort) ?? '')}` : ''}</button> ·
    le reste dans <button type="button" class="link-btn" data-settings-section="claude">Réglages › Iris</button>`;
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
    return `<p class="menu-title">Ce qu’Iris peut faire</p>
      ${MODES.map(
        (m) => `<button type="button" class="menu-item ${m.id === s.mode ? 'on' : ''}" data-set-mode="${m.id}">
          ${icon(m.icon, 14)}<span><span class="menu-label">${esc(m.label)}</span><span class="menu-about">${esc(m.about)}</span></span>
          ${m.id === s.mode ? icon('check', 13) : ''}</button>`,
      ).join('')}
      <p class="menu-note">Le mode vaut pour cette conversation. Ce qui touche au fichier des secrets (.env) et les commandes risquées se demandent toujours.</p>`;
  }
  if (menu.kind === 'model') {
    return `<p class="menu-title">Le modèle d’Iris (Claude) et sa réflexion</p>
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
