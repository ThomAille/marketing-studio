import type { Language, Project, Strategy } from './api';
import { NETWORKS } from './api';
import { app } from './state';
import { dateTime, esc, hookHtml, languageLabel, languagesLine, shortDay } from './format';
import { icon, type IconName } from './icons';
import { initials, strategyCount, strategyTabs } from './shell';
import { draftList } from './drafts';
import { cleanTitle, postStep } from './lexicon';
import { netName } from './posts';
import { ALL_NETWORKS, formatLabel, hasRelease, makesVideos, methodPlan, statusLabel } from './kinds';

const METHODS: { section: string; page: string; icon: IconName; title: string; skill: string; text: string }[] = [
  { section: 'positioning', page: 'positioning', icon: 'target', title: 'Positionnement', skill: 'product-marketing', text: 'Ce qui rend le jeu unique, pour qui, et les 3 promesses avec leurs preuves.' },
  { section: 'content', page: 'content', icon: 'megaphone', title: 'Stratégie de contenu', skill: 'content-calendar', text: 'Piliers, règle 80/20, jours thématiques et fréquence par réseau : ce que l’app publie.' },
  { section: 'ideas', page: 'calendar', icon: 'calendarRange', title: 'Calendrier et idées', skill: 'content-calendar', text: 'La réserve d’idées par pilier et ce qu’on peut recycler.' },
  { section: 'launch', page: 'launch', icon: 'rocket', title: 'Lancement', skill: 'launch-strategy', text: 'Le type de lancement, le plan semaine par semaine et les chiffres à suivre.' },
  { section: 'growth', page: 'growth', icon: 'trending', title: 'Croissance', skill: 'growth-strategy', text: 'La métrique principale, l’entonnoir AARRR et les expériences à tenter.' },
  { section: 'review', page: 'review', icon: 'chart', title: 'Bilan', skill: 'content-calendar', text: 'Régularité, piliers couverts, ce qui marche et ce qu’on change.' },
];

const refs = (title: string, items: { id: string; hook: string; reason?: string }[]) =>
  items.length
    ? `<h5>${title} (${items.length})</h5><ul>${items.map((r) => `<li>${esc(r.hook)} <span class="muted">· ${esc(r.id)}${r.reason ? ` — ${esc(r.reason)}` : ''}</span></li>`).join('')}</ul>`
    : '';

function languageRow(p: Project, l: Language) {
  const net = NETWORKS.filter((n) => l.platforms.includes(n.id)).map((n) => n.label).join(' · ') || 'aucun réseau';
  const c = l.coverage;
  const todo = c ? c.missing.length + c.stale.length + c.invalid.length : 0;
  const busy = app.translating.has(`${p.id}@${l.lang}`);
  const tr = !c
    ? '<span class="muted">langue des posts</span>'
    : `${c.ready} prête${c.ready > 1 ? 's' : ''}${c.missing.length ? ` · <strong>${c.missing.length} manquante${c.missing.length > 1 ? 's' : ''}</strong>` : ''}${c.stale.length ? ` · ${c.stale.length} à refaire` : ''}${c.invalid.length ? ` · ${c.invalid.length} refusée${c.invalid.length > 1 ? 's' : ''}` : ''}${c.waiting.length ? ` · ${c.waiting.length} en attente` : ''}`;
  const account = l.account ? esc(l.account) : '<span class="muted">aucun compte</span>';
  return `<tr>
    <td><span class="lang-badge">${esc(l.lang.toUpperCase())}</span> ${esc(languageLabel(l.lang))}${l.main ? ' <span class="pill">principale</span>' : ''}<br><span class="muted">${esc(l.name)}</span></td>
    <td>${account}${l.sharedAccount ? '<br><span class="warn-text">même compte que la langue principale</span>' : ''}<br><span class="muted">${esc(net)}</span></td>
    <td>${l.active ? 'Active' : '<span class="muted">En pause</span>'}<br><span class="muted">${esc(l.rhythm)}</span></td>
    <td>${l.queued} à venir<br><span class="muted">${l.until ? `jusqu’au ${esc(shortDay(l.until))}` : 'réserve vide'} · ${l.published30d} publiée${l.published30d > 1 ? 's' : ''} (30 j)</span></td>
    <td>${tr}</td>
    <td>${c ? `<button class="small" data-translate="${esc(p.id)}|${esc(l.lang)}" ${busy || !todo ? 'disabled' : ''}>${icon('sparkles', 14)} ${busy ? 'Traduction…' : 'Traduire'}</button>` : ''}</td>
  </tr>`;
}

