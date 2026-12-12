/*
 * Coque de la maquette : l'éditeur du carrousel (barre, conversation, diapositive, panneau), la page
 * Identité › Mises en page, le tiroir « Ce qui change » et le dock. Routes : #apres (la proposition),
 * #avant (aujourd'hui), #gabarits ; « /notes » au bout ouvre le tiroir.
 */
(function () {
  const esc = R.esc;
  const $ = (s) => document.querySelector(s);

  function rail() {
    return `<nav class="rail"><span class="logo">${ic('play', 16)}</span>
      <button class="rail-btn">${ic('inbox', 19)}</button><button class="rail-btn">${ic('calendar', 19)}</button><button class="rail-btn">${ic('sparkles', 19)}</button>
      <span class="rail-sep"></span><button class="rail-proj on" style="--pc:${D.project.color}" title="${esc(D.project.name)}">${D.project.short}</button>
      <button class="rail-proj" style="--pc:#3fb6a8">TA</button><button class="rail-proj" style="--pc:#8b6cff">QR</button>
      <button class="rail-add">${ic('plus', 16)}</button><span class="grow"></span><button class="rail-btn">${ic('gear', 18)}</button></nav>`;
  }

  // ---------------------------------------------------------------- éditeur
  const scale = () => {
    const st = $('#stage');
    // La hauteur laisse la place à la pellicule et au dock de la maquette.
    const h = (st?.clientHeight || 760) - 330, w = (st?.clientWidth || 700) - 140;
    return Math.max(0.24, Math.min(0.6, h / 1350, w / R.W));
  };
  const layoutName = (s) => [...D.projectLayouts, ...D.base].find((t) => t.id === s.layout)?.name || 'Composée par Claude';

  function renderTop() {
    const el = $('#ed-top');
    if (!el) return;
    const s = deck();
    const n = s.reduce((a, x) => a + R.texts(x), 0);
    const state = S.mode === 'avant'
      ? `<span class="count-chip warn">${ic('alert', 12)} ${s.length} images · aucun texte modifiable</span>`
      : `<span class="count-chip">${ic('check', 12)} ${n} textes modifiables</span>`;
    el.innerHTML = `<button class="btn icon quiet" title="Retour aux contenus">${ic('chevL', 16)}</button>
      <input class="ed-title" value="${esc(D.title)}" aria-label="Titre du contenu">
      <span class="chip">${ic('carousel', 12)} Carrousel</span><span class="net">IG</span><span class="stchip st-brouillon">Brouillon</span>
      <span class="sp"></span>${state}
      <button class="btn icon quiet" data-undo title="Annuler (⌘Z)" ${S.undo.length && S.mode === 'apres' ? '' : 'disabled'}>${ic('undo', 15)}</button>
      <button class="btn icon quiet" data-redo title="Rétablir (⇧⌘Z)" ${S.redo.length && S.mode === 'apres' ? '' : 'disabled'}>${ic('redo', 15)}</button>
      <select class="field-select" title="Revenir à une version"><option>Versions…</option><option>v4 · toi · 12 déc. 16:20</option><option>v3 · Claude · 12 déc. 16:12</option><option>v2 · Codex · 12 déc. 16:05</option></select>
      <button class="btn primary">${ic('check', 14)} Valider</button>`;
  }

  function msg(x) {
    if (x.who === 'me') {
      const text = esc(x.text).replace(/\[(diapo [^\]]+)\]/g, '<span class="ref-chip">$1</span>');
      return `<div class="msg me">${x.att ? `<img class="att" src="${x.att}" alt="Image de référence"><span class="att-l">Image de référence</span>` : ''}${text}</div>`;
    }
    if (x.card) return `<a class="msg-card" href="${x.card.go}">${ic('layers', 16)}<div><b>${esc(x.card.title)}</b><span>${esc(x.card.text)}</span></div>${ic('chevR', 14)}</a>`;
    const steps = x.steps ? `<details class="steps"><summary>${x.steps.length} étape${x.steps.length > 1 ? 's' : ''}</summary>${x.steps.map((s) => `<div>${ic('check', 12)} ${esc(s)}</div>`).join('')}</details>` : '';
    return `<div class="msg cl ${x.warn ? 'warn' : ''}"><div class="who">${ic('sparkles', 13)} Claude</div>${steps}${esc(x.text).replace(/\n/g, '<br>')}</div>`;
  }

  function renderChat() {
    const el = $('#chat');
    if (!el) return;
    const list = S.msgs[S.mode === 'avant' ? 'avant' : 'apres'];
    el.innerHTML = `<div class="msgs" id="msgs">${list.map(msg).join('')}</div>
      <form class="composer card" data-send><textarea id="composer" rows="3" placeholder="Demande à Claude… (un style, une image de référence, un retour)">${esc(S.composer)}</textarea>
      <div class="cbar"><button type="button" class="btn sm quiet">${ic('clip', 13)} Joindre</button><button type="button" class="btn sm quiet">${ic('image', 13)} Médiathèque</button><span class="sp"></span><button class="send" type="submit" title="Envoyer">${ic('send', 14)}</button></div></form>`;
    const m = $('#msgs');
    m.scrollTop = m.scrollHeight;
  }

  function renderStage() {
    const el = $('#stage');
    if (!el) return;
    const list = deck();
    const s = list[S.slide];
    const k = scale();
    const live = S.mode === 'apres';
    const head = `<div class="stage-head">
      <button class="btn icon sm quiet" data-go-slide="${S.slide - 1}" ${S.slide > 0 ? '' : 'disabled'} aria-label="Diapositive précédente">${ic('chevL', 14)}</button>
      <span class="cs-count">Diapositive ${S.slide + 1} / ${list.length} · ${live ? esc(layoutName(s)) : 'Photo seule'}</span>
      <button class="btn icon sm quiet" data-go-slide="${S.slide + 1}" ${S.slide < list.length - 1 ? '' : 'disabled'} aria-label="Diapositive suivante">${ic('chevR', 14)}</button>
      <span class="sp"></span>${live ? `<span class="muted small">${s.elements.length} éléments · ${R.texts(s)} textes</span>` : ''}
      <button class="btn sm" data-comment>${ic('comment', 13)} Commenter</button></div>`;
    const slide = R.slide(s, ctx({ k, i: S.slide, editing: S.editing }));
    const hint = live
      ? 'Double-clic pour écrire · glisse pour déplacer · coins pour agrandir · rond du haut pour tourner · ⌥ sans aimant · ⌘D dupliquer · ⌫ supprimer'
      : 'Un clic choisit toute l’image : il n’y a rien d’autre à choisir. Double-clic sur un texte pour voir.';
    const strip = list.map((x, i) => `<button class="lthumb ${i === S.slide ? 'on' : ''}" data-go-slide="${i}" title="Diapositive ${i + 1}">${R.slide(x, ctx({ k: 0.06, i }))}<span>${i + 1}</span></button>`).join('');
    el.innerHTML = `${head}<div class="host-wrap"><div class="host ${S.mode}" id="host" style="--k:${k};width:${Math.round(R.W * k)}px;height:${Math.round(1350 * k)}px">${slide}<div id="guides" class="guides"></div>
      ${live ? '' : `<span class="baked-badge">${ic('image', 12)} Image Codex · texte dessiné dedans</span>`}</div></div>
      <p class="cs-hint">${hint}</p><div class="lstrip">${strip}${live ? `<button class="lthumb add" data-add-slide title="Ajouter une diapositive après celle-ci">${ic('plus', 16)}</button>` : ''}</div>`;
    ED.overlay();
  }

  function renderPanel() {
    const el = $('#panel');
    if (!el) return;
    const top = $('#pbody')?.scrollTop || 0;
    el.innerHTML = PN.render();
    if ($('#pbody')) $('#pbody').scrollTop = top;
  }

  function renderEditor() {
    renderTop();
    renderStage();
    renderPanel();
  }

  function askClaude(e) {
    S.composer = e ? `[diapo ${S.slide + 1} · ${ED.label(e)}] ` : '';
    renderChat();
    const c = $('#composer');
    c.focus();
    c.setSelectionRange(c.value.length, c.value.length);
  }

  function send() {
    const text = S.composer.trim();
    if (!text) return;
    const list = S.msgs[S.mode === 'avant' ? 'avant' : 'apres'];
    list.push({ who: 'me', text });
    S.composer = '';
    renderChat();
    setTimeout(() => {
      const scoped = /\[diapo/.test(text);
      list.push({ who: 'cl', text: S.mode === 'avant'
        ? 'Je redemande l’image à Codex, texte compris (1 à 3 minutes).'
        : scoped
          ? 'C’est noté : je ne retouche que cet élément ; le reste de la diapositive, et ce que tu as verrouillé, ne bougent pas. (Maquette : la réponse de Claude arrive ici.)'
          : '(Maquette) Claude répondrait ici et changerait les éléments sous tes yeux, ou créerait une nouvelle mise en page si la demande ne rentre dans aucune.' });
      renderChat();
    }, 700);
  }

  // ---------------------------------------------------------------- Identité › Mises en page
  function gabarits() {
    const side = `<aside class="side" style="--pc:${D.project.color}">
      <div class="side-head"><span class="av">${D.project.short}</span><div><strong>${esc(D.project.name)}</strong><span>${esc(D.project.line)}</span></div></div>
      ${[['grid', 'Vue d’ensemble'], ['layers', 'Contenus'], ['target', 'Stratégie'], ['image', 'Médiathèque'], ['palette', 'Identité', true], ['chart', 'Bilan'], ['sliders', 'Réglages du projet']].map(([i, l, on]) => `<button class="nav ${on ? 'on' : ''}">${ic(i, 16)}${l}</button>`).join('')}
      <span class="grow"></span><button class="side-foot">${ic('sparkles', 14)} Demander à Claude</button></aside>`;
    const radio = (v, title, text) => `<div class="radio ${S.freedom === v ? 'on' : ''}" data-freedom="${v}"><span class="o"></span><div><b>${title}</b><div class="hint">${text}</div></div></div>`;
    const card = (t) => `<div class="tcard card">${R.slide(t, ctx({ k: 0.17, i: 1 }))}
      <div class="nm">${esc(t.name)}</div><div class="meta">${t.by === 'claude' ? 'Créée par Claude' : 'Enregistrée par toi'} · ${t.when} · ${esc(t.note)}</div>
      <div class="meta">Dans ${t.used} contenu${t.used > 1 ? 's' : ''} · ${t.elements.length} éléments</div>
      <div class="chips"><span class="chip">Carrousel</span><span class="chip">Image</span><span class="chip muted-chip" title="Claude en fait une version verticale qui laisse libres les zones d’Instagram">Story : version 9:16 à faire</span></div>
      <div class="acts"><a class="btn sm" href="#apres">Ouvrir</a><button class="btn sm quiet">Renommer</button><button class="btn sm quiet danger">${ic('trash', 13)}</button></div></div>`;
    const page = `<div class="ph"><div><span class="eyebrow">Identité</span><h1>Mises en page</h1>
        <p class="lead">La façon de composer une diapositive, propre au projet. Claude les crée à ta demande (un style, une image de référence) ou tu enregistres une diapositive qui te plaît. Elles prennent les couleurs, les polices et les fonds de la charte : si la charte change, elles suivent.</p></div>
        <button class="btn primary">${ic('sparkles', 14)} Créer avec Claude</button></div>
      <div class="idnav">${['Couleurs', 'Polices', 'Logo et signature', 'Fonds des visuels', 'Style des visuels', 'Mises en page', 'Ton'].map((x) => `<span class="chip ${x === 'Mises en page' ? 'on' : ''}">${x}</span>`).join('')}</div>
      <section class="block"><h2>Ce que Claude peut faire</h2><div class="radios">
        ${radio('libre', 'Composer librement, dans la charte (conseillé)', 'Il part de tes mises en page et en invente une quand la demande n’entre dans aucune. Il te propose ensuite de la garder.')}
        ${radio('strict', 'S’en tenir aux mises en page du projet', 'Pour une marque qui doit rester très reconnaissable : il ne change que les textes et les images.')}
      </div></section>
      <section class="block"><h2>Les mises en page du projet <span class="c">${D.projectLayouts.length}</span></h2>
        <div class="tgrid">${D.projectLayouts.map(card).join('')}
          <button class="tcard card new">${ic('sparkles', 20)}<b>Créer avec Claude</b><span class="hint">Décris un style, ou dépose une image : une capture d’un compte que tu aimes, une page de ton livre. Claude la refait en éléments, jamais en image.</span></button></div></section>
      <section class="block"><h2>Mises en page de départ <span class="c">${D.base.length}</span></h2><p class="hint">Celles de l’app, toujours là, aux couleurs du projet. Claude s’en sert quand le projet n’a rien de mieux.</p>
        <div class="tgrid small">${D.base.map((t) => `<div class="tmini">${R.slide(t, ctx({ k: 0.11, i: 1 }))}<span>${esc(t.name)}</span></div>`).join('')}</div></section>`;
    return `<div class="app" style="--pc:${D.project.color}">${rail()}${side}<div class="zone"><header class="top"><span class="crumb">${esc(D.project.name)} / Identité / <b>Mises en page</b></span><span class="sp"></span>
      <span class="auto-pill"><span class="okdot"></span><b>Automatique</b> · prochaine publication jeu. 18:00</span></header><main class="page" id="page">${page}</main></div></div>`;
  }

  // ---------------------------------------------------------------- tiroir et dock
  function drawer() {
    if (!S.drawer) return '';
    const s0 = R.clone(D.slides[0]);
    const sample = { ratio: '4:5', slides: [{ layout: s0.layout, background: `fond:${s0.background}`, elements: s0.elements.slice(2, 8).map(({ id, ...e }) => ({ ...e, ...(e.src && e.src !== '@logo' ? { src: 'noel-couverture' } : {}) })) }, '…'] };
    const li = (a) => `<ul>${a.map((x) => `<li>${x}</li>`).join('')}</ul>`;
    return `<div class="drawer-bg" data-drawer></div><aside class="drawer"><button class="btn icon quiet x" data-drawer>${ic('x', 16)}</button>
      <span class="eyebrow">Ce qui change</span><h1 style="font-size:22px">Une diapositive libre, faite d’éléments</h1>
      <h3>Le problème</h3><p class="before">Une diapositive prend une des 9 mises en page fixes, avec quatre champs de texte à des places prévues. Quand un style n’y entre pas (photo penchée, scotch, écriture à la main), Claude n’a qu’une issue : faire dessiner toute la diapositive par Codex et la poser en « Photo seule ». Le texte est alors dans l’image : une faute veut dire redessiner.</p>
      <h3>Dans l’éditeur</h3>${li([
        'Une diapositive est une liste d’éléments : texte, image, forme (scotch, rond, carte, étoile, flèche dessinée, bulle, flocon…), décor. Chacun a sa place, sa taille et sa rotation, en % de la diapositive.',
        'Double-clic sur un texte pour l’écrire sur place ; glisser, agrandir par les coins, tourner par le rond du haut ; aimant sur les marges, le centre et les autres éléments (⌥ le coupe).',
        'Une barre au-dessus de l’élément choisi : police, taille, couleur de la charte, gras, fond (pastille, bandeau, surligné), cadre d’image, dupliquer, verrouiller, supprimer, « Claude ».',
        'Un élément verrouillé ne bouge plus, et Claude n’y touche pas quand il retouche la diapositive.',
        '« Claude » sur un élément prépare le message : [diapo 3 · note] … Claude ne retouche que lui.',
        'La liste des éléments (devant, derrière, cacher) et l’ajout d’un texte, d’une image, d’une forme ou d’un décor.',
      ])}
      <h3>Les mises en page</h3>${li([
        'Les mises en page deviennent celles du projet : Claude en crée quand la demande n’entre dans aucune (ici, 6 d’après la référence « carnet »), toi tu en enregistres une depuis une diapositive.',
        'Chaque élément a un rôle (titre, texte, surtitre, chiffre, note, image) : changer de mise en page garde tes textes et ton image, et prévient de ce qui n’a pas trouvé de place.',
        'Les 9 d’aujourd’hui restent, comme mises en page de départ. Les carrousels déjà faits s’ouvrent sans rien perdre : chacune se traduit en éléments.',
        'Identité › Mises en page les range, avec un réglage : Claude compose librement dans la charte, ou s’en tient à celles du projet.',
      ])}
      <h3>Codex</h3>${li(['Codex ne dessine plus que des images et des décors sans texte (consigne déjà écrite, désormais tenue partout) ; une diapositive « Photo seule » ne doit plus porter de titre dessiné.'])}
      <h3>Ce que Claude écrit</h3><p class="hint">Le même fichier &lt;id&gt;.slides.json, avec des éléments à la place des quatre champs :</p><pre>${esc(JSON.stringify(sample, null, 1).replace(/"\.\.\."|"…"/g, '…'))}</pre>
      <h3>Ce qui ne change pas</h3>${li(['Le rendu reste du HTML : le même pour l’aperçu, le PDF LinkedIn et les PNG Instagram (Chrome sans fenêtre).', 'Les couleurs, polices, fonds, tailles et logo viennent de l’Identité ; changer la charte change toutes les diapositives.', 'Versions, ⌘Z, commentaires « [diapo N · bloc] », légende et publication automatique.'])}
    </aside>`;
  }

  const dock = () => `<div class="dock"><span class="tag">Maquette</span>
    <button class="${S.mode === 'avant' ? 'on' : ''}" data-mode="avant">Aujourd’hui : le texte dans l’image</button>
    <button class="${S.mode === 'apres' ? 'on' : ''}" data-mode="apres">Proposition : diapositive libre</button>
    <button class="${S.mode === 'gabarits' ? 'on' : ''}" data-mode="gabarits">Identité › Mises en page</button>
    <span class="sep"></span><button class="${S.drawer ? 'on' : ''}" data-drawer>${ic('info', 14)} Ce qui change</button></div>`;

  function renderAll() {
    const app = $('#app');
    if (S.mode === 'gabarits') app.innerHTML = gabarits() + dock() + drawer();
    else {
      app.innerHTML = `<div class="app is-editor" style="--pc:${D.project.color}">${rail()}<div class="ed"><header class="ed-top" id="ed-top"></header>
        <div class="ed-body"><section class="ed-chat" id="chat" aria-label="Conversation"></section><section class="ed-stage" id="stage" aria-label="Diapositive"></section><aside class="ed-panel" id="panel" aria-label="Réglages"></aside></div></div></div>${dock()}${drawer()}`;
      renderChat();
      renderEditor();
    }
  }

  function route() {
    let h = location.hash.replace(/^#\/?/, '');
    S.drawer = h.endsWith('/notes');
    h = h.replace(/\/notes$/, '');
    S.mode = ['avant', 'apres', 'gabarits'].includes(h) ? h : 'apres';
    S.sel = null;
    S.editing = null;
    S.bakedSel = false;
    S.slide = Math.min(S.slide, deck().length - 1);
    if (S.mode === 'avant') S.slide = Math.max(S.slide, 0);
    renderAll();
  }

  // ---------------------------------------------------------------- évènements
  document.addEventListener('pointerdown', (ev) => { if (ev.target.closest('#host')) ED.onDown(ev); });
  document.addEventListener('pointermove', (ev) => ED.onMove(ev));
  document.addEventListener('pointerup', (ev) => ED.onUp(ev));
  document.addEventListener('keydown', (ev) => ED.onKey(ev));
  document.addEventListener('click', (ev) => {
    const t = ev.target;
    const q = (s) => t.closest(s);
    if (q('[data-mode]')) { location.hash = `#${q('[data-mode]').dataset.mode}${S.drawer ? '/notes' : ''}`; return; }
    if (q('[data-drawer]')) { location.hash = `#${S.mode}${S.drawer ? '' : '/notes'}`; return; }
    if (q('[data-freedom]')) { S.freedom = q('[data-freedom]').dataset.freedom; return renderAll(); }
    if (q('[data-undo]')) return undo();
    if (q('[data-redo]')) return redo();
    if (q('[data-go-slide]')) {
      const i = Number(q('[data-go-slide]').dataset.goSlide);
      if (i < 0 || i >= deck().length) return;
      ED.commitEdit();
      Object.assign(S, { slide: i, sel: null, bakedSel: false, naming: false });
      return renderEditor();
    }
    if (q('[data-add-slide]')) {
      push();
      const tpl = D.projectLayouts.find((x) => x.id === 'carnet-page');
      const blank = { elements: [{ type: 'text', role: 'title', text: 'Une nouvelle raison' }, { type: 'text', role: 'text', text: 'Écris-la ici, ou demande-la à Claude.' }, { type: 'text', role: 'number', text: String(S.slide + 2) }] };
      D.slides.splice(S.slide + 1, 0, R.apply(blank, tpl).slide);
      Object.assign(S, { slide: S.slide + 1, sel: null });
      renderEditor();
      return toast('Diapositive ajoutée avec la mise en page « Carnet de Noël · raison ».');
    }
    if (q('[data-comment]')) return toast('Comme aujourd’hui : un clic sur la diapositive, ton retour part dans le message à Claude. Ou choisis un élément, puis « Claude ».');
    if (q('[data-tab]') && q('#panel')) {
      if (S.mode === 'avant') return toast('Aujourd’hui, l’onglet Diapositives ne propose que la mise en page et l’image.');
      S.tab = q('[data-tab]').dataset.tab;
      S.naming = false;
      return renderPanel();
    }
    if (q('#ftb [data-act]') && !q('select')) return ED.act(q('[data-act]').dataset.act, q('[data-act]').dataset.arg);
    if (q('#panel')) return PN.onClick(ev);
  });
  document.addEventListener('change', (ev) => {
    if (ev.target.matches('#ftb select[data-act]')) return ED.act(ev.target.dataset.act, ev.target.value);
    if (ev.target.closest('#panel')) PN.onChange(ev);
  });
  document.addEventListener('input', (ev) => {
    if (ev.target.id === 'composer') S.composer = ev.target.value;
    else if (ev.target.closest('#panel')) PN.onInput(ev);
  });
  document.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (ev.target.matches('[data-send]')) send();
    if (ev.target.matches('[data-save-form]')) PN.saveTpl(ev.target.querySelector('input').value.trim());
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.target.id === 'composer' && ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send(); }
  });
  window.addEventListener('hashchange', route);
  let rs = null;
  window.addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => S.mode !== 'gabarits' && renderStage(), 120); });

  window.App = { renderAll, renderEditor, renderTop, renderStage, renderPanel, renderChat, askClaude };
  document.fonts.ready.then(route);
})();
