/*
 * La fiche d'un visuel (panneau de droite), la barre de sélection, le dock de la maquette, le tiroir
 * « Ce qui change », et ce que font les clics, la saisie et le glisser-déposer.
 */
const ZONES = { 1: [[0.3, 0, 0.42]], 2: [[0.08, 0, 0.3], [0.58, 0, 0.3]] };
const POSTS = [['carousel', 'Carrousel · « 3 raisons d’offrir Lou »', 'publié le 2 déc.'], ['story', 'Story · coulisses du salon', 'publiée le 28 nov.'], ['text', 'Post · la dédicace de samedi', 'programmé jeu. 18:00'], ['video', 'Vidéo · feuilletage', 'publiée le 20 nov.']];

function inspector() {
  const v = V.find((x) => x.id === S.open);
  if (!v) return '';
  const list = shown();
  const i = list.indexOf(v);
  const zones = (ZONES[v.zones] || []).map(([x, y, w], n) => `<span class="zone" style="left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:100%"><em>${n ? 'Gros plan' : 'Plein cadre'}</em></span>`).join('');
  const tagsAll = [...new Set(V.flatMap((x) => x.tags))].filter((t) => !v.tags.includes(t));
  const desc = S.editDesc
    ? `<form data-form="desc"><textarea name="desc" rows="5">${esc(v.desc)}</textarea><span class="row"><button class="btn sm primary">Enregistrer</button><button type="button" class="btn sm quiet" data-act="cancel">Annuler</button></span></form>`
    : `<p class="desc">${esc(v.desc || 'Claude ne l’a pas encore regardé.')}</p>`;
  return `<aside class="insp">
    <div class="insp-top"><button class="btn icon quiet sm" data-act="prev" ${i <= 0 ? 'disabled' : ''}>${ic('chevL', 15)}</button><button class="btn icon quiet sm" data-act="next" ${i >= list.length - 1 ? 'disabled' : ''}>${ic('chevR', 15)}</button>
      <span class="muted">${i + 1} sur ${list.length}</span><span class="sp"></span><button class="btn icon quiet sm" data-act="close">${ic('x', 15)}</button></div>
    <div class="insp-img" style="aspect-ratio:${v.ratio}"><img src="${src(v)}" alt="">${S.zones ? zones : ''}${v.kind === 'clip' ? `<span class="play">${ic('play', 22)}</span>` : ''}</div>
    <div class="insp-line"><strong>${KIND[v.kind]}</strong><span class="muted">${v.ratio >= 1 ? '2400' : Math.round(2400 * v.ratio)} × ${v.ratio >= 1 ? Math.round(2400 / v.ratio) : 2400}</span><span class="sp"></span>
      ${v.waiting ? '' : `<button class="chip ${S.zones ? 'on' : ''}" data-act="zones">${ic('video', 12)} Cadrages vidéo · ${v.zones}</button>`}</div>
    <section><label class="insp-label">Dossier</label>
      <select class="insp-select" data-move-one="${v.id}"><option value="">Sans dossier</option>${F.map((f) => `<option value="${f.id}" ${v.f === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></section>
    <section><div class="insp-label">Description <span class="who ${v.edited ? 'me' : ''}">${v.edited ? 'corrigée par toi' : 'écrite par Claude'}</span>
      ${S.editDesc || v.waiting ? '' : `<button class="btn sm quiet" data-act="edit-desc">${ic('text', 13)} Corriger</button>`}</div>${desc}
      ${v.edited && !S.editDesc ? `<button class="linkb" data-act="reset-desc">${ic('undo', 12)} Remettre celle de Claude</button>` : ''}</section>
    <section><div class="insp-label">Étiquettes</div>
      <div class="tags">${v.tags.map((t) => `<span class="tagchip on">#${esc(t)}<button data-untag="${esc(t)}">${ic('x', 10)}</button></span>`).join('')}
        <input class="tag-in" list="alltags" placeholder="+ étiquette" data-tag-in="${v.id}" /><datalist id="alltags">${tagsAll.map((t) => `<option value="${esc(t)}">`).join('')}</datalist></div></section>
    <section><label class="switch"><input type="checkbox" ${v.usable ? 'checked' : ''} /> <span>Utilisable dans les vidéos</span></label></section>
    <section><div class="insp-label">Utilisé dans</div>${v.used ? POSTS.slice(0, v.used).map(([icn, t, d]) => `<div class="usedrow">${ic(icn, 14)}<span>${esc(t)}</span><span class="muted">${d}</span></div>`).join('') : '<p class="muted">Pas encore utilisé.</p>'}</section>
    <div class="insp-acts"><button class="btn primary sm" data-act="post-one">${ic('sparkles', 13)} Créer un post avec</button><button class="btn sm">${ic('download', 13)} Télécharger</button></div>
  </aside>`;
}

function selBar() {
  if (!S.sel.size) return '';
  const pop = S.pop === 'move'
    ? `<div class="selpop">${F.map((f) => `<button data-move-to="${f.id}">${ic('folder', 13)} ${esc(f.name)}</button>`).join('')}<button data-move-to="">${ic('inbox', 13)} Sans dossier</button></div>`
    : S.pop === 'tag'
      ? `<div class="selpop"><input id="seltag" placeholder="Étiquette à ajouter" /><button data-act="tag-sel">Ajouter</button></div>`
      : '';
  return `<div class="selbar"><strong>${plural(S.sel.size, 'visuel')} sélectionné${S.sel.size > 1 ? 's' : ''}</strong>
    <button data-pop="move">${ic('folder', 14)} Ranger dans…</button><button data-pop="tag">#&nbsp;Étiqueter</button>
    <button data-act="post-sel">${ic('sparkles', 14)} Créer un post avec</button><button data-act="unsel" title="Tout désélectionner">${ic('x', 14)}</button>${pop}</div>`;
}

function dock() {
  const b = (go, label, on) => `<button class="${on ? 'on' : ''}" data-go="${go}">${label}</button>`;
  return `<div class="dock"><span class="tag">Maquette</span>${b('#/tous', 'Tous', S.view === 'tous')}${b('#/d/lou', 'Un livre', S.view === 'dossier' && S.folder === 'lou')}${b('#/d/phare', 'Dossier vide', S.folder === 'phare')}${b('#/sans', 'Sans dossier', S.view === 'sans')}
    <span class="sep"></span><button data-act="drop">${ic('download', 13)} Simuler un dépôt</button><button class="${S.drawer ? 'on' : ''}" data-act="notes">${ic('info', 13)} Ce qui change</button></div>`;
}

const NOTES = [
  ['Les dossiers deviennent des livres', 'Chaque dossier a sa couverture (choisie ou la première image), le nombre de visuels, les posts qui en viennent et la note lue par Claude. Ils sont aussi dans le menu du projet, sous Médiathèque.'],
  ['Une grille qui respecte les formats', 'Couvertures en portrait, doubles pages en paysage, clips verticaux : chaque image garde ses proportions, en grand, sans boutons sur chaque vignette. Au survol : son genre, son dossier, ses étiquettes.'],
  ['La fiche dans un panneau', 'Un clic ouvre la fiche à droite : grande image et cadrages vidéo, dossier, description de Claude à corriger, étiquettes, posts qui l’utilisent. Les flèches passent à la suivante.'],
  ['Ranger en glissant', 'On glisse un visuel (ou toute la sélection) sur un dossier, dans le menu ou sur les couvertures. Les fichiers déposés depuis le Finder entrent dans le dossier ouvert.'],
  ['Les nouveaux visuels dans la grille', 'Ce que Claude regarde apparaît tout de suite à sa place, avec « Claude regarde… » : plus de bloc à part en haut de la page.'],
  ['Sélection et actions groupées', 'Le rond d’une vignette la sélectionne (⇧ pour une plage) : ranger, étiqueter, ou créer un post avec ces visuels.'],
  ['Créer un post avec un dossier', 'Depuis un dossier ou une sélection, « Créer un post avec » ouvre Créer un contenu avec ces visuels et la note du dossier.'],
];

function drawer() {
  return `<div class="drawer-bg" data-act="notes"></div><aside class="drawer"><button class="btn icon quiet x" data-act="notes">${ic('x', 16)}</button>
    <p class="eyebrow">Maquette · médiathèque</p><h2 style="margin-top:6px">Ce qui change</h2>
    <p class="before"><strong>Avant :</strong> une barre de dossiers en pastilles, des cartes toutes au même format avec leurs boutons, la fiche qui s’ouvre dans la grille, un bloc « pas encore analysés » au-dessus.</p>
    ${NOTES.map(([t, d]) => `<h3>${t}</h3><p class="muted" style="margin:0">${d}</p>`).join('')}</aside>`;
}

// ---------------------------------------------------------------- rendu
function render() {
  // La page est redessinée en entier : elle garde sa position (et la fiche, la sienne).
  const keep = [document.getElementById('page')?.scrollTop ?? 0, document.querySelector('.insp')?.scrollTop ?? 0];
  const page = S.view === 'tous' ? pageTous() : S.view === 'sans' ? pageSans() : pageFolder();
  document.getElementById('app').innerHTML = `<div class="app" style="--pc:#c2410c">${rail()}${side()}<div class="zone">${topBar()}
    <div class="mz-body"><main class="page" id="page">${page}</main>${S.open ? inspector() : ''}</div></div></div>
    ${selBar()}${dock()}${S.drawer ? drawer() : ''}${S.over ? overlay() : ''}`;
  fillGrid();
  document.getElementById('page').scrollTop = keep[0];
  const insp = document.querySelector('.insp');
  if (insp) insp.scrollTop = keep[1];
}
const overlay = () => `<div class="mz-over"><div>${ic('image', 34)}<p>Dépose pour ajouter ${S.view === 'dossier' ? `dans <strong>« ${esc(folderOf(S.folder).name)} »</strong>` : 'à la médiathèque'}</p><span>Claude regarde chaque image en sachant de quel livre elle vient</span></div></div>`;

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'mz-toast show';
  clearTimeout(t._t);
  t._t = setTimeout(() => (t.className = 'mz-toast'), 2600);
}

function route() {
  let h = location.hash || '#/tous';
  S.drawer = h.endsWith('/notes');
  h = h.replace(/\/notes$/, '');
  const p = h.replace(/^#\/?/, '').split('/');
  S.view = p[0] === 'd' && folderOf(p[1]) ? 'dossier' : p[0] === 'sans' ? 'sans' : 'tous';
  S.folder = S.view === 'dossier' ? p[1] : null;
  Object.assign(S, { filter: 'tout', tag: null, q: '', open: null, editNote: false, editDesc: false, pop: null, newFolder: false });
  render();
  document.getElementById('page')?.scrollTo(0, 0);
}

function move(ids, folder) {
  ids.forEach((id) => (V.find((v) => v.id === id).f = folder || null));
  S.sel.clear();
  S.pop = null;
  render();
  toast(`${plural(ids.length, 'visuel')} rangé${ids.length > 1 ? 's' : ''} ${folder ? `dans « ${folderOf(folder).name} »` : 'hors dossier'}`);
}

/** Un dépôt de fichiers : ils arrivent dans le dossier ouvert, Claude les regarde, puis ils sont décrits. */
function simulateDrop() {
  S.over = true;
  render();
  setTimeout(() => {
    S.over = false;
    const into = S.view === 'dossier' ? S.folder : null;
    const added = window.MEDIA.fresh(into, 3);
    added.forEach((v) => S.scanning.add(v.id));
    render();
    toast(`3 fichiers ajouté${into ? `s dans « ${folderOf(into).name} »` : 's'} : Claude les regarde`);
    setTimeout(() => {
      const name = into ? folderOf(into).name : 'un livre';
      added.forEach((v, i) => {
        S.scanning.delete(v.id);
        v.desc = i === 0 ? `Photo de « ${name} » posé sur un plaid, lumière douce.` : `Double page de « ${name} » : une scène en extérieur, texte en haut.`;
        v.tags = i === 0 ? ['ambiance'] : ['nouveau'];
      });
      render();
      toast('Claude a décrit les 3 visuels');
    }, 3500);
  }, 900);
}

document.addEventListener('click', (ev) => {
  const t = ev.target;
  const go = t.closest('[data-go]');
  if (go) return void (location.hash = go.dataset.go);
  const tick = t.closest('[data-tick]');
  const tl = t.closest('.tile');
  if (tick || (tl && (ev.metaKey || ev.ctrlKey || ev.shiftKey))) {
    const id = (tick || tl).dataset.tick || tl.dataset.id;
    const list = shown().map((v) => v.id);
    if (ev.shiftKey && S.last) {
      const [a, b] = [list.indexOf(S.last), list.indexOf(id)].sort((x, y) => x - y);
      list.slice(a, b + 1).forEach((x) => S.sel.add(x));
    } else if (S.sel.has(id)) S.sel.delete(id);
    else S.sel.add(id);
    S.last = id;
    return render();
  }
  if (tl) {
    Object.assign(S, { open: tl.dataset.id, editDesc: false, zones: false });
    return render();
  }
  const f = t.closest('[data-filter]');
  if (f) return Object.assign(S, { filter: f.dataset.filter }), render();
  const tag = t.closest('[data-tag]');
  if (tag) return Object.assign(S, { tag: S.tag === tag.dataset.tag ? null : tag.dataset.tag }), render();
  const pop = t.closest('[data-pop]');
  if (pop) return Object.assign(S, { pop: S.pop === pop.dataset.pop ? null : pop.dataset.pop }), render(), document.getElementById('seltag')?.focus();
  const to = t.closest('[data-move-to]');
  if (to) return move([...S.sel], to.dataset.moveTo);
  const untag = t.closest('[data-untag]');
  if (untag) {
    const v = V.find((x) => x.id === S.open);
    v.tags = v.tags.filter((x) => x !== untag.dataset.untag);
    return render();
  }
  const act = t.closest('[data-act]')?.dataset.act;
  const v = V.find((x) => x.id === S.open);
  const list = shown();
  const acts = {
    'new-folder': () => { if (S.view !== 'tous') location.hash = '#/tous'; setTimeout(() => { S.newFolder = true; render(); document.querySelector('[data-form="folder"] input')?.focus(); }, 0); },
    cancel: () => Object.assign(S, { newFolder: false, editNote: false, editDesc: false }),
    'edit-note': () => (S.editNote = true),
    'edit-desc': () => (S.editDesc = true),
    'reset-desc': () => { v.edited = false; v.desc = v.claude || v.desc; toast('Description de Claude remise'); },
    zones: () => (S.zones = !S.zones),
    close: () => (S.open = null),
    prev: () => (S.open = list[list.indexOf(v) - 1]?.id ?? S.open),
    next: () => (S.open = list[list.indexOf(v) + 1]?.id ?? S.open),
    unsel: () => (S.sel.clear(), (S.pop = null)),
    notes: () => (S.drawer = !S.drawer),
    drop: () => simulateDrop(),
    analyse: () => { V.filter((x) => x.waiting).forEach((x) => S.scanning.add(x.id)); setTimeout(() => { V.filter((x) => x.waiting).forEach((x, i) => { x.waiting = false; S.scanning.delete(x.id); x.desc = i ? 'Photo de « Noël à la ferme » sur un plaid, guirlande lumineuse.' : 'Image de Codex : le bateau de Pim sur une mer turquoise, style aquarelle.'; x.tags = i ? ['ambiance'] : ['codex']; }); render(); toast('Claude a décrit les 2 visuels'); }, 3000); },
    'tag-sel': () => { const val = document.getElementById('seltag').value.trim(); if (val) { S.sel.forEach((id) => { const x = V.find((y) => y.id === id); if (!x.tags.includes(val)) x.tags.push(val); }); toast(`#${val} ajoutée à ${plural(S.sel.size, 'visuel')}`); S.pop = null; } },
    'post-folder': () => toast('Ouvre « Créer un contenu » avec les visuels et la note de ce livre'),
    'post-sel': () => toast(`Ouvre « Créer un contenu » avec ${plural(S.sel.size, 'visuel')}`),
    'post-one': () => toast('Ouvre « Créer un contenu » avec ce visuel'),
  };
  if (act && acts[act]) {
    if (act === 'drop' || act === 'new-folder') return void acts[act]();
    acts[act]();
    render();
  }
});

