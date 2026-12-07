/*
 * Pages d'un projet dans la maquette : Contenus (le tableau de l'idée à la publication), Créer un contenu,
 * Stratégie (un onglet par méthode), Identité (Visuel · Voix), et les pages qui gardent leur forme.
 */
const C = (function () {
  // ---------------------------------------------------------------- Contenus
  function card(c) {
    const st = S.done[c.id] === 'ok' ? 'programme' : c.step;
    const foot =
      st === 'publie'
        ? `<span class="hint">${ic('eye', 12)} ${esc(c.views)}</span>`
        : st === 'programme' || st === 'valider'
          ? `<span class="mono hint">${esc(c.when ?? '')}</span>${X.how(c).replace('à publier depuis ton téléphone', 'à la main')}`
          : `<span class="hint">${esc(c.meta ?? '')}</span>`;
    return `<button class="kc" data-go="${X.open(c)}">
      <div class="r">${X.thumb(c)}<div class="tt">${esc(c.title)}</div></div>
      <div class="m">${X.fmt(c.f)}${X.nets(c.nets)}</div><div class="m">${foot}</div></button>`;
  }

  function idea(i) {
    return `<div class="kc idea"><div class="m">${X.fmt(i.f)} · ${esc(i.net)}${i.kept ? ` · <span title="Retenue pour le calendrier">${ic('star', 11)}</span>` : ''}</div>
      <div class="tt">${esc(i.title)}</div><div class="m">${esc(i.pillar)}<button class="link" data-go="#/p/${i.p}/editeur/${i.f}">${ic('sparkles', 12)} Créer</button></div></div>`;
  }

  function contenus(p) {
    const keep = (x) => S.filter === 'tous' || x.f === S.filter;
    const mine = D.contents.filter((c) => c.p === p.id && keep(c));
    const ideas = D.ideas.filter((i) => i.p === p.id && keep(i));
    const all = D.contents.filter((c) => c.p === p.id);
    const count = (f) => all.filter((c) => f === 'tous' || c.f === f).length + D.ideas.filter((i) => i.p === p.id && (f === 'tous' || i.f === f)).length;
    const chips = [['tous', 'Tous'], ...Object.entries(D.formats).map(([id, f]) => [id, f.plural])]
      .map(([id, label]) => `<button class="chip ${S.filter === id ? 'on' : ''}" data-act="filter" data-f="${id}">${id === 'tous' ? '' : ic(D.formats[id].icon, 12)}${label} <span class="mono">${count(id)}</span></button>`)
      .join('');
    const inStep = (id) => mine.filter((c) => (S.done[c.id] === 'ok' ? 'programme' : c.step) === id && S.done[c.id] !== 'gone');
    const cols = D.steps.map((s) => {
      let items = s.id === 'idee' ? ideas.map(idea).join('') : inStep(s.id).map(card).join('');
      if (s.id === 'idee') items += `<button class="btn sm quiet">${ic('sparkles', 13)} D’autres idées avec Claude</button>`;
      if (s.id === 'programme' && p.id === 'qr' && keep({ f: 'video' })) {
        items += `<div class="kc queue"><div class="tt">${ic('list', 13)} File d’attente · 32 vidéos</div>
          <div class="hint">Prêtes, sans date : elles prennent les prochains créneaux libres, jusqu’au 10 janvier.</div>
          <button class="btn sm go">Voir la file</button></div>`;
      }
      if (s.id === 'publie') items += `<button class="btn sm quiet" data-go="#/p/${p.id}/bilan">${ic('chart', 13)} Tout le bilan</button>`;
      const n = s.id === 'idee' ? ideas.length : inStep(s.id).length + (s.id === 'programme' && p.id === 'qr' && keep({ f: 'video' }) ? 32 : 0);
      return `<div class="col st-${s.id}"><div class="col-head"><div class="bar"></div><div class="row">${esc(s.label)} <span class="c">${n}</span></div><p>${esc(s.help)}</p></div>${items}</div>`;
    }).join('');
    return `<div class="ph"><div><div class="eyebrow">${esc(p.name)}</div><h1>Contenus</h1>
        <p class="lead">Chaque contenu avance de gauche à droite, quel que soit son format : Claude prépare, tu valides, il part.</p></div>
        <button class="btn primary" data-go="#/p/${p.id}/creer">${ic('plus', 15)} Créer un contenu</button></div>
      <div class="filters">${chips}<span class="sp"></span>
        <select class="btn"><option>Tous les réseaux</option><option>TikTok</option><option>Instagram</option><option>YouTube</option><option>LinkedIn</option></select>
        <span class="btn" style="width:220px;color:var(--fg-subtle)">${ic('search', 14)} Chercher</span></div>
      <div class="board">${cols}</div>`;
  }

  // ---------------------------------------------------------------- Créer un contenu
  function creer(p) {
    const advised = p.id === 'ta' ? ['texte', 'carrousel'] : ['video', 'story'];
    const about = {
      video: 'Courte et verticale (Reels, TikTok, Shorts) : faire découvrir, faire réagir.',
      carrousel: 'Plusieurs diapositives qu’on fait glisser : expliquer, lister, raconter.',
      story: '1 à 7 écrans qui disparaissent en 24 h, avec un sondage ou une question.',
      image: 'Une image et sa légende : une annonce, une capture forte, une citation.',
      texte: 'Un avis, une histoire, une leçon (LinkedIn, X, Threads, Bluesky).',
    };
    const formats = Object.entries(D.formats).map(([id, f]) => `<button class="kc" data-go="#/p/${p.id}/editeur/${id}">
        <div class="r"><span class="thumb" style="width:38px;height:38px">${ic(f.icon, 18)}</span><div><div class="tt">${f.label} ${advised.includes(id) ? '<span class="stchip st-publie">conseillé</span>' : ''}</div>
        <div class="hint">${about[id]}</div></div></div></button>`).join('');
    const ideas = D.ideas.filter((i) => i.p === p.id).slice(0, 3).map((i) => `<button class="kc idea" data-go="#/p/${i.p}/editeur/${i.f}"><div class="m">${X.fmt(i.f)} · ${esc(i.pillar)}</div><div class="tt">${esc(i.title)}</div></button>`).join('');
    return `<div class="two" style="grid-template-columns:minmax(0,1fr) 360px;height:100%">
      <div style="display:flex;flex-direction:column;gap:14px;min-height:560px">
        <div><div class="eyebrow">${esc(p.name)} · Contenus</div><h1>Créer un contenu</h1>
        <p class="lead">Dis à Claude ce que tu veux publier, ou choisis un format à droite. Le contenu s’ouvre dans l’éditeur, et la conversation l’y suit.</p></div>
        <div style="display:flex;flex-wrap:wrap;gap:8px">${['Qu’est-ce que je publie cette semaine, d’après la stratégie ?', 'J’ai une nouveauté à annoncer : quel format, sur quel réseau ?', 'Propose-moi un contenu qui fait réagir la communauté'].map((s) => `<button class="chip" style="height:auto;padding:8px 12px">${esc(s)}</button>`).join('')}</div>
        <span style="flex:1"></span>${E.composer()}</div>
      <aside style="display:flex;flex-direction:column;gap:8px"><h2>Choisis un format</h2>
        <p class="hint" style="margin:0">« Conseillé » vient de la stratégie de contenu.</p>${formats}
        <h2 style="margin-top:14px">Ou pars d’une idée</h2>${ideas}
        <button class="btn sm quiet" data-go="#/p/${p.id}/contenus">Toutes les idées</button></aside></div>`;
  }

  // ---------------------------------------------------------------- Stratégie
  const METHODS = [
    ['positionnement', 'Positionnement', 'product-marketing', 'Qui doit te lire, ce que tu leur apportes, ce que tu ne dis jamais.'],
    ['contenu', 'Contenu', 'content-strategy', 'Objectif, piliers, mix de formats, fréquence par réseau.'],
    ['calendrier', 'Calendrier', 'content-calendar', 'Jours thématiques, dates clés, cadence ; il remplit la colonne Idées.'],
    ['lancement', 'Lancement', 'launch-strategy', 'Les semaines avant et après une sortie, réseau par réseau.'],
    ['croissance', 'Croissance', 'growth-strategy', 'La métrique qui compte, les boucles, les expériences.'],
  ];

  function strategie(p) {
    const built = (i) => i < p.strategy;
    const tabs = METHODS.map(([id, label], i) => `<button class="tab ${S.stratTab === id ? 'on' : ''}" data-act="strat" data-t="${id}">${built(i) ? `<span class="okc">${ic('check', 13)}</span>` : ic('clock', 13)}${label}</button>`).join('');
    const i = METHODS.findIndex(([id]) => id === S.stratTab);
    const [, label, skill, about] = METHODS[i];
    const head = `<div class="ph" style="margin-bottom:0"><div><p class="lead" style="margin:0">${esc(about)}</p>
        <div class="hint mono" style="margin-top:6px">méthode OpenClaudia : ${skill}${built(i) ? ' · mise à jour le 29 nov.' : ' · pas encore construite'}</div></div>
        <button class="btn ${built(i) ? '' : 'primary'}">${ic('sparkles', 14)} ${built(i) ? 'Mettre à jour avec Claude' : `Construire avec Claude`}</button></div>`;
    let body = '';
    if (!built(i)) body = `<div class="card sketch" style="margin-top:18px">Claude pose quelques questions, lit les sources du projet, puis écrit le ${esc(label.toLowerCase())} ici.</div>`;
    else if (S.stratTab === 'contenu') {
      const pillars = [['Énigmes', 25], ['Apprendre à démasquer', 30], ['Défis du détective', 15], ['Le jeu', 20], ['Histoire du jeu', 10]];
      const mix = [['TikTok', '3', 'Vidéo', '19h-21h en semaine'], ['Instagram', '3 + 2 stories', 'Vidéo, story, carrousel', '19h-21h en semaine'], ['YouTube', '3', 'Vidéo (Shorts)', '18h-21h en semaine']];
      body = `<div class="card sketch" style="margin-top:18px"><div class="eyebrow">Objectif</div>
          <div style="font-size:17px;font-weight:600;margin-top:4px">Faire télécharger le jeu aux amateurs de casse-tête francophones, et les faire revenir chaque jour au défi du jour</div></div>
        <section class="block"><h2>Formats et fréquence par réseau</h2><table class="mix card"><tr><th>Réseau</th><th>Par semaine</th><th>Formats conseillés</th><th>Meilleurs moments</th></tr>
          ${mix.map((r) => `<tr>${r.map((x, j) => `<td${j ? '' : ' style="font-weight:600"'}>${esc(x)}</td>`).join('')}</tr>`).join('')}</table>
          <p class="hint">Ces formats sont ceux marqués « conseillé » dans Créer un contenu.</p></section>
        <section class="block"><h2>Piliers</h2>${pillars.map(([n, v]) => `<div class="pillar"><span>${n}</span><span class="pbar"><i style="width:${v * 2.5}%"></i></span><span class="mono hint">${v} %</span></div>`).join('')}</section>`;
    } else body = N.inline('strategie-' + S.stratTab);
    return `<div class="eyebrow">${esc(p.name)}</div><h1>Stratégie</h1>
      <div class="tabs">${tabs}</div>${head}${body}`;
  }

  // ---------------------------------------------------------------- pages qui gardent leur forme
  function identite(p) {
    const tabs = [['visuel', 'Visuel'], ['voix', 'Voix']].map(([id, l]) => `<button class="tab ${S.idTab === id ? 'on' : ''}" data-act="idtab" data-t="${id}">${id === 'voix' ? ic('mic', 13) : ic('palette', 13)}${l}</button>`).join('');
    const body = S.idTab === 'voix'
      ? `<div class="card sketch"><strong>Voix off</strong><p class="hint">La voix du projet pour les vidéos (VoiceStudio, sur ce Mac). Pas encore de voix choisie.</p><button class="btn sm">${ic('mic', 13)} Choisir une voix</button></div>`
      : `<div class="card sketch" style="display:flex;gap:18px;align-items:center"><div style="display:flex;gap:8px">${['#1b1433', '#f6e7c8', '#e3a92b', '#c0182b', '#8b6cff'].map((c) => `<span style="width:40px;height:40px;border-radius:10px;background:${c};border:1px solid var(--border-default)"></span>`).join('')}</div>
          <div><strong>Couleurs, polices, logo</strong><p class="hint" style="margin:4px 0 0">Ce que les carrousels, stories, images et vidéos reprennent.</p></div></div>`;
    return `<div class="eyebrow">${esc(p.name)}</div><h1>Identité</h1><div class="tabs">${tabs}</div>${body}${N.inline('identite')}`;
  }

  function mediatheque(p) {
    const imgs = ['q-avent-dessus.jpg', 'q-avent-suspects.jpg', 'q-avent-temoignages.jpg', 'q-avent-solution.jpg', 'q-campagne.jpg', 'q-jeu.jpg'];
    return `<div class="ph"><div><div class="eyebrow">${esc(p.name)}</div><h1>Médiathèque</h1>
      <p class="lead">137 visuels utilisables sur 139. C’est la même que l’onglet Médiathèque de chaque éditeur.</p></div><button class="btn">${ic('plus', 14)} Ajouter des fichiers</button></div>
      <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:10px">${(p.id === 'qr' ? imgs : []).map((i) => `<span class="card" style="aspect-ratio:4/5;background:url('${D.img(i)}') center/cover"></span>`).join('')}</div>
      ${N.inline('mediatheque')}`;
  }

  const simple = (p, key, title) => `<div class="eyebrow">${esc(p.name)}</div><h1>${title}</h1>${N.inline(key)}`;

  return {
    page(p, page) {
      if (page === 'contenus') return contenus(p);
      if (page === 'creer') return creer(p);
      if (page === 'strategie') return strategie(p);
      if (page === 'identite') return identite(p);
      if (page === 'mediatheque') return mediatheque(p);
      if (page === 'bilan') return simple(p, 'bilan', 'Bilan');
      if (page === 'reglages') return simple(p, 'reglages-projet', 'Réglages du projet');
      return '';
    },
  };
})();
