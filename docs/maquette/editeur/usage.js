/* Maquette : ce que l'éditeur de contenu dit de son modèle. Le contenu entier montre son modèle (le changer, le
   modifier, en faire un nouveau) ; une diapositive dit de quel type elle est, et si elle est retouchée ; un calque
   dit s'il est un champ du modèle ou fixe. Et les feuilles « Changer de modèle », « Type de diapositive »,
   « Enregistrer comme modèle ». */
(function () {
  let A;
  const ic = (n, s) => A.ic(n, s);
  const esc = (s) => A.esc(s);
  const use = () => ED.USE[A.S.fmt];
  const tpl = () => ED.TPL[use().tpl];
  const U = () => ED.ui;
  /** Le type du modèle d'une diapositive (pour une vidéo : l'accroche, les scènes, la fin) ; null si ajoutée à la main. */
  const typeOf = (i = A.S.slide) => (A.video() ? (i === 0 ? 0 : i >= A.F().scenes.length ? 2 : 1) : use().types[i]);
  const touched = (i = A.S.slide) => (A.video() ? [] : use().touched?.[i] ?? []);
  const unit = () => A.F().unit.toLowerCase();
  const story = () => A.S.fmt === 'story';
  const theU = () => (story() ? 'l’écran' : `la ${unit()}`);
  const thisU = () => (story() ? 'cet écran' : `cette ${unit()}`);
  const kindU = () => (story() ? 'Type d’écran' : 'Type de diapositive');
  const famLink = () => (A.video() ? ['video', 'Identité des vidéos'] : ['slides', 'Identité des carrousels']);
  const titleOf = () => (A.video() ? A.F().hook : A.F().slides[0].els.find((e) => e.role === 'title')?.text);

  /** La ligne d'une diapositive dans la liste du contenu entier. */
  function rowType(i) {
    const ti = typeOf(i);
    if (ti == null) return '<span class="free">Libre · hors modèle</span>';
    return `${esc(tpl().types[ti].name)}${touched(i).length ? ' · <span class="warn-t">retouchée</span>' : ''}`;
  }

  function modelSec() {
    const t = tpl();
    const strip = t.types.map((_, i) => `<span class="mm">${ED.paint(t, i, A.video() ? 62 : 50)}</span>`).join('');
    const free = (use().types ?? []).map((x, i) => (x == null ? i + 1 : 0)).filter(Boolean);
    const tch = Object.keys(use().touched ?? {}).map((i) => Number(i) + 1);
    const status = A.video()
      ? `L’accroche, les scènes et l’écran de fin suivent ce modèle${Object.values(A.S.ownScene).some(Boolean) ? ' ; la scène 3 a sa propre mise en page' : ''}.`
      : `${free.length ? `${A.F().units[0].toUpperCase()}${A.F().units.slice(1)} ${use().types.map((x, i) => (x == null ? null : i + 1)).filter(Boolean).join(' et ')} : du modèle ; ${unit()} ${free.join(', ')} : libre.`
        : `Les ${A.F().slides.length} ${A.F().units} suivent ce modèle${tch.length ? ` ; la ${tch.join(', ')} est retouchée` : ''}.`}`;
    const [fam, label] = famLink();
    return U().sec('Modèle', `<div class="mcard"><button class="mm-strip" data-tpl-open="${use().tpl}" title="Modifier le modèle">${strip}</button>
        <span class="mcard-b"><b>${esc(t.name)}</b><small class="faint">${ED.KINDS[t.kind]} · par ${t.by} · ${t.used} contenus</small></span></div>
      <p class="hint">${status} Tu retouches ici sans changer le modèle.</p>
      <div class="row"><button class="btn sm" data-sheet="models">${ic('layers', 13)}Changer de modèle…</button><button class="btn sm ghost" data-tpl-open="${use().tpl}">${ic('edit', 13)}Modifier le modèle</button></div>
      <div class="row"><button class="btn sm ghost" data-sheet="save-model">${ic('plus', 13)}Enregistrer comme modèle…</button></div>`,
    `<button class="link small" data-view="studio" data-fam="${fam}">${label}</button>`);
  }

  function typeSec() {
    const t = tpl();
    const ti = typeOf();
    const open = (label) => `<button class="btn sm ghost" data-tpl-open="${use().tpl}" data-ttype="${ti}">${ic('edit', 13)}${label}</button>`;
    if (ti == null) {
      return U().sec(kindU(), `<div class="pick-row"><span class="lay-mini">${A.slideHtml(A.S.slide, 52, false)}</span><span class="grow"><b>Libre</b><small class="faint">Ajoutée à la main · hors du modèle ${esc(t.name)}</small></span><button class="btn sm" data-sheet="layouts">Changer…</button></div>
        <div class="row"><button class="btn sm ghost" data-toast="Ajoutée au modèle ${esc(t.name)} comme type « Rappel » · à valider dans le modèle">${ic('plus', 13)}Ajouter au modèle comme type</button></div>`);
    }
    const x = t.types[ti];
    const tch = touched();
    const names = tch.map((id) => x.els.find((e) => e.id === id)?.ph ?? id).join(', ');
    return U().sec(kindU(), `<div class="pick-row"><span class="lay-mini">${ED.paint(t, ti, 52)}</span><span class="grow"><b>${esc(x.name)}</b><small class="faint">Du modèle ${esc(t.name)} · se répète ${esc(x.repeat)}</small></span><button class="btn sm" data-sheet="layouts">Changer…</button></div>
      ${tch.length ? `<p class="hint warn">${ic('alert', 12)} Retouchée ici : ${esc(names)}. Les autres « ${esc(x.name)} » suivent le modèle.</p>
        <div class="row"><button class="btn sm" data-toast="Retouches retirées : ${theU()} suit le modèle">Revenir au modèle</button><button class="btn sm ghost" data-toast="Le modèle ${esc(t.name)} prend ces retouches · tu choisis pour les brouillons">Mettre dans le modèle</button></div>`
        : `<p class="hint">Ce que tu changes ici ne touche que ${thisU()} : le modèle ne bouge pas.</p>`}
      <div class="row">${open(`Modifier « ${esc(x.name)} » dans le modèle`)}</div>
      ${A.S.fmt === 'carousel' ? '<label class="chk"><input type="checkbox" checked> Pied de page (le compte et « Glisse »)</label>' : ''}`);
  }

  /** Sous l'en-tête d'un calque : champ du modèle, fixe, écrit par l'app, ou ajouté à la main. */
  function fieldLine() {
    const ti = typeOf();
    const id = A.S.el;
    const tl = ti == null ? null : tpl().types[ti].els.find((e) => e.id === id);
    if (!tl) return `<div class="fline">${ic('hand', 12)} Ajouté à la main · hors modèle</div>`;
    const open = `<button class="link" data-tpl-open="${use().tpl}" data-ttype="${ti}" data-tel="${id}">dans le modèle</button>`;
    if (tl.auto) return `<div class="fline">${ic('sparkles', 12)} ${esc(tl.auto)} : écrit par l’app · style ${open}</div>`;
    if (!tl.ph) return `<div class="fline x">${ic('lock', 12)} <span>Fixe : le même sur chaque contenu du modèle. Le changer ${open}, ou <button class="link" data-toast="Détaché : il ne suit plus le modèle sur ${thisU()}">seulement ici</button>.</span></div>`;
    const tch = touched().includes(id);
    return `<div class="fline f">${ic('type', 12)} <span>Champ « ${esc(tl.ph)} » du modèle ${esc(tpl().name)}${tl.max ? ` · ${esc(tl.max)} au plus` : ''}.
      ${tch ? `Style retouché ici · <button class="link" data-toast="Le calque reprend le style du modèle">revenir au modèle</button>` : `Son style se règle ${open}, ou ici pour ce contenu seulement.`}</span></div>`;
  }

  // ---------------------------------------------------------------- feuilles

  function modelsSheet() {
    const t = tpl();
    const list = Object.entries(ED.TPL).filter(([, x]) => x.fam === t.fam && x.kind === t.kind);
    const H = t.h === 1920 ? 150 : 120;
    const tile = ([k, x]) => `<button class="lt ${k === use().tpl ? 'on' : ''}" data-sheet-close data-toast="« ${esc(x.name)} » appliqué : tes textes et tes images passent dans ses champs">
      <span class="lt-mini">${ED.paint(x, 0, H, { fill: { title: titleOf() } })}</span><b>${esc(x.name)}</b><small class="faint">${x.by === 'app' ? 'de départ' : `par ${x.by}`} · ${x.types.length} ${t.fam === 'video' ? 'écrans' : 'types'}</small></button>`;
    const what = A.video() ? 'toute la vidéo' : A.S.fmt === 'image' ? 'le post image' : A.S.fmt === 'story' ? 'toute la story' : 'tout le carrousel';
    return `<header class="sheet-h"><button class="btn sm ghost" data-sheet-close>${ic('chevL', 14)} Retour</button><span class="grow"></span><button class="btn sm" data-view="studio" data-fam="${t.fam}">Tous les modèles</button></header>
      <div class="sheet-for"><span class="faint">Modèle pour</span><b>${what}</b></div>
      <p class="hint">Chaque aperçu montre ton titre dans ce modèle. Un clic l’applique : tes textes et tes images passent dans ses champs ; ${A.video() ? 'les visuels des scènes restent' : `les ${A.F().units} libres restent telles quelles`}.</p>
      <div class="lts ${t.h === 1920 ? 'tall' : ''}">${list.map(tile).join('')}</div>`;
  }

  function typesSheet() {
    const t = tpl();
    const others = Object.entries(ED.TPL).filter(([k, x]) => x.fam === t.fam && x.kind === t.kind && k !== use().tpl);
    const tile = (x, i, on, toast) => `<button class="lt ${on ? 'on' : ''}" data-sheet-close data-toast="${esc(toast)}"><span class="lt-mini">${ED.paint(x, i, 92)}</span><b>${esc(x.types[i].name)}</b></button>`;
    const own = t.types.map((x, i) => tile(t, i, typeOf() === i, `« ${x.name} » : tes textes passent dans ses champs`)).join('');
    const more = others.map(([, x]) => x.types.map((y, i) => tile(x, i, false, `« ${y.name} » de ${x.name} : la diapositive devient libre (hors modèle)`)).join('')).join('');
    return `<header class="sheet-h"><button class="btn sm ghost" data-sheet-close>${ic('chevL', 14)} Retour</button></header>
      <div class="sheet-for"><span class="faint">${kindU()} pour</span><b>${theU()} ${A.S.slide + 1}</b></div>
      <p class="hint">Un clic change ${thisU()} seulement : ses textes et son image passent dans les champs du type choisi.</p>
      <p class="faint small">Du modèle ${esc(t.name)} · ${t.types.length}</p><div class="lts">${own}</div>
      <p class="faint small">D’autres modèles · ${theU()} sortira du modèle</p><div class="lts small">${more}</div>`;
  }

  function saveSheet() {
    const f = A.F();
    const n = A.video() ? f.scenes.length + 1 : f.slides.length;
    const groups = A.video() ? [['Accroche', 'scène 1'], ['Scène', `scènes 2 à ${f.scenes.length}, se répète`], ['Écran de fin', '']]
      : A.S.fmt === 'carousel' ? [['Couverture', 'diapositive 1'], ['Témoin', 'diapositives 2 à 4, se répète'], ['Verdict', 'diapositive 5']]
      : f.slides.map((s, i) => [s.layout, `${unit()} ${i + 1}`]);
    const chip = (l, on) => `<label class="chip ${on ? 'on' : 'line'}"><input type="checkbox" ${on ? 'checked' : ''} hidden>${l}</label>`;
    return `<header class="sheet-h"><button class="btn sm ghost" data-sheet-close>${ic('chevL', 14)} Retour</button></header>
      <div class="sheet-for"><span class="faint">Enregistrer comme modèle</span><b>${esc(f.title)}</b></div>
      <label class="fld">Nom du modèle<input class="in" value="${esc(tpl().name)} (variante)"></label>
      <section class="ps"><header><h4>Ses types de diapositive</h4><span class="faint small">trouvés par l’app</span></header>
        <div class="urows">${groups.map(([a, b]) => `<div class="urow"><b>${esc(a)}</b><span class="faint grow">${esc(b)}</span></div>`).join('')}</div>
        <p class="hint">${A.video() ? 'Les scènes 2 à 5 deviennent un seul écran « Scène ».' : `Les ${A.F().units} qui se ressemblent deviennent un seul type qui se répète.`} Ce contenu, lui, ne change pas (${n} ${A.video() ? 'écrans' : A.F().units}).</p></section>
      <section class="ps"><header><h4>Ce qui change d’un contenu à l’autre</h4></header>
        <div class="chips">${chip('Titres', true)}${chip('Textes', true)}${chip('Images', true)}${chip('Photos de fond', true)}${chip('Logo', false)}${chip('Formes', false)}</div>
        <p class="hint">Coché : un champ, rempli par chaque contenu. Décoché : fixe, le même partout. Tu pourras tout reprendre dans l’éditeur du modèle.</p></section>
      <div class="row"><button class="btn primary sm" data-sheet-close data-toast="Modèle créé : il est dans Identité › Modèles">${ic('check', 14)} Créer le modèle</button>
        <button class="btn sm ghost" data-sheet-close data-toast="« ${esc(tpl().name)} » remplacé · tu choisis pour les brouillons">Remplacer « ${esc(tpl().name)} »</button></div>`;
  }

  /** Le nom du champ du modèle qu'un calque remplit, s'il en remplit un. */
  const fieldName = (id, i = A.S.slide) => {
    const ti = typeOf(i);
    return ti == null ? null : tpl().types[ti].els.find((e) => e.id === id)?.ph ?? null;
  };

  ED.usage = {
    set: (api) => (A = api),
    typeOf, fieldName, rowType, modelSec, typeSec, fieldLine,
    sheet: (api, k) => ((A = api), k === 'models' ? modelsSheet() : k === 'save-model' ? saveSheet() : typesSheet()),
  };
})();
