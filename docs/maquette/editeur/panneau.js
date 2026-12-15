/* Maquette de l'éditeur : le panneau « Édition ». En haut, ce que tu touches (le contenu, une diapositive ou un
   calque), sa couleur reprise sur l'image ; dessous, seulement les réglages de ce niveau. */
(function () {
  let A;
  const sec = (title, body, aside = '') => `<section class="ps"><header><h4>${title}</h4>${aside}</header>${body}</section>`;
  const seg = (opts, on) => `<div class="seg sm">${opts.map(([v, l]) => `<button class="${v === on ? 'on' : ''}" data-toast="${A.esc(l)}">${A.esc(l)}</button>`).join('')}</div>`;
  const prow = (label, body) => `<div class="prow"><span>${label}</span><div>${body}</div></div>`;
  const dots = (on, auto) => `<div class="dots">${auto ? `<button class="dot auto ${on ? '' : 'on'}" title="${auto}">A</button>` : ''}${ED.COLORS.map(([c, l]) => `<button class="dot ${on === c ? 'on' : ''}" style="--c:${ED.identity(A.video() ? 'video' : 'slides').pal[c]}" title="${l}" data-toast="${l}"></button>`).join('')}</div>`;
  const btn = (label, icon, toast, cls = '') => `<button class="btn sm ${cls}" data-toast="${A.esc(toast)}">${icon ? A.ic(icon, 13) : ''}${label}</button>`;

  /** L'en-tête du panneau : le chemin (chaque étape y ramène), ce que tu touches, et ce que ça change. */
  function scope(kind, title, says, aside = '') {
    const { S, F } = A;
    const whole = A.video() ? 'Vidéo' : F().label;
    const path = [`<button data-crumb="content" ${S.fmt === 'image' || S.fmt === 'text' ? 'disabled' : ''}>${A.ic(F().icon, 12)} ${whole}</button>`];
    if (kind !== 'content' && S.fmt !== 'image') path.push(`<button data-crumb="slide">${A.esc(A.unitName())}</button>`);
    if (kind === 'layer') path.push(`<span>${A.esc(A.elName(A.curEl()))}</span>`);
    const icon = kind === 'content' ? F().icon : kind === 'slide' ? (A.video() ? 'video' : 'image') : { text: 'type', image: 'image', shape: 'shapes', sticker: 'sticker' }[A.curEl().type] ?? 'type';
    const close = kind === 'content' || (kind === 'slide' && (S.fmt === 'image' || S.fmt === 'text')) ? ''
      : `<button class="btn icon sm ghost" data-up title="${kind === 'layer' ? `Revenir à ${A.video() ? 'l’écran' : `la ${F().unit.toLowerCase()}`}` : 'Revenir au contenu entier'} (Échap)">${A.ic('x', 14)}</button>`;
    return `<header class="scope s-${kind}"><nav class="crumbs">${path.join(A.ic('chevR', 11))}</nav>
      <div class="scope-row"><span class="scope-ic">${A.ic(icon, 15)}</span><h3>${title}</h3>${aside}${close}</div>
      <p class="scope-says">${says}</p></header>`;
  }

  const modes = () => `<div class="modes seg"><button class="on" data-mode="edit">${A.ic('sliders', 13)} Édition</button><button data-mode="pub">${A.ic('send', 13)} Publication</button></div>`;

  // ---------------------------------------------------------------- calques

  function layers(els, add = true) {
    const ICON = { text: 'type', image: 'image', shape: 'shapes', sticker: 'sticker' };
    const rows = els.slice().reverse().map((e) => `<button class="lyr ${A.S.el === e.id ? 'on' : ''} ${e.hidden ? 'off' : ''}" data-layer="${e.id}">${A.ic(ICON[e.type] ?? 'type', 13)}
      <span class="nm">${A.esc(A.elName(e))}</span><span class="sh">${A.esc(A.elShort(e))}</span>
      <span class="ib" title="Verrouiller">${A.ic(e.locked ? 'lock' : 'unlock', 12)}</span><span class="ib" title="Cacher">${A.ic(e.hidden ? 'eyeOff' : 'eye', 12)}</span></button>`).join('');
    const adds = A.video()
      ? `${btn('Texte', 'plus', 'Texte ajouté')}${btn('Compte', 'plus', 'Compte ajouté')}${btn('Logo', 'plus', 'Logo ajouté')}${btn('Forme', 'plus', 'Choisis une forme')}`
      : `${btn('Texte', 'type', 'Texte ajouté au milieu')}<button class="btn sm" data-sheet="media" data-for="une nouvelle image sur la ${A.F().unit.toLowerCase()} ${A.S.slide + 1}">${A.ic('image', 13)}Image</button>${btn('Forme', 'shapes', 'Choisis une forme')}${btn('Décor', 'leaf', 'Décrit le décor à Codex')}`;
    return sec(`Calques <span class="faint">· ${els.length}</span>`, `<div class="lyrs">${rows}</div>${add ? `<div class="adds"><span class="faint">Ajouter</span>${adds}</div>` : ''}`,
      '<span class="faint small">le premier est devant</span>');
  }

  // ---------------------------------------------------------------- carrousel, image, story

  function contentLevel() {
    const { F, S } = A;
    const f = F();
    const animated = f.slides.filter((s) => s.dur).length;
    const rows = f.slides.map((s, i) => `<button class="srow ${S.slide === i ? 'on' : ''}" data-go="${i}"><span class="srow-th">${A.slideHtml(i, 46, false)}</span>
      <span class="grow"><b>${f.unit} ${i + 1}</b><small>${ED.usage.rowType(i)}${s.dur ? ` · animée ${String(s.dur).replace('.', ',')} s` : ''}</small>${s.problem ? `<small class="warn">${A.ic('alert', 11)} ${A.esc(s.problem)}</small>` : ''}</span>
      <span class="ib" title="Dupliquer">${A.ic('dup', 13)}</span><span class="ib" title="Supprimer">${A.ic('trash', 13)}</span></button>`).join('');
    return `${scope('content', `${f.label === 'Story' ? 'Toute la story' : `Tout le ${f.label.toLowerCase()}`} <span class="faint">· ${f.slides.length} ${f.units}</span>`, `Ce que tu règles ici vaut pour toutes les ${f.units}. Clique sur l’image pour revenir à une ${f.unit.toLowerCase()}.`)}
      <div class="pbody">
      ${ED.usage.modelSec()}
      ${sec(`${f.units[0].toUpperCase()}${f.units.slice(1)}`, `<div class="srows">${rows}</div><div class="row">${btn(`Ajouter une ${f.unit.toLowerCase()}`, 'plus', 'Ajoutée à la fin')}</div><p class="hint">Glisse une ${f.unit.toLowerCase()} pour changer l’ordre.</p>`)}
      ${sec('Couleurs, polices et tailles', `<p class="hint">Celles de l’identité des carrousels, images et stories : <button class="link" data-view="studio" data-fam="slides">Identité</button>. Ici, chaque calque peut s’en écarter.</p>`)}
      ${sec('Animation', `<p class="hint">${animated ? `${animated} ${f.unit.toLowerCase()}${animated > 1 ? 's' : ''} sur ${f.slides.length} ${animated > 1 ? 'sont animées' : 'est animée'} : à l’export, ${f.label === 'Story' ? 'la story' : 'le carrousel'} part en vidéo (Reel, TikTok).` : 'Aucune animation : le contenu part en images.'}</p>`)}
      ${sec('Télécharger', `<div class="row">${f.label === 'Carrousel' ? btn('PDF (LinkedIn)', 'download', 'PDF…') : ''}${btn('Les images', 'download', 'Images…')}${btn('Une vidéo', 'play', 'Vidéo…')}</div>`)}
      </div>`;
  }

  function slideLevel() {
    const { F, S } = A;
    const f = F();
    const s = A.slideOf();
    const n = f.slides.length;
    const unit = f.unit.toLowerCase();
    const bg = s.bg.kind === 'photo'
      ? `<div class="pick-row"><img src="${ED.img(s.bg.src)}" alt=""><span class="grow">Photo · voile ${Math.round(s.bg.veil * 100)} %</span><button class="btn sm" data-sheet="media" data-for="le fond de la ${unit} ${S.slide + 1}">Changer</button></div>
        ${prow('Voile', `<input type="range" min="0" max="90" value="${s.bg.veil * 100}">`)}`
      : `${prow('Couleur', dots(s.bg.color))}<div class="row"><button class="btn sm" data-sheet="media" data-for="le fond de la ${unit} ${S.slide + 1}">${A.ic('image', 13)}Une photo en fond</button></div>`;
    const sticker = s.sticker !== undefined || S.fmt === 'story'
      ? sec('Sticker <span class="faint">· à poser dans Instagram</span>', `<div class="chips">${['Aucun', 'Sondage', 'Quiz', 'Question', 'Curseur', 'Compte à rebours', 'Lien'].map((k) => `<button class="chip ${(s.sticker?.kind ?? 'Aucun') === k ? 'on' : 'line'}" data-toast="${k}">${k}</button>`).join('')}</div>
        <p class="hint">${s.sticker ? 'Il est sur l’écran comme un calque : clique-le pour écrire la question et les réponses. La story se publiera depuis ton téléphone.' : 'Sans sticker, la story part toute seule à son heure.'}</p>`) : '';
    const ti = ED.usage.typeOf();
    const kind = ti == null ? 'libre' : ED.TPL[ED.USE[S.fmt].tpl].types[ti].name;
    const title = S.fmt === 'image' ? `L’image <span class="faint">· ${A.esc(kind)}</span>` : `${A.esc(A.unitName())} <span class="faint">· ${A.esc(kind)}</span>`;
    const says = S.fmt === 'image' ? 'Ce que tu règles ici change l’image du post. Clique un calque sur l’image pour le régler seul.'
      : `Ne touche que ${S.fmt === 'story' ? 'l’écran' : `la ${unit}`} ${S.slide + 1}. Clique un calque sur l’image pour le régler seul.`;
    return `${scope('slide', title, says)}
      <div class="pbody">
      ${layers(s.els)}
      ${S.fmt === 'image' ? ED.usage.modelSec() : ED.usage.typeSec()}
      ${sec('Fond', bg)}
      ${sec('Animation', `<p class="hint">${s.dur ? `La ${unit} part en vidéo de ${String(s.dur).replace('.', ',')} s : ses calques apparaissent dans l’ordre de lecture.` : `Fais apparaître ses calques l’un après l’autre : la ${unit} devient une courte vidéo.`}</p>
        <div class="row">${s.dur ? btn('Lire', 'play', 'Lecture') : ''}${btn(s.dur ? 'Tout animer' : 'Animer', 'sparkles', 'Animée')}${s.dur ? btn('Sans animation', '', 'Sans animation', 'ghost') : ''}</div>`)}
      ${sticker}
      </div>
      ${S.fmt === 'image' ? '' : `<footer class="pfoot"><span class="faint">${A.esc(A.unitName())}</span>
        <button class="btn icon sm" data-toast="Déplacée avant" ${S.slide ? '' : 'disabled'}>${A.ic('chevL', 14)}</button><button class="btn icon sm" data-toast="Déplacée après" ${S.slide < n - 1 ? '' : 'disabled'}>${A.ic('chevR', 14)}</button>
        <button class="btn sm" data-toast="Dupliquée">${A.ic('dup', 13)}Dupliquer</button><button class="btn sm ghost danger" data-toast="Supprimée">${A.ic('trash', 13)}</button></footer>`}`;
  }

  function placeRows() {
    const b = (k, t) => `<button class="btn icon sm" title="${t}" data-toast="${t}">${A.ic(k, 15)}</button>`;
    return `${prow(`Sur la ${A.video() ? 'vidéo' : A.F().unit.toLowerCase()}`, `<span class="btns">${b('pL', 'Contre la marge gauche')}${b('pC', 'Centré dans la largeur')}${b('pR', 'Contre la marge droite')}</span><span class="btns">${b('pT', 'Contre la marge du haut')}${b('pM', 'Centré dans la hauteur')}${b('pB', 'Contre la marge du bas')}</span>`)}
      ${prow('Rotation', '<input type="range" min="-45" max="45" value="0"><span class="num faint">0°</span>')}
      ${prow('Ordre', `${btn('Devant', 'up', 'Passé devant')}${btn('Derrière', 'down', 'Passé derrière')}`)}`;
  }

  const appear = (e) => sec('Apparition', `${seg([['', 'Aucune'], ['fondu', 'Fondu'], ['montee', 'Montée'], ['glisse', 'Glissé'], ['zoom', 'Zoom'], ...(e.type === 'text' ? [['machine', 'Machine à écrire']] : [])], e.anim ?? '')}
    ${e.type === 'text' && e.anim && e.anim !== 'machine' ? seg([['tout', 'D’un bloc'], ['mot', 'Mot par mot'], ['point', 'Ligne par ligne']], e.by ?? 'tout') : ''}`, '<span class="faint small">quand ça part en vidéo</span>');

  function textBody(e) {
    const vid = A.video();
    const sc = vid ? A.screen() : '';
    let field = `<textarea rows="${Math.min(5, A.plain(e.text).length / 34 + 2)}">${A.esc(e.text)}</textarea><p class="hint">**mot** le met en couleur · ou double-clic sur l’image pour écrire dessus</p>`;
    if (vid && e.role === 'title' && sc === 'hook') field = `<textarea rows="2">${A.esc(e.text)}</textarea><p class="hint">L’accroche de la vidéo · *mot* pour le faire ressortir</p>`;
    if (vid && e.role === 'text' && sc === 'scene') field = `<textarea rows="2">${A.esc(e.text)}</textarea><p class="hint">Le texte de la scène ${A.S.slide + 1} seulement. Sa place et son style suivent « Vaut pour », juste au-dessus.</p>`;
    if (vid && sc === 'end' && (e.role === 'title' || e.role === 'text')) field = `<p class="hint">Fixe dans le modèle : le même à la fin de chaque vidéo. <button class="link" data-tpl-open="v_enigme" data-ttype="2" data-tel="${e.id}">Le changer dans le modèle</button>.</p>`;
    if (vid && e.role === 'handle') field = '<p class="hint">Le compte du projet (Identité › Commun), placé par le modèle.</p>';
    if (vid && e.role === 'number') field = '<p class="hint">Le numéro de chaque scène, écrit par l’app.</p>';
    return `${sec('Texte', field)}
      ${sec('Style', `${prow('Police', seg([['titre', 'Des titres'], ['texte', 'Des textes']], e.font))}
        ${prow('Taille', `<span class="stepper"><button class="btn icon sm" data-toast="Plus petit">−</button><b class="num">${e.size}</b><button class="btn icon sm" data-toast="Plus grand">+</button></span>`)}
        ${vid ? prow('Graisse', seg([['500', 'Moyenne'], ['700', 'Grasse'], ['900', 'Noire']], e.font === 'titre' ? '700' : '500')) : ''}
        ${prow('Couleur', dots(e.color, 'Lisible sur le fond'))}
        ${/\*/.test(e.text ?? '') ? prow('Mots en couleur', dots('vive', 'La mise en avant')) : ''}
        ${prow('Alignement', seg([['left', 'Gauche'], ['center', 'Centre'], ['right', 'Droite']], e.align))}
        ${prow(vid ? 'Encadré' : 'Fond', seg([['', 'Aucun'], ['carte', 'Carte'], ['pastille', 'Pastille'], ['bandeau', 'Bandeau'], ['surligne', 'Surligné']], e.bg ?? ''))}
        <div class="chks"><label class="chk"><input type="checkbox"> Une ligne par point</label><label class="chk"><input type="checkbox"> Majuscules</label><label class="chk"><input type="checkbox" ${e.bg ? '' : 'checked'}> Ombre</label></div>`)}`;
  }

  function imageBody(e) {
    if (e.src === '@logo') return sec('Logo', `<div class="pick-row"><img src="${ED.img('q-icone.jpg')}" alt=""><span class="grow">Le logo du projet<small class="faint">Il se change dans Identité</small></span></div>`);
    const name = ED.MEDIA.find(([f]) => f === e.src)?.[1] ?? e.src;
    return `${sec('Image', `<div class="pick-row"><img src="${ED.img(e.src)}" alt=""><span class="grow">${A.esc(name)}</span><button class="btn sm" data-sheet="media" data-for="cette image">Changer</button></div>
        ${prow('Cadre', seg([['', 'Aucun'], ['arrondi', 'Arrondi'], ['polaroid', 'Polaroïd'], ['rond', 'Rond'], ['arche', 'Arche']], e.frame))}
        ${prow('Remplir', seg([['cover', 'Tout le cadre'], ['contain', 'Image entière']], e.fit))}
        ${prow('Cadrage', '<input type="range" value="50"><input type="range" value="40">')}
        <label class="chk"><input type="checkbox"> Ombre portée</label>`)}
      ${sec('Faire dessiner par Codex', `<textarea rows="2" placeholder="Ce que l’image montre : un bureau en désordre la nuit, vu de dessus…"></textarea><div class="row">${btn('Dessiner avec Codex', 'sparkles', 'Codex dessine… (30 s à 3 min)')}</div>`, '<span class="faint small">sans texte dans l’image</span>')}`;
  }

  function stickerBody() {
    const k = A.slideOf().sticker;
    return sec(`${k.kind}`, `<label class="fld">Question<input value="${A.esc(k.text)}"></label><label class="fld">Réponses <span class="faint">· une par ligne, 2 à 4</span><textarea rows="3">${A.esc(k.options.join('\n'))}</textarea></label>
      <p class="hint">Instagram ne pose pas de sticker par son API : cette story se publiera depuis ton téléphone, l’app te dira lequel poser et sur quel écran. Sa place ici te sert de repère.</p>`);
  }

  function layerLevel() {
    const { S } = A;
    const e = A.curEl();
    const vid = A.video();
    const sc = vid ? A.screen() : '';
    const short = A.elShort(e);
    const allScenes = vid && sc === 'scene' && !S.ownScene[S.slide];
    const says = vid
      ? sc === 'scene' ? (allScenes ? 'Sa place et son style valent pour <b>toutes les scènes</b> (2 à 5). Le texte, lui, est celui de cette scène.' : `Sa place et son style ne valent que pour <b>la scène ${S.slide + 1}</b>, qui a sa propre mise en page.`)
        : sc === 'hook' ? 'Ne touche que l’écran d’accroche, au début de la vidéo.' : 'Ne touche que l’écran de fin de cette vidéo.'
      : `Ne touche que ce ${e.type === 'image' ? 'calque' : e.type === 'sticker' ? 'sticker' : 'texte'}, sur ${S.fmt === 'story' ? 'l’écran' : `la ${A.F().unit.toLowerCase()}`} ${S.slide + 1}.`;
    const role = e.type === 'text' && !vid ? `<select class="role" title="Son rôle : le titre reste le titre quand on change de mise en page"><option>${A.esc(A.elName(e))}</option><option>Texte</option><option>Surtitre</option><option>Texte libre</option></select>` : '';
    const scopeSwitch = vid && sc === 'scene' ? `<div class="scope-switch">${A.ic('layers', 12)} Vaut pour <div class="seg sm"><button class="${allScenes ? 'on' : ''}" data-own="0">Toutes les scènes</button><button class="${allScenes ? '' : 'on'}" data-own="1">Scène ${S.slide + 1} seulement</button></div></div>` : '';
    const body = e.type === 'text' ? textBody(e) : e.type === 'image' ? imageBody(e) : e.type === 'sticker' ? stickerBody() : sec('Forme', `${prow('Couleur', dots(e.color))}${prow('Opacité', '<input type="range" value="100">')}`);
    return `${scope('layer', `${A.esc(A.elName(e))}${short ? ` <q>${A.esc(short)}</q>` : ''}`, says, role)}
      ${scopeSwitch}${ED.usage.fieldLine()}
      <div class="pbody">${body}${sec('Place', placeRows())}${e.type === 'sticker' ? '' : appear(e)}</div>
      <footer class="pfoot"><button class="btn sm" data-toast="Dupliqué">${A.ic('dup', 13)}Dupliquer</button>
        ${vid ? '' : `<button class="btn sm" data-toast="Verrouillé : il ne bouge plus, et Iris n’y touche pas">${A.ic('unlock', 13)}Verrouiller</button>`}
        <button class="btn sm magic" data-toast="Dis à Iris ce qu’il faut changer sur ce calque">${A.ic('sparkles', 13)}Demander à Iris</button>
        <span class="grow"></span><button class="btn icon sm ghost danger" data-toast="Supprimé" title="Supprimer">${A.ic('trash', 14)}</button></footer>`;
  }

  // ---------------------------------------------------------------- vidéo

  function videoContent() {
    const f = A.F();
    const total = f.scenes.reduce((a, b) => a + b.dur, 0) + 2.5;
    const rows = f.scenes.map((s, i) => `<button class="srow ${A.S.slide === i ? 'on' : ''}" data-go="${i}"><span class="srow-th v"><img src="${ED.img(s.src)}" alt=""></span>
      <span class="grow"><b>${i === 0 ? 'Accroche · scène 1' : `Scène ${i + 1}`}</b><small>${A.esc(A.plain(i === 0 ? f.hook : s.text))}</small></span><span class="num faint">${String(s.dur).replace('.', ',')} s</span></button>`).join('');
    return `${scope('content', `Toute la vidéo <span class="faint">· ${f.scenes.length} scènes · ${Math.round(total)} s</span>`, 'Ce que tu règles ici vaut pour toute la vidéo. Clique une scène (ici ou sous l’image) pour la régler seule.')}
      <div class="pbody">
      ${ED.usage.modelSec()}
      ${sec('Accroche <span class="faint">· 26/70</span>', `<textarea rows="2">${A.esc(f.hook)}</textarea><p class="hint">*mot* pour le mettre en couleur. Elle s’affiche sur la scène 1.</p>`)}
      ${sec('Voix off', `<div class="pick-row"><span class="ic-box">${A.ic('mic', 16)}</span><span class="grow">${A.esc(f.voice)}<small class="faint">Lit l’accroche puis le texte de chaque scène</small></span><button class="btn sm" data-toast="Voix refaite">Refaire</button></div>`)}
      ${sec('Scènes', `<div class="srows">${rows}</div><div class="row">${btn('Ajouter une scène', 'plus', 'Choisis le visuel')}</div>`)}
      ${sec('Écran de fin', `<p class="hint">Il vient du modèle : le même à la fin de chaque vidéo « ${A.esc(ED.TPL.v_enigme.name)} ». <button class="link" data-tpl-open="v_enigme" data-ttype="2">Le modifier dans le modèle</button>, ou clique « Fin » sous l’image pour le retoucher sur cette vidéo.</p>`)}
      </div>`;
  }

  function videoScene() {
    const { S, F } = A;
    const f = F();
    const sc = A.screen();
    const i = S.slide;
    const s = f.scenes[i];
    const own = !!S.ownScene[i];
    const visual = sc === 'end' ? '' : sec('Visuel', `<div class="pick-row"><img class="v" src="${ED.img(s.src)}" alt=""><span class="grow">${A.esc(ED.MEDIA.find(([x]) => x === s.src)?.[1] ?? s.src)}</span><button class="btn sm" data-sheet="media" data-for="la scène ${i + 1}">Changer</button></div>
      ${prow('Durée', `<input class="num-in" value="${String(s.dur).replace('.', ',')}"> s`)}${prow('Cadrage', seg([['', 'Centre'], ['haut', 'Haut'], ['visage', 'Visage']], ''))}`);
    const text = sc === 'hook' ? sec('Accroche <span class="faint">· de toute la vidéo</span>', `<textarea rows="2">${A.esc(f.hook)}</textarea>`)
      : sc === 'scene' ? sec(`Texte de la scène ${i + 1} <span class="faint">· ${A.plain(s.text).length}/90</span>`, `<textarea rows="2">${A.esc(s.text)}</textarea><p class="hint">*mot* pour le faire ressortir · la voix off le lit.</p>`)
      : sec('Textes', '<p class="hint">Le titre et les lignes de fin sont fixes dans le modèle : <button class="link" data-tpl-open="v_enigme" data-ttype="2">les changer dans le modèle</button>.</p>');
    const layout = sc === 'scene'
      ? sec('Mise en page', `<p class="hint">${own ? `La scène ${i + 1} a sa propre mise en page, hors modèle.` : 'Les scènes 2 à 5 suivent l’écran « Scène » du modèle Énigme : ce que tu y changes ici vaut pour toutes les scènes de cette vidéo.'} <button class="link" data-tpl-open="v_enigme" data-ttype="1">Modifier dans le modèle</button></p>
        <div class="seg sm wide"><button class="${own ? '' : 'on'}" data-own="0">Comme les autres scènes</button><button class="${own ? 'on' : ''}" data-own="1">Propre à la scène ${i + 1}</button></div>`)
      : '';
    const bg = sec('Fond', `${prow('Fond', `<div class="dots"><button class="dot img ${sc === 'end' ? '' : 'on'}" title="${sc === 'end' ? 'Image de fin' : 'Image de la scène'}">${A.ic('image', 11)}</button>${ED.COLORS.map(([c, l]) => `<button class="dot" style="--c:${ED.C[c]}" title="${l}"></button>`).join('')}</div>`)}${prow('Voile', seg([['', 'Aucun'], ['haut', 'En haut'], ['bas', 'En bas']], 'bas'))}`);
    const title = sc === 'hook' ? 'Accroche <span class="faint">· scène 1</span>' : sc === 'end' ? 'Écran de fin' : `Scène ${i + 1} <span class="faint">· sur ${f.scenes.length}</span>`;
    const says = sc === 'hook' ? 'Le premier écran : la scène 1 et l’accroche. Clique un calque sur l’image pour le régler seul.'
      : sc === 'end' ? 'Le dernier écran de la vidéo. Clique un calque sur l’image pour le régler seul.'
      : `Le visuel, la durée et le texte ne touchent que la scène ${i + 1}. Clique un calque sur l’image pour le régler.`;
    return `${scope('slide', title, says)}
      <div class="pbody">${visual}${text}${layout}${layers(A.elsOf())}${bg}</div>
      ${sc === 'end' ? '' : `<footer class="pfoot"><span class="faint">${A.esc(A.unitName())}</span><button class="btn icon sm" data-toast="Avancée" ${i ? '' : 'disabled'}>${A.ic('chevL', 14)}</button><button class="btn icon sm" data-toast="Reculée">${A.ic('chevR', 14)}</button>
        <span class="grow"></span><button class="btn sm ghost danger" data-toast="Scène retirée">${A.ic('trash', 13)} Retirer</button></footer>`}`;
  }

  // ---------------------------------------------------------------- post texte

  function textLevel() {
    const f = A.F();
    return `${scope('content', 'Le post <span class="faint">· LinkedIn</span>', 'Un post texte n’a qu’un niveau : son texte et son image facultative.')}
      <div class="pbody">
      ${sec(`Texte <span class="faint">· ${f.body.length}/3000</span>`, `<textarea rows="14">${A.esc(f.body)}</textarea><p class="hint">Texte brut : LinkedIn n’affiche pas le Markdown. Les 210 premiers caractères se lisent avant « voir plus ».</p>`)}
      ${sec('Image <span class="faint">· facultative</span>', `<div class="row"><button class="btn sm" data-sheet="media" data-for="l’image du post">${A.ic('image', 13)}Ajouter une image</button></div><p class="hint">Sous le texte, comme sur le réseau. Pour une image travaillée (titre, couleurs), passe le post en format Image.</p>`)}
      </div>`;
  }

  ED.panel = (api) => {
    A = api;
    ED.usage.set(api);
    const { S } = A;
    const body = S.fmt === 'text' ? textLevel()
      : A.curEl() ? layerLevel()
      : A.video() ? (S.level === 'content' ? videoContent() : videoScene())
      : S.level === 'content' && S.fmt !== 'image' ? contentLevel() : slideLevel();
    return `${modes()}${body}`;
  };
  ED.ui = { sec, seg, prow, dots, btn, scope: (...a) => scope(...a) };
})();
