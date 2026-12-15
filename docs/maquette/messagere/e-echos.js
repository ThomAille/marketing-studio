/* Échos (l’ancien Bilan), petits graphiques, Réglages du projet et Réglages du studio. */
(() => {
  const { esc } = M;
  const DAY = i => `${i + 1} déc.`;

  // ── Courbe simple avec survol ─────────────────────
  M.line = (data, { w = 300, h = 64, color = 'var(--accent)' } = {}) => {
    const max = Math.max(...data) * 1.05;
    const x = i => 4 + i * (w - 8) / (data.length - 1), y = v => h - 4 - v / max * (h - 10);
    const d = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" width="100%" height="${h}" aria-label="Vues par jour, de ${M.fr(data[0])} à ${M.fr(data.at(-1))}" role="img" data-values="${data.join(',')}" data-w="${w}" data-h="${h}" data-max="${max}">
      <path d="${d}L${x(data.length - 1)},${h}L${x(0)},${h}Z" fill="${color}" opacity=".13"/>
      <path d="${d}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>
      <span class="hx"></span><span class="hd" style="--c:${color}"></span><span class="tip"></span>`;
  };
  M.hover = () => M.$$('.spark').forEach(box => {
    const svg = box.querySelector('svg'), vals = svg.dataset.values.split(',').map(Number);
    const w = +svg.dataset.w, h = +svg.dataset.h, max = +svg.dataset.max;
    box.addEventListener('pointermove', e => {
      const r = svg.getBoundingClientRect(), i = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (vals.length - 1));
      const left = (4 + i * (w - 8) / (vals.length - 1)) / w * 100, top = (h - 4 - vals[i] / max * (h - 10)) / h * 100;
      box.classList.add('on');
      box.querySelector('.hx').style.left = box.querySelector('.hd').style.left = `${left}%`;
      box.querySelector('.hd').style.top = `${top}%`;
      const tip = box.querySelector('.tip');
      tip.style.left = `${left}%`;
      tip.innerHTML = `<b class="num">${M.fr(vals[i])} vues</b><span>${DAY(i)}</span>`;
    });
    box.addEventListener('pointerleave', () => box.classList.remove('on'));
  });

  // ── Le ciel des posts : une étoile par énigme et par réseau ──
  let asTable = false;
  function sky() {
    const W = 720, H = 330, L = 54, R = 16, T = 16, B = 34;
    const max = Math.ceil(Math.max(...D.stars.map(s => s.views)) / 1000) * 1000;
    const x = (d, net) => L + 18 + (d - 1) / 12 * (W - L - R - 30) + ({ tt: 9, ig: -9, yt: 0 })[net];
    const y = v => T + (1 - v / max) * (H - T - B);
    const r = c => 3.5 + Math.sqrt(c) * 1.05;
    const top = D.stars.reduce((a, b) => b.views > a.views ? b : a);
    const grid = Array.from({ length: max / 1000 + 1 }, (_, i) => i * 1000).map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="${L - 10}" y="${y(v) + 4}" text-anchor="end" class="ax">${v ? M.fr(v) : '0'}</text>`).join('');
    const xs = [1, 3, 5, 7, 9, 11, 13].map(d => `<text x="${x(d, 'yt')}" y="${H - 10}" text-anchor="middle" class="ax">${d} déc.</text>`).join('');
    const dots = D.stars.map((s, i) => `<g class="star" data-i="${i}"><circle cx="${x(s.day, s.net)}" cy="${y(s.views)}" r="${r(s.comments) + 7}" fill="transparent"/><circle cx="${x(s.day, s.net)}" cy="${y(s.views)}" r="${r(s.comments)}" fill="var(--net-${s.net})" stroke="var(--s1)" stroke-width="2"/></g>`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Vues de chaque énigme par réseau, du 1er au 13 décembre">${grid}${xs}${dots}
      <text x="${x(top.day, top.net) - 12}" y="${y(top.views) - 4}" text-anchor="end" class="lbl">${top.title} · ${D.netName[top.net]} · ${M.fr(top.views)}</text></svg><div class="tip star-tip"></div>`;
  }
  function table() {
    const rows = Array.from({ length: 13 }, (_, i) => i + 1).map(n => {
      const v = net => D.stars.find(s => s.n === n && s.net === net);
      return `<tr><td>Énigme n°${n}</td>${['tt', 'ig', 'yt'].map(k => `<td class="num">${M.fr(v(k).views)}</td>`).join('')}<td class="num">${['tt', 'ig', 'yt'].reduce((a, k) => a + v(k).comments, 0)}</td></tr>`;
    }).join('');
    return `<table class="tbl all-num"><thead><tr><th>Énigme</th><th>TikTok</th><th>Instagram</th><th>YouTube</th><th>Réponses</th></tr></thead><tbody>${rows}</tbody></table>`;
  }
  const KPI = {
    qr: [['Abonnés gagnés', '+212', '+38 % par rapport à novembre'], ['Vues', '41,2 k', 'sur 14 jours'], ['Réponses', '612', 'aux énigmes'], ['Bonnes réponses', '68 %', 'les joueurs trouvent']],
    od: [['Abonnés gagnés', '+38', 'depuis le 1er décembre'], ['Vues', '3,1 k', 'sur 14 jours'], ['Inscrits bêta', '+9', 'via le lien de la bio'], ['Posts', '3', 'publiés']],
    ta: [['Abonnés gagnés', '+64', 'depuis le 1er décembre'], ['Impressions', '18,4 k', 'sur 14 jours'], ['Commentaires', '97', 'sur 4 posts'], ['Posts', '4', 'publiés']],
  };
  const READ = {
    qr: [['TikTok tire la série.', 'Les énigmes y font 1,4 fois plus de vues qu’Instagram depuis le 5 décembre.', 'Donner la primeur à TikTok'],
      ['Les gros plans font parler.', 'Un suspect en gros plan, c’est deux fois plus de réponses.', 'En faire plus'],
      ['YouTube décroche après 18 secondes.', 'Je garde les vidéos à 15 secondes.', null]],
    od: [['La bêta intrigue.', 'Les posts qui parlent de la prochaine version amènent des inscrits.', 'En faire un pilier']],
    ta: [['Les chiffres bruts gagnent.', 'Trois fois plus de commentaires quand tu donnes des chiffres.', 'Un post chiffré sur deux']],
  };

  M.screens['p-echos'] = () => {
    const p = M.cur, pub = D.posts.filter(x => x.p === p.id && x.stage === 'published').sort((a, b) => b.at.localeCompare(a.at));
    return `<div class="wrap wide echos rise">
      <header class="ph"><div><h1 class="h1">Échos</h1><p class="lead">Ce que tes posts ont rapporté, et ce qu’Iris en retient pour la suite.</p></div>
        <div class="seg">${['7 jours', '14 jours', '30 jours'].map((l, i) => `<button class="${i === 1 ? 'on' : ''}" data-act="cr-fmt">${l}</button>`).join('')}</div></header>
      <div class="kpis">${KPI[p.id].map(([l, v, s]) => `<div class="card kpi"><p class="faint">${l}</p><b class="num">${v}</b><small>${s}</small></div>`).join('')}</div>
      <div class="echo-grid">
        <section class="card pad chart-card"><div class="sec-head"><div><h2 class="h2">${p.id === 'qr' ? 'Chaque énigme, une étoile' : 'Chaque post'}</h2><p>Plus elle est haute, plus elle a été vue. Plus elle est grosse, plus elle a fait parler.</p></div>
          ${p.id === 'qr' ? `<button class="btn ghost sm more" data-act="sky-table">${M.ic(asTable ? 'chart' : 'list', 14)}${asTable ? 'Voir le graphique' : 'Voir en tableau'}</button>` : ''}</div>
          ${p.id === 'qr' ? `<div class="legend">${['tt', 'ig', 'yt'].map(n => `<span><i style="background:var(--net-${n})"></i>${D.netName[n]}</span>`).join('')}<span class="faint">taille = réponses</span></div>
          <div class="sky-chart" id="sky-chart">${asTable ? table() : sky()}</div><p class="faint" style="font-size:11.5px;margin-top:8px">Chiffres d’exemple de la maquette.</p>`
          : `<div class="empty">${pub.length} post${pub.length > 1 ? 's' : ''} publié${pub.length > 1 ? 's' : ''} : encore trop peu pour un graphique. Les chiffres sont dans le tableau.</div>`}</section>
        <aside class="card pad iread">${M.iris({ state: 'ready', size: 64, color: p.color, id: 'ec-iris' })}<h2 class="h2">Ce que j’en retiens</h2>
          ${READ[p.id].map(([t, d, a]) => `<div class="insight"><b>${t}</b><p class="muted">${d}</p>${a ? `<button class="btn sm" data-act="toast" data-text="C’est noté dans Ce qu’Iris sait. Les prochains posts en tiennent compte.">${a}</button>` : `<span class="chip done sm">${M.ic('check', 12)}Déjà appliqué</span>`}</div>`).join('')}</aside>
      </div>
      <section class="sec"><div class="sec-head"><h2 class="h2">Les posts publiés</h2></div>
        <table class="tbl card"><thead><tr><th>Post</th><th>Date</th><th>Réseaux</th><th>Vues</th><th>J’aime</th><th>Réponses</th></tr></thead>
        <tbody>${pub.map(x => `<tr data-go="#/p/${p.id}/editeur/${x.id}"><td><span class="row" style="flex-wrap:nowrap">${M.thumb(x, 26)}${esc(x.title)}</span></td><td>${M.when(x.at)}</td><td>${M.nets(x)}</td><td class="num">${M.fr(x.echo.views)}</td><td class="num">${x.echo.likes}</td><td class="num">${x.echo.comments}</td></tr>`).join('')}</tbody></table></section>
    </div>`;
  };
  M.after['p-echos'] = () => {
    const box = M.$('#sky-chart'), tip = box?.querySelector('.star-tip');
    if (!tip) return;
    box.addEventListener('pointerover', e => {
      const g = e.target.closest('.star');
      if (!g) return;
      const s = D.stars[+g.dataset.i], c = g.lastElementChild.getBoundingClientRect(), b = box.getBoundingClientRect();
      tip.innerHTML = `<b>${s.title} · ${D.netName[s.net]}</b><span class="num">${M.fr(s.views)} vues · ${s.comments} réponses</span>`;
      tip.style.left = `${c.left - b.left + c.width / 2}px`;
      tip.style.top = `${c.top - b.top}px`;
      box.classList.add('on');
      g.classList.add('hot');
    });
    box.addEventListener('pointerout', e => { const g = e.target.closest('.star'); g?.classList.remove('hot'); if (!e.relatedTarget?.closest?.('.star')) box.classList.remove('on'); });
  };
  M.acts['sky-table'] = () => { asTable = !asTable; M.render(); };

  // ── Réglages du projet ────────────────────────────
  const COLORS = ['#8b6cff', '#ff8a3d', '#3fb6a8', '#f2648c', '#4d9cff', '#e8c547'];
  M.screens['p-reglages'] = () => {
    const p = M.cur;
    return `<div class="wrap reglages rise">
      <header class="ph"><div><h1 class="h1">Réglages du projet</h1><p class="lead">Où ça part, qui publie, à quel rythme. Les connexions aux réseaux se font une fois pour tout le studio, dans Réglages.</p></div></header>
      <section class="sec" style="margin-top:0"><div class="sec-head"><h2 class="h2">Où et comment ça part</h2></div>
        ${p.nets.map(n => `<div class="card mode-row"><span class="net big ${D.modes[n.mode].who === 'you' ? 'you' : ''}"><i></i>${D.netAbbr[n.n]}</span><div class="grow"><b>${D.netName[n.n]}</b><small>${esc(n.acc)} · relié</small></div>
          <div class="modes">${Object.entries(D.modes).map(([k, m]) => `<button class="mode ${n.mode === k ? 'on' : ''} ${n.n === 'tt' && k === 'auto' ? 'off' : ''}" data-act="set-mode" data-n="${n.n}" data-m="${k}" title="${m.help}">${m.who === 'iris' ? '<span class="blob"></span>' : M.ic('hand', 13)}${m.label}</button>`).join('')}</div>
          <p class="mode-help">${D.modes[n.mode].help}${n.n === 'tt' ? ' TikTok ne laisse pas publier seul un outil personnel.' : ''}</p></div>`).join('')}
        <button class="btn ghost" style="margin-top:4px">${M.ic('plus', 15)}Ajouter un réseau</button></section>
      <section class="sec"><div class="sec-head"><h2 class="h2">Rythme</h2><p>${esc(p.rhythm)}</p></div>
        <div class="card pad"><div class="wk-strip edit">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => `<button class="${p.id === 'qr' || (p.id === 'ta' && [1, 3].includes(i)) || (p.id === 'od' && [2, 5].includes(i)) ? 'on' : ''}" data-act="toggle"><b>${d}</b></button>`).join('')}<span class="field" style="width:110px;margin-left:12px">${M.ic('clock', 14)}<input value="${p.id === 'ta' ? '08:00' : '18:00'}" aria-label="Heure"></span></div>
          <p class="muted" style="margin-top:12px;display:flex;align-items:center;gap:8px">${M.iris({ size: 22, still: true, bare: true })}Iris ajuste ce rythme avec toi quand les échos le demandent.</p></div></section>
      <section class="sec"><div class="sec-head"><h2 class="h2">Couleur du projet</h2><p>Iris la prend dès que tu entres dans le projet.</p></div>
        <div class="card pad row" style="gap:14px">${M.iris({ size: 64, color: p.color, id: 'rg-iris' })}${COLORS.map(c => `<button class="swatch ${c === p.color ? 'on' : ''}" style="--c:${c}" data-act="set-color" data-c="${c}" aria-label="${c}"></button>`).join('')}</div></section>
      <section class="sec"><div class="sec-head"><h2 class="h2">Langues</h2></div><div class="row"><span class="chip line">${esc(p.lang.replace('Posts en ', ''))} · principale</span><button class="chip line add">${M.ic('plus', 13)}Ajouter une langue</button></div></section>
      <section class="sec"><button class="btn ghost" style="color:var(--fail)">${M.ic('trash', 15)}Archiver ${esc(p.name)}</button></section></div>`;
  };
  M.acts['set-mode'] = el => { if (el.classList.contains('off')) { M.toast('TikTok ne permet pas la publication automatique ici.'); return; } M.cur.nets.find(n => n.n === el.dataset.n).mode = el.dataset.m; M.render(); };
  M.acts['set-color'] = el => { M.cur.color = el.dataset.c; M.render(); M.toast('Iris a changé de couleur.'); };
  M.acts.toggle = el => el.classList.toggle('on');

  // ── Réglages du studio ────────────────────────────
  const SECTIONS = [['iris', 'sparkles', 'Iris'], ['pilote', 'bolt', 'Pilote automatique'], ['connexions', 'link', 'Connexions'], ['installation', 'download', 'Installation'], ['apropos', 'info', 'À propos']];
  M.sides.settings = r => `<p class="side-title">Réglages</p><p class="side-lead">Pour tout le studio. Chaque projet a aussi les siens.</p>
    ${SECTIONS.map(([id, ic, l]) => `<button class="s-item ${(r.section || 'iris') === id ? 'on' : ''}" data-go="#/reglages/${id}">${M.ic(ic, 16)}${l}${id === 'connexions' ? `<span class="chip you sm">1</span>` : ''}</button>`).join('')}`;
  const opt = (on, title, text) => `<button class="opt card ${on ? 'on' : ''}" data-act="opt"><i></i><span><b>${title}</b><small>${text}</small></span></button>`;
  const BODY = {
    iris: () => `<div class="card pad who-iris">${M.iris({ size: 120, color: 'iris', id: 'st-iris' })}<div><h2 class="h2">Iris, l’assistante du studio</h2>
        <p class="muted">Elle écrit, prépare et publie pour tous tes projets. Elle pense avec Claude, le modèle d’Anthropic, installé sur ce Mac.</p></div></div>
      <section class="sec"><div class="sec-head"><h2 class="h2">Le moteur</h2></div><div class="card pad"><div class="row" style="justify-content:space-between"><span><b>Modèle</b><small class="faint" style="display:block">Sonnet suffit pour presque tout.</small></span>
        <div class="seg">${['Rapide · Haiku', 'Équilibré · Sonnet', 'Le plus fin · Opus'].map((l, i) => `<button class="${i === 1 ? 'on' : ''}" data-act="cr-fmt">${l}</button>`).join('')}</div></div></div></section>
      <section class="sec"><div class="sec-head"><h2 class="h2">Ce qu’Iris fait sans demander</h2></div><div class="opts">
        ${opt(false, 'Rien', 'Elle propose, tu fais.')}${opt(true, 'Écrire et modifier les brouillons', 'Le réglage conseillé.')}${opt(false, 'Tout, sauf publier et supprimer', 'Pour les journées chargées.')}</div>
        <p class="muted" style="margin-top:12px">${M.ic('shield', 14)} Elle demande toujours avant de publier un post non validé, de supprimer, de toucher à tes réglages ou de lancer une commande risquée.</p></section>`,
    pilote: () => {
      const off = M.st.island === 'sleeping';
      return `<div class="card pad pilot ${off ? 'off' : ''}">${M.iris({ size: 110, state: off ? 'sleeping' : 'awake', color: 'iris' })}<div class="grow"><h2 class="h2">${off ? 'En pause' : 'En marche'}</h2>
        <p class="muted">${off ? 'Rien ne part tant qu’Iris dort. Tes posts validés attendent.' : 'Chaque matin à 07:00, je prépare la journée. Toutes les 15 minutes, je publie ce qui est prêt.'}</p></div>
        <button class="btn ${off ? 'primary' : ''}" data-act="pilot">${M.ic(off ? 'play' : 'pause', 15)}${off ? 'Réveiller Iris' : 'Mettre en pause'}</button></div>
        <div class="card set-list">${[['Passage du matin', '07:00'], ['Rappel pour tes gestes', '18:00'], ['Préparer à l’avance', '3 jours'], ['Fuseau horaire', 'Paris']].map(([l, v]) => `<div class="set-row"><span>${l}</span><b class="num">${v}</b>${M.ic('chevR', 15)}</div>`).join('')}</div>`;
    },
    connexions: () => `<div class="card set-list">${[['yt', 'Connecté', 'Qui a tué le Roi ? · Ailleaume Labs', 'done'], ['ig', 'Connecté', '@quiatueleroi', 'done'], ['tt', 'Brouillons seulement', '@quiatueleroi', 'done'], ['li', 'Expire dans 6 jours', 'Thomas Ailleaume', 'you']].map(([n, s, a, k]) =>
      `<div class="set-row"><span class="net big ${k === 'you' ? 'you' : ''}"><i></i>${D.netAbbr[n]}</span><span class="grow"><b>${D.netName[n]}</b><small>${a}</small></span><span class="chip ${k} sm">${M.ic(k === 'done' ? 'check' : 'clock', 12)}${s}</span>${k === 'you' ? '<button class="btn sm you">Reconnecter</button>' : '<button class="btn ghost sm">Gérer</button>'}</div>`).join('')}</div>
      <button class="btn ghost" style="margin-top:10px">${M.ic('plus', 15)}Connecter un autre réseau</button>`,
    installation: () => `<div class="card set-list">${[['Claude', 'Pour qu’Iris pense', 'Installé'], ['Moteur vidéo', 'Monte les vidéos et les carrousels', 'Installé'], ['Voix', 'VoxCPM2 · 1,9 Go', 'Installé'], ['Musique', 'ACE-Step · 7,8 Go', 'Installé'], ['Vidéo animée', 'LTX · facultatif · 19 Go', null]].map(([l, s, v]) =>
      `<div class="set-row"><span class="grow"><b>${l}</b><small>${s}</small></span>${v ? `<span class="chip done sm">${M.ic('check', 12)}${v}</span>` : '<button class="btn sm">Installer</button>'}</div>`).join('')}</div>`,
    apropos: () => `<div class="card pad row">${M.iris({ size: 56, color: 'iris', still: true })}<div class="grow"><b>Version 0.5.0</b><p class="muted">À jour. Tes projets et tes posts restent sur ce Mac.</p></div><button class="btn ghost">Vérifier</button></div>`,
  };
  M.screens.settings = r => {
    const id = SECTIONS.some(s => s[0] === r.section) ? r.section : 'iris';
    return `<div class="wrap reglages rise"><header class="ph"><div><h1 class="h1">${SECTIONS.find(s => s[0] === id)[2]}</h1></div></header>${BODY[id]()}</div>`;
  };
  M.after.settings = () => M.follow(M.$('#st-iris'));
  M.acts.opt = el => M.$$('.opt', el.parentNode).forEach(o => o.classList.toggle('on', o === el));
  M.acts.pilot = () => { M.setIsland(M.st.island === 'sleeping' ? 'calm' : 'sleeping', true); M.render(); };
})();
