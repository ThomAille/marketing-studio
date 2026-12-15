// Échos (l'ancien Bilan) : ce que les posts ont rapporté sur 7, 14 ou 30 jours (chiffres clés), le ciel
// des vidéos et ce qu'Iris en retient, puis les posts publiés. Le détail (réseaux comparés, commentaires,
// régularité, piliers, revue complète) reste à portée, replié sous la page.
import { api, type AnalyzeOutcome, type CommentReport, type Counts, type Project, type ReviewStats, type Strategy, type XStatsOutcome } from './api';
import { addDays, countsText, esc, PLATFORM_LABEL, plainHook, shortDay, todayIso } from './format';
import { icon } from './icons';
import { lessonsCard, skyCard } from './echoes';
import { A } from './atelierState';
import { thumbOf } from './atelierView';
import { app, rerender, toast } from './state';
import { loadDrafts } from './drafts';

const list = (items: string[]) => (items.length ? `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">—</p>');
const net = (p: string) => PLATFORM_LABEL[p] ?? p;
const NUM = new Intl.NumberFormat('fr-FR');
const COMPACT = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });
const SHORT_NET: Record<string, string> = { youtube: 'YT', instagram: 'IG', tiktok: 'TT', x: 'X', linkedin: 'IN', facebook: 'FB', threads: 'TH' };

/** Période regardée, gardée d'une fois sur l'autre. */
const PERIODS = [7, 14, 30];
let period = PERIODS.includes(Number(localStorage.getItem('echo-days'))) ? Number(localStorage.getItem('echo-days')) : 14;
/** Le détail replié reste ouvert quand la page se redessine. */
let moreOpen = false;
/** Projet dont Iris lit les chiffres X en ce moment. */
let readingX: string | null = null;

/** « Relever les chiffres X » : X n'a pas d'API gratuite, Iris lit la page des chiffres de chaque post dans le navigateur. */
const xStatsButton = (p: Project) =>
  p.platforms.includes('x') || p.languages.some((l) => l.platforms.includes('x'))
    ? `<button class="small echo-x" data-x-stats="${esc(p.id)}" ${readingX ? 'disabled' : ''} title="Iris ouvre dans ton navigateur la page des chiffres de chaque post X publié depuis plus de 24 h (environ 0,15 $ par relevé)">${icon('chart', 13)} ${readingX === p.id ? 'Lecture des chiffres X… (2 à 5 min)' : 'Relever les chiffres X'}</button>`
    : '';

function xOutcomeText(o: XStatsOutcome) {
  if (o.note) return `Chiffres X : ${o.note}`;
  const parts = [`Chiffres X : ${o.read} post${o.read > 1 ? 's' : ''} lu${o.read > 1 ? 's' : ''}`];
  if (o.missed.length) parts.push(`${o.missed.length} sans chiffres (détail dans le journal)`);
  if (o.young) parts.push(`${o.young} de moins de 24 h, à relever demain`);
  return parts.join(' — ');
}

/** Ce que disent les commentaires : questions fréquentes, énigmes trouvées ou ratées. */
function commentsReview(c: ReviewStats['comments'] | undefined) {
  if (!c) return '';
  if (!c.total) return '<h4>Commentaires</h4><p class="muted">Pas encore de commentaire lu (YouTube et Instagram par leurs API ; TikTok quand tu lances l’analyse).</p>';
  return `<h4>Commentaires</h4>
    <div class="kpis">
      <div class="card kpi"><span>Lus</span><strong>${c.total}</strong><small>${c.byKind.map(([k, n]) => `${esc(k)} : ${n}`).join(' · ')}</small></div>
      <div class="card kpi"><span>Réponses envoyées</span><strong>${c.replied}</strong><small>${c.toValidate} à valider</small></div>
    </div>
    ${c.riddles.length ? `<h5>Énigmes</h5><table class="table"><thead><tr><th>Post</th><th>Trouvée</th><th>Ratée</th><th>En attente de la solution</th></tr></thead><tbody>${c.riddles.map((r) => `<tr><td>${esc(r.post)}</td><td>${r.found}</td><td>${r.missed}</td><td class="muted">${r.pending}</td></tr>`).join('')}</tbody></table>` : ''}
    ${c.questions.length ? `<h5>Questions posées</h5>${list(c.questions)}` : ''}`;
}

/** Projet dont Iris lit les commentaires en ce moment. */
let analyzing: string | null = null;
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Une liste du bilan, ou rien quand les commentaires n'en disent rien. */
function reportList(title: string, items: string[]) {
  return items.length ? `<div class="ec-list"><h3>${esc(title)}</h3><ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
}

