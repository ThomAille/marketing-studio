import { listen } from '@tauri-apps/api/event';
import { revealItemInDir } from '@tauri-apps/plugin-opener';
import { api, type Item, type RunSummary } from './api';
import { PLATFORM_LABEL, addDays, esc, plainHook, setTimezone, todayIso } from './format';
import { icon } from './icons';
import { app, currentMonth, loadCore, loadMonth, rerender, toast } from './state';
import { alertsView, drawerView, logView, skippedView, videoTodoRows, type VideoTodo } from './views';
import { draftList } from './drafts';
import { lanesView, rangeTitle, weekChips, weekSummary } from './lanes';
import { inMonth, monthSpanLabel, monthTitle, monthView } from './month';
import { shortName } from './shell';
import { videoLeaves, whenMenu } from './when';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const allItems = (): Item[] => [
  ...(app.overview?.days.flatMap((d) => d.items) ?? []),
  ...(app.month?.days.flatMap((d) => d.items) ?? []),
  ...(app.overview?.skipped ?? []),
  ...(app.overview?.toPublish ?? []),
];
const findItem = (key: string) => allItems().find((i) => i.key === key) ?? null;

/** Formulaires « C'est publié » ouverts : `<clé du post>|<réseau>` → adresse du post en cours de saisie (gardée au rafraîchissement). */
const byHand = new Map<string, string>();

const homeShort = (path: string) => path.replace(/^\/Users\/[^/]+/, '~');

/** Réseaux réglés pour la langue du post dans son projet. */
const projectPlatforms = (item: Item): string[] => {
  const project = app.projects.find((p) => p.id === item.gameId);
  return project?.languages.find((l) => l.lang === item.language)?.platforms ?? project?.platforms ?? app.health?.platforms ?? [];
};
/** Réseaux d'un post : ceux où il est programmé, sinon ceux de son projet. */
const platformsOf = (item: Item): string[] => (item.platforms.length ? item.platforms : projectPlatforms(item));

async function downloadVideo(key: string) {
  const item = findItem(key);
  if (!item) return;
  try {
    const path = await api.downloadVideo(item.unit, item.postId, item.slot);
    void revealItemInDir(path);
    toast(`Vidéo enregistrée : ${homeShort(path)}`);
  } catch (e) {
    toast(String(e), 'error');
  }
}

export function renderPlanning() {
  const ov = app.overview;
  if (ov) setTimezone(ov.timezone);
  const month = app.scale === 'month';
  // Les jours affichés : la semaine (celle d'Aujourd'hui) ou le mois, chargé à part.
  const src = month ? app.month : ov;
  const first = app.monthFirst ?? currentMonth();
  const visible = (id: string) => !app.hidden.has(id);
  const thisWeek = app.weekStart === null;
  const shown = app.projects.filter((p) => visible(p.id));
  const all = src ? weekChips(src, draftList(), platformsOf).filter((c) => visible(c.gameId)) : [];
  const chips = month ? inMonth(all, first) : all;
  // Le filtre : tous les projets, ou un seul (les autres passent dans `hidden`, comme partout dans l'app).
  const only = shown.length === 1 && app.projects.length > 1 ? shown[0].id : app.hidden.size ? '?' : '';
  const seg = app.projects.length > 1
    ? `<div class="seg" role="group" aria-label="Projets affichés"><button class="${only === '' ? 'on' : ''}" data-only="">Tous</button>${app.projects
        .map((p) => `<button class="${only === p.id ? 'on' : ''}" data-only="${esc(p.id)}" style="--project:${esc(p.color)}"><span class="project-dot"></span>${esc(shortName(p.name))}</button>`)
        .join('')}</div>`
    : '';
  const scale = `<div class="seg" role="group" aria-label="Afficher"><button class="${month ? '' : 'on'}" data-plan-scale="week">Semaine</button><button class="${month ? 'on' : ''}" data-plan-scale="month">Mois</button></div>`;
  const nav = month
    ? `<button class="icon-btn" data-plan-month="-1" aria-label="Mois précédent">${icon('left', 16)}</button>
        <button data-plan-month="today" ${app.monthFirst === null ? 'disabled' : ''}>Aujourd’hui</button>
        <button class="icon-btn" data-plan-month="1" aria-label="Mois suivant">${icon('right', 16)}</button>`
    : `<button class="icon-btn" data-week="-7" aria-label="Semaine précédente">${icon('left', 16)}</button>
        <button data-week="today" ${thisWeek ? 'disabled' : ''}>Aujourd’hui</button>
        <button class="icon-btn" data-week="7" aria-label="Semaine suivante">${icon('right', 16)}</button>`;
  const title = month ? monthTitle(first) : ov ? rangeTitle(ov) : '…';
  $('#view-planning').innerHTML = `<div class="page planning wide">
    <header class="page-head">
      <div><p class="eyebrow">Tous les projets${!month && thisWeek ? ' · aujourd’hui au milieu' : ''}</p><h1>${esc(title)}</h1>
        <p class="lead">${month ? 'Chaque jour montre ses posts, de la couleur de leur projet. Clique un jour pour voir sa semaine.' : 'Chaque post montre son visuel, son heure et à qui revient le dernier geste.'}</p></div>
      <div class="page-actions week-nav">${scale}${seg}${nav}</div>
    </header>
    ${src ? weekSummary(chips, month ? monthSpanLabel(first) : undefined) : ''}
    <section aria-label="${month ? 'Posts du mois' : 'Posts de la semaine'}">${month ? (src ? monthView(src, first, all) : '<p class="muted">Chargement du mois…</p>') : ov ? lanesView(ov, shown, chips) : ''}</section>
    <section class="skipped">${ov ? skippedView(ov.skipped) : ''}</section>
  </div>`;
  renderDrawer();
}

