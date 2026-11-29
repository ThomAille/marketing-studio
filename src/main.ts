import '@fontsource/geist/400.css';
import '@fontsource/geist/500.css';
import '@fontsource/geist/600.css';
import '@fontsource/geist/700.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/shell.css';
import './styles/planning.css';
import './styles/project.css';
import './styles/chat.css';
import { listen } from '@tauri-apps/api/event';
import { openUrl } from '@tauri-apps/plugin-opener';
import { api } from './ui/api';
import { focusChat, initChat, prefillChat, setChatContext, setChatSkill } from './ui/chat';
import { initDirect } from './ui/direct';
import { initDrafts, loadDrafts, renderDrafts } from './ui/drafts';
import { initEditor } from './ui/editor';
import { initPlanning, renderPlanning } from './ui/planning';
import { askPrompt, renderProjectPage } from './ui/projects';
import { buildPrompt, buildSkill } from './ui/sections';
import { initSettings, loadSettings, renderSettings } from './ui/settings';
import { renderShell } from './ui/shell';
import {
  app, currentProject, go, goProject, loadAccounts, loadCore, loadStrategy, rerender, setRenderer, toast, type ProjectPage,
} from './ui/state';

function renderAll() {
  renderShell();
  const v = app.route.view;
  if (v === 'planning') renderPlanning();
  else if (v === 'drafts') renderDrafts();
  else if (v === 'settings') renderSettings();
  else if (v === 'project' || v === 'new-project') renderProjectPage();
}

async function refresh(withAccounts = false) {
  await Promise.all([loadCore(), loadDrafts()]);
  if (app.route.view === 'project' && !currentProject()) app.route = { view: 'planning' };
  renderAll();
  if (withAccounts) {
    await loadAccounts();
    renderAll();
  }
}

/** Ce qu'il faut charger en arrivant sur une page. */
function onRoute() {
  const r = app.route;
  (document.querySelector('.main') as HTMLElement).scrollTop = 0;
  if (r.view === 'project') void loadStrategy();
  if (r.view === 'settings') void loadSettings();
  if (r.view === 'assistant') focusChat();
}

setRenderer(renderAll, onRoute);

/** Ouvre l'assistant sur un projet, avec un message prêt à envoyer (et la méthode OpenClaudia à suivre). */
function askAssistant(gameId: string | null, prompt: string, skill?: string) {
  go({ view: 'assistant' });
  void setChatContext(gameId ?? 'studio').then(() => {
    if (skill) setChatSkill(skill);
    prefillChat(prompt);
  });
}

