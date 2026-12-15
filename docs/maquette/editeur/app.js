/* Maquette de l'éditeur : l'état, la scène (diapositive, calques, pellicule), la barre du haut, les évènements.
   Trois niveaux, jamais mélangés : le contenu entier › une diapositive (écran, scène) › un calque. */
(function () {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const X = {
    type: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
    shapes: '<path d="M8.3 10a.7.7 0 0 1-.6-1.1l3.7-6a.7.7 0 0 1 1.2 0l3.7 6a.7.7 0 0 1-.6 1.1z"/><rect x="3" y="14" width="7" height="7" rx="1"/><circle cx="17.5" cy="17.5" r="3.5"/>',
    leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.4 5.2-6"/>',
    unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.8-1"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    eyeOff: '<path d="M9.9 4.2A10 10 0 0 1 12 4c7 0 10 8 10 8a13 13 0 0 1-1.7 2.7M6.6 6.6A13 13 0 0 0 2 12s3 8 10 8a9.7 9.7 0 0 0 5.4-1.6M2 2l20 20"/>',
    up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
    dup: '<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2M15 12v6M12 15h6"/>',
    pL: '<path d="M4 2v20M8 6h12v4H8zM8 14h8v4H8z"/>', pC: '<path d="M12 2v20M6 6h12v4H6zM8 14h8v4H8z"/>', pR: '<path d="M20 2v20M4 6h12v4H4zM8 14h8v4H8z"/>',
    pT: '<path d="M2 4h20M6 8h4v12H6zM14 8h4v8h-4z"/>', pM: '<path d="M2 12h20M6 6h4v12H6zM14 8h4v8h-4z"/>', pB: '<path d="M2 20h20M6 4h4v12H6zM14 8h4v8h-4z"/>',
    file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
    hand: '<path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.4l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15"/>',
    sticker: '<path d="M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z"/><path d="M15 3v4a2 2 0 0 0 2 2h4M8 13h.01M16 13h.01M10 16a3.5 3.5 0 0 0 4 0"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    edit: '<path d="M12 20h9"/><path d="M16.4 3.6a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  };
  const ic = (n, s = 16) => (X[n] ? `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${X[n]}</svg>` : window.ic(n, s));

  const S = { fmt: 'carousel', mode: 'edit', slide: 1, el: null, level: 'slide', sheet: null, sheetFor: '', chat: true, notes: false, ownScene: { 2: true },
    // Identité et modèles ; l'éditeur d'un modèle (type de diapositive choisi, calque, niveau, aperçu).
    view: 'editor', fam: 'slides', kindF: '', newMenu: false, tpl: 'enigme', ttype: 0, tel: null, tlevel: 'whole', tview: 'exemple', from: 'studio' };
  const F = () => ED.formats[S.fmt];
  const video = () => S.fmt === 'video';
  const count = () => (video() ? F().scenes.length + 1 : F().slides?.length ?? 0);
  /** L'écran de la vidéo : l'accroche (scène 1), les scènes, l'écran de fin. */
  const screen = (i = S.slide) => (i === 0 ? 'hook' : i >= F().scenes.length ? 'end' : 'scene');
  const unitName = (i = S.slide) => {
    if (S.fmt === 'image') return 'L’image';
    if (!video()) return `${F().unit} ${i + 1}`;
    return i === 0 ? 'Accroche · scène 1' : i >= F().scenes.length ? 'Écran de fin' : `Scène ${i + 1}`;
  };
  const slideOf = (i = S.slide) => (video() ? { bg: { kind: 'photo', src: i >= F().scenes.length ? 'q-trone.jpg' : F().scenes[i].src, veil: i >= F().scenes.length ? 0.7 : 0.15 }, dur: F().scenes[i]?.dur } : F().slides[i]);
  /** Les calques de l'écran affiché ; dans une vidéo, l'accroche et le texte des scènes viennent de la vidéo. */
  const elsOf = (i = S.slide) => {
    if (!video()) return F().slides?.[i]?.els ?? [];
    const sc = screen(i);
    return F().screens[sc].map((e) => (sc === 'hook' && e.role === 'title' ? { ...e, text: F().hook }
      : sc === 'scene' && e.role === 'text' ? { ...e, text: F().scenes[i].text }
      : sc === 'scene' && e.role === 'number' ? { ...e, text: String(i + 1) } : e));
  };
  const curEl = () => elsOf().find((e) => e.id === S.el) ?? null;
  const ROLE = { title: 'Titre', text: 'Texte', kicker: 'Surtitre', image: 'Image', logo: 'Logo', handle: 'Compte', number: 'Numéro', deco: 'Forme', sticker: 'Sticker' };
  const elName = (e) => {
    if (video() && e.role === 'title') return screen() === 'end' ? 'Titre de fin' : 'Accroche';
    if (video() && e.role === 'text') return screen() === 'end' ? 'Lignes de fin' : 'Texte de la scène';
    if (e.type === 'sticker') return `Sticker ${slideOf().sticker?.kind.toLowerCase() ?? ''}`.trim();
    return ED.usage.fieldName(e.id) ?? ROLE[e.role] ?? 'Texte libre';
  };
  const plain = (s) => String(s ?? '').replace(/\*+/g, '');
  const elShort = (e) => (e.type === 'text' ? plain(e.text).slice(0, 34) : e.type === 'image' ? (e.src === '@logo' ? 'logo du projet' : ED.MEDIA.find(([f]) => f === e.src)?.[1] ?? '') : '');
  const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<mark>$1</mark>').replace(/\*(.+?)\*/g, '<mark>$1</mark>').replace(/\n/g, '<br>');

  // ---------------------------------------------------------------- scène

  let P = null;
  let SL = null; // la diapositive en train d'être dessinée
  function elHtml(e, k, interactive) {
    const pos = `left:${e.x}%;top:${e.y}%;width:${e.w}%;height:${e.h}%`;
    const sel = interactive && S.el === e.id ? ' sel' : '';
    const data = interactive ? ` data-el="${e.id}"` : '';
    const tag = sel ? `<span class="el-tag">${esc(elName(e))}</span><i class="hd nw"></i><i class="hd ne"></i><i class="hd sw"></i><i class="hd se"></i>` : '';
    if (e.type === 'image') {
      const src = e.src === '@logo' ? ED.img('q-icone.jpg') : ED.img(e.src);
      return `<div class="el im ${e.frame} ${e.src === '@logo' ? 'logo' : ''}${sel}"${data} style="${pos}"><img src="${src}" alt="">${tag}</div>`;
    }
    if (e.type === 'shape') return `<div class="el sh${sel}"${data} style="${pos};background:${P.pal[e.color]}">${tag}</div>`;
    if (e.type === 'sticker') {
      const s = SL.sticker;
      return `<div class="el stk${sel}"${data} style="${pos};font-size:${30 * k}px"><b>${esc(s.text)}</b>${s.options.map((o) => `<span>${esc(o)}</span>`).join('')}${tag}</div>`;
    }
    const fam = e.font === 'titre' ? P.titre : P.texte;
    const bg = e.bg === 'carte' ? `background:${P.pal.papier};color:${P.pal.sombre};padding:${18 * k}px ${24 * k}px;border-radius:${14 * k}px;height:auto`
      : e.bg === 'bandeau' ? `background:${P.pal.accent};color:#fff;padding:${14 * k}px ${22 * k}px;height:auto` : '';
    return `<div class="el tx${sel}"${data} style="${pos};font-size:${e.size * k}px;font-family:${fam};color:${P.pal[e.color] ?? '#fff'};text-align:${e.align};font-weight:${e.font === 'titre' ? P.tw : P.xw};${bg}">${rich(e.text) || '<span class="faint">(pas de texte)</span>'}${tag}</div>`;
  }

  function slideHtml(i, H, interactive) {
    const f = F();
    const w = video() ? 1080 : f.w;
    const h = video() ? 1920 : f.h;
    const k = H / h;
    const s = slideOf(i);
    P = ED.identity(video() ? 'video' : 'slides');
    SL = s;
    const bg = s.bg.kind === 'photo'
      ? `<img class="sl-bg" src="${ED.img(s.bg.src)}" alt=""><i class="sl-veil" style="opacity:${s.bg.veil}"></i>`
      : '';
    const fill = s.bg.kind === 'color' ? `background:${P.pal[s.bg.color]};` : '';
    const scope = interactive && !S.el && S.level === 'slide' ? ' scope' : interactive && S.el ? ' dim' : '';
    const tag = interactive && !S.el && S.level === 'slide' ? `<span class="sl-tag">${esc(unitName(i))}</span>` : '';
    return `<div class="sl${scope}" ${interactive ? 'data-slide-bg' : ''} style="width:${Math.round(w * k)}px;height:${Math.round(H)}px;${fill}--mk:${P.pal.vive}">${bg}
      ${elsOf(i).filter((e) => !e.hidden).map((e) => elHtml(e, k, interactive)).join('')}${tag}</div>`;
  }

  function stripHtml() {
    if (S.fmt === 'image' || S.fmt === 'text') return '';
    const all = S.level === 'content' && S.mode === 'edit';
    if (video()) {
      const sc = F().scenes;
      const total = sc.reduce((a, b) => a + b.dur, 0) + 2.5;
      const block = (i, label, dur, src) => `<button class="tl-b ${S.slide === i ? 'on' : ''} ${all ? 'all' : ''}" data-go="${i}" style="flex:${dur}">
        <img src="${ED.img(src)}" alt=""><span>${label}</span><small>${dur.toFixed(1).replace('.', ',')} s</small></button>`;
      return `<div class="tl"><div class="tl-head"><button class="btn icon sm" aria-label="Lecture">${ic('play', 14)}</button><span class="num faint">0:03 / 0:${Math.round(total)}</span><span class="grow"></span><span class="faint">Glisse une scène pour la déplacer</span></div>
        <div class="tl-row">${sc.map((s, i) => block(i, i === 0 ? 'Accroche' : `Scène ${i + 1}`, s.dur, s.src)).join('')}${block(sc.length, 'Fin', 2.5, 'q-trone.jpg')}</div></div>`;
    }
    const thumbs = F().slides.map((s, i) => `<button class="th ${S.slide === i ? 'on' : ''} ${all ? 'all' : ''}" data-go="${i}" title="${F().unit} ${i + 1}">${slideHtml(i, 74, false)}<span class="th-n">${i + 1}</span>
      ${s.dur ? `<span class="th-a" title="Animée">${ic('play', 9)}</span>` : ''}${s.problem ? `<span class="th-w" title="${esc(s.problem)}">!</span>` : ''}</button>`).join('');
    return `<div class="strip">${thumbs}<button class="th add" data-toast="${F().unit} ajoutée après la ${S.slide + 1}">${ic('plus', 18)}</button></div>`;
  }

  function stageHtml() {
    if (S.fmt === 'text') return textPreview();
    const H = Math.max(360, Math.min(window.innerHeight - 56 - 66 - 46 - (video() ? 120 : 112) - 40, video() ? 620 : 560));
    const n = count();
    const ti = ED.usage.typeOf();
    const kind = video() ? '' : ti == null ? 'libre' : ED.TPL[ED.USE[S.fmt].tpl].types[ti].name;
    const tools = S.fmt === 'image' ? `<span class="tl-name">Post image · ${esc(kind)}</span>`
      : `<button class="btn icon sm ghost" data-go="${S.slide - 1}" ${S.slide > 0 ? '' : 'disabled'}>${ic('chevL', 14)}</button>
        <span class="tl-name">${esc(unitName())} <span class="faint">/ ${n}</span>${video() ? '' : ` · ${esc(kind)}`}</span>
        <button class="btn icon sm ghost" data-go="${S.slide + 1}" ${S.slide < n - 1 ? '' : 'disabled'}>${ic('chevR', 14)}</button>`;
    const anim = slideOf().dur ? `<button class="btn sm ghost" data-toast="Lecture des apparitions">${ic('play', 13)} Lire · ${String(slideOf().dur).replace('.', ',')} s</button>` : '';
    const all = S.level === 'content' && S.mode === 'edit' ? `<span class="all-tag">${ic(F().icon, 13)} ${video() ? 'Toute la vidéo' : `Tout le ${F().label.toLowerCase()}`}</span>` : '';
    return `<div class="tools">${tools}<span class="grow"></span>${anim}<button class="btn sm ghost" data-toast="Clique sur l’image : ton retour part dans le message à Iris">${ic('comment', 13)} Commenter</button></div>
      <div class="stage-box">${all}${slideHtml(S.slide, H, S.mode === 'edit')}</div>${stripHtml()}`;
  }

  function textPreview() {
    const f = F();
    const body = f.body.length > 210 ? `${esc(f.body.slice(0, 210)).replace(/\n/g, '<br>')}… <span class="link">voir plus</span>` : esc(f.body).replace(/\n/g, '<br>');
    return `<div class="li"><header><span class="li-av">TA</span><span><b>Thomas Ailleaume</b><small>Mar. 08:00 · visible par tous</small></span></header>
      <p>${body}</p><button class="li-add" data-sheet="media" data-for="l’image du post">${ic('image', 14)} Ajouter une image</button>
      <footer><span>J’aime</span><span>Commenter</span><span>Republier</span><span>Envoyer</span></footer></div>
      <p class="faint li-hint">Aperçu approché de LinkedIn : ce qui est au-dessus de « voir plus » est ce que tout le monde lit.</p>`;
  }

  // ---------------------------------------------------------------- page

  const FORMATS = [['carousel', 'Carrousel'], ['image', 'Post image'], ['story', 'Story'], ['video', 'Vidéo'], ['text', 'Post texte']];

  const VIEWS = [['editor', 'Éditeur de contenu'], ['studio', 'Identité et modèles'], ['tpl', 'Un modèle']];
  const MODELS = [['enigme', 'Énigme (carrousel)'], ['affiche', 'Affiche (image)'], ['vote', 'Vote (story)'], ['v_enigme', 'Énigme (vidéo)']];

  function mqHtml() {
    const sub = S.view === 'editor' ? `format : <div class="seg">${FORMATS.map(([k, l]) => `<button class="${S.fmt === k ? 'on' : ''}" data-fmt="${k}">${l}</button>`).join('')}</div>`
      : S.view === 'tpl' ? `modèle : <div class="seg">${MODELS.map(([k, l]) => `<button class="${S.tpl === k ? 'on' : ''}" data-tpl-open="${k}">${l}</button>`).join('')}</div>` : '';
    return `<div class="mq">${ic('info', 14)} Maquette · <div class="seg">${VIEWS.map(([k, l]) => `<button class="${S.view === k ? 'on' : ''}" data-view="${k}">${l}</button>`).join('')}</div>${sub}
      <span class="grow"></span><button class="btn sm ghost" data-notes>${S.notes ? 'Fermer les notes' : 'Ce qui change'}</button>
      <button class="btn sm ghost" data-theme-toggle>${ic('eye', 13)} Clair / sombre</button></div>`;
  }

  function topHtml() {
    const f = F();
    return `<header class="top"><button class="btn ghost sm">${ic('chevL', 15)} Contenus</button>
      <input class="top-title" value="${esc(f.title)}" aria-label="Titre du contenu">
      <button class="chip line">${ic(f.icon, 13)} ${f.label} ${ic('chevD', 12)}</button><span class="chip">${esc(f.net)}</span><span class="chip you">${esc(f.step)}</span>
      <span class="grow"></span><span class="faint" style="font-size:12px">Enregistré</span>
      <button class="btn icon sm ghost" title="Annuler (⌘Z)">${ic('undo', 15)}</button><button class="btn icon sm ghost" title="Rétablir">${ic('redo', 15)}</button>
      <button class="btn sm ghost">Versions ${ic('chevD', 12)}</button><button class="btn icon sm ghost" title="Télécharger, supprimer…">${ic('more', 16)}</button>
      <button class="btn primary sm">${ic('check', 14)} Valider ${ic('chevD', 12)}</button></header>`;
  }

  const chatHtml = () => `<aside class="chat ${S.chat ? '' : 'closed'}"><header><b>Iris</b><button class="btn icon sm ghost" data-chat title="${S.chat ? 'Replier' : 'Ouvrir'} la discussion">${ic(S.chat ? 'chevL' : 'comment', 14)}</button></header>
    ${S.chat ? `<div class="msgs"><p class="m you">Raccourcis le texte du bouffon, il dépasse.</p><p class="m iris">C’est fait : 18 mots au lieu de 31. Le reste du carrousel n’a pas bougé.</p></div>` : ''}</aside>`;

  function askHtml() {
    const e = S.mode === 'edit' ? curEl() : null;
    const about = e ? `${elName(e)} « ${elShort(e) || unitName()} »` : S.level === 'slide' && S.mode === 'edit' && S.fmt !== 'text' ? unitName() : '';
    return `<form class="ask" data-ask><span class="iris-dot"></span>
      ${about ? `<span class="chip ask-about ${e ? 'about-el' : 'about-sl'}">à propos de : ${esc(about)} <button type="button" data-crumb="${e ? 'slide' : 'content'}" aria-label="Retirer">${ic('x', 11)}</button></span>` : ''}
      <input placeholder="${about ? 'Ce qu’Iris doit changer ici…' : 'Demande une retouche à Iris…'}" aria-label="Demander à Iris">
      ${['Plus court', 'Plus mystérieux', 'Autre visuel'].map((s) => `<button type="button" class="chip line" data-toast="Iris : « ${s} »${about ? ` sur ${esc(about)}` : ''}">${s}</button>`).join('')}
      <button class="btn icon primary sm" aria-label="Envoyer">${ic('send', 14)}</button></form>`;
  }

  function render() {
    document.documentElement.dataset.theme = S.theme ?? 'dark';
    ED.usage.set(api);
    if (S.view === 'studio') return void ($('#app').innerHTML = `<div class="ed view-studio">${mqHtml()}${ED.studio(api)}${S.notes ? ED.notes() : ''}</div>`);
    if (S.view === 'tpl') return void ($('#app').innerHTML = `<div class="ed view-tpl">${mqHtml()}${ED.tplEditor(api)}${S.notes ? ED.notes() : ''}</div>`);
    $('#app').innerHTML = `<div class="ed fmt-${S.fmt}">${mqHtml()}${topHtml()}
      <div class="body">${chatHtml()}<main class="stage" data-stage>${stageHtml()}</main>
        <aside class="panel">${S.mode === 'pub' ? ED.publication(api) : ED.panel(api)}${S.sheet ? ED.sheet(api) : ''}</aside></div>
      ${askHtml()}${S.notes ? ED.notes() : ''}</div>`;
  }

  function toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.className = 'on';
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (t.className = ''), 2600);
  }

  /** Remonter d'un niveau : calque › diapositive › contenu. */
  function up() {
    if (S.view === 'tpl') return ED.tplUp(S), render();
    if (S.view === 'studio') return (S.newMenu = false), render();
    if (S.sheet) S.sheet = null;
    else if (S.el) S.el = null;
    else if (S.level === 'slide' && S.fmt !== 'image' && S.fmt !== 'text') S.level = 'content';
    render();
  }

  document.addEventListener('click', (ev) => {
    const t = ev.target;
    const q = (s) => t.closest(s);
    if (q('[data-fmt]')) {
      S.fmt = q('[data-fmt]').dataset.fmt;
      Object.assign(S, { slide: S.fmt === 'carousel' ? 1 : S.fmt === 'video' ? 2 : 0, el: null, level: S.fmt === 'text' ? 'content' : 'slide', sheet: null, mode: 'edit' });
      return render();
    }
    if (q('[data-notes]')) return (S.notes = !S.notes), render();
    if (onModels(q)) return;
    if (q('[data-theme-toggle]')) return (S.theme = S.theme === 'light' ? 'dark' : 'light'), render();
    if (q('[data-chat]')) return (S.chat = !S.chat), render();
    if (q('[data-mode]')) return (S.mode = q('[data-mode]').dataset.mode), (S.sheet = null), render();
    if (q('[data-sheet-close]')) {
      S.sheet = null;
      render();
      return q('[data-toast]') && toast(q('[data-toast]').dataset.toast);
    }
    if (q('[data-sheet]')) return Object.assign(S, { sheet: q('[data-sheet]').dataset.sheet, sheetFor: q('[data-sheet]').dataset.for ?? '' }), render();
    if (q('[data-toast]')) return toast(q('[data-toast]').dataset.toast);
    const crumb = q('[data-crumb]')?.dataset.crumb;
    if (crumb) return Object.assign(S, { el: null, level: crumb, mode: 'edit' }), render();
    if (q('[data-up]')) return up();
    const go = q('[data-go]')?.dataset.go;
    if (go !== undefined) {
      const i = Number(go);
      if (i < 0 || i >= count()) return;
      return Object.assign(S, { slide: i, el: null, level: S.mode === 'pub' ? S.level : 'slide' }), render();
    }
    const el = q('[data-el]')?.dataset.el ?? q('[data-layer]')?.dataset.layer;
    if (el && S.mode === 'edit') return Object.assign(S, { el, level: 'slide' }), render();
    if (q('[data-slide-bg]')) return Object.assign(S, { el: null, level: 'slide' }), render();
    if (q('[data-own]')) return (S.ownScene[S.slide] = q('[data-own]').dataset.own === '1'), render();
    if (q('[data-stage]') && !q('.tools, .strip, .tl') && S.mode === 'edit' && S.el) return (S.el = null), render();
  });
  /** Les vues « Identité et modèles » et « Un modèle », et les liens de l'éditeur vers elles. */
  function onModels(q) {
    const open = q('[data-tpl-open]');
    if (open) {
      const d = open.dataset;
      Object.assign(S, { from: S.view === 'editor' ? 'editor' : S.view === 'tpl' ? S.from : 'studio', view: 'tpl', tpl: d.tplOpen, sheet: null, newMenu: false,
        ttype: Number(d.ttype ?? 0), tel: d.tel ?? null, tlevel: d.ttype !== undefined ? 'type' : 'whole' });
      return render(), true;
    }
    const view = q('[data-view]');
    if (view) {
      Object.assign(S, { view: view.dataset.view, sheet: null, newMenu: false });
      if (view.dataset.fam) S.fam = view.dataset.fam;
      return render(), true;
    }
    if (S.view === 'studio') {
      const d = (q('[data-fam]') ?? q('[data-kind-f]') ?? q('[data-swatch]') ?? q('[data-vlink]') ?? q('[data-tpl-new]') ?? q('[data-new-menu]'))?.dataset;
      if (!d) return false;
      if (d.fam) S.fam = d.fam;
      if (d.kindF !== undefined) S.kindF = d.kindF;
      if (d.vlink) ED.IDENT.video.linked = d.vlink === '1';
      if (d.swatch) {
        const c = ED.IDENT[S.fam].colors.find(([k]) => k === d.swatch);
        const list = ED.SWATCH[d.swatch] ?? [c[1]];
        c[1] = list[(list.indexOf(c[1]) + 1) % list.length];
        toast('Tous les modèles de la famille suivent');
      }
      S.newMenu = d.newMenu !== undefined ? !S.newMenu : false;
      if (d.tplNew === 'contenu') Object.assign(S, { view: 'editor', fmt: 'carousel', level: 'content', el: null, mode: 'edit', sheet: 'save-model' });
      if (d.tplNew === 'vide') toast('Un modèle vide s’ouvre : ajoute ses types de diapositive');
      if (d.tplNew === 'iris') toast('Décris le modèle à Iris : elle le propose, tu valides');
      return render(), true;
    }
    if (S.view !== 'tpl') return false;
    const d = (q('[data-tview]') ?? q('[data-tkind]') ?? q('[data-tcrumb]') ?? q('[data-ttype]') ?? q('[data-tel]') ?? q('[data-tbg]') ?? q('[data-sheet]'))?.dataset;
    if (!d) {
      if (q('[data-up]')) return up(), true;
      if (q('[data-stage]') && !q('.tools, .strip') && S.tel) return (S.tel = null), render(), true;
      return false;
    }
    if (d.tview) S.tview = d.tview;
    else if (d.tkind) {
      const e = ED.TPL[S.tpl].types[S.ttype].els.find((x) => x.id === S.tel);
      if (d.tkind === 'fixed') delete e.ph;
      else e.ph = e.ph ?? ED.ROLE[e.role] ?? 'Texte';
    } else if (d.tcrumb) Object.assign(S, { tel: null, tlevel: d.tcrumb });
    else if (d.ttype !== undefined) {
      const i = Number(d.ttype);
      if (i < 0 || i >= ED.TPL[S.tpl].types.length) return true;
      Object.assign(S, { ttype: i, tel: null, tlevel: 'type' });
    } else if (d.tel) Object.assign(S, { tel: d.tel, tlevel: 'type' });
    else if (d.tbg !== undefined) Object.assign(S, { tel: null, tlevel: 'type' });
    else if (d.sheet) S.sheet = d.sheet;
    return render(), true;
  }

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !ev.target.matches('input, textarea')) up();
  });
  document.addEventListener('submit', (ev) => {
    ev.preventDefault();
    toast('Iris s’en occupe.');
  });
  window.addEventListener('resize', render);

  const api = { S, F, ic, esc, video, screen, unitName, slideOf, elsOf, curEl, elName, elShort, plain, count, slideHtml };
  window.ED.api = api;
  document.addEventListener('DOMContentLoaded', render);
})();
