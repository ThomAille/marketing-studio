import type { Project } from './api';
import { chatSidebar } from './chat';
import { dateShort, esc, languageLabel, todayIso, weekRange } from './format';
import { icon, type IconName } from './icons';
import { app, currentProject, type ProjectPage } from './state';
import { draftsSidebar, pendingCount } from './drafts';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

/** « Qui a tué le Roi ? » → QR, « Odyssea » → O. */
export function initials(name: string) {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter((w) => w.length > 2);
  if (words.length < 2) return (words[0] ?? name).charAt(0).toUpperCase();
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase();
}

const railBtn = (view: string, ic: IconName, title: string, extra = '') =>
  `<button class="rail-btn ${app.route.view === view ? 'active' : ''}" data-go="${view}" title="${esc(title)}" aria-label="${esc(title)}">${icon(ic, 19)}${extra}</button>`;

function rail() {
  const pending = pendingCount();
  const route = app.route;
  const soon = new Set((app.health?.runway ?? []).filter((r) => r.emptySoon > 0).map((r) => r.gameId));
  const pastilles = app.projects
    .map((p) => {
      const active = route.view === 'project' && route.id === p.id;
      return `<button class="pastille ${active ? 'active' : ''} ${p.active ? '' : 'paused'}" style="--project:${esc(p.color)}" data-go-project="${esc(p.id)}" title="${esc(p.name)}" aria-label="${esc(p.name)}">${esc(initials(p.name))}${soon.has(p.id) ? '<span class="alert"></span>' : ''}</button>`;
    })
    .join('');
  return `
    <button class="rail-logo" data-go="planning" title="Marketing Studio" aria-label="Marketing Studio">${icon('play', 15)}</button>
    ${railBtn('planning', 'calendar', 'Planning de tous les projets')}
    ${railBtn('drafts', 'inbox', 'À valider', pending ? `<span class="rail-count">${pending}</span>` : '')}
    ${railBtn('assistant', 'sparkles', 'Assistant marketing')}
    <div class="rail-sep"></div>
    <div class="rail-projects">${pastilles}</div>
    <button class="rail-btn rail-add ${route.view === 'new-project' ? 'active' : ''}" data-go="new-project" title="Nouveau projet" aria-label="Nouveau projet">${icon('plus', 18)}</button>
    <div class="rail-spacer"></div>
    ${app.running ? `<span class="rail-btn rail-running" title="Passage en cours">${icon('refresh', 18)}</span>` : ''}
    ${railBtn('settings', 'settings', 'Réglages')}`;
}

const item = (attrs: string, ic: IconName, label: string, active: boolean, trailing = '') =>
  `<button class="side-item ${active ? 'active' : ''}" ${attrs}>${icon(ic, 15)}<span class="label">${esc(label)}</span>${trailing}</button>`;

const PROJECT_MENU: { label: string | null; items: { page: ProjectPage; icon: IconName; label: string; section?: string }[] }[] = [
  { label: null, items: [{ page: 'overview', icon: 'overview', label: 'Vue d’ensemble' }] },
  {
    label: 'Stratégie',
    items: [
      { page: 'positioning', icon: 'target', label: 'Positionnement', section: 'positioning' },
      { page: 'content', icon: 'megaphone', label: 'Stratégie de contenu', section: 'content' },
      { page: 'launch', icon: 'rocket', label: 'Lancement', section: 'launch' },
      { page: 'growth', icon: 'trending', label: 'Croissance', section: 'growth' },
    ],
  },
  {
    label: 'Contenus',
    items: [
      { page: 'calendar', icon: 'calendarRange', label: 'Calendrier et idées', section: 'ideas' },
      { page: 'media', icon: 'image', label: 'Médiathèque' },
      { page: 'review', icon: 'chart', label: 'Bilan', section: 'review' },
    ],
  },
  {
    label: 'Configuration',
    items: [
      { page: 'socials', icon: 'share', label: 'Réseaux' },
      { page: 'sites', icon: 'link', label: 'Sites' },
      { page: 'settings', icon: 'sliders', label: 'Réglages du projet' },
    ],
  },
];

