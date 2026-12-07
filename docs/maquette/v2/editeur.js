/*
 * L'éditeur unique de la maquette : les cinq formats partagent la barre du haut, la conversation, l'aperçu
 * et trois onglets, [ce que tu modifies] · Publication · Médiathèque. Seul le contenu des onglets change.
 */
const E = (function () {
  const I = (n) => D.img(n);
  const ED = {
    video: {
      p: 'qr', title: 'POV : tu accuses celui qui a la tête du coupable', step: 'brouillon', nets: ['tt', 'ig', 'yt'], how: 'auto',
      units: [
        { label: 'Accroche', img: 'q-jeu.jpg', text: 'POV : tu accuses celui qui a la tête du coupable', d: '2,4 s' },
        { label: 'Oups', img: 'q-avent-suspects.jpg', text: 'Oups. Avoir une sale tête, ce n’est pas un crime', d: '2,6 s' },
        { label: 'Carnet', img: 'q-avent-temoignages.jpg', text: 'Le coupable, c’est celui qui ment. Relis les témoignages', d: '3,0 s' },
      ],
      ask: 'Une vidéo POV sur le joueur qui accuse au faciès, avec la capture d’accusation du niveau 9',
      reply: 'C’est monté : 3 scènes, 8 secondes, modèle Classique. La scène 2 reprend le « Oups ! » de la capture d’accusation. Regarde le zoom de la scène 3 : la phrase du carnet doit rester lisible.',
    },
    carrousel: {
      p: 'qr', title: 'Qui a volé les cadeaux du roi ?', step: 'valider', nets: ['ig'], how: 'main',
      units: [
        { label: 'Couverture', img: 'q-avent-dessus.jpg', kicker: 'Énigme de l’Avent', text: 'Qui a volé les cadeaux du roi ?' },
        { label: 'Titre et texte', kicker: '1er – 25 décembre', text: '25 énigmes, une par jour', body: 'Un château, des suspects, un voleur. La solution arrive le lendemain.' },
        { label: 'Image en haut', img: 'q-avent-suspects.jpg', text: 'Les suspects t’attendent' },
        { label: 'Liste', text: 'Comment jouer', body: '1. Place les suspects · 2. Lis les témoignages · 3. Démasque le menteur' },
        { label: 'Chiffre clé', kicker: 'Chaque jour', text: '25', body: 'énigmes jusqu’à Noël' },
        { label: 'Citation', text: '« Je n’ai rien vu, j’étais en cuisine »', body: 'Le cuisinier, énigme n°3' },
        { label: 'Liste', text: 'Pour démasquer le coupable', body: 'Un seul témoin ment. Les autres disent vrai.' },
        { label: 'Appel à l’action', img: 'q-jeu.jpg', text: 'Joue l’énigme du jour', body: 'Gratuit sur iPhone et Android' },
      ],
      ask: 'Un carrousel Instagram pour annoncer le calendrier de l’Avent',
      reply: 'Voilà 8 diapositives : la couverture pose la question, les suivantes expliquent le jeu, la dernière renvoie vers le téléchargement. Varie les mises en page si tu trouves ça répétitif.',
    },
    story: {
      p: 'qr', title: 'Ce soir, l’énigme n°8 : à toi de voter', step: 'valider', nets: ['ig'], how: 'main',
      units: [
        { label: 'Image plein cadre', img: 'q-avent-temoignages.jpg', kicker: 'Ce soir, 18 h', text: 'Énigme n°8' },
        { label: 'Image en haut', img: 'q-avent-suspects.jpg', text: '3 suspects. Un seul ment.' },
        { label: 'Titre et texte', img: 'q-avent-dessus.jpg', text: 'À toi de voter', sticker: { kind: 'Sondage', q: 'Qui ment ?', options: ['Le cuisinier', 'Le bouffon'] } },
      ],
      ask: 'Une story pour ce soir : l’énigme n°8, avec un sondage à la fin',
      reply: 'C’est fait : 3 écrans. Le sondage « Qui ment ? » est sur l’écran 3. Instagram ne pose pas les stickers par son API : je te rappellerai de le poser à 17:00, dans Aujourd’hui.',
    },
    image: {
      p: 'qr', title: 'Le château en décembre', step: 'brouillon', nets: ['ig'], how: 'main',
      units: [{ label: 'Photo seule', img: 'q-campagne.jpg', text: '' }],
      ask: 'Une image du château de décembre pour Instagram',
      reply: 'J’ai pris la capture de la campagne de décembre, en photo seule. Il manque la légende : je te propose 3 versions ?',
    },
    texte: {
      p: 'ta', title: 'J’ai codé l’outil qui fait mon marketing', step: 'valider', nets: ['li'], how: 'auto',
      text: 'Je n’aime pas le marketing.\n\nAlors j’ai passé un week-end à coder l’outil qui le fait à ma place.\n\nLe contexte : je sors des jeux indés sur mon temps perso. Un jeu dont personne ne parle, personne n’y joue. Et poster tous les jours, je ne le fais pas.\n\nJ’ai donc construit Marketing Studio avec Claude Code : une app de bureau en Rust et Tauri…',
      ask: 'Un post LinkedIn sur Marketing Studio, ton coulisses',
      reply: 'Première version écrite : l’accroche tient avant « voir plus ». Le lien va dans le premier commentaire. Il manque une vraie question à la fin.',
    },
  };

  const fmt = () => D.formats[S.format];
  const cur = () => ED[S.format];
  const unitAt = () => cur().units?.[Math.min(S.unit, cur().units.length) - 1];

  // ---------------------------------------------------------------- barre du haut
  function top(c) {
    const f = fmt();
    const done = S.done['editor-' + S.format] === 'ok';
    const st = done ? 'programme' : c.step;
    const more = {
      video: [['download', 'Télécharger la vidéo'], ['copy', 'Dupliquer']],
      carrousel: [['download', 'Télécharger le PDF'], ['download', 'Télécharger les images']],
      story: [['download', 'Télécharger les images']],
      image: [['download', 'Télécharger l’image']],
      texte: [['copy', 'Copier le texte'], ['link', 'Ouvrir LinkedIn']],
    }[S.format];
    const when = [
      ['next', 'Au prochain créneau libre', S.format === 'texte' ? 'mar. 8 déc. à 08:00' : 'mar. 8 déc. à 18:00'],
      ['date', 'À une date précise', 'tu choisis le jour et l’heure'],
      ...(S.format === 'video' ? [['queue', 'À la fin de la file', 'vers le 10 janvier']] : []),
    ];
    const menuValider = `<div class="menu" style="right:0;width:300px"><div class="grp-label" style="padding:6px 8px">Valider et programmer</div>
      ${when.map(([id, l, s]) => `<div class="radio ${S.when === id ? 'on' : ''}" data-act="when" data-w="${id}"><span class="o"></span><span><strong>${l}</strong><br><span class="hint">${s}</span></span></div>`).join('')}
      <button class="btn primary" style="margin-top:6px;justify-content:center" data-act="publish">${ic('check', 14)} Valider</button></div>`;
    const menuMore = `<div class="menu" style="right:0">${more.map(([i, l]) => `<button class="it">${ic(i, 14)} ${l}</button>`).join('')}<button class="it danger">${ic('trash', 14)} Supprimer</button></div>`;
    return `<header class="ed-top">
      <button class="btn quiet sm" data-go="#/p/${c.p}/contenus">${ic('chevL', 14)} Contenus</button>
      <input class="ed-title" value="${esc(c.title)}" aria-label="Titre" />
      <span class="chip">${ic(f.icon, 13)} ${f.label}</span>${X.nets(c.nets)}${X.stchip(st, done ? 'mar. 8 · 18:00' : '')}
      <span class="sp"></span>
      <button class="btn sm quiet">v2 · Claude · 7 déc. ${ic('chevD', 12)}</button>
      <button class="btn icon quiet">${ic('undo', 15)}</button><button class="btn icon quiet">${ic('redo', 15)}</button>
      <span class="menu-wrap"><button class="btn icon" data-act="menu" data-m="more">${ic('more', 16)}</button>${S.menu === 'more' ? menuMore : ''}</span>
      <span class="menu-wrap">${done ? `<button class="btn" data-act="annuler" data-id="editor-${S.format}">Repasser en brouillon</button>` : `<button class="btn primary" data-act="menu" data-m="valider">${ic('check', 14)} Valider ${ic('chevD', 13)}</button>`}${S.menu === 'valider' ? menuValider : ''}</span>
    </header>`;
  }

  // ---------------------------------------------------------------- conversation
  function composer() {
    return `<div class="composer card"><textarea rows="2" placeholder="Demande à Claude…"></textarea>
      <div class="cbar"><button class="btn icon quiet sm">${ic('clip', 14)}</button>
        <button class="btn sm quiet">Claude modifie directement ${ic('chevD', 12)}</button>
        <button class="btn sm quiet">Modèle : automatique ${ic('chevD', 12)}</button>
        <button class="btn sm quiet">Méthode ${ic('chevD', 12)}</button><span class="sp"></span>
        <button class="send">${ic('send', 15)}</button></div></div>
      <div class="hint" style="font-size:11px">Entrée pour envoyer · / pour une méthode OpenClaudia · dépose des fichiers pour les joindre</div>`;
  }

  const chat = (c) => `<div class="msgs"><div class="msg me">${esc(c.ask)}</div><div class="msg cl"><span class="who">${ic('sparkles', 13)} Claude</span>${esc(c.reply)}</div></div>${composer()}`;

  // ---------------------------------------------------------------- aperçu
  function slide(u, i) {
    const story = S.format === 'story';
    const bg = u.img ? `background-image:linear-gradient(180deg, transparent 35%, rgb(0 0 0 / .75)),url('${I(u.img)}')` : 'background:#f6e7c8;color:#1b1433';
    const sticker = u.sticker
      ? `<div class="sticker"><span class="tag">${ic('phone', 11)} ${u.sticker.kind} · à poser dans Instagram</span><strong>${esc(u.sticker.q)}</strong>${u.sticker.options.map((o) => `<span class="poll-opt">${esc(o)}</span>`).join('')}</div>`
      : '';
    const safe = story ? '<span class="safe top">zone couverte par Instagram</span><span class="safe bottom">zone couverte par Instagram</span>' : '';
    const big = u.label === 'Chiffre clé';
    return `<div class="frame ${u.img ? '' : 'light'}" style="${bg}">${safe}
      <div class="ovl ${u.img ? '' : 'center'}" style="${story ? 'padding-bottom:22%' : ''}">${u.kicker ? `<span class="f-kicker">${esc(u.kicker)}</span>` : ''}
        ${u.text ? `<span class="f-title" style="${big ? 'font-size:72px' : ''}">${esc(u.text)}</span>` : ''}${u.body ? `<span class="f-body">${esc(u.body)}</span>` : ''}
        ${S.format === 'carrousel' && i === 0 ? '<span class="f-foot"><span>@quiatueleroi</span><span>Glisse →</span></span>' : ''}</div>${sticker}</div>`;
  }

  function stage(c) {
    const f = fmt();
    if (S.format === 'texte') {
      return `<div class="stage-head"><strong>Aperçu LinkedIn</strong><span class="sp"></span><button class="btn sm">${ic('comment', 13)} Commenter</button></div>
        <div class="li-card"><div class="li-h"><span class="li-av">TA</span><div><strong>Thomas Ailleaume</strong><div class="li-s">mar. 8 déc. · 08:00 · visible par tous</div></div></div>
        <p>${esc(c.text.slice(0, 210)).replace(/\n/g, '<br>')}… <b>voir plus</b></p><div class="li-acts"><span>J’aime</span><span>Commenter</span><span>Republier</span><span>Envoyer</span></div></div>
        <p class="hint">Ce qui est au-dessus de « voir plus » est ce que tout le monde lit.</p>`;
    }
    const n = c.units.length;
    const i = Math.min(S.unit, n) - 1;
    const u = c.units[i];
    const nav = n > 1
      ? `<button class="btn icon sm" data-act="unit" data-u="${Math.max(1, i)}">${ic('chevL', 13)}</button><strong>${f.unit} ${i + 1} / ${n}</strong><span class="muted">· ${esc(u.label)}</span><button class="btn icon sm" data-act="unit" data-u="${Math.min(n, i + 2)}">${ic('chevR', 13)}</button>`
      : `<strong>${f.unit}</strong><span class="muted">· ${esc(u.label)}</span>`;
    const strip = S.format === 'video'
      ? `<div class="vtl"><button class="btn icon sm">${ic('play', 13)}</button><span class="mono hint">0:00 / 0:08</span>${c.units.map((x, j) => `<button class="seg ${j === i ? 'on' : ''}" data-act="unit" data-u="${j + 1}">${j + 1} · ${esc(x.label)}</button>`).join('')}<span class="seg">Fin</span></div>`
      : n > 1 || S.format !== 'image'
        ? `<div class="strip" style="--ratio:${f.ratio}">${c.units.map((x, j) => `<button class="s ${j === i ? 'on' : ''}" data-act="unit" data-u="${j + 1}" style="${x.img ? `background-image:url('${I(x.img)}')` : 'background:#f6e7c8'}"><span>${j + 1}</span>${x.sticker ? `<i>${ic('phone', 9)}</i>` : ''}</button>`).join('')}<button class="s add">${ic('plus', 14)}</button></div>`
        : '';
    return `<div class="stage-head">${nav}<span class="sp"></span><button class="btn sm">${ic('comment', 13)} Commenter</button></div>
      <div style="--ratio:${f.ratio};display:contents">${slide(u, i)}</div>${strip}
      <p class="hint">Clique un bloc pour le choisir · glisse-le pour le déplacer · double-clic pour écrire dessus</p>`;
  }

  // ---------------------------------------------------------------- panneau : premier onglet
  const LAYOUTS = ['Couverture', 'Titre et texte', 'Image en haut', 'Image plein cadre', 'Chiffre clé', 'Citation', 'Liste', 'Appel à l’action'];
  const STICKERS = ['Aucun', 'Sondage', 'Quiz', 'Question', 'Curseur', 'Compte à rebours', 'Lien', 'Mention'];

  function editTab(c) {
    const f = fmt();
    if (S.format === 'texte') {
      return `<label class="field">Texte du post <span class="mono hint">1 676 / 3 000</span><textarea rows="16">${esc(c.text)}</textarea></label>
        <p class="hint" style="margin:0">Texte brut : LinkedIn n’affiche pas le Markdown. Tes retouches s’enregistrent toutes seules.</p>`;
    }
    if (S.format === 'video') {
      const models = ['Classique', 'Liste', 'Pas à pas', 'Défi chrono', 'Récit', 'Avant / après'];
      return `<div class="grp"><span class="grp-label">Modèle</span><div class="row-wrap">${models.map((m, j) => `<button class="chip ${j ? '' : 'on'}">${m}</button>`).join('')}</div>
          <span class="hint">L’accroche en grand sur la première scène, puis une carte de texte par scène.</span></div>
        <div class="grp"><span class="grp-label">Voix off</span><span class="hint">Pas encore de voix pour ce projet. <a href="#/p/qr/identite">Choisir une voix</a></span></div>
        <label class="field">Accroche<textarea rows="2">${esc(c.units[0].text)}</textarea></label>
        ${c.units.map((u, j) => `<div class="scene ${S.unit === j + 1 ? 'on' : ''}" data-act="unit" data-u="${j + 1}"><span class="thumb" style="width:44px;height:78px;background-image:url('${I(u.img)}')"></span>
          <div style="flex:1;display:flex;flex-direction:column;gap:6px"><strong>Scène ${j + 1} · ${esc(u.label)}</strong><span class="hint">${esc(u.text)}</span><span class="mono hint">${u.d}</span></div></div>`).join('')}`;
    }
    const u = unitAt();
    const i = Math.min(S.unit, c.units.length);
    const sticker = S.format === 'story'
      ? `<div class="grp"><span class="grp-label">Sticker · à poser dans Instagram</span>
          <div class="row-wrap">${STICKERS.map((k) => `<button class="chip ${(u.sticker?.kind ?? 'Aucun') === k ? 'on' : ''}">${k}</button>`).join('')}</div>
          ${u.sticker ? `<label class="field">Question<input value="${esc(u.sticker.q)}" /></label><label class="field">Réponses (une par ligne)<textarea rows="2">${esc(u.sticker.options.join('\n'))}</textarea></label>` : ''}
          <span class="hint">${u.sticker ? 'Avec un sticker, la story se publie depuis ton téléphone : l’app te le rappelle le jour venu.' : 'Sans sticker, la story part toute seule.'}</span></div>`
      : '';
    return `<div class="grp-title">${f.unit}${c.units.length > 1 ? ` ${i}` : ''} <span class="muted">· ${esc(u.label)}</span></div>
      <div class="grp"><span class="grp-label">Mise en page</span><div class="layouts">${(S.format === 'image' ? ['Photo seule', 'Image et titre', 'Citation'] : LAYOUTS).map((l) => `<span class="lay ${l === u.label ? 'on' : ''}">${l}</span>`).join('')}</div></div>
      <div class="grp"><span class="grp-label">Fond</span><div class="row-wrap">${['#1b1433', '#f6e7c8', '#e3a92b', '#c0182b'].map((c2) => `<span class="sw" style="background:${c2}"></span>`).join('')}<button class="chip">${ic('image', 12)} Image</button></div></div>
      ${S.format === 'image' ? '' : `<div class="grp"><span class="grp-label">Textes</span><label class="field">Surtitre<input value="${esc(u.kicker ?? '')}" /></label><label class="field">Titre<textarea rows="2">${esc(u.text)}</textarea></label></div>`}
      ${sticker}`;
  }

  // ---------------------------------------------------------------- panneau : Publication (le même partout)
  function pubTab(c) {
    const f = S.format;
    const caption = { video: 'Énigme du jour : qui a la tête du coupable… et qui ment vraiment ? 🔎', carrousel: 'Du 1er au 25 décembre, une énigme par jour. Qui a volé les cadeaux du roi ? 🎁', image: '' }[f];
    const nets = f === 'video'
      ? `<div class="row-wrap">${['TikTok', 'Instagram', 'YouTube'].map((n) => `<button class="chip on">${n}</button>`).join('')}</div>`
      : f === 'story' ? '<span class="hint">Instagram : une story ne part que là.</span>'
        : `<select class="field-select"><option>${f === 'texte' ? 'LinkedIn' : 'Instagram'}</option></select>`;
    const text = f === 'story'
      ? '<p class="hint" style="margin:0">Une story n’a pas de légende.</p>'
      : f === 'texte' ? '<p class="hint" style="margin:0">Le texte du post est dans l’onglet Texte.</p>'
        : `<label class="field">Légende<textarea rows="4" placeholder="Claude peut te la proposer">${esc(caption)}</textarea></label>`;
    const extra = f === 'video'
      ? `<label class="field">Titre YouTube<input value="Quand tu accuses celui qui a la tête du coupable" /></label>
         <label class="field">Question pour les commentaires<input value="Avoue : tu as déjà accusé quelqu’un juste pour sa tête ?" /></label>
         <label class="field">Hashtags (5 au plus)<input value="#enigme #jeuxmobile #casse-tete" /></label>`
      : f === 'carrousel' || f === 'image' ? '<label class="field">Hashtags (5 au plus)<input value="#enigme #avent" /></label>' : '';
    const route = c.how === 'auto'
      ? `<div class="howbox">${ic('bolt', 16)}<span>Part tout seul ${f === 'texte' ? 'sur LinkedIn mar. 8 à 08:00' : 'mar. 8 à 18:00 sur TikTok, Instagram et YouTube'}, une fois validé.</span></div>`
      : `<div class="howbox main">${ic('phone', 16)}<span>${f === 'story' ? 'À publier depuis ton téléphone : Instagram ne pose pas le sondage par son API. Le jour venu, elle t’attend dans Aujourd’hui, avec ses images et le sondage à poser sur l’écran 3.' : f === 'carrousel' ? 'À publier depuis ton téléphone : Instagram ne publie pas encore les carrousels tout seul. Le jour venu, il t’attend dans Aujourd’hui, avec ses images.' : 'À publier depuis ton téléphone, le jour venu, depuis Aujourd’hui.'}</span></div>`;
    const checks = {
      video: [[1, 'Durée', '8 s, idéal entre 7 et 15 s'], [1, 'Accroche', 'lisible dans les 3 premières secondes'], [0, 'Musique', 'aucune musique dans le dossier : vidéo muette']],
      carrousel: [[1, 'Diapositives', '8 sur 10 au plus'], [1, 'Textes', '25 mots au plus par diapositive'], [0, 'Légende', 'pas de question à la fin']],
      story: [[1, 'Écrans', '3 sur 7 au plus'], [1, 'Zones couvertes', 'rien d’important sous la barre d’Instagram'], [0, 'Sticker', 'sondage à poser à la main']],
      image: [[1, 'Format', 'carré, 1080 × 1080'], [0, 'Légende', 'vide']],
      texte: [[1, 'Longueur', '1 676 caractères sur 3 000'], [1, 'Accroche', 'tient avant « voir plus »'], [0, 'Question', 'le post ne finit pas par une vraie question']],
    }[f];
    return `<div class="grp"><span class="grp-label">Où</span>${nets}</div>
      <div class="grp"><span class="grp-label">Quand</span>
        <div class="radio on"><span class="o"></span><span><strong>Prochain créneau libre</strong><br><span class="hint">${f === 'texte' ? 'mar. 8 déc. à 08:00' : 'mar. 8 déc. à 18:00'}</span></span></div>
        <div class="radio"><span class="o"></span><span><strong>Date précise</strong></span></div></div>
      <div class="grp"><span class="grp-label">Texte</span>${text}${extra}</div>
      <label class="field">Pilier<select><option>${f === 'texte' ? 'Coulisses' : 'Énigmes'}</option></select></label>
      <div class="grp"><span class="grp-label">Comment il part</span>${route}</div>
      <div class="grp"><span class="grp-label">Vérifié avant publication</span><div class="checks">${checks.map(([ok, k, v]) => `<span class="chk ${ok ? 'ok' : 'ko'}">${ic(ok ? 'check' : 'alert', 13)}<span><strong>${k}</strong> · ${v}</span></span>`).join('')}</div></div>`;
  }

  function mediaTab() {
    const imgs = ['q-avent-dessus.jpg', 'q-avent-suspects.jpg', 'q-avent-temoignages.jpg', 'q-avent-solution.jpg', 'q-campagne.jpg', 'q-jeu.jpg'];
    return `<span class="btn" style="color:var(--fg-subtle)">${ic('search', 14)} Chercher dans 137 visuels</span>
      <div class="row-wrap">${['Tout', 'Captures', 'Photos', 'Clips'].map((x, j) => `<button class="chip ${j ? '' : 'on'}">${x}</button>`).join('')}</div>
      <div class="mgrid">${imgs.map((n) => `<span style="background-image:url('${I(n)}')"></span>`).join('')}</div>
      <p class="hint" style="margin:0">Glisse une image sur l’aperçu, ou clique-la pour la mettre ${{ video: 'sur la scène affichée', carrousel: 'sur la diapositive affichée', story: 'sur l’écran affiché', image: 'à la place de l’image' }[S.format]}.</p>`;
  }

  function panel(c) {
    const f = fmt();
    const first = S.format === 'texte' || S.format === 'image' ? f.units : `${f.units} ${c.units.length}`;
    const tabs = [['contenu', first], ['publication', 'Publication'], ...(S.format === 'texte' ? [] : [['media', 'Médiathèque']])];
    const body = S.tab === 'publication' ? pubTab(c) : S.tab === 'media' && S.format !== 'texte' ? mediaTab() : editTab(c);
    return `<div class="ptabs">${tabs.map(([id, l]) => `<button class="ptab ${S.tab === id ? 'on' : ''}" data-act="tab" data-t="${id}">${esc(l)}</button>`).join('')}</div><div class="pbody">${body}</div>`;
  }

  return {
    composer,
    editor() {
      const c = cur();
      return `<div class="ed">${top(c)}<div class="ed-body"><aside class="ed-chat">${chat(c)}</aside>
        <section class="ed-stage">${stage(c)}</section><aside class="ed-panel">${panel(c)}</aside></div></div>`;
    },
  };
})();
