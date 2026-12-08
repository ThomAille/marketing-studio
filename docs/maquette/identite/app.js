/*
 * Maquette de la page Identité repensée : la charte de tout ce que publie un projet (pas seulement ses
 * vidéos), avec l'aperçu de chacun de ses formats. Routes : #eh, #ta, #qr ; « /notes » ouvre « Ce qui change ».
 */
const { projects: P, FORMATS } = window.ID;
const { esc } = window.PV;
const S = { p: 'eh', extract: false, variant: null, drawer: false, undo: null };

const ROLES = [
  ['vive', 'Couleur vive', 'Mots en couleur, bandeau des diapositives, bordures, dernière diapositive'],
  ['accent', 'Mise en avant', 'Fonds de couleur des stories et des diapositives, surlignage'],
  ['encre', 'Encre', 'Texte sur fond clair, contour des accroches'],
  ['papier', 'Papier', 'Fonds clairs, texte sur fond sombre'],
  ['sombre', 'Fond sombre', 'Fonds sombres et voile sur les photos'],
];
const WHERE = [['fin', 'Dernière diapositive', 'carrousel'], ['coin', 'Coin des images', 'image'], ['video', 'Écran de fin des vidéos', 'video']];

const proj = () => P[S.p];
/** Les couleurs affichées : celles du projet, ou celles d'un livre quand on regarde sa déclinaison. */
const look = (p) => {
  const book = S.variant && p.books?.find((b) => b.id === S.variant);
  return book ? { ...p.brand, vive: book.colors.vive, accent: book.colors.accent } : p.brand;
};

// ---------------------------------------------------------------- coque
function shell(p, page) {
  const rail = `<nav class="rail"><span class="logo">${ic('play', 16)}</span>
    <button class="rail-btn">${ic('inbox', 19)}</button><button class="rail-btn">${ic('calendar', 19)}</button><button class="rail-btn">${ic('sparkles', 19)}</button>
    <span class="rail-sep"></span>${Object.values(P).map((x) => `<button class="rail-proj ${x.id === p.id ? 'on' : ''}" style="--pc:${x.color}" data-proj="${x.id}" title="${esc(x.name)}">${x.short}</button>`).join('')}
    <button class="rail-add">${ic('plus', 16)}</button><span class="grow"></span><button class="rail-btn">${ic('gear', 18)}</button></nav>`;
  const nav = (icon, label, on) => `<button class="nav ${on ? 'on' : ''}">${ic(icon, 16)}${label}</button>`;
  const side = `<aside class="side" style="--pc:${p.color}">
    <div class="side-head"><span class="av">${p.short}</span><div><strong>${esc(p.name)}</strong><span>${esc(p.line)}</span></div></div>
    ${nav('grid', 'Vue d’ensemble')}${nav('layers', 'Contenus')}${nav('target', 'Stratégie')}${nav('image', 'Médiathèque')}${nav('palette', 'Identité', true)}${nav('chart', 'Bilan')}${nav('sliders', 'Réglages du projet')}
    <span class="grow"></span><button class="side-foot">${ic('sparkles', 14)} Demander à Claude</button></aside>`;
  const top = `<header class="top"><span class="crumb">${esc(p.name)} / <b>Identité</b></span><span class="sp"></span>
    <span class="auto-pill"><span class="okdot"></span><b>Automatique</b> · prochaine publication mer. 08:00</span></header>`;
  return `<div class="app" style="--pc:${p.color}">${rail}${side}<div class="zone">${top}<main class="page" id="page">${page}</main></div></div>`;
}

// ---------------------------------------------------------------- sections
const sec = (icon, title, body, extra = '') => `<section class="card sec"><header class="sec-h"><h2>${ic(icon, 16)} ${title}</h2>${extra}</header>${body}</section>`;
const seg = (attr, value, label, on) => `<button class="seg ${on ? 'on' : ''}" data-${attr}="${value}">${label}</button>`;

