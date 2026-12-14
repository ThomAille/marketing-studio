import type { Project } from './api';
import { chatSidebar } from './chat';
import { dateShort, esc, languagesLine } from './format';
import { icon, type IconName } from './icons';
import { app, currentProject, type ProjectPage, type SettingsSection } from './state';
import { draftList, draftsSidebar, pendingCount } from './drafts';
import { nextPublication } from './week';
import { hasRelease, makesVideos, needsSchedule, statusLabel } from './kinds';
import { postStep } from './lexicon';
import { installPill } from './setup';
import { updatePill } from './update';
import { ALL, NONE, folderName, openFolder } from './library';
import { librarySubnav } from './libraryView';
import { toConnect } from './networksPage';
import { syncIris } from './iris';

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
    <button class="rail-logo" data-go="drafts" title="Marketing Studio" aria-label="Marketing Studio">${icon('play', 15)}</button>
    ${railBtn('drafts', 'inbox', 'Aujourd’hui', pending ? `<span class="rail-count">${pending}</span>` : '')}
    ${railBtn('planning', 'calendar', 'Planning de tous les projets')}
    <button class="rail-btn ${route.view === 'assistant' ? 'active' : ''}" data-go="assistant" title="Iris · Claude" aria-label="Iris avec Claude">
      <nakiros-iris bare still aria-hidden="true"></nakiros-iris>
    </button>
    <div class="rail-sep"></div>
    <div class="rail-projects">${pastilles}</div>
    <button class="rail-btn rail-add" data-new-project title="Nouveau projet" aria-label="Nouveau projet">${icon('plus', 18)}</button>
    <div class="rail-spacer"></div>
    ${app.running ? `<span class="rail-btn rail-running" title="Passage en cours">${icon('refresh', 18)}</span>` : ''}
    ${railBtn('settings', 'settings', 'Réglages')}`;
}

const item = (attrs: string, ic: IconName, label: string, active: boolean, trailing = '') =>
  `<button class="side-item ${active ? 'active' : ''}" ${attrs}>${icon(ic, 15)}<span class="label">${esc(label)}</span>${trailing}</button>`;

/** Les onglets de la Stratégie : une méthode OpenClaudia chacun (`section` : son fichier construit). */
export const STRATEGY_TABS: { page: ProjectPage; label: string; section: string }[] = [
  { page: 'positioning', label: 'Positionnement', section: 'positioning' },
  { page: 'content', label: 'Contenu', section: 'content' },
  { page: 'calendar', label: 'Calendrier', section: 'ideas' },
  { page: 'launch', label: 'Lancement', section: 'launch' },
  { page: 'growth', label: 'Croissance', section: 'growth' },
];
export const STRATEGY_PAGES = new Set<string>(STRATEGY_TABS.map((t) => t.page));
/** Les onglets de ce projet : Lancement seulement pour ce qui sort (jeu, logiciel) ou s'il est déjà construit. */
export const strategyTabs = (p: Project) => STRATEGY_TABS.filter((t) => t.page !== 'launch' || hasRelease(p.kind) || p.sections.includes('launch'));
/** Combien d'onglets de la Stratégie sont construits : « 3 / 5 ». */
export const strategyCount = (p: Project) => {
  const tabs = strategyTabs(p);
  return { built: tabs.filter((t) => p.sections.includes(t.section)).length, total: tabs.length };
};
/** Le dernier onglet de la Stratégie ouvert pour ce projet. */
export const strategyPage = (p: Project) => {
  const last = localStorage.getItem(`strategy:${p.id}`);
  return (strategyTabs(p).find((t) => t.page === last) ?? STRATEGY_TABS[0]).page;
};

/** Les onglets de l'Identité : Visuel, et Voix off et Musique pour un projet qui fait des vidéos. */
export const identityTabs = (p: Project, on: 'identity' | 'voice' | 'music') =>
  makesVideos(p.formats)
    ? `<nav class="tabs" aria-label="Identité">${([['identity', 'palette', 'Visuel'], ['voice', 'mic', 'Voix off'], ['music', 'music', 'Musique']] as const)
        .map(([page, ic, label]) => `<button class="tab ${on === page ? 'on' : ''}" data-page="${page}">${icon(ic, 13)} ${label}</button>`)
        .join('')}</nav>`
    : '';

/** Le menu d'un projet : huit entrées, dans l'ordre du travail. */
export const PROJECT_MENU: { page: ProjectPage | 'strategy'; icon: IconName; label: string }[] = [
  { page: 'overview', icon: 'overview', label: 'Vue d’ensemble' },
  { page: 'atelier', icon: 'board', label: 'Contenus' },
  { page: 'strategy', icon: 'target', label: 'Stratégie' },
  { page: 'media', icon: 'image', label: 'Médiathèque' },
  { page: 'identity', icon: 'palette', label: 'Identité' },
  { page: 'networks', icon: 'share', label: 'Réseaux' },
  { page: 'review', icon: 'chart', label: 'Bilan' },
  { page: 'settings', icon: 'sliders', label: 'Réglages du projet' },
];

/** L'entrée du menu qui correspond à une page (les onglets de la Stratégie, la Voix et la Musique dans l'Identité). */
export const menuOf = (page: ProjectPage) => (STRATEGY_PAGES.has(page) ? 'strategy' : page === 'voice' || page === 'music' ? 'identity' : page);

function projectSidebar(p: Project, page: ProjectPage) {
  const usable = p.media.filter((m) => m.usable).length;
  const waiting = draftList().filter((d) => d.gameId === p.id && d.post && postStep(d) === 'valider').length;
  const trailing = (it: (typeof PROJECT_MENU)[number]) => {
    if (it.page === 'strategy') {
      const c = strategyCount(p);
      return `<span class="count ${c.built < c.total ? 'todo' : ''}" title="Onglets construits avec Claude">${c.built}/${c.total}</span>`;
    }
    if (it.page === 'atelier') return waiting ? `<span class="count warn" title="À valider">${waiting}</span>` : '';
    if (it.page === 'media') return `<span class="count">${usable}</span>`;
    if (it.page === 'networks') {
      const missing = toConnect(p, app.health);
      return missing ? `<span class="count warn" title="À connecter">${missing}</span>` : '';
    }
    if (it.page === 'settings') return `<span class="count" title="Langues">${p.languages?.length ?? 1}</span>`;
    return '';
  };
  const here = menuOf(page);
  return `
    <div class="side-project" style="--project:${esc(p.color)}">
      <span class="side-avatar">${esc(initials(p.name))}</span>
      <span class="side-project-text"><strong>${esc(p.name)}</strong>
        <span>${esc(statusLabel(p))} · ${esc(languagesLine(p))}${p.active ? '' : ' · en pause'}</span></span>
    </div>
    <div class="side-group">${PROJECT_MENU.map((it) =>
      item(`data-page="${it.page === 'strategy' ? strategyPage(p) : it.page}"`, it.icon, it.label, here === it.page, trailing(it))
      + (it.page === 'media' && page === 'media' ? librarySubnav(p) : ''),
    ).join('')}</div>
    <div class="side-foot">
      <button class="small" data-build-next>${icon('sparkles', 14)} Demander à Claude</button>
    </div>`;
}

const STATUSES: [string, string][] = [['val', 'À valider'], ['prog', 'Programmé'], ['hand', 'À la main'], ['pub', 'Publié'], ['fail', 'Échec']];

function planningSidebar() {
  const ov = app.overview;
  const counts = new Map<string, number>();
  for (const d of ov?.days ?? []) for (const i of d.items) counts.set(i.gameId, (counts.get(i.gameId) ?? 0) + 1);
  // Posts texte et carrousels de la semaine affichée.
  const week = new Set(ov?.days.map((d) => d.date) ?? []);
  for (const d of draftList()) if (d.post && d.localDate && week.has(d.localDate)) counts.set(d.gameId, (counts.get(d.gameId) ?? 0) + 1);
  return `
    <div class="side-head"><h2>Planning</h2><p>Les posts de tous les projets : vidéos, carrousels, posts texte.</p></div>
    <div class="side-group"><div class="side-label">Projets affichés</div>
      ${app.projects.map((p) => {
        const off = app.hidden.has(p.id);
        return `<button class="side-item filter ${off ? 'off' : ''}" data-toggle-project="${esc(p.id)}" aria-pressed="${!off}" style="--project:${esc(p.color)}"><span class="filter-box"></span><span class="label">${esc(p.name)}</span><span class="count">${counts.get(p.id) ?? 0}</span></button>`;
      }).join('')}
    </div>
    <div class="side-group"><div class="side-label">Statuts</div>
      <div class="status-legend">${STATUSES.map(([k, label]) => `<span><i class="t-${k}"></i>${label}${k === 'hand' ? ' <span class="muted">· depuis le mobile</span>' : k === 'prog' ? ' <span class="muted">· ⚡ part tout seul</span>' : ''}</span>`).join('')}</div>
    </div>
