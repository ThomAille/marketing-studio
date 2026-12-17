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
import './styles/media.css';
import './styles/atelier.css';
import './styles/carousel.css';
import './styles/free.css';
import './styles/vstyle.css';
import './styles/create.css';
import './styles/identity.css';
import './styles/voice.css';
import './styles/setup.css';
import './styles/wizard.css';
import './styles/library.css';
import './styles/picker.css';
import './styles/trim.css';
import './styles/editor.css';
import './styles/echoes.css';
import './styles/reglages.css';
import './styles/editor-scope.css';
import './styles/models.css';
import { listen } from '@tauri-apps/api/event';
import { openUrl } from '@tauri-apps/plugin-opener';
import { api } from './ui/api';
import { atelierRouteChanged, initAtelier, reloadAtelier, renderAtelier, suspendAtelier } from './ui/atelier';
import { carouselRouteChanged, carouselShown, renderCarousel } from './ui/carousel';
import { initCarousel } from './ui/carouselEvents';
import { identityRouteChanged, initIdentity, renderIdentity } from './ui/identity';
import { setFamily, type Family } from './ui/identityFamilies';
import { focusChat, initChat, prefillChat, setChatContext, setChatSkill } from './ui/chat';
import { freshContext } from './ui/chatThreads';
import { initDirect } from './ui/direct';
import { initNetworksPage } from './ui/networksPage';
import { draftList, initDrafts, loadDrafts, renderDrafts } from './ui/drafts';
import { initToday } from './ui/today';
import { initTri } from './ui/tri';
import { initSelectMenu } from './ui/selectMenu';
import { makesVideos } from './ui/kinds';
import { initPosts } from './ui/posts';
import { initStock } from './ui/stock';
import { initWhen } from './ui/when';
import { createRouteChanged, createShown, initCreate, renderCreate } from './ui/create';
import { boardView, initBoard } from './ui/board';
import { initColumns } from './ui/columns';
import { initEdMenus } from './ui/editorBar';
import { initEditorAsk, paintAsk } from './ui/editorAsk';
import { initFormatSwitch } from './ui/formatSwitch';
import { initClaudeSettings } from './ui/settingsClaude';
import { initTextPost, renderTextPost, textRouteChanged, textShown } from './ui/textPost';
import { initEditor } from './ui/editor';
import { initLanguages, languageDone } from './ui/languages';
import { initLibrary } from './ui/library';
import { initMedia, mediaFinished } from './ui/media';
import { initPicker, renderPicker } from './ui/mediaPicker';
import { initTrim } from './ui/clipTrim';
import { initPlanning, renderPlanning } from './ui/planning';
import { askPrompt, renderProjectPage } from './ui/projects';
import { buildPrompt, buildSkill } from './ui/sections';
import { initSettings, loadSettings, renderSettings } from './ui/settings';
import { loadTemplates } from './ui/templates';
import { initModels } from './ui/models';
import { initSetup, loadInstall } from './ui/setup';
import { initUpdate, loadUpdate } from './ui/update';
import { initNewProject, openNewProject } from './ui/newProject';
import { initMusic, musicRouteChanged } from './ui/music';
import { initVoice, voiceRouteChanged } from './ui/voice';
import { renderShell } from './ui/shell';
import {
  app, currentProject, go, goProject, loadCore, loadMonth, loadStrategy, rerender, setRenderer, toast, type ProjectPage, type SettingsSection,
} from './ui/state';

function renderAll() {
  renderShell();
  const v = app.route.view;
  if (v === 'planning') renderPlanning();
  else if (v === 'drafts') renderDrafts();
  else if (v === 'settings') renderSettings();
  else if (v === 'project' && app.route.page === 'atelier') renderAtelierPage();
  else if (v === 'project' && app.route.page === 'identity') renderIdentity();
  else if (v === 'project') renderProjectPage();
  paintAsk();
  renderPicker();
}

