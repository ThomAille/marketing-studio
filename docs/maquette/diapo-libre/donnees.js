/*
 * Données de la maquette : le projet de livres jeunesse (noms de livres inventés), un carrousel de Noël
 * monté par Claude dans le style d'une image de référence, les mises en page du projet et celles de départ.
 * Rien n'est enregistré.
 */
(function () {
  const M = window.MEDIA;
  const find = (pal, kind, part) => M.visuals.find((v) => v.pal === pal && v.kind === kind && (!part || v.desc.includes(part)));
  const V = {
    cover: find('noel', 'couverture'),
    sapin: find('noel', 'double', 'décorent le sapin'),
    pied: find('noel', 'photo', 'au pied'),
    ruban: find('noel', 'photo', 'ruban'),
    renard: find('lou', 'illustration', 'renard roux'),
  };

  const brand = { vive: '#D0643C', accent: '#FFC577', encre: '#376B58', papier: '#E8F9F7', sombre: '#1F3D34', titre: 'Caveat', texte: 'Montserrat' };
  const project = { id: 'eh', name: 'Écrivons une histoire', short: 'EH', color: '#F07AA8', line: 'Activité · Instagram en français', handle: '@ecrivonsunehistoire' };

  const PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#b9c4c2"/><path d="M0 300 L110 170 L170 230 L210 190 L300 280 V300Z" fill="#9aa8a6"/><circle cx="215" cy="90" r="30" fill="#d7dfdd"/></svg>');
  /** Un visuel de la diapositive (id de la médiathèque, `@logo`) en adresse d'image. */
  const src = (id) => {
    if (!id) return PLACEHOLDER;
    if (id === '@logo') return '../img/eh-logo.png';
    if (String(id).startsWith('data:')) return id;
    const v = M.visuals.find((x) => x.id === id);
    return v ? M.src(v) : PLACEHOLDER;
  };

  // ---------------------------------------------------------------- éléments
  const T = (role, text, o) => ({ type: 'text', role, text, ...o });
  const I = (role, s, o) => ({ type: 'image', role, src: s, ...o });
  const F = (kind, o) => ({ type: 'shape', kind, ...o });
  const DEC = (kind, o) => ({ type: 'decor', role: 'decor', kind, ...o });
  const ids = (s) => ({ ...s, elements: s.elements.map((e) => ({ id: R.uid(), ...e })) });
  const pill = (color, ink) => ({ font: 'texte', size: 28, weight: 700, upper: true, ls: 0.08, color: ink, bg: { style: 'pastille', color } });

  const slides = [
    { layout: 'carnet-couv', background: 'papier-noel', elements: [
      F('etoile', { color: 'accent', x: 7, y: 6.5, w: 8, h: 6.4, rot: -12 }),
      F('flocon', { color: 'encre', x: 80, y: 4.5, w: 11, h: 8.8, opacity: 0.35 }),
      I('image', V.cover.id, { frame: 'polaroid', x: 14, y: 14, w: 44, h: 50, rot: -5, shadow: true }),
      F('scotch', { color: 'accent', x: 23, y: 11.8, w: 20, h: 4.2, rot: -14 }),
      F('scotch', { color: 'accent', x: 45, y: 60, w: 18, h: 4.2, rot: -32 }),
      DEC('houx', { x: 60, y: 46, w: 30, h: 13.4, rot: 12, shadow: true }),
      T('kicker', 'Nouveauté · 3-6 ans', { ...pill('vive', 'blanc'), x: 55, y: 14, w: 40, align: 'center', rot: 7 }),
      T('title', 'Le cadeau qui se lit **sous le sapin**', { font: 'titre', size: 124, color: 'encre', hi: 'vive', x: 7, y: 68, w: 86, align: 'center', rot: -3 }),
      F('etoile', { color: 'vive', x: 86, y: 63, w: 6, h: 4.8, rot: 14 }),
    ] },
    { layout: 'carnet-page', background: 'papier-noel', elements: [
      F('rond', { color: 'accent', x: 7, y: 6, w: 17, h: 13.6 }),
      T('number', '1', { font: 'titre', size: 150, color: 'encre', x: 7, y: 6.6, w: 17, align: 'center', lh: 1 }),
      T('title', 'Une histoire **à lire à deux voix**', { font: 'titre', size: 96, color: 'encre', hi: 'vive', x: 28, y: 6.5, w: 66, rot: -2 }),
      T('text', 'Les animaux parlent chacun à leur tour : vous lisez le fermier, votre enfant fait la vache.', { font: 'texte', size: 36, color: 'encre', x: 8, y: 24, w: 84 }),
      I('image', V.sapin.id, { frame: 'arrondi', x: 8, y: 40, w: 84, h: 36, shadow: true }),
      F('scotch', { color: 'accent', x: 40, y: 37.8, w: 20, h: 4.2, rot: -3 }),
      DEC('houx', { x: 70, y: 71, w: 26, h: 11.6, rot: -18, shadow: true }),
      F('etoile', { color: 'vive', x: 10, y: 80, w: 6, h: 4.8, rot: -10 }),
    ] },
    { layout: 'photo-annotee', background: 'kraft', elements: [
      I('image', V.pied.id, { frame: 'polaroid', x: 5, y: 6, w: 58, h: 41.2, rot: -3, shadow: true }),
      F('scotch', { color: 'papier', x: 24, y: 3.6, w: 22, h: 4.4, rot: -6 }),
      F('fleche', { color: 'vive', x: 57, y: 17, w: 13, h: 10.4 }),
      T('note', 'ils adorent la vache Marguerite !', { font: 'titre', size: 58, color: 'vive', x: 67, y: 28, w: 29, rot: 5, lh: 1 }),
      T('kicker', 'Raison 2', { ...pill('sombre', 'blanc'), x: 8, y: 58, w: 60 }),
      T('title', 'Des animaux qu’on a **envie de câliner**', { font: 'titre', size: 96, color: 'sombre', hi: 'vive', x: 8, y: 63, w: 84, rot: -1.5 }),
      T('text', 'Neuf animaux, neuf caractères : chaque soir, votre enfant a son préféré.', { font: 'texte', size: 34, color: 'sombre', x: 8, y: 79, w: 80 }),
    ] },
    { layout: 'fiche', background: 'sapin', elements: [
      T('kicker', 'Raison 3', { ...pill('accent', 'sombre'), x: 8, y: 8, w: 60 }),
      T('title', 'Fait pour **la hotte**', { font: 'titre', size: 120, color: 'papier', hi: 'accent', x: 8, y: 13, w: 84, rot: -2 }),
      T('text', '24 pages, couverture rigide\nFormat 22 × 22 cm, léger à glisser\nDès 3 ans, lu en 10 minutes\nImprimé en France', { font: 'texte', size: 40, color: 'papier', hi: 'accent', list: true, lh: 1.75, x: 8, y: 30, w: 84 }),
      I('image', V.ruban.id, { frame: 'rond', x: 52, y: 56, w: 40, h: 32, shadow: true }),
      DEC('houx', { x: 34, y: 76, w: 24, h: 10.7, rot: -12 }),
      F('etoile', { color: 'accent', x: 20, y: 62, w: 7, h: 5.6, rot: 8 }),
      F('etoile', { color: 'accent', x: 30, y: 70, w: 4, h: 3.2, rot: -14 }),
    ] },
    { layout: 'dedicace', background: 'papier-noel', elements: [
      T('kicker', 'Raison 4', { ...pill('vive', 'blanc'), x: 8, y: 6, w: 60 }),
      T('title', 'Je le dédicace **au prénom** de votre enfant', { font: 'titre', size: 96, color: 'encre', hi: 'vive', x: 8, y: 11, w: 84, rot: -1.5 }),
      F('carte', { color: 'blanc', x: 15, y: 32, w: 70, h: 34, rot: -4, shadow: true }),
      F('scotch', { color: 'accent', x: 40, y: 30, w: 20, h: 4.2, rot: 2 }),
      T('note', 'Pour Jeanne,\njoyeux Noël à la ferme !', { font: 'titre', size: 76, color: 'encre', x: 20, y: 41, w: 60, rot: -4, align: 'center', lh: 1.15 }),
      F('coeur', { color: 'vive', x: 46, y: 56, w: 8, h: 6.4, rot: -6 }),
      T('text', 'Commandez avant le **18 décembre** : il arrive à temps pour le réveillon.', { font: 'texte', size: 36, color: 'encre', hi: 'vive', x: 8, y: 73, w: 84, align: 'center' }),
      F('flocon', { color: 'encre', x: 84, y: 66, w: 8, h: 6.4, opacity: 0.3 }),
    ] },
    { layout: 'carnet-fin', background: 'vive', foot: false, elements: [
      F('flocon', { color: 'blanc', x: 8, y: 6, w: 12, h: 9.6, opacity: 0.35 }),
      F('flocon', { color: 'blanc', x: 86, y: 30, w: 8, h: 6.4, opacity: 0.3 }),
      F('flocon', { color: 'blanc', x: 84, y: 82, w: 11, h: 8.8, opacity: 0.3 }),
      F('carte', { color: 'blanc', x: 17, y: 12, w: 66, h: 20, rot: -2, shadow: true }),
      F('scotch', { color: 'accent', x: 41, y: 10, w: 18, h: 4, rot: 3 }),
      I('logo', '@logo', { fit: 'contain', x: 22, y: 15.5, w: 56, h: 12.7, rot: -2 }),
      T('title', 'Abonnez-vous pour **la suite des histoires**', { font: 'titre', size: 104, color: 'blanc', hi: 'accent', x: 8, y: 40, w: 84, align: 'center', rot: -2 }),
      T('text', 'Le lien pour commander « Noël à la ferme » est dans la bio.', { font: 'texte', size: 36, color: 'blanc', x: 12, y: 60, w: 76, align: 'center' }),
      T('handle', '@ecrivonsunehistoire', { ...pill('accent', 'sombre'), size: 34, ls: 0, upper: false, x: 18, y: 73, w: 64, align: 'center' }),
    ] },
  ].map(ids);

  /** Ce que Claude avait livré avant : les mêmes diapositives, dessinées par Codex avec leur texte (et une faute). */
  const baked = R.clone(slides);
  baked[1].elements.find((e) => e.role === 'title').text = 'Une histoire **à lire à deux voies**';

  // ---------------------------------------------------------------- mises en page
  const NAMES = [
    ['carnet-couv', 'Carnet de Noël · couverture'], ['carnet-page', 'Carnet de Noël · raison'], ['photo-annotee', 'Photo annotée'],
    ['fiche', 'Fiche du livre'], ['dedicace', 'Mot écrit à la main'], ['carnet-fin', 'Carnet de Noël · fin'],
  ];
  const fromClaude = NAMES.map(([id, name], i) => ({ id, name, by: 'claude', when: '12 déc.', note: 'd’après ta référence « carnet »', used: 1, ...R.clone(slides[i]) }));
  const extrait = ids({ id: 'extrait', name: 'Extrait du livre', by: 'toi', when: '10 déc.', note: 'enregistrée depuis un post sur Lou', used: 3, background: 'clair', elements: [
    F('guillemet', { color: 'accent', x: 7, y: 8, w: 20, h: 16 }),
    T('title', 'Et si on suivait **le renard** ?', { font: 'titre', size: 110, color: 'encre', hi: 'vive', x: 8, y: 26, w: 84 }),
    T('text', 'Lou et la forêt, page 12', { font: 'texte', size: 34, weight: 600, color: 'vive', x: 8, y: 50, w: 84 }),
    I('image', V.renard.id, { frame: 'arche', x: 50, y: 56, w: 42, h: 32, shadow: true }),
  ] });
  const projectLayouts = [...fromClaude, extrait];

  const P = { kicker: 'Surtitre', title: 'Le titre de la diapositive', text: 'Une ou deux phrases pour développer l’idée.' };
  const k = (ink) => T('kicker', P.kicker, { font: 'texte', size: 30, weight: 700, upper: true, ls: 0.08, color: ink });
  const base = [
    { id: 'couverture', name: 'Couverture', background: 'sombre', elements: [I('image', null, { x: 0, y: 0, w: 100, h: 100, veil: 0.85 }), { ...k('accent'), x: 7.4, y: 57, w: 85 }, T('title', P.title, { font: 'titre', size: 110, color: 'blanc', x: 7.4, y: 61, w: 85 }), T('text', P.text, { font: 'texte', size: 36, color: 'blanc', x: 7.4, y: 80, w: 85 })] },
    { id: 'texte', name: 'Titre et texte', background: 'clair', elements: [{ ...k('vive'), x: 7.4, y: 30, w: 85 }, T('title', P.title, { font: 'titre', size: 88, color: 'encre', x: 7.4, y: 34, w: 85 }), T('text', P.text, { font: 'texte', size: 38, color: 'encre', x: 7.4, y: 52, w: 85 })] },
    { id: 'image-haut', name: 'Image en haut', background: 'clair', elements: [I('image', null, { frame: 'arrondi', x: 7.4, y: 6, w: 85.2, h: 40 }), { ...k('vive'), x: 7.4, y: 51, w: 85 }, T('title', P.title, { font: 'titre', size: 76, color: 'encre', x: 7.4, y: 55, w: 85 }), T('text', P.text, { font: 'texte', size: 36, color: 'encre', x: 7.4, y: 70, w: 85 })] },
    { id: 'plein-cadre', name: 'Image plein cadre', background: 'sombre', elements: [I('image', null, { x: 0, y: 0, w: 100, h: 100, veil: 0.9 }), T('title', P.title, { font: 'titre', size: 88, color: 'blanc', x: 7.4, y: 66, w: 85 }), T('text', P.text, { font: 'texte', size: 36, color: 'blanc', x: 7.4, y: 81, w: 85 })] },
    { id: 'photo', name: 'Photo seule', background: 'sombre', foot: false, elements: [I('image', null, { x: 0, y: 0, w: 100, h: 100 })] },
    { id: 'chiffre', name: 'Chiffre clé', background: 'clair', elements: [T('number', '27', { font: 'titre', size: 300, color: 'vive', x: 7.4, y: 12, w: 85, lh: 1 }), T('title', P.title, { font: 'titre', size: 76, color: 'encre', x: 7.4, y: 46, w: 85 }), T('text', P.text, { font: 'texte', size: 36, color: 'encre', x: 7.4, y: 62, w: 85 })] },
    { id: 'citation', name: 'Citation', background: 'clair', elements: [F('guillemet', { color: 'accent', x: 7.4, y: 14, w: 16, h: 12.8 }), T('title', 'La phrase qui compte, sans guillemets', { font: 'titre', size: 84, color: 'encre', x: 7.4, y: 30, w: 85 }), T('text', 'Son auteur', { font: 'texte', size: 34, weight: 600, color: 'vive', x: 7.4, y: 62, w: 85 })] },
    { id: 'liste', name: 'Liste', background: 'clair', elements: [{ ...k('vive'), x: 7.4, y: 10, w: 85 }, T('title', P.title, { font: 'titre', size: 80, color: 'encre', x: 7.4, y: 14, w: 85 }), T('text', 'Premier point\nDeuxième point\nTroisième point', { font: 'texte', size: 40, color: 'encre', list: true, lh: 1.75, x: 7.4, y: 32, w: 85 })] },
    { id: 'fin', name: 'Appel à l’action', background: 'vive', foot: false, elements: [I('logo', '@logo', { fit: 'contain', x: 25, y: 22, w: 50, h: 12 }), T('title', 'Abonnez-vous pour la suite', { font: 'titre', size: 90, color: 'blanc', x: 7.4, y: 44, w: 85, align: 'center' }), T('text', P.text, { font: 'texte', size: 36, color: 'blanc', x: 7.4, y: 62, w: 85, align: 'center' })] },
  ].map(ids);

  // ---------------------------------------------------------------- conversation
  const REF = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500" viewBox="0 0 400 500"><rect width="400" height="500" fill="#d9bb8f"/>
    <g transform="rotate(-6 170 200)"><rect x="60" y="70" width="230" height="270" fill="#fffdf8"/><rect x="74" y="84" width="202" height="200" fill="#9cc3d5"/><path d="M74 240 Q140 200 200 236 T276 230 V284 H74Z" fill="#5f8f5a"/><rect x="150" y="190" width="60" height="50" fill="#c8342f"/><path d="M142 192 L180 160 L218 192Z" fill="#7a3b2a"/></g>
    <rect x="120" y="58" width="90" height="22" fill="#f3d27a" opacity=".85" transform="rotate(-12 165 69)"/>
    <path d="M60 400 q20 -18 40 0 t40 0 t40 0 t40 0" stroke="#2b2b2b" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M60 440 q16 -14 32 0 t32 0 t32 0" stroke="#2b2b2b" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M320 90 l8 18 20 2 -15 13 5 20 -18 -11 -18 11 5 -20 -15 -13 20 -2z" fill="#c8342f"/><circle cx="318" cy="404" r="34" fill="#c8342f"/></svg>`);
  const ask = { who: 'me', text: 'Je voudrais mes carrousels de Noël dans ce style : papier, photo scotchée, écriture à la main. Pour « Noël à la ferme », 4 raisons de l’offrir.', att: REF };

  const chat = {
    apres: [
      ask,
      { who: 'cl', steps: ['Lu ta référence : papier crème, photo penchée, scotch, écriture à la main', 'Codex : « brin de houx » dessiné, sans texte (un décor)', 'Écrit la maquette : 6 diapositives, 48 éléments'],
        text: 'C’est monté en 6 diapositives, dans ce style mais avec ta charte : ton fond « Papier de Noël », la couverture en polaroïd scotché, le titre à la main (Caveat) un peu penché, une pastille « Nouveauté » et un brin de houx.\n\nTout ce qui se lit est du vrai texte : double-clic dessus pour le changer.' },
      { who: 'cl', card: { title: '6 mises en page ajoutées au projet', text: 'Carnet de Noël (couverture, raison, fin), Photo annotée, Fiche du livre, Mot écrit à la main : la prochaine fois, je repars d’elles.', go: '#gabarits' } },
      { who: 'me', text: '[diapo 3 · note] mets plutôt « ils adorent la vache Marguerite »' },
      { who: 'cl', text: 'Diapo 3 · note : texte changé. J’ai aussi raccourci la flèche, pour qu’elle montre la vache.' },
    ],
    avant: [
      ask,
      { who: 'cl', steps: ['Codex : 6 diapositives dessinées, texte compris'], text: 'Les mises en page de l’app ne savent pas faire ce style (photo penchée, scotch, écriture à la main). J’ai donc fait dessiner chaque diapositive par Codex, texte compris, et je les ai posées en « Photo seule ».' },
      { who: 'me', text: 'Sur la 2 il y a une faute : « à deux voies », c’est « à deux voix ».' },
      { who: 'cl', warn: true, text: 'Le texte est dessiné dans l’image : pour corriger un mot, je dois redemander toute la diapositive à Codex (1 à 3 minutes), et l’illustration ne sera pas tout à fait la même.' },
    ],
  };

  const caption = 'Le cadeau qui se lit sous le sapin 🎄\n4 raisons d’offrir « Noël à la ferme » à un petit de 3 à 6 ans.\n\nEnregistrez ce post pour vos idées cadeaux 🎁\n\n#ecrivonsunehistoire #litteraturejeunesse #albumjeunesse #ideecadeau #noel';

  /** La médiathèque à portée de main : les visuels du livre de Noël, puis ceux de Lou. */
  const media = M.visuals.filter((v) => (v.f === 'noel' || v.f === 'lou') && v.kind !== 'clip' && v.usable && !v.waiting).slice(0, 18);

  window.D = { brand, project, src, slides, baked, projectLayouts, base, chat, caption, media, title: '4 raisons d’offrir « Noël à la ferme »' };
})();