document.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const form = ev.target;
  const data = new FormData(form);
  if (form.dataset.form === 'folder') {
    const name = String(data.get('name')).trim();
    const id = fold(name).replace(/[^a-z0-9]+/g, '-');
    F.push({ id, name, pal: 'phare', note: String(data.get('note')).trim() });
    S.newFolder = false;
    toast(`Dossier « ${name} » créé`);
    location.hash = `#/d/${id}`;
  } else if (form.dataset.form === 'note') {
    folderOf(S.folder).note = String(data.get('note')).trim();
    S.editNote = false;
    render();
    toast('Note enregistrée : Claude la lira');
  } else if (form.dataset.form === 'desc') {
    const v = V.find((x) => x.id === S.open);
    if (!v.edited) v.claude = v.desc;
    v.desc = String(data.get('desc')).trim();
    v.edited = true;
    S.editDesc = false;
    render();
  }
});

document.addEventListener('input', (ev) => {
  if (ev.target.id === 'q') {
    S.q = ev.target.value;
    fillGrid();
  }
});
document.addEventListener('keydown', (ev) => {
  const el = ev.target;
  if (el.dataset?.tagIn && ev.key === 'Enter' && el.value.trim()) {
    const v = V.find((x) => x.id === el.dataset.tagIn);
    if (!v.tags.includes(el.value.trim())) v.tags.push(el.value.trim());
    render();
    document.querySelector('.tag-in')?.focus();
  } else if (el.id === 'seltag' && ev.key === 'Enter') document.querySelector('[data-act="tag-sel"]').click();
  else if (ev.key === 'Escape') Object.assign(S, { open: null, pop: null }), render();
  else if (S.open && el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA' && (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft')) document.querySelector(`[data-act="${ev.key === 'ArrowRight' ? 'next' : 'prev'}"]`)?.click();
});
document.addEventListener('change', (ev) => {
  const one = ev.target.dataset?.moveOne;
  if (one) {
    const keep = S.open;
    move([one], ev.target.value);
    S.open = keep;
    render();
  }
});

