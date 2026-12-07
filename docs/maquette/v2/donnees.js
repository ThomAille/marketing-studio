/* Données de la maquette : tirées des vrais projets (7 décembre 2026), rien n'est envoyé nulle part. */
window.D = (function () {
  const img = (n) => '../img/' + n;

  const projects = {
    qr: { id: 'qr', name: 'Qui a tué le Roi ?', short: 'QR', color: '#8b6cff', line: 'Sorti · vidéos en français', strategy: 5 },
    o: { id: 'o', name: 'Odyssea', short: 'O', color: '#ff8a3d', line: 'En préparation · vidéos en anglais', strategy: 1 },
    ta: { id: 'ta', name: 'Thomas Ailleaume', short: 'TA', color: '#3fb6a8', line: 'Marque perso · posts LinkedIn', strategy: 0 },
  };

  /* Un format, ce qu'on y modifie (l'unité) et sa forme. */
  const formats = {
    video: { label: 'Vidéo', plural: 'Vidéos', unit: 'Scène', units: 'Scènes', icon: 'video', ratio: '9 / 16' },
    carrousel: { label: 'Carrousel', plural: 'Carrousels', unit: 'Diapositive', units: 'Diapositives', icon: 'carousel', ratio: '4 / 5' },
    story: { label: 'Story', plural: 'Stories', unit: 'Écran', units: 'Écrans', icon: 'story', ratio: '9 / 16' },
    image: { label: 'Image', plural: 'Images', unit: 'Image', units: 'Image', icon: 'image', ratio: '1 / 1' },
    texte: { label: 'Post texte', plural: 'Posts texte', unit: 'Texte', units: 'Texte', icon: 'text' },
  };

  /* Les cinq étapes, les mêmes pour tous les formats et tous les projets. */
  const steps = [
    { id: 'idee', label: 'Idées', one: 'Idée', help: 'La réserve d’idées de la stratégie : choisis-en une, Claude l’écrit.' },
    { id: 'brouillon', label: 'Brouillons', one: 'Brouillon', help: 'Claude ou toi êtes en train de l’écrire.' },
    { id: 'valider', label: 'À valider', one: 'À valider', help: 'Prêt pour ton coup d’œil : rien ne part sans ton clic.' },
    { id: 'programme', label: 'Programmés', one: 'Programmé', help: 'Validé, avec sa date. ⚡ part tout seul, 📱 se publie depuis ton téléphone.' },
    { id: 'publie', label: 'Publiés', one: 'Publié', help: 'Parti, avec ses premières vues.' },
  ];

  const nets = { tt: 'TikTok', ig: 'Instagram', yt: 'YouTube', li: 'LinkedIn' };

  const contents = [
    { id: 'pov', p: 'qr', f: 'video', step: 'brouillon', title: 'POV : tu accuses celui qui a la tête du coupable', nets: ['tt', 'ig', 'yt'], meta: '3 scènes · v1 du 6 déc.', img: img('q-jeu.jpg') },
    { id: 'chateau', p: 'qr', f: 'image', step: 'brouillon', title: 'Le château en décembre', nets: ['ig'], meta: '1 image · pas encore de légende', img: img('q-campagne.jpg') },
    { id: 'cadeaux', p: 'qr', f: 'carrousel', step: 'valider', title: 'Qui a volé les cadeaux du roi ?', nets: ['ig'], meta: '8 diapositives', when: 'mar. 8 · 12:00', how: 'main', img: img('q-avent-dessus.jpg') },
    { id: 'vote', p: 'qr', f: 'story', step: 'valider', title: 'Ce soir, l’énigme n°8 : à toi de voter', nets: ['ig'], meta: '3 écrans · sondage sur l’écran 3', when: 'mar. 8 · 17:00', how: 'main', img: img('q-avent-temoignages.jpg') },
    { id: 'e8', p: 'qr', f: 'video', step: 'programme', title: 'Les cadeaux ont disparu. Un de ces 3 suspects ment.', nets: ['tt', 'ig', 'yt'], when: 'mar. 8 · 18:00', how: 'auto', img: img('q-avent-suspects.jpg') },
    { id: 'e9', p: 'qr', f: 'video', step: 'programme', title: 'Plus un seul cadeau sous le sapin. Qui ment ?', nets: ['tt', 'ig', 'yt'], when: 'mer. 9 · 18:00', how: 'auto', img: img('q-avent-temoignages.jpg') },
    { id: 'e10', p: 'qr', f: 'video', step: 'programme', title: '3 suspects, 3 témoignages… et un seul mensonge.', nets: ['tt', 'ig', 'yt'], when: 'jeu. 10 · 18:00', how: 'auto', img: img('q-avent-dessus.jpg') },
    { id: 'e11', p: 'qr', f: 'video', step: 'programme', title: 'Quelqu’un a vidé le pied du sapin. Tu le trouves ?', nets: ['tt', 'ig', 'yt'], when: 'ven. 11 · 18:00', how: 'auto', img: img('q-avent-solution.jpg') },
    { id: 'nov', p: 'qr', f: 'video', step: 'programme', title: 'Le château en novembre… et en décembre.', nets: ['tt', 'ig', 'yt'], when: 'sam. 12 · 12:00', how: 'auto', img: img('q-campagne.jpg') },
    { id: 'e7', p: 'qr', f: 'video', step: 'publie', title: 'Énigme n°7 : tu trouves le voleur ?', nets: ['tt', 'ig', 'yt'], when: 'lun. 7 · 18:00', views: '4 vues', img: img('q-avent-solution.jpg') },
    { id: 'e6', p: 'qr', f: 'video', step: 'publie', title: 'Énigme n°6 : le témoin à la cape', nets: ['tt', 'ig', 'yt'], when: 'dim. 6 · 18:00', views: '212 vues', img: img('q-avent-suspects.jpg') },
    { id: 'e5', p: 'qr', f: 'video', step: 'publie', title: 'Le château grandit : 4 suspects, un seul voleur.', nets: ['tt', 'ig', 'yt'], when: 'sam. 5 · 12:00', views: '388 vues', img: img('q-avent-dessus.jpg') },
    { id: 'marketing', p: 'ta', f: 'texte', step: 'valider', title: 'J’ai codé l’outil qui fait mon marketing', nets: ['li'], when: 'mar. 8 · 08:00', how: 'auto', excerpt: 'Je n’aime pas le marketing. Alors j’ai passé un week-end à coder l’outil qui le fait à ma place.' },
    { id: 'reglages', p: 'ta', f: 'texte', step: 'valider', title: '5 réglages avant d’accuser le modèle', nets: ['li'], when: 'mer. 9 · 08:00', how: 'auto', excerpt: 'Votre agent de code refait les mêmes erreurs ? Avant de changer de modèle, regardez ce que vous lui donnez à lire.' },
    { id: 'idee-ia', p: 'ta', f: 'texte', step: 'valider', title: 'La meilleure idée de mon jeu ne vient pas d’une IA', nets: ['li'], when: 'jeu. 10 · 08:00', how: 'auto', excerpt: 'La meilleure idée de mon jeu ne vient ni de moi, ni d’une IA.' },
    { id: 'desktop', p: 'ta', f: 'texte', step: 'programme', title: 'Une IA généraliste ne connaît ni votre métier, ni vos outils', nets: ['li'], when: 'ven. 11 · 08:00', how: 'auto', excerpt: 'Une IA généraliste ne connaît ni votre métier, ni vos outils.' },
    { id: 'wiki', p: 'ta', f: 'texte', step: 'publie', title: 'Le wiki que mon LLM écrit pour lui-même', nets: ['li'], when: 'jeu. 3 · 08:00', views: '1 240 vues', excerpt: 'Mon agent oubliait tout entre deux sessions.' },
  ];

  const ideas = [
    { p: 'qr', f: 'video', net: 'TikTok', pillar: 'Apprendre à démasquer', kept: true, title: '« J’ai vu » ou « J’ai entendu » : la différence qui démasque un menteur' },
    { p: 'qr', f: 'video', net: 'TikTok', pillar: 'Défis du détective', kept: true, title: 'POV : il te reste un seul cœur, et tu hésites entre deux témoignages' },
    { p: 'qr', f: 'carrousel', net: 'Instagram', pillar: 'Apprendre à démasquer', kept: true, title: 'Les portes trahissent le fuyard : par laquelle il a pu passer' },
    { p: 'qr', f: 'video', net: 'TikTok', pillar: 'Histoire du jeu', kept: false, title: 'Apple a refusé mon jeu deux fois : le testeur ne trouvait pas l’achat « Sans pub »' },
    { p: 'qr', f: 'story', net: 'Instagram', pillar: 'Énigmes', kept: false, title: 'Sondage du soir : un témoin a vu passer quelqu’un avec une cape. Qui ment ?' },
    { p: 'qr', f: 'video', net: 'TikTok', pillar: 'Histoire du jeu', kept: false, title: 'Pourquoi les noms sont en couleur : l’idée de ma fille de 5 ans' },
    { p: 'ta', f: 'texte', net: 'LinkedIn', pillar: 'Coulisses', kept: true, title: 'Ce que mon CLAUDE.md ne dit plus depuis que je l’ai raccourci' },
    { p: 'ta', f: 'carrousel', net: 'LinkedIn', pillar: 'Méthode', kept: false, title: 'Mon agent de code en 6 diapositives : ce qu’il lit avant d’écrire' },
  ];

  /* Ce qui attend un clic aujourd'hui, ailleurs que dans « À valider ». */
  const byHand = [
    { p: 'qr', f: 'video', title: 'Énigme n°7 : tu trouves le voleur ?', when: 'aujourd’hui · 18:00', what: 'Le brouillon arrive dans ta boîte de réception TikTok à 18:00 : publie-le depuis ton téléphone.', img: img('q-avent-solution.jpg') },
  ];
  const toFix = [
    { icon: 'music', title: 'Vidéos muettes', text: 'Dépose 3 à 5 musiques libres de droits (mp3) dans le dossier : les vidéos en prendront une au hasard.', cta: 'Ouvrir le dossier' },
    { icon: 'link', p: 'o', title: 'Odyssea ne publie nulle part', text: 'Aucun compte relié pour TikTok, Instagram et YouTube : ses vidéos restent dans la file.', cta: 'Relier les comptes' },
    { icon: 'alert', title: 'Le passage quotidien lance une autre version de l’app', text: 'Celle qui tourne à 09:00 n’est pas celle-ci : tes derniers réglages n’y sont pas.', cta: 'Utiliser celle-ci' },
  ];

  return { img, projects, formats, steps, nets, contents, ideas, byHand, toFix };
})();
