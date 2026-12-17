import type { Project, Strategy } from './api';
import type { ContentKind } from './carouselApi';
import { audienceName } from './audiences';
import { offerLabel } from './products';
import { esc } from './format';
import { icon, type IconName } from './icons';
import { netName } from './posts';

/** « Créer avec Iris » en HTML : la question, les pistes (fiches de Claude), la réserve d'idées ; les fiches dans la conversation. */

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
export type Fiche = { format?: string; reseau?: string; titre?: string; pilier?: string; cible?: string; offre?: string; produit?: string; idee?: string; brief?: string; accroche?: string; pourquoi?: string };

export const createButton = (p: Project, cls = 'primary magic') => `<button class="${cls}" data-create-open="${esc(p.id)}">${icon('sparkles', 15)} Créer avec Iris</button>`;

// ---------------------------------------------------------------- la page « Créer avec Iris »

/** Squelette posé une fois (la saisie garde son texte) : une question, trois pistes, la conversation repliée en dessous. */
export const createWork = (p: Project) => `
  <div class="page cr-page" style="--project:${esc(p.color)}">
    <button class="ghost small cr-back" data-create-back title="Tous les contenus du projet">${icon('left', 15)} Contenus</button>
    <div class="cr-hero">
      <nakiros-iris id="cr-iris" class="follow" color="${esc(p.color)}" style="width:124px"></nakiros-iris>
      <h1>Qu’est-ce qu’on raconte ?</h1>
      <p class="lead">Dis-le avec tes mots. Je choisis le format et les réseaux, ou impose-les.</p>
    </div>
    <form class="card cr-box" id="cr-form">
      <textarea id="cr-ask" name="q" rows="3" aria-label="Ce que tu veux raconter"></textarea>
      <div class="cr-opts" id="cr-opts"></div>
    </form>
    <div id="cr-out"></div>
    <details class="cr-talk" id="cr-talk" hidden>
      <summary><span>${icon('message', 15)} La conversation avec Iris</span><span class="muted" id="cr-talk-count"></span></summary>
      <div class="card atelier-chat cr-chat" id="atelier-chat" aria-label="Conversation de création"><div id="atelier-chat-note"></div></div>
    </details>
  </div>`;

/** Ce que la stratégie conseille pour un format : « 2 / semaine sur Instagram, 1 sur TikTok ». */
function advice(s: Strategy | null, p: Project, mix: Mix) {
  const rows = (s?.content?.formatMix ?? []).filter((m) => (m[mix] ?? 0) > 0 && (!p.platforms.length || p.platforms.includes(m.platform)));
  rows.sort((a, b) => (b[mix] ?? 0) - (a[mix] ?? 0));
  return rows;
}

/** Le réseau conseillé pour un format (celui où la stratégie en veut le plus). */
export const bestNetwork = (s: Strategy | null, p: Project, mix: Mix) => advice(s, p, mix)[0]?.platform ?? null;

/** Une story se publie sur Instagram : le format n'est proposé qu'aux projets qui y sont (ou sans réseau choisi). */
const onInstagram = (p: Project) => !p.platforms.length || p.platforms.includes('instagram');
export const kindsFor = (p: Project, videos: boolean) => KINDS.filter((k) => (videos || k.id !== 'video') && (onInstagram(p) || k.id !== 'story'));
const short = (k: (typeof KINDS)[number]) => (k.id === 'text' ? 'Texte' : k.label);

/** Les idées de la réserve qu'on peut créer, les retenues d'abord. */
export function reserveIdeas(s: Strategy | null, videos: boolean) {
  return (s?.ideas?.ideas ?? [])
    .filter((i) => i.status !== 'faite' && KIND_OF[i.format?.toLowerCase()] && (videos || KIND_OF[i.format.toLowerCase()] !== 'video'))
    .sort((a, b) => Number(b.status === 'retenue') - Number(a.status === 'retenue'));
}

