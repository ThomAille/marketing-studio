/* « Ce qui change ici » : les ambiguïtés de l’app actuelle et ce que la maquette propose à la place. */
Object.assign(M.notes, {
  shell: [
    ['regle', '<b>Iris partout, Claude à sa place.</b> L’interface dit « Iris » : « Demander à Iris », « Iris écrit ». Claude n’apparaît que dans Réglages › Iris, comme le moteur. Avant, l’écran du chat s’appelait Iris mais tous les boutons disaient « Claude ».'],
    ['nouveau', '<b>L’île d’Iris</b>, en haut au centre, dit ce que fait l’app : elle réfléchit (elle écrit), elle vole (elle publie), elle attend (elle a besoin de toi), elle dort (pilote automatique en pause). Un clic ouvre la conversation en cours, depuis n’importe quel écran. Essaie les états avec « Iris » dans ce dock.'],
    ['regle', '<b>Un seul code pour « qui agit »</b> : ambre avec une main = ton tour, violet avec Iris = elle s’en charge, vert = publié. Les mêmes puces dans Aujourd’hui, Semaine, Contenus et l’éditeur.'],
    ['regle', '<b>Quatre façons de publier, quatre noms fixes</b> : « Iris publie seule », « après ton accord », « Iris prépare, tu finis dans l’app », « tu postes toi-même ». Avant : Automatique, Programmé, ⚡, 📱, À la main, Brouillon, selon l’écran.'],
    ['nouveau', '<b>Caméléon</b> : dans un projet, Iris et l’interface prennent la couleur du projet. Au niveau du studio, Iris garde son dégradé.'],
    ['avant', 'Le rail n’avait que des icônes, dont deux qui ressemblaient à un accueil (le logo et la boîte de réception). Maintenant chaque entrée a sa légende, et Iris est l’accueil.'],
    ['nouveau', '<b>⌘K</b> cherche un écran ou un post, ou envoie la phrase à Iris.'],
  ],
  today: [
    ['avant', 'Le titre disait « Rien à valider » alors qu’un post attendait d’être publié depuis le téléphone. Maintenant Iris compte tout ce qui t’attend, quel que soit le geste : valider, finir dans TikTok, relire une réponse.'],
    ['avant', 'Le menu de gauche filtrait par Posts, Commentaires, Discord, Reddit, Articles, tous à 0. Il disparaît : chaque carte dit quoi faire et pour quand.'],
    ['nouveau', '<b>Ta journée</b> : une frise de 7 h à 23 h montre qui agit à quelle heure, et ce qui est déjà fait ce matin.'],
    ['nouveau', '<b>Le tri</b> (touche T) : une carte à la fois, au clavier. V valide, R retouche, → remet à plus tard.'],
    ['avant', 'Les manques d’installation s’affichaient en rouge comme des erreurs. Maintenant Iris les signale en une phrase, avec la solution et un « Plus tard ».'],
    ['nouveau', '<b>Ce qui est revenu</b> : les vues d’hier et les commentaires auxquels Iris a répondu seule. Rien n’est caché, même ce qui se fait sans toi.'],
  ],
  tri: [
    ['nouveau', 'Chaque carte montre l’aperçu réel du réseau, ce qui se passera après ton accord, la remarque d’Iris et ses vérifications.'],
    ['regle', 'Le bouton principal dit l’effet exact : « Valider », « Me le rappeler à 18:00 », « Envoyer la réponse ».'],
    ['nouveau', 'Une carte validée s’envole avec Iris. À la fin, le bilan de la séance.'],
  ],
  piste: [
    ['avant', 'Le Planning avait deux statuts jaunes (À valider et À la main), une étiquette « Validé » absente de la légende, et des vignettes génériques « Découvrez notre univers ». Maintenant chaque post montre son visuel, son titre et à qui revient le geste.'],
    ['nouveau', 'Une ligne par projet. Aujourd’hui au milieu, avec la marque « maintenant ». Les jours passés montrent les vues.'],
    ['nouveau', 'La barre du haut résume la semaine : publiés, partent seuls, Iris écrit, ton geste.'],
    ['regle', 'Sur chaque pastille de réseau, un point violet = part seul, un point ambre = demande ton geste.'],
  ],
  conv: [
    ['avant', 'Le composeur affichait « Claude modifie directement », « Modèle : Sonnet » et « Méthode ». Ces réglages vont dans Réglages › Iris. Le composeur garde la pièce jointe et « / » pour une méthode.'],
    ['nouveau', 'Les demandes d’autorisation d’Iris apparaissent dans le fil et font passer l’île en « attend ».'],
    ['regle', 'Conversations rangées par projet, avec un point vivant sur celle où Iris travaille.'],
  ],
  'p-accueil': [
    ['avant', '« Ce qui attend ton clic » répétait Aujourd’hui. « Prochain post : — » s’affichait alors que trois posts étaient programmés. Maintenant : ce qu’Iris sait, ce qui part (avec qui le publie), ce qui revient.'],
    ['avant', '« Construire le positionnement » apparaissait deux fois, et « Réglages du projet » portait un badge « 1 » sans explication. Les manques sont dits en clair, une seule fois.'],
    ['nouveau', 'Iris parle du projet en une phrase, dans la couleur du projet. Ouvre Odyssea pour voir un projet incomplet.'],
  ],
  'p-contenus': [
    ['avant', 'La colonne « Programmés » contenait des posts à publier à la main. Elle devient « Prêts », et chaque carte dit « part seule » ou « à poster toi-même ».'],
    ['nouveau', 'Chaque colonne est signée : Iris (idées, écrit), toi (à valider), fait (publiés).'],
    ['nouveau', '« Écrire » sur une idée la fait passer dans « Iris écrit ».'],
  ],
  'p-creer': [
    ['avant', 'Deux chemins côte à côte (le chat à gauche, les formats à droite) sans dire lequel prendre. Maintenant une seule question. Le format et les réseaux sont des options.'],
    ['nouveau', 'Iris propose trois pistes de formats différents, chacune avec son « pourquoi ». « Choisir » ouvre l’éditeur.'],
  ],
  'p-editeur': [
    ['nouveau', 'Les remarques d’Iris sont épinglées sur l’aperçu, avec un bouton pour les appliquer.'],
    ['regle', 'Le bouton principal dit quand ça part : « Valider · Mercredi 16 · 12:30 ». L’onglet Publication dit qui publie sur chaque réseau.'],
    ['nouveau', 'La barre du bas demande une retouche en une phrase, ou en un clic : plus court, plus mystérieux, autre visuel.'],
  ],
  'p-savoir': [
    ['avant', '« Stratégie 0/5 », des onglets Positionnement, Contenu, Calendrier, Lancement, Croissance, et du jargon (product-marketing, icp-builder, April Dunford). Maintenant cinq questions en clair. La méthode est citée en petit.'],
    ['avant', '« Notes libres » et « fiche libre » deviennent « Ce qu’Iris doit savoir en plus ».'],
    ['nouveau', '« Répondre avec Iris » ouvre la conversation, une question à la fois.'],
  ],
  'p-mediatheque': [
    ['nouveau', 'Iris décrit chaque image. On cherche par ce qu’elle montre : « couronne », « portrait ».'],
    ['regle', 'Chaque image dit dans combien de posts elle sert.'],
  ],
  'p-identite': [['nouveau', 'Un aperçu en direct, à droite, applique les couleurs, l’écriture et le ton à un vrai post.'], ['nouveau', 'Le ton se règle avec deux curseurs et une liste de mots à dire et à éviter.']],
  'p-echos': [
    ['avant', '« Bilan » devient « Échos » : ce qui revient de ce qui est parti.'],
    ['nouveau', 'Chaque énigme est une étoile : hauteur = vues, taille = réponses, couleur = réseau. Survole pour le détail, ou passe en tableau.'],
    ['nouveau', 'Iris dit ce qu’elle en retient, et chaque leçon s’applique en un clic à ce qu’elle sait du projet.'],
  ],
  'p-reglages': [
    ['avant', 'Les comptes se reliaient dans deux endroits. Ici on choisit seulement le mode de chaque réseau. La connexion se fait une fois, dans Réglages › Connexions.'],
    ['nouveau', 'Changer la couleur du projet recolore Iris aussitôt.'],
  ],
  settings: [
    ['avant', '« Claude modifie directement » devient « Ce qu’Iris fait sans demander », avec trois choix en clair. Ce qu’elle demande toujours est écrit dessous.'],
    ['nouveau', 'Pilote automatique : la pause endort Iris, partout dans l’app.'],
  ],
  new: [
    ['avant', 'Une fenêtre de quatre étapes ouverte par-dessus la page. Maintenant Iris fait connaissance, une question à la fois, et la fiche se remplit à droite.'],
    ['nouveau', 'La constellation en bas montre l’avancée. À la dernière question, Iris prend la couleur choisie.'],
  ],
});