function languagesBlock(p: Project) {
  if ((p.languages?.length ?? 0) < 2) return '';
  const details = p.languages
    .filter((l) => l.coverage && (l.coverage.missing.length || l.coverage.stale.length || l.coverage.invalid.length || l.coverage.waiting.length))
    .map((l) => {
      const c = l.coverage!;
      return `<details class="lang-details"><summary>Posts pas encore publiables en ${esc(languageLabel(l.lang))}</summary>
        ${refs('Manquants', c.missing)}${refs('À refaire', c.stale)}${refs('Refusés', c.invalid)}${refs('En attente', c.waiting)}</details>`;
    })
    .join('');
  return `<section class="card block languages">
    <div class="block-title"><span>Langues</span><span class="muted">les posts s’écrivent en ${esc(languageLabel(p.language))}, Claude les adapte pour les autres langues actives chaque jour</span></div>
    <table class="table"><thead><tr><th>Langue</th><th>Compte</th><th>État</th><th>Réserve</th><th>Traductions</th><th></th></tr></thead>
    <tbody>${p.languages.map((l) => languageRow(p, l)).join('')}</tbody></table>
    ${details}
  </section>`;
}

const homeShort = (path: string) => path.replace(/^\/Users\/[^/]+/, '~');

const host = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
};
/** « a · b · c et 2 autres ». */
const shortList = (items: string[], max = 3) => items.slice(0, max).join(' · ') + (items.length > max ? ` et ${items.length - max} autre${items.length - max > 1 ? 's' : ''}` : '');

type Source = { icon: IconName; label: string; detail: string; state: string; todo: boolean };

/** « Ce que Claude lit pour écrire » : les sources du projet, quelles qu'elles soient. */
function sources(p: Project): Source[] {
  const out: Source[] = [];
  const usable = p.media.filter((m) => m.usable).length;
  if (p.source) out.push({ icon: 'folder', label: 'Dossier du code', detail: homeShort(p.source), state: 'Relié', todo: false });
  else if (hasRelease(p.kind)) out.push({ icon: 'folder', label: 'Dossier du code', detail: 'README, notes de version, textes de l’app', state: 'À ajouter', todo: true });
  if (p.sites.length) out.push({ icon: 'share', label: p.sites.length > 1 ? 'Sites' : 'Site', detail: [...new Set(p.sites.map((x) => host(x.url)))].join(' · '), state: 'Relié', todo: false });
  else if (p.kind !== 'perso') out.push({ icon: 'share', label: 'Site', detail: 'aucun pour l’instant', state: 'À ajouter', todo: true });
  out.push(
    p.media.length
      ? { icon: 'image', label: 'Médiathèque', detail: `${p.media.length} visuel${p.media.length > 1 ? 's' : ''}, dont ${usable} utilisable${usable > 1 ? 's' : ''}${p.pendingMedia ? ` · ${p.pendingMedia} à analyser` : ''}`, state: p.pendingMedia ? 'À analyser' : 'À jour', todo: !!p.pendingMedia }
      : { icon: 'image', label: 'Médiathèque', detail: 'photos, captures, clips : dépose-les dans la Médiathèque', state: 'À déposer', todo: true },
  );
  if (p.documents.length) out.push({ icon: 'inbox', label: 'Documents', detail: shortList(p.documents.map((d) => (p.source && d.startsWith(p.source + '/') ? d.slice(p.source.length + 1) : homeShort(d)))), state: 'Relié', todo: false });
  const related = p.related.map((id) => app.projects.find((x) => x.id === id)?.name).filter(Boolean);
  if (related.length) out.push({ icon: 'overview', label: 'Tes autres projets', detail: `${related.join(', ')} : leurs bilans, nouveautés et chiffres`, state: 'Toujours à jour', todo: false });
  else if (p.kind === 'perso') out.push({ icon: 'overview', label: 'Tes autres projets', detail: 'ce que tu construis ailleurs, raconté ici', state: 'À choisir', todo: true });
  out.push(p.product ? { icon: 'target', label: 'Fiche produit', detail: 'product.md : ce qu’on dit, ce qu’on ne dit jamais', state: 'Rédigée', todo: false } : { icon: 'target', label: 'Fiche produit', detail: 'product.md, rédigée avec Claude', state: 'À rédiger', todo: true });
  return out;
}

