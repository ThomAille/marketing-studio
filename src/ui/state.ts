import {
  api, type Health, type Overview, type Project, type ReviewStats, type Strategy,
} from './api';

export type ProjectPage =
  | 'overview' | 'knowledge' | 'positioning' | 'content' | 'calendar' | 'launch' | 'growth' | 'review'
  | 'media' | 'atelier' | 'identity' | 'voice' | 'music' | 'networks' | 'settings';

/** Les parties des Réglages, chacune sur sa page. */
export type SettingsSection = 'networks' | 'claude' | 'comments' | 'auto' | 'models' | 'online' | 'about';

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
  projects: [] as Project[],
  strategy: null as Strategy | null,
  strategyFor: '',
  stats: null as ReviewStats | null,
  weekStart: null as string | null,
  /** Le Planning : la semaine (une ligne par projet) ou le mois (un calendrier). */
  scale: (localStorage.getItem('plan-scale') === 'month' ? 'month' : 'week') as 'week' | 'month',
  /** Le mois affiché (AAAA-MM-01, null : le mois en cours) et ses posts, chargés à part : Aujourd'hui garde sa semaine. */
  monthFirst: null as string | null,
  month: null as Overview | null,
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

/** La semaine par défaut : aujourd'hui au milieu (deux jours avant, quatre après). */
const centeredWeek = () => {
  const d = new Date(app.overview?.now ?? Date.now());
  d.setDate(d.getDate() - 2);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Le mois en semaines entières, du lundi au dimanche : premier jour affiché et nombre de jours (35 ou 42, 28 parfois). */
export function monthSpan(first: string) {
  const d = new Date(`${first}T12:00:00Z`);
  const lead = (d.getUTCDay() + 6) % 7;
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12));
  const trail = 6 - ((last.getUTCDay() + 6) % 7);
  return { start: new Date(d.getTime() - lead * 86_400_000).toISOString().slice(0, 10), days: lead + last.getUTCDate() + trail };
}

/** Le premier du mois en cours, à l'heure du studio. */
export const currentMonth = () => `${(app.overview?.now ?? new Date().toISOString()).slice(0, 7)}-01`;

/** Les posts du mois affiché dans le Planning. */
export async function loadMonth() {
  const { start, days } = monthSpan(app.monthFirst ?? currentMonth());
  const month = await quiet(api.overview(start, days));
  if (month) app.month = month;
}

export async function loadCore() {
  const [overview, health, projects] = await Promise.all([
    quiet(api.overview(app.weekStart ?? centeredWeek())),
    quiet(api.health()),
    quiet(api.projects()),
    app.scale === 'month' && app.route.view === 'planning' ? loadMonth() : null,
  ]);
  if (overview) app.overview = overview;
  if (health) app.health = health;
  if (projects) app.projects = projects;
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