/** L'Atelier : la page « Créer un contenu », un post texte, un carrousel (ou post image), une vidéo, ou l'accueil. */
function renderAtelierPage() {
  // Ce qui n'est plus affiché rend la page (et le chat) avant que le reste ne s'y monte.
  createRouteChanged();
  textRouteChanged();
  carouselRouteChanged();
  const p = currentProject();
  if (createShown()) renderCreate();
  else if (textShown()) renderTextPost();
  else if (carouselShown()) renderCarousel();
  else if (p && !makesVideos(p.formats)) {
    const root = document.querySelector('#view-atelier') as HTMLElement;
    // La vidéo d'un autre projet était peut-être montée ici : elle rend le chat avant d'être effacée.
    suspendAtelier();
    root.innerHTML = boardView(p, draftList(), null, app.strategyFor === p.id ? app.strategy : null, false);
  } else renderAtelier();
}

async function refresh() {
  await Promise.all([loadCore(), loadDrafts()]);
  if (app.route.view === 'project' && !currentProject()) app.route = { view: 'drafts' };
  renderAll();
}

/** Ce qu'il faut charger en arrivant sur une page. */
function onRoute() {
  const r = app.route;
  (document.querySelector('.main') as HTMLElement).scrollTop = 0;
  atelierRouteChanged();
  createRouteChanged();
  textRouteChanged();
  carouselRouteChanged();
  identityRouteChanged();
  voiceRouteChanged();
  musicRouteChanged();
  // Aujourd'hui parle de la semaine en cours, même si la Semaine affichait une autre période.
  if (r.view === 'drafts' && app.weekStart !== null) {
    app.weekStart = null;
    void loadCore().then(rerender);
  }
  // Le Planning en vue Mois charge son mois à chaque visite (les posts ont pu bouger entre-temps).
  if (r.view === 'planning' && app.scale === 'month') void loadMonth().then(rerender);
  if (r.view === 'project') void loadStrategy();
  if (r.view === 'settings') void loadSettings();
  if (r.view === 'assistant') focusChat();
}

setRenderer(renderAll, onRoute);

/** Ouvre l'assistant sur une conversation neuve du projet, avec un message prêt à envoyer (et la
 *  méthode OpenClaudia à suivre) : la demande ne se mêle pas à une conversation en cours. */
