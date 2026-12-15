import type { Project } from './api';
import { attachChat, detachChat, suspendAtelier } from './atelier';
import { $, paint, painted } from './atelierState';
import { carouselApi, type ContentKind } from './carouselApi';
import { closeCreating, creatingIn, openCarousel, openCreating } from './carouselState';
import { resetChat, sendChat, setChatContext } from './chat';
import { chat, hooks as chatHooks } from './chatState';
import { fences } from './chatView';
import { KIND_OF, askHint, bestNetwork, createOpts, createOut, createWork, ficheView, kindOf, kindsFor, type Fiche } from './createView';
import { SHORT } from './networksPage';
import { audienceName } from './audiences';
import { makesVideos } from './kinds';
import { netName } from './posts';
import { offerLabel } from './products';
import { app, currentProject, goProject, loadStrategy, toast } from './state';

/**
 * « Créer avec Iris », dans l'Atelier : une question (« Qu'est-ce qu'on raconte ? »), le format et les réseaux
 * imposés ou non, et Iris propose trois pistes (des fiches ```contenu de la conversation « <projet>/creer/contenu »).
 * Sans pistes, la réserve d'idées. Le choix (une piste, une idée, un format vide) crée le contenu, l'ouvre dans
 * son éditeur, et la conversation l'y suit. La conversation reste dépliable sous les pistes.
 */

const K = {
  mounted: '',
  making: null as ContentKind | null,
  prefill: null as string | null,
  /** Le format imposé ('' : Iris choisit) et les réseaux visés. */
  kind: '' as ContentKind | '',
  nets: new Set<string>(),
  /** « Proposer 3 pistes » envoyé : les cartes d'attente jusqu'à la fin de la réponse. */
  asking: false,
};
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
  paint(
    $('#atelier-chat-note'),
    chat.context === context ? '' : '<p class="chat-elsewhere">Iris répond dans une autre conversation : celle de création s’ouvrira à la fin de sa réponse.</p>',
  );
}

/** Les fiches de la dernière réponse d'Iris dans la conversation de création : les pistes. */
function pistes(p: Project): Fiche[] {
  if (chat.context !== creationContext(p.id)) return [];
  const last = [...chat.items].reverse().find((i) => i.kind === 'text');
  if (!last || last.kind !== 'text' || last.author !== 'claude') return [];
  const out: Fiche[] = [];
  for (const m of last.text.matchAll(/```contenu[^\n]*\n([\s\S]*?)```/g)) {
    try {
      const f = JSON.parse(m[1]) as Fiche;
      if (f && typeof f === 'object' && !Array.isArray(f)) out.push(f);
    } catch {
      /* une fiche illisible reste dans la conversation */
    }
  }
  return out;
}

/** Ce qui change sans remonter la page : les options, les pistes ou la réserve, la conversation. */
function paintCreate(p: Project) {
  const s = strategyOf(p);
  const videos = makesVideos(p.formats);
  const mine = chat.context === creationContext(p.id);
  const talking = mine && chat.busy;
  if (K.asking && !talking) K.asking = false;
  const found = pistes(p);
  paint($('#cr-opts'), createOpts(p, kindsFor(p, videos), K.kind, K.nets, (n) => SHORT[n] ?? n.slice(0, 2).toUpperCase(), talking || !!K.making));
  paint($('#cr-out'), createOut(p, s, videos, { asking: K.asking && talking, pistes: K.asking ? [] : found, making: K.making, talking }));
  $('#cr-ask')?.setAttribute('placeholder', askHint(s, videos));
  $('#cr-iris')?.setAttribute('state', talking ? (chat.streaming ? 'flying' : 'thinking') : found.length ? 'ready' : 'awake');
  const talk = $('#cr-talk') as HTMLDetailsElement | null;
  if (!talk) return;
  const count = mine ? chat.items.filter((i) => i.kind === 'text').length : 0;
  talk.hidden = mine && !count && !chat.busy;
  paint($('#cr-talk-count'), count ? `${count} message${count > 1 ? 's' : ''}` : '');
  // Iris attend une réponse, ou a répondu sans pistes : la conversation s'ouvre.
  if ((chat.requests.length && mine) || (mine && count && !found.length && !talking) || !mine) talk.open = true;
}

