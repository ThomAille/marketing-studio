import type { Positioning, Project, ReviewStats, Strategy } from './api';
import { audienceDiff, audienceName, audiencesBlock, coverageHint, MAX_AUDIENCES, pillarAudiences } from './audiences';
import { esc, languageLabel, shortDay, PLATFORM_LABEL } from './format';
import { icon } from './icons';
import { extraSkills, hasRelease, skillFor } from './kinds';
import { offerLabel, offerPrompt, productDiff, productPrompt, productsBlock } from './products';
import { templateName } from './templates';
import { echoesPage, reviewFigures } from './echoesPage';
import { STRATEGY_PAGES, STRATEGY_TABS, strategyCount, strategyTabs } from './shell';

export const SECTIONS = [
  { id: 'positioning', label: 'Positionnement', skill: 'product-marketing' },
  { id: 'content', label: 'Stratégie de contenu', skill: 'content-calendar' },
  { id: 'calendar', label: 'Calendrier', skill: 'content-calendar' },
  { id: 'launch', label: 'Lancement', skill: 'launch-strategy' },
  { id: 'growth', label: 'Croissance', skill: 'growth-strategy' },
  { id: 'review', label: 'Échos', skill: 'content-calendar' },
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
let projectColor = '';

/** En-tête commun : méthode utilisée et bouton pour (re)construire la section avec Claude. */
function head(title: string, skill: string, filled: { skill?: string; updatedAt?: string } | null, section: string, intro: string) {
  const build = `<button class="${filled ? 'magic' : 'primary you'}" data-build="${section}">${icon('sparkles', 15)} ${filled ? 'Revoir avec Iris' : 'Répondre avec Iris'}</button>`;
  const intro2 = filled ? '' : `<div class="card section-intro"><div class="si-iris"><nakiros-iris class="follow" state="waiting" color="${esc(projectColor)}" style="width:50px"></nakiros-iris><div><p>${intro}</p><p class="muted" style="margin-top:8px">Iris te pose ses questions une par une, tu réponds comme tu parles, puis elle remplit cette page.</p></div></div></div>`;
  const tab = STRATEGY_TABS.find((t) => t.section === section);
  if (tabbed)
    return `<header class="page-head sub">
      <div><h2>${esc(tab?.question ?? title)}</h2>
        <p class="method-line">${filled ? `<span class="who-chip done">${icon('check', 11)}Iris le sait</span>` : `<span class="who-chip you">${icon('hand', 11)}À compléter</span>`}
          <span class="faint">Méthode : ${esc(tab?.method ?? title)} (<code>${esc(filled?.skill ?? skill)}</code>)${filled?.updatedAt ? ` · revue le ${esc(shortDay(filled.updatedAt.slice(0, 10)))}` : ''}</span></p></div>
      <div class="page-actions">${build}</div>
    </header>${intro2}`;
  return `
  <header class="page-head">
    <div>
      <p class="eyebrow">${esc(projectName)} · méthode OpenClaudia</p>
      <h1>${esc(title)}</h1>
      <p class="lead"><code>${esc(filled?.skill ?? skill)}</code>${filled?.updatedAt ? ` · mise à jour le ${esc(shortDay(filled.updatedAt.slice(0, 10)))}` : ' · pas encore construite'}</p>
    </div>
    <div class="page-actions"><button class="${filled ? '' : 'primary'}" data-build="${section}">${icon('sparkles', 15)} ${filled ? 'Mettre à jour avec Iris' : 'Construire avec Iris'}</button></div>
  </header>
  ${filled ? '' : `<div class="card section-intro"><p>${intro}</p><p class="muted" style="margin-top:8px">Iris charge la méthode, te pose ses questions, puis remplit cette page.</p></div>`}`;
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
    'Ce que les gens feraient sans toi, ce qui n’existe que chez toi, et qui en profite le plus. Iris en tire une phrase qui te résume, trois promesses avec leurs preuves, et le portrait de tes cibles : une seule, ou plusieurs.');
  if (!p) return top + `<h4 class="sub">Ce qu’Iris doit savoir en plus</h4>${productBlock}`;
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
    <h4 class="sub">Ce qu’Iris doit savoir en plus</h4>${productBlock}`;
}

function content(s: Strategy) {
  const c = s.content;
  const top = head('Stratégie de contenu', 'content-calendar', c, 'content',
    'Les trois à cinq sujets dont tu parles et la part de chacun, l’équilibre entre contenu utile et promotion (80/20), les jours à thème et le rythme sur chaque réseau. Dès que c’est rempli, l’app publie selon ces sujets et ces créneaux.');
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
    return '<p class="hint">Pas encore de mélange de formats par réseau : « Mettre à jour avec Iris » l’ajoute (combien de vidéos, carrousels, images, posts texte et stories par semaine sur chaque réseau). La page « Créer un contenu » de l’Atelier s’en sert pour conseiller un format.</p>';
  const n = (v: number) => (v ? `<strong>${v}</strong>` : '<span class="muted">·</span>');
  return `<h4>Formats par réseau, par semaine</h4>
    <table class="table"><thead><tr><th></th><th>Vidéos</th><th>Carrousels</th><th>Images</th><th>Posts texte</th><th>Stories</th><th></th></tr></thead>
    <tbody>${mix.map((m) => `<tr><td>${esc(net(m.platform))}</td><td>${n(m.video)}</td><td>${n(m.carrousel)}</td><td>${n(m.image)}</td><td>${n(m.texte)}</td><td>${n(m.story ?? 0)}</td><td class="muted">${esc(m.why ?? '')}</td></tr>`).join('')}</tbody></table>`;
}

function calendar(s: Strategy, project: Project) {
  const i = s.ideas;
  const top = head('Calendrier et réserve d’idées', 'content-calendar', i, 'ideas',
    'Une réserve d’idées rangées par sujet, et ce qu’on peut tirer d’un contenu déjà publié. Les idées retenues nourrissent ce qu’Iris écrit ensuite.');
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
    'Le type de lancement (bêta fermée ou ouverte, sortie en douceur ou publique…), les étapes semaine par semaine avec des actions à cocher, et les chiffres à suivre (inscrits, joueurs qui reviennent après 1, 7 et 30 jours…).');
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
    'Le chiffre qui montre que les gens trouvent de la valeur, le parcours de la découverte à la recommandation, et les essais à tenter, les plus prometteurs d’abord.');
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

export function sectionView(id: SectionId, s: Strategy, project: Project, stats: ReviewStats | null, productBlock: string) {
  projectName = project.name;
  tabbed = STRATEGY_PAGES.has(id);
  projectColor = project.color;
  const known = strategyCount(project);
  const errors = s.errors.length ? `<p class="error-box">Section illisible : ${esc(s.errors.join(' ; '))}</p>` : '';
  const body = {
    positioning: () => positioning(s, project, productBlock),
    content: () => content(s),
    calendar: () => calendar(s, project),
    launch: () => launch(s),
    growth: () => growth(s),
    review: () => echoesPage(s, stats, project),
  }[id as (typeof SECTIONS)[number]['id']];
  const tabs = tabbed
    ? `<header class="page-head"><div><button class="ghost small k-back" data-page="knowledge" title="Toutes les réponses">${icon('left', 14)} Ce qu’Iris sait · ${known.built} sur ${known.total}</button><h1>Ce qu’Iris sait de ${esc(project.name)}</h1></div></header>
      <nav class="tabs" aria-label="Ce qu’Iris sait">${strategyTabs(project)
        .map((t) => `<button class="tab ${t.page === id ? 'on' : ''}" data-page="${t.page}">${project.sections.includes(t.section) ? `<span class="tab-ok">${icon('ok', 13)}</span>` : icon('circle', 13)} ${esc(t.label)}</button>`)
        .join('')}</nav>`
    : '';
  return `<div class="page sec" style="--project:${esc(project.color)}">${tabs}${errors}${body ? body() : ''}</div>`;
}

const LABEL_OF: Record<string, string> = {
  positioning: 'Positionnement', content: 'Stratégie de contenu', ideas: 'Réserve d’idées',
  launch: 'Lancement', growth: 'Croissance', review: 'Échos (la revue)',
};

/** Méthode que l'assistant charge pour construire la section, selon le type de projet et ses réseaux. */
export const buildSkill = (section: string, project: Project) =>
  section === 'audience' ? 'icp-builder' : section === 'offer' || section.startsWith('product') ? 'product-marketing' : skillFor(section, project);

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
