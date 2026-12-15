/* Maquette : l'éditeur d'un modèle. La même page que l'éditeur de contenu, et les mêmes trois niveaux :
   le modèle entier › un type de diapositive (un écran pour la vidéo) › un calque, qui est un champ ou fixe. */
(function () {
  let A;
  const T = () => ED.TPL[A.S.tpl];
  const ty = () => T().types[A.S.ttype];
  const tel = () => ty().els.find((e) => e.id === A.S.tel) ?? null;
  const vid = () => T().fam === 'video';
  const ic = (n, s) => A.ic(n, s);
  const esc = (s) => A.esc(s);
  const sec = (title, body, aside = '') => `<section class="ps"><header><h4>${title}</h4>${aside}</header>${body}</section>`;
  const prow = (label, body) => `<div class="prow"><span>${label}</span><div>${body}</div></div>`;
  const seg = (opts, on, attr = 'data-toast') => `<div class="seg sm">${opts.map(([v, l]) => `<button class="${v === on ? 'on' : ''}" ${attr}="${attr === 'data-toast' ? esc(l) : v}">${esc(l)}</button>`).join('')}</div>`;
  const btn = (label, icon, toast, cls = '') => `<button class="btn sm ${cls}" data-toast="${esc(toast)}">${icon ? ic(icon, 13) : ''}${label}</button>`;
  const pal = () => ED.identity(T().fam).pal;
  const dots = (on) => `<div class="dots">${ED.COLORS.map(([c, l]) => `<button class="dot ${on === c ? 'on' : ''}" style="--c:${pal()[c]}" title="${l}" data-toast="${l}"></button>`).join('')}</div>`;
  const ratio = (t) => (t.h === 1920 ? '9:16' : t.h === t.w ? '1:1' : '4:5');
  const unit = () => (vid() ? 'écran' : 'type de diapositive');
  const elLabel = (e) => e.ph ?? e.auto ?? (e.type === 'text' ? `« ${A.plain(e.text).slice(0, 26)} »` : ED.ROLE[e.role] ?? 'Calque');
  const kindPill = (e) => (e.ph ? '<span class="kpill f">champ</span>' : e.auto ? '<span class="kpill a">auto</span>' : '<span class="kpill x">fixe</span>');

  // ---------------------------------------------------------------- haut, scène, pellicule

  function top() {
    const t = T();
    const back = A.S.from === 'editor' ? ['editor', 'Le contenu'] : ['studio', 'Identité'];
    return `<header class="top"><button class="btn ghost sm" data-view="${back[0]}">${ic('chevL', 15)} ${back[1]}</button>
      <span class="chip tpl-chip">${ic('layers', 13)} Modèle</span><input class="top-title" value="${esc(t.name)}" aria-label="Nom du modèle">
      <span class="chip line">${ED.KINDS[t.kind]} · ${ratio(t)}</span><span class="faint small">${t.used ? `utilisé par ${t.used} contenus` : 'pas encore utilisé'}</span>
      <span class="grow"></span><span class="faint small">Aperçu</span>${seg([['exemple', 'Avec un exemple'], ['champs', 'Les champs']], A.S.tview, 'data-tview')}
      <button class="btn icon sm ghost" title="Annuler (⌘Z)">${ic('undo', 15)}</button><button class="btn icon sm ghost" title="Rétablir">${ic('redo', 15)}</button>
      <button class="btn primary sm" data-sheet="tpl-save">${ic('check', 14)} Enregistrer le modèle</button></header>`;
  }

  function stage() {
    const { S } = A;
    const t = T();
    const n = t.types.length;
    const H = Math.max(360, Math.min(window.innerHeight - 56 - 66 - 46 - 130 - 40, vid() ? 620 : 560));
    const all = S.tlevel === 'whole' ? `<span class="all-tag">${ic('layers', 13)} Tout le modèle</span>` : '';
    const strip = t.types.map((x, i) => `<button class="th tth ${S.ttype === i ? 'on' : ''} ${S.tlevel === 'whole' ? 'all' : ''}" data-ttype="${i}">${ED.paint(t, i, vid() ? 96 : 80, { mode: S.tview })}
      <span class="tth-name">${esc(x.name)}</span><span class="tth-rep">${esc(x.repeat)}</span></button>`).join('');
    const add = vid() ? '' : `<button class="th add" data-toast="Nouveau type de diapositive après « ${esc(ty().name)} »">${ic('plus', 18)}</button>`;
    return `<div class="tools"><button class="btn icon sm ghost" data-ttype="${S.ttype - 1}" ${S.ttype > 0 ? '' : 'disabled'}>${ic('chevL', 14)}</button>
        <span class="tl-name">${esc(ty().name)} <span class="faint">· ${S.ttype + 1} / ${n} · se répète : ${esc(ty().repeat)}</span></span>
        <button class="btn icon sm ghost" data-ttype="${S.ttype + 1}" ${S.ttype < n - 1 ? '' : 'disabled'}>${ic('chevR', 14)}</button><span class="grow"></span>
        <button class="btn sm ghost" data-toast="L’aperçu prend les textes et les images d’un de tes contenus">${ic('eye', 13)} Essayer avec un contenu ${ic('chevD', 12)}</button></div>
      <div class="stage-box">${all}${ED.paint(t, S.ttype, H, { interactive: true, sel: S.tel, scope: S.tlevel === 'type', mode: S.tview })}</div>
      <div class="strip tstrip">${strip}${add}</div>`;
  }

  // ---------------------------------------------------------------- panneau

  function scope(kind, title, says, aside = '') {
    const path = [`<button data-tcrumb="whole">${ic('layers', 12)} Modèle ${esc(T().name)}</button>`];
    if (kind !== 'whole') path.push(`<button data-tcrumb="type">${esc(ty().name)}</button>`);
    if (kind === 'layer') path.push(`<span>${esc(elLabel(tel()))}</span>`);
    const icon = kind === 'whole' ? 'layers' : kind === 'type' ? (vid() ? 'video' : 'image') : { text: 'type', image: 'image', shape: 'shapes', sticker: 'sticker' }[tel().type];
    const close = kind === 'whole' ? '' : `<button class="btn icon sm ghost" data-up title="Remonter d’un niveau (Échap)">${ic('x', 14)}</button>`;
    return `<header class="scope s-${kind === 'whole' ? 'content' : kind === 'type' ? 'slide' : 'layer'}"><nav class="crumbs">${path.join(ic('chevR', 11))}</nav>
      <div class="scope-row"><span class="scope-ic">${ic(icon, 15)}</span><h3>${title}</h3>${aside}${close}</div><p class="scope-says">${says}</p></header>`;
  }

  function whole() {
    const t = T();
    const rows = t.types.map((x, i) => `<button class="srow" data-ttype="${i}"><span class="srow-th ${vid() ? 'v9' : ''}">${ED.paint(t, i, 46)}</span>
      <span class="grow"><b>${esc(x.name)}</b><small>se répète : ${esc(x.repeat)} · ${x.els.filter((e) => e.ph).length} champs</small></span>
      ${vid() ? '' : `<span class="ib" title="Dupliquer">${ic('dup', 13)}</span><span class="ib" title="Supprimer">${ic('trash', 13)}</span>`}</button>`).join('');
    const famLabel = vid() ? 'des vidéos' : 'des carrousels, images et stories';
    const ident = `<div class="pick-row"><span class="dots mini">${ED.COLORS.slice(0, 4).map(([c]) => `<i class="dot" style="--c:${pal()[c]}"></i>`).join('')}</span><span class="grow">Identité ${famLabel}<small class="faint">${vid() && ED.IDENT.video.linked ? 'reprise des carrousels' : 'ses couleurs et ses polices'}</small></span><button class="btn sm ghost" data-view="studio" data-fam="${t.fam}">Ouvrir</button></div>
      <p class="hint">Le modèle ne retient que des rôles (« Couleur vive », « Titres ») : change l’identité, il suit.</p>`;
    const montage = vid() ? sec('Montage', `${(t.montage ?? []).map(([k, v]) => prow(k, esc(v))).join('')}<p class="hint">Iris s’en sert pour monter une nouvelle vidéo ; la voix et la musique restent proposées, à valider.</p>`) : '';
    const format = vid() ? '' : sec('Format', `${prow('Pour', seg([['carousel', 'Carrousel'], ['image', 'Post image'], ['story', 'Story']], t.kind))}${prow('Taille', seg([['4:5', '4:5'], ['1:1', '1:1'], ['9:16', '9:16']], ratio(t)))}`);
    const uses = (t.contents ?? []).map(([n, st]) => `<div class="urow"><span class="grow">${esc(n)}</span><span class="chip sm ${st === 'Brouillon' ? 'you' : ''}">${st}</span></div>`).join('');
    return `${scope('whole', `Tout le modèle <span class="faint">· ${t.types.length} ${vid() ? 'écrans' : 'types'}</span>`, `Ce que tu règles ici vaut pour chaque contenu fait avec « ${esc(t.name)} ». Clique un ${unit()} sous l’image pour le régler seul.`)}
      <div class="pbody">
      ${sec(vid() ? 'Écrans du modèle' : 'Diapositives du modèle', `<div class="srows">${rows}</div>${vid() ? '' : `<div class="row">${btn('Ajouter un type de diapositive', 'plus', 'Vide, ou copié d’un autre modèle ?')}</div>`}
        <p class="hint">${vid() ? 'L’écran « Scène » sert pour chaque scène de la vidéo ; chacune y met son visuel et son texte.' : 'Un nouveau contenu suit cet ordre. Un type qui se répète donne autant de diapositives qu’il faut : un témoin par diapositive.'}</p>`)}
      ${montage}${format}
      ${sec('Identité', ident)}
      ${sec('Quand Iris le choisit', `<textarea rows="3">${esc(t.when)}</textarea>${prow('Pilier', `<select class="in"><option>${esc(t.pillar ?? 'Aucun')}</option><option>Énigme</option><option>Coulisses</option><option>Annonce</option></select>`)}
        <label class="chk"><input type="checkbox" ${t.pillar ? 'checked' : ''}> Modèle par défaut de ce pilier</label><p class="hint">Iris lit ce texte pour proposer un modèle à un nouveau contenu. Elle propose ; c’est toi qui valides.</p>`)}
      ${t.used ? sec(`Utilisé par <span class="faint">· ${t.used}</span>`, `<div class="urows">${uses}</div>${t.used > (t.contents ?? []).length ? `<p class="hint">et ${t.used - t.contents.length} autres, déjà publiés.</p>` : ''}`) : ''}
      </div>
      <footer class="pfoot"><span class="faint">${esc(t.name)}</span>${btn('Dupliquer le modèle', 'dup', 'Copie ajoutée')}<button class="btn icon sm ghost danger" title="Supprimer le modèle" data-toast="Les contenus déjà faits gardent leur mise en page">${ic('trash', 14)}</button></footer>`;
  }

  function layers(els) {
    const ICON = { text: 'type', image: 'image', shape: 'shapes', sticker: 'sticker' };
    const rows = els.slice().reverse().map((e) => `<button class="lyr ${A.S.tel === e.id ? 'on' : ''}" data-tel="${e.id}">${ic(ICON[e.type] ?? 'type', 13)}
      <span class="nm">${esc(elLabel(e))}</span><span class="sh">${e.max ? esc(e.max) : ''}</span>${kindPill(e)}</button>`).join('');
    const adds = `${btn('Champ texte', 'type', 'Champ texte ajouté : nomme-le')}${btn('Champ image', 'image', 'Champ image ajouté : nomme-le')}${btn('Texte fixe', 'type', 'Texte fixe ajouté')}${btn('Logo', 'plus', 'Logo ajouté')}${btn('Forme', 'shapes', 'Choisis une forme')}`;
    return sec(`Calques <span class="faint">· ${els.length}</span>`, `<div class="lyrs">${rows}</div><div class="adds"><span class="faint">Ajouter</span>${adds}</div>`, '<span class="faint small">le premier est devant</span>');
  }

  function typeLevel() {
    const { S } = A;
    const t = T();
    const x = ty();
    const b = x.bg;
    const scene = vid() && S.ttype === 1;
    const repeat = vid() ? `<p class="hint">${scene ? 'Cet écran sert pour chaque scène : 4 à 6 dans ce modèle (réglé dans Montage).' : S.ttype === 0 ? 'Le premier écran : il porte l’accroche, sur le visuel de la scène 1.' : 'Le dernier écran de chaque vidéo.'}</p>`
      : `${prow('Combien', seg([['1', 'Une fois'], ['n', 'Plusieurs fois']], x.repeat === '1' ? '1' : 'n'))}${x.repeat === '1' ? '' : prow('De … à', `<input class="num-in" value="${esc(x.repeat.split(' à ')[0])}"> à <input class="num-in" value="${esc(x.repeat.split(' à ')[1] ?? '')}">`)}`;
    const bg = b.kind === 'photo'
      ? `${prow('Fond', seg([['champ', 'Photo du contenu'], ['fixe', 'Photo fixe'], ['couleur', 'Couleur']], b.ph ? 'champ' : 'fixe'))}
        ${b.ph ? `<p class="hint">Champ « ${esc(b.ph)} » : chaque contenu donne la sienne. L’exemple de l’aperçu : <button class="link" data-toast="Choisis l’image d’exemple">changer</button>.</p>` : ''}${prow('Voile', `<input type="range" min="0" max="90" value="${b.veil * 100}">`)}`
      : `${prow('Fond', seg([['champ', 'Photo du contenu'], ['fixe', 'Photo fixe'], ['couleur', 'Couleur']], 'couleur'))}${prow('Couleur', dots(b.color))}`;
    return `${scope('type', `${esc(x.name)} <span class="faint">· ${S.ttype + 1} sur ${t.types.length}</span>`, `Ne touche que ${vid() ? `l’écran « ${esc(x.name)} »` : `les diapositives « ${esc(x.name)} »`} des contenus faits avec ce modèle. Clique un calque pour le régler.`)}
      <div class="pbody">
      ${sec('Se répète', repeat)}
      ${layers(x.els)}
      ${sec('Fond', bg)}
      ${sec('Animation', `<p class="hint">${x.els.some((e) => e.anim) ? 'Ses calques apparaissent l’un après l’autre : la diapositive part en vidéo.' : 'Aucune apparition : la diapositive part en image.'}</p><div class="row">${btn('Lire', 'play', 'Lecture')}${btn('Tout animer', 'sparkles', 'Animée')}</div>`)}
      </div>
      <footer class="pfoot"><span class="faint">${esc(x.name)}</span>${vid() ? '' : `<button class="btn icon sm" data-toast="Avancé" ${S.ttype ? '' : 'disabled'}>${ic('chevL', 14)}</button><button class="btn icon sm" data-toast="Reculé" ${S.ttype < t.types.length - 1 ? '' : 'disabled'}>${ic('chevR', 14)}</button>
        <button class="btn icon sm" title="Dupliquer" data-toast="Type dupliqué">${ic('dup', 13)}</button><button class="btn icon sm ghost danger" title="Supprimer" data-toast="Type supprimé : les contenus déjà faits gardent leurs diapositives">${ic('trash', 13)}</button>`}</footer>`;
  }

  function layerLevel() {
    const e = tel();
    const field = !!e.ph;
    const says = e.auto ? `${esc(e.auto)} : l’app l’écrit sur chaque ${vid() ? 'scène' : 'diapositive'}. Sa place et son style viennent d’ici.`
      : field ? 'Un champ : chaque contenu y met son texte (ou son image). Sa place et son style viennent d’ici.' : 'Fixe : le même sur chaque contenu fait avec ce modèle.';
    const kind = e.auto || e.type === 'shape' || e.role === 'logo' ? ''
      : `<div class="scope-switch">${ic('layers', 12)} Ce calque est ${seg([['field', 'Un champ'], ['fixed', 'Fixe']], field ? 'field' : 'fixed', 'data-tkind')}</div>`;
    const what = e.type === 'image' ? 'image' : 'texte';
    const fieldSec = field ? sec('Champ', `<label class="fld">Nom du champ<input class="in" value="${esc(e.ph)}"></label>
        ${e.type === 'text' ? prow('Au plus', `<input class="num-in" value="${esc((e.max ?? '').split(' ')[0])}"> ${esc((e.max ?? 'mots').split(' ').slice(1).join(' ') || 'mots')}`) : ''}
        <label class="fld"><span>Consigne pour Iris <span class="faint">· facultative</span></span><textarea rows="2" placeholder="${e.type === 'image' ? 'Ce que l’image doit montrer : un portrait serré, à la bougie…' : 'Ce que ce champ doit dire : le nom du témoin, sans article…'}"></textarea></label>
        ${e.type === 'text' ? `<label class="fld"><span>Exemple <span class="faint">· pour les aperçus</span></span><textarea rows="2">${esc(e.sample)}</textarea></label>` : ''}
        <label class="chk"><input type="checkbox" checked> Obligatoire : le contenu n’est pas prêt sans ${what}</label>`)
      : e.type === 'text' && !e.auto ? sec('Texte', `<textarea rows="2">${esc(e.text)}</textarea><p class="hint">Le même sur chaque contenu. Pour qu’un contenu puisse l’écrire, fais-en un champ.</p>`) : '';
    const style = e.type === 'text' ? sec('Style', `${prow('Police', seg([['titre', 'Des titres'], ['texte', 'Des textes']], e.font))}
        ${prow('Taille', `<span class="stepper"><button class="btn icon sm" data-toast="Plus petit">−</button><b class="num">${e.size}</b><button class="btn icon sm" data-toast="Plus grand">+</button></span>`)}
        ${prow('Couleur', dots(e.color))}${prow('Alignement', seg([['left', 'Gauche'], ['center', 'Centre'], ['right', 'Droite']], e.align))}
        ${prow('Fond', seg([['', 'Aucun'], ['carte', 'Carte'], ['pastille', 'Pastille'], ['bandeau', 'Bandeau']], e.bg ?? ''))}
        <p class="hint">Les couleurs sont celles de l’identité ${vid() ? 'des vidéos' : 'des carrousels'} : le calque garde le rôle, pas la teinte.</p>`)
      : e.type === 'image' ? sec('Image', `${e.role === 'logo' ? '<p class="hint">Le logo du projet (Identité › Commun).</p>' : ''}${prow('Cadre', seg([['', 'Aucun'], ['arrondi', 'Arrondi'], ['polaroid', 'Polaroïd'], ['rond', 'Rond']], e.frame))}${prow('Remplir', seg([['cover', 'Tout le cadre'], ['contain', 'Image entière']], e.fit))}`)
      : e.type === 'shape' ? sec('Forme', prow('Couleur', dots(e.color))) : '';
    const b = (k, t) => `<button class="btn icon sm" title="${t}" data-toast="${t}">${ic(k, 15)}</button>`;
    const place = sec('Place', `${prow('Sur la diapositive', `<span class="btns">${b('pL', 'Contre la marge gauche')}${b('pC', 'Centré')}${b('pR', 'Contre la marge droite')}</span><span class="btns">${b('pT', 'En haut')}${b('pM', 'Au milieu')}${b('pB', 'En bas')}</span>`)}
      ${e.type === 'text' ? '<label class="chk"><input type="checkbox" checked> S’agrandit vers le bas si le texte est long</label>' : ''}`);
    const anim = e.type === 'sticker' ? '' : sec('Apparition', seg([['', 'Aucune'], ['fondu', 'Fondu'], ['montee', 'Montée'], ['zoom', 'Zoom'], ...(e.type === 'text' ? [['machine', 'Machine à écrire']] : [])], e.anim ?? ''));
    return `${scope('layer', `${esc(elLabel(e))} ${kindPill(e)}`, says)}${kind}
      <div class="pbody">${fieldSec}${style}${place}${anim}</div>
      <footer class="pfoot">${btn('Dupliquer', 'dup', 'Dupliqué')}<button class="btn sm magic" data-toast="Dis à Iris ce qu’il faut changer sur ce calque">${ic('sparkles', 13)}Demander à Iris</button>
        <span class="grow"></span><button class="btn icon sm ghost danger" data-toast="Calque retiré du modèle" title="Supprimer">${ic('trash', 14)}</button></footer>`;
  }

  function saveSheet() {
    const t = T();
    const drafts = (t.contents ?? []).filter(([, s]) => s === 'Brouillon');
    return `<header class="sheet-h"><button class="btn sm ghost" data-sheet-close>${ic('chevL', 14)} Retour</button></header>
      <div class="sheet-for"><span class="faint">Enregistrer</span><b>le modèle « ${esc(t.name)} »</b></div>
      <p class="hint">${t.used} contenus l’utilisent. À quoi s’appliquent tes changements ?</p>
      <label class="opt"><input type="radio" name="apply" checked><span><b>Aux nouveaux contenus</b><small>Ceux que tu crées, et ceux qu’Iris te propose, à partir de maintenant.</small></span></label>
      ${drafts.length ? `<label class="opt"><input type="radio" name="apply"><span><b>Aussi aux ${drafts.length} brouillons</b><small>${drafts.map(([n]) => esc(n)).join(', ')}. Leurs textes, leurs images et leurs retouches restent.</small></span></label>` : ''}
      <p class="hint">Les contenus validés ou publiés ne changent jamais.</p>
      <div class="row"><button class="btn primary sm" data-sheet-close data-toast="Modèle « ${esc(t.name)} » enregistré">${ic('check', 14)} Enregistrer</button><button class="btn sm ghost" data-sheet-close data-toast="Copie « ${esc(t.name)} (2) » enregistrée : l’original ne change pas">En faire un nouveau modèle</button></div>`;
  }

  const chat = () => `<aside class="chat ${A.S.chat ? '' : 'closed'}"><header><b>Iris</b><button class="btn icon sm ghost" data-chat title="${A.S.chat ? 'Replier' : 'Ouvrir'} la discussion">${ic(A.S.chat ? 'chevL' : 'comment', 14)}</button></header>
    ${A.S.chat ? `<div class="msgs"><p class="m you">Ajoute un type « Indice » : la photo d’un objet et une phrase.</p><p class="m iris">Je te le propose après « Témoin » : un champ image « Objet » et un champ « Indice » de 15 mots, dans la couleur vive. Regarde l’aperçu ; rien ne change tant que tu n’enregistres pas le modèle.</p></div>` : ''}</aside>`;

  function ask() {
    const e = tel();
    const about = e ? `${elLabel(e)} (${ty().name})` : A.S.tlevel === 'type' ? `le type « ${ty().name} »` : '';
    return `<form class="ask" data-ask><span class="iris-dot"></span>${about ? `<span class="chip ask-about ${e ? 'about-el' : 'about-sl'}">à propos de : ${esc(about)}</span>` : ''}
      <input placeholder="Demande à Iris de modifier le modèle…" aria-label="Demander à Iris">
      ${['Un type de plus', 'Plus aéré', 'Une variante'].map((s) => `<button type="button" class="chip line" data-toast="Iris : « ${s} » · elle propose, tu valides">${s}</button>`).join('')}
      <button class="btn icon primary sm" aria-label="Envoyer">${ic('send', 14)}</button></form>`;
  }

  ED.tplEditor = (api) => {
    A = api;
    const { S } = A;
    const panel = S.sheet === 'tpl-save' ? `<div class="sheet">${saveSheet()}</div>` : '';
    const level = tel() ? layerLevel() : S.tlevel === 'type' ? typeLevel() : whole();
    return `${top()}<div class="body">${chat()}<main class="stage" data-stage>${stage()}</main><aside class="panel">${level}${panel}</aside></div>${ask()}`;
  };

  /** Remonter d'un niveau dans le modèle : calque › type › modèle entier. */
  ED.tplUp = (S) => {
    if (S.sheet) S.sheet = null;
    else if (S.tel) S.tel = null;
    else S.tlevel = 'whole';
  };
})();
