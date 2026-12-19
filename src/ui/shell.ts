import type { Project } from './api';
import { chatSidebar } from './chat';
import { esc, fileUrl, languagesLine } from './format';
import { icon, type IconName } from './icons';
import { librarySubnav } from './libraryView';
import { app, currentProject, type ProjectPage, type SettingsSection } from './state';
import { draftList, turnCount } from './drafts';
import { hasRelease, makesVideos, statusLabel } from './kinds';
import { postStep } from './lexicon';
import { installPill } from './setup';
import { updatePill } from './update';
import { appsToSetUp, toConnect } from './networksPage';
import { createButton } from './createView';
import { syncIris } from './iris';
import { mountIsland } from './island';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

/** La marque d'un projet dans une pastille : son logo s'il en a un (Identité › Logo), sinon ses initiales. */
export function projectMark(p: Pick<Project, 'name' | 'logo'>) {
  const url = fileUrl(p.logo ?? null);
  return url ? `<img class="mark-logo" src="${esc(url)}" alt="" draggable="false" />` : esc(initials(p.name));
}

/** « Qui a tué le Roi ? » → QR, « Odyssea » → O. */
export function initials(name: string) {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter((w) => w.length > 2);
  if (words.length < 2) return (words[0] ?? name).charAt(0).toUpperCase();
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase();
}

const railBtn = (view: string, ic: IconName, label: string, title = label) =>
  `<button class="rail-btn ${app.route.view === view ? 'active' : ''}" data-go="${view}" title="${esc(title)}" aria-label="${esc(title)}"><span class="rail-ic">${icon(ic, 19)}</span><span class="rail-label">${esc(label)}</span></button>`;

/** Le nom court d'un projet sous sa pastille : « Odyssea », « Thomas », « Le Roi ». */
export function shortName(name: string) {
  const clean = name.replace(/[?!.:]/g, '').trim();
  if (clean.length <= 9) return clean;
  const words = clean.split(/\s+/);
  if (words[0].length >= 5) return words[0];
  const tail = words.slice(-2).join(' ');
  return tail.charAt(0).toUpperCase() + tail.slice(1);
}

/** Le rail : Aujourd'hui (Iris et ce qui t'attend), le planning, la conversation, puis les projets. */
function rail() {
  const turn = turnCount();
  const route = app.route;
  const soon = new Set((app.health?.runway ?? []).filter((r) => r.emptySoon > 0).map((r) => r.gameId));
  const pastilles = app.projects
    .map((p) => {
      const active = route.view === 'project' && route.id === p.id;
      const n = turnCount(p.id);
      const badge = n ? `<span class="rail-count" title="${n} à faire">${n}</span>` : soon.has(p.id) ? '<span class="alert"></span>' : '';
      return `<button class="rail-proj ${active ? 'active' : ''} ${p.active ? '' : 'paused'}" style="--project:${esc(p.color)}" data-go-project="${esc(p.id)}" title="${esc(p.name)}" aria-label="${esc(p.name)}"><span class="pastille ${p.logo ? 'has-logo' : ''}">${projectMark(p)}${badge}</span><span class="rail-label">${esc(shortName(p.name))}</span></button>`;
    })
    .join('');
  return `
    <button class="rail-btn rail-today ${route.view === 'drafts' ? 'active' : ''}" data-go="drafts" title="Aujourd’hui : ce qui t’attend" aria-label="Aujourd’hui">
      <span class="rail-ic"><nakiros-iris bare still aria-hidden="true"></nakiros-iris>${turn ? `<span class="rail-count">${turn}</span>` : ''}</span></button>
    ${railBtn('planning', 'calendar', 'Planning', 'Le planning de tous les projets, à la semaine ou au mois')}
    ${railBtn('assistant', 'message', 'Discuter', 'Discuter avec Iris')}
    <div class="rail-sep"></div>
    <div class="rail-projects">${pastilles}</div>
    <button class="rail-btn rail-add" data-new-project title="Nouveau projet" aria-label="Nouveau projet"><span class="rail-ic">${icon('plus', 18)}</span><span class="rail-label">Nouveau</span></button>
    <div class="rail-spacer"></div>
    ${railBtn('settings', 'settings', 'Réglages')}`;
}

