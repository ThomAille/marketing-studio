/* Données d’exemple de la maquette : lundi 14 décembre 2026, 10 h 20. Rien n’est lu ni écrit ailleurs. */
window.D = (() => {
  const img = name => `../img/${name}`;
  const NOW = '2026-12-14T10:20';

  const netName = { ig: 'Instagram', tt: 'TikTok', yt: 'YouTube', li: 'LinkedIn' };
  const netAbbr = { ig: 'IG', tt: 'TT', yt: 'YT', li: 'in' };
  // Quatre façons de publier, les mêmes mots partout.
  const modes = {
    auto:   { label: 'Iris publie seule', short: 'part seule', who: 'iris', icon: 'bolt', help: 'À l’heure prévue, sans rien te demander.' },
    review: { label: 'Iris publie après ton accord', short: 'après ton accord', who: 'iris', icon: 'eye', help: 'Tu valides une fois, puis elle part seule à l’heure.' },
    draft:  { label: 'Iris prépare, tu finis dans l’app', short: 'à finir dans l’app', who: 'you', icon: 'hand', help: 'Le brouillon arrive dans l’app du réseau. Tu choisis le son et tu publies.' },
    hand:   { label: 'Tu postes toi-même', short: 'à poster toi-même', who: 'you', icon: 'hand', help: 'Iris prépare texte et images. Tu copies, tu colles, tu publies.' },
  };
  const formats = {
    video: { label: 'Vidéo', icon: 'video' }, carousel: { label: 'Carrousel', icon: 'carousel' },
    image: { label: 'Image', icon: 'image' }, story: { label: 'Story', icon: 'story' },
    text: { label: 'Post texte', icon: 'text' }, comment: { label: 'Réponse', icon: 'comment' },
  };

  const projects = [
    { id: 'qr', name: 'Qui a tué le Roi ?', short: 'Le Roi', initials: 'QR', color: '#8b6cff', icon: img('q-icone.jpg'), cover: img('q-trone.jpg'),
      kind: 'Jeu sorti · iOS et Android', lang: 'Posts en français',
      nets: [{ n: 'ig', mode: 'auto', acc: '@quiatueleroi' }, { n: 'tt', mode: 'draft', acc: '@quiatueleroi' }, { n: 'yt', mode: 'auto', acc: 'Qui a tué le Roi ?' }],
      rhythm: 'Tous les jours à 18:00 jusqu’au 25 décembre',
      mood: 'Les énigmes de l’Avent marchent : 212 abonnés de plus depuis le 1er décembre. Je continue jusqu’au 25.',
      sources: ['Dossier du jeu', 'Fiche App Store', 'Fiche Google Play', 'Médiathèque · 8 images', 'Fiche produit'] },
    { id: 'od', name: 'Odyssea', short: 'Odyssea', initials: 'OD', color: '#ff8a3d', icon: img('o-icon.png'), cover: img('o-vorn.jpg'),
      kind: 'Jeu en développement · bêta fermée', lang: 'Posts en anglais',
      nets: [{ n: 'ig', mode: 'hand', acc: '@ailleaumelabs' }, { n: 'yt', mode: 'auto', acc: 'Ailleaume Labs' }],
      rhythm: 'Mercredi et samedi',
      mood: 'Il me manque ton objectif pour la prochaine version. Trois questions et je peux viser juste.',
      sources: ['Dossier odyssea-rust', 'Notes de version', 'Médiathèque · vide'] },
    { id: 'ta', name: 'Thomas Ailleaume', short: 'Thomas', initials: 'TA', color: '#3fb6a8', icon: null, cover: null,
      kind: 'Marque perso · LinkedIn', lang: 'Posts en français',
      nets: [{ n: 'li', mode: 'review', acc: 'Thomas Ailleaume' }],
      rhythm: 'Mardi et jeudi à 08:00',
      mood: 'Tes posts « chiffres bruts » font trois fois plus de commentaires que les autres.',
      sources: ['Anciens posts LinkedIn', 'Notes du studio'] },
  ];

  const posts = [
    // Publiés
    { id: 'e11', p: 'qr', title: 'Énigme n°11 · Le verre renversé', f: 'video', nets: ['ig', 'tt', 'yt'], at: '2026-12-11T18:00', stage: 'published', media: ['q-avent-dessus.jpg'], echo: { views: 2480, likes: 311, comments: 47 } },
    { id: 'e12', p: 'qr', title: 'Énigme n°12 · Le cachet de cire', f: 'video', nets: ['ig', 'tt', 'yt'], at: '2026-12-12T18:00', stage: 'published', media: ['q-avent-suspects.jpg'], echo: { views: 3120, likes: 402, comments: 58 } },
    { id: 'e13', p: 'qr', title: 'Énigme n°13 · L’alibi du chambellan', f: 'video', nets: ['ig', 'tt', 'yt'], at: '2026-12-13T18:00', stage: 'published', media: ['q-avent-solution.jpg'], echo: { views: 2340, likes: 288, comments: 41 } },
    { id: 'ovorn', p: 'od', title: 'The Vorn don’t negotiate', f: 'image', nets: ['ig'], at: '2026-12-12T18:30', stage: 'published', media: ['o-vorn.jpg'], echo: { views: 860, likes: 94, comments: 12 } },
    { id: 't1', p: 'ta', title: 'Ce que trois semaines de posts automatisés m’ont appris', f: 'text', nets: ['li'], at: '2026-12-10T08:00', stage: 'published', echo: { views: 4210, likes: 87, comments: 31 } },
    // Cette semaine
    { id: 'e14', p: 'qr', title: 'Énigme n°14 · Le témoin qui mentait', f: 'video', nets: ['ig', 'tt', 'yt'], at: '2026-12-14T18:00', stage: 'ready', media: ['q-avent-temoignages.jpg'],
      caption: 'Trois témoins, une seule vérité. Lequel ment ? Réponds en commentaire avant demain 18 h 🗝️', song: 'Nocturne pour clavecin · ACE-Step' },
    { id: 'e15', p: 'qr', title: 'Énigme n°15 · La clé du donjon', f: 'video', nets: ['ig', 'tt', 'yt'], at: '2026-12-15T18:00', stage: 'ready', media: ['q-jeu.jpg'] },
    { id: 'e16', p: 'qr', title: 'Énigme n°16 · Le poison du banquet', f: 'video', nets: ['ig', 'tt', 'yt'], at: '2026-12-16T18:00', stage: 'writing', media: ['q-campagne.jpg'] },
    { id: 'e17', p: 'qr', title: 'Énigme n°17 · La lettre déchirée', f: 'video', nets: ['ig', 'tt', 'yt'], at: '2026-12-17T18:00', stage: 'writing' },
    { id: 'e18', p: 'qr', title: 'Énigme n°18 · La chapelle fermée', f: 'video', nets: ['ig', 'tt', 'yt'], at: '2026-12-18T18:00', stage: 'writing' },
    { id: 'qstory', p: 'qr', title: 'Sondage : qui est coupable ?', f: 'story', nets: ['ig'], at: '2026-12-19T12:00', stage: 'ready', media: ['q-avent-suspects.jpg'] },
    { id: 'ocar', p: 'od', title: 'Three peoples, three ways to lie', f: 'carousel', nets: ['ig'], at: '2026-12-16T12:30', stage: 'review',
      media: ['o-elarans.jpg', 'o-mareth.jpg', 'o-vorn.jpg'],
      slides: ['Three peoples. Three ways to lie.', 'The Elarans lie with maps.', 'The Mareth lie with silence.', 'The Vorn don’t lie. That’s the trap.'],
      caption: 'Every civilisation in Odyssea has its own way of bending the truth. Which one would you trust first? 👇',
      note: 'J’ai mis les Vorn en dernier : ce sont eux que les bêta-testeurs citent le plus.' },
    { id: 'oteaser', p: 'od', title: 'Next version · first look', f: 'video', nets: ['yt'], at: '2026-12-17T18:00', stage: 'ready', media: ['o-mareth.jpg'] },
    { id: 'omareth', p: 'od', title: 'Meet the Mareth', f: 'image', nets: ['ig'], at: '2026-12-19T18:30', stage: 'ready', media: ['o-mareth.jpg'] },
    { id: 't2', p: 'ta', title: 'J’ai arrêté d’écrire mes posts à la main. Les chiffres bruts.', f: 'text', nets: ['li'], at: '2026-12-15T08:00', stage: 'review',
      body: 'J’ai arrêté d’écrire mes posts à la main il y a trois semaines.\n\nLes chiffres bruts, sans filtre :\n→ 21 posts publiés, 0 écrit par moi\n→ 6 minutes par jour à valider\n→ 3 posts ratés, que j’ai laissés partir quand même\n\nCe qui m’a surpris : les posts les plus commentés sont ceux où je donne les vrais chiffres.\n\nEt vous, vous écrivez encore les vôtres ?',
      note: 'L’accroche tient en 2 lignes : LinkedIn la montre en entier avant « voir plus ».' },
    { id: 't3', p: 'ta', title: 'Un outil que personne ne m’a demandé', f: 'text', nets: ['li'], at: '2026-12-17T08:00', stage: 'writing' },
    // Idées
    { id: 'i1', p: 'qr', title: 'Énigme n°19 · Le portrait retourné', f: 'video', stage: 'idea', why: 'Suite de la série de l’Avent' },
    { id: 'i2', p: 'qr', title: 'Les 5 indices que personne ne voit', f: 'carousel', stage: 'idea', why: 'Les carrousels d’indices sont enregistrés 2 fois plus' },
    { id: 'i3', p: 'qr', title: 'Coulisses : dessiner un suspect', f: 'image', stage: 'idea', why: 'Pilier « Coulisses », rien depuis 9 jours' },
    { id: 'i4', p: 'od', title: 'A day in the Elaran archives', f: 'carousel', stage: 'idea', why: 'Pilier « Univers »' },
    { id: 'i5', p: 'od', title: 'Beta tester of the week', f: 'image', stage: 'idea', why: 'Invitation discrète à la bêta' },
    { id: 'i6', p: 'ta', title: 'Le coût réel d’un outil fait maison', f: 'text', stage: 'idea', why: 'Format « chiffres bruts »' },
  ];

  const comment = { id: 'c1', p: 'qr', f: 'comment', who: '@lea.mtp', on: 'Énigme n°13', at: '2026-12-14T09:42', text: 'Ça sort quand sur Android ?? 😭',
    reply: 'Il est sorti le 4 décembre ! Le lien Google Play est dans la bio 🗝️' };

  // Ce qui t’attend aujourd’hui, dans l’ordre du tri.
  const tour = [
    { kind: 'review', post: 't2', verb: 'Valider', due: 'avant demain 08:00' },
    { kind: 'review', post: 'ocar', verb: 'Valider', due: 'pour mercredi 12:30' },
    { kind: 'comment', comment: 'c1', verb: 'Relire ma réponse', due: 'aujourd’hui' },
    { kind: 'finish', post: 'e14', net: 'tt', verb: 'Finir dans TikTok', due: 'à 18:00' },
  ];

  const day = [
    { at: '07:00', who: 'done', label: 'Journée prête', sub: 'matin' },
    { at: '09:42', who: 'iris', label: '37 réponses', sub: 'envoyées' },
    { at: '18:00', who: 'iris', label: 'Énigme n°14', sub: 'Instagram · YouTube' },
    { at: '18:00', who: 'you', label: 'TikTok', sub: 'à finir', low: true },
    { at: '21:00', who: 'iris', label: 'Commentaires', sub: 'je relis' },
  ];

  // Vues par jour (Qui a tué le Roi ?, tous réseaux), du 1er au 14 décembre. Chiffres d’exemple.
  const daily = [1210, 1380, 1290, 1640, 1720, 1980, 2210, 2050, 2390, 2610, 2480, 3120, 2340, 2690];

  // Chaque énigme sur chaque réseau. Chiffres d’exemple, générés de façon stable.
  const stars = [];
  let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let n = 1; n <= 13; n++) {
    for (const [net, base, step, talk] of [['tt', 520, 185, 26], ['ig', 780, 120, 34], ['yt', 300, 62, 9]]) {
      const views = Math.round(base + n * step * (.7 + rnd() * .6) + (rnd() - .5) * 260);
      stars.push({ n, net, day: n, views, comments: Math.round(talk * (.5 + rnd()) + n * talk / 18), title: `Énigme n°${n}` });
    }
  }

  const media = [
    ['q-trone.jpg', 'La salle du trône', 'Couronne au sol, lumière froide, trône vide', 'Captures', 3],
    ['q-avent-suspects.jpg', 'Les quatre suspects', 'Quatre portraits en médaillon, fond bordeaux', 'Personnages', 4],
    ['q-avent-temoignages.jpg', 'Les témoignages', 'Trois bulles de dialogue sur parchemin', 'Captures', 1],
    ['q-campagne.jpg', 'La campagne', 'Carte du royaume, routes et villages', 'Captures', 2],
    ['q-avent-dessus.jpg', 'Vue de dessus', 'Table du banquet vue d’en haut, verres renversés', 'Captures', 1],
    ['q-jeu.jpg', 'Le château', 'Écran de jeu, donjon et cour intérieure', 'Captures', 2],
    ['q-avent-solution.jpg', 'La solution', 'Le coupable démasqué, cadre doré', 'Personnages', 1],
    ['q-icone.jpg', 'Icône du jeu', 'Couronne sur fond violet', 'Marque', 0],
  ].map(([file, name, seen, folder, used]) => ({ src: img(file), name, seen, folder, used }));

  const conversations = [
    { id: 'c-enigmes', p: 'qr', title: 'Énigmes 16 à 18', when: 'à l’instant', live: true },
    { id: 'c-android', p: 'qr', title: 'Annonce de la version Android', when: '4 déc.' },
    { id: 'c-bilan', p: 'qr', title: 'Pourquoi YouTube décroche', when: '2 déc.' },
    { id: 'c-car', p: 'od', title: 'Carrousel des trois peuples', when: 'hier' },
    { id: 'c-li', p: 'ta', title: 'Post chiffres bruts', when: 'hier' },
    { id: 'c-studio', p: null, title: 'Que publier pendant les fêtes ?', when: '11 déc.' },
  ];

  return { NOW, netName, netAbbr, modes, formats, projects, posts, comment, tour, day, daily, stars, media, conversations, img };
})();
