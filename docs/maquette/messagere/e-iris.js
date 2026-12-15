/* Discuter avec Iris (page et panneau ouvert depuis l’île) et Nouveau projet, où Iris fait connaissance. */
(() => {
  const { esc } = M;
  const extra = [];
  let convId = 'c-enigmes';

  // ── Fil de conversation ────────────────────────────
  function approval() {
    const asking = M.st.island === 'waiting';
    return `<div class="ask-card ${asking ? 'live' : ''}">${M.ic('shield', 16)}<div class="grow"><b>Enregistrer 3 brouillons dans Qui a tué le Roi ?</b><small>Énigmes n°16, 17 et 18 · rien ne part sans ta validation</small></div>
      ${asking ? `<div class="row"><button class="btn sm ghost" data-act="deny">Refuser</button><button class="btn sm" data-act="allow" data-always="1">Toujours pour les brouillons</button><button class="btn sm primary" data-act="allow">Autoriser</button></div>`
        : `<span class="chip done sm">${M.ic('check', 12)}Autorisé · toujours pour les brouillons</span>`}</div>`;
  }
  function work() {
    const n = M.st.island === 'ready' || M.st.island === 'calm' ? 3 : M.st.progress;
    return `<div class="work">${[16, 17, 18].map((k, i) => `<span class="${i < n ? 'ok' : i === n ? 'now' : ''}">${i < n ? M.ic('check', 13) : i === n ? M.iris({ state: 'thinking', size: 18, bare: true }) : M.ic('clock', 13)}Énigme n°${k}</span>`).join('')}</div>`;
  }
  const irisMsg = (html, steps) => `<div class="msg iris">${M.iris({ size: 30, still: true, bare: true, color: 'iris' })}<div class="grow">${steps ? `<details class="steps"><summary>${M.ic('chevR', 13)}${steps}</summary><p class="faint">Lu la stratégie, les énigmes 11 à 14 et leurs échos, 6 images de la médiathèque.</p></details>` : ''}${html}</div></div>`;
  const meMsg = t => `<div class="msg me"><p>${esc(t)}</p></div>`;
  function thread() {
    const base = convId === 'c-enigmes' ? [
      meMsg('Prépare les énigmes 16 à 18, même format que la 14. Garde les solutions pour le lendemain.'),
      irisMsg('<p>Je m’en occupe. Trois énigmes tirées du chapitre 2 : le banquet, la lettre et la chapelle. Chacune garde le format de la 14 : accroche à 0,4 s, trois indices, une question.</p>', '4 étapes · stratégie, énigmes, médiathèque'),
      approval(), irisMsg(`<p>J’écris. Tu les retrouveras dans « Ton tour » dès qu’elles sont prêtes.</p>${work()}`)]
      : [irisMsg(`<p>On reprend « ${esc(D.conversations.find(c => c.id === convId).title)} ». Où en étions-nous ?</p>`)];
    return [...base, ...extra].join('');
  }
  const SUGG = {
    today: ['Qu’est-ce qui part ce soir ?', 'Décale TikTok à demain', 'Résume ma semaine'],
    piste: ['Il manque quoi cette semaine ?', 'Équilibre les projets', 'Prépare la semaine prochaine'],
    'p-editeur': ['Rends l’accroche plus mystérieuse', 'Propose un autre visuel', 'Traduis en anglais'],
  };
  const suggestions = () => SUGG[M.r.key] || (M.cur ? [`Trois idées pour ${M.cur.name}`, 'Pourquoi les vues baissent ?', 'Prépare la semaine prochaine'] : SUGG.today);

  M.drawerHTML = () => {
    const ctx = M.cur ? `<span class="chip sm line"><span class="pdot" style="--c:${M.cur.color}"></span>${esc(M.cur.name)}</span>` : '<span class="chip sm line">Tout le studio</span>';
    return `<header class="dr-head">${M.iris({ size: 34, bare: true, state: M.ISL[M.st.island].state })}<div class="grow"><b>Iris</b><small>Énigmes 16 à 18</small></div>
      <button class="btn ghost sm" data-act="open-conv">${M.ic('expand', 14)}En grand</button><button class="btn ghost icon sm" data-act="drawer" aria-label="Fermer">${M.ic('x', 15)}</button></header>
      <p class="dr-ctx">Iris voit ${ctx}<span class="faint">· ${M.r.key === 'today' ? 'Aujourd’hui' : M.r.key === 'piste' ? 'Semaine' : (M.r.page || '').replace('editeur', 'éditeur')}</span></p>
      <div class="msgs" id="dr-msgs">${thread()}</div>
      <div class="dr-sugg">${suggestions().map(s => `<button class="chip line" data-act="say" data-t="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <form class="composer" id="dr-form"><textarea rows="1" placeholder="Réponds à Iris…" aria-label="Message pour Iris"></textarea><button class="btn icon primary sm" aria-label="Envoyer">${M.ic('send', 14)}</button></form>`;
  };
  M.after.drawer = () => {
    const box = M.$('#dr-msgs');
    if (box) box.scrollTop = box.scrollHeight;
    bindComposer('#dr-form');
  };
  function bindComposer(sel) {
    const form = M.$(sel);
    if (!form) return;
    const ta = form.querySelector('textarea');
    form.addEventListener('submit', e => { e.preventDefault(); if (ta.value.trim()) M.ask(ta.value.trim()); });
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  }
  function refresh() {
    if (M.st.drawer) M.layers();
    if (M.r.key === 'conv') M.render();
  }
  M.ask = q => {
    extra.push(meMsg(q));
    extra.push(`<div class="msg iris typing">${M.iris({ size: 30, bare: true, state: 'thinking', color: 'iris' })}<p class="faint">Iris réfléchit…</p></div>`);
    refresh();
    setTimeout(() => {
      extra.pop();
      extra.push(irisMsg(`<p>D’accord. Je prépare une proposition et je la mets dans « Ton tour » : tu n’as qu’à valider.</p>`));
      refresh();
    }, 1300);
  };
  M.irisSays = q => {
    const objective = /objectif/i.test(q);
    extra.push(irisMsg(objective
      ? `<p>D’ici trois mois, qu’est-ce qui compterait le plus pour toi ?</p><div class="row" style="margin-top:10px">${['Des inscrits à la bêta', 'Des abonnés', 'Des joueurs qui en parlent'].map(s => `<button class="chip line" data-act="say" data-t="${s}">${s}</button>`).join('')}</div>`
      : `<p>${esc(q)} Je te pose les questions une par une, réponds comme tu parles.</p>`));
    refresh();
  };
  M.acts.say = el => M.ask(el.dataset.t);
  M.acts.allow = el => { M.setIsland('thinking', true); refresh(); M.toast(el.dataset.always ? 'Retenu : je n’ai plus besoin de demander pour les brouillons.' : 'Merci, j’enregistre.'); };
  M.acts.deny = () => { M.setIsland('calm', true); extra.push(irisMsg('<p>Entendu, je n’enregistre rien. Dis-moi ce que tu veux changer.</p>')); refresh(); };
  M.acts['open-conv'] = () => { M.st.drawer = false; M.go('#/discuter'); };

  // ── Page Discuter ──────────────────────────────────
  M.sides.conv = () => {
    const groups = [[null, 'Tout le studio'], ...D.projects.map(p => [p.id, p.name])];
    return `<p class="side-title">Discuter avec Iris</p><p class="side-lead">Une conversation par sujet. L’île en haut rouvre la dernière, depuis n’importe quel écran.</p>
      <button class="btn magic" style="margin:0 6px 6px" data-act="toast" data-text="Nouvelle conversation : dis-moi de quoi on parle.">${M.ic('plus', 15)}Nouvelle conversation</button>
      ${groups.map(([pid, name]) => {
        const list = D.conversations.filter(c => c.p === pid);
        if (!list.length) return '';
        const p = pid && M.proj(pid);
        return `<p class="s-label">${p ? `<span class="pdot" style="--c:${p.color};display:inline-block;margin-right:6px"></span>` : ''}${esc(name)}</p>${list.map(c => `<button class="s-item sub ${c.id === convId ? 'on' : ''}" data-act="conv" data-id="${c.id}"><span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.title)}</span>${c.live ? `<span class="blob"></span>` : `<span class="count">${c.when}</span>`}</button>`).join('')}`;
      }).join('')}`;
  };
  M.acts.conv = el => { convId = el.dataset.id; extra.length = 0; M.render(); };
  M.screens.conv = () => {
    const c = D.conversations.find(x => x.id === convId), p = c.p && M.proj(c.p);
    return `<div class="conv-page"><header class="conv-head">${M.iris({ size: 46, bare: true, color: p ? p.color : 'iris', state: M.ISL[M.st.island].state })}<div class="grow"><h1 class="h2">${esc(c.title)}</h1>
        <p class="faint">${p ? `<span class="pdot" style="--c:${p.color};display:inline-block"></span> ${esc(p.name)}` : 'Tout le studio'} · ${c.when}</p></div></header>
      <div class="msgs big" id="cv-msgs">${thread()}</div>
      <form class="composer big" id="cv-form"><button type="button" class="btn ghost icon sm" aria-label="Joindre un fichier">${M.ic('clip', 16)}</button><textarea rows="2" placeholder="Réponds à Iris… ( / pour une méthode )" aria-label="Message pour Iris"></textarea><button class="btn icon primary" aria-label="Envoyer">${M.ic('send', 15)}</button></form>
      <p class="conv-foot faint">${M.ic('shield', 13)} Iris écrit et modifie les brouillons sans demander. Le reste se règle dans <a href="#/reglages/iris">Réglages › Iris</a>.</p></div>`;
  };
  M.after.conv = () => { const b = M.$('#cv-msgs'); if (b) b.scrollTop = b.scrollHeight; bindComposer('#cv-form'); };

  // ── Nouveau projet ────────────────────────────────
  const W = M.wiz = { step: 0, name: 'Atelier Plume', kind: '', line: '', nets: [], who: 'hand', days: [1, 3, 5], time: '18:00', sources: [], color: '#ab92ff' };
  const KINDS = ['Un jeu', 'Une app ou un logiciel', 'Ma marque perso', 'Une boutique ou une activité', 'Une association ou une page'];
  const NETS = ['Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'X', 'Threads', 'Bluesky', 'Facebook', 'Pinterest', 'Newsletter'];
  const WHO = Object.fromEntries(['hand', 'review', 'auto'].map(k => [k, [D.modes[k].label, D.modes[k].help + (k === 'hand' ? ' Le plus simple pour commencer.' : '')]]));
  const SOURCES = [['folder', 'Un dossier sur ce Mac'], ['globe', 'Un site web'], ['image', 'Des photos'], ['text', 'Mes anciens posts'], ['x', 'Rien pour l’instant']];
  const COLORS = ['#ab92ff', '#ff8a3d', '#3fb6a8', '#f2648c', '#4d9cff', '#e8c547', '#7bd389'];
  const STEPS = [
    () => ['Enchantée ! Je suis Iris. Comment s’appelle ton nouveau projet ?', `<input class="wiz-input" id="wiz-name" value="${esc(W.name)}" placeholder="Le nom de ton projet" autocomplete="off">`],
    () => [`C’est quoi, ${esc(W.name)} ?`, `<div class="row">${KINDS.map(k => `<button class="wchip ${W.kind === k ? 'on' : ''}" data-act="wiz-set" data-k="kind" data-v="${k}">${k}</button>`).join('')}</div>
      <input class="wiz-input sm" id="wiz-line" value="${esc(W.line)}" placeholder="En une phrase, si tu veux : « des livres écrits par des enfants »">`],
    () => ['Où veux-tu publier ? Choisis autant de réseaux que tu veux.', `<div class="row">${NETS.map(n => `<button class="wchip ${W.nets.includes(n) ? 'on' : ''}" data-act="wiz-net" data-v="${n}">${n}</button>`).join('')}<button class="wchip ghost">${M.ic('plus', 13)}Autre</button></div>`],
    () => ['Qui appuie sur « Publier » ?', `<div class="wiz-opts">${Object.entries(WHO).map(([k, [t, d]]) => `<button class="opt card ${W.who === k ? 'on' : ''}" data-act="wiz-set" data-k="who" data-v="${k}"><i></i><span><b>${t}</b><small>${d}</small></span></button>`).join('')}</div>`],
    () => ['À quel rythme ? Je te conseille trois posts par semaine pour commencer.', `<div class="wk-strip edit">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => `<button class="${W.days.includes(i) ? 'on' : ''}" data-act="wiz-day" data-i="${i}"><b>${d}</b></button>`).join('')}<span class="field" style="width:110px;margin-left:12px">${M.ic('clock', 14)}<input value="${W.time}" aria-label="Heure"></span></div>`],
    () => [`Qu’est-ce que je peux lire pour bien parler de ${esc(W.name)} ?`, `<div class="row">${SOURCES.map(([ic, s]) => `<button class="wchip ${W.sources.includes(s) ? 'on' : ''}" data-act="wiz-src" data-v="${s}">${M.ic(ic, 14)}${s}</button>`).join('')}</div>`],
    () => ['Dernière chose : quelle couleur pour ce projet ? Je la prendrai chaque fois qu’on y travaille.', `<div class="row">${COLORS.map(c => `<button class="swatch big ${W.color === c ? 'on' : ''}" style="--c:${c}" data-act="wiz-color" data-c="${c}" aria-label="${c}"></button>`).join('')}</div>`],
  ];
  function card() {
    const row = (l, v) => `<div class="fi-row"><dt>${l}</dt><dd>${v || '<span class="faint">…</span>'}</dd></div>`;
    return `<p class="kicker">La fiche se remplit</p>
      <div class="fi-head"><span class="pav" style="--c:${W.color};width:56px;height:56px;border-radius:17px;font-size:19px">${esc((W.name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase())}</span><div><b>${esc(W.name) || 'Sans nom'}</b><small>${esc(W.kind || 'Type à préciser')}</small></div></div>
      ${W.line ? `<p class="muted" style="margin-bottom:12px">${esc(W.line)}</p>` : ''}
      <dl>${row('Réseaux', W.nets.map(n => `<span class="chip sm line">${n}</span>`).join(' '))}${row('Qui publie', W.step > 3 || W.who !== 'hand' ? WHO[W.who][0] : '')}
      ${row('Rythme', W.step > 4 ? `${W.days.length} jours · ${W.time}` : '')}${row('Iris lit', W.sources.join(', '))}</dl>`;
  }
  function constel() {
    const pts = [[6, 70], [20, 38], [34, 58], [50, 24], [64, 52], [79, 30], [94, 56]];
    const lines = pts.slice(1).map(([x, y], i) => `<line x1="${pts[i][0]}" y1="${pts[i][1]}" x2="${x}" y2="${y}" class="${i < W.step ? 'on' : ''}"/>`).join('');
    return `<svg viewBox="0 0 100 90" preserveAspectRatio="none" aria-label="Étape ${W.step + 1} sur 7">${lines}</svg>${pts.map(([x, y], i) => `<i class="${i < W.step ? 'done' : i === W.step ? 'now' : ''}" style="left:${x}%;top:${y / .9}%"></i>`).join('')}`;
  }
  M.screens.new = () => {
    if (W.step >= STEPS.length) {
      return `<div class="wiz">${M.sky(140, 9)}<div class="tri-end rise">${M.iris({ state: 'ready', size: 220, color: W.color, id: 'wiz-iris' })}
        <h1 class="h1 xl">Enchantée, ${esc(W.name)} !</h1><p class="lead">Voilà ce que je fais maintenant. Tu verras tout dans « Ton tour ».</p>
        <ol class="next-steps">${['Je te pose les cinq questions de la stratégie, en deux minutes.', 'Dépose quelques photos : je les regarde et je les décris.', 'Je t’écris trois premiers posts, à valider.'].map(s => `<li>${s}</li>`).join('')}</ol>
        <div class="row" style="justify-content:center;margin-top:24px"><button class="btn primary lg" data-act="wiz-done">Entrer dans le projet</button></div></div></div>`;
    }
    const [q, body] = STEPS[W.step]();
    return `<div class="wiz">${M.sky(140, 9)}
      <header class="tri-top"><button class="btn ghost" data-go="#/">${M.ic('x', 16)}Annuler<kbd>Échap</kbd></button><span class="faint">Nouveau projet · ${W.step + 1} sur ${STEPS.length}</span><span></span></header>
      <main class="wiz-main"><section class="wiz-left">
        <div class="wiz-who">${M.iris({ size: 150, color: W.color, id: 'wiz-iris', state: W.step === 3 ? 'waiting' : 'awake' })}<p class="bubble wiz-q">${q}</p></div>
        <div class="wiz-a">${body}</div>
        <div class="row wiz-nav"><button class="btn ghost lg" data-act="wiz-back" ${W.step ? '' : 'disabled'}>Retour</button><button class="btn primary lg" data-act="wiz-next">${W.step === STEPS.length - 1 ? 'C’est parti' : 'Continuer'}${M.ic('arrow', 16)}<kbd>↵</kbd></button></div></section>
        <aside class="wiz-card card sheen">${card()}</aside></main>
      <footer class="constel">${constel()}</footer></div>`;
  };
  M.after.new = () => {
    M.follow(M.$('#wiz-iris'));
    const name = M.$('#wiz-name'), line = M.$('#wiz-line');
    name?.focus();
    name?.addEventListener('input', () => { W.name = name.value; M.$('.wiz-card').innerHTML = card(); });
    line?.addEventListener('input', () => { W.line = line.value; M.$('.wiz-card').innerHTML = card(); });
  };
  const redraw = () => { M.render(); };
  M.acts['wiz-next'] = () => { W.step = Math.min(STEPS.length, W.step + 1); redraw(); };
  M.acts['wiz-back'] = () => { W.step = Math.max(0, W.step - 1); redraw(); };
  M.acts['wiz-set'] = el => { W[el.dataset.k] = el.dataset.v; redraw(); };
  M.acts['wiz-net'] = el => { const v = el.dataset.v; W.nets = W.nets.includes(v) ? W.nets.filter(n => n !== v) : [...W.nets, v]; redraw(); };
  M.acts['wiz-src'] = el => { const v = el.dataset.v; W.sources = W.sources.includes(v) ? W.sources.filter(n => n !== v) : [...W.sources, v]; redraw(); };
  M.acts['wiz-day'] = el => { const i = +el.dataset.i; W.days = W.days.includes(i) ? W.days.filter(d => d !== i) : [...W.days, i]; redraw(); };
  M.acts['wiz-color'] = el => {
    W.color = M.st.newColor = el.dataset.c;
    document.documentElement.style.setProperty('--accent', W.color);
    const iris = M.$('#wiz-iris');
    iris?.setAttribute('color', W.color);
    iris?.react();
    M.$$('.swatch').forEach(s => s.classList.toggle('on', s === el));
    M.$('.wiz-card').innerHTML = card();
  };
  M.acts['wiz-done'] = () => { W.step = 0; M.go('#/'); M.toast(`${W.name} est créé. Je commence par la stratégie.`); };
  M.keys.new = (e, typing) => {
    if (e.key === 'Escape') { M.go('#/'); return true; }
    if (e.key === 'Enter' && (!typing || e.target.matches('.wiz-input'))) { e.preventDefault(); W.step < STEPS.length ? M.acts['wiz-next']() : M.acts['wiz-done'](); return true; }
  };
})();