const item = (attrs: string, ic: IconName, label: string, active: boolean, trailing = '') =>
  `<button class="side-item ${active ? 'active' : ''}" ${attrs}>${icon(ic, 15)}<span class="label">${esc(label)}</span>${trailing}</button>`;

/**
 * Ce qu'Iris sait (l'ancienne Stratégie) : une question en clair par onglet, chacune construite
 * avec une méthode OpenClaudia (`section` : son fichier construit, `method` : son nom, cité en petit).
 */
export const STRATEGY_TABS: { page: ProjectPage; label: string; question: string; method: string; section: string }[] = [
  { page: 'positioning', label: 'Pour qui, pourquoi toi', question: 'Pour qui, et pourquoi toi ?', method: 'positionnement', section: 'positioning' },
  { page: 'content', label: 'Quoi raconter', question: 'Quoi raconter, et à quel rythme ?', method: 'stratégie de contenu', section: 'content' },
  { page: 'calendar', label: 'Idées en réserve', question: 'Quelles idées en réserve ?', method: 'calendrier éditorial', section: 'ideas' },
  { page: 'launch', label: 'Le lancement', question: 'Comment le lancer ?', method: 'plan de lancement', section: 'launch' },
  { page: 'growth', label: 'L’objectif', question: 'Quel objectif ?', method: 'stratégie de croissance', section: 'growth' },
];
export const STRATEGY_PAGES = new Set<string>(STRATEGY_TABS.map((t) => t.page));
/** Les onglets de ce projet : Lancement seulement pour ce qui sort (jeu, logiciel) ou s'il est déjà construit. */
export const strategyTabs = (p: Project) => STRATEGY_TABS.filter((t) => t.page !== 'launch' || hasRelease(p.kind) || p.sections.includes('launch'));
/** Combien d'onglets de la Stratégie sont construits : « 3 / 5 ». */
export const strategyCount = (p: Project) => {
  const tabs = strategyTabs(p);
  return { built: tabs.filter((t) => p.sections.includes(t.section)).length, total: tabs.length };
};

/** Les onglets de l'Identité : Visuel, et Voix off et Musique pour un projet qui fait des vidéos. */
export const identityTabs = (p: Project, on: 'identity' | 'voice' | 'music') =>
  makesVideos(p.formats)
    ? `<nav class="tabs" aria-label="Identité">${([['identity', 'palette', 'Visuel'], ['voice', 'mic', 'Voix off'], ['music', 'music', 'Musique']] as const)
        .map(([page, ic, label]) => `<button class="tab ${on === page ? 'on' : ''}" data-page="${page}">${icon(ic, 13)} ${label}</button>`)
        .join('')}</nav>`
    : '';

/** Le menu d'un projet : sept entrées, dans l'ordre du travail (les réseaux sont dans Réglages du projet). */
export const PROJECT_MENU: { page: ProjectPage | 'strategy'; icon: IconName; label: string }[] = [
  { page: 'overview', icon: 'overview', label: 'Accueil' },
  { page: 'atelier', icon: 'board', label: 'Contenus' },
  { page: 'strategy', icon: 'target', label: 'Ce qu’Iris sait' },
  { page: 'media', icon: 'image', label: 'Médiathèque' },
  { page: 'identity', icon: 'palette', label: 'Identité' },
  { page: 'review', icon: 'chart', label: 'Échos' },
  { page: 'settings', icon: 'sliders', label: 'Réglages du projet' },
];

/** L'entrée du menu qui correspond à une page (les onglets de la Stratégie, la Voix et la Musique dans l'Identité). */
export const menuOf = (page: ProjectPage) =>
  STRATEGY_PAGES.has(page) || page === 'knowledge' ? 'strategy' : page === 'voice' || page === 'music' ? 'identity' : page === 'networks' ? 'settings' : page;

