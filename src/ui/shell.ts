import type { Project } from './api';
import { chatSidebar } from './chat';
import { dateShort, esc, languagesLine } from './format';
import { icon, type IconName } from './icons';
import { app, currentProject, type ProjectPage } from './state';
import { draftList, draftsSidebar, pendingCount } from './drafts';
import { nextPublication } from './week';
import { hasRelease, makesVideos, statusLabel } from './kinds';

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

export const PROJECT_MENU: { label: string | null; items: { page: ProjectPage; icon: IconName; label: string; section?: string }[] }[] = [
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
      { page: 'atelier', icon: 'clapper', label: 'Atelier' },
      { page: 'calendar', icon: 'calendarRange', label: 'Calendrier et idées', section: 'ideas' },
      { page: 'media', icon: 'image', label: 'Médiathèque' },
      { page: 'identity', icon: 'palette', label: 'Identité visuelle' },
      { page: 'voice', icon: 'mic', label: 'Voix off' },
      { page: 'review', icon: 'chart', label: 'Bilan', section: 'review' },
    ],
  },
  {
    label: 'Configuration',
    items: [
      { page: 'settings', icon: 'sliders', label: 'Réglages du projet' },
    ],
  },
];

function projectSidebar(p: Project, page: ProjectPage) {
  const usable = p.media.filter((m) => m.usable).length;
  const trailing = (it: (typeof PROJECT_MENU)[number]['items'][number]) => {
    if (it.section) {
      const built = p.sections.includes(it.section);
      return `<span class="state ${built ? '' : 'todo'}" title="${built ? 'Construit avec OpenClaudia' : 'À construire'}">${icon(built ? 'ok' : 'circle', 13)}</span>`;
    }
    if (it.page === 'media') return `<span class="count">${usable}</span>`;
    if (it.page === 'settings') return `<span class="count" title="Langues">${p.languages?.length ?? 1}</span>`;
    return '';
  };
  return `
    <div class="side-project" style="--project:${esc(p.color)}">
      <span class="side-avatar">${esc(initials(p.name))}</span>
      <span class="side-project-text"><strong>${esc(p.name)}</strong>
        <span>${esc(statusLabel(p))} · ${esc(languagesLine(p))}${p.active ? '' : ' · en pause'}</span></span>
    </div>
    ${PROJECT_MENU.map((g) => `<div class="side-group">${g.label ? `<div class="side-label">${g.label}</div>` : ''}${g.items
      .filter((it) => it.page !== 'launch' || hasRelease(p.kind) || p.sections.includes('launch'))
      .filter((it) => it.page !== 'voice' || makesVideos(p.formats))
      .map((it) => item(`data-page="${it.page}"`, it.icon, it.label, page === it.page, trailing(it)))
      .join('')}</div>`).join('')}
    <div class="side-foot">
      <button class="small" data-build-next>${icon('sparkles', 14)} Demander à l’assistant</button>
    </div>`;
}

const STATUSES: [string, string][] = [
  ['planned', 'Prévu'], ['scheduled', 'Programmé'], ['hand', 'À publier à la main'], ['published', 'Publié'], ['failed', 'Échec'],
];

function planningSidebar() {
  const ov = app.overview;
  const h = app.health;
  const counts = new Map<string, number>();
  for (const d of ov?.days ?? []) for (const i of d.items) counts.set(i.gameId, (counts.get(i.gameId) ?? 0) + 1);
  // Posts texte et carrousels de la semaine affichée.
  const week = new Set(ov?.days.map((d) => d.date) ?? []);
  for (const d of draftList()) if (d.post && d.localDate && week.has(d.localDate)) counts.set(d.gameId, (counts.get(d.gameId) ?? 0) + 1);
  const last = h?.lastRun;
  const on = !!h?.scheduleProgram;
  const state = app.running
    ? esc((app.liveLog.at(-1) ?? 'Passage en cours…').replace(/^\S+ /, ''))
    : `${on ? `Passage chaque matin à ${esc(h!.dailyRunTime)}, publication toutes les 15 min.` : 'Passage automatique désactivé : rien ne se prépare tant que l’app est fermée.'} ${
        last ? `Dernier passage ${esc(dateShort(last.finishedAt))} : ${last.errors.length ? `${last.errors.length} problème${last.errors.length > 1 ? 's' : ''}` : 'tout est bon'}.` : 'Aucun passage pour l’instant.'
      }`;
  return `
    <div class="side-head"><h2>Planning</h2><p>Les posts de tous les projets : vidéos, carrousels, posts texte.</p></div>
    <div class="side-group"><div class="side-label">Projets affichés</div>
      ${app.projects.map((p) => {
        const off = app.hidden.has(p.id);
        return `<button class="side-item filter ${off ? 'off' : ''}" data-toggle-project="${esc(p.id)}" aria-pressed="${!off}" style="--project:${esc(p.color)}"><span class="filter-box"></span><span class="label">${esc(p.name)}</span><span class="count">${counts.get(p.id) ?? 0}</span></button>`;
      }).join('')}
    </div>
    <div class="side-group"><div class="side-label">Statuts</div>
      <div class="status-legend">${STATUSES.map(([k, label]) => `<span><i class="st-${k}"></i>${label}</span>`).join('')}</div>
    </div>
    <div class="side-foot">
      <div class="pilot">
        <strong><span class="pilot-dot ${on ? '' : 'off'}"></span>Pilote automatique</strong>
        <span>${state}</span>
        <div class="pilot-actions">
          <button class="primary small" data-run ${app.running ? 'disabled' : ''}>${icon('play', 13)} ${app.running ? 'En cours…' : 'Lancer'}</button>
          <button class="small" data-action="log">Journal</button>
        </div>
      </div>
    </div>`;
}

