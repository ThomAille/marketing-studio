/*
 * Données de la maquette : le projet « Écrivons une histoire », sa charte, une vidéo de 4 scènes, les
 * styles vidéo (ceux du projet et ceux de départ), la couverture et les posts déjà publiés (grille du profil).
 * Un style vidéo, c'est trois écrans faits d'éléments libres, comme une diapositive de carrousel :
 * l'accroche (scène 1), les scènes suivantes et l'écran de fin. Chaque élément a un rôle ; le rôle dit quel
 * texte de la vidéo il affiche (accroche, texte de la scène, titre de fin…).
 */
(function () {
  const M = window.MEDIA;
  const pick = (needle) => M.visuals.find((v) => v.desc.includes(needle));
  const src = (id) => {
    if (id === '@logo') return '../img/eh-logo.png';
    const v = M.visuals.find((x) => x.id === id);
    return v ? M.src(v) : '';
  };

  const brand = { vive: '#D0643C', accent: '#FFC577', encre: '#376B58', papier: '#FBF6EC', sombre: '#1F3D34', titre: 'Caveat', texte: 'Montserrat' };
  const project = { id: 'eh', name: 'Écrivons une histoire', short: 'EH', color: '#F07AA8', line: 'Activité · Instagram en français', handle: '@ecrivonsunehistoire' };

  // ---------------------------------------------------------------- la vidéo
  const v = {
    atelier: pick('atelier de lecture'),
    sapin: pick('décorent le sapin'),
    bureau: pick('crayons, carnet'),
    livre: pick('au pied d’un sapin'),
    neige: pick('la nuit de Noël'),
  };
  const post = {
    title: 'Faire écrire la suite aux élèves',
    hook: 'Et si vos *élèves* écrivaient la suite ?',
    style: 'carnet',
    scenes: [
      { img: v.atelier.id, seconds: 2.6 },
      { img: v.sapin.id, text: 'On lit le début de « Noël à la ferme » tous ensemble', seconds: 2.8 },
      { img: v.bureau.id, text: 'Chacun invente ce que fait le petit *bonnet rouge*', seconds: 2.8 },
      { img: v.livre.id, text: 'On garde les plus belles idées pour la fin', seconds: 2.8 },
    ],
    endSeconds: 2.7,
    caption: 'Un atelier d’écriture qui marche à tous les coups ✏️\nOn lit le début, les élèves inventent la suite.\n\nVous essayez cette semaine ?',
    cover: { kind: 'dessin', at: 0.8 },
  };
  const end = { title: 'Écrivons une histoire', lines: ['Des albums à lire et à continuer', 'Lien en bio'] };

  // ---------------------------------------------------------------- éléments
  const T = (role, o) => ({ type: 'text', role, ...o });
  const S = (kind, o) => ({ type: 'shape', kind, ...o });
  const I = (role, o) => ({ type: 'image', role, ...o });

  /** Les styles vidéo du projet. « Carnet » reprend le montage que Claude avait écrit en code en 0.5.0. */
  const projectStyles = [
    {
      id: 'carnet', name: 'Carnet', by: 'iris', when: '14 déc.', used: 3, note: 'D’après ton ancien montage « carnet » : carte de papier scotchée, mot souligné à la main.',
      screens: {
        hook: [
          S('carte', { id: 'h1', x: 8, y: 31, w: 84, h: 25, rot: -1.5, color: 'papier', shadow: true }),
          S('scotch', { id: 'h2', x: 39, y: 29.3, w: 22, h: 3.6, rot: -4, color: 'accent' }),
          T('accroche', { id: 'h3', x: 13, y: 36.5, w: 74, font: 'texte', size: 70, weight: 800, color: 'encre', align: 'center', lh: 1.12, mark: { style: 'souligne', font: 'titre', color: 'vive' }, anim: { effect: 'montee', by: 'mot' } }),
        ],
        scene: [
          T('texte', { id: 's1', x: 9, y: 68, w: 82, font: 'texte', size: 50, weight: 700, color: 'encre', align: 'left', lh: 1.2, rot: -1, bg: { style: 'carte', color: 'papier' }, mark: { style: 'surligne', color: 'accent' }, anim: { effect: 'fondu', by: 'tout' } }),
          S('scotch', { id: 's2', x: 70, y: 66, w: 18, h: 3.2, rot: 8, color: 'accent' }),
        ],
        end: [
          I('logo', { id: 'e1', x: 8, y: 30, w: 84, h: 13, anim: { effect: 'zoom', by: 'tout' } }),
          T('lignes-fin', { id: 'e3', x: 12, y: 50, w: 76, font: 'texte', size: 46, weight: 600, color: 'encre', align: 'center', lh: 1.4, anim: { effect: 'fondu', by: 'tout' } }),
          T('compte', { id: 'e4', x: 22, y: 64, w: 56, font: 'texte', size: 36, weight: 700, color: 'blanc', align: 'center', bg: { style: 'pastille', color: 'vive' } }),
        ],
      },
      endBg: 'papier',
    },
    {
      id: 'tableau', name: 'Tableau noir', by: 'toi', when: '2 déc.', used: 1, note: 'Pour les coulisses des ateliers : craie blanche sur fond sombre.',
      screens: {
        hook: [T('accroche', { id: 'h1', x: 8, y: 14, w: 84, font: 'titre', size: 104, weight: 700, color: 'blanc', align: 'center', lh: 1, bg: { style: 'bandeau', color: 'sombre' }, mark: { style: 'entoure', color: 'accent' }, anim: { effect: 'machine', by: 'tout' } })],
        scene: [T('texte', { id: 's1', x: 8, y: 72, w: 84, font: 'titre', size: 76, weight: 700, color: 'blanc', align: 'center', lh: 1.05, bg: { style: 'bandeau', color: 'sombre' }, mark: { style: 'couleur', color: 'accent' }, anim: { effect: 'fondu', by: 'tout' } })],
        end: [
          T('titre-fin', { id: 'e2', x: 8, y: 38, w: 84, font: 'titre', size: 120, weight: 700, color: 'blanc', align: 'center', lh: 1 }),
          T('lignes-fin', { id: 'e3', x: 12, y: 53, w: 76, font: 'texte', size: 42, weight: 600, color: 'accent', align: 'center', lh: 1.4 }),
        ],
      },
      endBg: 'sombre',
    },
  ];

  /** Les styles de départ : les 6 modèles d'aujourd'hui, devenus des styles faits d'éléments. */
  const base = [
    {
      id: 'classique', name: 'Classique', by: 'app', note: 'Accroche en gros, texte sur une carte en bas.',
      screens: {
        hook: [T('accroche', { id: 'h1', x: 7, y: 13, w: 86, font: 'texte', size: 92, weight: 800, color: 'blanc', align: 'center', lh: 1.05, bg: { style: 'contour', color: 'encre' }, mark: { style: 'couleur', color: 'accent' }, anim: { effect: 'montee', by: 'tout' } })],
        scene: [T('texte', { id: 's1', x: 8, y: 70, w: 84, font: 'texte', size: 58, weight: 700, color: 'encre', align: 'center', lh: 1.2, bg: { style: 'carte', color: 'papier' }, mark: { style: 'couleur', color: 'vive' }, anim: { effect: 'fondu', by: 'tout' } })],
        end: [
          I('logo', { id: 'e1', x: 10, y: 30, w: 80, h: 12 }),
          T('titre-fin', { id: 'e2', x: 8, y: 46, w: 84, font: 'titre', size: 104, weight: 700, color: 'encre', align: 'center', lh: 1 }),
          T('lignes-fin', { id: 'e3', x: 12, y: 58, w: 76, font: 'texte', size: 42, weight: 600, color: 'encre', align: 'center', lh: 1.4 }),
        ],
      },
      endBg: 'papier',
    },
    {
      id: 'recit', name: 'Récit', by: 'app', note: 'Blocs blancs façon Instagram, sous-titres mot à mot.',
      screens: {
        hook: [T('accroche', { id: 'h1', x: 9, y: 18, w: 82, font: 'texte', size: 66, weight: 700, color: 'sombre', align: 'center', lh: 1.25, bg: { style: 'pastille', color: 'blanc' }, mark: { style: 'couleur', color: 'vive' }, anim: { effect: 'fondu', by: 'tout' } })],
        scene: [T('texte', { id: 's1', x: 8, y: 74, w: 84, font: 'texte', size: 60, weight: 800, color: 'blanc', align: 'center', lh: 1.15, bg: { style: 'contour', color: 'sombre' }, mark: { style: 'couleur', color: 'accent' }, anim: { effect: 'fondu', by: 'mot' } })],
        end: [
          T('titre-fin', { id: 'e2', x: 8, y: 42, w: 84, font: 'titre', size: 104, weight: 700, color: 'encre', align: 'center', lh: 1 }),
          T('lignes-fin', { id: 'e3', x: 12, y: 54, w: 76, font: 'texte', size: 42, weight: 600, color: 'encre', align: 'center', lh: 1.4 }),
        ],
      },
      endBg: 'papier',
    },
    {
      id: 'liste', name: 'Liste', by: 'app', note: 'Un numéro par scène, pour les « 3 idées ».',
      screens: {
        hook: [T('accroche', { id: 'h1', x: 7, y: 13, w: 86, font: 'texte', size: 90, weight: 800, color: 'blanc', align: 'center', lh: 1.05, bg: { style: 'contour', color: 'encre' }, mark: { style: 'couleur', color: 'accent' } })],
        scene: [
          T('numero', { id: 's0', x: 9, y: 59, w: 15, font: 'titre', size: 110, weight: 700, color: 'blanc', align: 'center', lh: 1, bg: { style: 'pastille', color: 'vive' } }),
          T('texte', { id: 's1', x: 8, y: 70, w: 84, font: 'texte', size: 56, weight: 700, color: 'encre', align: 'left', lh: 1.2, bg: { style: 'carte', color: 'papier' }, mark: { style: 'couleur', color: 'vive' }, anim: { effect: 'glisse', by: 'tout' } }),
        ],
        end: [
          T('titre-fin', { id: 'e2', x: 8, y: 42, w: 84, font: 'titre', size: 104, weight: 700, color: 'encre', align: 'center', lh: 1 }),
          T('lignes-fin', { id: 'e3', x: 12, y: 54, w: 76, font: 'texte', size: 42, weight: 600, color: 'encre', align: 'center', lh: 1.4 }),
        ],
      },
      endBg: 'papier',
    },
  ];

  /** La couverture dessinée par défaut : l'image de la scène 1 et l'accroche dans la zone que montre la grille (3:4). */
  const coverDesign = [
    I('image', { id: 'c1', x: 0, y: 0, w: 100, h: 100, veil: 0.35 }),
    S('carte', { id: 'c2', x: 5, y: 31, w: 90, h: 33, rot: -1.5, color: 'papier', shadow: true }),
    S('scotch', { id: 'c3', x: 38, y: 29.4, w: 24, h: 3.8, rot: -4, color: 'accent' }),
    T('accroche', { id: 'c4', x: 9, y: 36, w: 82, font: 'texte', size: 104, weight: 800, color: 'encre', align: 'center', lh: 1.08, mark: { style: 'souligne', font: 'titre', color: 'vive' } }),
    T('compte', { id: 'c5', x: 22, y: 67, w: 56, font: 'texte', size: 36, weight: 700, color: 'blanc', align: 'center', bg: { style: 'pastille', color: 'vive' } }),
  ];

  /** Posts déjà publiés : la grille du profil (Instagram la montre en 3:4 depuis 2025). */
  const grid = [pick('Lou en ciré jaune'), pick('emballé avec un ruban'), pick('présentoir'), pick('bonnet rouge porte un cadeau'), pick('livre ouvert sur un plaid')].map((x, i) => ({ id: x.id, kind: ['Reel', 'Carrousel', 'Reel', 'Image', 'Carrousel'][i] }));

  const chat = [
    { who: 'me', text: 'Je voudrais retrouver mon style carnet sur cette vidéo, avec élèves souligné à la main.' },
    { who: 'iris', steps: ['Ouvert ton ancien montage « carnet » (sauvegarde du 13 déc.)', 'Refait en style vidéo : carte de papier, scotch, mot souligné à la main', 'Enregistré dans les styles du projet'], text: 'Voilà ton style « Carnet », refait en éléments : tu peux maintenant tout déplacer à la main. Le mot entre *astérisques* est souligné à la main, dans ta police Caveat.\n\nRien n’est validé : c’est une proposition, à toi de voir.' },
  ];

  window.D = { brand, project, post, end, projectStyles, base, coverDesign, grid, chat, src, visuals: v };
})();