function askAssistant(gameId: string | null, prompt: string, skill?: string) {
  go({ view: 'assistant' });
  void freshContext(gameId ?? 'studio')
    .then(setChatContext)
    .then(() => {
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
    // « jeu » : la dernière page ouverte du projet ; « jeu|networks » : cette page-là.
    const [id, to] = proj.dataset.goProject!.split('|');
    const last = (to as ProjectPage | undefined) ?? (localStorage.getItem(`page:${id}`) as ProjectPage | null) ?? 'overview';
    goProject(id, last);
    return;
  }
  const page = t.closest<HTMLElement>('[data-page]');
  const p = currentProject();
  if (page && p) {
    // Un lien vers Identité peut dire quel onglet ouvrir (les vidéos, les carrousels…).
    const fam = page.dataset.identityFam as Family | undefined;
    if (fam) setFamily(p.id, fam);
    localStorage.setItem(`page:${p.id}`, page.dataset.page!);
    goProject(p.id, page.dataset.page as ProjectPage);
    return;
  }
  const section = t.closest<HTMLElement>('[data-settings-section]');
  if (section) {
    go({ view: 'settings', section: section.dataset.settingsSection as SettingsSection });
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
    askAssistant(p.id, buildPrompt(section, p, app.strategy, app.stats), buildSkill(section, p));
    return;
  }
  if (t.closest('[data-build-next]') && p) {
    askAssistant(p.id, `Où en est ${p.name} côté marketing ? Regarde ses sections et propose-moi la prochaine chose utile à faire.`);
    return;
  }
  const askIris = t.closest<HTMLElement>('[data-ask-iris]');
  if (askIris) {
    askAssistant(p?.id ?? null, askIris.dataset.askIris!);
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
  const translate = t.closest<HTMLElement>('[data-translate]');
  if (translate) {
    const [gameId, lang] = translate.dataset.translate!.split('|');
    app.translating.add(`${gameId}@${lang}`);
    rerender();
    try {
      await api.translate(gameId, lang);
      toast('Iris adapte les posts : compte quelques minutes.');
    } catch (e) {
      app.translating.delete(`${gameId}@${lang}`);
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

void listen<{ gameId: string; files?: string[] | null; added?: number; remaining?: number; error?: string }>('media-finished', async (ev) => {
  const r = ev.payload;
  mediaFinished(r);
  if (r.error) toast(r.error, 'error');
  else toast(`${r.added} visuel(s) décrits${r.remaining ? `, ${r.remaining} restant(s) : relance l’analyse` : ''}`);
  await refresh();
});
void listen<{ gameId: string; lang: string; added?: number; error?: string }>('translate-finished', async (ev) => {
  const r = ev.payload;
  app.translating.delete(`${r.gameId}@${r.lang}`);
  if (r.error) toast(r.error, 'error');
  else toast(r.added ? `${r.added} traduction(s) ajoutée(s)` : 'Rien à traduire');
  await refresh();
});
void listen<{ gameId: string; lang: string; error?: string }>('language-prepared', async (ev) => {
  const r = ev.payload;
  languageDone(r.gameId, r.lang);
  if (r.error) toast(`Textes de la langue : ${r.error} — tu peux les écrire dans la langue, ou demander à l’assistant`, 'error');
  else toast('Iris a écrit les textes de la nouvelle langue : relis-les dans Réglages du projet');
  await refresh();
});
// Retour dans la fenêtre : les données, et le Mac (une installation faite dans le Terminal se voit sans rien relancer).
window.addEventListener('focus', () => {
  void refresh();
  void loadInstall();
});

/**
 * Le passage toutes les 15 min (publication, brouillons publiés depuis l'app du réseau) modifie
 * l'état sans prévenir la fenêtre : le Planning se relit chaque minute et ne se redessine que s'il a changé.
 */
const planningKey = () => JSON.stringify({ ...app.overview, now: '' });
setInterval(async () => {
  if (document.visibilityState !== 'visible' || app.route.view !== 'planning' || app.running) return;
  const before = planningKey();
  await loadCore();
  if (planningKey() !== before) renderAll();
}, 60_000);

initPlanning(refresh);
initDirect(toast, async () => {
  await refresh();
  if (app.route.view === 'settings') await loadSettings();
}, rerender);
initEditor(async (id) => {
  await refresh();
  if (id) return rerender();
  // Projet retiré : retour à Aujourd'hui, et la fenêtre du premier projet s'il n'en reste aucun.
  go({ view: 'drafts' });
  if (!app.projects.length) void openNewProject();
}, toast);
initSettings(
  () => ({ health: app.health, projects: app.projects, section: app.route.view === 'settings' ? (app.route.section ?? 'claude') : 'claude' }),
  toast,
  () => refresh(),
);
initLanguages(toast, () => refresh());
initNetworksPage(toast, () => refresh());
initDrafts(
  toast,
  (gameId) => (app.projects.find((x) => x.id === gameId)?.sites ?? []).filter((s) => s.kind === 'blog'),
  () => rerender(),
);
initWhen(refresh);
initStock(async () => {
  await refresh();
  await reloadAtelier();
}, renderAll);
initToday();
initTri();
initSelectMenu();
initPosts({
  drafts: draftList,
  toast,
  changed: async () => {
    await loadDrafts();
    renderAll();
  },
  rerender: renderAll,
  openAtelier: (id) => goProject(id, 'atelier'),
});
void initAtelier(() => refresh());
void initCarousel(() => refresh(), renderAll);
void initTextPost(() => refresh(), renderAll);
initCreate(() => refresh(), renderAll);
initBoard(renderAll);
initColumns();
initClaudeSettings(renderAll, toast);
initEdMenus();
initEditorAsk();
initFormatSwitch(() => refresh(), draftList);
void initMedia(() => refresh());
initLibrary(() => refresh());
initPicker();
initTrim();
initIdentity(() => refresh());
initVoice();
initMusic();
initModels();
initSetup();
initUpdate();
initNewProject(() => refresh());
void loadTemplates().then(rerender);
void initChat(
  () => {
    void refresh();
    void loadStrategy();
  },
  () => app.projects,
  () => renderShell(),
);

// L'app s'utilise tout de suite : l'installation se suit dans la barre du haut. Sans projet, la fenêtre
// « Ton premier projet ».
void loadInstall();
void loadUpdate();
void refresh().then(() => {
  onRoute();
  if (!app.projects.length) void openNewProject();
});