const SETTINGS_MENU: { id: 'networks' | 'comments' | 'auto'; icon: IconName; label: string }[] = [
  { id: 'networks', icon: 'share', label: 'Réseaux et comptes' },
  { id: 'comments', icon: 'message', label: 'Commentaires' },
  { id: 'auto', icon: 'clock', label: 'Automatisation' },
];

function settingsSidebar(section: string) {
  return `
    <div class="side-head"><h2>Réglages</h2><p>Propres à ce Mac : les réseaux où l’app publie, les réponses aux commentaires, ce qui tourne tout seul.</p></div>
    <div class="side-group">
      ${SETTINGS_MENU.map((m) => item(`data-settings-section="${m.id}"`, m.icon, m.label, section === m.id)).join('')}
    </div>`;
}

const LONG_DATE = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

/** Barre du haut : où l'on est, et si le pilote automatique tourne. */
function topbar() {
  const r = app.route;
  const p = currentProject();
  const label = (page: ProjectPage) => PROJECT_MENU.flatMap((g) => g.items).find((it) => it.page === page)?.label ?? '';
  const crumb: [string, string] =
    r.view === 'project' && p ? [p.name, label(r.page)]
    : r.view === 'planning' ? ['', `Planning · aujourd’hui, ${LONG_DATE.format(app.overview ? new Date(app.overview.now) : new Date())}`]
    : r.view === 'drafts' ? ['', 'À valider']
    : r.view === 'assistant' ? ['', 'Assistant marketing']
    : r.view === 'settings' ? ['Réglages', SETTINGS_MENU.find((m) => m.id === (r.section ?? 'networks'))?.label ?? '']
    : ['', 'Nouveau projet'];
  const h = app.health;
  const next = nextPublication(app.overview);
  const pill = !h
    ? ''
    : h.scheduleProgram
      ? `<span class="auto-pill"><span class="pilot-dot"></span>Automatique${next ? `<span class="mono">· prochaine publication ${esc(next)}</span>` : ''}</span>`
      : `<button class="auto-pill off" data-action="install" title="Activer le passage quotidien"><span class="pilot-dot off"></span>Passage automatique désactivé</button>`;
  return `<div class="crumb">${crumb[0] ? `<span class="crumb-parent">${esc(crumb[0])}</span><span class="crumb-sep" aria-hidden="true">/</span>` : ''}<span>${esc(crumb[1])}</span></div>${pill}`;
}

export function renderShell() {
  const route = app.route;
  document.body.dataset.view = route.view === 'project' && (route.page === 'atelier' || route.page === 'identity') ? route.page : route.view;
  $('#rail').innerHTML = rail();
  $('#topbar').innerHTML = topbar();
  const r = app.route;
  const p = currentProject();
  $('#sidebar').innerHTML =
    r.view === 'project' && p ? projectSidebar(p, r.page)
    : r.view === 'planning' ? planningSidebar()
    : r.view === 'drafts' ? draftsSidebar()
    : r.view === 'assistant' ? chatSidebar()
    : r.view === 'settings' ? settingsSidebar(r.section ?? 'networks')
    : `<div class="side-head"><h2>${icon('plus', 16)} Nouveau projet</h2><p>Un jeu, un logiciel, toi, une activité ou une page. OpenClaudia propose la stratégie d’après ce que c’est et où ça se passe.</p></div>
      <div class="side-group"><div class="side-label">Ensuite</div>
        <p class="side-note">1. Connecter les comptes dans Réglages › Réseaux et comptes.<br>2. Construire le positionnement avec l’assistant.<br>3. La stratégie de contenu fixe le rythme et les formats.</p>
      </div>`;
}
