import type { Project, ReviewStats, Strategy } from './api';
import { esc, shortDay, PLATFORM_LABEL } from './format';
import { icon } from './icons';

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

/** En-tête commun : méthode utilisée et bouton pour (re)construire la section avec OpenClaudia. */
function head(title: string, skill: string, filled: { skill?: string; updatedAt?: string } | null, section: string, intro: string) {
  return `
  <header class="page-head">
    <div>
      <p class="eyebrow">${esc(projectName)} · méthode OpenClaudia</p>
      <h1>${esc(title)}</h1>
      <p class="lead"><code>${esc(filled?.skill ?? skill)}</code>${filled?.updatedAt ? ` · mise à jour le ${esc(shortDay(filled.updatedAt.slice(0, 10)))}` : ' · pas encore construite'}</p>
    </div>
    <div class="page-actions"><button class="${filled ? '' : 'primary'}" data-build="${section}">${icon('sparkles', 15)} ${filled ? 'Mettre à jour avec OpenClaudia' : 'Construire avec OpenClaudia'}</button></div>
  </header>
  ${filled ? '' : `<div class="card section-intro"><p>${intro}</p><p class="muted" style="margin-top:8px">L’assistant charge la méthode, te pose ses questions, puis remplit cette page.</p></div>`}`;
}

function positioning(s: Strategy, productBlock: string) {
  const p = s.positioning;
  const top = head('Positionnement', 'product-marketing', p, 'positioning',
    'La méthode d’April Dunford (skill product-marketing) part de ce que le joueur ferait sans ton jeu, isole ce qui n’existe que chez toi et sa valeur, puis désigne le joueur qui en profite le plus et la bonne catégorie. Elle en tire une phrase de positionnement et trois promesses avec leurs preuves. Le skill icp-builder dresse le portrait du joueur cible.');
  if (!p) return top + `<h4 class="sub">Notes libres</h4>${productBlock}`;
  const persona = p.persona;
  return `${top}
    ${p.statement ? `<blockquote class="statement">${esc(p.statement)}</blockquote>` : ''}
    <div class="value-props">${p.valueProps.map((v) => `<div class="card vp"><strong>${esc(v.benefit)}</strong><p>${esc(v.proof)}</p></div>`).join('')}</div>
    <div class="grid2">
      <div><h4>Ce que le joueur ferait sans le jeu</h4>${list(p.alternatives)}</div>
      <div><h4>Catégorie</h4><p>${esc(p.category || '—')}</p><h4>Joueur cible</h4><p>${esc(p.target.who)}</p><p class="muted">${esc(p.target.situation)}</p></div>
    </div>
    <h4>Ce qui n'existe que chez toi</h4>
    <table class="table"><tbody>${p.uniqueAttributes.map((a) => `<tr><td>${esc(a.attribute)}</td><td class="muted">→ ${esc(a.value)}</td></tr>`).join('')}</tbody></table>
    ${persona.name ? `<div class="card persona"><h4>${esc(persona.name)}</h4><p>${esc(persona.description)}</p>
      <div class="grid2"><div><h5>Ce qui l'agace</h5>${list(persona.pains)}</div><div><h5>Ce qu'il cherche</h5>${list(persona.goals)}</div>
      <div><h5>Ses objections</h5>${list(persona.objections)}</div><div><h5>Où le trouver</h5>${list(persona.channels)}</div></div></div>` : ''}
    ${p.doNotSay.length ? `<h4>À ne jamais dire</h4>${list(p.doNotSay)}` : ''}
    <h4 class="sub">Notes libres</h4>${productBlock}`;
}

