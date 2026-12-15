import type { Project, Strategy } from './api';
import { audienceName } from './audiences';
import { esc, PLATFORM_LABEL, shortDay } from './format';
import { icon } from './icons';
import { STRATEGY_TABS, strategyCount, strategyTabs } from './shell';

/**
 * « Ce qu’Iris sait » : une carte par question, avec l’essentiel de la réponse. « Corriger » ouvre la page
 * complète de la question (ses onglets gardent tout le détail) ; « Revoir avec Iris » relance sa méthode.
 */

const WHAT: Record<string, string> = {
  positioning: 'Ce que les gens feraient sans toi, ce qui n’existe que chez toi, et qui en profite le plus.',
  content: 'Les sujets dont tu parles, la part de chacun, et le rythme sur chaque réseau.',
  ideas: 'Une réserve d’idées rangées par sujet, pour ne jamais partir de zéro.',
  launch: 'Le type de lancement, les étapes semaine par semaine et les chiffres à suivre.',
  growth: 'Le chiffre qui montre que ça marche, et les essais à tenter pour le faire monter.',
};
const LAUNCH_TYPE: Record<string, string> = {
  stealth: 'Discret', 'closed-beta': 'Bêta fermée', 'open-beta': 'Bêta ouverte', soft: 'Lancement en douceur', public: 'Sortie publique', rolling: 'Ouverture progressive',
};
const FORMAT_NAME = { video: 'vidéo', carrousel: 'carrousel', image: 'image', texte: 'post texte', story: 'story' } as const;
const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

type Card = { q: string; section: string; body: string | null; wide?: boolean };

const tabOf = (section: string) => STRATEGY_TABS.find((t) => t.section === section)!;
const skillOf = (s: Strategy, section: string) =>
  (s as unknown as Record<string, { skill?: string; updatedAt?: string } | null>)[section] ?? null;

function card(c: Card, s: Strategy, color: string) {
  const tab = tabOf(c.section);
  const filled = skillOf(s, c.section);
  const has = !!filled;
  const body = c.body ?? '<p class="muted">Rien à résumer ici pour l’instant : « Corriger » montre tout le détail.</p>';
  const method = `Méthode : ${esc(tab.method)}${filled?.skill ? ` (${esc(filled.skill)})` : ''}${filled?.updatedAt ? ` · revue le ${esc(shortDay(filled.updatedAt.slice(0, 10)))}` : ''}`;
  return `<article class="kcard card ${has ? '' : 'todo'} ${c.wide ? 'wide' : ''}">
    <header><h2 class="kq">${esc(c.q)}</h2>${has ? `<span class="who-chip done">${icon('check', 11)}Iris le sait</span>` : `<span class="who-chip you">${icon('hand', 11)}À compléter</span>`}</header>
    <div class="kbody">${has ? body : `<div class="k-todo"><nakiros-iris class="follow" state="waiting" color="${esc(color)}" style="width:46px"></nakiros-iris><p class="muted">${esc(WHAT[c.section] ?? '')} Iris te pose ses questions une par une, tu réponds comme tu parles.</p></div>`}</div>
    <footer><span class="faint">${method}</span>${has
      ? `<button class="ghost small" data-page="${tab.page}">Corriger</button><button class="ghost small" data-build="${c.section}">${icon('sparkles', 13)} Revoir avec Iris</button>`
      : `<button class="primary you small" data-build="${c.section}">${icon('sparkles', 13)} Répondre avec Iris</button>`}</footer>
  </article>`;
}

/** Pour qui ? : les cibles, la principale d'abord. */
function audiences(s: Strategy) {
  const all = s.positioning?.audiences ?? [];
  if (!all.length) return null;
  return all.map((a, i) => `<div class="persona">${all.length > 1 ? `<span class="who-chip ${i ? 'plan' : 'iris'}">${i ? 'secondaire' : 'principale'}</span>` : ''}
    <b>${esc(audienceName(s, a.id))}</b>${a.who || a.situation ? `<p class="muted">${esc([a.who, a.situation].filter(Boolean).join(' '))}</p>` : ''}</div>`).join('');
}