function colors(p) {
  const ex = S.extract
    ? `<div class="extract"><p class="hint">Claude regarde l’image et propose cinq couleurs qui vont ensemble.</p>
        <div class="ex-row">${p.extract.map((x, i) => `<button class="ex" data-extract="${i}"><img src="${x.src}" alt=""><span>${esc(x.label)}</span></button>`).join('')}</div></div>`
    : '';
  const rows = ROLES.map(([k, label, use]) => `<div class="crow"><input type="color" data-color="${k}" value="${p.brand[k]}" aria-label="${label}">
      <div><strong>${label}</strong><span class="muted">${use}</span></div><input class="hex" data-hex="${k}" value="${p.brand[k]}" maxlength="7" spellcheck="false"></div>`).join('');
  const button = p.extract.length ? `<button class="btn sm quiet" data-act="extract">${ic('sparkles', 13)} Tirer les couleurs d’une image</button>` : '';
  return sec('palette', 'Couleurs', `${ex}<div class="strip">${ROLES.map(([k, label]) => `<span data-sw="${k}" style="background:${p.brand[k]}" title="${label}"></span>`).join('')}</div>${rows}`, button);
}

function fonts(p) {
  const row = (role, label, use, sample) => `<div class="frow"><p class="flabel"><strong>${label}</strong> <span class="muted">${use}</span></p>
    <div class="fgrid">${p.fonts.map((f) => `<button class="fcard ${p.brand[role] === f ? 'on' : ''}" data-font="${role}|${f}"><span style="font-family:'${f}',Geist">${esc(sample)}</span><em>${f}</em></button>`).join('')}
      <button class="fcard add">${ic('plus', 14)}<em>Ajouter une police</em></button></div></div>`;
  return sec('text', 'Polices', row('titre', 'Titres', 'couvertures, titres des diapositives, écran de fin', p.slides.title.replace(/\*/g, '')) + row('texte', 'Textes', 'textes, cartes, accroches, légendes', p.slides.p2));
}

function brandMark(p) {
  const where = WHERE.filter(([, , f]) => p.formats.includes(f));
  const box = p.logo ? `<img src="${p.logo.src}" alt="">` : `<span class="ini" style="background:${p.brand.vive}">${p.short}</span>`;
  return sec('star', 'Logo et signature', `<div class="logo-row"><span class="logo-box ${p.logo?.wide ? 'wide' : ''}">${box}</span>
      <div><strong>${p.logo ? 'Logo' : 'Pas encore de logo'}</strong><span class="muted">${p.logo ? 'Pris dans la médiathèque' : 'Tes initiales le remplacent. Dépose ton logo, ou demande à Codex d’en dessiner un.'}</span></div>
      <button class="btn sm">${p.logo ? 'Changer' : 'Ajouter'}</button></div>
    <p class="flabel"><strong>Où il apparaît</strong></p>
    <div class="chips">${where.map(([k, label]) => `<button class="chip ${p.where.includes(k) ? 'on' : ''}" data-where="${k}">${p.where.includes(k) ? ic('check', 12) : ''}${label}</button>`).join('')}</div>
    <label class="field"><span>Signature <span class="muted">· en bas de chaque diapositive</span></span><input value="${esc(p.handle)}" data-handle></label>`);
}

function visualStyle(p) {
  const refs = p.refs.map((src) => `<span class="ref"><img src="${src}" alt=""><button title="Retirer">${ic('x', 11)}</button></span>`).join('');
  return sec('image', 'Style des visuels <span class="new">Nouveau</span>', `<p class="hint">Claude choisit les visuels des posts dans ce style, et Codex dessine dans ce style les images qui manquent.</p>
    <div class="refs">${refs}<button class="ref add">${ic('plus', 16)}<em>Depuis la médiathèque</em></button></div>
    ${p.refs.length ? '' : '<p class="hint warn">Choisis 3 à 6 images qui te ressemblent : c’est ce qui guide le mieux Claude et Codex.</p>'}
    <label class="field"><span>Ce qui nous ressemble</span><textarea rows="3">${esc(p.style)}</textarea></label>
    <label class="field"><span>À éviter</span><input value="${esc(p.avoid)}"></label>`);
}