function content(s: Strategy) {
  const c = s.content;
  const top = head('Stratégie de contenu', 'content-calendar', c, 'content',
    'Le skill content-calendar définit 3 à 5 piliers de contenu avec leur part, la règle 80/20 (80 % de contenu utile ou divertissant, 20 % de promotion), des jours thématiques, la fréquence par réseau et les dates clés. Dès qu’elle existe, l’app publie selon ces piliers et ces créneaux.');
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
    <div class="bars">${c.pillars.map((p) => `<div class="bar-row"><span class="bar-label">${esc(p.name)}${p.promotional ? ' <span class="pill">promo</span>' : ''}</span><span class="bar"><i style="width:${Math.min(100, p.share)}%"></i></span><span class="bar-value">${p.share} %</span><p class="muted bar-desc">${esc(p.description)}</p></div>`).join('')}</div>
    <div class="grid2">
      <div><h4>Jours thématiques</h4><table class="table"><tbody>${c.themeDays.map((t) => `<tr><td>${DAY[t.day] ?? t.day}</td><td>${esc(t.theme)}</td><td class="muted">${esc(c.pillars.find((p) => p.id === t.pillar)?.name ?? t.pillar)}</td></tr>`).join('')}</tbody></table></div>
      <div><h4>Fréquence par réseau</h4><table class="table"><tbody>${c.frequency.map((f) => `<tr><td>${esc(net(f.platform))}</td><td>${f.perWeek} / semaine</td><td class="muted">${esc(f.best)}</td></tr>`).join('')}</tbody></table></div>
    </div>
    ${c.keyDates.length ? `<h4>Dates clés</h4><ul>${c.keyDates.map((k) => `<li><strong>${esc(k.date)}</strong> · ${esc(k.label)}</li>`).join('')}</ul>` : ''}`;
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
          <span class="muted">${esc(x.format)}${x.platform ? ` · ${esc(net(x.platform))}` : ''}</span>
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
    ${stats.platforms.length ? `<div class="kpis">${stats.platforms.map((p) => `<div class="card kpi"><span>${esc(net(p.platform))}</span>${p.values.map(([k, v]) => `<small>${esc(k)} : <strong>${esc(v)}</strong></small>`).join('')}</div>`).join('')}</div>` : `<p class="muted">${esc(stats.analyticsError ?? 'Pas encore de statistiques.')}</p>`}`;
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
  const errors = s.errors.length ? `<p class="error-box">Section illisible : ${esc(s.errors.join(' ; '))}</p>` : '';
  const body = {
    positioning: () => positioning(s, productBlock),
    content: () => content(s),
    calendar: () => calendar(s, project),
    launch: () => launch(s),
    growth: () => growth(s),
    review: () => review(s, stats),
  }[id as (typeof SECTIONS)[number]['id']];
  return `<div class="page sec" style="--project:${esc(project.color)}">${errors}${body ? body() : ''}</div>`;
}

const SKILL_OF: Record<string, string> = {
  positioning: 'product-marketing', content: 'content-calendar', ideas: 'content-calendar',
  launch: 'launch-strategy', growth: 'growth-strategy', review: 'content-calendar',
};
const LABEL_OF: Record<string, string> = {
  positioning: 'Positionnement', content: 'Stratégie de contenu', ideas: 'Réserve d’idées',
  launch: 'Lancement', growth: 'Croissance', review: 'Bilan',
};

export const buildSkill = (section: string) => SKILL_OF[section] ?? 'marketing-ideas';

/** Message pour l'assistant : construire ou mettre à jour une section avec sa méthode. */
export function buildPrompt(section: string, project: Project, s: Strategy, stats: ReviewStats | null) {
  const file = `config/games/${project.id}/strategy/${section}.json`;
  const exists = !!(s as Record<string, unknown>)[section];
  const extra =
    section === 'positioning' ? ' Utilise aussi le skill icp-builder pour le joueur cible.'
    : section === 'review' && stats ? ` Chiffres calculés par l'app : ${JSON.stringify({ semaines: stats.weeks, piliers: stats.pillars, promotion: stats.promoShare, reseaux: stats.platforms })}.`
    : '';
  return `${exists ? 'Mets à jour' : 'Construis'} la section « ${LABEL_OF[section]} » de ${project.name} avec la méthode OpenClaudia ${SKILL_OF[section]}.${extra} Lis d'abord config/prompts/sections.md (format exact), la fiche produit, les autres sections déjà faites et les documents du jeu. Pose-moi les questions de la méthode auxquelles ils ne répondent pas, puis écris ${file}.`;
}
