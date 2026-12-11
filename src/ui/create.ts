import type { Project } from './api';
import { attachChat, detachChat, suspendAtelier } from './atelier';
import { $, paint, painted } from './atelierState';
import { carouselApi, type ContentKind } from './carouselApi';
import { closeCreating, creatingIn, openCarousel, openCreating } from './carouselState';
import { prefillChat, sendChat, setChatContext } from './chat';
import { chat, hooks as chatHooks } from './chatState';
import { fences } from './chatView';
import { KIND_OF, bestNetwork, createEmptyChat, createSide, createWork, ficheView, kindOf, type Fiche } from './createView';
import { audienceName } from './audiences';
import { makesVideos } from './kinds';
import { netName } from './posts';
import { offerLabel } from './products';
import { app, currentProject, loadStrategy, toast } from './state';

/**
 * « Créer un contenu », dans l'Atelier : la conversation avec OpenClaudia (contexte « <projet>/creer/contenu »)
 * à gauche, les formats et les idées de la stratégie à droite. Le choix (une fiche de Claude, une idée, un
 * format) crée le contenu, l'ouvre dans son éditeur, et la conversation l'y suit.
 */

const K = { mounted: '', making: null as ContentKind | null, prefill: null as string | null };
const hooks = { refresh: async () => {}, rerender: () => {} };

export const creationContext = (project: string) => `${project}/creer/contenu`;

/** Ouvre « Créer un contenu » avec une demande déjà écrite (des visuels de la médiathèque) ; le projet doit passer à l'Atelier. */
export function createWith(project: string, text: string) {
  openCreating(project);
  K.prefill = text;
}

export const createShown = () => {
  const p = currentProject();
  return !!p && app.route.view === 'project' && app.route.page === 'atelier' && creatingIn(p.id);
};

const strategyOf = (p: Project) => (app.strategyFor === p.id ? app.strategy : null);

function unmount() {
  if (!K.mounted) return;
  K.mounted = '';
  detachChat();
  document.body.classList.remove('atelier-open');
}

/** Changement de page : le chat retourne à l'assistant. */
export function createRouteChanged() {
  if (!createShown()) unmount();
}

async function ensureChat(p: Project) {
  const context = creationContext(p.id);
  if (chat.context !== context) await setChatContext(context);
  if (K.prefill && chat.context === context) {
    prefillChat(K.prefill);
    K.prefill = null;
  }
  paint(
    $('#atelier-chat-note'),
    chat.context === context ? '' : '<p class="chat-elsewhere">Claude répond dans une autre conversation : celle de création s’ouvrira à la fin de sa réponse.</p>',
  );
}

/** Page de l'Atelier quand « Créer un contenu » y est ouvert (appelée à chaque rendu de l'app). */
export function renderCreate() {
  const root = $('#view-atelier');
  const p = currentProject();
  if (!root || !p) return;
  if (K.mounted !== p.id) {
    suspendAtelier();
    painted.delete(root);
    root.innerHTML = createWork(p);
    K.mounted = p.id;
    document.body.classList.add('atelier-open');
    attachChat();
  }
  void ensureChat(p);
  paint($('#cr-side'), createSide(p, strategyOf(p), makesVideos(p.formats), K.making));
}

// ---------------------------------------------------------------- créer

type Make = { channel?: string | null; title?: string | null; idea?: string | null; say?: (moved: boolean) => string | null };

async function make(p: Project, kind: ContentKind, o: Make) {
  if (K.making) return;
  if (kind === 'video' && !makesVideos(p.formats)) return toast('Ce projet ne fait pas de vidéo : choisis un autre format', 'error');
  if (chat.busy && chat.context === creationContext(p.id)) return toast('Attends la fin de la réponse de Claude', 'error');
  K.making = kind;
  if (createShown()) renderCreate();
  try {
    const made = await carouselApi.createContent(p.id, kind, o);
    // La conversation passe au contenu avant que son éditeur s'ouvre : il la trouve déjà là.
    const say = o.say?.(made.moved);
    await setChatContext(made.context);
    if (kind === 'video') {
      closeCreating(p.id);
      localStorage.setItem(`atelier:${p.id}`, made.id);
      // Depuis le tableau, l'Atelier est déjà monté : il relit la vidéo ouverte.
      suspendAtelier();
    } else openCarousel(p.id, made.id);
    K.making = null;
    await hooks.refresh();
    if (o.idea) void loadStrategy();
    // Claude répond ailleurs : pas de premier message, il atterrirait dans la mauvaise conversation.
    if (say && chat.context === made.context) void sendChat(say);
  } catch (e) {
    K.making = null;
    toast(String(e), 'error');
    if (createShown()) renderCreate();
  }
}