`;
}

/** La pastille « Automatique » : ce qui tourne tout seul, et de quoi le lancer, le lire ou le régler. */
function autoPill() {
  const h = app.health;
  if (!h) return '';
  const on = !!h.scheduleProgram;
  // Rien qui tourne tout seul dans ces projets (posts publiés à la main) : pas de pastille.
  if (!on && !needsSchedule(app.projects)) return '';
  const next = nextPublication(app.overview);
  const last = h.lastRun;
  const state = app.running
    ? esc((app.liveLog.at(-1) ?? 'Passage en cours…').replace(/^\S+ /, ''))
    : `${on ? `Passage chaque matin à ${esc(h.dailyRunTime)}, publication toutes les 15 min.` : 'Passage automatique désactivé : rien ne se prépare tant que l’app est fermée.'} ${
        last ? `Dernier passage ${esc(dateShort(last.finishedAt))} : ${last.errors.length ? `${last.errors.length} problème${last.errors.length > 1 ? 's' : ''}` : 'tout est bon'}.` : 'Aucun passage pour l’instant.'
      }`;
  const summary = on
    ? `<span class="auto-pill"><span class="pilot-dot"></span>Automatique${next ? `<span class="mono">· prochaine publication ${esc(next)}</span>` : ''}</span>`
    : '<span class="auto-pill off"><span class="pilot-dot off"></span>Passage automatique désactivé</span>';
  return `<details class="ed-menu auto-menu"><summary title="Pilote automatique">${summary}</summary>
    <div class="ed-pop">
      <p class="ed-pop-label">Pilote automatique</p>
      <p class="auto-state">${state}</p>
      ${on ? '' : `<button class="ed-item" data-action="install">${icon('zap', 14)} Activer le passage quotidien</button>`}
      <button class="ed-item" data-run ${app.running ? 'disabled' : ''}>${icon('play', 14)} ${app.running ? 'Passage en cours…' : 'Lancer un passage maintenant'}</button>
      <button class="ed-item" data-action="log">${icon('file', 14)} Journal</button>
      <div class="ed-sep"></div>
      <button class="ed-item" data-settings-section="auto">${icon('settings', 14)} Réglages › Automatisation</button>
    </div></details>`;
}

const SETTINGS_MENU: { id: SettingsSection; icon: IconName; label: string }[] = [
  { id: 'networks', icon: 'share', label: 'Apps des réseaux' },
  { id: 'claude', icon: 'sparkles', label: 'Claude' },
  { id: 'comments', icon: 'message', label: 'Commentaires' },
  { id: 'auto', icon: 'clock', label: 'Automatisation' },
  { id: 'models', icon: 'download', label: 'Installation' },
];

function settingsSidebar(section: string) {
  return `
    <div class="side-head"><h2>Réglages</h2><p>Propres à ce Mac : les apps des réseaux, comment Claude travaille, les réponses aux commentaires, ce qui tourne tout seul, ce qui est installé (outils, moteur vidéo, modèles d’IA).</p></div>
    <div class="side-group">
      ${SETTINGS_MENU.map((m) => item(`data-settings-section="${m.id}"`, m.icon, m.label, section === m.id)).join('')}
    </div>`;
}

const LONG_DATE = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

/** Barre du haut : où l'on est, et si le pilote automatique tourne. */
function topbar() {
  const r = app.route;
  const p = currentProject();
  const label = (page: ProjectPage) => PROJECT_MENU.find((it) => it.page === menuOf(page))?.label ?? '';
  const crumb: [string, string] =
    r.view === 'project' && p && r.page === 'media' && openFolder(p) !== ALL
      ? [`${p.name} / Médiathèque`, openFolder(p) === NONE ? 'Sans dossier' : (folderName(p, openFolder(p)) ?? '')]
    : r.view === 'project' && p ? [p.name, label(r.page)]
    : r.view === 'planning' ? ['', `Planning · aujourd’hui, ${LONG_DATE.format(app.overview ? new Date(app.overview.now) : new Date())}`]
    : r.view === 'drafts' ? ['', 'Aujourd’hui']
    : r.view === 'assistant' ? ['', 'Iris']
    : r.view === 'settings' ? ['Réglages', SETTINGS_MENU.find((m) => m.id === (r.section ?? 'networks'))?.label ?? '']
    : ['', ''];
  return `<div class="crumb">${crumb[0] ? `<span class="crumb-parent">${esc(crumb[0])}</span><span class="crumb-sep" aria-hidden="true">/</span>` : ''}<span>${esc(crumb[1])}</span></div><span id="upd-slot">${updatePill()}</span><span id="inst-slot">${installPill()}</span>${autoPill()}`;
}

let shellRoute = '';

export function renderShell() {
  const route = app.route;
  document.body.dataset.view = route.view === 'project' && (route.page === 'atelier' || route.page === 'identity') ? route.page : route.view;
  $('#rail').innerHTML = rail();
  // Le détail de l'installation reste ouvert quand la barre se redessine, pas quand on change de page.
  const here = JSON.stringify(route);
  const instOpen = !!document.querySelector('#inst-slot details[open]') && here === shellRoute;
  const updOpen = !!document.querySelector('#upd-slot details[open]') && here === shellRoute;
  shellRoute = here;
  $('#topbar').innerHTML = topbar();
  if (instOpen) document.querySelector('#inst-slot details')?.setAttribute('open', '');
  if (updOpen) document.querySelector('#upd-slot details')?.setAttribute('open', '');
  const r = app.route;
  const p = currentProject();
  $('#sidebar').innerHTML =
    r.view === 'project' && p ? projectSidebar(p, r.page)
    : r.view === 'planning' ? planningSidebar()
    : r.view === 'drafts' ? draftsSidebar()
    : r.view === 'assistant' ? chatSidebar()
    : settingsSidebar(r.view === 'settings' ? r.section ?? 'networks' : 'networks');
  syncIris();
}
