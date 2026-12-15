/* Maquette : l'identité du projet par famille de formats, et ses modèles.
   Une identité donne une couleur à chaque rôle (Fond sombre, Couleur vive…) et ses polices : les modèles ne
   nomment que des rôles, ils suivent donc l'identité de leur famille.
   Un modèle est une suite de types de diapositive (pour une vidéo : l'accroche, les scènes, l'écran de fin).
   Un calque y est un champ (`ph` : son nom ; `sample` : l'exemple des aperçus), ou fixe (le même partout). */
(function () {
  const t = (id, role, text, x, y, w, h, o = {}) => ({ id, type: 'text', role, text, x, y, w, h, size: 64, font: 'texte', color: 'papier', align: 'left', ...o });
  const f = (id, role, ph, sample, x, y, w, h, o = {}) => ({ ...t(id, role, sample, x, y, w, h, o), ph, sample });
  const im = (id, role, src, x, y, w, h, o = {}) => ({ id, type: 'image', role, src, x, y, w, h, frame: '', fit: 'cover', ...o });
  const logo = (x, y, w, h) => im('logo', 'logo', '@logo', x, y, w, h, { fit: 'contain' });
  const photo = (src, veil, ph) => ({ kind: 'photo', src, veil, ph });
  const color = (c) => ({ kind: 'color', color: c });

  ED.FAMILIES = [['slides', 'Carrousels, images, stories'], ['video', 'Vidéos'], ['projet', 'Commun']];
  ED.KINDS = { carousel: 'Carrousel', image: 'Post image', story: 'Story', video: 'Vidéo' };

  ED.IDENT = {
    slides: {
      colors: [['sombre', '#1b1230'], ['papier', '#f4e3b5'], ['vive', '#e3a83a'], ['accent', '#8b6cff'], ['encre', '#efeaf8'], ['blanc', '#ffffff']],
      fonts: [['Titres', 'Georgia', 'Georgia, serif', 700], ['Textes', 'Geist', 'var(--font)', 500]],
      sizes: [['Titres', 'Grands'], ['Textes', 'Moyens']],
      back: 'La photo du contenu, voile sombre en bas',
      sign: 'Logo en haut à droite · « @quiatueleroi · Glisse → » en pied',
    },
    video: {
      linked: false,
      colors: [['sombre', '#0d0a18'], ['papier', '#fff4d6'], ['vive', '#ffcc33'], ['accent', '#d9434b'], ['encre', '#efeaf8'], ['blanc', '#ffffff']],
      fonts: [['Titres', 'Impact', 'Impact, "Arial Narrow Bold", sans-serif', 400], ['Textes', 'Geist', 'var(--font)', 600]],
      sizes: [['Titres', 'Très grands (lus sur un téléphone)'], ['Textes', 'Grands']],
      back: 'Le visuel de la scène, voile léger',
      sign: '@quiatueleroi sur l’accroche',
      cover: 'L’accroche, au début de la vidéo', voice: 'Conteur (VoxCPM2)', music: 'Iris propose un titre à chaque vidéo',
    },
  };
  /** Les couleurs qu'un clic sur une pastille fait défiler, pour voir les modèles suivre. */
  ED.SWATCH = { sombre: ['#1b1230', '#0d0a18', '#10222b'], vive: ['#e3a83a', '#ffcc33', '#4fd1a5', '#ff7a59'], accent: ['#8b6cff', '#d9434b', '#2f9e8f'], papier: ['#f4e3b5', '#fff4d6', '#efe9df'] };

  ED.TPL = {
    enigme: {
      fam: 'slides', kind: 'carousel', name: 'Énigme', by: 'toi', used: 14, pillar: 'Énigme', w: 1080, h: 1350,
      when: 'Une énigme en trois temps : la question en couverture, un témoin par diapositive, le verdict à la fin.',
      types: [
        { name: 'Couverture', repeat: '1', bg: photo('q-avent-temoignages.jpg', 0.85, 'Photo de couverture'), els: [
          f('k', 'kicker', 'Surtitre', 'ÉNIGME N°18', 8, 58, 60, 5, { size: 34, color: 'vive', anim: 'fondu', max: '3 mots' }),
          f('t', 'title', 'Titre', 'Trois témoins, **une seule** vérité', 8, 64, 84, 20, { size: 96, font: 'titre', anim: 'montee', max: '10 mots' }),
          logo(80, 6, 12, 9)] },
        { name: 'Témoin', repeat: '2 à 5', bg: color('sombre'), els: [
          { ...im('i', 'image', 'q-avent-suspects.jpg', 8, 8, 84, 44, { frame: 'arrondi', anim: 'fondu' }), ph: 'Portrait du témoin' },
          f('t', 'title', 'Nom du témoin', 'Le cuisinier', 8, 57, 70, 8, { size: 78, font: 'titre', color: 'vive', anim: 'montee', max: '3 mots' }),
          f('x', 'text', 'Déposition', '« J’étais aux cuisines toute la soirée, **le chef** peut le dire. »', 8, 67, 84, 16, { size: 48, anim: 'montee', by: 'mot', max: '25 mots' }),
          { id: 's', type: 'shape', role: 'deco', shape: 'trait', x: 8, y: 66, w: 18, h: 0.6, color: 'vive' }] },
        { name: 'Verdict', repeat: '1', bg: color('accent'), els: [
          f('t', 'title', 'Question', 'Lequel **ment** ?', 8, 36, 84, 14, { size: 120, font: 'titre', align: 'center', color: 'blanc', max: '5 mots' }),
          t('x', 'text', 'Ton verdict en commentaire', 8, 54, 84, 6, { size: 44, align: 'center', color: 'blanc' }),
          logo(42, 72, 16, 12)] },
      ],
      contents: [['Énigme n°18 · Trois témoins', 'Brouillon'], ['Énigme n°17 · Le masque', 'Brouillon'], ['Énigme n°16 · La clé', 'Validé'], ['Énigme n°15 · Le donjon', 'Publié']],
    },
    coulisses: {
      fam: 'slides', kind: 'carousel', name: 'Coulisses', by: 'Iris', used: 4, pillar: 'Coulisses', w: 1080, h: 1350,
      when: 'Montrer comment le jeu se fabrique : une étape par diapositive, avec une capture.',
      types: [
        { name: 'Couverture', repeat: '1', bg: photo('q-jeu.jpg', 0.55, 'Capture'), els: [
          f('t', 'title', 'Titre', 'Comment on dessine **un suspect**', 8, 66, 84, 18, { size: 88, font: 'titre' })] },
        { name: 'Étape', repeat: '2 à 6', bg: color('papier'), els: [
          f('n', 'kicker', 'Numéro', 'ÉTAPE 2', 8, 8, 40, 5, { size: 34, color: 'accent' }),
          { ...im('i', 'image', 'q-avent-dessus.jpg', 8, 16, 84, 46, { frame: 'arrondi' }), ph: 'Capture de l’étape' },
          f('x', 'text', 'Ce qu’on fait', 'On place les **indices** sur la table, vue de dessus.', 8, 68, 84, 18, { size: 50, color: 'sombre', max: '20 mots' })] },
        { name: 'Fin', repeat: '1', bg: color('sombre'), els: [
          t('t', 'title', 'La suite dans la prochaine énigme', 8, 40, 84, 14, { size: 74, font: 'titre', align: 'center' }), logo(42, 64, 16, 12)] },
      ],
      contents: [['Coulisses · le dessin des suspects', 'Publié']],
    },
    affiche: {
      fam: 'slides', kind: 'image', name: 'Affiche', by: 'toi', used: 6, pillar: 'Annonce', w: 1080, h: 1350,
      when: 'Une annonce en une image : une photo plein cadre, un titre court, une ligne en couleur.',
      types: [
        { name: 'Affiche', repeat: '1', bg: photo('q-trone.jpg', 0.35, 'Photo'), els: [
          f('t', 'title', 'Titre', 'Le trône est **vide**', 8, 70, 84, 12, { size: 104, font: 'titre', max: '6 mots' }),
          f('x', 'text', 'Ligne en couleur', 'Disponible sur Android', 8, 84, 60, 5, { size: 40, color: 'vive', max: '6 mots' }),
          logo(80, 6, 12, 9)] },
      ],
      contents: [['Le trône est vide', 'Brouillon']],
    },
    vote: {
      fam: 'slides', kind: 'story', name: 'Vote', by: 'toi', used: 3, w: 1080, h: 1920,
      when: 'Une story qui fait voter : l’accroche, puis le sondage.',
      types: [
        { name: 'Accroche', repeat: '1', bg: photo('q-avent-suspects.jpg', 0.4, 'Photo'), els: [
          f('t', 'title', 'Accroche', 'Trois suspects. **Un** menteur.', 8, 62, 84, 14, { size: 92, font: 'titre', anim: 'montee' })] },
        { name: 'Sondage', repeat: '1', bg: color('accent'), els: [
          f('t', 'title', 'Question', 'Ton verdict', 8, 22, 84, 8, { size: 88, font: 'titre', align: 'center', color: 'blanc' }),
          { id: 'st', type: 'sticker', role: 'sticker', x: 18, y: 42, w: 64, h: 22, ph: 'Sondage', stk: { text: 'Qui ment ?', options: ['Le cuisinier', 'La reine', 'Le bouffon'] } }] },
      ],
      contents: [['Story · qui ment ?', 'Brouillon']],
    },
    citation: { fam: 'slides', kind: 'carousel', name: 'Citation', by: 'app', used: 0, w: 1080, h: 1350, when: 'Une phrase forte en grand.', types: [
      { name: 'Citation', repeat: '1 ou plus', bg: color('papier'), els: [f('x', 'text', 'Citation', '« Le coupable est **toujours** dans la pièce. »', 10, 34, 80, 26, { size: 80, font: 'titre', color: 'sombre', align: 'center' })] }] },
    liste: { fam: 'slides', kind: 'carousel', name: 'Liste', by: 'app', used: 0, w: 1080, h: 1350, when: 'Un point par diapositive.', types: [
      { name: 'Point', repeat: '3 à 8', bg: color('sombre'), els: [f('n', 'number', 'Numéro', '1', 8, 14, 30, 16, { size: 180, font: 'titre', color: 'vive' }), f('x', 'text', 'Le point', 'Relis chaque déposition **deux fois**.', 8, 46, 84, 24, { size: 64 })] }] },

    v_enigme: {
      fam: 'video', kind: 'video', name: 'Énigme', by: 'toi', used: 9, pillar: 'Énigme', w: 1080, h: 1920,
      when: 'Une question en accroche, trois ou quatre indices, la réponse en commentaire.',
      montage: [['Scènes', '4 à 6'], ['Durée d’une scène', '3 s environ'], ['Voix off', 'Oui · lit l’accroche et chaque scène'], ['Musique', 'Mystère, douce'], ['Rythme', 'Hook-retention (OpenClaudia)']],
      types: [
        { name: 'Accroche', repeat: '1 · au début', bg: photo('q-avent-temoignages.jpg', 0.15, 'Visuel de la scène 1'), els: [
          f('t', 'title', 'Accroche', 'Qui a *empoisonné* le bal ?', 8, 14, 84, 16, { size: 92, font: 'titre', bg: 'carte', anim: 'machine', max: '70 caractères' }),
          t('h', 'handle', '@quiatueleroi', 8, 90, 50, 3, { size: 34, color: 'encre' })] },
        { name: 'Scène', repeat: 'chaque scène', bg: photo('q-avent-suspects.jpg', 0.15, 'Visuel de la scène'), els: [
          f('x', 'text', 'Texte de la scène', 'Le verre passe de *main en main*', 8, 74, 84, 10, { size: 64, bg: 'bandeau', anim: 'montee', by: 'mot', max: '90 caractères' }),
          t('n', 'number', '2', 84, 6, 8, 5, { size: 48, color: 'vive', font: 'titre', auto: 'Le numéro de la scène' })] },
        { name: 'Écran de fin', repeat: '1 · à la fin', bg: photo('q-trone.jpg', 0.7), els: [
          t('t', 'title', 'Qui a tué le Roi ?', 8, 40, 84, 10, { size: 96, font: 'titre', align: 'center' }),
          t('x', 'text', 'Joue gratuitement · lien dans la bio', 8, 54, 84, 6, { size: 44, align: 'center', color: 'vive' }), logo(40, 22, 20, 12)] },
      ],
      contents: [['Énigme n°12 · Le poison du bal', 'Brouillon'], ['Énigme n°11 · La lettre', 'Publié']],
    },
    v_coulisses: {
      fam: 'video', kind: 'video', name: 'Coulisses', by: 'Iris', used: 3, w: 1080, h: 1920, when: 'Le jeu qui se fabrique, en sous-titres.',
      montage: [['Scènes', '3 à 5'], ['Durée d’une scène', '4 s'], ['Voix off', 'Non'], ['Musique', 'Calme']],
      types: [
        { name: 'Accroche', repeat: '1 · au début', bg: photo('q-jeu.jpg', 0.3, 'Visuel de la scène 1'), els: [f('t', 'title', 'Accroche', 'On dessine *un suspect*', 8, 70, 84, 12, { size: 84, font: 'titre' })] },
        { name: 'Scène', repeat: 'chaque scène', bg: photo('q-avent-dessus.jpg', 0.2, 'Visuel de la scène'), els: [f('x', 'text', 'Sous-titre', 'D’abord la silhouette', 8, 80, 84, 8, { size: 58, align: 'center' })] },
        { name: 'Écran de fin', repeat: '1 · à la fin', bg: color('sombre'), els: [t('t', 'title', 'Qui a tué le Roi ?', 8, 44, 84, 10, { size: 90, font: 'titre', align: 'center' })] },
      ],
      contents: [['Coulisses · les décors', 'Publié']],
    },
    v_sous: { fam: 'video', kind: 'video', name: 'Sous-titres', by: 'app', used: 0, w: 1080, h: 1920, when: 'Le texte en bas, comme des sous-titres.', montage: [['Scènes', '3 à 6']],
      types: [
        { name: 'Accroche', repeat: '1 · au début', bg: photo('q-campagne.jpg', 0.2, 'Visuel'), els: [f('t', 'title', 'Accroche', 'Le texte en *bas*', 8, 78, 84, 10, { size: 70, align: 'center' })] },
        { name: 'Scène', repeat: 'chaque scène', bg: photo('q-trone.jpg', 0.2, 'Visuel'), els: [f('x', 'text', 'Texte', 'Une phrase par scène', 8, 80, 84, 8, { size: 56, align: 'center' })] },
        { name: 'Écran de fin', repeat: '1 · à la fin', bg: color('sombre'), els: [t('t', 'title', 'Qui a tué le Roi ?', 8, 44, 84, 10, { size: 90, font: 'titre', align: 'center' })] },
      ] },
  };

  /** De quel modèle vient chaque contenu de la maquette : le type de chaque diapositive (null : ajoutée à la main),
      et les calques retouchés dans le contenu. */
  ED.USE = {
    carousel: { tpl: 'enigme', types: [0, 1, 1, 1, 2], touched: { 3: ['x'] } },
    image: { tpl: 'affiche', types: [0] },
    story: { tpl: 'vote', types: [0, null, 1] },
    video: { tpl: 'v_enigme' },
  };
})();
