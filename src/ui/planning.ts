import { listen } from '@tauri-apps/api/event';
import { revealItemInDir } from '@tauri-apps/plugin-opener';
import { api, type Item, type RunSummary } from './api';
import { addDays, esc, plainHook, setTimezone, todayIso, weekRange } from './format';
import { icon } from './icons';
import { app, loadCore, rerender, toast } from './state';
import { alertsView, drawerView, logView, skippedView, toPublishView } from './views';
import { reserveView, setOpenTile, weekLead, weekView, type Extra } from './week';
import { draftList } from './drafts';
import { postHandRows, postTile } from './posts';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const allItems = (): Item[] => [
  ...(app.overview?.days.flatMap((d) => d.items) ?? []),
  ...(app.overview?.skipped ?? []),
  ...(app.overview?.toPublish ?? []),
];
const findItem = (key: string) => allItems().find((i) => i.key === key) ?? null;

/** Formulaires « C'est publié » ouverts : clé du post → adresse du Reel en cours de saisie (gardée au rafraîchissement). */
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
  const h = app.health;
  const visible = (id: string) => !app.hidden.has(id);
  const thisWeek = !ov || ov.weekStart === todayIso(ov.now);
  setOpenTile(app.openKey);
  const colors = new Map(app.projects.map((p) => [p.id, p.color]));
  // Posts texte et carrousels : ceux qui ont une heure cette semaine, dans les projets affichés.
  const today = ov ? todayIso(ov.now) : '';
  const week = new Set(ov?.days.map((d) => d.date) ?? []);
  const posts = draftList().filter((d) => d.post && d.localDate && week.has(d.localDate) && visible(d.gameId));
  const extras = (date: string): Extra[] => posts.filter((d) => d.localDate === date).map((d) => ({ time: d.localTime ?? '', html: postTile(d, today) }));
  const others = posts.map((d) => ({ net: d.channel, done: d.status === 'done' }));
  $('#view-planning').innerHTML = `<div class="page planning">
    <header class="page-head">
      <div><p class="eyebrow">Planning · tous les projets</p><h1>${ov ? esc(weekRange(ov.weekStart)) : '…'}</h1>
        <p class="lead">${ov ? esc(weekLead(ov, visible, platformsOf, others)) : ''}</p></div>
      <div class="page-actions week-nav">
        <button class="icon-btn" data-week="-7" aria-label="Semaine précédente">${icon('left', 16)}</button>
        <button data-week="today" ${thisWeek ? 'disabled' : ''}>Cette semaine</button>
        <button class="icon-btn" data-week="7" aria-label="Semaine suivante">${icon('right', 16)}</button>
      </div>
    </header>
    <section class="week" aria-label="Posts de la semaine">${ov ? weekView(ov, visible, platformsOf, extras) : ''}</section>
    ${h && ov ? reserveView(h, visible, ov.now, colors) : ''}
    <section class="skipped">${ov ? skippedView(ov.skipped) : ''}</section>
  </div>`;
  renderDrawer();
}

/** Ce qui attend ta main (vidéos et posts dont l'heure est venue) : affiché dans Aujourd'hui. */
export function handSection() {
  const ov = app.overview;
  const h = app.health;
  if (!ov) return '';
  const today = todayIso(ov.now);
  return toPublishView(ov, today, byHand, (net, account) => !!h?.direct.connections[net]?.[account], postHandRows(draftList(), today, Date.parse(ov.now)));
}

/** Ce qui empêche de publier (comptes, passage automatique, autre version de l'app) : affiché dans Aujourd'hui. */
export const alertsSection = () => (app.health ? alertsView(app.health, app.accounts, app.projects) : '');

export function renderDrawer() {
  const drawer = $('#drawer');
  const item = app.openKey ? findItem(app.openKey) : null;
  document.body.classList.toggle('drawer-open', !!item);
  document.querySelectorAll('.tile.open').forEach((el) => el.classList.remove('open'));
  if (item) document.querySelector(`.tile[data-open="${CSS.escape(item.key)}"]`)?.classList.add('open');
  if (!item) {
    drawer.innerHTML = '';
    return;
  }
  const video = drawer.querySelector('video');
  if (video && !video.paused && drawer.dataset.key === item.key) return;
  drawer.dataset.key = item.key;
  drawer.innerHTML = drawerView(item, app.rendering.has(item.key), projectPlatforms(item));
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

export function initPlanning(refresh: (withAccounts?: boolean) => Promise<void>) {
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
    const week = t.closest<HTMLElement>('[data-week]');
    if (week) {
      const step = week.dataset.week!;
      app.weekStart = step === 'today' ? null : addDays(app.overview?.weekStart ?? todayIso(new Date().toISOString()), Number(step));
      await reloadWeek();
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
  });
  document.addEventListener('submit', async (ev) => {
    const form = ev.target as HTMLFormElement;
    const key = form.dataset.byHandForm;
    if (!key) return;
    ev.preventDefault();
    const item = findItem(key);
    if (!item) return;
    const url = (byHand.get(key) ?? '').trim();
    try {
      await api.markInstagramPublished(item.unit, item.postId, url || null);
      byHand.delete(key);
      toast(`« ${plainHook(item.hook)} » est publié sur Instagram`);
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
    await refresh(true);
  });
}