function projectSidebar(p: Project, page: ProjectPage) {
  const usable = p.media.filter((m) => m.usable).length;
  const filledSocials = p.socials.length;
  const trailing = (it: (typeof PROJECT_MENU)[number]['items'][number]) => {
    if (it.section) {
      const built = p.sections.includes(it.section);
      return `<span class="state ${built ? '' : 'todo'}" title="${built ? 'Construit avec OpenClaudia' : 'À construire'}">${icon(built ? 'ok' : 'circle', 13)}</span>`;
    }
    if (it.page === 'media') return `<span class="count">${usable}</span>`;
    if (it.page === 'socials') return `<span class="count">${filledSocials}</span>`;
    if (it.page === 'sites') return `<span class="count">${p.sites.length}</span>`;
    return '';
  };
  return `
    <div class="side-head" style="--project:${esc(p.color)}">
      <h2><span class="project-dot"></span>${esc(p.name)}</h2>
      <p>${p.status === 'sorti' ? 'Sorti' : p.status === 'beta' ? 'Beta' : 'En développement'} · vidéos en ${languageLabel(p.language)}${p.active ? '' : ' · en pause'}</p>
    </div>
    ${PROJECT_MENU.map((g) => `<div class="side-group">${g.label ? `<div class="side-label">${g.label}</div>` : ''}${g.items
      .map((it) => item(`data-page="${it.page}"`, it.icon, it.label, page === it.page, trailing(it)))
      .join('')}</div>`).join('')}
    <div class="side-foot">
      <button class="small" data-build-next>${icon('sparkles', 14)} Demander à l’assistant</button>
    </div>`;
}

function planningSidebar() {
  const ov = app.overview;
  const today = ov ? todayIso(ov.now) : '';
  const counts = new Map<string, number>();
  for (const d of ov?.days ?? []) for (const i of d.items) counts.set(i.gameId, (counts.get(i.gameId) ?? 0) + 1);
  const last = app.health?.lastRun;
  return `
    <div class="side-head"><h2>${icon('calendar', 16)} Planning</h2><p>Les vidéos de tous les projets, programmées automatiquement.</p></div>
    <div class="week-switch">
      <button class="ghost icon-btn" data-week="-7" aria-label="Semaine précédente">${icon('left', 16)}</button>
      <strong>${ov ? esc(weekRange(ov.weekStart)) : '…'}</strong>
      <button class="ghost icon-btn" data-week="7" aria-label="Semaine suivante">${icon('right', 16)}</button>
    </div>
    <div class="side-field"><button class="small" data-week="today" ${ov && ov.weekStart === today ? 'disabled' : ''}>Aujourd’hui</button></div>
    <div class="side-group"><div class="side-label">Projets affichés</div>
      ${app.projects.map((p) => `<button class="side-item ${app.hidden.has(p.id) ? '' : 'active'}" data-toggle-project="${esc(p.id)}" style="--project:${esc(p.color)}"><span class="project-dot" style="${app.hidden.has(p.id) ? 'opacity:.3' : ''}"></span><span class="label">${esc(p.name)}</span><span class="count">${counts.get(p.id) ?? 0}</span></button>`).join('')}
    </div>
    <div class="side-group"><div class="side-label">Statuts</div>
      <p class="legend" style="padding:0 8px"><i class="planned"></i>Prévu <i class="scheduled"></i>Programmé <i class="published"></i>Publié <i class="failed"></i>Échec</p>
    </div>
    <div class="side-foot">
      <button class="primary" data-run ${app.running ? 'disabled' : ''}>${icon('play', 14)} ${app.running ? 'Passage en cours…' : 'Lancer maintenant'}</button>
      <span>${app.running ? esc((app.liveLog.at(-1) ?? '').replace(/^\S+ /, '')) : last ? `Dernier passage ${esc(dateShort(last.finishedAt))} · ${last.errors.length ? `${last.errors.length} problème(s)` : 'tout est bon'}` : 'Aucun passage pour l’instant'}</span>
      <button class="ghost small" data-action="log">Voir le journal</button>
    </div>`;
}

function settingsSidebar() {
  return `
    <div class="side-head"><h2>${icon('settings', 16)} Réglages</h2><p>Comptes de publication, studio et automatisation.</p></div>
    <div class="side-group">
      ${item('data-scroll="set-direct"', 'share', 'Publication directe', false)}
      ${item('data-scroll="set-accounts"', 'external', 'Upload-Post', false)}
      ${item('data-scroll="set-studio"', 'sliders', 'Studio', false)}
      ${item('data-scroll="set-auto"', 'clock', 'Automatisation', false)}
    </div>`;
}

export function renderShell() {
  document.body.dataset.view = app.route.view;
  $('#rail').innerHTML = rail();
  const r = app.route;
  const p = currentProject();
  $('#sidebar').innerHTML =
    r.view === 'project' && p ? projectSidebar(p, r.page)
    : r.view === 'planning' ? planningSidebar()
    : r.view === 'drafts' ? draftsSidebar()
    : r.view === 'assistant' ? chatSidebar()
    : r.view === 'settings' ? settingsSidebar()
    : `<div class="side-head"><h2>${icon('plus', 16)} Nouveau projet</h2><p>Un jeu, son dossier, sa langue et son rythme. Le reste se complète ensuite, avec OpenClaudia.</p></div>`;
}
