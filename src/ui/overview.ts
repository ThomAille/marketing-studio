import type { Language, Project, Strategy } from './api';
import { NETWORKS } from './api';
import { accountOf, connectionOf, isDirect, MODE_NOTE, modeOf } from './direct';
import { FORMAT_CHIP } from './editorBar';
import { app } from './state';
import { dateTime, esc, fileUrl, languageLabel, languagesLine, plainHook, shortDay, todayIso } from './format';
import { icon, type IconName } from './icons';
import { projectMark, strategyCount, strategyTabs } from './shell';
import { draftList } from './drafts';
import { cleanTitle, postStep } from './lexicon';
import { netName, postKey, postLine } from './posts';
import { ALL_NETWORKS, hasRelease, makesVideos, statusLabel } from './kinds';
import { lineOf, toneOf } from './week';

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
    <div class="block-title"><span>Langues</span><span class="muted">les posts s’écrivent en ${esc(languageLabel(p.language))}, Iris les adapte pour les autres langues actives chaque jour</span></div>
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

/** « Ce qu’Iris lit pour écrire » : les sources du projet, quelles qu'elles soient. */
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
  out.push(p.product ? { icon: 'target', label: 'Fiche du projet', detail: 'product.md : ce qu’on dit, ce qu’on ne dit jamais', state: 'Rédigée', todo: false } : { icon: 'target', label: 'Fiche du projet', detail: 'product.md, rédigée avec Iris (facultative)', state: 'À rédiger', todo: true });
  return out;
}

/** Ce qu'Iris dit du projet, en une phrase : ce qui lui manque, sinon ce qui se passe. */
function mood(p: Project, going: Going[], waiting: number) {
  const missing = strategyTabs(p).filter((t) => !p.sections.includes(t.section));
  if (!p.sections.length) return 'Je ne sais encore presque rien de ce projet. Réponds à mes questions : je m’en sers pour tout écrire.';
  if (missing.length)
    return `Il me manque ${missing.length > 1 ? `${missing.length} réponses` : 'une réponse'} pour bien écrire. ${missing.length > 1 ? 'La prochaine' : 'C’est'} : « ${missing[0].question} »`;
  const mine = going.filter((g) => g.who === 'iris').length;
  // Depuis la 0.5.2, rien ne part sans validation et rien ne s'écrit seul : les vidéos proposées attendent, les créneaux vides restent vides.
  const run = app.health?.runway?.find((r) => r.gameId === p.id);
  const proposed = run?.toValidate ?? 0;
  const parts = [
    going.length ? `${going.length} publication${going.length > 1 ? 's' : ''} d’ici quelques jours, dont ${mine} que je publie seule` : 'Rien de prévu pour l’instant : je propose la suite dans Contenus si tu me le demandes',
    waiting ? `${waiting} attend${waiting > 1 ? 'ent' : ''} ton accord` : '',
    proposed ? `${proposed} vidéo${proposed > 1 ? 's' : ''} que j’ai proposée${proposed > 1 ? 's' : ''} attend${proposed > 1 ? 'ent' : ''} ton accord avant de partir` : '',
    run?.emptySoon ? 'des créneaux vidéo à venir n’ont pas de vidéo : je n’en écris que si tu me le demandes' : '',
  ].filter(Boolean);
  return `${parts.join(' ; ')}.`;
}

type Going = { slot: string; html: string; who: string };

/** Ce qui part : les prochaines publications du projet, vidéos et posts, avec qui appuie sur « publier ». */
function going(p: Project): Going[] {
  const ov = app.overview;
  const nowMs = ov ? Date.parse(ov.now) : Date.now();
  const today = todayIso(ov?.now ?? new Date().toISOString());
  const row = (open: string, img: string | null, fallback: IconName, title: string, when: string, who: string, line: string) =>
    `<button class="nrow" ${open}>${img ? `<img src="${img}" alt="" loading="lazy" />` : `<span class="nrow-img">${icon(fallback, 14)}</span>`}
      <span class="nrow-b"><b>${esc(title)}</b><span class="nrow-m"><small>${esc(when)}</small><span class="who-chip ${who}">${who === 'iris' ? '<span class="blob"></span>' : who === 'you' ? icon('hand', 11) : ''}${esc(line)}</span></span></span></button>`;
  const videos = (ov?.days ?? []).flatMap((d) => d.items)
    .filter((i) => i.gameId === p.id && i.slot && Date.parse(i.slot) > nowMs && i.status !== 'published' && i.status !== 'skipped')
    .map((i): Going => {
      const tone = toneOf(i);
      const who = tone === 'hand' || tone === 'val' ? 'you' : tone === 'fail' ? 'fail' : 'iris';
      return { slot: i.slot!, who, html: row(`data-open="${esc(i.key)}"`, fileUrl(i.poster ?? i.thumb), 'clapper', plainHook(i.hook), dateTime(i.slot!), who, who === 'iris' ? 'part seule' : lineOf(i, tone)) };
    });
  const posts = draftList()
    .filter((d) => d.gameId === p.id && d.post && d.slot && Date.parse(d.slot) > nowMs && ['valider', 'programme'].includes(postStep(d)))
    .map((d): Going => {
      const line = postLine(d, today, nowMs);
      const who = line.tone === 'val' || line.tone === 'hand' ? 'you' : line.tone === 'fail' ? 'fail' : 'iris';
      const img = fileUrl(d.format === 'text' ? d.imageSrc : d.slides.find((s) => s.imageSrc)?.imageSrc ?? null);
      return { slot: d.slot!, who, html: row(`data-open-post="${esc(postKey(d))}"`, img, FORMAT_CHIP[d.format]?.[0] ?? 'file', cleanTitle(d.title, d.format), `${dateTime(d.slot!)} · ${netName(d.channel)}`, who, who === 'iris' ? 'part seule' : line.text) };
    });
  return [...videos, ...posts].sort((a, b) => a.slot.localeCompare(b.slot));
}