function projectSidebar(p: Project, page: ProjectPage) {
  const usable = p.media.filter((m) => m.usable).length;
  const waiting = draftList().filter((d) => d.gameId === p.id && d.post && postStep(d) === 'valider').length;
  const trailing = (it: (typeof PROJECT_MENU)[number]) => {
    if (it.page === 'strategy') {
      const c = strategyCount(p);
      return c.built < c.total
        ? `<span class="who-chip you side-chip" title="Questions auxquelles Iris a une réponse">${c.built} sur ${c.total}</span>`
        : `<span class="count" title="Questions auxquelles Iris a une réponse">${c.total} sur ${c.total}</span>`;
    }
    if (it.page === 'atelier') return waiting ? `<span class="count warn" title="À valider">${waiting}</span>` : '';
    if (it.page === 'media') return `<span class="count">${usable}</span>`;
    if (it.page === 'settings') {
      const missing = toConnect(p, app.health);
      return missing ? `<span class="count warn" title="${missing} réseau${missing > 1 ? 'x' : ''} à relier">${missing}</span>` : '';
    }
    return '';
  };
  const here = menuOf(page);
  return `
    <div class="side-project" style="--project:${esc(p.color)}">
      <span class="side-avatar ${p.logo ? 'has-logo' : ''}">${projectMark(p)}</span>
      <span class="side-project-text"><strong>${esc(p.name)}</strong>
        <span>${esc(statusLabel(p))} · ${esc(languagesLine(p))}${p.active ? '' : ' · en pause'}</span></span>
    </div>
    <div class="side-group">${PROJECT_MENU.map((it) =>
      item(`data-page="${it.page === 'strategy' ? 'knowledge' : it.page}"`, it.icon, it.label, here === it.page, trailing(it))
      + (it.page === 'media' && page === 'media' ? librarySubnav(p) : ''),
    ).join('')}</div>
    <div class="side-foot">
      ${createButton(p, 'magic side-create')}
    </div>`;
}

const SETTINGS_MENU: { id: SettingsSection; icon: IconName; label: string }[] = [
  { id: 'claude', icon: 'sparkles', label: 'Iris' },
  { id: 'auto', icon: 'zap', label: 'Pilote automatique' },
  { id: 'networks', icon: 'link', label: 'Apps des réseaux' },
  { id: 'models', icon: 'download', label: 'Installation' },
  { id: 'online', icon: 'globe', label: 'Passer en ligne' },
  { id: 'about', icon: 'alert', label: 'À propos' },
];

function settingsSidebar(section: string) {
  return `
    <div class="side-head"><h2>Réglages</h2><p>Le système, pour tout le studio. Ce qui touche un projet est dans ses propres Réglages.</p></div>
    <div class="side-group">
      ${SETTINGS_MENU.map((m) => {
        const missing = m.id === 'networks' ? appsToSetUp(app.health) : 0;
        const here = section === m.id || (m.id === 'auto' && section === 'comments');
        return item(`data-settings-section="${m.id}"`, m.icon, m.label, here, missing ? `<span class="who-chip you side-chip" title="App${missing > 1 ? 's' : ''} à brancher">${missing}</span>` : '');
      }).join('')}
    </div>`;
}


/** En haut, rien qu'une pastille qui flotte : l'île d'Iris au milieu, mise à jour et installation à droite.
 * Plus de titre de page : le rail et le menu de côté disent déjà où l'on est. */
function topbar() {
  return `<span></span><div id="island-slot" class="island-slot"></div>
    <div class="top-right"><span id="upd-slot">${updatePill()}</span><span id="inst-slot">${installPill()}</span></div>`;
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
  mountIsland($('#island-slot'));
  if (instOpen) document.querySelector('#inst-slot details')?.setAttribute('open', '');
  if (updOpen) document.querySelector('#upd-slot details')?.setAttribute('open', '');
  const r = app.route;
  const p = currentProject();
  $('#sidebar').innerHTML =
    r.view === 'project' && p ? projectSidebar(p, r.page)
    : r.view === 'planning' ? ''
    : r.view === 'drafts' ? ''
    : r.view === 'assistant' ? chatSidebar()
    : settingsSidebar(r.view === 'settings' ? r.section ?? 'claude' : 'claude');
  syncIris();
}
