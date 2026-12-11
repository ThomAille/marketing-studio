import type { Project, Strategy } from './api';
import type { ContentKind } from './carouselApi';
import { audienceName } from './audiences';
import { offerLabel } from './products';
import { esc } from './format';
import { icon, type IconName } from './icons';
import { netName } from './posts';

/** « Créer un contenu » en HTML : les créations du projet, la page de création (formats et idées), les fiches de Claude. */

type Mix = 'video' | 'carrousel' | 'image' | 'texte' | 'story';
export const KINDS: { id: ContentKind; label: string; a: string; icon: IconName; mix: Mix; what: string }[] = [
  { id: 'video', label: 'Vidéo', a: 'la vidéo', icon: 'clapper', mix: 'video', what: 'Courte et verticale (Reels, TikTok, Shorts) : faire découvrir, faire réagir.' },
  { id: 'carousel', label: 'Carrousel', a: 'le carrousel', icon: 'carousel', mix: 'carrousel', what: 'Des diapositives à faire glisser : apprendre, lister, faire enregistrer.' },
  { id: 'image', label: 'Image', a: 'le post image', icon: 'image', mix: 'image', what: 'Une image et sa légende : une annonce, une capture forte, une citation.' },
  { id: 'story', label: 'Story', a: 'la story', icon: 'phone', mix: 'story', what: '1 à 7 écrans verticaux sur Instagram, pour 24 h : faire participer (sondage, question), montrer les coulisses.' },
  { id: 'text', label: 'Post texte', a: 'le post texte', icon: 'file', mix: 'texte', what: 'Un avis, une histoire, une leçon (LinkedIn, X, Threads, Bluesky).' },
];
export const kindOf = (id: string) => KINDS.find((k) => k.id === id);

/** Le format d'une idée de la réserve ou d'une fiche (en français ou en anglais) → ce qu'on crée. */
export const KIND_OF: Record<string, ContentKind> = {
  video: 'video', vidéo: 'video', carrousel: 'carousel', carousel: 'carousel', image: 'image', photo: 'image', story: 'story', stories: 'story',
  texte: 'text', text: 'text', post: 'text',
};

/** Une fiche de Claude (bloc ```contenu). */
export type Fiche = { format?: string; reseau?: string; titre?: string; pilier?: string; cible?: string; offre?: string; produit?: string; idee?: string; brief?: string };

export const createButton = (p: Project, cls = 'primary') => `<button class="${cls}" data-create-open="${esc(p.id)}">${icon('sparkles', 15)} Créer un contenu</button>`;

// ---------------------------------------------------------------- la page de création

/** Squelette posé une fois : le chat y reste monté. */
export const createWork = (p: Project) => `
  <div class="atelier-work cr-work" style="--project:${esc(p.color)}">
    <div class="atelier-bar" id="cr-bar">
      <button class="ghost small" data-create-back title="Tous les contenus du projet">${icon('left', 15)} Contenus</button>
      <h1 class="atelier-title">Créer un contenu</h1>
      <span class="bar-spacer"></span>
      <span class="muted bar-project">${esc(p.name)}</span>
    </div>
    <div class="atelier-cols cr-cols">
      <section class="atelier-chat" id="atelier-chat" aria-label="Conversation de création"><div id="atelier-chat-note"></div></section>
      <section class="cr-side" id="cr-side" aria-label="Formats et idées"></section>
    </div>
  </div>`;

/** Ce que la stratégie conseille pour un format : « 2 / semaine sur Instagram, 1 sur TikTok ». */
function advice(s: Strategy | null, p: Project, mix: Mix) {
  const rows = (s?.content?.formatMix ?? []).filter((m) => (m[mix] ?? 0) > 0 && (!p.platforms.length || p.platforms.includes(m.platform)));
  rows.sort((a, b) => (b[mix] ?? 0) - (a[mix] ?? 0));
  return rows;
}

/** Le réseau conseillé pour un format (celui où la stratégie en veut le plus). */
export const bestNetwork = (s: Strategy | null, p: Project, mix: Mix) => advice(s, p, mix)[0]?.platform ?? null;

function formatCard(p: Project, s: Strategy | null, k: (typeof KINDS)[number], making: string | null) {
  const rows = advice(s, p, k.mix);
  const said = rows.map((m, i) => `${m[k.mix]}${i ? '' : ' / semaine'} sur ${netName(m.platform)}`).join(', ');
  return `<button class="card cr-format ${rows.length ? 'advised' : ''}" data-create-kind="${k.id}" ${making ? 'disabled' : ''}>
      <span class="cr-format-icon">${icon(k.icon, 18)}</span>
      <span class="cr-format-body"><strong>${esc(k.label)}${rows.length ? ' <span class="pill">conseillé</span>' : ''}</strong>
        <span class="muted">${esc(k.what)}</span>
        ${said ? `<span class="cr-advice">${icon('target', 12)} ${esc(said)}</span>` : ''}</span>
      ${making === k.id ? '<span class="muted">Création…</span>' : ''}
    </button>`;
}

/** Une story se publie sur Instagram : le format n'est proposé qu'aux projets qui y sont (ou sans réseau choisi). */
const onInstagram = (p: Project) => !p.platforms.length || p.platforms.includes('instagram');