/** Le mode d'un réseau, dit comme partout : qui appuie sur « publier ». */
function netMode(p: Project, n: string): { who: 'iris' | 'you'; label: string; help: string } {
  if (p.validation === 'hand' || !isDirect(n)) return { who: 'you', label: 'Tu postes toi-même', help: 'Iris prépare le texte et les images, tu les colles.' };
  const mode = modeOf(n, p.publishModes ?? {});
  if (mode === 'draft') return { who: 'you', label: 'Iris prépare, tu finis dans l’app', help: MODE_NOTE[n][mode] ?? '' };
  const label = n === 'x' ? 'Iris publie dans ton navigateur' : p.validation === 'me' ? 'Iris publie après ton accord' : 'Iris publie seule';
  return { who: 'iris', label, help: MODE_NOTE[n][mode] ?? '' };
}

function whereBlock(p: Project) {
  const known = [...NETWORKS, ...ALL_NETWORKS.filter((a) => !NETWORKS.some((n) => n.id === a.id))];
  const nets = known.filter((n) => p.platforms.includes(n.id));
  if (!nets.length) return '';
  return `<section class="pj-sec"><div class="sec-head"><h2>Où ça part</h2><p>Et qui appuie sur « publier ».</p><button class="ghost small" data-page="settings">Changer ${icon('right', 13)}</button></div>
    <div class="where">${nets.map((n) => {
      const m = netMode(p, n.id);
      const social = p.socials.find((x) => x.platform === n.id)?.profile;
      const linked = isDirect(n.id) && connectionOf(app.health, n.id, accountOf(p));
      const acc = social || (linked ? linked.name : isDirect(n.id) ? 'compte à connecter' : 'compte à renseigner');
      return `<div class="card wcard"><span class="wnet ${m.who}">${esc(SHORT[n.id] ?? n.label.slice(0, 2).toUpperCase())}</span><span class="wname"><b>${esc(n.label)}</b><small>${esc(acc)}</small></span>
        <span class="wmode"><span class="who-chip ${m.who}">${m.who === 'iris' ? '<span class="blob"></span>' : icon('hand', 11)}${esc(m.label)}</span>${m.help ? `<small>${esc(m.help)}</small>` : ''}</span></div>`;
    }).join('')}</div></section>`;
}

/** L'anneau « 3 sur 5 » de ce qu'Iris sait. */
function ring(n: number, total: number) {
  const c = 2 * Math.PI * 26;
  const len = total ? Math.max(0, (c * n) / total - 3) : 0;
  return `<svg class="ring" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="${n} réponses sur ${total}">
    <circle cx="32" cy="32" r="26" fill="none" stroke="var(--bg-raised)" stroke-width="6"/>
    ${n ? `<circle cx="32" cy="32" r="26" fill="none" stroke="var(--project)" stroke-width="6" stroke-linecap="round" stroke-dasharray="${len} ${c}" transform="rotate(-90 32 32)"/>` : ''}
    <text x="32" y="37" text-anchor="middle" font-size="15" font-weight="700" fill="currentColor">${n}/${total}</text></svg>`;
}

const SHORT: Record<string, string> = { tiktok: 'TT', instagram: 'IG', youtube: 'YT', x: 'X', facebook: 'FB', linkedin: 'LI', threads: 'TH', bluesky: 'BS', reddit: 'RD', discord: 'DC' };
const compact = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });

