/* Ce qu’Iris sait (l’ancienne Stratégie, en cinq questions), la Médiathèque et l’Identité. */
(() => {
  const { esc } = M;
  const METHOD = { qui: 'portrait des cibles (icp-builder)', pourquoi: 'positionnement d’April Dunford (product-marketing)', quoi: 'piliers de contenu (content-strategy)', rythme: 'calendrier éditorial (content-calendar)', objectif: 'objectif de croissance (growth-strategy)' };
  const persona = (name, tag, text) => `<div class="persona"><span class="chip ${tag === 'principale' ? 'iris' : 'line'} sm">${tag}</span><b>${name}</b><p class="muted">${text}</p></div>`;
  const pillars = list => `<div class="pillars" role="img" aria-label="${list.map(([l, v]) => `${l} ${v} %`).join(', ')}">${list.map(([l, v], i) => `<i style="flex:${v}" class="${i ? '' : 'main'}"><b>${l}</b><span class="num">${v} %</span></i>`).join('')}</div>`;
  const week = (days, time, note) => `<div class="wk-strip">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => `<span class="${days.includes(i) ? 'on' : ''}"><b>${d}</b>${days.includes(i) ? `<small class="num">${time}</small>` : ''}</span>`).join('')}</div><p class="muted" style="margin-top:10px">${note}</p>`;
  const ANSWERS = {
    qr: {
      qui: persona('Les enquêteurs du soir', 'principale', '25 à 45 ans. Jouent cinq minutes le soir. Aiment Cluedo et les escape games.') + persona('Les familles joueuses', 'secondaire', 'Résolvent l’énigme à plusieurs, souvent le week-end.'),
      pourquoi: `<p class="quote">« Le jeu d’enquête où chaque soir apporte un indice, et où la communauté démasque le coupable ensemble. »</p><div class="row">${['Une énigme en cinq minutes', 'Des suspects qui mentent vraiment', 'On joue ensemble en commentaires'].map(t => `<span class="chip line">${M.ic('check', 12)}${t}</span>`).join('')}</div>`,
      quoi: pillars([['Énigmes', 50], ['Personnages', 30], ['Coulisses', 20]]) + '<p class="muted" style="margin-top:10px">Formats : 60 % vidéo, 25 % carrousel, 15 % story.</p>',
      rythme: week([0, 1, 2, 3, 4, 5, 6], '18:00', 'Jusqu’au 25 décembre. Ensuite : mardi, jeudi et samedi à 18:00.'),
      objectif: `<p class="goal"><b>1 000 abonnés Instagram</b> au 31 janvier</p><div class="goal-bar"><i style="width:64%"></i></div><p class="muted num" style="margin-top:8px">640 aujourd’hui · à ce rythme, atteint vers le 20 janvier.</p>`,
    },
    od: {
      qui: persona('Joueurs de stratégie spatiale', 'principale', 'Aiment les univers profonds et les civilisations à découvrir.') + persona('Testeurs de la bêta', 'secondaire', 'Veulent voir la prochaine version avant tout le monde.'),
      pourquoi: '<p class="quote">« Une galaxie où chaque peuple a sa façon de mentir, et où l’on gagne en comprenant les autres. »</p>',
    },
    ta: {
      qui: persona('Développeurs indépendants', 'principale', 'Construisent seuls et cherchent des retours honnêtes, chiffres à l’appui.'),
      pourquoi: '<p class="quote">« Un développeur qui montre ses vrais chiffres, sans filtre et sans rien vendre. »</p>',
      quoi: pillars([['Chiffres bruts', 45], ['Méthodes', 35], ['Coulisses', 20]]),
      rythme: week([1, 3], '08:00', 'Mardi et jeudi, avant le travail de tes lecteurs.'),
    },
  };

  M.screens['p-savoir'] = () => {
    const p = M.cur, A = ANSWERS[p.id];
    return `<div class="wrap savoir rise">
      <header class="ph"><div><p class="kicker">${M.known(p.id)} réponses sur 5</p><h1 class="h1">Ce qu’Iris sait de ${esc(p.name)}</h1>
        <p class="lead">Iris écrit à partir de ces réponses. Corrige-les quand tu veux : tout ce qu’elle écrira ensuite en tiendra compte.</p></div></header>
      <div class="kgrid">${M.QUESTIONS.map(([id, q], i) => {
        const has = A[id];
        return `<article class="kcard card ${has ? '' : 'todo'} ${i < 2 ? 'wide' : ''}">
          <header><h2 class="kq">${q}</h2>${has ? `<span class="chip done sm">${M.ic('check', 12)}Iris le sait</span>` : `<span class="chip you sm">${M.ic('hand', 12)}À compléter</span>`}</header>
          <div class="kbody">${has || `<div class="row" style="flex-wrap:nowrap;gap:14px">${M.iris({ state: 'waiting', size: 46, color: p.color })}<p class="muted">Trois questions, deux minutes. Je te les pose une par une, tu réponds comme tu parles.</p></div>`}</div>
          <footer><span class="faint">Méthode : ${METHOD[id]}</span>${has ? `<button class="btn ghost sm" data-act="toast" data-text="Clique dans le texte pour le corriger.">Corriger</button><button class="btn ghost sm" data-act="iris-ask" data-q="Revoyons « ${q} » pour ${esc(p.name)}.">${M.ic('sparkles', 13)}Revoir avec Iris</button>`
            : `<button class="btn you sm" data-act="iris-ask" data-q="${q}">Répondre avec Iris</button>`}</footer></article>`;
      }).join('')}
        <article class="kcard card"><header><h2 class="kq">Ce qu’Iris doit savoir en plus</h2></header>
          <ul class="facts">${(p.id === 'qr' ? ['Ne jamais donner la solution avant 18:00 le lendemain.', 'Le roi s’appelle Aldric. On ne le montre jamais vivant.', 'Pas de réponse aux questions sur le prix : je les laisse à Thomas.'] : ['Pas de date de sortie tant que la version n’est pas prête.']).map(f => `<li>${M.ic('info', 14)}${esc(f)}</li>`).join('')}</ul>
          <label class="field" style="margin-top:12px">${M.ic('plus', 15)}<input placeholder="Ajouter une chose à retenir…"></label></article></div></div>`;
  };
  M.acts['iris-ask'] = el => { M.st.drawer = true; M.layers(); M.irisSays?.(el.dataset.q); };

  // ── Médiathèque ───────────────────────────────────
  let folder = 'Tout';
  let pick = 0;
  let search = '';
  M.screens['p-mediatheque'] = () => {
    const p = M.cur;
    const all = p.id === 'qr' ? D.media : D.media.slice(0, 0);
    const folders = ['Tout', ...new Set(all.map(m => m.folder))];
    const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const list = all.filter(m => (folder === 'Tout' || m.folder === folder) && (!search || norm(m.seen + m.name).includes(norm(search))));
    const sel = list[Math.min(pick, list.length - 1)];
    return `<div class="wrap wide medias rise">
      <header class="ph"><div><h1 class="h1">Médiathèque</h1><p class="lead">Iris regarde chaque image et la décrit : cherche par ce qu’elle montre.</p></div>
        <button class="btn" data-act="toast" data-text="Choisis des fichiers ou dépose-les n’importe où sur cette page.">${M.ic('upload', 15)}Importer</button></header>
      ${all.length ? `<div class="row" style="margin-bottom:18px"><div class="seg">${folders.map(f => `<button class="${folder === f ? 'on' : ''}" data-act="md-folder" data-f="${f}">${f}<span class="count">${f === 'Tout' ? all.length : all.filter(m => m.folder === f).length}</span></button>`).join('')}</div>
        <label class="field" style="margin-left:auto;width:300px">${M.ic('search', 15)}<input id="md-q" placeholder="Chercher « couronne », « portrait »…" value="${esc(search)}"></label></div>
      <div class="md-layout"><div class="md-grid">${list.map((m, i) => `<button class="md-card ${m === sel ? 'on' : ''}" data-act="md-pick" data-i="${i}"><img src="${m.src}" alt="${esc(m.name)}"><span class="md-cap"><b>${esc(m.name)}</b>${m.used ? `<small>dans ${m.used} post${m.used > 1 ? 's' : ''}</small>` : ''}</span></button>`).join('')}</div>
        ${sel ? `<aside class="md-panel card"><img src="${sel.src}" alt=""><div class="pad"><h2 class="h2">${esc(sel.name)}</h2>
          <div class="md-seen">${M.iris({ size: 26, still: true, bare: true })}<p><span class="faint">Ce qu’Iris voit :</span> ${esc(sel.seen)}.</p></div>
          <div class="row" style="margin:12px 0">${sel.seen.split(/,| /).filter(w => w.length > 4).slice(0, 4).map(w => `<span class="chip line sm">${esc(w)}</span>`).join('')}</div>
          <p class="faint" style="font-size:12.5px">${sel.used ? `Utilisée dans ${sel.used} post${sel.used > 1 ? 's' : ''}` : 'Pas encore utilisée'} · dossier ${esc(sel.folder)}</p>
          <div class="row" style="margin-top:16px"><button class="btn magic sm" data-go="#/p/${p.id}/creer">${M.ic('sparkles', 13)}Créer un post avec</button><button class="btn ghost sm">Renommer</button></div></div></aside>` : ''}</div>`
      : `<div class="drop card">${M.iris({ state: 'waiting', size: 90, color: p.color })}<h2 class="h2">Montre-moi à quoi ressemble ${esc(p.name)}</h2><p class="muted">Dépose des captures, des photos ou un dossier entier. Je regarde chaque image et je m’en sers pour écrire.</p><button class="btn primary" data-act="toast" data-text="Choisis des fichiers ou dépose-les ici.">${M.ic('upload', 15)}Choisir des fichiers</button></div>`}
    </div>`;
  };
  M.after['p-mediatheque'] = () => {
    const q = M.$('#md-q');
    q?.addEventListener('input', () => { search = q.value; pick = 0; M.render(); const n = M.$('#md-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
  };
  M.acts['md-folder'] = el => { folder = el.dataset.f; pick = 0; M.render(); };
  M.acts['md-pick'] = el => { pick = +el.dataset.i; M.render(); };

  // ── Identité ──────────────────────────────────────
  const BRAND = {
    qr: { colors: [['#1b1230', 'Fond'], ['#f4e3b5', 'Titres'], ['#8b6cff', 'Accent'], ['#efeaf8', 'Texte']], title: 'Georgia, serif', say: ['indice', 'suspect', 'ce soir', 'qui ment ?'], avoid: ['gratuit !', 'meilleur jeu', 'cliquez ici'], before: 'Nouveau post ! Venez jouer à notre jeu, il est super.', after: 'Trois témoins, une seule vérité. Lequel ment ?', slide: 'q-avent-temoignages.jpg', tone: [22, 70] },
    od: { colors: [['#0d1b2a', 'Fond'], ['#ffb37a', 'Titres'], ['#ff8a3d', 'Accent'], ['#e8eef6', 'Texte']], title: 'Geist, sans-serif', say: ['civilisation', 'galaxy', 'next version'], avoid: ['revolutionary', 'AAA'], before: 'Check out our awesome new game update!', after: 'Same galaxy. New engine. Who do you trust first?', slide: 'o-vorn.jpg', tone: [45, 40] },
    ta: { colors: [['#ffffff', 'Fond'], ['#0f2f2c', 'Titres'], ['#3fb6a8', 'Accent'], ['#33404a', 'Texte']], title: 'Geist, sans-serif', say: ['chiffres bruts', 'sans filtre', 'ce que j’ai appris'], avoid: ['game changer', 'incroyable'], before: 'Super fier de vous présenter mon nouvel outil !', after: '21 posts, 0 écrit par moi. Les chiffres bruts.', slide: null, tone: [80, 55] },
  };
  const slider = (left, right, v) => `<div class="tone"><span>${left}</span><div class="tone-track"><i style="left:${v}%"></i></div><span>${right}</span></div>`;
  M.screens['p-identite'] = () => {
    const p = M.cur, b = BRAND[p.id];
    return `<div class="wrap identite rise">
      <header class="ph"><div><h1 class="h1">Identité</h1><p class="lead">Ce qui fait qu’un post de ${esc(p.name)} se reconnaît au premier coup d’œil. Iris s’y tient pour chaque format.</p></div></header>
      <div class="id-layout"><div class="id-main">
        <section class="card pad"><h2 class="h2">Couleurs</h2><div class="swatches">${b.colors.map(([c, l]) => `<div class="sw"><i style="background:${c}"></i><b>${l}</b><small class="num">${c}</small></div>`).join('')}</div></section>
        <section class="card pad"><h2 class="h2">Écriture</h2><div class="fonts"><div><span style="font-family:${b.title};font-size:34px">Aa</span><small>Titres</small></div><div><span style="font-size:34px">Aa</span><small>Texte · Geist</small></div></div></section>
        <section class="card pad"><h2 class="h2">Ton</h2>${slider('Mystérieux', 'Direct', b.tone[0])}${slider('Sérieux', 'Complice', b.tone[1])}
          <p class="muted" style="margin-top:12px">${p.id === 'od' ? 'Vouvoiement en anglais : « you ».' : 'Tutoiement.'}</p></section>
        <section class="card pad"><h2 class="h2">Mots</h2><p class="faint" style="margin:10px 0 6px">À dire</p><div class="row">${b.say.map(w => `<span class="chip done sm">${esc(w)}</span>`).join('')}</div>
          <p class="faint" style="margin:14px 0 6px">À éviter</p><div class="row">${b.avoid.map(w => `<span class="chip fail sm">${esc(w)}</span>`).join('')}</div></section>
        <section class="card pad"><h2 class="h2">Avant, après</h2><div class="ba"><div><span class="chip line sm">Sans identité</span><p>« ${esc(b.before)} »</p></div><div><span class="chip iris sm"><span class="blob"></span>Avec</span><p>« ${esc(b.after)} »</p></div></div></section>
      </div>
      <aside class="id-prev card sheen"><p class="kicker">Aperçu en direct</p>
        <div class="id-slide" style="--sb:${b.colors[0][0]};background:${b.colors[0][0]};color:${b.colors[3][0]}">${b.slide ? `<img src="${D.img(b.slide)}" alt="">` : ''}
          <p style="font-family:${b.title};color:${b.colors[1][0]}">${esc(b.after)}</p><span style="background:${b.colors[2][0]}"></span></div>
        <div class="seg" style="margin-top:14px">${['Carrousel', 'Vidéo', 'Story', 'Texte'].map((f, i) => `<button class="${i ? '' : 'on'}" data-act="cr-fmt">${f}</button>`).join('')}</div></aside></div></div>`;
  };
})();