function tone(p) {
  const t = p.ton;
  const chips = (list, cls) => `<div class="chips">${list.map((w) => `<span class="chip ${cls}">${esc(w)}</span>`).join('')}<button class="chip add">${ic('plus', 11)}</button></div>`;
  return sec('comment', 'Ton <span class="new">Nouveau</span>', `<div class="tgrid">
      <span class="tlab">On s’adresse</span><div class="segs">${seg('tu', '1', 'En « tu »', t.tu)}${seg('tu', '0', 'En « vous »', !t.tu)}</div>
      <span class="tlab">Emojis</span><div class="segs">${['Aucun', 'Un peu', 'Beaucoup'].map((l, i) => seg('emojis', i, l, t.emojis === i)).join('')}</div>
      <span class="tlab">Nos mots</span>${chips(t.words, '')}
      <span class="tlab">À éviter</span>${chips(t.avoid, 'no')}
      <span class="tlab">Hashtags</span><input class="tin" value="${esc(t.tags)}" placeholder="Aucun" data-tags>
    </div><p class="hint">${esc(t.from)}. Claude écrit chaque légende, chaque post et chaque texte de diapositive avec ce ton.</p>`,
    `<button class="btn sm quiet">${ic('sparkles', 13)} Ajuster avec Claude</button>`);
}

function books(p) {
  const rows = p.books.map((b) => `<div class="book ${S.variant === b.id ? 'on' : ''}">
      <span class="bk-cover">${b.cover ? `<img src="${b.cover}" alt="">` : ic('image', 14)}</span>
      <strong>${esc(b.name)}</strong><span class="bk-sw"><i style="background:${b.colors.vive}"></i><i style="background:${b.colors.accent}"></i></span>
      <label class="tog"><input type="checkbox" data-book-on="${b.id}" ${b.on ? 'checked' : ''}> Ses couleurs</label>
      <button class="btn sm quiet" data-variant="${S.variant === b.id ? '' : b.id}" ${b.on ? '' : 'disabled'}>${ic('eye', 13)} ${S.variant === b.id ? 'Affiché' : 'Aperçu'}</button></div>`).join('');
  return sec('folder', 'Couleurs par livre <span class="new idea">Proposition</span>', `<p class="hint">Un post sur un livre prend les couleurs de sa couverture ; les polices, le logo et le ton restent ceux du projet. Les livres sont les dossiers de la médiathèque.</p>${rows}`);
}

function videoPart(p) {
  const v = p.video;
  return sec('video', 'Vidéo', `<div class="vrow"><strong>Cartes de texte</strong><div class="segs">${seg('cards', 'light', 'Claires', v.cards === 'light')}${seg('cards', 'dark', 'Sombres', v.cards === 'dark')}</div></div>
    <div class="vrow"><strong>Écran de fin</strong><span class="vthumbs"><img src="${p.logo.src}" alt=""><img src="${v.endBg}" alt=""></span><span class="muted">Logo et fond ; ses textes changent avec la langue</span><button class="btn sm">Changer</button></div>
    <div class="vrow"><strong>Voix off</strong><span class="muted">${v.voice}</span><button class="btn sm quiet">${ic('mic', 13)} Choisir une voix</button></div>
    <div class="vrow"><strong>Musique</strong><span class="muted">${v.music}</span><button class="btn sm quiet">${ic('music', 13)} Choisir</button></div>`,
    '<span class="muted small">Seulement dans les vidéos</span>');
}

// ---------------------------------------------------------------- page
function boardHead(p) {
  const book = S.variant && p.books?.find((b) => b.id === S.variant);
  return `<div class="board-h"><strong>Aperçu</strong><span class="muted">${book ? `avec les couleurs de « ${esc(book.name)} »` : `${p.formats.map((f) => FORMATS[f]).join(', ')} : ce que donne ta charte`}</span>
    ${book ? `<button class="btn sm quiet" data-variant="">${ic('x', 12)} Couleurs du projet</button>` : ''}</div>`;
}