/** Ce qui revient : publiés, vues relevées cette semaine, réserve. */
function echoes(p: Project) {
  const items = (app.overview?.days ?? []).flatMap((d) => d.items).filter((i) => i.gameId === p.id);
  const views = items.reduce((n, i) => n + Object.values(i.stats ?? {}).reduce((m, s) => m + (s?.views ?? 0), 0), 0);
  const ready = draftList().filter((d) => d.gameId === p.id && d.post && postStep(d) === 'programme').length;
  const stats: [string, string, string][] = [
    ['Publiés', String(p.published30d), '30 derniers jours'],
    ['Vues', views ? compact.format(views) : '—', views ? 'sur les jours affichés' : 'pas encore de chiffres'],
    makesVideos(p.formats)
      ? ['Réserve', `${p.queued} vidéo${p.queued > 1 ? 's' : ''}`, p.until ? `jusqu’au ${shortDay(p.until)}` : 'réserve vide']
      : ['Prêts', `${ready} post${ready > 1 ? 's' : ''}`, 'validés et datés'],
  ];
  return `<div class="pj-stats">${stats.map(([l, v, s]) => `<div><span class="faint">${l}</span><b>${esc(v)}</b><small>${esc(s)}</small></div>`).join('')}</div>`;
}

export function overviewPage(p: Project, s: Strategy | null) {
  const lead = s?.positioning?.statement || p.product?.split('\n').find((l) => l.trim() && !l.startsWith('#'))?.replace(/\*\*/g, '') || '';
  const tabs = strategyTabs(p);
  const count = strategyCount(p);
  const next = tabs.find((t) => !p.sections.includes(t.section));
  const list = going(p);
  const waiting = draftList().filter((d) => d.gameId === p.id && d.post && postStep(d) === 'valider').length;
  const left = count.total - count.built;
  // Le visuel du projet en fond, à droite, comme sur la maquette : une illustration, un visuel marketing ou une
  // photo de la médiathèque (pas une capture : son texte se lirait sous celui de l'en-tête).
  const art = ['illustration', 'marketing', 'photo']
    .map((k) => p.media.find((m) => m.kind === k && !m.video && (m.thumb || m.file)))
    .find(Boolean);
  const artUrl = art ? fileUrl(art.thumb ?? art.file) : '';
  return `<div class="page proj-home" style="--project:${esc(p.color)}">
    <section class="card pj-hero ${artUrl ? 'has-art' : ''}" ${artUrl ? `style="--art:url('${esc(artUrl)}')"` : ''}>
      <div class="pj-id"><span class="pj-pav ${p.logo ? 'has-logo' : ''}">${projectMark(p)}</span>
        <div><p class="kicker">${esc(statusLabel(p))} · ${esc(languagesLine(p))}${p.active ? '' : ' · en pause'}</p><h1>${esc(p.name)}</h1>
        ${lead ? `<p class="lead">${esc(lead)}</p>` : ''}</div></div>
      <div class="pj-say"><nakiros-iris class="pj-iris follow" state="${next ? 'waiting' : p.active ? 'awake' : 'sleeping'}" color="${esc(p.color)}"></nakiros-iris>
        <div><p class="bubble">${esc(mood(p, list, waiting))}</p>
        ${next ? `<button class="primary you small" data-page="${next.page}">${left > 1 ? `Répondre aux ${left} questions` : 'Répondre à la question'}</button>` : ''}</div></div>
    </section>
    <div class="pj-grid">
      <section class="card pj-card"><div class="sec-head"><h2>Ce qu’Iris sait</h2><button class="ghost small" data-page="knowledge">Ouvrir ${icon('right', 13)}</button></div>
        <div class="pj-know">${ring(count.built, count.total)}
          <ul class="qlist">${tabs.map((t) => {
            const ok = p.sections.includes(t.section);
            return `<li class="${ok ? 'ok' : ''}"><button class="link-btn" data-page="${t.page}">${icon(ok ? 'check' : 'clock', 13)}${esc(t.question)}</button></li>`;
          }).join('')}</ul></div></section>
      <section class="card pj-card"><div class="sec-head"><h2>Ce qui part</h2><button class="ghost small" data-page="atelier">Contenus ${icon('right', 13)}</button></div>
        <div class="nlist">${list.slice(0, 4).map((g) => g.html).join('') || `<p class="muted">${p.next ? `Prochaine vidéo : ${esc(plainHook(p.next.hook))}, ${esc(dateTime(p.next.slot))}.` : 'Rien de prévu ces jours-ci.'}</p>`}</div></section>
      <section class="card pj-card"><div class="sec-head"><h2>Ce qui revient</h2><button class="ghost small" data-page="review">Échos ${icon('right', 13)}</button></div>
        ${echoes(p)}</section>
    </div>

    ${whereBlock(p)}

    <section class="pj-sec">
      <div class="sec-head"><h2>Ce qu’Iris lit pour écrire</h2><p>Plus elle en sait, moins tu retouches.</p></div>
      <div class="src-grid">${sources(p).map((x) => `<div class="card src-card"><span class="src-card-top"><span class="src-card-name">${icon(x.icon, 15)}${esc(x.label)}</span><span class="src-state ${x.todo ? 'todo' : ''}">${esc(x.state)}</span></span><span class="src-detail">${esc(x.detail)}</span></div>`).join('')}
        <button class="src-add" data-page="settings">${icon('plus', 14)} Ajouter une source : dossier, site, documents, autre projet</button>
      </div>
    </section>

    ${languagesBlock(p)}
  </div>`;
}
