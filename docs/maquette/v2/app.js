/*
 * Coque de la maquette : rail, menu, barre du haut, routes (#/aujourdhui, #/p/qr/contenus…), dock et tiroir
 * « Ce qui change ». Les écrans sont dans ecrans.js et editeur.js, les notes dans notes.js.
 */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const S = { route: null, drawer: null, menu: null, autoPop: false, filter: 'tous', done: {}, tab: 'contenu', format: 'story', unit: 2, when: 'next', stratTab: 'contenu', idTab: 'visuel' };

function parse(hash) {
  // « …/notes » ou « …/lexique » au bout de l'adresse ouvre le tiroir (pour les captures de vérification).
  let h = hash || '';
  for (const [end, k] of [['/notes', 'change'], ['/lexique', 'lexique']]) if (h.endsWith(end)) { S.drawer = k; h = h.slice(0, -end.length); }
  const p = h.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (!p.length) return { view: 'aujourdhui' };
  if (p[0] === 'p') return { view: 'projet', id: p[1] || 'qr', page: p[2] || 'vue', sub: p[3] || null, extra: p[4] || null };
  return { view: p[0], sub: p[1] || null };
}

/* La clé des notes et du dock : un nom par écran. */
const screenKey = (r) => (r.view === 'projet' ? (r.page === 'reglages' ? 'reglages-projet' : r.page) : r.view);

// ---------------------------------------------------------------- rail et menu
function rail() {
  const r = S.route;
  const on = (v) => (r.view === v ? 'on' : '');
  const todo = D.contents.filter((c) => c.step === 'valider').length + D.byHand.length;
  const proj = Object.values(D.projects)
    .map((p) => `<button class="rail-proj ${r.view === 'projet' && r.id === p.id ? 'on' : ''}" style="--pc:${p.color}" data-go="#/p/${p.id}/vue" title="${esc(p.name)}">${p.short}</button>`)
    .join('');
  return `<nav class="rail">
    <span class="logo">${ic('play', 16)}</span>
    <button class="rail-btn ${on('aujourdhui')}" data-go="#/aujourdhui" title="Aujourd’hui">${ic('inbox', 19)}<span class="badge">${todo}</span></button>
    <button class="rail-btn ${on('planning')}" data-go="#/planning" title="Planning">${ic('calendar', 19)}</button>
    <button class="rail-btn ${on('claude')}" data-go="#/claude" title="Claude">${ic('sparkles', 19)}</button>
    <span class="rail-sep"></span>${proj}
    <button class="rail-add" title="Nouveau projet">${ic('plus', 16)}</button>
    <span class="grow"></span>
    <button class="rail-btn ${on('reglages')}" data-go="#/reglages" title="Réglages">${ic('gear', 18)}</button>
  </nav>`;
}

/* Le menu d'un projet : 7 entrées, sans groupes. */
const MENU = [
  ['vue', 'grid', 'Vue d’ensemble'],
  ['contenus', 'layers', 'Contenus'],
  ['strategie', 'target', 'Stratégie'],
  ['mediatheque', 'image', 'Médiathèque'],
  ['identite', 'palette', 'Identité'],
  ['bilan', 'chart', 'Bilan'],
  ['reglages', 'sliders', 'Réglages du projet'],
];

function projectSide(p, page) {
  const waiting = D.contents.filter((c) => c.p === p.id && c.step === 'valider').length;
  const trail = {
    contenus: waiting ? `<span class="n warn">${waiting} à valider</span>` : '',
    strategie: `<span class="n">${p.strategy}/5</span>`,
    mediatheque: `<span class="n">${p.id === 'qr' ? 137 : 0}</span>`,
  };
  const items = MENU.map(([id, icon, label]) => `<button class="nav ${page === id || (page === 'creer' && id === 'contenus') ? 'on' : ''}" data-go="#/p/${p.id}/${id}">${ic(icon, 16)}${label}${trail[id] || ''}</button>`).join('');
  return `<aside class="side" style="--pc:${p.color}">
    <div class="side-head"><span class="av">${p.short}</span><div><strong>${esc(p.name)}</strong><span>${esc(p.line)}</span></div></div>
    ${items}
    <span class="grow"></span>
    <button class="side-foot">${ic('sparkles', 14)} Demander à Claude</button>
  </aside>`;
}

function globalSide(view) {
  const projects = Object.values(D.projects);
  const proj = (n) => projects.map((p, i) => `<button class="nav" style="--pc:${p.color}"><span class="dot"></span>${esc(p.name)}<span class="n">${n[i]}</span></button>`).join('');
  if (view === 'aujourdhui') {
    return `<div class="side-title">${ic('inbox', 16)} Aujourd’hui</div>
      <p class="side-lead">Tout ce qui attend ton clic, tous projets confondus, puis ce qui part tout seul.</p>
      <div class="side-label">Projets</div>${proj([3, 0, 3])}`;
  }
  if (view === 'planning') {
    const st = ['brouillon', 'valider', 'programme', 'publie', 'echec'].map((s) => `<div class="nav st-${s}"><span class="stchip">${D.steps.find((x) => x.id === s)?.one ?? 'Échec'}</span></div>`).join('');
    return `<div class="side-title">${ic('calendar', 16)} Planning</div>
      <p class="side-lead">Les contenus de tous les projets, jour par jour.</p>
      <div class="side-label">Projets affichés</div>${proj([8, 2, 4])}
      <div class="side-label">Statuts</div>${st}`;
  }
  if (view === 'claude') {
    return `<div class="side-title">${ic('sparkles', 16)} Claude</div>
      <p class="side-lead">Une conversation par projet, avec les méthodes OpenClaudia.</p>
      <div class="side-label">Conversations</div>
      <button class="nav on">Tout le studio</button>${proj(['', '', ''])}
      <span class="grow"></span><button class="side-foot">${ic('plus', 14)} Nouvelle conversation</button>`;
  }
  const sec = [['comptes', 'link', 'Comptes et réseaux'], ['claude', 'sparkles', 'Claude'], ['commentaires', 'comment', 'Commentaires'], ['auto', 'clock', 'Automatisation']];
  return `<div class="side-title">${ic('gear', 16)} Réglages</div>
    <p class="side-lead">Ce qui vaut pour tout le studio, sur ce Mac.</p>
    ${sec.map(([id, icon, label], i) => `<button class="nav ${(S.route.sub || 'comptes') === id ? 'on' : ''}" data-go="#/reglages/${id}">${ic(icon, 15)}${label}${i === 1 ? '<span class="n">nouveau</span>' : ''}</button>`).join('')}`;
}

