/* Aujourd’hui (le brief d’Iris) et le tri, une carte à la fois. */
(() => {
  const { esc } = M;
  const mine = t => t.post ? M.post(t.post) : D.comment;

  // ── Aujourd’hui ────────────────────────────────────
  const at = time => { const [h, m] = time.split(':').map(Number); return Math.max(1.5, Math.min(98.5, (h + m / 60 - 7) / 16 * 100)); };
  function dayline() {
    const now = at('10:20');
    return `<section class="dayline card sheen" aria-label="Ta journée">
      <div class="dl-head"><h2 class="h2">Ta journée</h2>
        <div class="row" style="gap:6px"><span class="chip iris sm"><span class="blob"></span>Iris</span><span class="chip you sm">${M.ic('hand', 12)}Toi</span><span class="chip done sm">${M.ic('check', 12)}Fait</span></div></div>
      <div class="dl-track">
        <div class="dl-axis"></div><div class="dl-past" style="width:${now}%"></div>
        ${['08:00', '12:00', '16:00', '20:00'].map(t => `<span class="dl-tick" style="left:${at(t)}%">${t.replace(':00', ' h')}</span>`).join('')}
        <div class="dl-now" style="left:${now}%"><span>maintenant</span></div>
        ${D.day.map(e => `<div class="dl-ev ${e.who} ${e.low ? 'low' : ''} ${at(e.at) < 9 ? 'edge-l' : ''}" style="left:${at(e.at)}%"><i>${e.who === 'you' ? M.ic('hand', 11) : e.who === 'done' ? M.ic('check', 11) : ''}</i><b>${e.label}</b><span>${e.at} · ${e.sub}</span></div>`).join('')}
      </div></section>`;
  }

  function tourCard(t, i) {
    const item = mine(t), p = M.proj(item.p);
    let media;
    if (t.kind === 'comment') {
      media = `<div class="tc-comment"><p><b>${esc(item.who)}</b> <span class="faint">sur ${esc(item.on)}</span></p><p>${esc(item.text)}</p>
        <p class="tc-rep">${M.iris({ size: 18, still: true, bare: true, color: p.color })}<span>${esc(item.reply)}</span></p></div>`;
    } else if (item.f === 'text') {
      media = `<div class="tc-paper">${esc(item.body.split('\n')[0])}<span>…</span></div>`;
    } else {
      const src = D.img(item.media[0]);
      media = `<div class="tc-blur" style="background-image:url('${src}')"></div>${M.thumb(item, item.f === 'video' ? 70 : 96)}`;
    }
    return `<button class="tcard" data-go="#/tri?i=${i}" style="--c:${p.color}">
      <div class="tc-media">${media}</div>
      <div class="tc-body"><p class="tc-meta">${M.pav(p, 18)}<span>${esc(p.short)}</span>${item.nets ? M.nets(item) : `<span class="net">IG</span>`}</p>
        <h3 class="h3">${esc(t.kind === 'comment' ? `Réponse à ${item.who}` : item.title)}</h3>
        <p class="tc-do">${M.ic('hand', 14)}<b>${t.verb}</b><span>${t.due}</span></p></div></button>`;
  }

  const row = (time, p, title, sub, chip) => `<div class="irow"><span class="t num">${time}</span>${M.pav(p, 24)}<span class="grow"><b>${esc(title)}</b><small>${sub}</small></span>${chip}</div>`;
  const irisChip = (label, cls = 'iris') => `<span class="chip ${cls} sm"><span class="blob"></span>${label}</span>`;
  function irisList() {
    const qr = M.proj('qr'), ta = M.proj('ta');
    return `<div class="ilist card">
      <p class="ig">Aujourd’hui</p>
      ${row('18:00', qr, 'Énigme n°14 · Le témoin qui mentait', 'Instagram et YouTube · TikTok, c’est pour toi', irisChip('part seule'))}
      ${row('21:00', qr, 'Relire les nouveaux commentaires', 'Je réponds seule aux bonnes réponses et aux mercis', irisChip('tâche'))}
      <p class="ig">Demain</p>
      ${row('08:00', ta, 'J’ai arrêté d’écrire mes posts à la main…', 'LinkedIn · dès que tu l’as validé', irisChip('après ton accord'))}
      ${row('18:00', qr, 'Énigme n°15 · La clé du donjon', 'Instagram et YouTube', irisChip('part seule'))}
      <p class="ig">En cours</p>
      <div class="irow"><span class="t">${M.iris({ state: 'thinking', size: 30, bare: true, color: qr.color })}</span>${M.pav(qr, 24)}<span class="grow"><b>Énigmes n°16 à 18</b><small>Je garde les solutions pour le lendemain, comme d’habitude</small></span>
        <span class="mini-bar"><i style="width:${M.st.progress / 3 * 100}%"></i></span><span class="count">${M.st.progress} sur 3</span></div>
    </div>`;
  }
  function echoes() {
    const e13 = M.post('e13'), vorn = M.post('ovorn');
    return `<div class="echo-list card">
      <div class="erow">${M.thumb(e13, 34)}<span class="grow"><b>${esc(e13.title)}</b><small>${M.fr(e13.echo.views)} vues · ${e13.echo.comments} réponses, dont 28 justes</small></span><span class="trend up">+18 %</span></div>
      <div class="erow"><span class="erow-ic">${M.iris({ size: 30, still: true, bare: true, color: 'iris', state: 'ready' })}</span><span class="grow"><b>J’ai répondu seule à 37 commentaires</b><small>Bonnes réponses à l’énigme et remerciements. Aucune question délicate.</small></span><button class="btn ghost sm" data-go="#/p/qr/echos">Voir</button></div>
      <div class="erow">${M.thumb(vorn, 34)}<span class="grow"><b>${esc(vorn.title)}</b><small>Odyssea · ${M.fr(vorn.echo.views)} vues · ${vorn.echo.comments} commentaires</small></span><span class="trend">stable</span></div>
    </div>`;
  }

  M.screens.today = () => `<div class="wrap today rise">
    <section class="hello">
      <div class="hello-iris">${M.iris({ state: 'awake', size: 190, color: 'iris', id: 'hero-iris' })}</div>
      <div class="hello-txt">
        <p class="kicker">Lundi 14 décembre · 10:20</p>
        <h1 class="h1 xl">Bonjour Thomas.</h1>
        <p class="hello-say"><b>${D.tour.length} choses t’attendent</b>, environ 5 minutes.<br><span class="muted">Le reste part tout seul : 5 posts d’ici demain soir.</span></p>
        <div class="row" style="margin-top:24px"><button class="btn magic lg" data-go="#/tri?i=0">${M.ic('hand', 17)}Commencer le tri<kbd>T</kbd></button><button class="btn ghost lg" data-go="#/semaine">Voir la semaine</button></div>
      </div>
    </section>
    ${dayline()}
    <section class="sec"><div class="sec-head"><h2 class="h2">Ton tour</h2><span class="chip you">${M.ic('hand', 13)}${D.tour.length}</span><p>Ce qui ne part pas sans toi.</p></div>
      <div class="tour">${D.tour.map(tourCard).join('')}</div></section>
    <div class="two">
      <section class="sec"><div class="sec-head"><h2 class="h2">Iris s’en charge</h2><p>Tu n’as rien à faire.</p><button class="btn ghost sm more" data-go="#/semaine">Toute la semaine${M.ic('arrow', 14)}</button></div>${irisList()}</section>
      <section class="sec"><div class="sec-head"><h2 class="h2">Ce qui est revenu</h2><p>depuis hier</p></div>${echoes()}</section>
    </div>
    <section class="sec"><div class="notice card">${M.iris({ state: 'waiting', size: 52, color: M.proj('ta').color })}
      <div class="grow"><b>Ta connexion LinkedIn expire dans 6 jours.</b><p class="muted">Sans elle, je ne pourrai plus publier tes posts du mardi et du jeudi. Ça prend une minute.</p></div>
      <button class="btn sm" data-go="#/reglages/connexions">Reconnecter</button><button class="btn ghost sm" data-act="later">Plus tard</button></div></section>
    <form class="ask" data-act="ask-home">${M.iris({ size: 34, bare: true, color: 'iris' })}<input name="q" placeholder="Demande quelque chose à Iris…" autocomplete="off"><button class="btn icon primary" aria-label="Envoyer">${M.ic('send', 16)}</button></form>
  </div>`;
  M.after.today = () => M.follow(M.$('#hero-iris'));
  M.keys.today = (e, typing) => { if (!typing && e.key.toLowerCase() === 't') { M.go('#/tri?i=0'); return true; } };
  M.acts.later = el => { el.closest('.sec').remove(); M.toast('Je te le rappelle jeudi.'); };
  document.addEventListener('submit', e => {
    const form = e.target.closest('[data-act="ask-home"]');
    if (!form) return;
    e.preventDefault();
    const q = form.q.value.trim();
    M.st.drawer = true;
    M.layers();
    if (q) M.ask?.(q);
  });

  // ── Le tri ─────────────────────────────────────────
  const T = M.tri = { i: 0, done: [] };
  const CHECKS = {
    t2: [['ok', 'Accroche en 2 lignes : visible avant « voir plus »'], ['ok', 'Pas de lien dans le texte'], ['ok', 'Finit par une question']],
    ocar: [['ok', '4 diapositives, texte lisible sur téléphone'], ['ok', 'Couleurs et polices de l’identité d’Odyssea'], ['warn', 'Pas de lien cliquable sur Instagram : je renvoie vers la bio']],
    e14: [['ok', 'Vidéo de 15 secondes, sous-titrée'], ['ok', 'Son proposé : Nocturne pour clavecin'], ['ok', 'Légende prête à coller']],
    c1: [['ok', 'Réponse vraie : la version Android est sortie le 4 décembre'], ['warn', 'Elle parle d’une sortie : je demande toujours ton accord']],
  };
  const AFTER = {
    t2: 'Après ton accord, je le publie seule <b>demain à 08:00</b> sur LinkedIn.',
    ocar: 'Après ton accord, il t’attendra <b>mercredi à 12:30</b> dans Aujourd’hui : tu le postes depuis ton téléphone. Le texte sera copié, les images dans Photos.',
    e14: 'Je l’ai déjà déposé dans ta boîte TikTok. <b>À 18:00</b>, choisis le son et publie. Instagram et YouTube partent seuls à la même heure.',
    c1: 'Je réponds seule aux bonnes réponses et aux mercis. Pour tout ce qui parle de sortie, de prix ou de bug, je te demande.',
  };

  function preview(t) {
    const item = mine(t), p = M.proj(item.p);
    if (t.kind === 'comment') {
      const e13 = M.post('e13');
      return `<div class="cm-prev card">${M.thumb(e13, 58)}<div class="grow"><p class="faint" style="font-size:12px">Sous ${esc(e13.title)} · Instagram</p>
        <div class="cm-q"><b>${esc(item.who)}</b> ${esc(item.text)}</div>
        <label class="cm-a">${M.iris({ size: 26, still: true, bare: true, color: p.color })}<textarea rows="2" aria-label="Réponse proposée par Iris">${esc(item.reply)}</textarea></label></div></div>`;
    }
    if (item.f === 'text') {
      return `<div class="li-prev card"><header>${M.pav(p, 42)}<div><b>${esc(p.name)}</b><small>Fondateur d’Ailleaume Labs · demain</small></div></header>
        <p class="li-body">${esc(item.body.slice(0, 210)).replace(/\n/g, '<br>')}<span class="li-more">… voir plus</span></p>
        <footer>${['J’aime', 'Commenter', 'Republier', 'Envoyer'].map(x => `<span>${x}</span>`).join('')}</footer></div>`;
    }
    if (item.f === 'carousel') {
      return `<div class="ig-prev"><header>${M.pav(p, 26)}<b>ailleaumelabs</b><span class="faint">· Sponsorisé non</span></header>
        <div class="ig-slide" style="background-image:url('${D.img(item.media[0])}')" data-slide="0"><p>${esc(item.slides[0])}</p><span class="ig-n">1/${item.slides.length}</span></div>
        <div class="ig-dots">${item.slides.map((_, k) => `<i class="${k ? '' : 'on'}"></i>`).join('')}</div>
        <p class="ig-cap"><b>ailleaumelabs</b> ${esc(item.caption)}</p></div>`;
    }
    return `<div class="tt-prev" style="background-image:url('${D.img(item.media[0])}')"><div class="tt-ov"><p class="tt-hook">Trois témoins.<br>Un seul ment.</p>
      <p class="tt-cap"><b>@quiatueleroi</b><br>${esc(item.caption)}</p><p class="tt-song">${M.ic('music', 12)}${esc(item.song)}</p></div></div>`;
  }

  function card(i) {
    const t = D.tour[i], item = mine(t), p = M.proj(item.p), id = item.id;
    const title = t.kind === 'comment' ? `Une question sur ${item.on}` : item.title;
    const where = t.kind === 'comment' ? 'Instagram · il y a 40 min' : t.kind === 'finish' ? `${M.when(item.at)} · TikTok` : `${M.when(item.at)} · ${item.nets.map(n => D.netName[n]).join(', ')}`;
    const note = item.note || (t.kind === 'finish' ? 'Pour TikTok, prends le son « Nocturne » : les énigmes avec du clavecin sont regardées 20 % plus longtemps.' : 'Elle demande quand sort la version Android. Je propose une réponse courte, avec le lien de la bio.');
    return `<article class="tri-card enter" style="--c:${p.color}">
      <div class="tri-prev">${preview(t)}</div>
      <div class="tri-info">
        <p class="kicker">${M.pav(p, 20)}${esc(p.name)} · ${D.formats[t.kind === 'comment' ? 'comment' : item.f].label}</p>
        <h1 class="h1">${esc(title)}</h1>
        <p class="tri-when">${M.ic('calendar', 15)}<b>${where}</b></p>
        <p class="tri-after">${AFTER[id]}</p>
        <div class="tri-note">${M.iris({ size: 50, color: p.color, id: 'tri-iris' })}<p class="bubble">${esc(note)}</p></div>
        <ul class="checks">${(CHECKS[id] || []).map(([k, txt]) => `<li class="${k}">${M.ic(k === 'ok' ? 'check' : 'alert', 14)}${txt}</li>`).join('')}</ul>
      </div></article>`;
  }
  function acts(i) {
    const t = D.tour[i];
    const [no, mid, ok] = t.kind === 'comment' ? [['Ne pas répondre', '⌫'], ['Modifier', 'R'], ['Envoyer la réponse', 'V']]
      : t.kind === 'finish' ? [['Plus tard', '→'], ['Copier la légende', 'C'], ['Me le rappeler à 18:00', 'V']]
      : [['Plus tard', '→'], ['Retoucher', 'R'], ['Valider', 'V']];
    return `<button class="btn ghost lg" data-act="tri-skip">${no[0]}<kbd>${no[1]}</kbd></button>
      <button class="btn lg" data-act="tri-mid">${mid[0]}<kbd>${mid[1]}</kbd></button>
      <button class="btn primary lg tri-ok" data-act="tri-ok">${M.ic('check', 17)}${ok[0]}<kbd>${ok[1]}</kbd></button>`;
  }
  const progress = () => `${D.tour.map((_, k) => `<i class="${k < T.i ? 'done' : k === T.i ? 'on' : ''}"></i>`).join('')}<span>${Math.min(T.i + 1, D.tour.length)} sur ${D.tour.length}</span>`;
  function end() {
    const ok = T.done.filter(d => d === 'ok').length;
    return `<div class="tri-end rise">${M.iris({ state: 'ready', size: 210, color: 'iris', id: 'end-iris' })}
      <h1 class="h1 xl">C’est tout pour aujourd’hui !</h1>
      <p class="lead">${ok} sur ${D.tour.length} réglés. Je m’occupe du reste et je te préviens à 18:00 pour TikTok.</p>
      <div class="row" style="justify-content:center;margin-top:26px"><button class="btn primary lg" data-go="#/">Retour à l’accueil</button><button class="btn ghost lg" data-go="#/semaine">Voir la semaine</button></div></div>`;
  }

  M.screens.tri = r => {
    if (r.q.i !== undefined) { T.i = Math.min(+r.q.i || 0, D.tour.length - 1); T.done = []; }
    const over = T.i >= D.tour.length;
    return `<div class="tri">${M.sky(110, 5)}
      <header class="tri-top"><button class="btn ghost" data-go="#/">${M.ic('x', 16)}Fermer<kbd>Échap</kbd></button>
        <div class="tri-prog" id="tri-prog">${progress()}</div><span class="faint">${over ? '' : `≈ ${D.tour.length - T.i} min`}</span></header>
      <main class="tri-stage" id="tri-stage">${over ? end() : card(T.i)}</main>
      <footer class="tri-acts" id="tri-acts">${over ? '' : acts(T.i)}</footer></div>`;
  };
  M.after.tri = () => { M.follow(M.$('#tri-iris')); M.follow(M.$('#end-iris')); };

  function next(result) {
    T.done[T.i] = result;
    const it = D.tour[T.i];
    if (result === 'ok' && it.kind === 'review') { const post = M.post(it.post); if (post) post.stage = 'ready'; }
    T.i += 1;
    const stage = M.$('#tri-stage');
    stage.innerHTML = T.i >= D.tour.length ? end() : card(T.i);
    M.$('#tri-acts').innerHTML = T.i >= D.tour.length ? '' : acts(T.i);
    M.$('#tri-prog').innerHTML = progress();
    M.after.tri();
  }
  M.acts['tri-ok'] = () => {
    const c = M.$('.tri-card');
    if (!c || c.classList.contains('fly')) return;
    M.$('#tri-iris')?.setAttribute('state', 'flying');
    c.classList.add('fly');
    setTimeout(() => next('ok'), 560);
  };
  M.acts['tri-skip'] = () => {
    const c = M.$('.tri-card');
    if (!c) return;
    c.classList.add('skip');
    setTimeout(() => next('later'), 300);
  };
  M.acts['tri-mid'] = () => {
    const t = D.tour[T.i];
    if (t.kind === 'finish') { M.toast('Légende copiée. Colle-la dans TikTok.'); return; }
    if (t.kind === 'comment') { M.$('.cm-a textarea')?.focus(); return; }
    M.go(`#/p/${M.post(t.post).p}/editeur/${t.post}`);
  };
  M.acts['ig-next'] = el => {
    const post = M.post('ocar'), k = (+el.dataset.slide + 1) % post.slides.length;
    el.dataset.slide = k;
    el.style.backgroundImage = `url('${D.img(post.media[Math.min(k, post.media.length - 1)])}')`;
    el.querySelector('p').textContent = post.slides[k];
    el.querySelector('.ig-n').textContent = `${k + 1}/${post.slides.length}`;
    M.$$('.ig-dots i').forEach((d, j) => d.classList.toggle('on', j === k));
  };
  document.addEventListener('click', e => { const s = e.target.closest('.ig-slide'); if (s) M.acts['ig-next'](s); });
  M.keys.tri = (e, typing) => {
    if (typing) return e.key === 'Escape' ? (e.target.blur(), true) : false;
    const k = e.key.toLowerCase();
    if (k === 'escape') { M.go('#/'); return true; }
    if (T.i >= D.tour.length) return false;
    if (k === 'v' || k === 'enter') { M.acts['tri-ok'](); return true; }
    if (k === 'arrowright' || k === 'backspace') { M.acts['tri-skip'](); return true; }
    if (k === 'r' || k === 'c') { M.acts['tri-mid'](); return true; }
  };
})();
