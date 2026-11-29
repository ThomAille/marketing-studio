import { listen } from '@tauri-apps/api/event';
import { revealItemInDir } from '@tauri-apps/plugin-opener';
import { api, type Item, type RunSummary } from './api';
import { addDays, esc, plainHook, setTimezone, todayIso, weekRange } from './format';
import { app, loadCore, rerender, toast } from './state';
import { alertsView, drawerView, logView, skippedView, weekView } from './views';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const allItems = (): Item[] => [...(app.overview?.days.flatMap((d) => d.items) ?? []), ...(app.overview?.skipped ?? [])];
const findItem = (key: string) => allItems().find((i) => i.key === key) ?? null;

export function renderPlanning() {
  const ov = app.overview;
  if (ov) setTimezone(ov.timezone);
  const h = app.health;
  const auto = h?.scheduleProgram ? `Chaque jour à ${esc(h.dailyRunTime)}, les vidéos se préparent et se programment ${h.scheduleAheadDays} jours à l’avance. ` : '';
  $('#view-planning').innerHTML = `<div class="page">
    <header class="page-head">
      <div><p class="eyebrow">Planning · tous les projets</p><h1>${ov ? esc(weekRange(ov.weekStart)) : '…'}</h1>
        <p class="lead">${auto}Clique une vidéo pour la voir, relire ses textes ou la retirer.</p></div>
    </header>
    ${h ? alertsView(h, app.accounts) : ''}
    <section class="week" aria-label="Vidéos de la semaine">${ov ? weekView(ov, (id) => !app.hidden.has(id)) : ''}</section>
    <section class="skipped">${ov ? skippedView(ov.skipped) : ''}</section>
  </div>`;
  renderDrawer();
}

export function renderDrawer() {
  const drawer = $('#drawer');
  const item = app.openKey ? findItem(app.openKey) : null;
  document.body.classList.toggle('drawer-open', !!item);
  if (!item) {
    drawer.innerHTML = '';
    return;
  }
  const video = drawer.querySelector('video');
  if (video && !video.paused && drawer.dataset.key === item.key) return;
  drawer.dataset.key = item.key;
  const platforms = app.projects.find((p) => p.id === item.gameId)?.platforms ?? app.health?.platforms ?? [];
  drawer.innerHTML = drawerView(item, app.rendering.has(item.key), platforms);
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
        if (skip) await api.skip(item.gameId, item.postId);
        else await api.unskip(item.gameId, item.postId);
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
        await api.render(item.gameId, item.postId);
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