function page(p) {
  return `<div class="ph"><div><p class="eyebrow">${esc(p.name)}</p><h1>Identité</h1>
      <p class="lead">La charte de tout ce que publie le projet. Claude et l’app la suivent pour chaque visuel et chaque texte ; l’aperçu montre tes formats avec elle, à chaque changement.</p></div>
      <button class="btn primary" data-act="propose">${ic('sparkles', 15)} Proposer une charte avec Claude</button></div>
    <section class="idb">${boardHead(p)}<div id="board">${PV.board(p, look(p))}</div></section>
    <div class="id-cols"><div class="id-col">${colors(p)}${fonts(p)}${brandMark(p)}</div>
      <div class="id-col">${visualStyle(p)}${tone(p)}${p.books ? books(p) : ''}${p.video ? videoPart(p) : ''}</div></div>`;
}

const NOTES = [
  ['Une charte pour tout ce que publie le projet', 'Avant, la page décrivait la vidéo (accroche, cartes, écran de fin) alors que ses couleurs et ses polices habillent aussi les carrousels, les images et les stories.'],
  ['L’aperçu montre tes formats', 'En haut, chaque format du projet et seulement eux, avec tes couleurs, tes polices, ton logo et ton ton. Il change en direct ; quand on descend, il rapetisse et reste en haut.'],
  ['Couleurs et polices nommées par leur usage', 'Chaque couleur dit où elle sert dans tous les formats. « Tirer les couleurs d’une image » propose une palette d’après le logo ou une couverture.'],
  ['Logo et signature', 'Le logo n’est plus seulement celui de l’écran de fin : on choisit où il apparaît. La signature (@compte) est celle du bas des diapositives.'],
  ['Style des visuels (nouveau)', 'Quelques images de référence et une phrase : Claude s’en sert pour choisir les visuels, Codex pour dessiner des images qui vont avec le reste.'],
  ['Ton (nouveau)', 'Tu ou vous, emojis, nos mots, les mots à éviter, les hashtags. Le champ « ton » caché du projet vient ici ; Claude le propose d’après le Positionnement.'],
  ['Couleurs par livre (proposition)', 'Pour un projet aux plusieurs livres : un post sur un livre prend les couleurs de sa couverture. À garder seulement si c’est utile.'],
  ['La vidéo à part', 'Cartes de texte, écran de fin, voix off et musique sont regroupés, et seulement pour les projets qui font des vidéos.'],
];

function render() {
  const p = proj();
  const keep = document.getElementById('page')?.scrollTop ?? 0;
  const dock = `<div class="dock"><span class="tag">Maquette</span>${Object.values(P).map((x) => `<button class="${x.id === p.id ? 'on' : ''}" data-proj="${x.id}">${esc(x.name)}</button>`).join('')}
    <span class="sep"></span><button class="${S.drawer ? 'on' : ''}" data-act="notes">${ic('info', 13)} Ce qui change</button></div>`;
  const drawer = S.drawer
    ? `<div class="drawer-bg" data-act="notes"></div><aside class="drawer"><button class="btn icon quiet x" data-act="notes">${ic('x', 16)}</button>
        <p class="eyebrow">Maquette · identité</p><h2 style="margin-top:6px">Ce qui change</h2>${NOTES.map(([t, d]) => `<h3>${t}</h3><p class="muted" style="margin:0">${d}</p>`).join('')}</aside>`
    : '';
  document.getElementById('app').innerHTML = shell(p, page(p)) + dock + drawer;
  document.getElementById('page').scrollTop = keep;
  stick();
}