/** Les vidéos à publier toi-même, une par réseau, avec leur ligne (le tri d'Aujourd'hui). */
export function videoRows(): VideoTodo[] {
  const ov = app.overview;
  const h = app.health;
  if (!ov) return [];
  return videoTodoRows(ov, todayIso(ov.now), byHand, (net, account) => !!h?.direct.connections[net]?.[account]);
}

/** Ce qui empêche de publier (comptes, passage automatique, autre version de l'app) : affiché dans Aujourd'hui. */
export const alertsSection = () => (app.health ? alertsView(app.health, app.projects) : '');

/** Posts en cours de renvoi sur X (le bouton attend la fin, 1 à 3 minutes). */
const resending = new Set<string>();
/** Champs « adresse du post X » ouverts (publié par toi) : clé du post → adresse en cours de saisie. */
const xHand = new Map<string, string>();

/** « Changer le moment » d'une vidéo pas encore partie (when.ts) ; ses traductions suivent la langue principale. */
function itemWhen(item: Item): string {
  const p = app.projects.find((x) => x.id === item.gameId);
  if (!p || item.locale || !(item.status === 'planned' || item.status === 'scheduled' || item.status === 'failed')) return '';
  const queue = p.validation === 'auto';
  return whenMenu({
    gameId: p.id, id: item.postId, format: 'video', state: 'validated', when: queue && item.status === 'planned' ? null : item.slot, queue, back: !queue, ...videoLeaves(p),
    outside: Object.values(item.direct).some((d) => d.unlinked && d.state === 'scheduled'),
  });
}

/** `force` : redessine même si la vidéo de la fiche joue (un geste de l'utilisateur). */
export function renderDrawer(force = false) {
  const drawer = $('#drawer');
  const item = app.openKey ? findItem(app.openKey) : null;
  document.body.classList.toggle('drawer-open', !!item);
  document.querySelectorAll('.pc.open').forEach((el) => el.classList.remove('open'));
  if (item) document.querySelector(`.pc[data-open="${CSS.escape(item.key)}"]`)?.classList.add('open');
  if (!item) {
    drawer.innerHTML = '';
    return;
  }
  const video = drawer.querySelector('video');
  if (!force && video && !video.paused && drawer.dataset.key === item.key) return;
  drawer.dataset.key = item.key;
  drawer.innerHTML = drawerView(item, app.rendering.has(item.key), projectPlatforms(item), resending.has(item.key), xHand.get(item.key), itemWhen(item));
}

function showLog(lines: string[]) {
  const panel = $('#log');
  panel.innerHTML = logView(lines);
  panel.classList.add('show');
}

async function reloadWeek() {
  await loadCore();
  rerender();
}