/** Un format choisi à droite : le contenu part sur le réseau que la stratégie conseille. */
function fromFormat(p: Project, kind: ContentKind) {
  const k = kindOf(kind)!;
  const channel = kind === 'video' ? null : bestNetwork(strategyOf(p), p, k.mix);
  void make(p, kind, {
    channel,
    say: (moved) => (moved ? `On part sur ${k.a}${channel ? ` pour ${netName(channel)}` : ''}. Écris-le d’après ce dont on vient de parler.` : null),
  });
}

/** Une idée de la réserve : son format, son réseau, et Claude écrit une première version. */
function fromIdea(p: Project, id: string) {
  const s = strategyOf(p);
  const idea = s?.ideas?.ideas.find((i) => i.id === id);
  const kind = idea && KIND_OF[idea.format.toLowerCase()];
  if (!idea || !kind) return;
  const k = kindOf(kind)!;
  const pillar = s?.content?.pillars.find((x) => x.id === idea.pillar)?.name ?? idea.pillar;
  void make(p, kind, {
    channel: kind === 'video' ? null : idea.platform || bestNetwork(s, p, k.mix),
    title: idea.title,
    idea: idea.id,
    say: () =>
      `Monte ${k.a} de l’idée « ${idea.title} » (réserve d’idées${pillar ? `, pilier ${pillar}` : ''}${idea.offer || idea.product ? `, ${idea.product ? 'produit' : 'offre'} « ${offerLabel(s, idea.offer, idea.product)} »` : ''}${idea.audience ? `, cible ${audienceName(s, idea.audience)}` : ''}${idea.platform ? `, pour ${netName(idea.platform)}` : ''}) : propose l’angle en une phrase, puis écris directement une première version.`,
  });
}

/** Une fiche proposée par Claude dans la conversation. */
function fromFiche(p: Project, f: Fiche) {
  const kind = KIND_OF[(f.format ?? '').toLowerCase()];
  if (!kind) return toast(`Format inconnu : ${f.format ?? '?'}`, 'error');
  const k = kindOf(kind)!;
  void make(p, kind, {
    channel: kind === 'video' ? null : f.reseau ?? bestNetwork(strategyOf(p), p, k.mix),
    title: f.titre ?? null,
    idea: f.idee ?? null,
    say: () => `C’est créé : ${k.a}${f.titre ? ` « ${f.titre} »` : ''}. Écris-le maintenant d’après la fiche.`,
  });
}

function onClick(t: HTMLElement) {
  const data = (sel: string) => t.closest<HTMLElement>(`[${sel}]`)?.getAttribute(sel) ?? null;
  const open = data('data-create-open');
  if (open) {
    openCreating(open);
    return hooks.rerender();
  }
  const p = currentProject();
  if (!p) return;
  const fiche = data('data-create-fiche');
  if (fiche) {
    try {
      return fromFiche(p, JSON.parse(fiche) as Fiche);
    } catch {
      return toast('Fiche illisible : demande à Claude de la réécrire', 'error');
    }
  }
  // Une idée se crée depuis la page de création ou depuis le tableau Contenus.
  const idea = data('data-create-idea');
  if (idea) return fromIdea(p, idea);
  if (!t.closest('.cr-work')) return;
  if (t.closest('[data-create-back]')) {
    closeCreating(p.id);
    return hooks.rerender();
  }
  const kind = data('data-create-kind');
  if (kind) return fromFormat(p, kind as ContentKind);
}

/** Une fiche écrite par Claude ; son bouton « Créer » ne vit que dans la conversation de création. */
function fiche(body: string) {
  try {
    const f = JSON.parse(body) as Fiche;
    if (!f || typeof f !== 'object' || Array.isArray(f)) return null;
    const p = currentProject();
    return ficheView(f, !!p && chat.context === creationContext(p.id), p ? strategyOf(p) : null);
  } catch {
    return null;
  }
}

export function initCreate(refresh: () => Promise<void>, rerender: () => void) {
  hooks.refresh = refresh;
  hooks.rerender = rerender;
  fences.contenu = fiche;
  const before = chatHooks.emptyView;
  chatHooks.emptyView = (context) => {
    const p = currentProject();
    return p && context === creationContext(p.id) ? createEmptyChat(strategyOf(p)) : (before?.(context) ?? null);
  };
  document.addEventListener('click', (ev) => onClick(ev.target as HTMLElement));
}