export function createSide(p: Project, s: Strategy | null, videos: boolean, making: string | null) {
  const kinds = KINDS.filter((k) => (videos || k.id !== 'video') && (onInstagram(p) || k.id !== 'story'));
  const ideas = (s?.ideas?.ideas ?? [])
    .filter((i) => i.status !== 'faite' && KIND_OF[i.format?.toLowerCase()] && (videos || KIND_OF[i.format.toLowerCase()] !== 'video'))
    .sort((a, b) => Number(b.status === 'retenue') - Number(a.status === 'retenue'));
  const pillars = s?.content?.pillars ?? [];
  const hint = !s?.content
    ? `<p class="hint">Pas encore de stratégie de contenu : Claude s’appuie sur la fiche du projet. <button class="link-btn" data-page="content">Construire la stratégie</button> pour qu’il conseille un format par réseau.</p>`
    : !s.content.formatMix?.length
      ? `<p class="hint">La stratégie ne dit pas encore quel format sur quel réseau. <button class="link-btn" data-page="content">Mets-la à jour avec Claude</button>, ou demande-le-lui ici.</p>`
      : '';
  return `<div class="cr-side-body">
    <div class="cr-group"><h2>Choisis un format</h2>
      <p class="muted">Ou parle avec Claude à gauche : il te propose quoi publier, et sous quelle forme.</p>
      <div class="cr-formats">${kinds.map((k) => formatCard(p, s, k, making)).join('')}</div>
      ${hint}
    </div>
    <div class="cr-group"><h2>Idées de la stratégie <span class="muted">${ideas.length || ''}</span></h2>
      ${ideas.length
        ? `<div class="cr-ideas">${ideas.slice(0, 24).map((i) => {
            const k = kindOf(KIND_OF[i.format.toLowerCase()])!;
            return `<div class="cr-idea"><span class="cr-idea-kind" title="${esc(k.label)}">${icon(k.icon, 14)}</span>
              <span class="cr-idea-body"><span>${esc(i.title)}</span>
                <span class="muted">${esc(k.label)}${i.platform ? ` · ${esc(netName(i.platform))}` : ''}${i.pillar ? ` · ${esc(pillars.find((x) => x.id === i.pillar)?.name ?? i.pillar)}` : ''}${i.offer || i.product ? ` · ${esc(offerLabel(s, i.offer, i.product))}` : ''}${i.audience ? ` · pour ${esc(audienceName(s, i.audience))}` : ''}${i.status === 'retenue' ? ' · retenue' : ''}</span></span>
              <button class="small" data-create-idea="${esc(i.id)}" ${making ? 'disabled' : ''}>Créer</button></div>`;
          }).join('')}</div>`
        : '<p class="muted">La réserve d’idées est vide : demande à Claude d’en proposer, ou mets à jour l’onglet Calendrier de la Stratégie.</p>'}
    </div>
  </div>`;
}

export const createEmptyChat = (s: Strategy | null) => {
  const ideas = [
    'Qu’est-ce que je publie cette semaine, d’après la stratégie ?',
    'J’ai une nouveauté à annoncer : quel format, sur quel réseau ?',
    s?.content && !s.content.formatMix?.length
      ? 'Complète la stratégie : le mélange de formats par réseau, et des idées dans chaque format'
      : 'Propose-moi un contenu qui fait réagir la communauté',
  ];
  return `<div class="chat-empty">
    <p>Dis à Claude ce que tu veux publier, ou demande-lui quoi : il s’appuie sur la stratégie de contenu et propose une fiche. « Créer » ouvre le contenu dans son éditeur, et la conversation l’y suit.</p>
    <div class="suggestions">${ideas.map((x) => `<button class="suggestion" data-suggest="${esc(x)}">${esc(x)}</button>`).join('')}</div>
  </div>`;
};

/** Une fiche de Claude dans la conversation ; `live` : le bouton « Créer » (dans la conversation de création). */
export function ficheView(f: Fiche, live: boolean, s: Strategy | null = null) {
  const k = kindOf(KIND_OF[(f.format ?? '').toLowerCase()] ?? '');
  const meta = [k?.label ?? f.format, f.reseau ? netName(f.reseau) : '', f.pilier ? (s?.content?.pillars.find((x) => x.id === f.pilier)?.name ?? f.pilier) : '', f.offre || f.produit ? offerLabel(s, f.offre, f.produit) : '', f.cible ? `pour ${audienceName(s, f.cible)}` : ''].filter(Boolean).join(' · ');
  return `<div class="cr-fiche">
    <div class="cr-fiche-head">${icon(k?.icon ?? 'idea', 14)}<span>${esc(meta)}</span></div>
    ${f.titre ? `<strong class="cr-fiche-title">${esc(f.titre)}</strong>` : ''}
    ${f.brief ? `<p>${esc(f.brief)}</p>` : ''}
    ${live && k ? `<button class="primary small" data-create-fiche="${esc(JSON.stringify(f))}">${icon('sparkles', 13)} Créer ${esc(k.a)}</button>` : ''}
  </div>`;
}
