/* Créer avec Iris (une question, trois pistes) et l’éditeur unique (aperçu, remarques épinglées, publication). */
(() => {
  const { esc } = M;
  const PISTES = {
    qr: { hint: 'une énigme sur le banquet, annoncer la version Android, un carrousel des suspects…', list: [
      { f: 'carousel', title: 'Les 4 suspects du banquet', hook: 'Quatre invités. Un verre empoisonné.', media: ['q-avent-suspects.jpg', 'q-avent-temoignages.jpg', 'q-avent-dessus.jpg', 'q-trone.jpg'], nets: ['ig'], why: 'Tes carrousels de suspects sont enregistrés deux fois plus que la moyenne.' },
      { f: 'video', title: 'Qui a versé le poison ?', hook: '15 secondes pour trouver le coupable', media: ['q-avent-dessus.jpg'], nets: ['ig', 'tt', 'yt'], why: 'Le format des énigmes de l’Avent, ta meilleure série en ce moment.' },
      { f: 'image', title: 'Le menu du banquet', hook: 'Un indice se cache dans ce menu.', media: ['q-campagne.jpg'], nets: ['ig'], why: 'Rapide à faire, et ça fait commenter.' }] },
    od: { hint: 'les coulisses de la prochaine version, un peuple de la galaxie…', list: [
      { f: 'carousel', title: 'How the Mareth were born', hook: 'From a pencil sketch to a civilisation.', media: ['o-mareth.jpg', 'o-elarans.jpg', 'o-vorn.jpg'], nets: ['ig'], why: 'Le pilier « Coulisses » n’a rien publié depuis deux semaines.' },
      { f: 'video', title: 'Next version in 20 seconds', hook: 'Same galaxy. New engine.', media: ['o-vorn.jpg'], nets: ['yt'], why: 'YouTube aime les aperçus courts de la prochaine version.' },
      { f: 'image', title: 'Pick your people', hook: 'Elarans, Mareth or Vorn?', media: ['o-elarans.jpg'], nets: ['ig'], why: 'Une question simple fait parler la communauté de la bêta.' }] },
    ta: { hint: 'un retour d’expérience chiffré, une leçon de la semaine…', list: [
      { f: 'text', title: 'Le coût réel d’un outil fait maison', hook: 'J’ai calculé ce que m’a coûté mon outil. Les chiffres bruts.', nets: ['li'], why: 'Tes posts « chiffres bruts » font trois fois plus de commentaires.' },
      { f: 'carousel', title: '5 erreurs de mes premiers posts', hook: 'Cinq erreurs, cinq captures.', media: ['q-jeu.jpg', 'q-trone.jpg'], nets: ['li'], why: 'Un carrousel PDF par mois garde ton fil varié.' },
      { f: 'text', title: 'Ce que je ne délègue jamais', hook: 'J’automatise tout. Sauf trois choses.', nets: ['li'], why: 'Une opinion nette, sans placer de produit.' }] },
  };
  let made = 0;

  M.screens['p-creer'] = () => {
    const p = M.cur, P = PISTES[p.id];
    const ideas = D.posts.filter(x => x.p === p.id && x.stage === 'idea');
    return `<div class="wrap create rise">
      <div class="cr-hero">${M.iris({ size: 124, color: p.color, id: 'cr-iris' })}<h1 class="h1 xl">Qu’est-ce qu’on raconte ?</h1>
        <p class="lead">Dis-le avec tes mots. Je choisis le format et les réseaux, ou impose-les.</p></div>
      <form class="cr-box card sheen" id="cr-form">
        <textarea name="q" rows="3" placeholder="Par exemple : ${esc(P.hint)}"></textarea>
        <div class="cr-opts"><div class="seg">${['Iris choisit', 'Vidéo', 'Carrousel', 'Image', 'Story', 'Texte'].map((l, i) => `<button type="button" class="${i ? '' : 'on'}" data-act="cr-fmt">${l}</button>`).join('')}</div>
          <div class="row cr-nets">${p.nets.map(n => `<button type="button" class="net big on" data-act="cr-net"><i></i>${D.netAbbr[n.n]}</button>`).join('')}</div>
          <button class="btn primary">Proposer 3 pistes${M.ic('arrow', 15)}</button></div>
      </form>
      <div id="cr-out"><section class="sec"><div class="sec-head"><h2 class="h2">Ou pars d’une idée de la réserve</h2><p>Iris les a tirées de la stratégie et des échos.</p></div>
        <div class="cr-ideas">${ideas.map(x => `<button class="card cr-idea" data-act="cr-idea" data-t="${esc(x.title)}"><span class="bc-f">${M.ic(D.formats[x.f].icon, 13)}${D.formats[x.f].label}</span><b>${esc(x.title)}</b><small>${esc(x.why)}</small></button>`).join('') || '<p class="empty">La réserve est vide. Demande-moi trois idées.</p>'}</div></section></div>
    </div>`;
  };
  M.after['p-creer'] = () => {
    M.follow(M.$('#cr-iris'));
    M.$('#cr-form').addEventListener('submit', e => { e.preventDefault(); propose(); });
    M.$('#cr-form textarea').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); propose(); } });
  };
  M.acts['cr-fmt'] = el => { M.$$('button', el.parentNode).forEach(b => b.classList.toggle('on', b === el)); };
  M.acts['cr-net'] = el => el.classList.toggle('on');
  M.acts['cr-idea'] = el => { M.$('#cr-form textarea').value = el.dataset.t; propose(); };

  function propose() {
    const p = M.cur, iris = M.$('#cr-iris'), out = M.$('#cr-out');
    iris.setAttribute('state', 'thinking');
    out.innerHTML = `<section class="sec"><div class="sec-head"><h2 class="h2">J’écris trois pistes…</h2></div><div class="pistes">${[0, 1, 2].map(() => '<div class="piste-card shimmer" style="height:380px"></div>').join('')}</div></section>`;
    setTimeout(() => {
      iris.setAttribute('state', 'ready');
      out.innerHTML = `<section class="sec rise"><div class="sec-head"><h2 class="h2">Trois pistes</h2><p>Choisis-en une : elle s’ouvre dans l’éditeur, prête à relire.</p>
        <button class="btn ghost sm more" data-act="cr-again">${M.ic('refresh', 14)}Trois autres</button></div>
        <div class="pistes">${PISTES[p.id].list.map((x, i) => `<article class="piste-card card">
          <div class="pk-vis ${x.f === 'video' ? 'v' : x.f === 'text' ? 't' : 'p'}" ${x.media ? `style="background-image:url('${D.img(x.media[0])}')"` : ''}><p>${esc(x.hook)}</p><span class="chip sm">${M.ic(D.formats[x.f].icon, 12)}${D.formats[x.f].label}</span></div>
          <div class="pk-txt"><b>${esc(x.title)}</b><p class="faint">${esc(x.why)}</p>
          <div class="row" style="justify-content:space-between">${M.nets({ p: p.id, nets: x.nets })}<button class="btn sm primary" data-act="cr-pick" data-i="${i}">Choisir</button></div></div></article>`).join('')}</div></section>`;
    }, 1500);
  }
  M.acts['cr-again'] = () => propose();
  M.acts['cr-pick'] = el => {
    const p = M.cur, x = PISTES[p.id].list[+el.dataset.i];
    const id = `n${++made}`;
    D.posts.push({ id, p: p.id, title: x.title, f: x.f, nets: x.nets, at: '2026-12-20T18:00', stage: 'review', media: x.media,
      slides: x.f === 'carousel' ? [x.hook, 'Indice n°1 : regarde les mains.', 'Indice n°2 : qui ne boit pas ?', 'À toi : qui a versé le poison ?'] : null,
      body: x.f === 'text' ? `${x.hook}\n\nVoici ce que j’ai appris, sans filtre.\n→ …\n\nEt vous ?` : null, caption: x.hook, note: x.why });
    M.go(`#/p/${p.id}/editeur/${id}`);
  };

  // ── Éditeur ───────────────────────────────────────
  let slide = 0;
  let tab = 'contenu';
  const pin = (x, y, text, act, side = 'r') => `<div class="pin ${side}" style="left:${x}%;top:${y}%"><i></i><div class="pin-b">${M.iris({ size: 22, still: true, bare: true })}<span>${text}</span>${act ? `<button class="btn sm" data-act="pin" data-t="${esc(act)}">${act}</button>` : ''}</div></div>`;

  function stage(x, p) {
    if (x.f === 'text') {
      return `<div class="li-prev card big"><header>${M.pav(p, 46)}<div><b>${esc(p.name)}</b><small>Fondateur d’Ailleaume Labs · ${M.when(x.at)}</small></div></header>
        <p class="li-body">${esc(x.body || x.title).replace(/\n/g, '<br>')}</p><footer>${['J’aime', 'Commenter', 'Republier', 'Envoyer'].map(s => `<span>${s}</span>`).join('')}</footer>
        ${pin(102, 9, 'Accroche en 2 lignes : visible en entier avant « voir plus ».')}${pin(102, 62, 'Un quatrième chiffre ? Tes posts avec 4 chiffres ou plus font deux fois plus de commentaires.', 'Ajouter')}</div>`;
    }
    if (x.f === 'video') {
      return `<div class="vid-wrap"><div class="tt-prev big" style="background-image:url('${D.img(x.media?.[0] || 'q-jeu.jpg')}')"><div class="tt-ov"><p class="tt-hook">Trois témoins.<br>Un seul ment.</p><p class="tt-cap"><b>@quiatueleroi</b><br>${esc(x.caption || x.title)}</p><p class="tt-song">${M.ic('music', 12)}${esc(x.song || 'Musique à choisir')}</p></div>
        ${pin(100, 22, 'L’accroche apparaît à 0,4 s.')}${pin(100, 70, 'La vidéo fait 15 s : YouTube décroche après 18 s.')}</div>
        <div class="scenes">${['Accroche', 'Témoin 1', 'Témoin 2', 'Témoin 3', 'Question'].map((s, i) => `<button class="scene ${i === 0 ? 'on' : ''}"><span class="num">${i * 3}s</span>${s}</button>`).join('')}</div></div>`;
    }
    const slides = x.slides || [x.title];
    const media = x.media || [];
    return `<div class="ig-prev big"><header>${M.pav(p, 28)}<b>${p.id === 'od' ? 'ailleaumelabs' : 'quiatueleroi'}</b></header>
      <div class="ig-slide static" style="background-image:url('${D.img(media[Math.min(slide, media.length - 1)] || 'q-trone.jpg')}')"><p>${esc(slides[slide] || '')}</p><span class="ig-n">${slide + 1}/${slides.length}</span></div>
      <div class="ig-dots">${slides.map((_, k) => `<i class="${k === slide ? 'on' : ''}"></i>`).join('')}</div>
      <p class="ig-cap"><b>${p.id === 'od' ? 'ailleaumelabs' : 'quiatueleroi'}</b> ${esc(x.caption || '')}</p>
      ${pin(100, 30, slide ? 'Texte court, lisible sur téléphone.' : 'Six mots : lisible en un coup d’œil.')}${pin(100, 84, 'Finir par une question pour faire commenter ?', 'Oui, ajoute-la')}</div>`;
  }

  function panel(x, p) {
    const tabs = `<div class="seg ed-tabs">${[['contenu', 'Contenu'], ['publication', 'Publication'], ['medias', 'Médias']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="ed-tab" data-k="${k}">${l}</button>`).join('')}</div>`;
    if (tab === 'publication') {
      return `${tabs}<div class="ed-sec"><h3 class="h3">Quand</h3><button class="card when-card">${M.ic('calendar', 16)}<span class="grow"><b>${M.when(x.at)}</b><small>Proposé par le rythme du projet</small></span>${M.ic('chevD', 15)}</button></div>
        <div class="ed-sec"><h3 class="h3">Où et qui publie</h3>${(x.nets || []).map(n => {
          const m = M.modeOf(p, n);
          return `<div class="pub-row"><span class="net big ${m.who === 'you' ? 'you' : ''}"><i></i>${D.netAbbr[n]}</span><span class="grow"><b>${D.netName[n]}</b><small>${m.help}</small></span><span class="chip ${m.who} sm">${m.who === 'iris' ? '<span class="blob"></span>' : M.ic('hand', 12)}${m.short}</span></div>`;
        }).join('')}<p class="faint" style="font-size:12.5px;margin-top:8px">Le mode se change par réseau dans Réglages du projet.</p></div>
        ${x.f === 'video' ? `<div class="ed-sec"><h3 class="h3">Son</h3><div class="pub-row">${M.ic('music', 16)}<span class="grow"><b>${esc(x.song || 'Nocturne pour clavecin')}</b><small>Créé sur ton Mac · libre de droits</small></span><button class="btn sm">Écouter</button></div></div>` : ''}`;
    }
    if (tab === 'medias') {
      return `${tabs}<div class="ed-sec"><h3 class="h3">Remplacer l’image ${x.f === 'carousel' ? `de la diapositive ${slide + 1}` : ''}</h3><div class="ed-media">${D.media.slice(0, 8).map(m => `<button class="thumb sq" data-act="pin" data-t="Image remplacée"><img src="${m.src}" alt="${esc(m.name)}"></button>`).join('')}</div>
        <button class="btn magic" style="width:100%;margin-top:12px" data-act="pin" data-t="Je dessine une image dans ton identité">${M.ic('wand', 15)}Dessiner une image avec Iris</button></div>`;
    }
    if (x.f === 'text') {
      const n = (x.body || '').length;
      return `${tabs}<div class="ed-sec"><h3 class="h3">Texte</h3><textarea class="ed-text" rows="14">${esc(x.body || '')}</textarea><p class="faint num" style="font-size:12px">${n} caractères · LinkedIn coupe à 210 avant « voir plus »</p></div>`;
    }
    if (x.f === 'video') {
      return `${tabs}<div class="ed-sec"><h3 class="h3">Scènes</h3>${['Trois témoins. Un seul ment.', 'Le garde : « J’étais à la porte. »', 'La cuisinière : « Je n’ai rien vu. »', 'Le page : « Le roi dormait déjà. »', 'Qui ment ? Réponds avant demain 18 h.'].map((s, i) => `<label class="scene-row"><span class="num faint">${i * 3}s</span><input value="${esc(s)}"></label>`).join('')}</div>
        <div class="ed-sec"><h3 class="h3">Légende</h3><textarea class="ed-text" rows="3">${esc(x.caption || '')}</textarea></div>`;
    }
    const slides = x.slides || [x.title];
    return `${tabs}<div class="ed-sec"><h3 class="h3">Diapositive ${slide + 1} sur ${slides.length}</h3><textarea class="ed-text" rows="3" data-act-input="slide">${esc(slides[slide])}</textarea></div>
      <div class="ed-sec"><h3 class="h3">Légende</h3><textarea class="ed-text" rows="5">${esc(x.caption || '')}</textarea></div>`;
  }

  M.screens['p-editeur'] = r => {
    const p = M.cur, x = M.post(r.item) || M.post('e14');
    if (M.lastEdit !== x.id) { slide = 0; tab = 'contenu'; M.lastEdit = x.id; }
    const t = M.turn(x);
    const primary = x.stage === 'review' ? `<button class="btn primary" data-act="ed-ok">${M.ic('check', 15)}Valider · ${M.when(x.at)}</button>`
      : x.stage === 'published' ? `<button class="btn" data-go="#/p/${p.id}/echos">${M.ic('wave', 15)}Voir les échos</button>`
      : x.stage === 'writing' ? `<button class="btn" disabled>${M.iris({ state: 'thinking', size: 20, bare: true })}Iris écrit…</button>`
      : `<span class="chip ${t.who}">${M.ic('check', 13)}Validé · ${M.when(x.at)}</span><button class="btn ghost sm" data-act="pin" data-t="Remis en brouillon : il ne partira pas.">Retirer</button>`;
    return `<div class="ed ${x.f}" style="--c:${p.color}">
      <header class="ed-top"><button class="btn ghost sm" data-go="#/p/${p.id}/contenus">${M.ic('chevL', 15)}Contenus</button>
        <div class="ed-title">${M.pav(p, 24)}<input value="${esc(x.title)}" aria-label="Titre du contenu">${M.relay(x, true)}</div>
        <div class="row" style="flex-wrap:nowrap"><span class="faint" style="font-size:12px">Enregistré</span><button class="btn ghost icon sm" aria-label="Plus d’actions">${M.ic('more', 16)}</button>${primary}</div></header>
      <div class="ed-body">
        ${x.f === 'carousel' ? `<aside class="ed-strip">${(x.slides || []).map((s, i) => `<button class="strip-s ${i === slide ? 'on' : ''}" data-act="ed-slide" data-i="${i}" style="background-image:url('${D.img((x.media || [])[Math.min(i, (x.media || []).length - 1)] || 'q-trone.jpg')}')"><span>${i + 1}</span></button>`).join('')}<button class="strip-s add" data-act="pin" data-t="Diapositive ajoutée">${M.ic('plus', 16)}</button></aside>` : ''}
        <main class="ed-stage">${M.sky(40, 3)}${stage(x, p)}</main>
        <aside class="ed-panel">${panel(x, p)}</aside>
      </div>
      <form class="ed-ask" id="ed-ask">${M.iris({ size: 30, bare: true, id: 'ed-iris' })}<input placeholder="Demande une retouche à Iris…" aria-label="Demander une retouche">
        ${['Plus court', 'Plus mystérieux', 'Autre visuel', 'En anglais'].map(s => `<button type="button" class="chip line" data-act="retouch" data-t="${s}">${s}</button>`).join('')}<button class="btn icon primary sm" aria-label="Envoyer">${M.ic('send', 14)}</button></form>
    </div>`;
  };
  M.after['p-editeur'] = () => {
    M.$('#ed-ask')?.addEventListener('submit', e => { e.preventDefault(); const i = e.target.querySelector('input'); retouch(i.value || 'ta demande'); i.value = ''; });
  };
  function retouch(what) {
    const iris = M.$('#ed-iris');
    iris?.setAttribute('state', 'thinking');
    M.$('.ed-stage').classList.add('busy');
    setTimeout(() => { iris?.setAttribute('state', 'ready'); M.$('.ed-stage')?.classList.remove('busy'); M.toast(`C’est fait : « ${what} ». Annule avec ⌘Z.`); }, 1400);
  }
  M.acts.retouch = el => retouch(el.dataset.t);
  M.acts['ed-tab'] = el => { tab = el.dataset.k; M.$('.ed-panel').innerHTML = panel(M.post(M.r.item) || M.post('e14'), M.cur); };
  M.acts['ed-slide'] = el => { slide = +el.dataset.i; M.render(); };
  M.acts.pin = el => M.toast(el.dataset.t === 'Ajouter' ? 'J’ajoute un chiffre : « 0 € de pub ». Relis-le.' : el.dataset.t === 'Oui, ajoute-la' ? 'Question ajoutée à la fin de la légende.' : el.dataset.t);
  M.acts['ed-ok'] = () => {
    const x = M.post(M.r.item);
    x.stage = 'ready';
    const i = D.tour.findIndex(t => t.post === x.id);
    if (i >= 0) D.tour.splice(i, 1);
    M.render();
    M.toast(M.turn(x).who === 'you' ? `Validé. Il t’attendra ${M.when(x.at).toLowerCase()}.` : `Validé. Il part seul ${M.when(x.at).toLowerCase()}.`);
  };
})();