/** Sous la saisie : le format (ou « Iris choisit »), les réseaux visés, « Proposer 3 pistes ». */
export function createOpts(p: Project, kinds: typeof KINDS, kind: string, nets: Set<string>, short2: (n: string) => string, busy: boolean) {
  return `<div class="pseg" role="group" aria-label="Format">
      <button type="button" class="${kind ? '' : 'on'}" data-cr-kind="">Iris choisit</button>
      ${kinds.map((k) => `<button type="button" class="${kind === k.id ? 'on' : ''}" data-cr-kind="${k.id}">${esc(short(k))}</button>`).join('')}
    </div>
    ${p.platforms.length > 1 ? `<div class="cr-nets" role="group" aria-label="Réseaux">${p.platforms.map((n) => `<button type="button" class="cr-net ${nets.has(n) ? 'on' : ''}" data-cr-net="${esc(n)}" title="${esc(netName(n))}" aria-pressed="${nets.has(n)}"><i></i>${esc(short2(n))}</button>`).join('')}</div>` : ''}
    <button class="primary cr-go" type="submit" ${busy ? 'disabled' : ''}>Proposer 3 pistes ${icon('right', 15)}</button>`;
}

const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/** Une piste d'Iris (une fiche) en carte : l'accroche sur le visuel, le titre, pourquoi, « Choisir ». */
function pisteCard(f: Fiche, s: Strategy | null, making: boolean) {
  const k = kindOf(KIND_OF[(f.format ?? '').toLowerCase()] ?? '');
  const hook = f.accroche || f.titre || f.brief || '';
  const vis = k?.id === 'video' ? 'v' : k?.id === 'text' ? 't' : 'p';
  const pillar = f.pilier ? (s?.content?.pillars.find((x) => x.id === f.pilier)?.name ?? f.pilier) : '';
  const meta = [f.reseau ? netName(f.reseau) : '', pillar, f.cible ? `pour ${audienceName(s, f.cible)}` : ''].filter(Boolean).join(' · ');
  const why = f.pourquoi || (f.accroche ? f.brief : '') || '';
  return `<article class="card piste-card">
      <div class="pk-vis ${vis}">${vis === 'v' ? `<span class="pk-play">${icon('play', 18)}</span>` : ''}<p>${esc(cut(hook, 140))}</p>
        ${k ? `<span class="pk-kind">${icon(k.icon, 12)} ${esc(k.label)}</span>` : ''}</div>
      <div class="pk-txt">
        ${f.titre && f.titre !== hook ? `<b>${esc(f.titre)}</b>` : ''}
        ${why ? `<p class="muted">${esc(cut(why, 220))}</p>` : ''}
        <div class="pk-foot"><span class="pk-meta">${esc(meta)}</span>
          ${k ? `<button class="primary small" data-create-fiche="${esc(JSON.stringify(f))}" ${making ? 'disabled' : ''}>Choisir</button>` : ''}</div>
      </div>
    </article>`;
}

/** La demande « Écrire les 3 » : toutes les pistes d'un coup, à garder en stock une fois validées. */
const allOf = (list: Fiche[]) =>
  `Écris ces ${list.length} contenus l’un après l’autre, sans attendre ma réponse entre deux, puis donne-moi la liste à relire. Je veux les garder en stock une fois validés : note-le sur chacun.\n\n${list
    .map((f, i) => {
      const k = kindOf(KIND_OF[(f.format ?? '').toLowerCase()] ?? '');
      const more = [f.accroche && f.accroche !== f.titre ? `accroche : ${f.accroche}` : '', f.brief ?? '', f.pilier ? `pilier ${f.pilier}` : '', f.idee ? `idée ${f.idee} de la réserve` : ''].filter(Boolean).join(' ; ');
      return `${i + 1}. ${k?.label ?? f.format ?? 'Contenu'}${f.reseau ? ` pour ${netName(f.reseau)}` : ''} : « ${f.titre || f.accroche || ''} »${more ? ` (${more})` : ''}`;
    })
    .join('\n')}`;

export type Out = { asking: boolean; pistes: Fiche[]; making: string | null; talking: boolean };

