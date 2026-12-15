/* Maquette « La messagère » : aides, routeur, coque, île d’Iris, recherche, notes et dock. */
(() => {
  const M = window.M = { screens: {}, after: {}, sides: {}, notes: {}, acts: {}, keys: {}, scenes: ['tri', 'new'],
    st: { theme: 'dark', island: 'thinking', progress: 2, auto: true, drawer: false, notes: false, newColor: '#ab92ff' } };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  Object.assign(M, { $, $$, esc });

  // Icônes absentes du jeu de la maquette v2.
  const X = {
    hand: '<path d="M18 11V6a2 2 0 0 0-4 0v5"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>',
    route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    messages: '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>',
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
    wave: '<path d="M2 13a2 2 0 0 0 2-2V7a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0V4a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0v-4a2 2 0 0 1 2-2"/>',
    heart: '<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
    expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    reply: '<path d="m9 17-5-5 5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15.7-6L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.7 6L3 16"/><path d="M8 16H3v5"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>',
    cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 9h6v6H9zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    wand: '<path d="m3 21 9-9M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8 19 13M17.8 6.2 19 5M12.2 6.2 11 5"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  };
  M.ic = (name, size = 16) => X[name]
    ? `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${X[name]}</svg>`
    : window.ic(name, size);

  // ── Aides ───────────────────────────────────────────
  M.proj = id => D.projects.find(p => p.id === id);
  M.post = id => D.posts.find(p => p.id === id);
  M.tint = () => M.cur ? M.cur.color : 'iris';
  M.iris = ({ state = 'awake', color, size = 40, still = false, bare = false, cls = '', id = '' } = {}) =>
    `<nakiros-iris ${id ? `id="${id}"` : ''} class="${cls}" state="${state}" color="${color || M.tint()}" style="width:${size}px" ${still ? 'still' : ''} ${bare ? 'bare' : ''} aria-hidden="true"></nakiros-iris>`;
  M.pav = (p, size = 28) => `<span class="pav" style="--c:${p.color};width:${size}px;height:${size}px;border-radius:${Math.round(size * .3)}px;font-size:${Math.round(size * .36)}px">${p.icon ? `<img src="${p.icon}" alt="">` : p.initials}</span>`;
  M.modeOf = (p, n) => D.modes[(p.nets.find(x => x.n === n) || { mode: 'auto' }).mode];
  M.nets = post => {
    const p = M.proj(post.p);
    return `<span class="nets">${(post.nets || []).map(n => {
      const m = M.modeOf(p, n);
      return `<span class="net ${m.who === 'you' ? 'you' : ''}" title="${D.netName[n]} · ${m.label}"><i></i>${D.netAbbr[n]}</span>`;
    }).join('')}</span>`;
  };
  M.turn = post => {
    if (post.f === 'comment') return { who: 'you', label: 'À relire', icon: 'hand' };
    if (post.stage === 'idea') return { who: 'line', label: 'Idée', icon: 'idea' };
    if (post.stage === 'writing') return { who: 'iris', label: 'Iris écrit', icon: 'blob' };
    if (post.stage === 'review') return { who: 'you', label: 'À valider', icon: 'hand' };
    if (post.stage === 'published') return { who: 'done', label: post.echo ? `${M.k(post.echo.views)} vues` : 'Publié', icon: 'check' };
    if (post.stage === 'failed') return { who: 'fail', label: 'Échec', icon: 'alert' };
    const p = M.proj(post.p);
    const mine = post.nets.filter(n => M.modeOf(p, n).who === 'you');
    if (!mine.length) return { who: 'iris', label: 'Part seule', icon: 'blob' };
    if (mine.length === post.nets.length) return { who: 'you', label: M.modeOf(p, mine[0]).short.replace(/^./, c => c.toUpperCase()), icon: 'hand' };
    return { who: 'you', label: `${mine.map(n => D.netName[n]).join(', ')} à finir`, icon: 'hand' };
  };
  M.relay = (post, sm = false) => {
    const t = M.turn(post);
    const icon = t.icon === 'blob' ? '<span class="blob"></span>' : M.ic(t.icon, 13);
    return `<span class="chip ${t.who} ${sm ? 'sm' : ''}">${icon}${t.label}</span>`;
  };
  M.thumb = (post, w = 0, cls = '') => {
    const src = post.media?.[0];
    const ratio = ['video', 'story'].includes(post.f) ? 'v' : post.f === 'text' ? 'sq' : 'p';
    const style = w ? `style="width:${w}px"` : '';
    if (!src) return `<span class="thumb ${ratio} txt ${cls}" ${style}>${M.ic(D.formats[post.f].icon, 15)}</span>`;
    return `<span class="thumb ${ratio} ${cls}" ${style}><img src="${D.img(src)}" alt="" loading="lazy">${post.f === 'video' ? `<span class="play">${M.ic('play', 13)}</span>` : ''}${post.f === 'carousel' ? `<span class="stack">${M.ic('carousel', 12)}</span>` : ''}</span>`;
  };
  const DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  M.dayDiff = at => Math.round((Date.parse(at.slice(0, 10)) - Date.parse(D.NOW.slice(0, 10))) / 864e5);
  M.day = at => {
    const diff = M.dayDiff(at), d = new Date(at.slice(0, 10) + 'T12:00:00');
    return diff === 0 ? 'Aujourd’hui' : diff === 1 ? 'Demain' : diff === -1 ? 'Hier' : `${DAYS[d.getDay()]} ${d.getDate()}`;
  };
  M.when = at => at ? `${M.day(at)} · ${at.slice(11, 16)}` : 'Sans date';
  M.k = n => n >= 1000 ? `${(n / 1000).toFixed(1).replace('.0', '').replace('.', ',')} k` : String(n);
  M.fr = n => n.toLocaleString('fr-FR');
  M.mineCount = pid => D.tour.filter(t => (t.post ? M.post(t.post).p : D.comment.p) === pid).length;
  M.sky = (n = 70, seed = 11) => {
    let s = seed, h = '';
    const r = () => (s = s * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      const warm = r() > .66;
      h += `<i class="${warm ? 'w' : ''}" style="left:${r() * 100}%;top:${r() * 100}%;--s:${.8 + r() * 2}px;--o:${.15 + r() * .45};--t:${2 + r() * 2}s;--d:${-r() * 5}s"></i>`;
    }
    for (let i = 0; i < 6; i++) h += `<i class="spark ${i % 2 ? 'w' : ''}" style="left:${8 + r() * 84}%;top:${8 + r() * 84}%;--s:${6 + r() * 9}px;--o:${.5 + r() * .4};--t:${2.5 + r() * 2}s;--d:${-r() * 4}s"></i>`;
    return `<div class="sky" aria-hidden="true">${h}</div>`;
  };
  M.follow = (el, area = document) => {
    if (!el) return;
    area.addEventListener('pointermove', e => {
      const b = el.getBoundingClientRect();
      el.lookAt?.((e.clientX - b.x - b.width / 2) / 420, (e.clientY - b.y - b.height / 2) / 300);
    });
  };

  // ── Routeur ─────────────────────────────────────────
  function parse() {
    const [path, query = ''] = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('?');
    const parts = path.split('/').filter(Boolean);
    const q = Object.fromEntries(new URLSearchParams(query));
    if (parts[0] === 'p') {
      const project = M.proj(parts[1]) ? parts[1] : 'qr';
      const page = parts[2] || 'accueil';
      return { key: `p-${page}`, project, page, item: parts[3], q };
    }
    const map = { tri: 'tri', semaine: 'piste', discuter: 'conv', reglages: 'settings', nouveau: 'new' };
    return { key: map[parts[0]] || 'today', section: parts[1], q };
  }
  M.go = hash => { if (location.hash === hash) M.render(); else location.hash = hash; };

  const PAGES = { accueil: 'Accueil', contenus: 'Contenus', creer: 'Créer avec Iris', editeur: 'Éditeur', savoir: 'Ce qu’Iris sait', mediatheque: 'Médiathèque', identite: 'Identité', echos: 'Échos', reglages: 'Réglages du projet' };
  const NAMES = { today: 'Aujourd’hui', piste: 'Semaine', conv: 'Discuter avec Iris', settings: 'Réglages' };

  function rail(r) {
    const item = (go, icon, label, on) => `<button class="r-item ${on ? 'on' : ''}" data-go="${go}"><span class="r-ico">${M.ic(icon, 19)}</span>${label}</button>`;
    return `<nav class="rail" aria-label="Navigation principale">
      <button class="rail-logo ${r.key === 'today' ? 'on' : ''}" data-go="#/" title="Aujourd’hui avec Iris">${M.iris({ size: 38, still: true, bare: true, state: ISL[M.st.island].state, color: 'iris' })}<span>Aujourd’hui</span><span class="r-badge">${D.tour.length}</span></button>
      ${item('#/semaine', 'route', 'Semaine', r.key === 'piste')}
      ${item('#/discuter', 'messages', 'Discuter', r.key === 'conv')}
      <div class="r-sep"></div>
      ${D.projects.map(p => {
        const n = M.mineCount(p.id);
        return `<button class="r-proj ${r.project === p.id ? 'on' : ''}" style="--c:${p.color}" data-go="#/p/${p.id}" title="${esc(p.name)}">${M.pav(p, 40)}${p.short}${n ? `<span class="r-badge">${n}</span>` : ''}</button>`;
      }).join('')}
      ${item('#/nouveau', 'plus', 'Nouveau', false)}
      <div class="r-spacer"></div>
      ${item('#/reglages', 'gear', 'Réglages', r.key === 'settings')}
    </nav>`;
  }

  M.sides.project = (r, p) => {
    const posts = D.posts.filter(x => x.p === p.id && x.stage !== 'published').length;
    const known = M.known(p.id);
    const items = [['accueil', 'home', 'Accueil'], ['contenus', 'layers', 'Contenus', `<span class="count">${posts}</span>`],
      ['savoir', 'book', 'Ce qu’Iris sait', known < 5 ? `<span class="chip you sm">${known} sur 5</span>` : `<span class="count">5 sur 5</span>`],
      ['mediatheque', 'image', 'Médiathèque', `<span class="count">${p.id === 'qr' ? D.media.length : 0}</span>`], ['identite', 'palette', 'Identité'],
      ['echos', 'wave', 'Échos'], ['reglages', 'sliders', 'Réglages du projet']];
    const page = r.page === 'editeur' || r.page === 'creer' ? 'contenus' : r.page;
    return `<div class="side-proj">${M.pav(p, 42)}<div><h2>${esc(p.name)}</h2><p>${esc(p.kind)}</p></div></div>
      ${items.map(([id, icon, label, extra = '']) => `<button class="s-item ${page === id ? 'on' : ''}" data-go="#/p/${p.id}/${id}">${M.ic(icon, 16)}${label}${extra}</button>`).join('')}
      <div class="side-foot"><button class="btn magic" data-go="#/p/${p.id}/creer">${M.ic('sparkles', 15)}Créer avec Iris</button></div>`;
  };
  M.known = pid => ({ qr: 5, od: 2, ta: 4 })[pid];

  function crumb(r) {
    const p = M.cur;
    if (!p) return `<b>${NAMES[r.key] || ''}</b>`;
    const post = r.item && M.post(r.item);
    return `<a href="#/p/${p.id}" class="row" style="gap:8px;flex-wrap:nowrap"><span class="pdot" style="--c:${p.color}"></span>${esc(p.name)}</a><span>/</span>${post
      ? `<a href="#/p/${p.id}/contenus">Contenus</a><span>/</span><b>${esc(post.title)}</b>` : `<b>${PAGES[r.page] || ''}</b>`}`;
  }

  // ── L’île d’Iris : son état dit ce que fait l’app ────
  const ISL = {
    calm: { state: 'awake', text: 'Tout est calme', sub: '5 posts partent seuls d’ici demain soir', name: 'Calme' },
    thinking: { state: 'thinking', text: 'J’écris les énigmes 16 à 18', sub: null, bar: true, name: 'Réfléchit' },
    flying: { state: 'flying', text: 'J’envoie « Énigme n°14 »', sub: 'Instagram · YouTube', name: 'Publie' },
    ready: { state: 'ready', text: 'C’est prêt !', sub: '3 énigmes à valider', action: 'Voir', name: 'C’est prêt' },
    waiting: { state: 'waiting', text: 'J’ai besoin de ton accord', sub: 'enregistrer 3 brouillons', action: 'Répondre', name: 'Attend' },
    sleeping: { state: 'sleeping', text: 'Pilote automatique en pause', sub: 'rien ne part tant que je dors', name: 'Dort' },
  };
  M.ISL = ISL;
  M.islandHTML = () => {
    const s = ISL[M.st.island];
    const sub = M.st.island === 'thinking' ? `Énigme n°${15 + Math.min(3, M.st.progress + 1)} · ${M.st.progress} sur 3` : s.sub;
    return `<button class="island ${M.st.island}" id="island" data-act="drawer" title="Ouvrir la conversation avec Iris">
      ${M.iris({ state: s.state, size: 38, bare: true, color: M.tint() })}
      <span class="is-txt"><b>${s.text}</b>${sub ? `<span>${sub}</span>` : ''}</span>
      ${s.bar ? `<span class="is-bar"><i style="width:${M.st.progress / 3 * 100}%"></i></span>` : ''}
      ${s.action ? `<span class="is-act">${s.action}</span>` : ''}</button>`;
  };
  M.setIsland = (state, manual = false) => {
    if (manual) M.st.auto = false;
    M.st.island = state;
    const el = $('#island');
    if (el) el.outerHTML = M.islandHTML();
    $('.rail-logo nakiros-iris')?.setAttribute('state', ISL[state].state);
    M.dock();
  };

  function top(r) {
    return `<header class="top"><div class="crumb">${crumb(r)}</div>${M.islandHTML()}
      <div class="top-r"><button class="search-pill" data-act="palette">${M.ic('search', 15)}Chercher ou demander<kbd>⌘K</kbd></button></div></header>`;
  }

  M.render = () => {
    const r = M.r = parse();
    M.cur = r.project ? M.proj(r.project) : null;
    document.documentElement.style.setProperty('--accent', M.cur ? M.cur.color : r.key === 'new' ? M.st.newColor : '#ab92ff');
    const screen = M.screens[r.key] || M.screens.today;
    const app = $('#app');
    if (M.scenes.includes(r.key)) {
      app.className = 'scene';
      app.innerHTML = screen(r);
    } else {
      const side = M.cur ? (r.page === 'editeur' ? '' : M.sides.project(r, M.cur)) : M.sides[r.key]?.(r) || '';
      app.className = side ? '' : 'noside';
      app.innerHTML = `${rail(r)}<aside class="side">${side}</aside><div class="main">${top(r)}<div class="page" id="page">${screen(r)}</div></div>`;
    }
    M.after[r.key]?.(r);
    M.layers();
  };

  // ── Calques : conversation, recherche, notes, dock ──
  M.layers = () => {
    const r = M.r;
    const notes = [...(M.notes[r.key] || []), ...(M.notes.shell || [])];
    $('#layer').innerHTML = `
      ${M.st.drawer ? `<section class="drawer" aria-label="Conversation avec Iris">${M.drawerHTML()}</section>` : ''}
      ${M.st.notes ? `<aside class="notes" aria-label="Ce qui change ici"><header><span class="dock-tag"><i></i>Maquette</span><b>Ce qui change ici</b><button class="btn ghost icon sm" data-act="notes" aria-label="Fermer">${M.ic('x', 15)}</button></header>
        <div class="notes-body">${notesHTML(M.notes[r.key] || [], 'Sur cet écran')}${notesHTML(M.notes.shell || [], 'Dans toute l’app')}</div></aside>` : ''}
      <div class="dock" id="dock"></div><div id="pop"></div>`;
    M.dock(notes.length);
    M.after.drawer?.();
  };
  const notesHTML = (list, title) => list.length ? `<h3>${title}</h3>${list.map(([tag, text]) =>
    `<div class="note"><span class="note-tag ${tag}">${({ avant: 'Avant', nouveau: 'Nouveau', regle: 'Règle' })[tag]}</span><p>${text}</p></div>`).join('')}` : '';
  M.dock = (n = [...(M.notes[M.r?.key] || []), ...(M.notes.shell || [])].length) => {
    const el = $('#dock');
    if (!el) return;
    el.innerHTML = `<span class="dock-tag"><i></i>Maquette</span>
      <button data-act="screens">${M.ic('list', 14)}Écrans</button>
      <button data-act="notes" class="${M.st.notes ? 'on' : ''}">${M.ic('info', 14)}Ce qui change<span class="count">${n}</span></button>
      <button data-act="iris-state">${M.iris({ state: ISL[M.st.island].state, size: 20, still: true, bare: true, color: 'iris' })}Iris : ${ISL[M.st.island].name}</button>
      <button data-act="theme" aria-label="Changer de thème">${M.ic(M.st.theme === 'dark' ? 'sun' : 'moon', 14)}</button>`;
  };
  M.pop = (anchor, html) => {
    const pop = $('#pop'), b = anchor.getBoundingClientRect();
    pop.innerHTML = `<div class="pop" style="left:${b.left}px;bottom:${innerHeight - b.top + 8}px">${html}</div>`;
  };
  M.closePop = () => { const p = $('#pop'); if (p) p.innerHTML = ''; };
  M.toast = (text, action) => {
    const t = $('#toast');
    t.innerHTML = `<div class="toast">${M.iris({ state: 'ready', size: 26, bare: true, still: true })}<span>${text}</span>${action ? `<button class="btn sm ghost" data-act="${action[1]}">${action[0]}</button>` : ''}</div>`;
    clearTimeout(M.toastTimer);
    M.toastTimer = setTimeout(() => { t.innerHTML = ''; }, 3800);
  };

  const SCREENS = [['Aujourd’hui', '#/'], ['Le tri du jour', '#/tri'], ['Semaine', '#/semaine'], ['Discuter avec Iris', '#/discuter'], ['Nouveau projet', '#/nouveau'], ['Réglages', '#/reglages'],
    ['Qui a tué le Roi ? · Accueil', '#/p/qr'], ['· Contenus', '#/p/qr/contenus'], ['· Créer avec Iris', '#/p/qr/creer'], ['· Éditeur vidéo', '#/p/qr/editeur/e14'],
    ['· Ce qu’Iris sait', '#/p/qr/savoir'], ['· Médiathèque', '#/p/qr/mediatheque'], ['· Identité', '#/p/qr/identite'], ['· Échos', '#/p/qr/echos'], ['· Réglages du projet', '#/p/qr/reglages'],
    ['Odyssea · Accueil (incomplet)', '#/p/od'], ['· Éditeur carrousel', '#/p/od/editeur/ocar'], ['Thomas · Éditeur post texte', '#/p/ta/editeur/t2']];
  Object.assign(M.acts, {
    screens: el => M.pop(el, `<div class="pop-list">${SCREENS.map(([l, h]) => `<button data-go="${h}" class="${h === location.hash || (h === '#/' && !location.hash) ? 'on' : ''}">${l}</button>`).join('')}</div>`),
    'iris-state': el => M.pop(el, `<div class="pop-list"><p class="pop-title">L’état d’Iris dit ce que fait l’app</p>${Object.entries(ISL).map(([k, s]) =>
      `<button data-act="set-island" data-state="${k}" class="${M.st.island === k ? 'on' : ''}">${M.iris({ state: s.state, size: 24, still: true, bare: true, color: 'iris' })}<span><b>${s.name}</b><small>${s.text}</small></span></button>`).join('')}</div>`),
    'set-island': el => { M.closePop(); M.setIsland(el.dataset.state, true); },
    notes: () => { M.st.notes = !M.st.notes; M.layers(); },
    theme: () => {
      M.st.theme = M.st.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = M.st.theme;
      M.render();
    },
    drawer: () => { M.st.drawer = !M.st.drawer; M.layers(); },
    palette: () => M.palette(),
  });

  // ── Recherche ⌘K : aller quelque part ou demander à Iris ──
  M.palette = () => {
    const items = [...SCREENS.filter(s => !s[0].startsWith('·')).map(([l, h]) => ({ l, h, i: 'arrow' })),
      ...D.projects.flatMap(p => ['contenus', 'savoir', 'echos'].map(pg => ({ l: `${p.name} · ${PAGES[pg]}`, h: `#/p/${p.id}/${pg}`, i: 'arrow' }))),
      ...D.posts.filter(x => x.stage !== 'idea').map(x => ({ l: x.title, h: `#/p/${x.p}/editeur/${x.id}`, i: D.formats[x.f].icon, sub: `${M.proj(x.p).name} · ${M.when(x.at)}` }))];
    const pal = document.createElement('div');
    pal.className = 'palette-wrap';
    pal.innerHTML = `<div class="palette"><label class="pal-in">${M.iris({ size: 30, bare: true, still: true })}<input placeholder="Aller à un écran, un post… ou demander à Iris" aria-label="Chercher ou demander"><kbd>Échap</kbd></label><div class="pal-list"></div></div>`;
    document.body.append(pal);
    const input = $('input', pal), list = $('.pal-list', pal);
    let active = 0, shown = [];
    const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const draw = () => {
      const q = norm(input.value.trim());
      shown = (q ? items.filter(x => norm(x.l).includes(q)) : items).slice(0, 7);
      if (q) shown.push({ l: `Demander à Iris : « ${input.value.trim()} »`, ask: input.value.trim(), i: 'sparkles' });
      active = Math.min(active, shown.length - 1);
      list.innerHTML = shown.map((x, i) => `<button class="${i === active ? 'on' : ''} ${x.ask ? 'ask' : ''}" data-i="${i}">${M.ic(x.i, 15)}<span>${esc(x.l)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span>${i === active ? '<kbd>↵</kbd>' : ''}</button>`).join('') || '<p class="faint" style="padding:14px">Rien trouvé.</p>';
    };
    const pick = i => {
      const x = shown[i];
      pal.remove();
      if (!x) return;
      if (x.ask) { M.st.drawer = true; M.layers(); M.ask?.(x.ask); } else M.go(x.h);
    };
    input.addEventListener('input', () => { active = 0; draw(); });
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { active = (active + 1) % shown.length; draw(); e.preventDefault(); }
      if (e.key === 'ArrowUp') { active = (active - 1 + shown.length) % shown.length; draw(); e.preventDefault(); }
      if (e.key === 'Enter') pick(active);
      if (e.key === 'Escape') pal.remove();
    });
    list.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) pick(+b.dataset.i); });
    pal.addEventListener('click', e => { if (e.target === pal) pal.remove(); });
    draw();
    input.focus();
  };

  // ── Événements ──────────────────────────────────────
  document.addEventListener('click', e => {
    const act = e.target.closest('[data-act]');
    const go = e.target.closest('[data-go]');
    if (!e.target.closest('.pop') && !e.target.closest('[data-act="screens"],[data-act="iris-state"]')) M.closePop();
    if (act && M.acts[act.dataset.act]) { e.preventDefault(); M.acts[act.dataset.act](act, e); return; }
    if (go) { e.preventDefault(); M.closePop(); M.go(go.dataset.go); }
  });
  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!$('.palette-wrap')) M.palette(); return; }
    if ($('.palette-wrap')) return;
    const typing = e.target.closest('input, textarea, [contenteditable]');
    if (M.keys[M.r?.key]?.(e, typing)) return;
    if (e.key === 'Escape') {
      if ($('#pop')?.innerHTML) M.closePop();
      else if (M.st.drawer) { M.st.drawer = false; M.layers(); }
      else if (M.st.notes) { M.st.notes = false; M.layers(); }
    }
    if (!typing && e.key === '?') M.acts.notes();
  });
  window.addEventListener('hashchange', () => M.render());
})();