export function initPlanning(refresh: () => Promise<void>) {
  document.addEventListener('click', async (ev) => {
    const t = ev.target as HTMLElement;
    const open = t.closest<HTMLElement>('[data-open]');
    if (open) {
      app.openKey = open.dataset.open!;
      renderDrawer();
      return;
    }
    const download = t.closest<HTMLElement>('[data-download]');
    if (download) {
      await downloadVideo(download.dataset.download!);
      return;
    }
    const done = t.closest<HTMLElement>('[data-by-hand]');
    if (done) {
      const key = done.dataset.byHand!;
      byHand.set(key, byHand.get(key) ?? '');
      rerender();
      document.querySelector<HTMLInputElement>(`[data-by-hand-url="${CSS.escape(key)}"]`)?.focus();
      return;
    }
    const xOpen = t.closest<HTMLElement>('[data-x-hand]')?.dataset.xHand;
    if (xOpen) {
      xHand.set(xOpen, xHand.get(xOpen) ?? '');
      renderDrawer(true);
      document.querySelector<HTMLInputElement>(`[data-x-hand-url="${CSS.escape(xOpen)}"]`)?.focus();
      return;
    }
    const xCancel = t.closest<HTMLElement>('[data-x-hand-cancel]')?.dataset.xHandCancel;
    if (xCancel) {
      xHand.delete(xCancel);
      renderDrawer(true);
      return;
    }
    const cancel = t.closest<HTMLElement>('[data-by-hand-cancel]');
    if (cancel) {
      byHand.delete(cancel.dataset.byHandCancel!);
      rerender();
      return;
    }
    const copy = t.closest<HTMLElement>('[data-copy]');
    if (copy) {
      ev.preventDefault();
      await navigator.clipboard.writeText(document.querySelector(`[data-caption="${copy.dataset.copy}"]`)?.textContent ?? '');
      toast('Texte copié');
      return;
    }
    const skip = t.closest<HTMLElement>('[data-skip]');
    const unskip = t.closest<HTMLElement>('[data-unskip]');
    if (skip || unskip) {
      const item = findItem((skip ?? unskip)!.dataset[skip ? 'skip' : 'unskip']!);
      if (!item) return;
      try {
        if (skip) await api.skip(item.unit, item.postId);
        else await api.unskip(item.unit, item.postId);
        toast(skip ? `« ${plainHook(item.hook)} » ne sera pas publié. Le créneau sera repris au prochain passage.` : 'Remis dans la file');
        app.openKey = null;
      } catch (e) {
        toast(String(e), 'error');
      }
      await refresh();
      return;
    }
    const scale = t.closest<HTMLElement>('[data-plan-scale]');
    if (scale) {
      app.scale = scale.dataset.planScale === 'month' ? 'month' : 'week';
      localStorage.setItem('plan-scale', app.scale);
      rerender();
      if (app.scale === 'month') {
        await loadMonth();
        rerender();
      }
      return;
    }
    const month = t.closest<HTMLElement>('[data-plan-month]');
    if (month) {
      const step = month.dataset.planMonth!;
      if (step === 'today') app.monthFirst = null;
      else {
        const d = new Date(`${app.monthFirst ?? currentMonth()}T12:00:00Z`);
        d.setUTCDate(1);
        d.setUTCMonth(d.getUTCMonth() + Number(step));
        app.monthFirst = d.toISOString().slice(0, 10);
      }
      await loadMonth();
      rerender();
      return;
    }
    // Un jour du mois : sa semaine, ce jour en troisième colonne (comme aujourd'hui dans la semaine par défaut).
    const weekOf = t.closest<HTMLElement>('[data-week-of]');
    if (weekOf) {
      const day = weekOf.dataset.weekOf!;
      app.scale = 'week';
      localStorage.setItem('plan-scale', 'week');
      app.weekStart = app.overview && day === todayIso(app.overview.now) ? null : addDays(day, -2);
      await reloadWeek();
      return;
    }
    const week = t.closest<HTMLElement>('[data-week]');
    if (week) {
      const step = week.dataset.week!;
      app.weekStart = step === 'today' ? null : addDays(app.overview?.days[0]?.date ?? todayIso(new Date().toISOString()), Number(step));
      await reloadWeek();
      return;
    }
    const only = t.closest<HTMLElement>('[data-only]');
    if (only) {
      const id = only.dataset.only!;
      app.hidden = new Set(id ? app.projects.filter((p) => p.id !== id).map((p) => p.id) : []);
      localStorage.setItem('hidden-projects', JSON.stringify([...app.hidden]));
      rerender();
      return;
    }
    const toggle = t.closest<HTMLElement>('[data-toggle-project]');
    if (toggle) {
      const id = toggle.dataset.toggleProject!;
      if (app.hidden.has(id)) app.hidden.delete(id);
      else app.hidden.add(id);
      localStorage.setItem('hidden-projects', JSON.stringify([...app.hidden]));
      rerender();
      return;
    }
    if (t.closest('[data-run]')) {
      app.running = true;
      app.liveLog = [];
      rerender();
      try {
        await api.runNow();
      } catch (e) {
        app.running = false;
        toast(String(e), 'error');
        rerender();
      }
      return;
    }
    const resend = t.closest<HTMLElement>('[data-resend-x]')?.dataset.resendX;
    if (resend) {
      if (resending.has(resend)) return;
      resending.add(resend);
      renderDrawer();
      try {
        toast(await api.resendX(resend));
      } catch (e) {
        toast(`X : ${String(e)}`, 'error');
      } finally {
        resending.delete(resend);
        await refresh();
      }
      return;
    }
    const action = t.closest<HTMLElement>('[data-action]')?.dataset.action;
    if (action === 'close') {
      app.openKey = null;
      renderDrawer();
    } else if (action === 'render' && app.openKey) {
      const item = findItem(app.openKey);
      if (!item) return;
      app.rendering.add(item.key);
      renderDrawer();
      try {
        await api.render(item.unit, item.postId);
        toast('Vidéo prête');
      } catch (e) {
        toast(String(e), 'error');
      } finally {
        app.rendering.delete(item.key);
        await refresh();
      }
    } else if (action === 'install' || action === 'uninstall') {
      try {
        if (action === 'install') await api.installSchedule();
        else await api.uninstallSchedule();
        toast(action === 'install' ? `Passage quotidien activé à ${app.health?.dailyRunTime ?? ''}` : 'Passage quotidien désactivé');
      } catch (e) {
        toast(String(e), 'error');
      }
      await refresh();
    } else if (action === 'music' && app.health) {
      void revealItemInDir(app.health.musicDir);
    } else if (action === 'log') {
      showLog(app.running ? app.liveLog : (app.health?.lastRun?.lines ?? []));
    } else if (action === 'close-log') {
      $('#log').classList.remove('show');
    }
  });

  document.addEventListener('input', (ev) => {
    const input = (ev.target as HTMLElement).closest<HTMLInputElement>('[data-by-hand-url]');
    if (input) byHand.set(input.dataset.byHandUrl!, input.value);
    const x = (ev.target as HTMLElement).closest<HTMLInputElement>('[data-x-hand-url]');
    if (x) xHand.set(x.dataset.xHandUrl!, x.value);
  });
  document.addEventListener('submit', async (ev) => {
    const form = ev.target as HTMLFormElement;
    const xKey = form.dataset.xHandForm;
    if (xKey) {
      ev.preventDefault();
      const url = (xHand.get(xKey) ?? '').trim();
      try {
        await api.markXPublished(xKey, url || null);
        xHand.delete(xKey);
        toast(url ? 'Publié sur X : son adresse est enregistrée' : 'Publié sur X : l’app ne l’enverra plus');
      } catch (e) {
        toast(String(e), 'error');
        return;
      }
      await refresh();
      renderDrawer(true);
      return;
    }
    const key = form.dataset.byHandForm;
    if (!key) return;
    ev.preventDefault();
    const [itemKey, net] = key.split('|');
    const item = findItem(itemKey);
    if (!item) return;
    const url = (byHand.get(key) ?? '').trim();
    try {
      await api.markPublished(item.unit, item.postId, net, url || null);
      byHand.delete(key);
      toast(`« ${plainHook(item.hook)} » est publié sur ${PLATFORM_LABEL[net] ?? net}`);
    } catch (e) {
      toast(String(e), 'error');
      return;
    }
    await refresh();
  });

  $('#scrim').addEventListener('click', () => {
    app.openKey = null;
    renderDrawer();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      app.openKey = null;
      renderDrawer();
      $('#log').classList.remove('show');
    }
  });

  void listen<string>('run-log', (ev) => {
    app.liveLog.push(ev.payload);
    if (app.running && app.route.view === 'planning') rerender();
    if ($('#log').classList.contains('show') && app.running) showLog(app.liveLog);
  });
  void listen<RunSummary>('run-finished', async (ev) => {
    app.running = false;
    const n = ev.payload.errors.length;
    toast(n ? `Passage terminé avec ${n} problème${n > 1 ? 's' : ''} (voir le journal)` : 'Passage terminé', n ? 'error' : 'info');
    await refresh();
  });
}