/** Pourquoi toi ? : la phrase qui te résume et les promesses. */
function why(s: Strategy) {
  const p = s.positioning;
  if (!p || (!p.statement && !p.valueProps.length)) return null;
  return `${p.statement ? `<p class="quote">« ${esc(p.statement.replace(/^«\s*|\s*»$/g, ''))} »</p>` : ''}
    ${p.valueProps.length ? `<div class="k-chips">${p.valueProps.map((v) => `<span class="k-chip" title="${esc(v.proof)}">${icon('check', 12)}${esc(v.benefit)}</span>`).join('')}</div>` : ''}`;
}

/** Quoi raconter ? : la part de chaque pilier, puis le mélange des formats. */
function pillars(s: Strategy) {
  const c = s.content;
  if (!c?.pillars.length) return null;
  // Une ligne par pilier : cinq noms longs ne tiennent pas dans une barre d'une demi-carte.
  const top = Math.max(1, ...c.pillars.map((p) => p.share));
  const lead = c.pillars.findIndex((p) => p.share === top);
  const bar = `<ul class="pillars">${c.pillars
    .map((p, i) => `<li class="${i === lead ? 'main' : ''}" title="${esc(p.description)}"><b>${esc(p.name)}</b><span class="pl-track" aria-hidden="true"><i style="width:${Math.round((p.share / top) * 100)}%"></i></span><span class="num">${p.share} %</span></li>`).join('')}</ul>`;
  const sums = (Object.keys(FORMAT_NAME) as (keyof typeof FORMAT_NAME)[])
    .map((f) => [f, (c.formatMix ?? []).reduce((n, m) => n + (m[f] ?? 0), 0)] as const).filter(([, n]) => n > 0);
  const all = sums.reduce((n, [, v]) => n + v, 0);
  // Espace insécable : « 20 % » ne se coupe pas en fin de ligne.
  const formats = all ? `Formats : ${sums.sort((a, b) => b[1] - a[1]).map(([f, n]) => `${Math.round((n / all) * 100)}&nbsp;% ${FORMAT_NAME[f]}`).join(', ')}.` : '';
  const mix = `${c.mix.value}&nbsp;% utile, ${c.mix.promo}&nbsp;% promotion.`;
  return `${bar}<p class="muted">${formats ? `${formats} ` : ''}${mix}</p>`;
}

/** À quel rythme ? : les jours et l'heure des vidéos, puis la fréquence sur chaque réseau. */
function rhythm(s: Strategy) {
  const c = s.content;
  if (!c || (!c.videoSlots.length && !c.frequency.length)) return null;
  const at = new Map<number, string>();
  for (const slot of c.videoSlots) for (const d of slot.days) if (!at.has(d)) at.set(d, slot.time);
  const strip = c.videoSlots.length
    ? `<div class="wk-strip">${DAYS.map((d, i) => `<span class="${at.has(i + 1) ? 'on' : ''}"><b>${d}</b>${at.has(i + 1) ? `<small class="num">${esc(at.get(i + 1)!)}</small>` : ''}</span>`).join('')}</div>`
    : '';
  const freq = c.frequency.map((f) => `${esc(PLATFORM_LABEL[f.platform] ?? f.platform)} ${f.perWeek} par semaine`).join(' · ');
  const cap = c.capacityPerWeek != null ? `Au plus ${c.capacityPerWeek} contenus par semaine.` : '';
  return `${strip}${freq || cap ? `<p class="muted">${[freq, cap].filter(Boolean).join(' · ')}</p>` : ''}`;
}

/** Quelles idées en réserve ? : combien, et les prochaines. */
function ideas(s: Strategy) {
  const i = s.ideas;
  if (!i) return null;
  const open = i.ideas.filter((x) => x.status !== 'faite');
  const kept = open.filter((x) => x.status === 'retenue');
  const next = [...kept, ...open.filter((x) => x.status !== 'retenue')].slice(0, 3);
  const pillar = (id: string) => s.content?.pillars.find((p) => p.id === id)?.name ?? id;
  return `<p class="goal"><b class="num">${open.length}</b> idée${open.length > 1 ? 's' : ''} en réserve${kept.length ? `, dont ${kept.length} retenue${kept.length > 1 ? 's' : ''}` : ''}</p>
    ${next.length ? `<ul class="facts">${next.map((x) => `<li>${icon(x.status === 'retenue' ? 'star' : 'idea', 14)}<span>${esc(x.title)} <span class="faint">· ${esc(pillar(x.pillar))}</span></span></li>`).join('')}</ul>` : ''}`;
}