document.addEventListener('click', async (ev) => {
  const t = ev.target as HTMLElement;
  const link = t.closest<HTMLAnchorElement>('a[data-link]');
  if (link) {
    ev.preventDefault();
    void openUrl(link.href);
    return;
  }
  const goBtn = t.closest<HTMLElement>('[data-go]');
  if (goBtn) {
    go({ view: goBtn.dataset.go as 'planning' });
    return;
  }
  const proj = t.closest<HTMLElement>('[data-go-project]');
  if (proj) {
    const id = proj.dataset.goProject!;
    const last = (localStorage.getItem(`page:${id}`) as ProjectPage | null) ?? 'overview';
    goProject(id, last);
    return;
  }
  const page = t.closest<HTMLElement>('[data-page]');
  const p = currentProject();
  if (page && p) {
    localStorage.setItem(`page:${p.id}`, page.dataset.page!);
    goProject(p.id, page.dataset.page as ProjectPage);
    return;
  }
  const scroll = t.closest<HTMLElement>('[data-scroll]');
  if (scroll) {
    document.getElementById(scroll.dataset.scroll!)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  const build = t.closest<HTMLElement>('[data-build]');
  if (build && p && app.strategy) {
    const section = build.dataset.build!;
    askAssistant(p.id, buildPrompt(section, p, app.strategy, app.stats), buildSkill(section));
    return;
  }
  if (t.closest('[data-build-next]') && p) {
    askAssistant(p.id, `Où en est ${p.name} côté marketing ? Regarde ses sections et propose-moi la prochaine chose utile à faire.`);
    return;
  }
  const ask = t.closest<HTMLElement>('[data-ask]');
  if (ask) {
    const [kind, gameId] = ask.dataset.ask!.split('|');
    askAssistant(gameId || null, askPrompt(kind, app.projects.find((x) => x.id === gameId)));
    return;
  }
  const goto = t.closest<HTMLElement>('[data-goto-planning]');
  if (goto) {
    app.hidden = new Set(app.projects.map((x) => x.id).filter((id) => id !== goto.dataset.gotoPlanning));
    localStorage.setItem('hidden-projects', JSON.stringify([...app.hidden]));
    go({ view: 'planning' });
    return;
  }
  const scan = t.closest<HTMLElement>('[data-scan]');
  if (scan) {
    const gameId = scan.dataset.scan!;
    app.scanning.add(gameId);
    rerender();
    try {
      await api.scanMedia(gameId);
      toast('Claude regarde les nouveaux visuels : compte une minute par lot de six.');
    } catch (e) {
      app.scanning.delete(gameId);
      toast(String(e), 'error');
      rerender();
    }
    return;
  }
  const productEdit = t.closest<HTMLElement>('[data-product-edit]');
  if (productEdit || t.closest('[data-product-cancel]')) {
    app.editingProduct = productEdit ? productEdit.dataset.productEdit! : null;
    rerender();
  }
});

document.addEventListener('change', async (ev) => {
  const box = ev.target as HTMLInputElement;
  const p = currentProject();
  if (p && (box.dataset.task || box.dataset.value !== undefined || box.dataset.status)) {
    try {
      if (box.dataset.task) {
        const [phase, task] = box.dataset.task.split('|');
        await api.strategyTask(p.id, Number(phase), task, box.checked);
      } else if (box.dataset.status) {
        const [section, id] = box.dataset.status.split('|');
        await api.strategyStatus(p.id, section, id, box.value);
      } else if (box.dataset.value !== undefined) {
        await api.strategyValue(p.id, box.dataset.value, box.value);
        toast('Enregistré');
      }
    } catch (e) {
      toast(String(e), 'error');
    }
    await loadStrategy();
    return;
  }
  if (box.dataset.usable) {
    const [gameId, imageId] = box.dataset.usable.split('|');
    try {
      await api.setMediaUsable(gameId, imageId, box.checked);
      toast(box.checked ? 'Visuel utilisable dans les vidéos' : 'Visuel exclu des vidéos');
    } catch (e) {
      box.checked = !box.checked;
      toast(String(e), 'error');
    }
    await refresh();
  }
});

document.addEventListener('submit', async (ev) => {
  const form = ev.target as HTMLFormElement;
  if (!form.dataset.productForm) return;
  ev.preventDefault();
  try {
    await api.productSave(form.dataset.productForm, (new FormData(form).get('markdown') as string) ?? '');
    toast('Fiche produit enregistrée');
    app.editingProduct = null;
    await refresh();
  } catch (e) {
    toast(String(e), 'error');
  }
});

void listen<{ gameId: string; added?: number; remaining?: number; error?: string }>('media-finished', async (ev) => {
  const r = ev.payload;
  app.scanning.delete(r.gameId);
  if (r.error) toast(r.error, 'error');
  else toast(`${r.added} visuel(s) décrits${r.remaining ? `, ${r.remaining} restant(s) : relance l’analyse` : ''}`);
  await refresh();
});
window.addEventListener('focus', () => void refresh());

initPlanning(refresh);
initDirect(toast, async () => {
  await refresh();
  if (app.route.view === 'settings') await loadSettings();
}, rerender);
initEditor(async (id, isNew) => {
  await refresh(true);
  if (!id) go({ view: 'planning' });
  else if (isNew) goProject(id, 'socials');
  else rerender();
}, toast);
initSettings(() => ({ health: app.health, projects: app.projects }), toast, () => refresh(true));
initDrafts(
  () => app.projects,
  toast,
  askAssistant,
  (gameId) => (app.projects.find((x) => x.id === gameId)?.sites ?? []).filter((s) => s.kind === 'blog'),
  () => rerender(),
);
void initChat(
  () => {
    void refresh();
    void loadStrategy();
  },
  () => app.projects,
  () => renderShell(),
);

void refresh(true).then(onRoute);
