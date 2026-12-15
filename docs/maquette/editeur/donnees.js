/* Maquette de l'éditeur : un contenu de chaque format, avec ses diapositives (ou écrans, ou scènes) et leurs calques.
   Les positions sont en % de la diapositive, les tailles de texte en pixels d'une image de 1080 de large. */
(function () {
  const img = (n) => `../img/${n}`;
  const C = { sombre: '#1b1230', papier: '#f4e3b5', vive: '#e3a83a', accent: '#8b6cff', encre: '#efeaf8', blanc: '#ffffff' };
  const t = (id, role, text, x, y, w, h, o = {}) => ({ id, type: 'text', role, text, x, y, w, h, size: 64, font: 'texte', color: 'papier', align: 'left', ...o });
  const im = (id, role, src, x, y, w, h, o = {}) => ({ id, type: 'image', role, src, x, y, w, h, frame: '', fit: 'cover', ...o });

  window.ED = {
    img, C,
    project: { name: 'Qui a tué le Roi ?', color: '#8b6cff', handle: '@quiatueleroi' },
    COLORS: [['sombre', 'Fond sombre'], ['papier', 'Papier'], ['vive', 'Couleur vive'], ['accent', 'Mise en avant'], ['encre', 'Encre'], ['blanc', 'Blanc']],
    LAYOUTS: {
      own: [['Témoin en gros plan', 'toi'], ['Carnet d’indices', 'Iris'], ['Verdict', 'toi']],
      base: ['Couverture', 'Titre et texte', 'Image en haut', 'Plein cadre', 'Chiffre', 'Citation', 'Liste', 'Fin'],
    },
    MEDIA: [
      ['q-avent-temoignages.jpg', 'Trois témoins dans la salle du trône'], ['q-avent-suspects.jpg', 'Les suspects alignés'], ['q-trone.jpg', 'Le trône vide, à la bougie'],
      ['q-avent-dessus.jpg', 'La table vue de dessus'], ['q-campagne.jpg', 'La campagne au petit matin'], ['q-jeu.jpg', 'Capture du jeu, interrogatoire'], ['q-avent-solution.jpg', 'La solution révélée'],
    ],
    formats: {
      carousel: {
        label: 'Carrousel', icon: 'carousel', unit: 'Diapositive', units: 'diapositives', w: 1080, h: 1350, net: 'Instagram',
        title: 'Énigme n°18 · Trois témoins', step: 'Brouillon',
        caption: 'Trois témoins, une seule vérité. Lis bien chaque déposition : l’un d’eux ment.\n\nTon verdict en commentaire 👇',
        slides: [
          { layout: 'Couverture', bg: { kind: 'photo', src: 'q-avent-temoignages.jpg', veil: 0.85 }, dur: 3.2, els: [
            t('k', 'kicker', 'ÉNIGME N°18', 8, 58, 60, 5, { size: 34, color: 'vive', anim: 'fondu' }),
            t('t', 'title', 'Trois témoins, **une seule** vérité', 8, 64, 84, 20, { size: 96, font: 'titre', anim: 'montee' }),
            im('logo', 'logo', '@logo', 80, 6, 12, 9, { fit: 'contain' })] },
          { layout: 'Témoin en gros plan', bg: { kind: 'color', color: 'sombre' }, dur: 4.4, els: [
            im('i', 'image', 'q-avent-suspects.jpg', 8, 8, 84, 44, { frame: 'arrondi', anim: 'fondu' }),
            t('t', 'title', 'Le cuisinier', 8, 57, 70, 8, { size: 78, font: 'titre', color: 'vive', anim: 'montee' }),
            t('x', 'text', '« J’étais aux cuisines toute la soirée, **le chef** peut le dire. »', 8, 67, 84, 16, { size: 48, anim: 'montee', by: 'mot' }),
            { id: 's', type: 'shape', role: 'deco', shape: 'trait', x: 8, y: 66, w: 18, h: 0.6, color: 'vive' }] },
          { layout: 'Témoin en gros plan', bg: { kind: 'color', color: 'sombre' }, dur: null, els: [
            im('i', 'image', 'q-jeu.jpg', 8, 8, 84, 44, { frame: 'arrondi' }),
            t('t', 'title', 'La reine', 8, 57, 70, 8, { size: 78, font: 'titre', color: 'vive' }),
            t('x', 'text', '« Je dormais. La garde a fermé ma porte **à minuit**. »', 8, 67, 84, 16, { size: 48 })] },
          { layout: 'Témoin en gros plan', bg: { kind: 'color', color: 'sombre' }, dur: null, problem: 'Texte long : 31 mots (25 au plus)', els: [
            im('i', 'image', 'q-avent-dessus.jpg', 8, 8, 84, 44, { frame: 'arrondi' }),
            t('t', 'title', 'Le bouffon', 8, 57, 70, 8, { size: 78, font: 'titre', color: 'vive' }),
            t('x', 'text', '« J’ai joué pour le roi jusqu’au dernier verre, puis je suis sorti par la cour, comme chaque soir, sans croiser personne. »', 8, 67, 84, 22, { size: 44 })] },
          { layout: 'Verdict', bg: { kind: 'color', color: 'accent' }, dur: null, els: [
            t('t', 'title', 'Lequel **ment** ?', 8, 36, 84, 14, { size: 120, font: 'titre', align: 'center', color: 'blanc' }),
            t('x', 'text', 'Ton verdict en commentaire', 8, 54, 84, 6, { size: 44, align: 'center', color: 'blanc' }),
            im('logo', 'logo', '@logo', 42, 72, 16, 12, { fit: 'contain' })] },
        ],
      },
      image: {
        label: 'Post image', icon: 'image', unit: 'Image', units: 'image', w: 1080, h: 1350, net: 'Instagram', single: true,
        title: 'Le trône est vide', step: 'Brouillon',
        caption: 'Le trône est vide depuis trois nuits. Qui a tué le Roi ? Sortie sur Android le 4 décembre.',
        slides: [{ layout: 'Plein cadre', bg: { kind: 'photo', src: 'q-trone.jpg', veil: 0.35 }, dur: null, els: [
          t('t', 'title', 'Le trône est **vide**', 8, 70, 84, 12, { size: 104, font: 'titre' }),
          t('x', 'text', 'Disponible sur Android', 8, 84, 60, 5, { size: 40, color: 'vive' }),
          im('logo', 'logo', '@logo', 80, 6, 12, 9, { fit: 'contain' })] }],
      },
      story: {
        label: 'Story', icon: 'story', unit: 'Écran', units: 'écrans', w: 1080, h: 1920, net: 'Instagram',
        title: 'Story · qui ment ?', step: 'Brouillon',
        caption: '',
        slides: [
          { layout: 'Plein cadre', bg: { kind: 'photo', src: 'q-avent-suspects.jpg', veil: 0.4 }, dur: 3, els: [
            t('t', 'title', 'Trois suspects. **Un** menteur.', 8, 62, 84, 14, { size: 92, font: 'titre', anim: 'montee' })] },
          { layout: 'Titre et texte', bg: { kind: 'color', color: 'sombre' }, dur: null, els: [
            t('t', 'title', 'Relis les dépositions', 8, 30, 84, 10, { size: 80, font: 'titre', color: 'vive' }),
            t('x', 'text', 'Elles sont dans notre dernier post.', 8, 44, 84, 8, { size: 52 })] },
          { layout: 'Titre et texte', bg: { kind: 'color', color: 'accent' }, dur: null, sticker: { kind: 'Sondage', text: 'Qui ment ?', options: ['Le cuisinier', 'La reine', 'Le bouffon'] }, els: [
            t('t', 'title', 'Ton verdict', 8, 22, 84, 8, { size: 88, font: 'titre', align: 'center', color: 'blanc' }),
            { id: 'st', type: 'sticker', role: 'sticker', x: 18, y: 42, w: 64, h: 22 }] },
        ],
      },
      video: {
        label: 'Vidéo', icon: 'video', unit: 'Scène', units: 'scènes', w: 1080, h: 1920, net: 'TikTok, Instagram, YouTube',
        title: 'Énigme n°12 · Le poison du bal', step: 'Brouillon', style: 'Carnet', template: 'Énigme', voice: 'Voix « Conteur »',
        hook: 'Qui a *empoisonné* le bal ?',
        caption: 'Un verre, trois invités, un seul coupable. Tu as trouvé ? Réponds en commentaire.',
        scenes: [
          { src: 'q-avent-temoignages.jpg', text: '', dur: 2.6 },
          { src: 'q-avent-suspects.jpg', text: 'Le verre passe de main en main', dur: 3 },
          { src: 'q-jeu.jpg', text: 'La reine n’a *rien* bu', dur: 3, own: true },
          { src: 'q-avent-dessus.jpg', text: 'Le cuisinier a servi le dernier', dur: 3.2 },
          { src: 'q-avent-solution.jpg', text: 'Alors, qui ?', dur: 2.4 },
        ],
        screens: {
          hook: [t('t', 'title', 'Qui a *empoisonné* le bal ?', 8, 14, 84, 16, { size: 92, font: 'titre', bg: 'carte', anim: 'machine' }), t('h', 'handle', '@quiatueleroi', 8, 90, 50, 3, { size: 34, color: 'encre' })],
          scene: [t('x', 'text', '', 8, 74, 84, 10, { size: 64, bg: 'bandeau', anim: 'montee', by: 'mot' }), t('n', 'number', '2', 84, 6, 8, 5, { size: 48, color: 'vive', font: 'titre' })],
          end: [t('t', 'title', 'Qui a tué le Roi ?', 8, 40, 84, 10, { size: 96, font: 'titre', align: 'center' }), t('x', 'text', 'Joue gratuitement · lien dans la bio', 8, 54, 84, 6, { size: 44, align: 'center', color: 'vive' }), im('logo', 'logo', '@logo', 40, 22, 20, 12, { fit: 'contain' })],
        },
      },
      text: {
        label: 'Post texte', icon: 'text', net: 'LinkedIn', title: 'Ce que trois semaines de posts m’ont appris', step: 'Brouillon',
        body: '21 posts. 0 écrit à la main.\n\nTrois semaines que mon outil écrit, monte et publie mes vidéos de jeu. Voici les chiffres bruts, sans filtre :\n\n— 14 vidéos, 41 000 vues en tout\n— la meilleure : une énigme de 9 secondes\n— la pire : un « making-of » de 40 secondes\n\nCe que j’en retiens : plus c’est court, plus on regarde jusqu’au bout.',
        image: null,
      },
    },
  };
})();