/** Comment le lancer ? : le type, la date et les actions faites. */
function launch(s: Strategy) {
  const l = s.launch;
  if (!l) return null;
  const tasks = l.phases.flatMap((p) => p.tasks);
  const done = tasks.filter((t) => t.done).length;
  return `<p class="goal"><b>${esc(LAUNCH_TYPE[l.type] ?? l.type)}</b> ${l.date ? `le ${esc(shortDay(l.date))}` : '· date à décider'}</p>
    ${tasks.length ? `<div class="goal-bar"><i style="width:${Math.round((done / tasks.length) * 100)}%"></i></div><p class="muted num">${done} action${done > 1 ? 's' : ''} faite${done > 1 ? 's' : ''} sur ${tasks.length}</p>` : ''}`;
}

const num = (v: string | null) => {
  const n = v ? Number(v.replace(/[\s  ]/g, '').replace(',', '.').replace(/[^\d.]/g, '')) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Quel objectif ? : le chiffre suivi, où il en est et où il doit aller. */
function goal(s: Strategy) {
  const g = s.growth;
  if (!g) return null;
  const { metric, why: reason, current, target } = g.northStar;
  const now = num(current), to = num(target);
  return `<p class="goal"><b>${esc(metric)}</b>${target ? ` · objectif ${esc(target)}` : ''}</p>
    ${now && to ? `<div class="goal-bar"><i style="width:${Math.min(100, Math.round((now / to) * 100))}%"></i></div>` : ''}
    <p class="muted">${current ? `${esc(current)} aujourd’hui. ` : ''}${esc(reason)}</p>`;
}

export function knowledgePage(p: Project, s: Strategy, productBlock: string) {
  const known = strategyCount(p);
  const tabs = new Set(strategyTabs(p).map((t) => t.section));
  const has = (section: string) => p.sections.includes(section);
  const cards: Card[] = [];
  if (has('positioning')) cards.push({ q: 'Pour qui ?', section: 'positioning', body: audiences(s), wide: true }, { q: 'Pourquoi toi ?', section: 'positioning', body: why(s), wide: true });
  else cards.push({ q: tabOf('positioning').question, section: 'positioning', body: null, wide: true });
  if (has('content')) cards.push({ q: 'Quoi raconter ?', section: 'content', body: pillars(s) }, { q: 'À quel rythme ?', section: 'content', body: rhythm(s) });
  else cards.push({ q: tabOf('content').question, section: 'content', body: null });
  cards.push({ q: 'Quelles idées en réserve ?', section: 'ideas', body: has('ideas') ? ideas(s) : null });
  if (tabs.has('launch')) cards.push({ q: 'Comment le lancer ?', section: 'launch', body: has('launch') ? launch(s) : null });
  cards.push({ q: 'Quel objectif ?', section: 'growth', body: has('growth') ? goal(s) : null });
  const color = p.color;
  const never = s.positioning?.doNotSay ?? [];
  const small = cards.filter((c) => !c.wide).length;
  const more = `<article class="kcard card k-more ${small % 2 ? '' : 'wide'}"><header><h2 class="kq">Ce qu’Iris doit savoir en plus</h2></header>
    <div class="kbody">${never.length ? `<ul class="facts">${never.map((f) => `<li>${icon('alert', 14)}<span>${esc(f)}</span></li>`).join('')}</ul>` : ''}${productBlock}</div></article>`;
  return `<div class="page sec knowledge" style="--project:${esc(color)}">
    <header class="page-head"><div><p class="kicker">${known.built} réponse${known.built > 1 ? 's' : ''} sur ${known.total}</p><h1>Ce qu’Iris sait de ${esc(p.name)}</h1>
      <p class="lead">Iris écrit à partir de ces réponses. Corrige-les quand tu veux : tout ce qu’elle écrira ensuite en tiendra compte.</p></div></header>
    ${s.errors.length ? `<p class="error-box">Section illisible : ${esc(s.errors.join(' ; '))}</p>` : ''}
    <div class="kgrid">${cards.map((c) => card(c, s, color)).join('')}${more}</div>
  </div>`;
}
