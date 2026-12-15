/* Maquette : la page « Identité et modèles ». Une identité par famille (carrousels, images et stories ; vidéos),
   et la galerie des modèles de chaque famille, toujours dessinés dans l'identité de leur famille.
   ED.paint dessine un type de diapositive d'un modèle : l'éditeur de modèle et l'éditeur de contenu s'en servent. */
(function () {
  let A;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<mark>$1</mark>').replace(/\*(.+?)\*/g, '<mark>$1</mark>').replace(/\n/g, '<br>');
  const ic = (n, s) => ED.api.ic(n, s);
  const ROLE = { title: 'Titre', text: 'Texte', kicker: 'Surtitre', image: 'Image', logo: 'Logo', handle: 'Compte', number: 'Numéro', deco: 'Forme', sticker: 'Sticker' };
  const LABEL = Object.fromEntries(ED.COLORS);
  ED.ROLE = ROLE;

  /** L'identité qui dessine une famille : la vidéo peut reprendre celle des carrousels. */
  ED.identity = (fam) => {
    const src = fam === 'video' && !ED.IDENT.video.linked ? ED.IDENT.video : ED.IDENT.slides;
    const [ti, te] = src.fonts;
    return { pal: Object.fromEntries(src.colors), titre: ti[2], tw: ti[3], texte: te[2], xw: te[3] };
  };

  // ---------------------------------------------------------------- dessin d'un type de diapositive

  function paintEl(e, k, id, o) {
    const pos = `left:${e.x}%;top:${e.y}%;width:${e.w}%;height:${e.h}%`;
    const sel = o.interactive && o.sel === e.id;
    const data = o.interactive ? ` data-tel="${e.id}"` : '';
    const what = e.ph ? `Champ · ${e.ph}` : e.auto ? 'Écrit par l’app' : `Fixe · ${ROLE[e.role] ?? 'Texte'}`;
    const tag = sel ? `<span class="el-tag">${esc(what)}</span><i class="hd nw"></i><i class="hd ne"></i><i class="hd sw"></i><i class="hd se"></i>` : '';
    const cls = sel ? ' sel' : '';
    if (o.mode === 'champs' && e.ph) {
      const fs = Math.max(10, 30 * k);
      const label = k < 0.15 ? '' : `<span style="font-size:${fs}px">${ic(e.type === 'image' ? 'image' : e.type === 'sticker' ? 'sticker' : 'type', Math.round(fs + 2))} ${esc(e.ph)}</span>${e.max ? `<small style="font-size:${fs * 0.8}px">${esc(e.max)} au plus</small>` : ''}`;
      return `<div class="el fbox${cls}"${data} style="${pos}">${label}${tag}</div>`;
    }
    if (e.type === 'image') {
      const src = e.src === '@logo' ? ED.img('q-icone.jpg') : ED.img(e.src);
      return `<div class="el im ${e.frame} ${e.src === '@logo' ? 'logo' : ''}${cls}"${data} style="${pos}"><img src="${src}" alt="">${tag}</div>`;
    }
    if (e.type === 'shape') return `<div class="el sh${cls}"${data} style="${pos};background:${id.pal[e.color]}">${tag}</div>`;
    if (e.type === 'sticker') return `<div class="el stk${cls}"${data} style="${pos};font-size:${30 * k}px"><b>${esc(e.stk.text)}</b>${e.stk.options.map((x) => `<span>${esc(x)}</span>`).join('')}${tag}</div>`;
    const text = (e.ph && o.fill?.[e.role]) || e.text;
    const fam = e.font === 'titre' ? id.titre : id.texte;
    const bg = e.bg === 'carte' ? `background:${id.pal.papier};color:${id.pal.sombre};padding:${18 * k}px ${24 * k}px;border-radius:${14 * k}px;height:auto`
      : e.bg === 'bandeau' ? `background:${id.pal.accent};color:#fff;padding:${14 * k}px ${22 * k}px;height:auto` : '';
    return `<div class="el tx${cls}"${data} style="${pos};font-size:${e.size * k}px;font-family:${fam};color:${id.pal[e.color] ?? '#fff'};text-align:${e.align};font-weight:${e.font === 'titre' ? id.tw : id.xw};${bg}">${rich(text)}${tag}</div>`;
  }

  /** Un type de diapositive (ou un écran de vidéo) d'un modèle, haut de H pixels.
      o : interactive (calques cliquables), sel (calque choisi), scope (cadre blanc), mode ('champs' montre les champs vides),
      fill (rôle → texte d'un contenu, pour essayer un autre modèle sur lui). */
  ED.paint = (tpl, ti, H, o = {}) => {
    const ty = tpl.types[ti];
    const id = ED.identity(tpl.fam);
    const k = H / tpl.h;
    const b = ty.bg;
    const bg = b.kind !== 'photo' ? ''
      : o.mode === 'champs' && b.ph ? `<i class="sl-ph">${k > 0.2 ? `<span>${ic('image', 13)} Fond : ${esc(b.ph)}</span>` : ''}</i>`
      : `<img class="sl-bg" src="${ED.img(b.src)}" alt=""><i class="sl-veil" style="opacity:${b.veil}"></i>`;
    const fill = b.kind === 'color' ? `background:${id.pal[b.color]};` : '';
    const scope = o.interactive ? (o.sel ? ' dim' : o.scope ? ' scope' : '') : '';
    const tag = o.interactive && o.scope && !o.sel ? `<span class="sl-tag">${esc(ty.name)}</span>` : '';
    return `<div class="sl${scope}"${o.interactive ? ' data-tbg' : ''} style="width:${Math.round(tpl.w * k)}px;height:${Math.round(H)}px;${fill}--mk:${id.pal.vive}">${bg}
      ${ty.els.filter((e) => !e.hidden).map((e) => paintEl(e, k, id, o)).join('')}${tag}</div>`;
  };

  // ---------------------------------------------------------------- page

  const sec = (title, body, aside = '') => `<section class="ps"><header><h4>${title}</h4>${aside}</header>${body}</section>`;
  const famName = (fam) => (fam === 'video' ? 'des vidéos' : 'des carrousels, images et stories');

  function identity(fam) {
    const I = ED.IDENT[fam];
    const linked = fam === 'video' && I.linked;
    const src = linked ? ED.IDENT.slides : I;
    const sw = src.colors.map(([k, hex]) => `<button class="sw" data-swatch="${k}" ${linked ? 'disabled' : ''} title="Clique pour essayer une autre couleur"><i style="--c:${hex}"></i><b>${LABEL[k]}</b><small class="num">${hex}</small></button>`).join('');
    const fonts = src.fonts.map(([r, name, css, w]) => `<div class="font-row"><span class="faint">${r}</span><b style="font-family:${css};font-weight:${w}">${r === 'Titres' ? 'Trois témoins' : 'Une seule vérité'}</b><small class="faint">${esc(name)}</small>${linked ? '' : `<button class="btn sm ghost" data-toast="Choisis une police (Google Fonts ou un fichier)">Changer</button>`}</div>`).join('');
    const sizes = src.sizes.map(([r, v]) => `<div class="prow"><span>${r}</span><div>${esc(v)}</div></div>`).join('');
    const link = fam === 'video' ? `<div class="link-id"><span>${ic('layers', 13)} Les vidéos ont</span><div class="seg sm"><button class="${linked ? 'on' : ''}" data-vlink="1">La même identité</button><button class="${linked ? '' : 'on'}" data-vlink="0">Leur propre identité</button></div></div>
      ${linked ? '<p class="hint">Couleurs, polices et tailles reprises des carrousels, images et stories. Choisis « Leur propre identité » pour les changer ici.</p>' : ''}` : '';
    const vid = fam === 'video' ? `${sec('Couverture des Reels', `<p class="hint">${esc(I.cover)}. Chaque vidéo peut en choisir une autre en Publication.</p>`)}
      ${sec('Voix off', `<div class="pick-row"><span class="ic-box">${ic('mic', 16)}</span><span class="grow">${esc(I.voice)}<small class="faint">Pour les modèles qui ont une voix</small></span><button class="btn sm" data-toast="Écoute les voix">Changer</button></div>`)}
      ${sec('Musique', `<p class="hint">${esc(I.music)} ; elle attend ton choix.</p>`)}` : '';
    return `<section class="idcol card ${linked ? 'linked' : ''}"><header class="idcol-h"><h3 class="h3">Identité ${famName(fam)}</h3>
        <p class="hint">Tous les modèles ${famName(fam)} la suivent : change une couleur, ils changent avec.</p></header>
      ${link}
      <div class="id-body">${sec('Couleurs', `<div class="sws">${sw}</div>`, `<span class="faint small">${linked ? '' : 'un clic : essayer une autre'}</span>`)}
      ${sec('Polices', fonts)}${sec('Tailles', sizes)}
      ${sec('Fond par défaut', `<p class="hint">${esc(src.back)}</p>`)}${sec('Signature', `<div class="pick-row"><img src="${ED.img('q-icone.jpg')}" alt="" class="round"><span class="grow small">${esc(src.sign)}</span></div>`)}
      ${vid}</div></section>`;
  }

  function card(key, t) {
    const H = t.fam === 'video' ? 118 : t.h > 1400 ? 118 : 96;
    const strip = t.types.map((ty, i) => `<span class="tc-th" title="${esc(ty.name)} · ${esc(ty.repeat)}">${ED.paint(t, i, H)}<small>${esc(ty.name)}</small></span>`).join('');
    const def = t.pillar ? `<span class="chip sm def">${ic('star', 11)} ${esc(t.pillar)}</span>` : '';
    return `<article class="tcard"><button class="tc-strip" data-tpl-open="${key}" title="Modifier le modèle">${strip}</button>
      <div class="tc-b"><b>${esc(t.name)}</b><span class="chip sm line">${ED.KINDS[t.kind]}</span>${def}</div>
      <small class="faint">${t.types.length} ${t.fam === 'video' ? 'écrans' : t.types.length > 1 ? 'types de diapositive' : 'type'} · par ${t.by} · ${t.used ? `${t.used} contenus` : 'pas encore utilisé'}</small>
      <p class="hint">${esc(t.when)}</p>
      <div class="row"><button class="btn sm" data-tpl-open="${key}">${ic('edit', 13)}Modifier</button><button class="btn sm ghost" data-toast="Copie « ${esc(t.name)} (2) » ajoutée">${ic('copy', 13)}Dupliquer</button>
        <span class="grow"></span><button class="btn icon sm ghost" title="Renommer, pilier par défaut, supprimer" data-toast="Renommer · Par défaut pour un pilier · Supprimer">${ic('more', 15)}</button></div></article>`;
  }

  function gallery(fam) {
    const { S } = A;
    const all = Object.entries(ED.TPL).filter(([, t]) => t.fam === fam);
    const own = all.filter(([, t]) => t.by !== 'app' && (!S.kindF || fam === 'video' || t.kind === S.kindF));
    const base = all.filter(([, t]) => t.by === 'app');
    const filters = fam === 'slides' ? `<div class="chips">${[['', 'Tous'], ['carousel', 'Carrousels'], ['image', 'Posts image'], ['story', 'Stories']].map(([k, l]) => `<button class="chip ${S.kindF === k ? 'on' : 'line'}" data-kind-f="${k}">${l}</button>`).join('')}</div>` : '';
    const menu = S.newMenu ? `<div class="new-menu card"><button data-tpl-new="vide">${ic('plus', 14)}<span><b>Partir de zéro</b><small>Un modèle vide : tu ajoutes ses types de diapositive</small></span></button>
        <button data-tpl-new="contenu">${ic('copy', 14)}<span><b>Depuis un contenu</b><small>Un carrousel réussi devient un modèle</small></span></button>
        <button data-tpl-new="iris">${ic('sparkles', 14)}<span><b>Demander à Iris</b><small>Décris-le : elle le propose, tu valides</small></span></button></div>` : '';
    return `<section class="gal"><header class="gal-h"><h3 class="h3">Modèles ${famName(fam)} <span class="faint">· ${own.length}</span></h3>${filters}<span class="grow"></span>
        <span class="new-wrap"><button class="btn primary sm" data-new-menu>${ic('plus', 14)} Nouveau modèle ${ic('chevD', 12)}</button>${menu}</span></header>
      <p class="hint gal-say">Un modèle, c’est la mise en page d’un contenu entier : ses types de diapositive, dans l’ordre, et pour chacun ce qui change d’un contenu à l’autre (les champs) et ce qui reste (le logo, une forme, une phrase fixe).</p>
      <div class="tgrid">${own.map(([k, t]) => card(k, t)).join('')}</div>
      <h4 class="gal-sub">De départ <span class="faint">· fournis par l’app, à copier dans le projet</span></h4>
      <div class="tgrid small">${base.map(([k, t]) => `<article class="tcard mini"><button class="tc-strip" data-tpl-open="${k}">${t.types.map((_, i) => `<span class="tc-th">${ED.paint(t, i, 70)}</span>`).join('')}</button>
        <div class="tc-b"><b>${esc(t.name)}</b><span class="grow"></span><button class="btn sm ghost" data-toast="« ${esc(t.name)} » copié dans le projet : modifie-le à ta main">Copier</button></div></article>`).join('')}</div></section>`;
  }

  function common() {
    const row = (t, v, b = '') => `<div class="prow wide"><span>${t}</span><div>${v}</div>${b}</div>`;
    return `<section class="idcol card common"><h3 class="h3">Commun à tous les formats</h3>
      <p class="hint">Ce qui ne dépend pas du format : Iris s’en sert pour écrire et pour dessiner, que ce soit un carrousel ou une vidéo.</p>
      ${row('Nom', 'Qui a tué le Roi ?')}${row('Logo', `<img src="${ED.img('q-icone.jpg')}" alt="" class="round sm">`, '<button class="btn sm ghost">Changer</button>')}${row('Compte', '@quiatueleroi')}
      ${row('Ton des textes', 'Mystérieux, complice, phrases courtes ; tutoie', '<button class="btn sm ghost">Modifier</button>')}
      ${row('Style des visuels', 'Peinture à l’huile, bougies, cadrage serré (pour Codex)', '<button class="btn sm ghost">Modifier</button>')}
      <p class="hint">Inchangé : c’est la partie « Le projet » d’Identité aujourd’hui.</p></section>`;
  }

  ED.studio = (api) => {
    A = api;
    const { S } = A;
    const tabs = ED.FAMILIES.map(([k, l]) => `<button class="${S.fam === k ? 'on' : ''}" data-fam="${k}">${k === 'video' ? ic('video', 13) : k === 'slides' ? ic('carousel', 13) : ic('folder', 13)} ${l}</button>`).join('');
    return `<header class="top"><b class="top-h">Identité</b><span class="faint">Qui a tué le Roi ?</span><div class="seg fam-tabs">${tabs}</div>
        <span class="grow"></span><button class="btn sm magic" data-toast="Dis à Iris le modèle qu’il te faut : elle le dessine, tu valides">${ic('sparkles', 13)} Demander à Iris</button></header>
      <div class="studio ${S.fam === 'projet' ? 'one' : ''}">${S.fam === 'projet' ? common() : `${identity(S.fam)}${gallery(S.fam)}`}</div>`;
  };
})();
