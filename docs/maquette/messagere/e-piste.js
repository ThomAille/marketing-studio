/* Semaine : une ligne par projet, aujourd’hui au milieu, le passé avec ses vues, le futur avec qui agit. */
(() => {
  const { esc } = M;
  let shift = 0;
  let only = '';
  const iso = (base, d) => new Date(Date.parse(base) + d * 864e5).toISOString().slice(0, 10);
  const DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

  function cardOf(post) {
    const p = M.proj(post.p), t = M.turn(post);
    const past = post.stage === 'published';
    return `<button class="pc ${t.who} ${past ? 'past' : ''}" style="--c:${p.color}" data-go="#/p/${p.id}/editeur/${post.id}" title="${esc(post.title)}">
      ${M.thumb(post, 38)}
      <span class="pc-b"><span class="pc-t num">${post.at.slice(11, 16)}</span><span class="pc-n">${esc(post.title.replace(/ · .*/, ''))}</span>
      <span class="row" style="gap:4px">${M.nets(post)}</span>${M.relay(post, true)}</span></button>`;
  }

  function summary(posts) {
    const n = { done: 0, iris: 0, writing: 0, you: 0 };
    posts.forEach(x => {
      const t = M.turn(x);
      if (x.stage === 'writing') n.writing++; else if (t.who === 'done') n.done++; else if (t.who === 'you') n.you++; else n.iris++;
    });
    const total = posts.length;
    const segs = [['done', 'Publiés', n.done, 'check'], ['iris', 'Partent seuls', n.iris, 'blob'], ['writing', 'Iris écrit', n.writing, 'blob'], ['you', 'Ton geste', n.you, 'hand']].filter(s => s[2]);
    return `<section class="wk-sum card sheen">
      <div><p class="kicker">Sur ces 7 jours</p><p class="wk-total"><b class="num">${total}</b> posts</p></div>
      <div class="grow">
        <div class="wk-bar" role="img" aria-label="${segs.map(s => `${s[2]} ${s[1].toLowerCase()}`).join(', ')}">${segs.map(([k, , v]) => `<i class="${k}" style="flex:${v}"></i>`).join('')}</div>
        <div class="wk-legend">${segs.map(([k, l, v, ic]) => `<span class="chip ${k === 'writing' ? 'iris' : k} sm">${ic === 'blob' ? '<span class="blob"></span>' : M.ic(ic, 12)}<b class="num">${v}</b>${l}</span>`).join('')}</div>
      </div></section>`;
  }

  M.screens.piste = () => {
    const start = iso(D.NOW.slice(0, 10), -2 + shift * 7);
    const days = Array.from({ length: 7 }, (_, i) => iso(start, i));
    const projects = D.projects.filter(p => !only || p.id === only);
    const inRange = D.posts.filter(x => x.at && days.includes(x.at.slice(0, 10)) && projects.some(p => p.id === x.p));
    const first = new Date(days[0] + 'T12:00:00'), last = new Date(days[6] + 'T12:00:00');
    const nowPct = (10 + 20 / 60) / 24 * 100;
    return `<div class="wrap wide piste rise">
      <header class="ph"><div><p class="kicker">Tous les projets · aujourd’hui au milieu</p>
        <h1 class="h1">Du ${first.getDate()} au ${last.getDate()} décembre</h1>
        <p class="lead">Chaque post montre son visuel, son heure et à qui revient le dernier geste.</p></div>
        <div class="row"><div class="seg">${['', ...D.projects.map(p => p.id)].map(id => `<button class="${only === id ? 'on' : ''}" data-act="wk-only" data-id="${id}">${id ? `<span class="pdot" style="--c:${M.proj(id).color}"></span>${esc(M.proj(id).short)}` : 'Tous'}</button>`).join('')}</div>
          <button class="btn icon" data-act="wk-shift" data-d="-1" aria-label="Semaine précédente">${M.ic('chevL', 16)}</button>
          <button class="btn" data-act="wk-shift" data-d="0">Aujourd’hui</button>
          <button class="btn icon" data-act="wk-shift" data-d="1" aria-label="Semaine suivante">${M.ic('chevR', 16)}</button></div></header>
      ${summary(inRange)}
      <div class="lanes" style="--cols:${days.length}">
        <div class="ln-corner"></div>
        ${days.map(d => {
          const dd = new Date(d + 'T12:00:00'), today = d === D.NOW.slice(0, 10);
          return `<div class="ln-day ${today ? 'today' : ''} ${d < D.NOW.slice(0, 10) ? 'gone' : ''}"><span>${DAYS[dd.getDay()]}</span><b>${dd.getDate()}</b>${today ? '<em>aujourd’hui</em>' : ''}</div>`;
        }).join('')}
        ${projects.map(p => `<div class="ln-head" style="--c:${p.color}">${M.pav(p, 30)}<span><b>${esc(p.short)}</b><small>${p.nets.map(n => D.netAbbr[n.n]).join(' · ')}</small></span></div>
          ${days.map(d => {
            const list = inRange.filter(x => x.p === p.id && x.at.startsWith(d)).sort((a, b) => a.at.localeCompare(b.at));
            const today = d === D.NOW.slice(0, 10);
            return `<div class="ln-cell ${today ? 'today' : ''} ${d < D.NOW.slice(0, 10) ? 'gone' : ''}">${today ? `<span class="ln-now" style="left:${nowPct}%"></span>` : ''}${list.map(cardOf).join('') || '<span class="ln-empty"></span>'}</div>`;
          }).join('')}`).join('')}
      </div>
      <p class="wk-foot faint">${M.ic('info', 14)} Une pastille de réseau <span class="net"><i></i>IG</span> part seule. <span class="net you"><i></i>TT</span> demande ton geste. Clique un post pour l’ouvrir.</p>
    </div>`;
  };
  M.acts['wk-shift'] = el => { shift = +el.dataset.d === 0 ? 0 : shift + +el.dataset.d; M.render(); };
  M.acts['wk-only'] = el => { only = el.dataset.id; M.render(); };
})();