/** Sous la saisie : les pistes en cours d'écriture, les pistes, ou la réserve d'idées. */
export function createOut(p: Project, s: Strategy | null, videos: boolean, o: Out) {
  const making = o.making ? kindOf(o.making as ContentKind) : null;
  const opening = making ? `<p class="cr-making">${icon('sparkles', 14)} J’ouvre ${esc(making.a)} dans son éditeur…</p>` : '';
  if (o.asking) {
    return `<section class="cr-sec"><div class="sec-head"><h2>J’écris trois pistes…</h2></div>
      <div class="pistes">${[0, 1, 2].map(() => '<div class="piste-card shimmer"></div>').join('')}</div></section>`;
  }
  if (o.pistes.length) {
    return `<section class="cr-sec rise"><div class="sec-head"><div><h2>${o.pistes.length === 3 ? 'Trois pistes' : 'Les pistes d’Iris'}</h2>
        <p>Choisis-en une : elle s’ouvre dans son éditeur, et Iris l’écrit avec toi.</p></div>
        <span class="sec-actions">${o.pistes.length > 1 ? `<button class="small" data-ask-iris="${esc(allOf(o.pistes))}" ${o.talking ? 'disabled' : ''} title="Ouvre une conversation avec la demande déjà écrite : Iris les prépare d’un coup, pour ton stock">${icon('layers', 14)} Écrire les ${o.pistes.length}</button>` : ''}<button class="ghost small" data-cr-again ${o.talking ? 'disabled' : ''}>${icon('refresh', 14)} Trois autres</button>
        <button class="ghost small" data-cr-reset ${o.talking ? 'disabled' : ''} title="Efface cette conversation de création">${icon('x', 14)} Effacer et repartir</button></span></div>
      ${opening}
      <div class="pistes">${o.pistes.map((f) => pisteCard(f, s, !!o.making)).join('')}</div></section>`;
  }
  const kinds = kindsFor(p, videos);
  const ideas = reserveIdeas(s, videos);
  const pillars = s?.content?.pillars ?? [];
  const hint = !s?.content
    ? `<p class="hint">Pas encore de stratégie de contenu : Iris s’appuie sur la fiche du projet. <button class="link-btn" data-page="content">Construire la stratégie</button> pour qu’elle conseille un format par réseau.</p>`
    : !s.content.formatMix?.length
      ? `<p class="hint">La stratégie ne dit pas encore quel format sur quel réseau. <button class="link-btn" data-page="content">Mets-la à jour avec Iris</button>.</p>`
      : '';
  const direct = kinds.map((k) => {
    const rows = advice(s, p, k.mix);
    const said = rows.map((m, i) => `${m[k.mix]}${i ? '' : ' / semaine'} sur ${netName(m.platform)}`).join(', ');
    return `<button class="chip-btn ${rows.length ? 'advised' : ''}" data-create-kind="${k.id}" ${o.making ? 'disabled' : ''} title="${esc(k.what)}${said ? ` · conseillé : ${esc(said)}` : ''}">${icon(k.icon, 13)} ${esc(short(k))}</button>`;
  }).join('');
  return `${opening}<section class="cr-sec"><div class="sec-head"><div><h2>Ou pars d’une idée de la réserve</h2>
      <p>Iris les a tirées de la stratégie et des échos. Un clic crée le contenu, et elle en écrit une première version.</p></div></div>
    ${ideas.length
      ? `<div class="cr-ideas">${ideas.slice(0, 12).map((i) => {
          const k = kindOf(KIND_OF[i.format.toLowerCase()])!;
          const meta = [i.platform ? netName(i.platform) : '', i.pillar ? (pillars.find((x) => x.id === i.pillar)?.name ?? i.pillar) : '', i.offer || i.product ? offerLabel(s, i.offer, i.product) : '', i.audience ? `pour ${audienceName(s, i.audience)}` : ''].filter(Boolean).join(' · ');
          return `<button class="card cr-idea" data-create-idea="${esc(i.id)}" ${o.making ? 'disabled' : ''}>
              <span class="cr-idea-f">${icon(k.icon, 13)} ${esc(k.label)}${i.status === 'retenue' ? ' · <em>retenue</em>' : ''}</span>
              <b>${esc(i.title)}</b>${meta ? `<small>${esc(meta)}</small>` : ''}</button>`;
        }).join('')}</div>`
      : '<p class="empty">La réserve est vide. Demande-moi trois pistes au-dessus, ou complète « Idées en réserve » dans Ce qu’Iris sait.</p>'}
    ${hint}
    <p class="cr-direct"><span class="muted">Ou ouvre un format vide :</span>${direct}</p>
  </section>`;
}

/** L'exemple dans la saisie : trois idées de la réserve, sinon une phrase générale. */
export function askHint(s: Strategy | null, videos: boolean) {
  const ideas = reserveIdeas(s, videos).slice(0, 3).map((i) => i.title.charAt(0).toLowerCase() + i.title.slice(1));
  return `Par exemple : ${ideas.length ? `${ideas.join(', ')}…` : 'annoncer une nouveauté, raconter une coulisse, poser une question à ta communauté…'}`;
}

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
