/* Maquette de l'éditeur : le panneau « Publication » (tout le contenu), les feuilles qui glissent sur le panneau
   (la médiathèque, qui dit toujours pour quoi on choisit ; les mises en page) et les notes de la maquette. */
(function () {
  let A;
  const U = () => ED.ui;

  ED.publication = (api) => {
    A = api;
    const { sec, prow, btn } = U();
    const f = A.F();
    const vid = A.video();
    const text = A.S.fmt === 'text';
    const what = vid ? 'toute la vidéo' : text ? 'le post' : A.S.fmt === 'story' ? 'toute la story' : A.S.fmt === 'image' ? 'le post image' : 'tout le carrousel';
    const nets = (vid ? ['TikTok', 'Instagram', 'YouTube'] : [f.net]).map((n) => `<span class="chip on">${n}</span>`).join('');
    const checks = [
      ['ok', 'Légende', '182 caractères'],
      ...(vid ? [['ok', 'Durée', '14 s']] : []),
      ...(A.S.fmt === 'carousel' ? [['no', 'Diapositive 4', 'Texte long : 31 mots (25 au plus)']] : []),
      ...(A.S.fmt === 'story' ? [['no', 'Sticker', 'Se publie depuis ton téléphone']] : []),
    ].map(([k, l, t]) => `<li class="${k}">${A.ic(k === 'ok' ? 'check' : 'alert', 13)}<b>${l}</b><span>${t}</span></li>`).join('');
    return `<div class="modes seg"><button data-mode="edit">${A.ic('sliders', 13)} Édition</button><button class="on" data-mode="pub">${A.ic('send', 13)} Publication</button></div>
      <header class="scope s-content"><nav class="crumbs"><span>${A.ic(f.icon, 12)} ${vid ? 'Vidéo' : f.label}</span>${A.ic('chevR', 11)}<span>Publication</span></nav>
        <div class="scope-row"><span class="scope-ic">${A.ic('send', 15)}</span><h3>Ce qui part avec ${what}</h3></div>
        <p class="scope-says">Où, quand, la légende : tout ici vaut pour le contenu entier, sur chacun de ses réseaux.</p></header>
      <div class="pbody">
      ${sec('Où', `<div class="chips">${nets}</div>`)}
      ${sec('Quand', '<p class="hint">Tu choisis en validant : au prochain créneau libre (mardi 18:00), ou à l’heure que tu veux. Rien ne part sans ton accord.</p>')}
      ${text ? '' : sec(`Légende <span class="faint">· ${f.caption.length}/2200</span>`, `<textarea rows="6">${A.esc(f.caption)}</textarea>
        ${prow('Hashtags', '<input class="in" value="#enigme #jeudenquete #murdermystery">')}`)}
      ${vid ? sec('YouTube et commentaires', `<label class="fld">Titre YouTube <span class="faint">· 31/90</span><input class="in" value="Qui a empoisonné le bal ? #shorts"></label><label class="fld">Question pour les commentaires<input class="in" value="Tu as trouvé le coupable ?"></label>`) : ''}
      ${vid ? sec('Couverture du Reel', `<div class="row"><span class="cover"><img src="${ED.img('q-avent-temoignages.jpg')}" alt=""></span><span class="grow hint">Une image de la vidéo : l’accroche, au début. Le choix par défaut se règle dans l’identité des vidéos.</span></div><div class="row">${btn('Choisir une autre image', 'image', 'Glisse sur la frise')}${btn('Dessiner la couverture', 'palette', 'Les calques de la couverture s’ouvrent')}</div>`) : ''}
      ${text ? '' : sec('Musique', `<div class="pick-row"><span class="ic-box">${A.ic('music', 16)}</span><span class="grow">Mystère au château<small class="faint">Proposée par Iris · s’ajoute dans l’app Instagram</small></span><button class="btn sm" data-toast="Écoute les propositions">Changer</button></div>`)}
      ${sec('Pilier', '<select class="in"><option>Énigme</option><option>Coulisses</option><option>Annonce</option></select>')}
      ${sec('Comment il part', `<p class="hint">${A.S.fmt === 'story' ? 'Avec un sticker, la story se publie depuis ton téléphone : l’app te prévient à l’heure.' : 'Il part tout seul à son créneau sur les réseaux reliés, une fois validé.'}</p>`)}
      ${sec('Vérifications', `<ul class="checks">${checks}</ul>`)}
      </div>`;
  };

  function mediaSheet() {
    const grid = ED.MEDIA.map(([f, d], i) => `<button class="mt ${i === 1 ? 'on' : ''}" data-sheet-close data-toast="« ${A.esc(d)} » posée"><img src="${ED.img(f)}" alt=""><span>${A.esc(d)}</span></button>`).join('');
    return `<header class="sheet-h"><button class="btn sm ghost" data-sheet-close>${A.ic('chevL', 14)} Retour</button><span class="grow"></span><button class="btn sm" data-toast="Un fichier du Mac entre dans la médiathèque">${A.ic('plus', 13)}Importer…</button></header>
      <div class="sheet-for"><span class="faint">Choisir une image pour</span><b>${A.esc(A.S.sheetFor || 'cette image')}</b></div>
      <label class="field">${A.ic('search', 14)}<input placeholder="Chercher dans les descriptions"></label>
      <p class="faint small">Tout juste dessinées par Codex</p><div class="mts"><button class="mt fresh" data-sheet-close data-toast="Image de Codex posée"><img src="${ED.img('q-avent-solution.jpg')}" alt=""><span>Codex · la solution</span></button></div>
      <p class="faint small">Médiathèque · ${ED.MEDIA.length}</p><div class="mts">${grid}</div>`;
  }

  ED.sheet = (api) => {
    A = api;
    return `<div class="sheet">${A.S.sheet === 'media' ? mediaSheet() : ED.usage.sheet(api, A.S.sheet)}</div>`;
  };

  ED.notes = () => `<aside class="notes card"><h3 class="h3">Ce qui change</h3><ol>
    <li><b>Deux identités.</b> Une pour les carrousels, images et stories ; une pour les vidéos (couleurs, polices, tailles, couverture, voix). La vidéo peut aussi reprendre celle des carrousels. Le nom, le logo, le ton et le style des visuels restent communs.</li>
    <li><b>Un modèle, c’est un contenu entier.</b> Une suite de types de diapositive (Couverture, Témoin qui se répète, Verdict) ; pour une vidéo, l’accroche, la scène et l’écran de fin, plus le montage. Les « mises en page » d’aujourd’hui deviennent les types des modèles, et les « styles vidéo » les écrans des modèles vidéo.</li>
    <li><b>Un vrai éditeur de modèle.</b> La même page que l’éditeur de contenu, avec les mêmes niveaux : le modèle entier › un type › un calque. Chaque calque est un champ (rempli par chaque contenu : nom, limite, consigne pour Iris) ou fixe. L’aperçu passe de l’exemple aux champs vides.</li>
    <li><b>Le modèle suit l’identité.</b> Il ne retient que des rôles (« Couleur vive », « Titres ») : change une couleur de l’identité, tous les modèles de la famille changent. Essaie : clique une pastille dans Identité.</li>
    <li><b>Le contenu dit d’où il vient.</b> Tout le contenu : son modèle (le changer, le modifier, en faire un nouveau). Une diapositive : son type, « retouchée ici », « libre ». Un calque : « champ Déposition du modèle Énigme » ou « fixe ».</li>
    <li><b>Changer de modèle garde le contenu.</b> Les aperçus montrent ton titre dans chaque modèle ; un clic fait passer tes textes et tes images dans ses champs.</li>
    <li><b>Enregistrer un modèle ne casse rien.</b> Tu choisis : les nouveaux contenus seulement, ou aussi les brouillons (leurs retouches restent). Les contenus validés ou publiés ne bougent jamais.</li>
    <li><b>Et l’éditeur reste le même.</b> Trois niveaux (contenu › diapositive › calque), blanc pour la diapositive, bleu pour le calque, Échap pour remonter, Édition et Publication.</li></ol>
    <button class="btn sm" data-notes>Fermer</button></aside>`;
})();
