/*
 * Le panneau de droite de l'éditeur : l'élément choisi et ses réglages, les calques, ce qu'on peut ajouter,
 * le fond, les mises en page (du projet et de départ), la publication et la médiathèque. Et le panneau
 * d'aujourd'hui, pour comparer : une diapositive qui n'est qu'une image.
 */
(function () {
  const esc = R.esc;
  const b = () => D.brand;
  const swatches = (prop, value) => `<div class="sws">${Object.keys(ED.CN).map((c) => `<button class="swb ${value === c ? 'on' : ''}" data-set="${prop}" data-v="${c}" title="${ED.CN[c]}" style="background:${R.col(c, b())}"></button>`).join('')}</div>`;
  const sg = (prop, value, opts) => `<div class="sg">${opts.map(([v, l]) => `<button class="${String(value ?? '') === v ? 'on' : ''}" data-set="${prop}" data-v="${v}">${l}</button>`).join('')}</div>`;
  const row = (label, body) => `<div class="prow"><span class="plabel">${label}</span><div>${body}</div></div>`;
  const range = (prop, value, min, max, step, unit) => `<div class="rng"><input type="range" data-range="${prop}" min="${min}" max="${max}" step="${step}" value="${value}"><span class="val">${unit === '%' ? Math.round(value * 100) + ' %' : Math.round(value) + unit}</span></div>`;
  const check = (prop, on, text) => `<label class="chk-l"><input type="checkbox" data-check="${prop}" ${on ? 'checked' : ''}> ${text}</label>`;
  const shapeIcon = (k) => `<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">${R.SHAPES[k].svg('currentColor')}</svg>`;
  const TYPE = { text: ['type', 'Texte'], image: ['image', 'Image'], shape: ['shape', 'Forme'], decor: ['leaf', 'Décor'] };

  function tabs(list, on) {
    return `<div class="ptabs">${list.map(([k, l]) => `<button class="ptab ${on === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>`;
  }

  // ---------------------------------------------------------------- l'élément choisi
  function element(e) {
    const roles = e.type === 'text'
      ? [['title', 'Titre'], ['text', 'Texte'], ['kicker', 'Surtitre'], ['number', 'Chiffre'], ['note', 'Note à la main'], ['handle', 'Compte']]
      : e.type === 'image' ? [['image', 'Image principale'], ['logo', 'Logo'], ['illustration', 'Illustration']] : [];
    const [icon, kind] = TYPE[e.type];
    const role = roles.length
      ? `<select class="role" data-role title="Son rôle : ce qu'il est pour Claude et pour les mises en page (le titre reste le titre quand on change de mise en page)">${roles.map(([v, l]) => `<option value="${v}" ${e.role === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`
      : '';
    let body = '';
    if (e.type === 'text') {
      body = `<label class="field"><textarea data-f="text" rows="${Math.min(5, String(e.text).split('\n').length + 1)}">${esc(e.text)}</textarea><span class="hint">**mot** le met en couleur · ou double-clic sur la diapositive</span></label>
        ${row('Police', sg('font', e.font, [['titre', b().titre], ['texte', b().texte], ['Fredoka', 'Fredoka']]))}
        ${row('Taille', `<span class="num"><button data-step="size|-4" title="Plus petit">−</button><b>${Math.round(e.size)}</b><button data-step="size|4" title="Plus grand">+</button></span>`)}
        ${row('Couleur', swatches('color', e.color))}
        ${String(e.text).includes('**') ? row('Mots en couleur', swatches('hi', e.hi || 'vive')) : ''}
        ${row('Alignement', sg('align', e.align || 'left', [['left', 'Gauche'], ['center', 'Centre'], ['right', 'Droite']]))}
        ${row('Fond', sg('bg.style', e.bg?.style || '', [['', 'Aucun'], ['pastille', 'Pastille'], ['bandeau', 'Bandeau'], ['surligne', 'Surligné']]))}
        ${e.bg?.style ? row('', swatches('bg.color', e.bg.color)) : ''}
        ${row('', check('list', e.list, 'Une ligne par point (liste)') + check('shadow', e.shadow, 'Ombre'))}`;
    } else if (e.type === 'image') {
      body = `<div class="img-pick"><img src="${D.src(e.src)}" alt=""><div><b>${e.src === '@logo' ? 'Logo du projet' : esc(window.MEDIA.visuals.find((v) => v.id === e.src)?.desc || 'Image')}</b><button class="btn sm" data-tab="media">${ic('image', 13)} Changer d’image</button></div></div>
        ${row('Cadre', sg('frame', e.frame || '', Object.entries(ED.FRAME).map(([v, l]) => [v, l.replace('Sans cadre', 'Aucun')])))}
        ${row('Remplir', sg('fit', e.fit || 'cover', [['cover', 'Tout le cadre'], ['contain', 'Image entière']]))}
        ${row('', check('shadow', e.shadow, 'Ombre portée'))}`;
    } else if (e.type === 'shape') {
      body = `${row('Forme', `<div class="shape-grid">${Object.keys(R.SHAPES).map((k) => `<button class="${e.kind === k ? 'on' : ''}" data-set="kind" data-v="${k}" title="${R.SHAPES[k].label}">${shapeIcon(k)}</button>`).join('')}</div>`)}
        ${row('Couleur', swatches('color', e.color))}
        ${row('Opacité', range('opacity', e.opacity ?? 1, 0.1, 1, 0.05, '%'))}
        ${row('', check('shadow', e.shadow, 'Ombre portée'))}`;
    } else {
      body = `<p class="hint">Un dessin de Codex sur fond transparent, jamais de texte dedans : tout ce qui se lit reste du texte.</p>
        <button class="btn sm" data-act="redraw">${ic('sparkles', 13)} Redessiner avec Codex</button>
        ${row('', check('shadow', e.shadow, 'Ombre portée'))}`;
    }
    return `<div class="grp">
      <div class="el-head"><span class="ico">${X(icon, 15)}</span><b>${kind}</b>${role}<button class="btn icon sm quiet" data-desel title="Ne plus choisir (Échap)">${ic('x', 14)}</button></div>
      ${body}
      ${row('Rotation', range('rot', e.rot || 0, -45, 45, 1, '°'))}
      <div class="el-acts">
        <button class="btn sm" data-act="front" title="Passer devant">${X('up')} Devant</button><button class="btn sm" data-act="back" title="Passer derrière">${X('down')} Derrière</button>
        <button class="btn sm" data-act="dup">${ic('copy', 13)} Dupliquer</button><button class="btn sm ${e.locked ? 'on' : ''}" data-act="lock">${X(e.locked ? 'lock' : 'unlock', 13)} ${e.locked ? 'Verrouillé' : 'Verrouiller'}</button>
        <button class="btn sm danger" data-act="del">${ic('trash', 13)} Supprimer</button>
      </div>
    </div>`;
  }

  // ---------------------------------------------------------------- la diapositive
  function adds() {
    const shapes = S.shapes ? `<div class="shape-grid wide">${Object.keys(R.SHAPES).map((k) => `<button data-add="shape:${k}" title="${R.SHAPES[k].label}">${shapeIcon(k)}</button>`).join('')}</div>` : '';
    return `<div class="grp"><div class="grp-label">Ajouter</div><div class="add-row">
      <button class="add-btn" data-add="text">${X('type', 18)}Texte</button><button class="add-btn" data-add="image">${ic('image', 18)}Image</button>
      <button class="add-btn ${S.shapes ? 'on' : ''}" data-add="shapes">${X('shape', 18)}Forme</button><button class="add-btn" data-add="decor">${X('leaf', 18)}Décor</button></div>${shapes}</div>`;
  }

  function layers(s) {
    const name = (e) => (e.type === 'text' ? String(e.text).replace(/\*\*/g, '').split('\n')[0] : e.type === 'image' ? (e.src === '@logo' ? 'Logo' : 'Image') : e.type === 'decor' ? 'Brin de houx' : R.SHAPES[e.kind]?.label);
    const rows = s.elements.slice().reverse().map((e) => `<div class="lyr ${S.sel === e.id ? 'on' : ''} ${e.hidden ? 'off' : ''}" data-layer="${e.id}">
        ${X(TYPE[e.type][0], 13)}<span class="nm">${esc(name(e))}</span><span class="rl">${ED.label(e)}</span>
        <span class="ib ${e.locked ? 'on' : ''}" data-layer-act="lock" title="${e.locked ? 'Déverrouiller' : 'Verrouiller'}">${X(e.locked ? 'lock' : 'unlock', 12)}</span>
        <span class="ib" data-layer-act="hide" title="${e.hidden ? 'Montrer' : 'Cacher'}">${X(e.hidden ? 'eyeOff' : 'eye', 12)}</span></div>`).join('');
    return `<div class="grp"><div class="grp-label">Éléments · ${s.elements.length} <span class="muted">(le premier est devant)</span></div><div class="layers">${rows}</div></div>`;
  }

  function backgrounds(s) {
    const opts = [...Object.entries(R.FONDS).map(([id, f]) => [id, f.name]), ['clair', 'Papier'], ['sombre', 'Fond sombre'], ['vive', 'Couleur vive'], ['accent', 'Mise en avant']];
    return `<div class="grp"><div class="grp-label">Fond de la diapositive</div><div class="fonds">${opts.map(([id, l]) => {
      const css = R.FONDS[id] ? R.FONDS[id].css() : R.col(id === 'clair' ? 'papier' : id, b());
      return `<button class="fond ${s.background === id ? 'on' : ''}" data-set="slide.background" data-v="${id}"><i style="background:${css}"></i>${l}</button>`;
    }).join('')}</div><p class="hint">Les trois premiers sont les fonds du projet (Identité › Fonds des visuels).</p></div>`;
  }

  function slideTab() {
    const s = curSlide();
    const e = cur();
    const head = e ? element(e) : `<div class="grp"><div class="grp-title">Diapositive ${S.slide + 1}</div><p class="hint">Clique sur un élément pour le retoucher, double-clic sur un texte pour l’écrire. Tout ce que Claude a posé se déplace, s’agrandit et se tourne.</p></div>`;
    return head + adds() + layers(s) + backgrounds(s);
  }

  // ---------------------------------------------------------------- mises en page
  function card(t, kind, k) {
    const s = curSlide();
    const { slide } = R.apply(s, t);
    return `<button class="tpl ${s.layout === t.id ? 'on' : ''}" data-tpl="${kind}:${t.id}" title="Appliquer « ${esc(t.name)} » à la diapositive ${S.slide + 1}">
      ${R.slide(slide, ctx({ k, i: S.slide }))}<span class="tpl-name">${esc(t.name)}</span>${kind === 'p' ? `<span class="tpl-by">${t.by === 'claude' ? 'par Claude' : 'par toi'} · ${t.when}</span>` : ''}</button>`;
  }

  function layoutsTab() {
    const save = S.naming
      ? `<form class="save-tpl" data-save-form><input data-tpl-name value="Ma mise en page" aria-label="Nom de la mise en page"><button class="btn sm primary" type="submit">Enregistrer</button><button class="btn sm quiet" type="button" data-cancel-name>Annuler</button></form>`
      : `<button class="btn sm" data-save-tpl>${ic('plus', 13)} Enregistrer cette diapositive comme mise en page</button>`;
    return `<div class="grp"><div class="grp-title">Mises en page</div><p class="hint">Un clic l’applique à la diapositive ${S.slide + 1} : ses textes et son image restent, seule la mise en page change. Les aperçus montrent déjà tes textes.</p></div>
      <div class="grp"><div class="grp-label">Du projet · ${D.projectLayouts.length}</div><div class="tpls">${D.projectLayouts.map((t) => card(t, 'p', 0.138)).join('')}</div>
        ${save}<a class="link" href="#gabarits">Les voir toutes dans Identité › Mises en page ${ic('chevR', 12)}</a></div>
      <div class="grp"><div class="grp-label">De départ · ${D.base.length}</div><div class="tpls small">${D.base.map((t) => card(t, 'b', 0.088)).join('')}</div></div>`;
  }

  function postTab() {
    return `<div class="grp"><div class="grp-title">Publication</div>
      <div class="row-wrap"><span class="chip">${ic('carousel', 12)} Carrousel · ${deck().length} images</span><span class="chip">Instagram</span><span class="chip">${ic('clock', 12)} jeu. 18:00</span></div>
      <label class="field">Légende<textarea data-f="caption" rows="9">${esc(D.caption)}</textarea></label>
      <p class="hint">Rien ne change ici : la légende, l’heure et la publication automatique marchent comme aujourd’hui.</p></div>`;
  }

  function mediaTab() {
    const e = cur();
    const what = e?.type === 'image' ? 'Un clic remplace l’image choisie.' : 'Un clic pose l’image sur la diapositive ; choisis d’abord une image pour la remplacer.';
    return `<div class="grp"><div class="grp-title">Médiathèque</div><p class="hint">${what}</p>
      <div class="media-grid">${D.media.map((v) => `<button data-media="${v.id}" title="${esc(v.desc)}" style="background-image:url('${window.MEDIA.src(v)}')"></button>`).join('')}</div></div>`;
  }

  // ---------------------------------------------------------------- aujourd'hui
  function before() {
    const lays = D.base.map((t) => `<span class="tpl ${t.id === 'photo' ? 'on' : ''}">${R.slide(t, ctx({ k: 0.088, i: 1 }))}<span class="tpl-name">${esc(t.name)}</span></span>`).join('');
    return `${tabs([['slide', `Diapositives ${D.baked.length}`], ['post', 'Publication'], ['media', 'Médiathèque']], 'slide')}<div class="pbody">
      <div class="howbox main">${ic('alert', 16)}<div><b>Cette diapositive est une seule image.</b> Codex l’a dessinée avec son texte : le titre, la pastille et les phrases n’existent pas en tant que texte. Pour changer un mot, il faut redessiner toute la diapositive.</div></div>
      <div class="grp"><div class="grp-label">Mise en page</div><div class="tpls small">${lays}</div><p class="hint">9 mises en page fixes. Le style demandé n’entrait dans aucune : Claude a pris « Photo seule ».</p></div>
      <div class="grp"><div class="grp-label">Textes</div>${['Surtitre', 'Titre', 'Texte'].map((l) => `<label class="field">${l}<input disabled placeholder="vide : le texte est dans l’image"></label>`).join('')}</div>
      <div class="grp"><div class="grp-label">Image</div><div class="old-img">${R.slide(D.baked[S.slide], ctx({ k: 0.05, i: S.slide }))}<div><b>@generated/noel-carrousel-${S.slide + 1}.png</b><span>Dessinée par Codex · 1024 × 1536</span></div></div>
        <button class="btn sm" data-redraw>${ic('sparkles', 13)} Redessiner avec Codex (1 à 3 min)</button></div>
    </div>`;
  }

  function render() {
    if (S.mode === 'avant') return before();
    const body = { slide: slideTab, layouts: layoutsTab, post: postTab, media: mediaTab }[S.tab]();
    return `${tabs([['slide', 'Diapositive'], ['layouts', 'Mises en page'], ['post', 'Publication'], ['media', 'Médiathèque']], S.tab)}<div class="pbody" id="pbody">${body}</div>`;
  }

  // ---------------------------------------------------------------- réglages
  function set(prop, v) {
    const s = curSlide();
    if (prop === 'slide.background') {
      push();
      s.background = v;
      return App.renderEditor();
    }
    const e = cur();
    if (!e) return;
    push();
    if (prop === 'bg.style') e.bg = v ? { style: v, color: e.bg?.color || 'accent' } : null;
    else if (prop === 'bg.color') e.bg = { ...(e.bg || { style: 'pastille' }), color: v };
    else if (prop === 'frame') e.frame = v || undefined;
    else e[prop] = v;
    App.renderEditor();
  }

  /** Ajouter un élément au milieu de la diapositive, puis le choisir. */
  function add(what) {
    const s = curSlide();
    let e;
    if (what === 'shapes') {
      S.shapes = !S.shapes;
      return App.renderPanel();
    }
    if (what === 'image') {
      S.tab = 'media';
      S.sel = null;
      App.renderEditor();
      return toast('Choisis une image dans la médiathèque : elle se pose au milieu de la diapositive.');
    }
    if (what === 'text') e = { type: 'text', role: 'text', text: 'Ton texte', font: 'texte', size: 44, color: R.lum(R.bgBase(s.background, b())) > 0.4 ? 'encre' : 'blanc', x: 20, y: 46, w: 60, align: 'center' };
    else if (what === 'decor') e = { type: 'decor', role: 'decor', kind: 'houx', x: 35, y: 40, w: 30, h: 13.4, shadow: true };
    else e = { type: 'shape', kind: what.split(':')[1], color: 'accent', x: 40, y: 42, w: 20, h: 16 };
    if (e.kind === 'scotch') e.h = 4.4;
    push();
    e.id = R.uid();
    s.elements.push(e);
    S.sel = e.id;
    S.shapes = false;
    App.renderEditor();
    if (what === 'text') ED.startEdit(e.id);
    if (what === 'decor') toast('Codex dessine un décor sur fond transparent, sans texte (simulé : un brin de houx).');
  }

  function media(id) {
    const v = window.MEDIA.visuals.find((x) => x.id === id);
    const s = curSlide();
    const e = cur();
    push();
    if (e?.type === 'image') e.src = id;
    else {
      const ne = { id: R.uid(), type: 'image', role: s.elements.some((x) => x.role === 'image') ? 'illustration' : 'image', src: id, frame: 'polaroid', shadow: true, x: 25, y: 25, w: 50 };
      // Le polaroïd ajoute ses marges (4,5 % autour, 16 % en bas) à l'image.
      ne.h = Math.round(ne.w * 0.8 * (0.91 / v.ratio + 0.205) * 10) / 10;
      s.elements.push(ne);
      S.sel = ne.id;
    }
    App.renderEditor();
  }

  function applyTpl(key) {
    const [kind, id] = key.split(':');
    const t = (kind === 'p' ? D.projectLayouts : D.base).find((x) => x.id === id);
    push();
    const { slide, dropped } = R.apply(curSlide(), t);
    D.slides[S.slide] = slide;
    S.sel = null;
    App.renderEditor();
    const lost = dropped.map((e) => `« ${ED.label(e)} »`).join(', ');
    toast(`Mise en page « ${esc(t.name)} » appliquée.${lost ? ` Pas de place pour ${lost} : ⌘Z pour revenir.` : ' ⌘Z pour revenir.'}`);
  }

  function saveTpl(name) {
    const s = curSlide();
    const id = `perso-${Date.now().toString(36)}`;
    D.projectLayouts.unshift({ id, name: name || 'Ma mise en page', by: 'toi', when: 'aujourd’hui', note: `enregistrée depuis la diapositive ${S.slide + 1}`, used: 1, ...R.clone(s), layout: id });
    s.layout = id;
    S.naming = false;
    App.renderEditor();
    toast(`« ${esc(name)} » rejoint les mises en page du projet : Claude pourra repartir d’elle.`);
  }

  function onClick(ev) {
    const t = ev.target;
    const q = (sel) => t.closest(sel);
    if (q('[data-set]')) return set(q('[data-set]').dataset.set, q('[data-set]').dataset.v);
    if (q('[data-step]')) {
      const [prop, d] = q('[data-step]').dataset.step.split('|');
      const e = cur();
      push();
      e[prop] = Math.max(12, (e[prop] || 0) + Number(d));
      return App.renderEditor();
    }
    if (q('[data-layer-act]')) {
      S.sel = q('[data-layer]').dataset.layer;
      return ED.act(q('[data-layer-act]').dataset.layerAct);
    }
    if (q('[data-layer]')) {
      S.sel = q('[data-layer]').dataset.layer;
      S.editing = null;
      return App.renderEditor();
    }
    if (q('[data-add]')) return add(q('[data-add]').dataset.add);
    if (q('[data-tpl]')) return applyTpl(q('[data-tpl]').dataset.tpl);
    if (q('[data-media]')) return media(q('[data-media]').dataset.media);
    if (q('[data-save-tpl]')) {
      S.naming = true;
      App.renderPanel();
      const i = document.querySelector('[data-tpl-name]');
      i?.focus();
      i?.select();
      return;
    }
    if (q('[data-cancel-name]')) { S.naming = false; return App.renderPanel(); }
    if (q('[data-desel]')) { S.sel = null; return App.renderEditor(); }
    if (q('[data-redraw]')) return toast('Codex redessine toute la diapositive, texte compris : 1 à 3 minutes, et l’illustration change un peu.');
    if (q('[data-act]')) return ED.act(q('[data-act]').dataset.act);
  }

  function onInput(ev) {
    const t = ev.target;
    const e = cur();
    if (t.dataset.f === 'caption') return void (D.caption = t.value);
    if (!e) return;
    if (t.dataset.f === 'text' || t.dataset.range) {
      if (!S.pending) S.pending = snap();
      if (t.dataset.f === 'text') e.text = t.value;
      else {
        e[t.dataset.range] = Number(t.value);
        const val = t.parentElement.querySelector('.val');
        if (val) val.textContent = t.dataset.range === 'opacity' ? `${Math.round(t.value * 100)} %` : `${Math.round(t.value)}°`;
      }
      App.renderStage();
    }
  }

  function onChange(ev) {
    const t = ev.target;
    const e = cur();
    if (S.pending && (t.dataset.f === 'text' || t.dataset.range)) {
      push(S.pending);
      S.pending = null;
      App.renderTop();
      return;
    }
    if (!e) return;
    if (t.matches('[data-role]')) { push(); e.role = t.value; return App.renderEditor(); }
    if (t.dataset.check) { push(); e[t.dataset.check] = t.checked; return App.renderEditor(); }
  }

  window.PN = { render, onClick, onInput, onChange, saveTpl };
})();
