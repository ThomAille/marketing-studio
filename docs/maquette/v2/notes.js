/* « Ce qui change ici » et le lexique : la passe de cohérence, écran par écran. */
const N = (function () {
  const T = {
    aujourdhui: {
      titre: 'Aujourd’hui : un seul endroit pour ce qui attend ton clic',
      avant: 'Avant : « À valider » (posts texte, stories, carrousels, sans les vidéos), plus les bandeaux du Planning et la carte « Pilote automatique ».',
      points: [
        'Nouvel accueil de l’app. Il remplace « À valider » et reprend les bandeaux du Planning.',
        'À valider : tous les formats et tous les projets, avec leur aperçu et la façon dont ils partiront (⚡ tout seul ou 📱 à la main).',
        'À publier depuis ton téléphone : ce qui doit partir à la main aujourd’hui (brouillons TikTok, stories avec sticker, carrousels Instagram).',
        'À régler : musique manquante, compte pas relié, autre version de l’app. Ces bandeaux étaient en haut du Planning.',
        'Les trois mêmes actions sur chaque carte : Valider, Ouvrir, Écarter. « Retoucher », « Ouvrir dans l’atelier » et « Demander une autre version » se font dans l’éditeur.',
        'Plus de boutons « Brouillon pour <projet> » : on crée depuis Contenus › Créer un contenu.',
      ],
    },
    planning: {
      titre: 'Planning : les mêmes statuts que partout',
      avant: 'Avant : Prévu, Programmé, À publier à la main, Publié, Échec, deux bandeaux en haut et la carte « Pilote automatique » dans la colonne.',
      points: [
        '« Prévu » et « Programmé » ne font plus qu’un : Programmé. Le détail « déjà envoyé à YouTube » reste dans l’éditeur.',
        '« À publier à la main » n’est plus un statut mais une façon de partir : l’icône 📱 sur un contenu programmé.',
        'Les bandeaux vont dans Aujourd’hui › À régler.',
        'La carte « Pilote automatique » disparaît : la pastille « Automatique » en haut à droite l’ouvre (Lancer, Journal, Réglages).',
        'Un clic sur un contenu ouvre l’éditeur, comme partout.',
      ],
    },
    claude: {
      titre: 'Claude : un seul nom pour celui qui écrit',
      avant: 'Avant : « Assistant » dans le rail, « l’assistant » dans les champs, « Claude » dans les textes, « OpenClaudia » sur les boutons.',
      points: [
        'Celui qui écrit s’appelle Claude, partout : « Demande à Claude… », « Mettre à jour avec Claude », « Construire avec Claude ».',
        'OpenClaudia reste le nom des méthodes, écrit en petit là où une méthode sert (« méthode OpenClaudia : content-strategy »).',
        'Les commandes toujours autorisées quittent la colonne de gauche : elles vont dans Réglages › Claude.',
      ],
    },
    reglages: {
      titre: 'Réglages : chaque chose à un seul endroit',
      avant: 'Avant : on reliait ou déconnectait un compte dans Réglages › Réseaux et comptes et aussi dans les réglages de chaque projet.',
      points: [
        'Comptes et réseaux : le seul endroit où l’on relie un compte, avec la liste des projets qui l’utilisent.',
        'Nouvelle section Claude : modèle, ce que Claude peut modifier sans demander, commandes autorisées.',
        'Commentaires et Automatisation ne changent pas.',
      ],
    },
    vue: {
      titre: 'Vue d’ensemble : ce qui attend, puis l’état du projet',
      avant: 'Avant : description, 4 chiffres, sources, carte Publication, langues, et un bloc « Méthodes OpenClaudia 0/5 » qui doublait le menu.',
      points: [
        'En haut : ce qui attend ton clic pour ce projet, avec un lien direct vers l’éditeur.',
        'Le bloc des méthodes devient un chiffre : Stratégie 4 / 5, qui mène à l’onglet à construire.',
        'Sources, langues et publication restent, en plus court.',
      ],
    },
    contenus: {
      titre: 'Contenus : le chemin d’un contenu, de l’idée à la publication',
      avant: 'Avant : « Atelier » (vidéos en cours, posts et carrousels, réserve) et « Calendrier et idées » (la réserve d’idées), deux pages séparées, rangées autrement pour un jeu et pour ta marque perso.',
      points: [
        'Atelier et Calendrier et idées deviennent une seule page, en 5 colonnes : Idées → Brouillons → À valider → Programmés → Publiés.',
        'Les mêmes étapes pour les 5 formats et tous les projets. Avant, selon l’écran : Dans la réserve, Dans le calendrier, Prévu, Brouillon, Retenue…',
        '« Réserve » ne veut plus dire deux choses : les idées sont dans Idées ; les vidéos prêtes sans date sont la « file d’attente » des Programmés.',
        'Un filtre par format remplace les sections « Vidéos en cours » / « Posts, carrousels, images et stories ».',
        'Chaque carte dit comment elle partira : ⚡ tout seul, 📱 à la main.',
        'Une idée se transforme d’un clic : « Créer », et Claude écrit une première version.',
      ],
    },
    creer: {
      titre: 'Créer un contenu : presque inchangé',
      avant: 'Avant : on y arrivait depuis l’Atelier ; les idées de la stratégie y étaient listées en entier.',
      points: [
        'On y arrive depuis Contenus (bouton en haut à droite).',
        'Les 5 formats sont toujours visibles, « conseillé » vient de la stratégie.',
        '« Ou pars d’une idée » montre les idées retenues ; la liste complète est la colonne Idées.',
      ],
    },
    editeur: {
      titre: 'Un seul éditeur pour les 5 formats',
      avant: 'Avant : vidéo « Scènes / Légende / Médiathèque », carrousel et image « Diapositive / Post / Images », story « Écran / Post / Images », post texte un panneau unique. Des barres du haut différentes, et « Ajouter au prochain créneau » ici, « Valider » là.',
      points: [
        'Même coque partout : conversation avec Claude à gauche, aperçu au centre, panneau à droite.',
        'Trois onglets, dans le même ordre : [ce que tu modifies] · Publication · Médiathèque. Le premier porte le nom de ce que tu modifies : Scènes, Diapositives, Écrans, Image ou Texte.',
        'Publication regroupe partout : où, quand, la légende, le pilier, comment il part, et les vérifications avant publication.',
        '« Images » et « Médiathèque » : un seul nom, Médiathèque.',
        'Une seule action principale : Valider, avec le moment (prochain créneau, date précise, fin de la file pour une vidéo). Une fois validé : Programmé, et « Repasser en brouillon ».',
        'Le titre ne commence plus par « Carrousel · » ou « Story · » : le format est une étiquette à côté.',
        'PDF, images, copier le texte, ouvrir LinkedIn, supprimer : dans le menu ⋯.',
        'Sous la conversation : « Édition auto » devient « Claude modifie directement », « Par défaut » devient « Modèle : automatique ».',
      ],
    },
    strategie: {
      titre: 'Stratégie : une entrée, un onglet par méthode',
      avant: 'Avant : Positionnement, Stratégie de contenu, Lancement, Croissance dans le menu, plus Calendrier et idées et Bilan rangés dans « Contenus ».',
      points: [
        'Une seule entrée Stratégie dans le menu, avec 5 onglets : Positionnement, Contenu, Calendrier, Lancement, Croissance.',
        'Le calendrier éditorial (thèmes, dates clés, cadence) est un onglet ; les idées qu’il produit vont dans Contenus › Idées.',
        'Nouveau dans Contenu : les formats conseillés par réseau (ceux de « Créer un contenu »).',
        'Partout « Mettre à jour avec Claude » ; la méthode OpenClaudia est écrite en petit.',
      ],
    },
    mediatheque: { titre: 'Médiathèque', avant: '', points: ['La page ne change pas.', 'C’est exactement la même que l’onglet Médiathèque des éditeurs (avant : « Images » dans les carrousels et stories).'] },
    identite: { titre: 'Identité', avant: 'Avant : Identité visuelle et Voix off, deux entrées du menu.', points: ['Une seule entrée Identité, avec deux onglets : Visuel et Voix.', 'Le contenu des deux pages ne change pas.'] },
    bilan: { titre: 'Bilan', avant: 'Avant : rangé dans « Contenus », avec ses propres couleurs pour publiés, programmés, prévus et en échec.', points: ['Une entrée à part dans le menu.', 'Mêmes couleurs et mêmes mots que partout : Programmé, Publié, Échec.', 'La colonne Publiés de Contenus y mène.'] },
    'reglages-projet': {
      titre: 'Réglages du projet',
      avant: 'Avant : on pouvait y déconnecter un compte, comme dans les Réglages généraux ; les boutons « Compte du studio / Compte propre » étaient décalés.',
      points: ['On y choisit le compte de chaque réseau ; on le relie une seule fois, dans Réglages › Comptes et réseaux.', 'Langues : inchangé.', 'Corrige l’alignement des choix de compte.'],
    },
    'reglages-auto': { titre: 'Automatisation', avant: '', points: ['Inchangé, plus l’avertissement « le passage quotidien lance une autre version de l’app », qui était en haut du Planning.'] },
    'reglages-commentaires': { titre: 'Commentaires', avant: '', points: ['Inchangé. Les réponses à relire apparaissent dans Aujourd’hui.'] },
    'strategie-positionnement': { titre: 'Positionnement', avant: '', points: ['Le contenu de la page actuelle, dans un onglet.'] },
    'strategie-calendrier': { titre: 'Calendrier', avant: '', points: ['Jours thématiques, dates clés et cadence de l’actuelle page « Calendrier et idées ».', 'Les idées elles-mêmes sont dans Contenus › Idées.'] },
    'strategie-lancement': { titre: 'Lancement', avant: '', points: ['Le contenu de la page actuelle, dans un onglet.'] },
    'strategie-croissance': { titre: 'Croissance', avant: '', points: ['Le contenu de la page actuelle, dans un onglet.'] },
  };

  const list = (pts) => `<ul class="changes">${pts.map((x) => `<li>${ic('check', 14)}<span>${esc(x)}</span></li>`).join('')}</ul>`;

  return {
    screen(key) {
      const t = T[key];
      if (!t) return '<h2>Rien de noté pour cet écran</h2>';
      return `<div class="eyebrow">Ce qui change ici</div><h2 style="font-size:18px;margin-top:6px">${esc(t.titre)}</h2>
        ${t.avant ? `<p class="before">${esc(t.avant)}</p>` : ''}<h3>Après</h3>${list(t.points)}`;
    },
    inline(key) {
      const t = T[key];
      if (!t) return '';
      return `<div class="card sketch" style="margin-top:20px;max-width:760px"><div class="eyebrow" style="margin-bottom:10px">Ce qui change sur cette page</div>
        ${t.avant ? `<p class="before" style="margin:0 0 12px;padding:10px 12px;border-radius:10px;background:var(--bg-raised);color:var(--fg-muted);font-size:12.5px">${esc(t.avant)}</p>` : ''}${list(t.points)}</div>`;
    },
    lexique() {
      const words = [
        ['Contenu', 'Tout ce qui se publie : vidéo, carrousel, story, image, post texte.'],
        ['Scène, diapositive, écran', 'Les morceaux d’une vidéo, d’un carrousel, d’une story. Le premier onglet de l’éditeur porte ce nom.'],
        ['Publication', 'L’onglet du où, du quand et du comment : réseau, date, légende, pilier, vérifications.'],
        ['Légende', 'Le texte sous une vidéo, un carrousel ou une image. Une story n’en a pas.'],
        ['Médiathèque', 'Les visuels du projet. Même nom dans le menu et dans l’éditeur.'],
        ['Claude', 'Celui qui écrit, dans toutes les conversations.'],
        ['OpenClaudia', 'Les méthodes marketing que Claude suit (écrit en petit).'],
        ['File d’attente', 'Les vidéos prêtes sans date : elles prennent les prochains créneaux libres.'],
      ];
      const steps = [['idee', 'Idée', 'dans la réserve d’idées de la stratégie'], ['brouillon', 'Brouillon', 'Claude ou toi l’écrivez'], ['valider', 'À valider', 'prêt pour ton coup d’œil'], ['programme', 'Programmé', '⚡ part tout seul, ou 📱 à la main'], ['publie', 'Publié', 'parti'], ['echec', 'Échec', 'n’est pas parti : la raison est dans l’éditeur']];
      return `<div class="eyebrow">Lexique</div><h2 style="font-size:18px;margin-top:6px">Les mêmes mots sur tous les écrans</h2>
        <h3>Les étapes d’un contenu</h3><dl class="lex">${steps.map(([id, l, d]) => `<dt><span class="stchip st-${id}">${l}</span></dt><dd>${esc(d)}</dd>`).join('')}</dl>
        <h3>Les mots</h3><dl class="lex">${words.map(([w, d]) => `<dt>${esc(w)}</dt><dd>${esc(d)}</dd>`).join('')}</dl>
        <h3>Le menu d’un projet</h3><p class="before">11 entrées en 3 groupes → 7 : Vue d’ensemble, Contenus, Stratégie, Médiathèque, Identité, Bilan, Réglages du projet.</p>`;
    },
  };
})();
