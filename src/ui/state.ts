import {
  api, type Health, type Overview, type Profile, type ProfileAccounts, type Project, type ReviewStats, type Strategy,
} from './api';

export type ProjectPage =
  | 'overview' | 'positioning' | 'content' | 'calendar' | 'launch' | 'growth' | 'review'
  | 'media' | 'atelier' | 'identity' | 'voice' | 'music' | 'networks' | 'settings';

/** Les parties des Réglages, chacune sur sa page. */
export type SettingsSection = 'networks' | 'claude' | 'comments' | 'auto' | 'models';

export type Route =
  | { view: 'planning' }
  | { view: 'drafts' }
  | { view: 'assistant' }
  | { view: 'settings'; section?: SettingsSection }
  | { view: 'project'; id: string; page: ProjectPage };

function savedRoute(): Route {
  try {
    const r = JSON.parse(localStorage.getItem('route') ?? '');
    // L'ancien écran de bienvenue et la page Nouveau projet n'existent plus : on arrive sur Aujourd'hui.
    if (r && typeof r.view === 'string' && r.view !== 'welcome' && r.view !== 'new-project') return r as Route;
  } catch {
    /* première ouverture */
  }
  return { view: 'drafts' };
}

/** État partagé de l'interface. */
export const app = {
  route: savedRoute(),
  overview: null as Overview | null,
  health: null as Health | null,
  accounts: null as ProfileAccounts[] | null,
  profiles: null as Profile[] | null,
  projects: [] as Project[],
  strategy: null as Strategy | null,
  strategyFor: '',
  stats: null as ReviewStats | null,
  weekStart: null as string | null,
  hidden: new Set<string>(JSON.parse(localStorage.getItem('hidden-projects') ?? '[]') as string[]),
  openKey: null as string | null,
  rendering: new Set<string>(),
  running: false,
  liveLog: [] as string[],
  /** Langues en cours de traduction : « jeu@lang ». */
  translating: new Set<string>(),
  editingProduct: null as string | null,
  draftChannel: 'all',
};

let renderer: () => void = () => {};
let routeHook: () => void = () => {};
export const setRenderer = (fn: () => void, onRoute: () => void) => {
  renderer = fn;
  routeHook = onRoute;
};
export const rerender = () => renderer();

export function go(route: Route) {
  app.route = route;
  localStorage.setItem('route', JSON.stringify(route));
  renderer();
  routeHook();
}

export const goProject = (id: string, page: ProjectPage = 'overview') => go({ view: 'project', id, page });

export const currentProject = (): Project | null => {
  const r = app.route;
  return r.view === 'project' ? (app.projects.find((p) => p.id === r.id) ?? null) : null;
};

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

export const toast = (msg: string, kind: 'info' | 'error' = 'info') => {
  const el = $('#toast');
  el.textContent = msg;
  el.className = `toast show ${kind}`;
  window.clearTimeout((el as unknown as { _t: number })._t);
  (el as unknown as { _t: number })._t = window.setTimeout(() => (el.className = 'toast'), kind === 'error' ? 7000 : 3500);
};

const quiet = async <T>(p: Promise<T>): Promise<T | null> => {
  try {
    return await p;
  } catch (e) {
    toast(String(e), 'error');
    return null;
  }
};

export async function loadCore() {
  const [overview, health, projects] = await Promise.all([
    quiet(api.overview(app.weekStart)),
    quiet(api.health()),
    quiet(api.projects()),
  ]);
  if (overview) app.overview = overview;
  if (health) app.health = health;
  if (projects) app.projects = projects;
}

export async function loadAccounts() {
  if (!app.health?.apiKey) {
    app.accounts = [];
    app.profiles = [];
    return;
  }
  app.accounts = (await quiet(api.accounts())) ?? [];
  try {
    app.profiles = await api.uploadProfiles();
  } catch {
    app.profiles = [];
  }
}

/** Sections du projet affiché (et chiffres du bilan quand on le regarde). */
export async function loadStrategy() {
  const p = currentProject();
  if (!p) return;
  if (app.strategyFor !== p.id) {
    app.strategy = null;
    app.stats = null;
  }
  app.strategyFor = p.id;
  app.strategy = (await quiet(api.strategy(p.id))) ?? app.strategy;
  rerender();
  if (app.route.view === 'project' && (app.route.page === 'review' || app.route.page === 'overview')) {
    app.stats = (await quiet(api.reviewStats(p.id))) ?? app.stats;
    rerender();
  }
}