/** Page de l'Atelier quand « Créer avec Iris » y est ouvert (appelée à chaque rendu de l'app). */
export function renderCreate() {
  const root = $('#view-atelier');
  const p = currentProject();
  if (!root || !p) return;
  if (K.mounted !== p.id) {
    suspendAtelier();
    painted.delete(root);
    root.innerHTML = createWork(p);
    K.mounted = p.id;
    K.kind = '';
    K.nets = new Set(p.platforms);
    K.asking = false;
    // Une page, pas un éditeur plein écran : le menu du projet reste là.
    document.body.classList.remove('atelier-open');
    attachChat();
  }
  if (K.prefill) {
    const ask = $('#cr-ask') as HTMLTextAreaElement | null;
    if (ask) ask.value = K.prefill;
    K.prefill = null;
    ask?.focus();
  }
  void ensureChat(p);
  paintCreate(p);
}

/** « Proposer 3 pistes » : la demande part dans la conversation de création, avec le format et les réseaux imposés. */
function propose(p: Project, again = false) {
  const context = creationContext(p.id);
  if (chat.context !== context) return toast('Iris répond dans une autre conversation : attends la fin de sa réponse', 'error');
  if (chat.busy) return toast('Attends la fin de la réponse d’Iris', 'error');
  const ask = $('#cr-ask') as HTMLTextAreaElement | null;
  const k = K.kind ? kindOf(K.kind) : null;
  const nets = p.platforms.filter((n) => K.nets.has(n));
  if (p.platforms.length && !nets.length) return toast('Garde au moins un réseau', 'error');
  const rules = [
    k ? `toutes en ${k.label.toLowerCase()} (\`${k.id}\`)` : 'le format qui sert le mieux chaque sujet',
    nets.length && nets.length < p.platforms.length ? `pour ${nets.map(netName).join(', ')} seulement` : '',
  ].filter(Boolean).join(', ');
  const text = again
    ? `Trois autres pistes, différentes des premières.\n\n— Proposer 3 pistes : ${rules}.`
    : `${ask?.value.trim() || 'Ce qui servirait le plus le projet en ce moment, d’après la stratégie et les échos.'}\n\n— Proposer 3 pistes : ${rules}.`;
  K.asking = true;
  void sendChat(text);
  if (ask && !again) ask.value = '';
  paintCreate(p);
}

// ---------------------------------------------------------------- créer

type Make = { channel?: string | null; title?: string | null; idea?: string | null; say?: (moved: boolean) => string | null };

async function make(p: Project, kind: ContentKind, o: Make) {
  if (K.making) return;
  if (kind === 'video' && !makesVideos(p.formats)) return toast('Ce projet ne fait pas de vidéo : choisis un autre format', 'error');
  if (chat.busy && chat.context === creationContext(p.id)) return toast('Attends la fin de la réponse d’Iris', 'error');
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
    // Depuis le bas du menu du projet, la création s'ouvre aussi depuis une autre page.
    if (app.route.view === 'project' && app.route.id === open && app.route.page === 'atelier') return hooks.rerender();
    localStorage.setItem(`page:${open}`, 'atelier');
    return goProject(open, 'atelier');
  }
  const p = currentProject();
  if (!p) return;
  const fiche = data('data-create-fiche');
  if (fiche) {
    try {
      return fromFiche(p, JSON.parse(fiche) as Fiche);
    } catch {
      return toast('Fiche illisible : demande à Iris de la réécrire', 'error');
    }
  }
  // Une idée se crée depuis la page de création ou depuis le tableau Contenus.
  const idea = data('data-create-idea');
  if (idea) return fromIdea(p, idea);
  if (!t.closest('.cr-page')) return;
  const kindSet = t.closest<HTMLElement>('[data-cr-kind]');
  if (kindSet) {
    K.kind = (kindSet.dataset.crKind ?? '') as ContentKind | '';
    return paintCreate(p);
  }
  const net = data('data-cr-net');
  if (net) {
    if (K.nets.has(net)) K.nets.delete(net);
    else K.nets.add(net);
    return paintCreate(p);
  }
  if (t.closest('[data-cr-again]')) return propose(p, true);
  if (t.closest('[data-cr-reset]')) {
    return void resetChat(creationContext(p.id)).then(() => paintCreate(p), (e) => toast(String(e), 'error'));
  }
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
  const rendered = chatHooks.rendered;
  chatHooks.rendered = () => {
    rendered();
    const p = currentProject();
    if (p && createShown() && K.mounted === p.id) paintCreate(p);
  };
  document.addEventListener('click', (ev) => onClick(ev.target as HTMLElement));
  document.addEventListener('submit', (ev) => {
    if ((ev.target as HTMLElement).id !== 'cr-form') return;
    ev.preventDefault();
    const p = currentProject();
    if (p) propose(p);
  });
  document.addEventListener('keydown', (ev) => {
    if ((ev.target as HTMLElement).id !== 'cr-ask' || ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
    ev.preventDefault();
    const p = currentProject();
    if (p) propose(p);
  });
}