type Todo = { icon: IconName; text: string; action: string };

/** « Ce qui attend ton clic » : ce qui bloque ou attend toi seul, dans ce projet. */
function todos(p: Project): Todo[] {
  const out: Todo[] = [];
  const today = app.overview ? app.overview.now.slice(0, 10) : new Date().toISOString().slice(0, 10);
  const mine = draftList().filter((d) => d.gameId === p.id && d.post);
  const waiting = mine.filter((d) => postStep(d) === 'valider');
  for (const d of waiting.slice(0, 3))
    out.push({ icon: 'check', text: `À valider : ${cleanTitle(d.title, d.format)} · ${netName(d.channel)}`, action: `<button class="small" data-open-post="${esc(`${d.gameId}|${d.id}`)}">Ouvrir</button>` });
  if (waiting.length > 3) out.push({ icon: 'check', text: `${waiting.length - 3} autre${waiting.length > 4 ? 's' : ''} à valider`, action: '<button class="small" data-page="atelier">Contenus</button>' });
  const hand = mine.filter((d) => d.status === 'ready' && (!d.auto || d.error) && (d.localDate ?? '9') <= today);
  for (const d of hand)
    out.push({ icon: 'phone', text: `À publier depuis ton téléphone : ${cleanTitle(d.title, d.format)} · ${netName(d.channel)}`, action: '<button class="small" data-go="drafts">Aujourd’hui</button>' });
  const c = strategyCount(p);
  const next = strategyTabs(p).find((t) => !p.sections.includes(t.section));
  if (next) out.push({ icon: 'target', text: `Stratégie ${c.built} / ${c.total} : ${next.label} n’est pas encore construit`, action: `<button class="small" data-page="${next.page}">Construire</button>` });
  if (p.pendingMedia) out.push({ icon: 'image', text: `${p.pendingMedia} visuel${p.pendingMedia > 1 ? 's' : ''} à analyser dans la médiathèque`, action: '<button class="small" data-page="media">Médiathèque</button>' });
  const proposed = app.health?.runway?.find((r) => r.gameId === p.id)?.toValidate ?? 0;
  if (proposed) out.push({ icon: 'check', text: `${proposed} vidéo${proposed > 1 ? 's' : ''} proposée${proposed > 1 ? 's' : ''} par Claude, à valider avant de partir`, action: '<button class="small" data-page="atelier">Contenus</button>' });
  const runway = app.health?.runway?.find((r) => r.gameId === p.id && r.emptySoon > 0);
  if (runway) out.push({ icon: 'alert', text: runway.writes ? 'La réserve de vidéos se vide bientôt' : 'Des créneaux vidéo à venir n’ont pas de vidéo validée : Claude n’en écrit que si tu le demandes', action: '<button class="small" data-page="atelier">Contenus</button>' });
  return out;
}

function todoBlock(p: Project) {
  const list = todos(p);
  return `<section class="card block todo-block">
    <div class="block-title"><span>Ce qui attend ton clic</span><span class="muted">${list.length ? `${list.length} chose${list.length > 1 ? 's' : ''}` : 'rien pour l’instant'}</span></div>
    ${list.length ? `<div class="todo-list">${list.map((t) => `<div class="todo-row">${icon(t.icon, 15)}<span>${esc(t.text)}</span>${t.action}</div>`).join('')}</div>` : `<p class="muted">Rien n’attend ton clic dans ce projet${p.validation === 'auto' ? ' : Claude prépare la suite' : ''}.</p>`}
  </section>`;
}