function topbar(crumbs) {
  return `<header class="top">
    <span class="crumb">${crumbs}</span><span class="sp"></span>
    <button class="auto-pill" data-act="auto"><span class="okdot"></span><b>Automatique</b> · prochaine publication mar. 18:00 ${ic('chevD', 13)}</button>
    ${S.autoPop ? `<div class="pop"><strong>Pilote automatique</strong>
      <span class="muted">Passage chaque matin à 09:00, publication toutes les 15 min. Dernier passage aujourd’hui à 15:20 : tout est bon.</span>
      <div style="display:flex;gap:6px"><button class="btn sm primary">Lancer maintenant</button><button class="btn sm">Journal</button><button class="btn sm quiet" data-go="#/reglages/auto">Réglages</button></div></div>` : ''}
  </header>`;
}

// ---------------------------------------------------------------- dock et tiroir
function dock() {
  const key = screenKey(S.route);
  const formats = key === 'editeur'
    ? `<span class="sep"></span>${Object.entries(D.formats).map(([id, f]) => `<button class="${S.format === id ? 'on' : ''}" data-go="#/p/${id === 'texte' ? 'ta' : 'qr'}/editeur/${id}">${ic(f.icon, 13)}${f.label}</button>`).join('')}`
    : '';
  return `<div class="dock"><span class="tag">Maquette</span>
    <button data-act="drawer" data-k="change">${ic('info', 14)} Ce qui change ici</button>
    <button data-act="drawer" data-k="lexique">Lexique</button>${formats}</div>`;
}

function drawer() {
  if (!S.drawer) return '';
  const body = S.drawer === 'lexique' ? N.lexique() : N.screen(screenKey(S.route));
  return `<div class="drawer-bg" data-act="close"></div><aside class="drawer"><button class="btn icon quiet x" data-act="close">${ic('x', 16)}</button>${body}</aside>`;
}

// ---------------------------------------------------------------- rendu et clics
function render() {
  const r = S.route;
  const editor = r.view === 'projet' && r.page === 'editeur';
  let side = '';
  let main = '';
  if (editor) main = E.editor();
  else if (r.view === 'projet') {
    const p = D.projects[r.id] || D.projects.qr;
    side = projectSide(p, r.page);
    const label = MENU.find(([id]) => id === r.page)?.[2] ?? (r.page === 'creer' ? 'Créer un contenu' : '');
    main = topbar(`${esc(p.name)} / <b>${label}</b>`) + `<div class="page ${r.page === 'contenus' ? 'wide' : ''}" style="--pc:${p.color}">${X.project(p, r.page)}</div>`;
  } else {
    side = `<aside class="side">${globalSide(r.view)}</aside>`;
    const names = { aujourdhui: 'Aujourd’hui · lundi 7 décembre', planning: 'Planning', claude: 'Claude', reglages: 'Réglages' };
    main = topbar(`<b>${names[r.view] ?? ''}</b>`) + `<div class="page">${X.global(r.view)}</div>`;
  }
  document.getElementById('app').innerHTML = `<div class="app ${editor ? 'is-editor' : ''}">${rail()}${side}<main class="zone">${main}</main></div>${dock()}${drawer()}`;
}

document.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-go],[data-act]');
  if (!t) {
    if (S.menu || S.autoPop) { S.menu = null; S.autoPop = false; render(); }
    return;
  }
  if (t.dataset.go) {
    S.menu = null; S.autoPop = false; S.drawer = null;
    location.hash = t.dataset.go;
    return;
  }
  const a = t.dataset.act;
  const d = t.dataset;
  if (a === 'auto') S.autoPop = !S.autoPop;
  else if (a === 'drawer') S.drawer = S.drawer === d.k ? null : d.k;
  else if (a === 'close') S.drawer = null;
  else if (a === 'filter') S.filter = d.f;
  else if (a === 'valider') S.done[d.id] = 'ok';
  else if (a === 'ecarter') S.done[d.id] = 'gone';
  else if (a === 'annuler') delete S.done[d.id];
  else if (a === 'tab') S.tab = d.t;
  else if (a === 'strat') S.stratTab = d.t;
  else if (a === 'idtab') S.idTab = d.t;
  else if (a === 'unit') S.unit = Number(d.u);
  else if (a === 'menu') S.menu = S.menu === d.m ? null : d.m;
  else if (a === 'when') S.when = d.w;
  else if (a === 'publish') { S.menu = null; S.done['editor-' + S.format] = 'ok'; }
  render();
});

function route() {
  S.route = parse(location.hash);
  if (S.route.page === 'editeur') {
    S.format = D.formats[S.route.sub] ? S.route.sub : 'story';
    S.tab = 'contenu';
    S.unit = S.format === 'story' ? 3 : 1;
    if (S.route.extra === 'valider') S.menu = 'valider';
    else if (S.route.extra) S.tab = S.route.extra;
  }
  render();
}
window.addEventListener('hashchange', route);
route();
