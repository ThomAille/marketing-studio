/* Projet : l’accueil (ce qu’Iris sait, ce qui part, ce qui revient) et le tableau des contenus. */
(() => {
  const { esc } = M;
  M.QUESTIONS = [['qui', 'Pour qui ?'], ['pourquoi', 'Pourquoi toi ?'], ['quoi', 'Quoi raconter ?'], ['rythme', 'À quel rythme ?'], ['objectif', 'Quel objectif ?']];
  M.answered = pid => M.QUESTIONS.slice(0, M.known(pid)).map(q => q[0]);
  const STATS = {
    qr: [['Abonnés', '+212', 'depuis le 1er décembre'], ['Vues', '41,2 k', '14 derniers jours'], ['Réponses', '612', 'dont 68 % justes']],
    od: [['Abonnés', '+38', 'depuis le 1er décembre'], ['Vues', '3,1 k', '14 derniers jours'], ['Inscrits bêta', '+9', 'via le lien de la bio']],
    ta: [['Abonnés', '+64', 'depuis le 1er décembre'], ['Impressions', '18,4 k', '14 derniers jours'], ['Commentaires', '97', 'sur 4 posts']],
  };

  function ring(n, color) {
    const c = 2 * Math.PI * 26;
    return `<svg class="ring" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="${n} réponses sur 5">
      <circle cx="32" cy="32" r="26" fill="none" stroke="var(--s4)" stroke-width="6"/>
      <circle cx="32" cy="32" r="26" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${c * n / 5 - 3} ${c}" transform="rotate(-90 32 32)"/>
      <text x="32" y="37" text-anchor="middle" font-size="15" font-weight="700" fill="var(--t1)">${n}/5</text></svg>`;
  }

  M.screens['p-accueil'] = () => {
    const p = M.cur, known = M.known(p.id), done = M.answered(p.id);
    const next = D.posts.filter(x => x.p === p.id && x.at && x.stage !== 'published' && x.at >= D.NOW.slice(0, 10)).sort((a, b) => a.at.localeCompare(b.at)).slice(0, 4);
    return `<div class="wrap proj rise">
      <section class="pj-hero card sheen" style="--c:${p.color}">
        ${p.cover ? `<div class="pj-cover" style="background-image:url('${p.cover}')"></div>` : ''}
        <div class="pj-id">${M.pav(p, 76)}<div><p class="kicker">${esc(p.kind)} · ${esc(p.lang)}</p><h1 class="h1 xl">${esc(p.name)}</h1></div></div>
        <div class="pj-say">${M.iris({ size: 74, color: p.color, id: 'pj-iris', state: known < 5 ? 'waiting' : 'awake' })}
          <div><p class="bubble">${esc(p.mood)}</p>
          ${known < 5 ? `<button class="btn you sm" data-go="#/p/${p.id}/savoir" style="margin-top:10px">Répondre aux ${5 - known} questions</button>` : ''}</div></div>
      </section>
      <div class="pj-grid">
        <section class="card pad"><div class="sec-head"><h2 class="h2">Ce qu’Iris sait</h2><button class="btn ghost sm more" data-go="#/p/${p.id}/savoir">Ouvrir${M.ic('arrow', 14)}</button></div>
          <div class="row" style="gap:16px;align-items:flex-start;flex-wrap:nowrap">${ring(known, p.color)}
          <ul class="qlist">${M.QUESTIONS.map(([id, q]) => `<li class="${done.includes(id) ? 'ok' : ''}">${M.ic(done.includes(id) ? 'check' : 'clock', 14)}${q}</li>`).join('')}</ul></div></section>
        <section class="card pad"><div class="sec-head"><h2 class="h2">Ce qui part</h2><button class="btn ghost sm more" data-go="#/p/${p.id}/contenus">Contenus${M.ic('arrow', 14)}</button></div>
          <div class="nlist">${next.map(x => `<button class="nrow" data-go="#/p/${p.id}/editeur/${x.id}">${M.thumb(x, 30)}<span class="grow"><b>${esc(x.title)}</b><span class="nmeta"><small>${M.when(x.at)}</small>${M.relay(x, true)}</span></span></button>`).join('') || '<p class="empty">Rien de prévu.</p>'}</div></section>
        <section class="card pad"><div class="sec-head"><h2 class="h2">Ce qui revient</h2><button class="btn ghost sm more" data-go="#/p/${p.id}/echos">Échos${M.ic('arrow', 14)}</button></div>
          <div class="stats">${STATS[p.id].map(([l, v, s]) => `<div><p class="faint">${l}</p><b class="num">${v}</b><small>${s}</small></div>`).join('')}</div>
          ${p.id === 'qr' ? `<div class="spark" data-chart="daily">${M.line(D.daily, { w: 300, h: 64, color: p.color })}</div><p class="faint" style="font-size:11.5px">Vues par jour, tous réseaux · chiffres d’exemple</p>` : ''}</section>
      </div>
      <section class="sec"><div class="sec-head"><h2 class="h2">Où ça part</h2><p>Et qui appuie sur « publier ».</p><button class="btn ghost sm more" data-go="#/p/${p.id}/reglages">Changer${M.ic('arrow', 14)}</button></div>
        <div class="where">${p.nets.map(n => {
          const m = D.modes[n.mode];
          return `<div class="card wcard"><span class="net big ${m.who === 'you' ? 'you' : ''}"><i></i>${D.netAbbr[n.n]}</span><div class="grow"><b>${D.netName[n.n]}</b><small>${esc(n.acc)}</small></div>
            <div class="wmode"><span class="chip ${m.who}">${m.who === 'iris' ? '<span class="blob"></span>' : M.ic('hand', 13)}${m.label}</span><small>${m.help}</small></div></div>`;
        }).join('')}</div></section>
      <section class="sec"><div class="sec-head"><h2 class="h2">Ce qu’Iris lit pour écrire</h2><p>Plus elle en sait, moins tu retouches.</p></div>
        <div class="row">${p.sources.map(s => `<span class="chip line">${M.ic(s.startsWith('Médiathèque') ? 'image' : s.startsWith('Dossier') ? 'folder' : 'text', 13)}${esc(s)}</span>`).join('')}
          <button class="chip line add" data-act="toast" data-text="Glisse un dossier, un lien ou des fichiers : je les lis.">${M.ic('plus', 13)}Ajouter une source</button></div></section>
    </div>`;
  };
  M.after['p-accueil'] = () => { M.follow(M.$('#pj-iris')); M.hover?.(); };
  M.acts.toast = el => M.toast(el.dataset.text);

  // ── Contenus ──────────────────────────────────────
  let fmt = '';
  let query = '';
  const COLS = [
    ['idea', 'Idées', 'iris', 'En réserve. Choisis-en une, Iris l’écrit.'],
    ['writing', 'Iris écrit', 'iris', 'Texte, visuels et son en préparation.'],
    ['review', 'À valider', 'you', 'Rien ne part sans ton accord.'],
    ['ready', 'Prêts', 'mix', 'Validés et datés. Chacun dit qui publie.'],
    ['published', 'Publiés', 'done', 'Partis. Les vues arrivent ici.'],
  ];
  const owner = k => k === 'iris' ? '<span class="col-own iris"><span class="blob"></span>Iris</span>' : k === 'you' ? `<span class="col-own you">${M.ic('hand', 12)}Toi</span>` : k === 'done' ? `<span class="col-own done">${M.ic('check', 12)}Fait</span>` : `<span class="col-own mix"><span class="blob"></span>Iris ou toi</span>`;

  function bcard(x, p) {
    const go = x.stage === 'idea' ? '' : `data-go="#/p/${p.id}/editeur/${x.id}"`;
    const fl = D.formats[x.f];
    if (x.stage === 'idea') {
      return `<div class="bcard idea"><p class="bc-f">${M.ic(fl.icon, 13)}${fl.label}</p><b>${esc(x.title)}</b><small>${esc(x.why)}</small>
        <button class="btn sm magic" data-act="write-idea" data-id="${x.id}">${M.ic('sparkles', 13)}Écrire</button></div>`;
    }
    const echo = x.echo ? `<small class="num">${M.fr(x.echo.views)} vues · ${x.echo.comments} réponses</small>` : `<small>${M.when(x.at)}</small>`;
    return `<button class="bcard ${x.stage}" ${go}>${x.stage === 'writing' ? '<span class="bc-shim shimmer"></span>' : ''}
      <span class="bc-top">${M.thumb(x, 44)}<span class="grow"><p class="bc-f">${M.ic(fl.icon, 13)}${fl.label}</p><b>${esc(x.title)}</b>${echo}</span></span>
      <span class="bc-foot">${x.nets ? M.nets(x) : ''}${M.relay(x, true)}</span></button>`;
  }

  M.screens['p-contenus'] = () => {
    const p = M.cur;
    const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const posts = D.posts.filter(x => x.p === p.id && (!fmt || x.f === fmt) && (!query || norm(x.title).includes(norm(query))));
    const formats = ['', ...new Set(D.posts.filter(x => x.p === p.id).map(x => x.f))];
    return `<div class="wrap wide contenus rise">
      <header class="ph"><div><h1 class="h1">Contenus</h1><p class="lead">De l’idée au post publié. Chaque colonne dit qui a la main.</p></div>
        <button class="btn magic lg" data-go="#/p/${p.id}/creer">${M.ic('sparkles', 16)}Créer avec Iris</button></header>
      <div class="row" style="margin-bottom:18px"><div class="seg">${formats.map(f => `<button class="${fmt === f ? 'on' : ''}" data-act="fmt" data-f="${f}">${f ? M.ic(D.formats[f].icon, 13) + D.formats[f].label : 'Tous'}</button>`).join('')}</div>
        <label class="field" style="margin-left:auto;width:260px">${M.ic('search', 15)}<input id="q-board" placeholder="Chercher un titre" value="${esc(query)}"></label></div>
      <div class="board">${COLS.map(([stage, title, who, help]) => {
        const list = posts.filter(x => x.stage === stage).sort((a, b) => (stage === 'published' ? -1 : 1) * (a.at || '').localeCompare(b.at || ''));
        return `<section class="col ${who}"><header><div class="row" style="gap:8px"><h2 class="h3">${title}</h2><span class="count">${list.length}</span>${owner(who)}</div><p>${help}</p></header>
          <div class="col-list">${list.map(x => bcard(x, p)).join('') || '<p class="col-empty">Rien ici.</p>'}</div>
          ${stage === 'idea' ? `<button class="btn ghost sm col-more" data-act="more-ideas">${M.ic('sparkles', 13)}Iris, propose-m’en d’autres</button>` : ''}</section>`;
      }).join('')}</div></div>`;
  };
  M.after['p-contenus'] = () => {
    const q = M.$('#q-board');
    q?.addEventListener('input', () => { query = q.value; M.render(); const n = M.$('#q-board'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
  };
  M.acts.fmt = el => { fmt = el.dataset.f; M.render(); };
  M.acts['write-idea'] = el => {
    const x = M.post(el.dataset.id);
    x.stage = 'writing';
    x.at = '2026-12-20T18:00';
    M.render();
    M.toast(`J’écris « ${x.title} ». Je te le montre dans À valider.`);
  };
  M.acts['more-ideas'] = () => M.toast('Je cherche trois idées dans la stratégie et les derniers échos…');
})();
