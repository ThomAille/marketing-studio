/*
 * La maquette : l'Atelier d'une vidéo (conversation, aperçu retouchable, panneau Scènes / Mise en page /
 * Publication), la couverture du Reel et la page Identité › Styles vidéo. Routes : #mise-en-page,
 * #couverture, #styles ; « /notes » au bout ouvre le tiroir « Ce qui change ».
 */
(function () {
  const $ = (s) => document.querySelector(s);
  const esc = R.esc;
  const b = D.brand;
  const post = D.post;
  const allStyles = () => [...D.projectStyles, ...D.base];
  const styleOf = (id) => allStyles().find((s) => s.id === id) || D.projectStyles[0];

  const S = {
    mode: 'mise-en-page',
    tab: 'layout',
    idx: 0, // écran ouvert : 0 = accroche, 1..n-1 = scènes, n = écran de fin
    sel: null,
    editing: null,
    playing: false,
    t: 0,
    scope: 'video',
    look: R.clone(styleOf(post.style).screens), // le style tel que la vidéo l'utilise (copie)
    endBg: styleOf(post.style).endBg,
    dirty: false,
    overrides: {}, // scène → ses propres éléments
    editCover: false,
    cover: R.clone(D.coverDesign),
    coverKind: post.cover.kind,
    coverAt: post.cover.at,
    coverDefault: 'dessin',
    defaultStyle: 'carnet',
    freedom: 'libre',
    drawer: false,
    msgs: R.clone(D.chat),
    undo: [],
  };

  // ---------------------------------------------------------------- la vidéo dans le temps
  const n = () => post.scenes.length;
  const durs = () => [...post.scenes.map((s) => s.seconds), post.endSeconds];
  const total = () => durs().reduce((a, x) => a + x, 0);
  const startOf = (i) => durs().slice(0, i).reduce((a, x) => a + x, 0);
  const idxAt = (t) => {
    let acc = 0;
    const d = durs();
    for (let i = 0; i < d.length; i++) {
      acc += d[i];
      if (t < acc) return i;
    }
    return d.length - 1;
  };
  const kindOf = (i) => (i === 0 ? 'hook' : i >= n() ? 'end' : 'scene');
  const KIND_LABEL = { hook: 'Accroche', scene: 'Scènes', end: 'Écran de fin' };

  const elementsFor = (i) => (S.editCover ? S.cover : S.overrides[i] || S.look[kindOf(i)]);
  const contentFor = (i) => ({
    accroche: post.hook,
    texte: post.scenes[i]?.text,
    numero: String(i),
    'titre-fin': D.end.title,
    'lignes-fin': D.end.lines,
    compte: D.project.handle,
    image: post.scenes[0].img,
  });
  const screenOf = (i, o = {}) =>
    R.screen({
      elements: elementsFor(i),
      content: contentFor(i),
      bg: S.editCover ? null : i < n() ? D.src(post.scenes[i].img) : null,
      bgColor: !S.editCover && i >= n() ? S.endBg : null,
      b,
      src: D.src,
      ...o,
    });
  /** L'écran d'un style (vignettes) : la vidéo ouverte, avec ce style. */
  const sampleOf = (style, kind, k) => {
    const i = kind === 'hook' ? 0 : kind === 'end' ? n() : 2;
    return R.screen({ elements: style.screens[kind], content: contentFor(i), bg: i < n() ? D.src(post.scenes[i].img) : null, bgColor: i >= n() ? style.endBg : null, b, src: D.src, k });
  };
  const coverScreen = (k, o = {}) => {
    if (S.coverKind === 'dessin') return R.screen({ elements: S.cover, content: contentFor(0), bg: null, bgColor: 'sombre', b, src: D.src, k, ...o });
    const i = idxAt(S.coverAt);
    return R.screen({ elements: S.overrides[i] || S.look[kindOf(i)], content: contentFor(i), bg: i < n() ? D.src(post.scenes[i].img) : null, bgColor: i >= n() ? S.endBg : null, b, src: D.src, k, ...o });
  };

  const cur = () => (S.sel ? elementsFor(S.idx).find((e) => e.id === S.sel) : null);
  const editable = () => !S.playing && (S.tab === 'layout' || S.editCover);
  const fmt = (t) => `${t.toFixed(1).replace('.', ',')} s`;

  function push() {
    S.undo.push(JSON.stringify({ look: S.look, overrides: S.overrides, cover: S.cover, dirty: S.dirty }));
    if (S.undo.length > 80) S.undo.shift();
  }
  function undo() {
    if (!S.undo.length) return;
    const o = JSON.parse(S.undo.pop());
    Object.assign(S, o);
    renderEditor();
  }

  /** Avant de changer un élément : la portée dit si c'est le style de la vidéo ou cette scène seulement. */
  function touch() {
    push();
    if (S.editCover) return;
    const k = kindOf(S.idx);
    if (S.scope === 'scene' && k === 'scene' && !S.overrides[S.idx]) S.overrides[S.idx] = R.clone(S.look.scene);
    if (!S.overrides[S.idx]) S.dirty = true;
  }

  let toastT = null;
  function toast(msg) {
    const t = $('#toast');
    t.innerHTML = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 3800);
  }

  // ---------------------------------------------------------------- coque
  function rail() {
    return `<nav class="rail"><span class="logo">${ic('play', 16)}</span>
      <button class="rail-btn">${ic('inbox', 19)}</button><button class="rail-btn">${ic('calendar', 19)}</button><button class="rail-btn">${ic('sparkles', 19)}</button>
      <span class="rail-sep"></span><button class="rail-proj on" style="--pc:${D.project.color}" title="${esc(D.project.name)}">${D.project.short}</button>
      <button class="rail-proj" style="--pc:#3fb6a8">ÉA</button>
      <button class="rail-add">${ic('plus', 16)}</button><span class="grow"></span><button class="rail-btn">${ic('gear', 18)}</button></nav>`;
  }

  function renderTop() {
    const st = styleOf(post.style);
    $('#ed-top').innerHTML = `<button class="btn icon quiet" title="Retour aux contenus">${ic('chevL', 16)}</button>
      <input class="ed-title" value="${esc(post.title)}" aria-label="Titre de la vidéo">
      <span class="chip">${ic('video', 12)} Vidéo</span><span class="net">IG</span><span class="net">TT</span><span class="stchip st-valider">À valider</span>
      <span class="sp"></span><span class="count-chip">${ic('layers', 12)} Style « ${esc(st.name)} »${S.dirty ? ' · retouché' : ''}</span>
      <button class="btn icon quiet" data-undo title="Annuler (⌘Z)" ${S.undo.length ? '' : 'disabled'}>${ic('undo', 15)}</button>
      <select class="field-select" title="Revenir à une version"><option>Versions…</option><option>v3 · toi · 14 déc. 21:40</option><option>v2 · Iris · 14 déc. 21:31</option><option>v1 · Iris · 14 déc. 21:20</option></select>
      <button class="btn primary">${ic('check', 14)} Valider</button>`;
  }

  function renderChat() {
    const msg = (x) =>
      x.who === 'me'
        ? `<div class="msg me">${esc(x.text)}</div>`
        : `<div class="msg cl"><div class="who"><span class="iris">I</span> Iris</div>${x.steps ? `<details class="steps"><summary>${x.steps.length} étapes</summary>${x.steps.map((s) => `<div>${ic('check', 12)} ${esc(s)}</div>`).join('')}</details>` : ''}${esc(x.text).replace(/\n/g, '<br>')}</div>`;
    $('#chat').innerHTML = `<div class="msgs" id="msgs">${S.msgs.map(msg).join('')}</div>
      <form class="composer card" data-send><textarea id="composer" rows="3" placeholder="Demande à Iris… (un style, une image de référence, un retour)"></textarea>
      <div class="cbar"><button type="button" class="btn sm quiet">${ic('clip', 13)} Joindre</button><span class="sp"></span><button class="send" type="submit" title="Envoyer">${ic('send', 14)}</button></div></form>`;
    $('#msgs').scrollTop = 1e6;
  }

  // ---------------------------------------------------------------- aperçu
  const scale = () => {
    const st = $('#stage');
    const h = (st?.clientHeight || 820) - 262, w = (st?.clientWidth || 600) - 80;
    return Math.max(0.2, Math.min(0.42, h / R.H, w / R.W));
  };

  function renderStage() {
    const st = $('#stage');
    const k = scale();
    let head, frame, transport = '', hint;
    if (S.editCover) {
      head = `<div class="stage-head"><span class="cs-count">${ic('image', 13)} Couverture du Reel · dessinée</span><span class="sp"></span>
        <button class="btn sm" data-cover-done>${ic('check', 13)} Terminé</button></div>`;
      frame = coverScreen(k, { editing: S.editing, grid: true });
      hint = 'La grille du profil ne montre que le cadre 3:4 : garde le texte dedans. Double-clic pour écrire, glisse pour déplacer.';
    } else if (S.tab === 'pub' && !S.playing) {
      head = `<div class="stage-head"><span class="cs-count">${ic('image', 13)} Couverture du Reel · ${S.coverKind === 'dessin' ? 'dessinée' : `image de la vidéo à ${fmt(S.coverAt)}`}</span><span class="sp"></span>
        ${S.coverKind === 'dessin' ? `<button class="btn sm" data-cover-edit>${ic('sliders', 13)} Retoucher</button>` : ''}</div>`;
      frame = coverScreen(k, { grid: true });
      hint = 'En pointillés : ce que garde la grille du profil (3:4), et l’ancienne grille carrée.';
    } else {
      const i = S.idx;
      const own = S.overrides[i] ? ' · sa propre mise en page' : '';
      head = `<div class="stage-head">
        <button class="btn icon sm quiet" data-go="${i - 1}" ${i > 0 ? '' : 'disabled'} aria-label="Écran précédent">${ic('chevL', 14)}</button>
        <span class="cs-count">${i >= n() ? 'Écran de fin' : `Scène ${i + 1} / ${n()} · ${KIND_LABEL[kindOf(i)]}`}${own}</span>
        <button class="btn icon sm quiet" data-go="${i + 1}" ${i < n() ? '' : 'disabled'} aria-label="Écran suivant">${ic('chevR', 14)}</button>
        <span class="sp"></span><button class="btn sm">${ic('comment', 13)} Commenter</button></div>`;
      frame = screenOf(i, { k, play: S.playing, editing: S.editing, safe: editable() });
      const segs = durs().map((d, j) => `<button class="seg ${j === i ? 'on' : ''}" style="flex:${d}" data-go="${j}" title="${j >= n() ? 'Écran de fin' : `Scène ${j + 1}`}"><img src="${j < n() ? D.src(post.scenes[j].img) : '../img/eh-logo.png'}" alt=""></button>`).join('');
      transport = `<div class="transport"><button class="btn icon play" data-play title="${S.playing ? 'Pause' : 'Lire'}">${S.playing ? '❚❚' : ic('play', 15)}</button>
        <span class="time" id="time">${fmt(S.t)} / ${fmt(total())}</span>
        <div class="vtl" id="tl">${segs}<span class="head" id="playhead" style="left:${(S.t / total()) * 100}%"></span></div></div>`;
      hint = editable()
        ? 'Double-clic pour écrire · glisse pour déplacer · coin pour agrandir · rond du haut pour tourner · ⌫ retire l’élément · les zones grisées sont cachées par Instagram et TikTok'
        : S.tab === 'layout' ? '' : 'Ouvre « Mise en page » pour retoucher le texte à la main.';
    }
    st.innerHTML = `${head}<div class="host-wrap"><div class="host ${editable() ? 'live' : ''}" id="host" style="--k:${k};width:${Math.round(R.W * k)}px;height:${Math.round(R.H * k)}px">${frame}<div id="guides" class="guides"></div></div></div>${transport}<p class="cs-hint">${hint}</p>`;
    overlay();
  }

  // ---------------------------------------------------------------- retouche à la souris
  const host = () => $('#host');
  const node = (id) => host()?.querySelector(`.vs [data-el="${id}"]`);
  const hPct = (e) => (e.h != null ? e.h : ((node(e.id)?.offsetHeight || 0) / R.H) * 100);
  const ROLE = { accroche: 'accroche', texte: 'texte de la scène', numero: 'numéro', 'titre-fin': 'titre de fin', 'lignes-fin': 'lignes de fin', compte: 'compte', logo: 'logo', image: 'image' };
  const label = (e) => (e.type === 'shape' ? (R.SHAPES[e.kind]?.label || 'forme').toLowerCase() : ROLE[e.role] || (e.type === 'text' ? 'texte libre' : e.type));

  function overlay() {
    const h = host();
    if (!h) return;
    h.querySelector('#sel')?.remove();
    const e = cur();
    if (!e || !editable()) return;
    const k = scale();
    const left = (e.x / 100) * R.W, top = (e.y / 100) * R.H, w = (e.w / 100) * R.W, hh = (hPct(e) / 100) * R.H;
    const handles = e.type === 'text' ? ['e', 'w', 'se'] : ['nw', 'ne', 'se', 'sw'];
    h.insertAdjacentHTML('beforeend', `<div id="sel" class="sel ${S.editing ? 'editing' : ''}" style="left:${left * k}px;top:${top * k}px;width:${w * k}px;height:${hh * k}px;transform:rotate(${e.rot || 0}deg)">
      ${handles.map((x) => `<span class="hd hd-${x}" data-hd="${x}"></span>`).join('')}<span class="hd-rot" data-hd="rot">${ic('undo', 11)}</span>
      <span class="sel-tag">${esc(label(e))}${e.type === 'text' && e.role && contentFor(S.idx)[e.role] != null ? ' · texte de la vidéo' : ''}</span></div>`);
  }

  let drag = null;
  function onDown(ev) {
    if (!editable() || S.editing) return;
    const h = host();
    if (!h || !h.contains(ev.target)) return;
    const hd = ev.target.closest('[data-hd]')?.dataset.hd;
    const elNode = ev.target.closest('.vs [data-el]');
    if (!hd && !elNode) {
      S.sel = null;
      overlay();
      renderPanel();
      return;
    }
    if (elNode && elNode.dataset.el !== S.sel) {
      S.sel = elNode.dataset.el;
      renderPanel();
    }
    const e = cur();
    if (!e) return;
    ev.preventDefault();
    const r = h.getBoundingClientRect();
    drag = { kind: hd || 'move', started: false, x0: ev.clientX, y0: ev.clientY, o: { ...e, h: hPct(e) }, W: r.width, H: r.height, cx: r.left + ((e.x + e.w / 2) / 100) * r.width, cy: r.top + ((e.y + hPct(e) / 2) / 100) * r.height };
    overlay();
  }
  function onMove(ev) {
    if (!drag) return;
    // Un clic ne retouche rien : la retouche commence quand l'élément bouge.
    if (!drag.started) {
      if (Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) < 3) return;
      touch();
      drag.started = true;
    }
    const e = cur();
    if (!e) return;
    const dx = ((ev.clientX - drag.x0) / drag.W) * 100, dy = ((ev.clientY - drag.y0) / drag.H) * 100, o = drag.o;
    const lines = [];
    if (drag.kind === 'move') {
      e.x = Math.round((o.x + dx) * 10) / 10;
      e.y = Math.round((o.y + dy) * 10) / 10;
      const mid = e.x + e.w / 2;
      if (!ev.altKey && Math.abs(mid - 50) < 1.2) {
        e.x = Math.round((50 - e.w / 2) * 10) / 10;
        lines.push('v');
      }
    } else if (drag.kind === 'rot') {
      const a = (Math.atan2(ev.clientY - drag.cy, ev.clientX - drag.cx) * 180) / Math.PI + 90;
      e.rot = Math.abs(a) < 3 ? 0 : Math.round(a);
    } else if (e.type === 'text') {
      if (drag.kind === 'e') e.w = Math.max(10, Math.round((o.w + dx) * 10) / 10);
      else if (drag.kind === 'w') {
        e.w = Math.max(10, Math.round((o.w - dx) * 10) / 10);
        e.x = Math.round((o.x + o.w - e.w) * 10) / 10;
      } else {
        const f = Math.max(0.3, (o.w + dx) / o.w);
        e.w = Math.round(o.w * f * 10) / 10;
        e.size = Math.round(o.size * f);
      }
    } else {
      const sx = drag.kind.includes('e') ? dx : -dx, sy = drag.kind.includes('s') ? dy : -dy;
      e.w = Math.max(4, Math.round((o.w + sx) * 10) / 10);
      e.h = Math.max(2, Math.round((o.h + sy) * 10) / 10);
      if (drag.kind.includes('w')) e.x = Math.round((o.x + o.w - e.w) * 10) / 10;
      if (drag.kind.includes('n')) e.y = Math.round((o.y + o.h - e.h) * 10) / 10;
    }
    const nd = node(e.id);
    if (nd) nd.style.cssText = R.place(e, b);
    $('#guides').innerHTML = lines.map(() => '<span class="guide v" style="left:50%"></span>').join('');
    overlay();
  }
  function onUp() {
    if (!drag) return;
    const moved = drag.started;
    drag = null;
    if (!moved) return;
    $('#guides') && ($('#guides').innerHTML = '');
    renderTop();
    renderPanel();
  }

  function startEdit(id) {
    S.sel = id;
    S.editing = id;
    renderStage();
    const tx = node(id)?.querySelector('.tx');
    if (!tx) return;
    tx.focus();
    const r = document.createRange();
    r.selectNodeContents(tx);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
    tx.addEventListener('blur', commitEdit, { once: true });
  }
  /** Le texte écrit sur l'aperçu va dans la vidéo (accroche, texte de la scène…), pas dans le style. */
  function commitEdit() {
    const id = S.editing;
    if (!id) return;
    const tx = node(id)?.querySelector('.tx');
    const e = elementsFor(S.idx).find((x) => x.id === id);
    S.editing = null;
    if (tx && e) {
      const text = tx.innerText.replace(/\n{2,}/g, '\n').trim();
      if (e.role === 'accroche') post.hook = text;
      else if (e.role === 'texte' && post.scenes[S.idx]) post.scenes[S.idx].text = text;
      else if (e.role === 'titre-fin') D.end.title = text;
      else if (e.role === 'lignes-fin') D.end.lines = text.split('\n');
      else e.text = text;
    }
    renderEditor();
  }

  // ---------------------------------------------------------------- lecture
  let raf = null, last = 0;
  function play() {
    S.playing = !S.playing;
    S.sel = null;
    S.editing = null;
    if (S.playing) {
      if (S.t >= total() - 0.05) S.t = 0;
      S.idx = idxAt(S.t);
      last = performance.now();
      renderStage();
      raf = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(raf);
      renderEditor();
    }
  }
  function tick(now) {
    S.t += (now - last) / 1000;
    last = now;
    if (S.t >= total()) {
      S.t = total();
      S.playing = false;
      renderEditor();
      return;
    }
    const i = idxAt(S.t);
    if (i !== S.idx) {
      S.idx = i;
      renderStage();
    }
    const ph = $('#playhead');
    if (ph) ph.style.left = `${(S.t / total()) * 100}%`;
    const tm = $('#time');
    if (tm) tm.textContent = `${fmt(S.t)} / ${fmt(total())}`;
    raf = requestAnimationFrame(tick);
  }
  function go(i) {
    if (i < 0 || i > n()) return;
    if (S.playing) play();
    S.idx = i;
    S.t = startOf(i) + durs()[i] * 0.55;
    S.sel = null;
    S.editing = null;
    renderEditor();
  }

  // ---------------------------------------------------------------- panneau
  const seg = (attr, items, on) => `<div class="sg">${items.map(([v, l]) => `<button class="${v === on ? 'on' : ''}" ${attr}="${v}">${l}</button>`).join('')}</div>`;
  const swatches = (attr, on) => `<div class="sws">${['encre', 'vive', 'accent', 'papier', 'sombre', 'blanc'].map((c) => `<button class="swb ${on === c ? 'on' : ''}" ${attr}="${c}" title="${c}" style="background:${R.col(c, b)}"></button>`).join('')}</div>`;

  function styleChips() {
    const chip = (s) => `<button class="vstyle ${post.style === s.id ? 'on' : ''}" data-style="${s.id}" title="${esc(s.note)}">${sampleOf(s, 'hook', 0.056)}<span>${esc(s.name)}${S.defaultStyle === s.id ? ' ★' : ''}</span></button>`;
    return `<div class="grp"><span class="grp-label">Style de la vidéo</span>
      <div class="vstyles">${D.projectStyles.map(chip).join('')}<span class="vsep"></span>${D.base.map(chip).join('')}</div>
      ${S.dirty ? `<div class="howbox main">${ic('info', 15)}<div><b>Tu as retouché « ${esc(styleOf(post.style).name)} » pour cette vidéo.</b> Les autres vidéos gardent le style tel qu’il est.
        <div class="row-acts"><button class="btn sm" data-save-style>Enregistrer dans le style</button><button class="btn sm quiet" data-new-style>Nouveau style…</button><button class="btn sm quiet" data-reset-style>Revenir au style</button></div></div></div>` : ''}
      <p class="hint">★ style par défaut du projet (Identité › Styles vidéo). Iris compose un nouveau style si tu le lui décris ou joins une image de référence.</p></div>`;
  }

  function elementProps(e) {
    if (!e) return `<div class="grp"><span class="grp-label">Élément</span><p class="hint">Clique un texte ou une forme sur l’aperçu. Le texte (accroche, texte de la scène) vient de la vidéo : le style ne dit que <i>comment</i> il s’affiche.</p></div>`;
    const rows = [];
    if (e.type === 'text') {
      rows.push(`<div class="prow"><span class="plabel">Police</span>${seg('data-p-font', [['titre', `Titres · ${b.titre}`], ['texte', `Textes · ${b.texte}`]], e.font)}</div>`);
      rows.push(`<div class="prow"><span class="plabel">Taille</span><span class="num"><button data-p-size="-4">−</button><b>${e.size}</b><button data-p-size="4">+</button></span></div>`);
      rows.push(`<div class="prow"><span class="plabel">Graisse</span>${seg('data-p-weight', [[500, 'Normal'], [700, 'Gras'], [800, 'Très gras']], e.weight ?? 700)}</div>`);
      rows.push(`<div class="prow"><span class="plabel">Couleur</span>${swatches('data-p-color', e.color)}</div>`);
      rows.push(`<div class="prow"><span class="plabel">Alignement</span>${seg('data-p-align', [['left', 'Gauche'], ['center', 'Centre'], ['right', 'Droite']], e.align || 'left')}</div>`);
      rows.push(`<div class="prow top"><span class="plabel">Encadré</span><div class="stack">${seg('data-p-bg', Object.entries(R.BGS).map(([k, l]) => [k, l]), e.bg?.style || 'aucun')}${e.bg?.style ? swatches('data-p-bgcolor', e.bg.color) : ''}</div></div>`);
      rows.push(`<div class="prow top"><span class="plabel">Mot en valeur</span><div class="stack">${seg('data-p-mark', Object.entries(R.MARKS), e.mark?.style || 'couleur')}
        <label class="chk-l"><input type="checkbox" data-p-markfont ${e.mark?.font === 'titre' ? 'checked' : ''}> dans la police des titres (${b.titre})</label>${swatches('data-p-markcolor', e.mark?.color || 'vive')}
        <span class="hint">Entre *astérisques* dans le texte : « vos *élèves* ».</span></div></div>`);
    }
    if (e.type === 'shape') rows.push(`<div class="prow"><span class="plabel">Couleur</span>${swatches('data-p-color', e.color)}</div>`);
    rows.push(`<div class="prow top"><span class="plabel">Apparition</span><div class="stack">${seg('data-p-anim', [['aucune', 'Aucune'], ['fondu', 'Fondu'], ['montee', 'Montée'], ['glisse', 'Glisse'], ['zoom', 'Zoom'], ['machine', 'Machine']], e.anim?.effect || 'aucune')}
      ${e.type === 'text' && e.anim?.effect && e.anim.effect !== 'aucune' ? seg('data-p-by', [['tout', 'D’un coup'], ['mot', 'Mot à mot']], e.anim.by || 'tout') : ''}</div></div>`);
    rows.push(`<div class="prow"><span class="plabel">Rotation</span><div class="rng"><input type="range" min="-20" max="20" value="${e.rot || 0}" data-p-rot><span class="val">${e.rot || 0}°</span></div></div>`);
    return `<div class="grp"><div class="el-head"><span class="ico">${ic(e.type === 'text' ? 'text' : 'image', 15)}</span><b>${esc(label(e)[0].toUpperCase() + label(e).slice(1))}</b>
      <span class="sp"></span><button class="btn icon sm quiet danger" data-p-remove title="Retirer">${ic('trash', 14)}</button></div>${rows.join('')}</div>`;
  }

  function layoutTab() {
    const i = S.idx, k = kindOf(i);
    const list = elementsFor(i);
    const scope = k === 'scene'
      ? `<div class="grp"><span class="grp-label">Ce que tu changes vaut pour</span>
        <div class="radio ${S.scope === 'video' ? 'on' : ''}" data-scope="video"><span class="o"></span><div><b>Toutes les scènes</b><div class="hint">Le style de la vidéo : les scènes 2 à ${n()} bougent ensemble.</div></div></div>
        <div class="radio ${S.scope === 'scene' ? 'on' : ''}" data-scope="scene"><span class="o"></span><div><b>Cette scène seulement</b><div class="hint">Pour un texte à déplacer devant un visage, une image chargée.</div></div></div>
        ${S.overrides[i] ? `<button class="btn sm quiet" data-unown>${ic('undo', 13)} Scène ${i + 1} : revenir au style</button>` : ''}</div>`
      : '';
    return `${styleChips()}
      <div class="grp"><span class="grp-label">Écran</span>${seg('data-screen', [['hook', 'Accroche'], ['scene', 'Scènes'], ['end', 'Écran de fin']], k)}</div>
      ${scope}
      <div class="grp"><span class="grp-label">Éléments <span class="muted">${list.length}</span></span><div class="layers">${list
        .map((e) => `<div class="lyr ${S.sel === e.id ? 'on' : ''}" data-lyr="${e.id}">${ic(e.type === 'text' ? 'text' : 'image', 13)}<span class="nm">${esc(e.type === 'text' ? R.textOf(e, contentFor(i)).replace(/\*/g, '').slice(0, 34) : label(e))}</span><span class="rl">${esc(label(e))}</span></div>`)
        .join('')}</div>
        <div class="add-row"><button class="add-btn" data-add="text">${ic('text', 16)}Texte</button><button class="add-btn" data-add="scotch">${ic('layers', 16)}Scotch</button><button class="add-btn" data-add="fleche">${ic('chevR', 16)}Flèche</button><button class="add-btn" data-add="logo">${ic('star', 16)}Logo</button></div></div>
      ${elementProps(cur())}`;
  }

  function scenesTab() {
    return `<div class="grp"><span class="grp-label">Accroche</span><div class="field"><textarea rows="2" data-hook>${esc(post.hook)}</textarea></div><span class="hint">*mot* : le mot mis en valeur, comme le style le dessine.</span></div>
      ${post.scenes.map((s, i) => `<div class="grp scard ${S.idx === i ? 'on' : ''}"><div class="srow"><button class="sthumb" data-go="${i}"><img src="${D.src(s.img)}" alt=""><span>${i + 1}</span></button>
        <div class="field grow">${i === 0 ? '<span class="hint">L’accroche s’affiche sur cette scène.</span>' : `<textarea rows="2" data-scene-text="${i}">${esc(s.text || '')}</textarea>`}<span class="hint">Durée ${fmt(s.seconds)}${S.overrides[i] ? ' · sa propre mise en page' : ''}</span></div></div></div>`).join('')}
      <p class="hint">Visuels, durées, passages des clips, voix off : comme aujourd’hui. Le style se règle dans « Mise en page ».</p>`;
  }

  function coverGroup() {
    const frames = Array.from({ length: 8 }, (_, j) => (j + 0.5) * (total() / 8));
    const strip = frames.map((t) => {
      const i = idxAt(t);
      return `<button class="fthumb ${idxAt(S.coverAt) === i && Math.abs(t - S.coverAt) < total() / 16 ? 'on' : ''}" data-cover-at="${t.toFixed(2)}" title="${fmt(t)}">${R.screen({ elements: S.overrides[i] || S.look[kindOf(i)], content: contentFor(i), bg: i < n() ? D.src(post.scenes[i].img) : null, bgColor: i >= n() ? S.endBg : null, b, src: D.src, k: 0.03 })}</button>`;
    }).join('');
    const tiles = [`<div class="gtile me">${coverScreen(0.113)}<span>Ce Reel</span></div>`, ...D.grid.map((g) => `<div class="gtile"><img src="${D.src(g.id)}" alt=""><span>${g.kind}</span></div>`)].join('');
    return `<div class="grp"><span class="grp-label">Couverture du Reel</span>
      <div class="radio ${S.coverKind === 'image' ? 'on' : ''}" data-cover-kind="image"><span class="o"></span><div><b>Une image de la vidéo</b><div class="hint">L’instant que tu choisis, avec le texte tel qu’il apparaît.</div></div></div>
      <div class="radio ${S.coverKind === 'dessin' ? 'on' : ''}" data-cover-kind="dessin"><span class="o"></span><div><b>Une couverture dessinée</b><div class="hint">Une image à part, dans le style de la vidéo : l’accroche en grand, lisible sur la grille du profil.</div></div></div>
      ${S.coverKind === 'image'
        ? `<div class="fstrip">${strip}</div><div class="rng"><input type="range" min="0" max="${total().toFixed(1)}" step="0.1" value="${S.coverAt}" data-cover-range><span class="val">${fmt(S.coverAt)}</span></div>`
        : `<div class="cover-row">${coverScreen(0.085)}<div class="stack"><button class="btn sm" data-cover-edit>${ic('sliders', 13)} Retoucher sur l’aperçu</button><button class="btn sm quiet" data-cover-reset>${ic('undo', 13)} Reprendre l’accroche et la scène 1</button><span class="hint">Faite à partir de l’accroche et du visuel de la scène 1 ; elle suit leurs changements.</span></div></div>`}
      </div>
      <div class="grp"><span class="grp-label">Sur ton profil</span><div class="pgrid">${tiles}</div><span class="hint">Instagram montre les Reels en 3:4 sur la grille : le haut et le bas de la couverture sont coupés.</span></div>
      <div class="grp"><span class="grp-label">Comment elle part</span>
        <div class="how-line main">${ic('phone', 14)}<span><b>Publié à la main (ton projet) :</b> la couverture arrive dans Photos, juste à côté de la vidéo. Dans Instagram : <i>Modifier la couverture › Ajouter depuis la pellicule</i>.</span></div>
        <div class="how-line auto">${ic('bolt', 14)}<span><b>Compte relié :</b> l’app l’envoie avec le Reel, rien à faire.</span></div>
        <div class="how-line">${ic('info', 14)}<span><b>TikTok :</b> la couverture se choisit dans l’app TikTok en finissant le brouillon.</span></div></div>`;
  }

  /** Pendant la retouche de la couverture : ses éléments et les réglages de celui qu'on a choisi. */
  function coverEditPanel() {
    const list = S.cover;
    return `<div class="howbox">${ic('image', 15)}<div><b>Tu retouches la couverture.</b> Elle reste à part : la vidéo ne change pas. <div class="row-acts"><button class="btn sm" data-cover-done>${ic('check', 13)} Terminé</button></div></div></div>
      <div class="grp"><span class="grp-label">Éléments <span class="muted">${list.length}</span></span><div class="layers">${list
        .map((e) => `<div class="lyr ${S.sel === e.id ? 'on' : ''}" data-lyr="${e.id}">${ic(e.type === 'text' ? 'text' : 'image', 13)}<span class="nm">${esc(e.type === 'text' ? R.textOf(e, contentFor(0)).replace(/\*/g, '').slice(0, 34) : label(e))}</span><span class="rl">${esc(label(e))}</span></div>`)
        .join('')}</div>
        <div class="add-row"><button class="add-btn" data-add="text">${ic('text', 16)}Texte</button><button class="add-btn" data-add="scotch">${ic('layers', 16)}Scotch</button><button class="add-btn" data-add="fleche">${ic('chevR', 16)}Flèche</button><button class="add-btn" data-add="logo">${ic('star', 16)}Logo</button></div></div>
      ${elementProps(cur())}`;
  }

  function pubTab() {
    if (S.editCover) return coverEditPanel();
    return `${coverGroup()}
      <div class="grp"><span class="grp-label">Texte</span><div class="field"><textarea rows="5">${esc(post.caption)}</textarea></div><span class="hint">Titre YouTube, question, hashtags, morceau, pilier : comme aujourd’hui.</span></div>
      <div class="howbox main">${ic('check', 15)}<div><b>Proposée par Iris, pas encore validée.</b> Rien ne part sans ton accord : « Valider » la met dans le calendrier.</div></div>`;
  }

  function renderPanel() {
    const el = $('#panel');
    if (!el) return;
    const top = $('#pbody')?.scrollTop || 0;
    const body = { scenes: scenesTab, layout: layoutTab, pub: pubTab }[S.tab]();
    el.innerHTML = `<div class="ptabs">${[['scenes', 'Scènes'], ['layout', 'Mise en page'], ['pub', 'Publication']].map(([k, l]) => `<button class="ptab ${S.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div><div class="pbody" id="pbody">${body}</div>`;
    $('#pbody').scrollTop = top;
  }

  function renderEditor() {
    renderTop();
    renderStage();
    renderPanel();
  }

  // ---------------------------------------------------------------- réglages du panneau
  function setProp(fn) {
    const e = cur();
    if (!e) return;
    touch();
    fn(cur());
    renderEditor();
  }

  function addElement(what) {
    touch();
    const list = elementsFor(S.idx);
    const e = what === 'text'
      ? { id: R.uid(), type: 'text', role: null, text: 'Un mot à la main', x: 20, y: 22, w: 60, font: 'titre', size: 72, weight: 700, color: 'vive', align: 'center', rot: -3 }
      : what === 'logo'
        ? { id: R.uid(), type: 'image', role: 'logo', x: 66, y: 4, w: 28, h: 9 }
        : { id: R.uid(), type: 'shape', kind: what, x: 38, y: 30, w: what === 'scotch' ? 24 : 20, h: what === 'scotch' ? 3.6 : 11, rot: what === 'scotch' ? -5 : 0, color: what === 'scotch' ? 'accent' : 'vive' };
    list.push(e);
    S.sel = e.id;
    renderEditor();
  }

  function removeSel() {
    if (!cur()) return;
    touch();
    const list = elementsFor(S.idx);
    list.splice(list.findIndex((e) => e.id === S.sel), 1);
    S.sel = null;
    renderEditor();
  }

  // ---------------------------------------------------------------- Identité › Styles vidéo
  function stylesPage() {
    const side = `<aside class="side" style="--pc:${D.project.color}">
      <div class="side-head"><span class="av">${D.project.short}</span><div><strong>${esc(D.project.name)}</strong><span>${esc(D.project.line)}</span></div></div>
      ${[['grid', 'Vue d’ensemble'], ['layers', 'Contenus'], ['target', 'Stratégie'], ['image', 'Médiathèque'], ['palette', 'Identité', true], ['chart', 'Bilan'], ['sliders', 'Réglages du projet']].map(([i, l, on]) => `<button class="nav ${on ? 'on' : ''}">${ic(i, 16)}${l}</button>`).join('')}
      <span class="grow"></span><button class="side-foot">${ic('sparkles', 14)} Demander à Iris</button></aside>`;
    const radio = (v, title, text, attr = 'data-freedom', on = S.freedom) => `<div class="radio ${on === v ? 'on' : ''}" ${attr}="${v}"><span class="o"></span><div><b>${title}</b><div class="hint">${text}</div></div></div>`;
    const by = { iris: 'Composé par Iris', toi: 'Enregistré par toi', app: 'De l’app' };
    const card = (s) => `<div class="tcard card vcard ${S.defaultStyle === s.id ? 'def' : ''}"><div class="trio">${['hook', 'scene', 'end'].map((k) => `<div>${sampleOf(s, k, 0.085)}<span>${KIND_LABEL[k]}</span></div>`).join('')}</div>
      <div class="nm">${esc(s.name)} ${S.defaultStyle === s.id ? '<span class="chip on">Par défaut</span>' : ''}</div><div class="meta">${by[s.by]}${s.when ? ` · ${s.when}` : ''} · ${esc(s.note)}</div>
      ${s.used ? `<div class="meta">Dans ${s.used} vidéo${s.used > 1 ? 's' : ''}</div>` : ''}
      <div class="acts"><a class="btn sm" href="#mise-en-page">Retoucher</a>${S.defaultStyle === s.id ? '' : `<button class="btn sm quiet" data-default="${s.id}">Par défaut</button>`}<button class="btn sm quiet">Dupliquer</button><button class="btn sm quiet danger">${ic('trash', 13)}</button></div></div>`;
    const cv = (kind) => R.screen({ elements: kind === 'dessin' ? D.coverDesign : D.projectStyles[0].screens.hook, content: contentFor(0), bg: kind === 'dessin' ? null : D.src(post.scenes[0].img), bgColor: kind === 'dessin' ? 'sombre' : null, b, src: D.src, k: 0.09 });
    const page = `<div class="ph"><div><span class="eyebrow">Identité</span><h1>Styles vidéo</h1>
        <p class="lead">La façon d’écrire le texte sur tes vidéos : où il se place, dans un encadré ou non, la police, le mot mis en valeur, la façon dont il apparaît. Un style a trois écrans (accroche, scènes, écran de fin) faits d’éléments que tu déplaces à la main, comme une diapositive de carrousel. Il prend les couleurs et les polices de la charte.</p></div>
        <button class="btn primary">${ic('sparkles', 14)} Créer avec Iris</button></div>
      <div class="idnav">${['Couleurs', 'Polices', 'Logo et signature', 'Fonds des visuels', 'Mises en page', 'Styles vidéo', 'Ton'].map((x) => `<span class="chip ${x === 'Styles vidéo' ? 'on' : ''}">${x}</span>`).join('')}</div>
      <section class="block"><h2>Ce qu’Iris peut faire</h2><div class="radios">
        ${radio('libre', 'Composer un style quand on le lui demande', 'Décris-le, ou joins une capture ou une vidéo que tu aimes : Iris le refait en éléments et te propose de le garder. Elle ne change jamais de style toute seule.')}
        ${radio('strict', 'S’en tenir aux styles du projet', 'Pour rester très reconnaissable : Iris ne change que les textes.')}
      </div></section>
      <section class="block"><h2>Les styles du projet <span class="c">${D.projectStyles.length}</span></h2>
        <div class="tgrid wide">${D.projectStyles.map(card).join('')}
          <button class="tcard card new">${ic('sparkles', 20)}<b>Créer avec Iris</b><span class="hint">« Texte en bas dans un bandeau rose, mot clé entouré à la main. » Ou dépose une capture d’un Reel que tu aimes.</span></button></div></section>
      <section class="block"><h2>Styles de départ <span class="c">${D.base.length}</span></h2><p class="hint">Les modèles d’aujourd’hui (Classique, Récit, Liste…), devenus des styles qu’on peut retoucher, aux couleurs du projet.</p>
        <div class="tgrid wide">${D.base.map(card).join('')}</div></section>
      <section class="block"><h2>Couverture des Reels</h2><p class="hint">Ce que l’app prépare pour chaque nouvelle vidéo ; tu la changes vidéo par vidéo dans Publication.</p>
        <div class="cover-defaults">
          <div class="cdef ${S.coverDefault === 'dessin' ? 'on' : ''}" data-cover-default="dessin">${cv('dessin')}<div>${radio('dessin', 'Une couverture dessinée (conseillé)', 'L’accroche en grand sur le visuel de la scène 1, dans la zone que montre la grille du profil.', 'data-cover-default', S.coverDefault)}</div></div>
          <div class="cdef ${S.coverDefault === 'image' ? 'on' : ''}" data-cover-default="image">${cv('image')}<div>${radio('image', 'Une image de la vidéo, à 1 s', 'Le premier écran avec l’accroche, tel quel.', 'data-cover-default', S.coverDefault)}</div></div>
        </div></section>`;
    return `<div class="app" style="--pc:${D.project.color}">${rail()}${side}<div class="zone"><header class="top"><span class="crumb">${esc(D.project.name)} / Identité / <b>Styles vidéo</b></span><span class="sp"></span>
      <span class="auto-pill"><span class="okdot"></span><b>Je valide chaque post</b> · rien ne part sans toi</span></header><main class="page" id="page">${page}</main></div></div>`;
  }

  // ---------------------------------------------------------------- tiroir et dock
  function drawer() {
    if (!S.drawer) return '';
    const li = (a) => `<ul>${a.map((x) => `<li>${x}</li>`).join('')}</ul>`;
    const sample = { style: 'carnet', screens: { hook: S.look.hook.map(({ id, ...e }) => e) } };
    return `<div class="drawer-bg" data-drawer></div><aside class="drawer"><button class="btn icon quiet x" data-drawer>${ic('x', 16)}</button>
      <span class="eyebrow">Ce qui change</span><h1 style="font-size:22px">Le texte des vidéos, libre comme un carrousel</h1>
      <h3>Le problème</h3><p class="before">Le texte d’une vidéo suit un des 6 modèles, aux places prévues : en haut ou en bas, dans une carte claire ou sombre. Pour un autre style (le mot « élèves » souligné à la main), Claude devait écrire un montage en code : invisible, impossible à retoucher, et perdu à une mise à jour.</p>
      <h3>Dans l’Atelier</h3>${li([
        'Un onglet « Mise en page » : l’aperçu s’arrête sur l’écran ouvert et chaque texte se déplace, s’agrandit, se tourne à la souris ; double-clic pour l’écrire sur place.',
        'Pour chaque texte : police, taille, couleur de la charte, encadré (aucun, contour, carte, pastille, bandeau, surligné), mot en valeur (couleur, surligné, souligné à la main, entouré, dans la police des titres) et apparition (fondu, montée, mot à mot, machine à écrire).',
        'On ajoute un texte libre, un scotch, une flèche dessinée, le logo.',
        'Ce qu’on change vaut pour toutes les scènes, ou pour cette scène seulement (un texte à déplacer devant un visage).',
        'Les zones grisées sont celles qu’Instagram et TikTok recouvrent (boutons, légende).',
        'Le texte reste celui de la vidéo : changer de style ne réécrit rien, et Iris peut toujours corriger une faute.',
      ])}
      <h3>Les styles du projet</h3>${li([
        'Un style = trois écrans (accroche, scènes, écran de fin). Les 6 modèles d’aujourd’hui deviennent des styles de départ.',
        'Retouché pour une vidéo, un style peut être enregistré pour le projet, ou comme nouveau style. Iris en compose un quand on le lui demande, d’après une description ou une image de référence ; ton montage « carnet » devient ainsi le style « Carnet ».',
        'Identité › Styles vidéo les range, avec le style par défaut et ce qu’Iris a le droit de faire.',
      ])}
      <h3>La couverture du Reel</h3>${li([
        'Dans Publication : une image de la vidéo (l’instant que tu choisis) ou une couverture dessinée, retouchable comme un écran, avec le cadre que garde la grille du profil (3:4).',
        'L’aperçu « Sur ton profil » la montre à côté de tes derniers posts.',
        'Publié à la main : la couverture arrive dans Photos à côté de la vidéo. Compte relié : l’app l’envoie avec le Reel.',
      ])}
      <h3>Ce que la vidéo garde</h3><p class="hint">Le style de la vidéo, écrit dans son fichier, à côté de ses scènes :</p><pre>${esc(JSON.stringify(sample, null, 1))}</pre>
      <h3>Ce qui ne change pas</h3>${li(['L’aperçu et la vidéo montée utilisent le même rendu.', 'Visuels, clips, durées, voix off, musique, légende et validation.', 'Rien n’appelle Iris tout seul : un style ou une couverture se compose quand tu le demandes.'])}
    </aside>`;
  }

  const dock = () => `<div class="dock"><span class="tag">Maquette</span>
    <button class="${S.mode === 'mise-en-page' ? 'on' : ''}" data-mode="mise-en-page">Mise en page de la vidéo</button>
    <button class="${S.mode === 'couverture' ? 'on' : ''}" data-mode="couverture">Couverture du Reel</button>
    <button class="${S.mode === 'styles' ? 'on' : ''}" data-mode="styles">Identité › Styles vidéo</button>
    <span class="sep"></span><button class="${S.drawer ? 'on' : ''}" data-drawer>${ic('info', 14)} Ce qui change</button></div>`;

  function renderAll() {
    const app = $('#app');
    if (S.mode === 'styles') {
      app.innerHTML = stylesPage() + dock() + drawer();
      return;
    }
    app.innerHTML = `<div class="app is-editor" style="--pc:${D.project.color}">${rail()}<div class="ed"><header class="ed-top" id="ed-top"></header>
      <div class="ed-body"><section class="ed-chat" id="chat" aria-label="Conversation"></section><section class="ed-stage" id="stage" aria-label="Aperçu"></section><aside class="ed-panel" id="panel" aria-label="Réglages"></aside></div></div></div>${dock()}${drawer()}`;
    renderChat();
    renderEditor();
  }

  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    S.drawer = h.endsWith('/notes');
    const m = h.replace(/\/notes$/, '') || 'mise-en-page';
    S.mode = ['mise-en-page', 'couverture', 'styles'].includes(m) ? m : 'mise-en-page';
    if (S.playing) play();
    S.editCover = false;
    S.sel = null;
    if (S.mode === 'couverture') S.tab = 'pub';
    if (S.mode === 'mise-en-page') {
      S.tab = 'layout';
      if (!S.sel) S.sel = S.look.hook.find((e) => e.role === 'accroche')?.id || null;
    }
    renderAll();
  }

  // ---------------------------------------------------------------- événements
  document.addEventListener('pointerdown', onDown);
  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
  document.addEventListener('dblclick', (ev) => {
    if (!editable()) return;
    const n2 = ev.target.closest('.vs [data-el]');
    const e = n2 && elementsFor(S.idx).find((x) => x.id === n2.dataset.el);
    if (e && e.type === 'text') startEdit(e.id);
  });
  document.addEventListener('keydown', (ev) => {
    if (S.editing) {
      if (ev.key === 'Escape') ev.target.blur();
      return;
    }
    if (ev.target.closest('input, textarea, select')) return;
    if ((ev.metaKey || ev.ctrlKey) && ev.key === 'z') {
      ev.preventDefault();
      undo();
    } else if ((ev.key === 'Backspace' || ev.key === 'Delete') && cur() && editable()) removeSel();
    else if (ev.key === ' ' && S.mode !== 'styles' && !S.editCover) {
      ev.preventDefault();
      play();
    }
  });
  document.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.matches('[data-p-rot]')) {
      const e = cur();
      if (!e) return;
      if (!t._touched) {
        touch();
        t._touched = true;
      }
      cur().rot = Number(t.value);
      const nd = node(cur().id);
      if (nd) nd.style.cssText = R.place(cur(), b);
      t.nextElementSibling.textContent = `${t.value}°`;
      overlay();
    } else if (t.matches('[data-cover-range]')) {
      S.coverAt = Number(t.value);
      t.nextElementSibling.textContent = fmt(S.coverAt);
      clearTimeout(t._r);
      t._r = setTimeout(() => {
        renderPanel();
        renderStage();
      }, 120);
    } else if (t.matches('[data-hook]')) post.hook = t.value;
    else if (t.matches('[data-scene-text]')) post.scenes[Number(t.dataset.sceneText)].text = t.value;
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.matches('[data-p-markfont]')) setProp((e) => (e.mark = { ...(e.mark || { style: 'couleur' }), font: t.checked ? 'titre' : undefined }));
    else if (t.matches('[data-hook], [data-scene-text]')) renderStage();
  });
  document.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const ta = $('#composer');
    const text = ta.value.trim();
    if (!text) return;
    S.msgs.push({ who: 'me', text });
    S.msgs.push({ who: 'iris', text: 'C’est une maquette : dans l’app, Iris retouche le style ou la couverture d’après ta demande, sans rien valider à ta place.' });
    renderChat();
  });
  document.addEventListener('click', (ev) => {
    const q = (s) => ev.target.closest(s);
    if (q('[data-mode]')) return void (location.hash = `#${q('[data-mode]').dataset.mode}${S.drawer ? '/notes' : ''}`);
    if (q('[data-drawer]')) return void (location.hash = `#${S.mode}${S.drawer ? '' : '/notes'}`);
    if (q('[data-tab]')) {
      S.tab = q('[data-tab]').dataset.tab;
      S.editCover = false;
      if (S.tab !== 'layout') S.sel = null;
      if (S.playing) play();
      return renderEditor();
    }
    if (q('[data-play]')) return play();
    if (q('[data-go]')) return go(Number(q('[data-go]').dataset.go));
    if (q('[data-undo]')) return undo();
    if (q('[data-screen]')) {
      const k = q('[data-screen]').dataset.screen;
      return go(k === 'hook' ? 0 : k === 'end' ? n() : S.idx > 0 && S.idx < n() ? S.idx : 1);
    }
    if (q('[data-scope]')) {
      S.scope = q('[data-scope]').dataset.scope;
      return renderPanel();
    }
    if (q('[data-unown]')) {
      push();
      delete S.overrides[S.idx];
      S.sel = null;
      return renderEditor();
    }
    if (q('[data-style]')) {
      const st = styleOf(q('[data-style]').dataset.style);
      push();
      post.style = st.id;
      S.look = R.clone(st.screens);
      S.endBg = st.endBg;
      S.overrides = {};
      S.dirty = false;
      S.sel = null;
      toast(`Style « ${esc(st.name)} » : le texte de la vidéo ne change pas, seule sa façon de s’afficher.`);
      return renderEditor();
    }
    if (q('[data-save-style]')) {
      styleOf(post.style).screens = R.clone(S.look);
      S.dirty = false;
      toast(`Style « ${esc(styleOf(post.style).name)} » enregistré : les prochaines vidéos le prennent ainsi.`);
      return renderEditor();
    }
    if (q('[data-new-style]')) {
      const s = { id: R.uid(), name: `${styleOf(post.style).name} (2)`, by: 'toi', when: 'à l’instant', used: 1, note: 'Enregistré depuis une vidéo.', screens: R.clone(S.look), endBg: S.endBg };
      D.projectStyles.push(s);
      post.style = s.id;
      S.dirty = false;
      toast(`Nouveau style « ${esc(s.name)} » dans Identité › Styles vidéo.`);
      return renderEditor();
    }
    if (q('[data-reset-style]')) {
      push();
      S.look = R.clone(styleOf(post.style).screens);
      S.dirty = false;
      S.sel = null;
      return renderEditor();
    }
    if (q('[data-lyr]')) {
      S.sel = q('[data-lyr]').dataset.lyr;
      return renderEditor();
    }
    if (q('[data-add]')) return addElement(q('[data-add]').dataset.add);
    if (q('[data-p-remove]')) return removeSel();
    if (q('[data-p-font]')) return setProp((e) => (e.font = q('[data-p-font]').dataset.pFont));
    if (q('[data-p-size]')) return setProp((e) => (e.size = Math.max(20, e.size + Number(q('[data-p-size]').dataset.pSize))));
    if (q('[data-p-weight]')) return setProp((e) => (e.weight = Number(q('[data-p-weight]').dataset.pWeight)));
    if (q('[data-p-color]')) return setProp((e) => (e.color = q('[data-p-color]').dataset.pColor));
    if (q('[data-p-align]')) return setProp((e) => (e.align = q('[data-p-align]').dataset.pAlign));
    if (q('[data-p-bg]')) return setProp((e) => {
      const v = q('[data-p-bg]').dataset.pBg;
      e.bg = v === 'aucun' ? null : { style: v, color: e.bg?.color || (v === 'contour' ? 'encre' : 'papier') };
    });
    if (q('[data-p-bgcolor]')) return setProp((e) => (e.bg = { ...e.bg, color: q('[data-p-bgcolor]').dataset.pBgcolor }));
    if (q('[data-p-mark]')) return setProp((e) => (e.mark = { ...(e.mark || {}), style: q('[data-p-mark]').dataset.pMark }));
    if (q('[data-p-markcolor]')) return setProp((e) => (e.mark = { ...(e.mark || { style: 'couleur' }), color: q('[data-p-markcolor]').dataset.pMarkcolor }));
    if (q('[data-p-anim]')) {
      const v = q('[data-p-anim]').dataset.pAnim;
      setProp((e) => (e.anim = v === 'aucune' ? null : { effect: v, by: e.anim?.by || 'tout' }));
      return previewAnim();
    }
    if (q('[data-p-by]')) {
      setProp((e) => (e.anim = { ...e.anim, by: q('[data-p-by]').dataset.pBy }));
      return previewAnim();
    }
    if (q('[data-cover-kind]')) {
      S.coverKind = q('[data-cover-kind]').dataset.coverKind;
      return renderEditor();
    }
    if (q('[data-cover-at]')) {
      S.coverAt = Number(q('[data-cover-at]').dataset.coverAt);
      return renderEditor();
    }
    if (q('[data-cover-edit]')) {
      S.editCover = true;
      S.sel = S.cover.find((e) => e.role === 'accroche')?.id || null;
      return renderEditor();
    }
    if (q('[data-cover-done]')) {
      S.editCover = false;
      S.sel = null;
      return renderEditor();
    }
    if (q('[data-cover-reset]')) {
      push();
      S.cover = R.clone(D.coverDesign);
      return renderEditor();
    }
    if (q('[data-freedom]')) {
      S.freedom = q('[data-freedom]').dataset.freedom;
      return renderAll();
    }
    if (q('[data-default]')) {
      S.defaultStyle = q('[data-default]').dataset.default;
      return renderAll();
    }
    if (q('[data-cover-default]')) {
      S.coverDefault = q('[data-cover-default]').dataset.coverDefault;
      return renderAll();
    }
  });

  /** Rejoue l'apparition de l'écran ouvert, pour voir l'effet qu'on vient de choisir. */
  function previewAnim() {
    const h = host();
    if (!h) return;
    const k = scale();
    h.querySelector('.vs-wrap').outerHTML = screenOf(S.idx, { k, play: true, safe: true });
    overlay();
  }

  window.addEventListener('resize', () => S.mode !== 'styles' && renderStage());
  window.addEventListener('hashchange', route);
  route();
})();