/** « Publication » : qui valide, sous quels formats, pour quel objectif. */
function publication(p: Project): [string, string, string][] {
  const videos = makesVideos(p.formats);
  return [
    p.validation === 'hand'
      ? ['Qui publie', 'Tu publies toi-même', 'l’app prépare le texte et les images, tu les colles']
      : p.validation === 'me'
      ? ['Validation', 'Tu valides chaque post', 'rien ne part sans ton accord']
      : ['Validation', 'Publie seul', p.platforms.includes('tiktok') ? 'sauf les brouillons TikTok, à finir sur le téléphone' : 'à l’heure prévue'],
    ['Formats', p.formats.map(formatLabel).join(' · '), videos ? (p.formats.length > 1 ? 'vidéos montées par l’app, tout se valide dans Contenus' : 'montées par l’app, modèle choisi par pilier') : 'écrits par Claude, validés dans Contenus'],
    ['Objectif', p.objective || '—', p.objective ? (p.sections.includes('growth') ? 'suivi dans Croissance' : 'à préciser avec la croissance') : 'viendra de la stratégie de croissance'],
  ];
}

export function overviewPage(p: Project, s: Strategy | null) {
  const lead = s?.positioning?.statement || p.product?.split('\n').find((l) => l.trim() && !l.startsWith('#'))?.replace(/\*\*/g, '') || '';
  // Les méthodes que ce projet appelle (pas de lancement pour une marque perso, sauf s'il est déjà construit).
  const plan = methodPlan(p.kind, p.platforms);
  const methods = METHODS.filter((m) => m.section !== 'review' && (m.section !== 'launch' || hasRelease(p.kind) || p.sections.includes('launch'))).map((m) => ({
    ...m,
    skill: m.section === 'review' || m.section === 'ideas' ? m.skill : (plan.find((x) => x.section === m.section)?.skills.join(', ') ?? m.skill),
    text: m.section === 'positioning' ? (plan.find((x) => x.section === 'positioning')?.text ?? m.text) : m.text,
  }));
  const count = strategyCount(p);
  const videos = makesVideos(p.formats);
  // Tous les réseaux connus de l'app ; un projet vidéo garde la liste habituelle, les autres ne montrent que les leurs.
  const known = [...NETWORKS, ...ALL_NETWORKS.filter((a) => !NETWORKS.some((n) => n.id === a.id))];
  const networks = known.filter((n) => p.platforms.includes(n.id));
  const shown = videos ? NETWORKS.concat(known.filter((n) => !NETWORKS.includes(n as (typeof NETWORKS)[number]) && (p.platforms.includes(n.id) || p.socials.some((x) => x.platform === n.id))))
    : known.filter((n) => p.platforms.includes(n.id) || p.socials.some((x) => x.platform === n.id));
  const socials = shown.map((n) => ({ n, s: p.socials.find((x) => x.platform === n.id) }));
  return `<div class="page" style="--project:${esc(p.color)}">
    <section class="card hero">
      <div class="hero-top">
        <div class="hero-mark">${esc(initials(p.name))}</div>
        <div><p class="eyebrow">${esc(statusLabel(p))} · ${esc(languagesLine(p))}${p.active ? '' : ' · en pause'}</p>
          <h1>${esc(p.name)}</h1></div>
      </div>
      ${lead ? `<p class="lead">${esc(lead)}</p>` : `<p class="lead muted">Le positionnement, construit avec Claude, résumera ${p.kind === 'perso' ? 'ce que tu apportes et à qui' : 'le projet'} ici.</p>`}
      ${p.sections.length ? '' : `<button class="primary hero-cta" data-build="positioning">${icon('sparkles', 14)} Construire le positionnement avec Claude</button>`}
    </section>

    ${todoBlock(p)}

    <div class="kpis">
      ${videos
        ? `<div class="card kpi"><span>À venir</span><strong>${p.queued} vidéo${p.queued > 1 ? 's' : ''}</strong><small>${p.until ? `réserve jusqu’au ${esc(shortDay(p.until))}` : 'réserve vide'}</small></div>`
        : `<div class="card kpi"><span>Rythme</span><strong style="font-size:15px">${esc(p.rhythm || '—')}</strong><small>ajusté par la stratégie de contenu</small></div>`}
      <div class="card kpi"><span>Publiés (30 j)</span><strong>${p.published30d}</strong><small>${esc(videos ? p.rhythm : 'posts marqués publiés')}</small></div>
      <div class="card kpi"><span>Prochain post</span>${p.next ? `<strong style="font-size:14px">${hookHtml(p.next.hook)}</strong><small>${esc(dateTime(p.next.slot))}</small>` : `<strong>—</strong><small>${videos ? 'rien de prévu' : 'ce que tu valides arrive ici'}</small>`}</div>
      <div class="card kpi"><span>Réseaux</span><strong>${networks.length}</strong><small>${networks.map((n) => esc(n.label)).join(' · ') || 'aucun'}</small></div>
    </div>

    <div class="reads-row">
      <section class="reads">
        <div class="block-title"><span>Ce que Claude lit pour écrire</span><span class="muted">les sources du projet, quelles qu’elles soient</span></div>
        <div class="src-grid">${sources(p).map((x) => `<div class="card src-card"><span class="src-card-top"><span class="src-card-name">${icon(x.icon, 15)}${esc(x.label)}</span><span class="src-state ${x.todo ? 'todo' : ''}">${esc(x.state)}</span></span><span class="src-detail">${esc(x.detail)}</span></div>`).join('')}
          <button class="src-add" data-page="settings">${icon('plus', 14)} Ajouter une source : dossier, site, documents, autre projet</button>
        </div>
      </section>
      <section class="card publish-card">
        <h2>Publication</h2>
        ${publication(p).map(([label, value, sub]) => `<div class="pub-line"><span class="pub-label">${esc(label)}</span><span class="pub-value">${esc(value)}</span><span class="muted">${esc(sub)}</span></div>`).join('')}
        <button class="ghost small" data-page="settings">Modifier</button>
      </section>
    </div>

    ${languagesBlock(p)}

    <div class="block-title"><span>Stratégie · ${count.built} / ${count.total} construits</span><span class="muted">une méthode OpenClaudia par onglet, construite avec Claude</span></div>
    <div class="method-grid">${methods.map((m) => {
      const done = p.sections.includes(m.section);
      return `<button class="card method" data-page="${m.page}">
        <span class="m-top"><h3>${icon(m.icon, 16)} ${m.title}</h3>${done ? `<span class="status-built">${icon('ok', 13)} construite</span>` : `<span class="status-todo">${icon('circle', 13)} à construire</span>`}</span>
        <p>${m.text}</p><code>${m.skill}</code>
      </button>`;
    }).join('')}</div>

    <div class="two-cols">
      <section class="card block">
        <div class="block-title"><span>Comptes sur les réseaux</span><button class="ghost small" data-page="settings">Modifier</button></div>
        <div class="link-list">${socials.map(({ n, s }) => `<div class="link-row"><span class="net">${esc(n.label)}</span>${s ? (s.url ? `<a href="${esc(s.url)}" data-link>${esc(s.profile)}</a>` : `<span class="val">${esc(s.profile)}</span>`) : '<span class="muted">non renseigné</span>'}${p.platforms.includes(n.id) ? '' : ' <span class="pill">inactif</span>'}</div>`).join('')}</div>
      </section>
      <section class="card block">
        <div class="block-title"><span>Sites</span><button class="ghost small" data-page="settings">Modifier</button></div>
        <div class="link-list">${p.sites.map((s) => `<div class="link-row"><span class="net">${esc(s.label)}</span><a href="${esc(s.url)}" data-link>${esc(s.url.replace(/^https?:\/\//, ''))}</a></div>`).join('') || '<p class="muted">Aucun site.</p>'}</div>
      </section>
    </div>
  </div>`;
}