/** Une idée de post tirée des commentaires, à faire avec Iris (elle propose, tu valides). */
function idea(p: Project, x: string) {
  const ask = `Dans les commentaires de ${p.name}, une idée de post : « ${x} ». Propose-moi ce post (format, texte, visuel) et attends mon accord avant de le créer.`;
  return `<li><span>${esc(x)}</span><button class="small" data-ask-iris="${esc(ask)}">${icon('sparkles', 12)} En faire un post</button></li>`;
}

function reportBody(p: Project, r: CommentReport) {
  const lists = reportList('Ce qu’on te demande', r.asks) + reportList('Ce qui plaît', r.likes) + reportList('Ce qui coince', r.criticisms);
  return `<p class="ec-summary">${esc(r.summary)}</p>
    ${lists ? `<div class="ec-grid">${lists}</div>` : ''}
    ${r.ideas.length ? `<div class="ec-ideas"><h3>Idées de posts</h3><ul>${r.ideas.map((x) => idea(p, x)).join('')}</ul></div>` : ''}`;
}

/** « Ce que disent les commentaires » : le bilan d'Iris et le bouton qui la fait lire (à la demande, payant). */
function commentsSection(p: Project, c: ReviewStats['comments']) {
  const r = c.report;
  const busy = analyzing === p.id;
  const when = r ? new Date(r.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : '';
  const head = r ? `bilan du ${when}, sur ${plural(r.comments, 'commentaire', 'commentaires')} des 30 derniers jours` : 'Iris ne les a pas encore lus';
  const label = busy ? 'Iris lit les commentaires… (1 à 3 min)' : c.toAnalyze ? `Analyser ${plural(c.toAnalyze, 'commentaire', 'commentaires')}` : 'Analyser les commentaires';
  const body = r
    ? reportBody(p, r)
    : `<p class="muted">${c.total ? `${plural(c.total, 'commentaire lu', 'commentaires lus')} ; ceux qui attendent une réponse sont dans Aujourd’hui.` : 'Pas encore de commentaire lu.'} Quand tu lances l’analyse, Iris lit aussi TikTok, propose une réponse à chaque commentaire et, dès 5 commentaires sur 30 jours, te dit ce qu’on demande, ce qui plaît, ce qui coince et les idées de posts à en tirer.</p>`;
  return `<section class="echo-sec"><div class="sec-head"><h2>Ce que disent les commentaires</h2><p>${esc(head)}</p></div>
    <div class="card ecomments">${body}
      <div class="ec-foot"><button class="${r ? 'small' : 'primary magic small'}" data-analyze-comments="${esc(p.id)}" ${busy || analyzing ? 'disabled' : ''}>${icon(busy ? 'refresh' : 'sparkles', 13)} ${esc(label)}</button>
        <span>YouTube et Instagram arrivent seuls ; TikTok se lit dans le navigateur à l’analyse. Les réponses proposées attendent ta validation dans Aujourd’hui.</span></div>
    </div></section>`;
}

/** Message de fin d'une analyse. */
function outcomeText(o: AnalyzeOutcome) {
  const parts = [o.analyzed ? `${plural(o.analyzed, 'commentaire lu', 'commentaires lus')} par Iris, ${plural(o.proposed, 'réponse proposée', 'réponses proposées')} dans Aujourd’hui` : 'Rien de nouveau à lire'];
  if (o.read) parts.unshift(plural(o.read, 'nouveau commentaire', 'nouveaux commentaires'));
  if (o.ignored) parts.push(`${plural(o.ignored, 'écarté', 'écartés')} (spam, fil déjà répondu)`);
  if (o.report) parts.push('bilan refait');
  return [parts.join(' · '), ...o.notes].join(' — ');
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

/** Pour la revue : ce que montre la page Échos, en texte (réseaux comparés, puis chaque vidéo). */
export function reviewFigures(stats: ReviewStats) {
  const app = `Chiffres calculés par l'app : ${JSON.stringify({ semaines: stats.weeks, piliers: stats.pillars, promotion: stats.promoShare })}.`;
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

type Video = ReviewStats['videos'][number];

/** Les vidéos publiées entre `from` et `to` (jours inclus). */
const between = (videos: Video[], from: string, to: string) => videos.filter((v) => v.date && v.date >= from && v.date <= to);

/** « +38 % par rapport à la semaine d'avant », ou rien quand il n'y a pas de quoi comparer. */
function trend(now: number, before: number) {
  if (!before) return '';
  const pct = Math.round(((now - before) / before) * 100);
  return `${pct >= 0 ? '+' : ''}${pct} % par rapport ${period === 7 ? 'à la semaine' : period === 14 ? 'aux deux semaines' : 'au mois'} d’avant`;
}

function kpis(stats: ReviewStats, now: Video[], before: Video[]) {
  const views = sum(now.map((v) => v.views));
  const comments = sum(now.map((v) => v.comments));
  const likes = sum(now.map((v) => v.likes));
  const posts = new Set(now.map((v) => v.key)).size;
  const riddles = stats.comments.riddles.reduce((a, r) => ({ found: a.found + r.found, missed: a.missed + r.missed }), { found: 0, missed: 0 });
  const tries = riddles.found + riddles.missed;
  const cards: [string, string, string][] = [
    ['Posts publiés', String(posts), `sur ${period} jours`],
    ['Vues', COMPACT.format(views), trend(views, sum(before.map((v) => v.views))) || `sur ${period} jours`],
    ['Commentaires', NUM.format(comments), `sur ${posts} post${posts > 1 ? 's' : ''}`],
    tries ? ['Bonnes réponses', `${Math.round((riddles.found / tries) * 100)} %`, 'les joueurs trouvent l’énigme'] : ['J’aime', COMPACT.format(likes), `sur ${period} jours`],
  ];
  return `<div class="ekpis">${cards.map(([l, v, s]) => `<div class="card ekpi"><p>${esc(l)}</p><b class="num">${esc(v)}</b><small>${esc(s)}</small></div>`).join('')}</div>`;
}

/** Vignette d'une vidéo, quand l'Atelier du projet a déjà listé ses posts. */
function thumb(p: Project, key: string) {
  const id = key.split('/').pop();
  const image = A.project === p.id ? (A.listing?.calendar.find((c) => c.id === id)?.image ?? null) : null;
  return `<span class="ep-thumb">${image ? thumbOf(p, image) : icon('clapper', 13)}</span>`;
}

/** « Les posts publiés » : un post par ligne, ses réseaux (lien vers chaque vidéo) et ses chiffres additionnés. */
function publishedTable(p: Project, videos: Video[]) {
  if (!videos.length) return `<p class="empty">Aucun post publié ces ${period} jours n’a encore de chiffres.</p>`;
  const rows = groupVideos(videos).sort((a, b) => b.date.localeCompare(a.date) || b.views - a.views);
  return `<div class="card etable"><table class="tbl"><thead><tr><th>Post</th><th>Date</th><th>Réseaux</th><th>Vues</th><th>J’aime</th><th>Commentaires</th></tr></thead><tbody>
    ${rows.map((r) => {
      const all = [...r.by.values()];
      const nets = [...r.by.entries()].sort(([a], [b]) => netRank(a) - netRank(b)).map(([n, v]) => {
        const chip = `<span class="net-tag"><i style="background:var(--net-${n === 'youtube' ? 'yt' : n === 'instagram' ? 'ig' : n === 'tiktok' ? 'tt' : 'other'})"></i>${esc(SHORT_NET[n] ?? n.slice(0, 2).toUpperCase())}</span>`;
        return v.url ? `<a href="${esc(v.url)}" data-link title="Voir sur ${esc(net(n))}">${chip}</a>` : chip;
      });
      return `<tr><td><span class="ep-post">${thumb(p, r.key)}<span>${esc(plainHook(r.hook))}</span></span></td><td class="ep-date">${r.date ? esc(shortDay(r.date)) : '—'}</td><td><span class="ep-nets">${nets.join('')}</span></td>
        <td class="num">${NUM.format(r.views)}</td><td class="num">${NUM.format(sum(all.map((v) => v.likes)))}</td><td class="num">${NUM.format(sum(all.map((v) => v.comments)))}</td></tr>`;
    }).join('')}</tbody></table></div>`;
}

/** Le détail de l'ancien Bilan, replié : réseaux comparés, chaque vidéo, commentaires, régularité, piliers, revue. */
function more(s: Strategy, stats: ReviewStats) {
  const r = s.review;
  const weeks = `<h4>Régularité (4 semaines passées, 4 à venir)</h4>
    <div class="card weeks">${stats.weeks.map((w) => {
      const total = w.published + w.scheduled + w.planned + w.failed;
      return `<div class="week-col" title="${w.published} publiés · ${w.scheduled} programmés · ${w.planned} prévus · ${w.failed} en échec">
        <div class="stack">${[['published', w.published], ['scheduled', w.scheduled], ['planned', w.planned], ['failed', w.failed]].map(([k, n]) => `<i class="${k}" style="height:${(Number(n) / Math.max(7, stats.capacity ?? 7)) * 100}%"></i>`).join('')}</div>
        <span>${total}</span><span class="muted">${esc(shortDay(w.start))}</span></div>`;
    }).join('')}</div>
    <p class="legend"><i class="published"></i> publiés <i class="scheduled"></i> programmés <i class="planned"></i> prévus <i class="failed"></i> en échec</p>`;
  const pillars = stats.pillars.length
    ? `<h4>Piliers : visé ↔ réel</h4><div class="bars">${stats.pillars.map((p) => `<div class="bar-row"><span class="bar-label">${esc(p.name)}${p.target == null ? ' <span class="pill">hors stratégie</span>' : ''}</span><span class="bar"><i style="width:${Math.min(100, p.actual)}%"></i>${p.target != null ? `<b style="left:${Math.min(100, p.target)}%"></b>` : ''}</span><span class="bar-value">${p.actual} %${p.target != null ? ` / ${p.target} %` : ''}</span></div>`).join('')}</div>
      ${stats.promoShare != null ? `<p>Promotion : <strong>${stats.promoShare} %</strong> des contenus (objectif ${stats.promoTarget} %).</p>` : ''}`
    : '';
  const review = r
    ? `<h4>La revue en détail · ${esc(r.period)}</h4>
      <div class="grid2"><div><h5>Ce qui a marché</h5><ul>${r.top.map((t) => `<li><strong>${esc(t.post)}</strong> — ${esc(t.why)}</li>`).join('')}</ul></div>
      <div><h5>Ce qui n'a pas marché</h5><ul>${r.flop.map((t) => `<li><strong>${esc(t.post)}</strong> — ${esc(t.why)}</li>`).join('')}</ul></div></div>`
    : '';
  return `<details class="echo-more" ${moreOpen ? 'open' : ''}><summary>${icon('right', 14)} Tout le détail : réseaux comparés, chaque vidéo, commentaires, régularité</summary>
    <div class="echo-more-body">${videosReview(stats)}${commentsReview(stats.comments)}${weeks}${pillars}${review}</div></details>`;
}

export function echoesPage(s: Strategy, stats: ReviewStats | null, p: Project) {
  const seg = `<div class="pseg" role="group" aria-label="Période">${PERIODS.map((d) => `<button class="${d === period ? 'on' : ''}" data-echo-days="${d}">${d} jours</button>`).join('')}</div>`;
  const head = `<header class="page-head"><div><h1>Échos</h1><p class="lead">Ce que tes posts ont rapporté, et ce qu’Iris en retient pour la suite.</p></div>${seg}</header>`;
  if (!stats) return `${head}<div class="echo-grid">${skyCard(null)}${lessonsCard(p, s.review)}</div>`;
  const today = todayIso(app.overview?.now ?? new Date().toISOString());
  const from = addDays(today, 1 - period);
  const now = between(stats.videos, from, today);
  const before = between(stats.videos, addDays(from, -period), addDays(from, -1));
  return `${head}${kpis(stats, now, before)}
    <div class="echo-grid">${skyCard({ ...stats, videos: now })}${lessonsCard(p, s.review)}</div>
    ${commentsSection(p, stats.comments)}
    <section class="echo-sec"><div class="sec-head"><h2>Les posts publiés</h2><p>ces ${period} jours, les plus récents d’abord</p>${xStatsButton(p)}</div>${publishedTable(p, now)}</section>
    ${more(s, stats)}`;
}

document.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-echo-days]');
  if (!b) return;
  period = Number(b.dataset.echoDays);
  localStorage.setItem('echo-days', String(period));
  rerender();
});
document.addEventListener('click', async (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-analyze-comments]');
  if (!b || analyzing) return;
  const id = b.dataset.analyzeComments!;
  analyzing = id;
  rerender();
  try {
    toast(outcomeText(await api.analyzeComments(id)));
  } catch (e) {
    toast(`Analyse des commentaires : ${e}`, 'error');
  } finally {
    analyzing = null;
  }
  const stats = await api.reviewStats(id).catch(() => null);
  if (stats && app.strategyFor === id) app.stats = stats;
  await loadDrafts();
  rerender();
});
document.addEventListener('click', async (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-x-stats]');
  if (!b || readingX) return;
  const id = b.dataset.xStats!;
  readingX = id;
  rerender();
  try {
    toast(xOutcomeText(await api.readXStats(id)));
  } catch (e) {
    toast(`Chiffres X : ${e}`, 'error');
  } finally {
    readingX = null;
  }
  const stats = await api.reviewStats(id).catch(() => null);
  if (stats && app.strategyFor === id) app.stats = stats;
  rerender();
});
document.addEventListener('toggle', (ev) => {
  if ((ev.target as HTMLElement).classList?.contains('echo-more')) moreOpen = (ev.target as HTMLDetailsElement).open;
}, true);