/** Quand on descend, l'aperçu rapetisse et reste en haut ; la marge garde la page à la même place. */
function stick() {
  const page = document.getElementById('page');
  const b = page?.querySelector('.idb');
  if (!b) return;
  const on = b.classList.contains('stuck');
  const want = page.scrollTop > 150 ? true : page.scrollTop < 60 ? false : on;
  if (want === on) return;
  const h = b.offsetHeight;
  b.classList.toggle('stuck', want);
  b.style.marginBottom = want ? `${20 + h - b.offsetHeight}px` : '';
}
document.addEventListener('scroll', stick, true);

/** Après un changement de couleur ou de signature : seulement l'aperçu (le sélecteur de couleur reste ouvert). */
function refreshBoard() {
  const p = proj();
  document.getElementById('board').innerHTML = PV.board(p, look(p));
  ROLES.forEach(([k]) => {
    document.querySelector(`[data-sw="${k}"]`).style.background = p.brand[k];
    document.querySelector(`[data-hex="${k}"]`).value = p.brand[k];
  });
}

function toast(msg, undo) {
  const t = document.getElementById('toast');
  t.innerHTML = `${esc(msg)}${undo ? ' <button data-act="undo">Annuler</button>' : ''}`;
  t.className = 'mz-toast show';
  clearTimeout(t._t);
  t._t = setTimeout(() => (t.className = 'mz-toast'), 4000);
}

document.addEventListener('click', (ev) => {
  const t = ev.target.closest('button, [data-act]');
  if (!t) return;
  const p = proj();
  const d = t.dataset;
  if (d.proj) return void (location.hash = `#${d.proj}`);
  if (d.extract !== undefined) {
    const x = p.extract[+d.extract];
    S.undo = { ...p.brand };
    Object.assign(p.brand, x.palette);
    S.extract = false;
    render();
    return toast(`Palette proposée d’après « ${x.label} »`, true);
  }
  if (d.font) [p.brand[d.font.split('|')[0]]] = [d.font.split('|')[1]];
  else if (d.where) p.where = p.where.includes(d.where) ? p.where.filter((w) => w !== d.where) : [...p.where, d.where];
  else if (d.tu) p.ton.tu = d.tu === '1';
  else if (d.emojis) p.ton.emojis = +d.emojis;
  else if (d.cards) p.video.cards = d.cards;
  else if (d.variant !== undefined) S.variant = d.variant || null;
  else if (d.act === 'extract') S.extract = !S.extract;
  else if (d.act === 'notes') return void (location.hash = `#${p.id}${S.drawer ? '' : '/notes'}`);
  else if (d.act === 'undo' && S.undo) Object.assign(p.brand, S.undo), (S.undo = null);
  else if (d.act === 'propose') return toast('Claude relit le Positionnement, regarde le logo et la médiathèque, puis propose toute la charte : tu la valides section par section.');
  else return;
  render();
});
document.addEventListener('input', (ev) => {
  const el = ev.target;
  const p = proj();
  if (el.dataset.color) p.brand[el.dataset.color] = el.value;
  else if (el.dataset.handle !== undefined) p.handle = el.value;
  else if (el.dataset.tags !== undefined) p.ton.tags = el.value;
  else return;
  refreshBoard();
});
document.addEventListener('change', (ev) => {
  const el = ev.target;
  const p = proj();
  if (el.dataset.hex && /^#[0-9a-f]{6}$/i.test(el.value)) p.brand[el.dataset.hex] = el.value;
  else if (el.dataset.bookOn) {
    const b = p.books.find((x) => x.id === el.dataset.bookOn);
    b.on = el.checked;
    if (!b.on && S.variant === b.id) S.variant = null;
  } else return;
  render();
});

function route() {
  const [id, extra] = (location.hash.slice(1) || 'eh').split('/');
  if (P[id] && id !== S.p) {
    Object.assign(S, { p: id, extract: false, variant: null, undo: null });
    document.getElementById('toast').className = 'mz-toast';
  }
  S.drawer = extra === 'notes';
  render();
}
window.addEventListener('hashchange', route);
route();