// Glisser des vignettes sur un dossier (menu ou couvertures).
document.addEventListener('dragstart', (ev) => {
  const tl = ev.target.closest?.('.tile');
  if (!tl) return;
  S.drag = S.sel.has(tl.dataset.id) ? [...S.sel] : [tl.dataset.id];
  ev.dataTransfer.setData('text/plain', S.drag.join(','));
  document.body.classList.add('dragging');
});
document.addEventListener('dragend', () => {
  document.body.classList.remove('dragging');
  document.querySelectorAll('.drop-on').forEach((x) => x.classList.remove('drop-on'));
});
document.addEventListener('dragover', (ev) => {
  const d = ev.target.closest?.('[data-drop]');
  document.querySelectorAll('.drop-on').forEach((x) => x !== d && x.classList.remove('drop-on'));
  if (d && S.drag) {
    ev.preventDefault();
    d.classList.add('drop-on');
  }
});
document.addEventListener('drop', (ev) => {
  const d = ev.target.closest?.('[data-drop]');
  if (!d || !S.drag) return;
  ev.preventDefault();
  document.body.classList.remove('dragging');
  move(S.drag, d.dataset.drop);
  S.drag = null;
});

window.addEventListener('hashchange', route);
window.addEventListener('resize', fillGrid);
route();
