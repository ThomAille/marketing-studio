/*
 * Données de la maquette Identité : trois projets qui publient des choses différentes (carrousels
 * Instagram, posts LinkedIn, vidéos), avec leurs vraies couleurs, polices et leur ton. Rien n'est enregistré.
 */
(function () {
  const img = (n) => '../img/' + n;
  const M = window.MEDIA;
  const vis = (pal, kind) => M.visuals.find((v) => v.pal === pal && v.kind === kind);
  const med = (v) => (v ? M.src(v) : null);

  /** Une palette proposée d'après une image de la médiathèque du livre. */
  const lum = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  };
  const fromBook = (pal) => {
    const c = M.palettes[pal];
    // L'encre et le fond sombre : la couleur la plus foncée de la couverture, pour que le texte reste lisible.
    const dark = [c.title, c.near, c.mid, ...c.sky, ...c.trees].filter((x) => /^#[0-9a-f]{6}$/i.test(x)).sort((a, b) => lum(a) - lum(b))[0];
    return { vive: c.trees[0], accent: c.hero, encre: dark, papier: '#fff8ea', sombre: dark };
  };

  const projects = {
    eh: {
      id: 'eh', name: 'Écrivons une histoire', short: 'EH', color: '#F07AA8', line: 'Activité · Instagram en français',
      formats: ['carrousel', 'image', 'story'],
      brand: { vive: '#D0643C', accent: '#FFC577', encre: '#376B58', papier: '#E8F9F7', sombre: '#1F3D34', titre: 'Caveat', texte: 'Montserrat' },
      fonts: ['Caveat', 'Montserrat', 'Fredoka', 'Geist'],
      logo: { src: img('eh-logo.png'), wide: true }, where: ['fin', 'coin'], handle: '@ecrivonsunehistoire',
      refs: [med(vis('lou', 'couverture')), med(vis('noel', 'couverture')), med(vis('pim', 'double')), med(vis('lou', 'photo'))].filter(Boolean),
      style: 'Illustrations jeunesse aux couleurs chaudes, et photos des livres en situation : sur un plaid, dans des petites mains, lumière douce du soir.',
      avoid: 'Fonds blancs de catalogue, visages d’enfants reconnaissables, rendu « IA » trop lisse.',
      ton: { tu: false, emojis: 1, words: ['histoire du soir', 'lire ensemble', 'imaginaire'], avoid: ['enfant sage', 'écrans'], tags: '#ecrivonsunehistoire #litteraturejeunesse', from: 'Proposé par Claude d’après le Positionnement' },
      say: {
        vous: 'Ce soir, on lit quoi ? 📚 Trois albums pour parler des émotions avec vos petits, à lire ensemble avant d’éteindre la lumière.',
        tu: 'Ce soir, on lit quoi ? 📚 Trois albums pour parler des émotions avec ton petit, à lire ensemble avant d’éteindre la lumière.',
      },
      slides: { kicker: 'Lecture du soir', title: '3 albums pour parler des émotions', n: '1', t2: 'Nommer ce qu’on ressent', p2: 'Lou a peur du noir : on en parle ensemble, page après page.', story: 'Ce soir, quelle histoire ?', poll: ['Lou et la forêt', 'Le voyage de Pim'], card: 'Nouveau : *Noël à la ferme*' },
      cover: med(vis('lou', 'couverture')), photo: med(vis('noel', 'photo')) || med(vis('lou', 'photo')),
      books: M.folders.filter((f) => M.palettes[f.id]).map((f) => ({ id: f.id, name: f.name, cover: med(vis(f.id, 'couverture')), colors: fromBook(f.id), on: f.id !== 'phare' })),
      extract: [
        { label: 'Le logo', src: img('eh-logo.png'), palette: { vive: '#E9A23B', accent: '#95AEC2', encre: '#363636', papier: '#FFF8EC', sombre: '#2B2B33' } },
        ...['lou', 'noel', 'pim'].map((pal) => ({ label: M.folders.find((f) => f.id === pal)?.name ?? pal, src: med(vis(pal, 'couverture')), palette: fromBook(pal) })),
      ],
    },
    ta: {
      id: 'ta', name: 'Thomas Ailleaume', short: 'TA', color: '#3fb6a8', line: 'Marque perso · LinkedIn',
      formats: ['texte', 'carrousel'],
      brand: { vive: '#3fb6a8', accent: '#3fb6a8', encre: '#1d1b24', papier: '#f6f3ec', sombre: '#1d1b24', titre: 'Fredoka', texte: 'Fredoka' },
      fonts: ['Fredoka', 'Geist', 'Montserrat'],
      logo: null, where: ['fin'], handle: 'Thomas Ailleaume',
      refs: [],
      style: 'Captures d’écran réelles de mes outils et schémas simples, comme tracés au tableau.',
      avoid: 'Images génériques d’IA : robots, cerveaux lumineux, mains qui tapent sur un clavier.',
      ton: { tu: false, emojis: 0, words: ['chiffres réels', 'ce que j’ai appris', 'concret'], avoid: ['révolutionnaire', 'game changer', '🚀'], tags: '', from: 'Repris du champ « ton » du projet' },
      say: {
        vous: 'Votre agent de code refait les mêmes erreurs ?\nAvant de changer de modèle, regardez ce que vous lui donnez à lire.\n\nJ’ai compté : 14 règles dans mon CLAUDE.md. 9 ne servaient à rien.',
        tu: 'Ton agent de code refait les mêmes erreurs ?\nAvant de changer de modèle, regarde ce que tu lui donnes à lire.\n\nJ’ai compté : 14 règles dans mon CLAUDE.md. 9 ne servaient à rien.',
      },
      slides: { kicker: 'Méthode', title: 'Mon agent de code en 6 diapositives', n: '2', t2: 'Ce qu’il lit avant d’écrire', p2: 'Un fichier court, des règles qu’on peut vérifier, rien de plus.' },
      extract: [],
    },
    qr: {
      id: 'qr', name: 'Qui a tué le Roi ?', short: 'QR', color: '#8b6cff', line: 'Sorti · vidéos en français',
      formats: ['video', 'carrousel', 'image', 'story'],
      brand: { vive: '#e3a83a', accent: '#b3122e', encre: '#2b1745', papier: '#f8ebc8', sombre: '#0c0620', titre: 'New Rocker', texte: 'Fredoka' },
      fonts: ['New Rocker', 'Fredoka', 'Caveat', 'Geist'],
      logo: { src: img('q-icone.jpg') }, where: ['fin', 'video'], handle: '@quiatueleroi',
      refs: ['q-jeu.jpg', 'q-campagne.jpg', 'q-avent-suspects.jpg', 'q-avent-dessus.jpg'].map(img),
      style: 'Captures du jeu : décor médiéval de dessin animé, personnages ronds et expressifs, couleurs chaudes du château.',
      avoid: 'Personnages inventés hors du jeu, photos réalistes, ambiance sombre ou gore.',
      ton: { tu: true, emojis: 1, words: ['suspect', 'témoin', 'qui ment ?'], avoid: ['fausse promesse', 'chiffre inventé'], tags: '#quiatueleroi #enigme', from: 'Repris du champ « ton » du projet' },
      say: {
        tu: 'Les cadeaux du roi ont disparu 🎁 Un des 3 suspects ment. Lis bien les témoignages… tu le trouves ?',
        vous: 'Les cadeaux du roi ont disparu 🎁 Un des 3 suspects ment. Lisez bien les témoignages… vous le trouvez ?',
      },
      slides: { kicker: 'Énigme n°8', title: 'Qui a volé les cadeaux du roi ?', n: '3', t2: 'Le témoin à la cape', p2: '« Je l’ai vu passer par la porte nord. » Vrai ou faux ?', story: 'Ce soir, à toi de voter', poll: ['Le bouffon', 'La reine'], card: 'Un seul ment : *lequel* ?', hook: 'Les cadeaux ont *disparu*. Qui ment ?' },
      cover: img('q-avent-dessus.jpg'), photo: img('q-campagne.jpg'), hookImg: img('q-jeu.jpg'),
      video: { cards: 'light', endBg: img('q-trone.jpg'), endTitle: 'Qui a tué le Roi ?', endLines: ['Gratuit sur iPhone et Android', 'App Store · Google Play'], voice: 'Pas de voix off', music: 'Pas encore de musique' },
      extract: [
        { label: 'L’icône', src: img('q-icone.jpg'), palette: { vive: '#e3a83a', accent: '#b3122e', encre: '#2b1745', papier: '#f8ebc8', sombre: '#0c0620' } },
        { label: 'Le château', src: img('q-campagne.jpg'), palette: { vive: '#f2b544', accent: '#4f8a3c', encre: '#2e2337', papier: '#fbf1d8', sombre: '#1d1830' } },
      ],
    },
  };

  const FORMATS = { video: 'Vidéos', carrousel: 'Carrousels', image: 'Images', story: 'Stories', texte: 'Posts texte' };
  window.ID = { img, projects, FORMATS };
})();
