import type { Counts, Positioning, Project, ReviewStats, Strategy } from './api';
import { audienceDiff, audienceName, audiencesBlock, coverageHint, MAX_AUDIENCES, pillarAudiences } from './audiences';
import { countsText, esc, languageLabel, shortDay, PLATFORM_LABEL } from './format';
import { icon } from './icons';
import { extraSkills, hasRelease, skillFor } from './kinds';
import { offerLabel, offerPrompt, productDiff, productPrompt, productsBlock } from './products';
import { templateName } from './templates';
import { STRATEGY_PAGES, strategyTabs } from './shell';

export const SECTIONS = [
  { id: 'positioning', label: 'Positionnement', skill: 'product-marketing' },
  { id: 'content', label: 'Stratégie de contenu', skill: 'content-calendar' },
  { id: 'calendar', label: 'Calendrier', skill: 'content-calendar' },
  { id: 'launch', label: 'Lancement', skill: 'launch-strategy' },
  { id: 'growth', label: 'Croissance', skill: 'growth-strategy' },
  { id: 'review', label: 'Bilan', skill: 'content-calendar' },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'] | 'media' | 'settings';

const DAY = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const SHORT_DAY = ['', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
const STAGE: Record<string, string> = {
  acquisition: 'Acquisition', activation: 'Activation', retention: 'Rétention', revenue: 'Revenu', referral: 'Recommandation',
};
const LAUNCH_TYPE: Record<string, string> = {
  stealth: 'Discret', 'closed-beta': 'Beta fermée', 'open-beta': 'Beta ouverte', soft: 'Lancement en douceur', public: 'Sortie publique', rolling: 'Ouverture progressive',
};

const list = (items: string[]) => (items.length ? `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">—</p>');
const net = (p: string) => PLATFORM_LABEL[p] ?? p;

let projectName = '';
/** La page est un onglet de la Stratégie : son en-tête passe sous les onglets. */
let tabbed = false;

/** En-tête commun : méthode utilisée et bouton pour (re)construire la section avec Claude. */
function head(title: string, skill: string, filled: { skill?: string; updatedAt?: string } | null, section: string, intro: string) {
  const build = `<button class="${filled ? '' : 'primary'}" data-build="${section}">${icon('sparkles', 15)} ${filled ? 'Mettre à jour avec Claude' : 'Construire avec Claude'}</button>`;
  const intro2 = filled ? '' : `<div class="card section-intro"><p>${intro}</p><p class="muted" style="margin-top:8px">Claude charge la méthode, te pose ses questions, puis remplit cette page.</p></div>`;
  if (tabbed)
    return `<header class="page-head sub">
      <div><h2>${esc(title)}</h2>
        <p class="lead">Méthode OpenClaudia <code>${esc(filled?.skill ?? skill)}</code>${filled?.updatedAt ? ` · mise à jour le ${esc(shortDay(filled.updatedAt.slice(0, 10)))}` : ' · pas encore construite'}</p></div>
      <div class="page-actions">${build}</div>
    </header>${intro2}`;
  return `
  <header class="page-head">
    <div>
      <p class="eyebrow">${esc(projectName)} · méthode OpenClaudia</p>
      <h1>${esc(title)}</h1>
      <p class="lead"><code>${esc(filled?.skill ?? skill)}</code>${filled?.updatedAt ? ` · mise à jour le ${esc(shortDay(filled.updatedAt.slice(0, 10)))}` : ' · pas encore construite'}</p>
    </div>
    <div class="page-actions"><button class="${filled ? '' : 'primary'}" data-build="${section}">${icon('sparkles', 15)} ${filled ? 'Mettre à jour avec Claude' : 'Construire avec Claude'}</button></div>
  </header>
  ${filled ? '' : `<div class="card section-intro"><p>${intro}</p><p class="muted" style="margin-top:8px">Claude charge la méthode, te pose ses questions, puis remplit cette page.</p></div>`}`;
}

/** Ce que positioning.json › locales change pour chaque autre langue du projet. */
function localeDiffs(p: Positioning) {
  const locales = Object.entries(p.locales ?? {});
  if (!locales.length) return '';
  const known = new Set(['statement', 'audiences', 'offers', 'products', 'valueProps', 'doNotSay']);
  return `<h4>Ce qui change par langue</h4>${locales.map(([lang, o]) => {
    const others = Object.keys(o).filter((k) => !known.has(k));
    return `<div class="card block locale-diff"><h5><span class="lang-badge">${esc(lang.toUpperCase())}</span> En ${esc(languageLabel(lang))}</h5>
      ${o.statement ? `<p><strong>Positionnement</strong> : ${esc(o.statement)}</p>` : ''}
      ${audienceDiff(p, o.audiences ?? [])}
      ${productDiff(p, o.products ?? [], o.offers ?? [])}
      ${o.valueProps?.length ? `<p><strong>Promesses et preuves</strong></p><ul>${o.valueProps.map((v) => `<li>${esc(v.benefit)} — <span class="muted">${esc(v.proof)}</span></li>`).join('')}</ul>` : ''}
      ${o.doNotSay?.length ? `<p><strong>À ne jamais dire</strong></p>${list(o.doNotSay)}` : ''}
      ${others.length ? `<p class="muted">Aussi propre à cette langue : ${esc(others.join(', '))}</p>` : ''}
    </div>`;
  }).join('')}`;
}

function positioning(s: Strategy, project: Project, productBlock: string) {
  const p = s.positioning;
  const game = project.kind === 'jeu';
  const top = head('Positionnement', 'product-marketing', p, 'positioning',
    'La méthode d’April Dunford (skill product-marketing) part de ce que les gens feraient sans toi, isole ce qui n’existe que chez toi et sa valeur, puis désigne ceux qui en profitent le plus et la bonne catégorie. Elle en tire une phrase de positionnement et trois promesses avec leurs preuves. Le skill icp-builder dresse le portrait de tes cibles : une seule, ou plusieurs si tu parles à des publics différents (jusqu’à quatre).');
  if (!p) return top + `<h4 class="sub">Notes libres</h4>${productBlock}`;
  return `${top}
    ${p.statement ? `<blockquote class="statement">${esc(p.statement)}</blockquote>` : ''}
    ${audiencesBlock(p)}
    ${productsBlock(s, project)}
    <h4>Promesses et preuves</h4>
    <div class="value-props">${p.valueProps.map((v) => `<div class="card vp"><strong>${esc(v.benefit)}</strong><p>${esc(v.proof)}</p></div>`).join('')}</div>
    <div class="grid2">
      <div><h4>${game ? 'Ce que le joueur ferait sans le jeu' : 'Ce qu’ils feraient sans toi'}</h4>${list(p.alternatives)}</div>
      <div><h4>Catégorie</h4><p>${esc(p.category || '—')}</p></div>
    </div>
    <h4>Ce qui n'existe que chez toi</h4>
    <table class="table"><tbody>${p.uniqueAttributes.map((a) => `<tr><td>${esc(a.attribute)}</td><td class="muted">→ ${esc(a.value)}</td></tr>`).join('')}</tbody></table>
    ${p.doNotSay.length ? `<h4>À ne jamais dire</h4>${list(p.doNotSay)}` : ''}
    ${localeDiffs(p)}
    <h4 class="sub">Notes libres</h4>${productBlock}`;
}

function content(s: Strategy) {
  const c = s.content;
  const top = head('Stratégie de contenu', 'content-calendar', c, 'content',
    'Le skill content-calendar définit 3 à 5 piliers de contenu avec leur part, la règle 80/20 (80 % de contenu utile ou divertissant, 20 % de promotion), des jours thématiques, la fréquence par réseau et les dates clés ; social-content choisit les modèles de vidéo de chaque pilier. Dès qu’elle existe, l’app publie selon ces piliers et ces créneaux.');
  if (!c) return top;
  const slots = c.videoSlots.map((v) => `${v.days.map((d) => SHORT_DAY[d]).join(', ')} à ${esc(v.time)}`).join(' · ');
  return `${top}
    <div class="kpis">
      ${c.goal ? `<div class="card kpi wide"><span>Objectif</span><strong>${esc(c.goal)}</strong></div>` : ''}
      ${c.capacityPerWeek != null ? `<div class="card kpi"><span>Capacité</span><strong>${c.capacityPerWeek} contenus / semaine</strong></div>` : ''}
      <div class="card kpi"><span>Mix</span><strong>${c.mix.value} % valeur · ${c.mix.promo} % promotion</strong></div>
      ${slots ? `<div class="card kpi"><span>Vidéos publiées</span><strong>${slots}</strong></div>` : ''}
    </div>
    <h4>Piliers</h4>
    ${coverageHint(s)}
    <div class="bars">${c.pillars.map((p) => `<div class="bar-row"><span class="bar-label">${esc(p.name)}${p.promotional ? ' <span class="pill">promo</span>' : ''}</span><span class="bar"><i style="width:${Math.min(100, p.share)}%"></i></span><span class="bar-value">${p.share} %</span><p class="muted bar-desc">${esc(p.description)}</p>${pillarAudiences(s, p)}${p.formats?.length ? `<p class="bar-desc formats">${icon('clapper', 12)} ${p.formats.map((f) => `<span class="pill">${esc(templateName(f))}</span>`).join(' ')}</p>` : ''}</div>`).join('')}</div>
    <div class="grid2">
      <div><h4>Jours thématiques</h4><table class="table"><tbody>${c.themeDays.map((t) => `<tr><td>${DAY[t.day] ?? t.day}</td><td>${esc(t.theme)}</td><td class="muted">${esc(c.pillars.find((p) => p.id === t.pillar)?.name ?? t.pillar)}</td></tr>`).join('')}</tbody></table></div>
      <div><h4>Fréquence par réseau</h4><table class="table"><tbody>${c.frequency.map((f) => `<tr><td>${esc(net(f.platform))}</td><td>${f.perWeek} / semaine</td><td class="muted">${esc(f.best)}</td></tr>`).join('')}</tbody></table></div>
    </div>
    ${formatMix(c)}
    ${c.keyDates.length ? `<h4>Dates clés</h4><ul>${c.keyDates.map((k) => `<li><strong>${esc(k.date)}</strong> · ${esc(k.label)}</li>`).join('')}</ul>` : ''}`;
}

/** Combien de vidéos, carrousels, images, posts texte et stories par semaine sur chaque réseau : ce que « Créer un contenu » conseille. */
function formatMix(c: NonNullable<Strategy['content']>) {
  const mix = c.formatMix ?? [];
  if (!mix.length)
    return '<p class="hint">Pas encore de mélange de formats par réseau : « Mettre à jour avec Claude » l’ajoute (combien de vidéos, carrousels, images, posts texte et stories par semaine sur chaque réseau). La page « Créer un contenu » de l’Atelier s’en sert pour conseiller un format.</p>';
  const n = (v: number) => (v ? `<strong>${v}</strong>` : '<span class="muted">·</span>');
  return `<h4>Formats par réseau, par semaine</h4>
    <table class="table"><thead><tr><th></th><th>Vidéos</th><th>Carrousels</th><th>Images</th><th>Posts texte</th><th>Stories</th><th></th></tr></thead>
    <tbody>${mix.map((m) => `<tr><td>${esc(net(m.platform))}</td><td>${n(m.video)}</td><td>${n(m.carrousel)}</td><td>${n(m.image)}</td><td>${n(m.texte)}</td><td>${n(m.story ?? 0)}</td><td class="muted">${esc(m.why ?? '')}</td></tr>`).join('')}</tbody></table>`;
}

function calendar(s: Strategy, project: Project) {
  const i = s.ideas;
  const top = head('Calendrier et réserve d’idées', 'content-calendar', i, 'ideas',
    'Le skill content-calendar tient une réserve d’idées classées par pilier et une file de recyclage (ce qu’on peut tirer d’un contenu existant). Les vidéos programmées sont dans l’onglet Planning ; les idées retenues nourrissent l’écriture automatique des posts.');
  const planning = `<p><button class="small" data-goto-planning="${esc(project.id)}">${icon('calendar', 14)} Voir les vidéos programmées de ${esc(project.name)}</button></p>`;
  if (!i) return top + planning;
  const pillars = s.content?.pillars ?? [];
  const groups = [...new Set(i.ideas.map((x) => x.pillar))];
  return `${top}${planning}
    ${groups.map((g) => `<h4>${esc(pillars.find((p) => p.id === g)?.name ?? g)}</h4>
      <div class="ideas">${i.ideas.filter((x) => x.pillar === g).map((x) => `
        <div class="card idea ${x.status === 'faite' ? 'off' : ''}">
          <span>${esc(x.title)}</span>
          <span class="muted">${esc(x.format)}${x.platform ? ` · ${esc(net(x.platform))}` : ''}${x.offer || x.product ? ` · ${esc(offerLabel(s, x.offer, x.product))}` : ''}${x.audience ? ` · pour ${esc(audienceName(s, x.audience))}` : ''}</span>
          <select data-status="ideas|${esc(x.id)}">${['idee', 'retenue', 'faite'].map((st) => `<option value="${st}" ${x.status === st ? 'selected' : ''}>${{ idee: 'Idée', retenue: 'Retenue', faite: 'Faite' }[st]}</option>`).join('')}</select>
        </div>`).join('')}</div>`).join('')}
    ${i.repurpose.length ? `<h4>À recycler</h4>${list(i.repurpose)}` : ''}`;
}

function launch(s: Strategy) {
  const l = s.launch;
  const top = head('Lancement', 'launch-strategy', l, 'launch',
    'Le skill launch-strategy choisit le type de lancement (beta fermée ou ouverte, sortie en douceur ou publique…), le découpe en phases semaine par semaine avec des actions à cocher, et fixe les chiffres à suivre (inscrits, rétention à J1, J7 et J30…).');
  if (!l) return top;
  const tasks = l.phases.flatMap((p) => p.tasks);
  const done = tasks.filter((t) => t.done).length;
  return `${top}
    <div class="kpis">
      <div class="card kpi"><span>Type</span><strong>${esc(LAUNCH_TYPE[l.type] ?? l.type)}</strong></div>
      <div class="card kpi"><span>Date</span><strong>${l.date ? esc(shortDay(l.date)) : 'à décider'}</strong></div>
      <div class="card kpi"><span>Avancement</span><strong>${done} / ${tasks.length} actions</strong></div>
    </div>
    ${l.summary ? `<p>${esc(l.summary)}</p>` : ''}
    ${l.phases.map((p, pi) => `<h4>${esc(p.name)}</h4><div class="tasks">${p.tasks.map((t) => `<label class="task"><input type="checkbox" data-task="${pi}|${esc(t.id)}" ${t.done ? 'checked' : ''} /> <span>${esc(t.label)}</span></label>`).join('')}</div>`).join('')}
    <h4>Chiffres à suivre</h4>
    <table class="table"><thead><tr><th>Indicateur</th><th>Objectif</th><th>Actuel</th></tr></thead><tbody>
      ${l.metrics.map((m, mi) => `<tr><td>${esc(m.name)}</td><td class="muted">${esc(m.target)}</td><td><input class="cell" data-value="launch:${mi}" value="${esc(m.current ?? '')}" placeholder="à saisir" /></td></tr>`).join('')}
    </tbody></table>
    ${l.channels.length ? `<h4>Canaux</h4>${list(l.channels)}` : ''}`;
}

function growth(s: Strategy) {
  const g = s.growth;
  const top = head('Croissance', 'growth-strategy', g, 'growth',
    'Le skill growth-strategy choisit la métrique principale (celle qui montre que les joueurs trouvent de la valeur), suit l’entonnoir AARRR — acquisition, activation, rétention, revenu, recommandation — en réparant de droite à gauche, et classe les expériences à tenter par impact, confiance et facilité.');
  if (!g) return top;
  const ice = (e: { impact: number; confidence: number; ease: number }) => Math.round(((e.impact + e.confidence + e.ease) / 3) * 10) / 10;
  const experiments = [...g.experiments].sort((a, b) => ice(b) - ice(a));
  return `${top}
    <div class="card north-star">
      <span class="muted">Métrique principale</span>
      <strong>${esc(g.northStar.metric)}</strong>
      <p class="muted">${esc(g.northStar.why)}</p>
      <div class="inline"><label>Actuel <input class="cell" data-value="northStar" value="${esc(g.northStar.current ?? '')}" placeholder="à saisir" /></label>
      <label>Objectif <input class="cell" data-value="northStarTarget" value="${esc(g.northStar.target ?? '')}" placeholder="à fixer" /></label></div>
    </div>
    <h4>Entonnoir</h4>
    <table class="table"><thead><tr><th>Étape</th><th>Ce qu'on mesure</th><th>Repère</th><th>Actuel</th></tr></thead><tbody>
      ${g.funnel.map((f, fi) => `<tr><td><strong>${esc(STAGE[f.stage] ?? f.stage)}</strong></td><td>${esc(f.metric)}</td><td class="muted">${esc(f.benchmark)}</td><td><input class="cell" data-value="funnel:${fi}" value="${esc(f.current ?? '')}" placeholder="à saisir" /></td></tr>`).join('')}
    </tbody></table>
    <h4>Expériences (classées par score ICE)</h4>
    <div class="experiments">${experiments.map((e) => `
      <div class="card experiment">
        <div class="ice">${ice(e)}</div>
        <div><strong>${esc(e.name)}</strong><p class="muted">${esc(e.hypothesis)}</p>${e.result ? `<p>${esc(e.result)}</p>` : ''}
          <span class="muted small-text">Impact ${e.impact} · Confiance ${e.confidence} · Facilité ${e.ease}</span></div>
        <select data-status="growth|${esc(e.id)}">${['idee', 'en-cours', 'termine', 'abandonne'].map((st) => `<option value="${st}" ${e.status === st ? 'selected' : ''}>${{ idee: 'À tenter', 'en-cours': 'En cours', termine: 'Terminée', abandonne: 'Abandonnée' }[st]}</option>`).join('')}</select>
      </div>`).join('')}</div>
    <h4>Les 90 prochains jours</h4>
    <div class="roadmap">${g.roadmap.map((m) => `<div class="card"><strong>Mois ${m.month} · ${esc(m.theme)}</strong>${list(m.actions)}</div>`).join('')}</div>`;
}

/** Ce que disent les commentaires : questions fréquentes, énigmes trouvées ou ratées. */
function commentsReview(c: ReviewStats['comments'] | undefined) {
  if (!c) return '';
  if (!c.total) return '<h4>Commentaires</h4><p class="muted">Pas encore de commentaire lu (YouTube et Instagram connectés en direct, TikTok par Chrome).</p>';
  return `<h4>Commentaires</h4>
    <div class="kpis">
      <div class="card kpi"><span>Lus</span><strong>${c.total}</strong><small>${c.byKind.map(([k, n]) => `${esc(k)} : ${n}`).join(' · ')}</small></div>
      <div class="card kpi"><span>Réponses automatiques</span><strong>${c.autoReplied}</strong><small>${c.toValidate} à valider</small></div>
    </div>
    ${c.riddles.length ? `<h5>Énigmes</h5><table class="table"><thead><tr><th>Post</th><th>Trouvée</th><th>Ratée</th><th>En attente de la solution</th></tr></thead><tbody>${c.riddles.map((r) => `<tr><td>${esc(r.post)}</td><td>${r.found}</td><td>${r.missed}</td><td class="muted">${r.pending}</td></tr>`).join('')}</tbody></table>` : ''}
    ${c.questions.length ? `<h5>Questions posées</h5>${list(c.questions)}` : ''}`;
}

const count = (x?: number | null) => (x == null ? '<span class="muted">—</span>' : x.toLocaleString('fr-FR'));

type VideoRow = ReviewStats['videos'][number];
const sum = (xs: (number | undefined)[]) => xs.reduce<number>((n, x) => n + (x ?? 0), 0);
const interactions = (v: Counts) => (v.likes ?? 0) + (v.comments ?? 0) + (v.shares ?? 0);
/** Réseaux dans un ordre fixe (celui des libellés), pour que les colonnes ne bougent pas d'un bilan à l'autre. */
const NET_ORDER = Object.keys(PLATFORM_LABEL);
const netRank = (n: string) => (NET_ORDER.includes(n) ? NET_ORDER.indexOf(n) : NET_ORDER.length);

/** Chaque réseau sur l'ensemble de ses vidéos : la moyenne par vidéo compare des réseaux qui n'ont pas tous les mêmes posts. */
function networkRows(videos: VideoRow[]) {
  const nets = [...new Set(videos.map((v) => v.network))].sort((a, b) => netRank(a) - netRank(b));
  return nets.map((n) => {
    const vs = videos.filter((v) => v.network === n);
    const seen = vs.filter((v) => v.views != null);
    const views = sum(seen.map((v) => v.views));
    return {
      n, count: vs.length, views: seen.length ? views : null,
      avg: seen.length ? Math.round(views / seen.length) : null,
      likes: sum(vs.map((v) => v.likes)), comments: sum(vs.map((v) => v.comments)),
      shares: vs.some((v) => v.shares != null) ? sum(vs.map((v) => v.shares)) : null,
      rate: views ? (sum(seen.map(interactions)) / views) * 100 : null,
    };
  });
}
type NetworkRow = ReturnType<typeof networkRows>[number];
const percent = (x: number) => `${x.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;

/** Les vidéos regroupées par post, les plus vues d'abord ; `best` : le réseau qui l'a le plus vue. */
function groupVideos(videos: VideoRow[]) {
  const posts = new Map<string, { key: string; hook: string; date: string; by: Map<string, VideoRow> }>();
  for (const v of videos) {
    const p = posts.get(v.key) ?? { key: v.key, hook: v.hook, date: v.date, by: new Map() };
    p.by.set(v.network, v);
    posts.set(v.key, p);
  }
  return [...posts.values()]
    .map((p) => {
      const all = [...p.by.values()];
      const known = all.filter((v) => v.views != null);
      const best = known.length > 1 ? known.reduce((a, b) => (b.views! > a.views! ? b : a)).network : '';
      return { ...p, views: sum(all.map((v) => v.views)), inter: sum(all.map(interactions)), best };
    })
    .sort((a, b) => b.views - a.views || b.date.localeCompare(a.date));
}

function networksCompare(rows: NetworkRow[]) {
  const top = Math.max(1, ...rows.map((r) => r.avg ?? 0));
  // En couleur, le meilleur réseau de chaque colonne comparable : vues par vidéo et engagement.
  const bestOf = (f: (r: (typeof rows)[number]) => number | null) =>
    rows.length > 1 ? rows.reduce((a, b) => ((f(b) ?? -1) > (f(a) ?? -1) ? b : a)).n : '';
  const bestAvg = bestOf((r) => r.avg);
  const bestRate = bestOf((r) => r.rate);
  const noShares = rows.filter((r) => r.shares == null).map((r) => net(r.n));
  return `<h5>Par réseau</h5>
    <table class="table compare"><thead><tr><th>Réseau</th><th class="num">Vidéos</th><th class="num">Vues</th><th>Vues moyennes par vidéo</th><th class="num">J’aime</th><th class="num">Comm.</th><th class="num">Partages</th><th class="num">Engagement</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td><strong>${esc(net(r.n))}</strong></td><td class="num">${r.count}</td><td class="num">${count(r.views)}</td>
      <td class="${r.n === bestAvg ? 'best' : ''}"><span class="avg"><span class="bar"><i style="width:${((r.avg ?? 0) / top) * 100}%"></i></span><span class="bar-value">${count(r.avg)}</span></span></td>
      <td class="num">${count(r.likes)}</td><td class="num">${count(r.comments)}</td><td class="num">${count(r.shares)}</td>
      <td class="num${r.n === bestRate ? ' best' : ''}"><strong>${r.rate == null ? count(null) : percent(r.rate)}</strong></td></tr>`).join('')}
    </tbody></table>
    <p class="legend">Engagement : j’aime, commentaires et partages pour 100 vues. En couleur : le meilleur réseau.${noShares.length ? ` ${esc(noShares.join(', '))} ne donne pas les partages.` : ''}</p>`;
}

/** Une vidéo sur un réseau : vues (lien vers la vidéo), puis j'aime, commentaires et partages. */
function netCell(v: VideoRow | undefined, best: boolean) {
  if (!v) return '<td class="num muted" title="Pas publiée sur ce réseau">—</td>';
  const views = v.url ? `<a href="${esc(v.url)}" data-link>${count(v.views)}</a>` : count(v.views);
  const small = [[v.likes, 'heart'], [v.comments, 'message'], [v.shares, 'share']] as const;
  return `<td class="num${best ? ' best' : ''}" title="${esc(countsText(v))}"><strong>${views}</strong>
    <small>${small.filter(([n]) => n != null).map(([n, i]) => `${icon(i, 11)}${n}`).join(' ')}</small></td>`;
}

/** Les vidéos regroupées par post, un réseau par colonne ; en couleur, le réseau qui l'a le plus vue. */
function videosReview(stats: ReviewStats) {
  const notes = stats.videoNotes.map((t) => `<p class="muted">${esc(t)}</p>`).join('');
  if (!stats.videos.length)
    return `<p class="muted">Pas encore de chiffres. Ils arrivent quelques heures après la publication (YouTube, TikTok, Instagram), puis sont relevés toutes les 6 h les trois premiers jours et chaque jour pendant un mois.</p>${notes}`;
  const byNet = networkRows(stats.videos);
  const nets = byNet.map((r) => r.n);
  const rows = groupVideos(stats.videos).slice(0, 20).map((p) => {
    return `<tr><td class="muted">${p.date ? esc(shortDay(p.date)) : ''}</td><td>${esc(p.hook.replace(/\*/g, ''))}</td>
      ${nets.map((n) => netCell(p.by.get(n), n === p.best)).join('')}
      <td class="num total"><strong>${count(p.views)}</strong><small>${p.inter.toLocaleString('fr-FR')} interaction${p.inter > 1 ? 's' : ''}</small></td></tr>`;
  });
  return `${networksCompare(byNet)}
    <h5>Par vidéo</h5>
    <table class="table compare"><thead><tr><th>Jour</th><th>Vidéo</th>${nets.map((n) => `<th class="num">${esc(net(n))}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>${rows.join('')}</tbody></table>
    <p class="legend">Vues en gras (lien vers la vidéo), puis ${icon('heart', 11)} j’aime ${icon('message', 11)} commentaires ${icon('share', 11)} partages. En couleur : le réseau qui a le plus vu la vidéo.</p>${notes}`;
}

function review(s: Strategy, stats: ReviewStats | null) {
  const r = s.review;
  const top = head('Bilan', 'content-calendar', r, 'review',
    'Le suivi du skill content-calendar : chaque semaine la régularité et l’engagement, chaque mois les meilleurs et les pires contenus, la couverture des piliers, le respect du 80/20, et ce qu’on change ensuite.');
  const numbers = !stats
    ? '<p class="muted">Calcul des chiffres…</p>'
    : `
    <h4>Régularité (4 semaines passées, 4 à venir)</h4>
    <div class="card weeks">${stats.weeks.map((w) => {
      const total = w.published + w.scheduled + w.planned + w.failed;
      return `<div class="week-col" title="${w.published} publiés · ${w.scheduled} programmés · ${w.planned} prévus · ${w.failed} en échec">
        <div class="stack">${[['published', w.published], ['scheduled', w.scheduled], ['planned', w.planned], ['failed', w.failed]].map(([k, n]) => `<i class="${k}" style="height:${(Number(n) / Math.max(7, stats.capacity ?? 7)) * 100}%"></i>`).join('')}</div>
        <span>${total}</span><span class="muted">${esc(shortDay(w.start))}</span></div>`;
    }).join('')}</div>
    <p class="legend"><i class="published"></i> publiés <i class="scheduled"></i> programmés <i class="planned"></i> prévus <i class="failed"></i> en échec</p>
    ${stats.pillars.length ? `<h4>Piliers : visé ↔ réel</h4><div class="bars">${stats.pillars.map((p) => `<div class="bar-row"><span class="bar-label">${esc(p.name)}${p.target == null ? ' <span class="pill">hors stratégie</span>' : ''}</span><span class="bar"><i style="width:${Math.min(100, p.actual)}%"></i>${p.target != null ? `<b style="left:${Math.min(100, p.target)}%"></b>` : ''}</span><span class="bar-value">${p.actual} %${p.target != null ? ` / ${p.target} %` : ''}</span></div>`).join('')}</div>` : ''}
    ${stats.promoShare != null ? `<p>Promotion : <strong>${stats.promoShare} %</strong> des contenus (objectif ${stats.promoTarget} %).</p>` : ''}
    <h4>Réseaux</h4>
    ${stats.platforms.length ? `<div class="kpis">${stats.platforms.map((p) => `<div class="card kpi"><span>${esc(net(p.platform))}</span>${p.values.map(([k, v]) => `<small>${esc(k)} : <strong>${esc(v)}</strong></small>`).join('')}</div>`).join('')}</div>` : `<p class="muted">${esc(stats.analyticsError ?? 'Pas encore de statistiques.')}</p>`}
    <h4>Vidéos</h4>
    ${videosReview(stats)}
    ${commentsReview(stats.comments)}`;
  const monthly = r
    ? `<h4>Revue · ${esc(r.period)}</h4>
      <div class="grid2"><div><h5>Ce qui a marché</h5><ul>${r.top.map((t) => `<li><strong>${esc(t.post)}</strong> — ${esc(t.why)}</li>`).join('')}</ul></div>
      <div><h5>Ce qui n'a pas marché</h5><ul>${r.flop.map((t) => `<li><strong>${esc(t.post)}</strong> — ${esc(t.why)}</li>`).join('')}</ul></div></div>
      <h5>Ce qu'on retient</h5>${list(r.learnings)}<h5>Ce qu'on change</h5>${list(r.decisions)}`
    : '';
  return top + numbers + monthly;
}

export function sectionView(id: SectionId, s: Strategy, project: Project, stats: ReviewStats | null, productBlock: string) {
  projectName = project.name;
  tabbed = STRATEGY_PAGES.has(id);
  const errors = s.errors.length ? `<p class="error-box">Section illisible : ${esc(s.errors.join(' ; '))}</p>` : '';
  const body = {
    positioning: () => positioning(s, project, productBlock),
    content: () => content(s),
    calendar: () => calendar(s, project),
    launch: () => launch(s),
    growth: () => growth(s),
    review: () => review(s, stats),
  }[id as (typeof SECTIONS)[number]['id']];
  const tabs = tabbed
    ? `<header class="page-head"><div><p class="eyebrow">${esc(project.name)}</p><h1>Stratégie</h1>
        <p class="lead">Ce que Claude construit avec toi, une méthode par onglet. Contenus et « Créer un contenu » s’en servent.</p></div></header>
      <nav class="tabs" aria-label="Stratégie">${strategyTabs(project)
        .map((t) => `<button class="tab ${t.page === id ? 'on' : ''}" data-page="${t.page}">${project.sections.includes(t.section) ? `<span class="tab-ok">${icon('ok', 13)}</span>` : icon('circle', 13)} ${esc(t.label)}</button>`)
        .join('')}</nav>`
    : '';
  return `<div class="page sec" style="--project:${esc(project.color)}">${tabs}${errors}${body ? body() : ''}</div>`;
}

const LABEL_OF: Record<string, string> = {
  positioning: 'Positionnement', content: 'Stratégie de contenu', ideas: 'Réserve d’idées',
  launch: 'Lancement', growth: 'Croissance', review: 'Bilan',
};

/** Méthode que l'assistant charge pour construire la section, selon le type de projet et ses réseaux. */
export const buildSkill = (section: string, project: Project) =>
  section === 'audience' ? 'icp-builder' : section === 'offer' || section.startsWith('product') ? 'product-marketing' : skillFor(section, project);

/** Pour la revue : ce que montre la page Bilan, en texte (réseaux comparés, puis chaque vidéo). */
function reviewFigures(stats: ReviewStats) {
  const app = `Chiffres calculés par l'app : ${JSON.stringify({ semaines: stats.weeks, piliers: stats.pillars, promotion: stats.promoShare, reseaux: stats.platforms })}.`;
  if (!stats.videos.length) return `${app}\n\nPas encore de chiffres de vidéos.`;
  const byNet = networkRows(stats.videos);
  const nets = byNet.map((r) => {
    const parts = [
      `${r.count} vidéo${r.count > 1 ? 's' : ''}`,
      r.views != null ? `${r.views.toLocaleString('fr-FR')} vues, ${r.avg!.toLocaleString('fr-FR')} par vidéo en moyenne` : 'vues inconnues',
      countsText({ likes: r.likes, comments: r.comments, shares: r.shares ?? undefined }),
      r.rate != null ? `engagement ${percent(r.rate)}` : '',
    ];
    return `- ${net(r.n)} : ${parts.filter(Boolean).join(', ')}`;
  });
  const noShares = byNet.filter((r) => r.shares == null).map((r) => net(r.n));
  const all = groupVideos(stats.videos);
  const videos = all.slice(0, 30).map((p) => {
    const per = byNet.filter((r) => p.by.has(r.n)).map((r) => `${net(r.n)} ${countsText(p.by.get(r.n))}`);
    return `- « ${p.hook.replace(/\*/g, '')} » (${p.key.split('/').pop()}, ${p.date || 'date inconnue'}) : ${per.join(' ; ')}`;
  });
  return `${app}

Vidéos par réseau (engagement : j’aime, commentaires et partages pour 100 vues${noShares.length ? ` ; ${noShares.join(', ')} ne donne pas les partages` : ''}) :
${nets.join('\n')}

Chaque vidéo, la plus vue d'abord${all.length > 30 ? ` (les 30 premières sur ${all.length})` : ''} :
${videos.join('\n')}`;
}

/** Message pour l'assistant : ajouter une cible au positionnement, sans refaire le reste. */
function audiencePrompt(project: Project, s: Strategy) {
  const now = (s.positioning?.audiences ?? []).map((a) => audienceName(s, a.id)).join(', ');
  return `Ajoute une cible au positionnement de ${project.name} avec la méthode OpenClaudia icp-builder.${now ? ` Cibles actuelles, à garder telles quelles : ${now}.` : ''} Lis d'abord config/prompts/sections.md (\`audiences\`, ${MAX_AUDIENCES} au plus), la fiche produit et config/games/${project.id}/strategy/positioning.json. Demande-moi qui est cette nouvelle cible et ce que les documents ne disent pas d'elle, puis ajoute-la au fichier sans changer le reste.${s.content ? ' Ensuite, propose-moi ce qui change dans la stratégie de contenu pour lui parler aussi (piliers et leurs `audiences`, réseaux), et ne l’écris qu’après mon accord.' : ''}`;
}

/** Message pour l'assistant : construire ou mettre à jour une section avec sa méthode. */
export function buildPrompt(section: string, project: Project, s: Strategy, stats: ReviewStats | null) {
  if (section === 'audience') return audiencePrompt(project, s);
  if (section === 'offer') return offerPrompt(project, s);
  if (section.startsWith('product')) return productPrompt(project, s, section);
  const file = `config/games/${project.id}/strategy/${section}.json`;
  const exists = !!(s as Record<string, unknown>)[section];
  const others = extraSkills(section, project);
  const extra = others.length
    ? ` Utilise aussi ${others.length > 1 ? 'les skills' : 'le skill'} ${others.join(', ')}${section === 'positioning' ? ` pour les cibles (une seule ou plusieurs)` : section === 'content' ? ' pour adapter les formats à chaque réseau' : ''}.`
    : '';
  const what = project.kind === 'perso' ? 'C’est ma marque perso : écris à la première personne, avec ma voix.' : '';
  const release = section === 'launch' && !hasRelease(project.kind) ? ' Le projet n’a pas de sortie prévue : propose plutôt un temps fort (lancement d’une offre, d’une série).' : '';
  const figures = section === 'review' && stats ? `\n\n${reviewFigures(stats)}` : '';
  return `${exists ? 'Mets à jour' : 'Construis'} la section « ${LABEL_OF[section]} » de ${project.name} avec la méthode OpenClaudia ${skillFor(section, project)}.${extra}${release} ${what} Lis d'abord config/prompts/sections.md (format exact), la fiche produit, les autres sections déjà faites et les documents du projet. Pose-moi les questions de la méthode auxquelles ils ne répondent pas, puis écris ${file}.${figures}`.replace(/ {2,}/g, ' ');
}
