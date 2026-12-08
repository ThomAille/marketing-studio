/*
 * La fenêtre « Ton premier projet » : quatre questions, une par écran, puis « C'est prêt » et les trois
 * choses à faire ensuite. Les choix par défaut suivent ceux de la page Nouveau projet de l'app.
 */
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  const KINDS = [
    { id: 'jeu', icon: 'play', short: 'Jeu', label: 'Un jeu', ex: 'Un jeu mobile qui sort bientôt', nets: ['tiktok', 'instagram', 'youtube'] },
    { id: 'logiciel', icon: 'grid', short: 'Logiciel', label: 'Une app, un logiciel', ex: 'Un outil pour les développeurs', nets: ['x', 'linkedin'] },
    { id: 'perso', icon: 'star', short: 'Marque perso', label: 'Toi, ta marque perso', ex: 'Ce que tu construis, ton métier', nets: ['linkedin'] },
    { id: 'activite', icon: 'idea', short: 'Activité', label: 'Une activité, une boutique', ex: 'Des livres écrits en classe', nets: ['instagram', 'facebook'] },
    { id: 'page', icon: 'comment', short: 'Page, communauté', label: 'Une page, une communauté', ex: 'Une page autour de l’écriture', nets: ['instagram'] },
  ];
  const NETS = [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['linkedin', 'LinkedIn'], ['tiktok', 'TikTok'], ['youtube', 'YouTube'], ['threads', 'Threads'], ['x', 'X'], ['bluesky', 'Bluesky']];
  const NET_FORMATS = { linkedin: ['text', 'carousel'], instagram: ['carousel', 'photo', 'video'], facebook: ['text', 'photo'], threads: ['text'], tiktok: ['video'], youtube: ['video'], x: ['text'], bluesky: ['text'] };
  const FORMATS = [
    { id: 'carousel', icon: 'carousel', label: 'Carrousel', text: 'Plusieurs images qu’on fait défiler, avec leur légende.' },
    { id: 'photo', icon: 'image', label: 'Post image', text: 'Une seule image et sa légende.' },
    { id: 'text', icon: 'text', label: 'Post texte', text: 'Du texte, avec une image si tu veux.' },
    { id: 'video', icon: 'video', label: 'Vidéo 9:16', text: 'Montée par l’app avec tes images et une musique.' },
  ];
  const MODES = [
    { id: 'hand', icon: 'copy', label: 'Je publie moi-même', tag: 'pour commencer', text: 'L’app prépare chaque post : le texte à copier, les images à enregistrer. Tu les colles sur le réseau, depuis ton Mac ou ton téléphone.', after: 'Aucun compte à connecter.' },
    { id: 'me', icon: 'check', label: 'Je valide, l’app publie', text: 'Tu relis chaque post ; une fois validé, il part tout seul à son heure.', after: 'Il faudra connecter tes comptes.' },
    { id: 'auto', icon: 'bolt', label: 'L’app publie seule', text: 'Les posts partent à l’heure prévue, sans attendre.', after: 'Il faudra connecter tes comptes.' },
  ];
  const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  const DAY_NAMES = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];

  const kindOf = (id) => KINDS.find((k) => k.id === id);
  const netLabel = (id) => NETS.find((n) => n[0] === id)?.[1] ?? id;

  /** Les formats proposés : ceux des réseaux choisis ; un jeu garde la vidéo seule ; « je publie moi-même » commence sans vidéo. */
  function suggest(w) {
    const all = FORMATS.map((f) => f.id).filter((f) => [...w.nets].some((n) => NET_FORMATS[n]?.includes(f)));
    if (w.kind === 'jeu') return all.includes('video') ? ['video'] : all;
    return w.mode === 'hand' ? all.filter((f) => f !== 'video') : all;
  }

  const blank = () => ({ step: 1, kind: null, name: '', pitch: '', nets: new Set(), mode: 'hand', formats: new Set(), touchedFormats: false, days: new Set([2, 4, 6]), time: '18:00', photos: false, site: '', docs: false });

  const steps = ['Ce que c’est', 'Où et qui publie', 'Ce que tu publies', 'Ce que Claude lit'];
  const progress = (n) => `<ol class="wz-steps">${steps.map((s, i) => `<li class="${i + 1 < n ? 'done' : i + 1 === n ? 'on' : ''}"><span>${i + 1 < n ? ic('check', 11) : i + 1}</span>${s}</li>`).join('')}</ol>`;

  function stepKind(w) {
    const k = kindOf(w.kind);
    return `<h2 class="wz-q">Qu’est-ce qu’on fait connaître ?</h2>
      <p class="wz-lead">Choisis ce qui ressemble le plus à ton projet : Claude adapte ses méthodes et ses conseils.</p>
      <div class="wz-kinds">${KINDS.map((x) => `<button class="wz-kind ${w.kind === x.id ? 'on' : ''}" data-wz-kind="${x.id}"><span class="wz-kic">${ic(x.icon, 18)}</span><strong>${x.label}</strong><span>${x.ex}</span></button>`).join('')}</div>
      ${k ? `<div class="wz-fields">
        <label class="field">Son nom<input data-wz="name" value="${esc(w.name)}" placeholder="Le nom du projet, de la marque, ou le tien" /></label>
        <label class="field">En une phrase : pour qui, et pourquoi ?<textarea data-wz="pitch" rows="2" placeholder="Ex. : des livres écrits par les élèves en classe, gratuits pour les écoles, pour les enseignants du primaire.">${esc(w.pitch)}</textarea></label>
      </div>` : ''}`;
  }

  function stepWhere(w) {
    return `<h2 class="wz-q">Où tu publies, et qui appuie sur « Publier » ?</h2>
      <p class="wz-lead">Les réseaux où le projet existe déjà, ou existera. Tu pourras en ajouter plus tard.</p>
      <div class="wz-nets">${NETS.map(([id, label]) => `<button class="chip ${w.nets.has(id) ? 'on' : ''}" data-wz-net="${id}">${label}</button>`).join('')}</div>
      <div class="wz-modes" role="radiogroup">${MODES.map((m) => `<button class="wz-mode ${w.mode === m.id ? 'on' : ''}" role="radio" aria-checked="${w.mode === m.id}" data-wz-mode="${m.id}">
          <span class="wz-radio"></span>
          <span class="wz-mode-t"><strong>${ic(m.icon, 14)} ${m.label}${m.tag ? ` <em>${m.tag}</em>` : ''}</strong><span>${m.text}</span><span class="wz-after ${m.id === 'hand' ? 'ok' : ''}">${m.after}</span></span>
        </button>`).join('')}</div>
      <p class="hint">Tu pourras changer d’avis dans les Réglages du projet.</p>`;
  }

  function stepWhat(w) {
    const nets = [...w.nets].map(netLabel).join(', ');
    return `<h2 class="wz-q">Ce que tu publies</h2>
      <p class="wz-lead">Proposé d’après ${nets ? esc(nets) : 'tes réseaux'}${w.mode === 'hand' && w.kind !== 'jeu' ? ' ; sans vidéo pour commencer, tu l’ajouteras quand tu voudras' : ''}.</p>
      <div class="wz-formats">${FORMATS.map((f) => {
        const on = w.formats.has(f.id);
        return `<button class="wz-format ${on ? 'on' : ''}" data-wz-format="${f.id}" aria-pressed="${on}"><span class="wz-box">${on ? ic('check', 11) : ''}</span><span class="wz-fic">${ic(f.icon, 16)}</span><span><strong>${f.label}</strong><span>${f.text}</span></span></button>`;
      }).join('')}</div>
      ${w.formats.size ? '' : '<p class="warn-text">Choisis au moins un format.</p>'}
      <h3 class="wz-sub">À quel rythme ?</h3>
      <div class="wz-rhythm"><span>Le</span>${DAYS.map((d, i) => `<button class="wz-day ${w.days.has(i + 1) ? 'on' : ''}" data-wz-day="${i + 1}">${d}</button>`).join('')}<span>à</span><input type="time" data-wz="time" value="${esc(w.time)}" /></div>
      <p class="hint">${w.mode === 'hand' ? 'À l’heure dite, le post t’attend dans Aujourd’hui, prêt à copier. ' : ''}La stratégie de contenu ajustera ce rythme avec toi.</p>`;
  }

  function stepRead(w) {
    const row = (key, icon, title, text, body) => `<div class="wz-src ${w[key] ? 'on' : ''}">
      <span class="wz-sic">${ic(icon, 16)}</span><span class="wz-src-t"><strong>${title}</strong><span>${text}</span></span>${body}</div>`;
    return `<h2 class="wz-q">Ce que Claude peut lire <span class="muted">· facultatif</span></h2>
      <p class="wz-lead">Plus Claude en sait, plus les posts sonnent juste. Rien n’est obligatoire : tu pourras tout ajouter plus tard.</p>
      <div class="wz-srcs">
        ${row('photos', 'image', 'Tes photos et tes images', 'Un dossier du Mac ; ou dépose-les ensuite dans la Médiathèque.', w.photos ? `<span class="wz-picked">${ic('folder', 13)} ~/Images/Livres de la classe<button class="btn icon sm quiet" data-wz-src="photos">${ic('x', 13)}</button></span>` : `<button class="btn sm" data-wz-src="photos">${ic('folder', 13)} Choisir un dossier</button>`)}
        ${row('site', 'link', 'Un site web', 'Claude le lit pour citer juste.', `<input class="wz-input" data-wz="site" value="${esc(w.site)}" placeholder="https://…" />`)}
        ${row('docs', 'text', 'Des documents', 'PDF, plaquette, notes, anciens posts.', w.docs ? `<span class="wz-picked">${ic('folder', 13)} ~/Documents/Présentation<button class="btn icon sm quiet" data-wz-src="docs">${ic('x', 13)}</button></span>` : `<button class="btn sm" data-wz-src="docs">${ic('folder', 13)} Choisir un dossier</button>`)}
      </div>`;
  }

  function stepReady(w) {
    const k = kindOf(w.kind);
    const days = [...w.days].sort().map((d) => DAY_NAMES[d - 1]).join(', ');
    const mode = MODES.find((m) => m.id === w.mode);
    const next = (n, icon, title, text, btn) => `<div class="wz-next"><span class="wz-n">${n}</span><span class="wz-next-t"><strong>${title}</strong><span>${text}</span></span><button class="btn sm">${ic(icon, 13)} ${btn}</button></div>`;
    return `<div class="wz-done">${ic('check', 22)}</div>
      <h2 class="wz-q center">${esc(w.name || 'Ton projet')} est prêt</h2>
      <dl class="wz-recap">
        <div><dt>C’est</dt><dd>${k ? k.short : '—'}</dd></div>
        <div><dt>Réseaux</dt><dd>${[...w.nets].map(netLabel).join(', ') || '—'}</dd></div>
        <div><dt>Publication</dt><dd>${mode.label}</dd></div>
        <div><dt>Formats</dt><dd>${FORMATS.filter((f) => w.formats.has(f.id)).map((f) => f.label).join(', ')}</dd></div>
        <div><dt>Rythme</dt><dd>${days || '—'} à ${esc(w.time)}</dd></div>
      </dl>
      <h3 class="wz-sub">Et maintenant</h3>
      <div class="wz-nexts">
        ${next(1, 'image', 'Dépose tes images dans la Médiathèque', 'Claude les regarde et les décrit ; il s’en sert pour illustrer les posts. Range-les par livre si tu veux.', 'Médiathèque')}
        ${next(2, 'sparkles', 'Construis ta stratégie avec Claude', 'Une discussion d’une dizaine de minutes : à qui tu parles, ce que tu racontes, à quel rythme.', 'Commencer')}
        ${next(3, 'plus', 'Crée ton premier post', 'Dis à Claude ce que tu veux montrer ; il écrit, tu retouches.', 'Créer un contenu')}
      </div>`;
  }

  function render(S) {
    const w = S.wz;
    const body = [null, stepKind, stepWhere, stepWhat, stepRead, stepReady][w.step](w);
    const can = w.step === 1 ? !!w.kind : w.step === 2 ? w.nets.size > 0 : w.step === 3 ? w.formats.size > 0 : true;
    const foot = w.step === 5
      ? `<span class="hint">${S.missing ? `${ic('alert', 13)} Claude Code n’est pas encore installé : Claude écrira dès qu’il le sera.` : 'Tout ça se retrouve dans le menu du projet.'}</span><span class="sp"></span><button class="btn primary" data-wz-act="open">Ouvrir mon projet</button>`
      : `<button class="btn quiet" data-wz-act="later">Plus tard</button><span class="sp"></span>
        ${w.step > 1 ? `<button class="btn" data-wz-act="back">${ic('chevL', 14)} Retour</button>` : ''}
        <button class="btn primary" data-wz-act="${w.step === 4 ? 'create' : 'next'}" ${can ? '' : 'disabled'}>${w.step === 4 ? `${ic('sparkles', 14)} Créer le projet` : `Continuer ${ic('chevR', 14)}`}</button>`;
    return `<div class="wz-bg"></div>
      <section class="wz" role="dialog" aria-modal="true" aria-label="Ton premier projet">
        <header class="wz-head">${w.step === 5 ? '<p class="eyebrow">Ton premier projet</p>' : `<p class="eyebrow">Ton premier projet · étape ${w.step} sur 4</p>${progress(w.step)}`}</header>
        <div class="wz-body">${body}</div>
        <footer class="wz-foot">${foot}</footer>
      </section>`;
  }

  /** Clic dans la fenêtre : vrai s'il faut redessiner. */
  function click(t, S, close) {
    const w = S.wz;
    const kind = t.closest('[data-wz-kind]')?.dataset.wzKind;
    if (kind) {
      w.kind = kind;
      w.nets = new Set(kindOf(kind).nets);
      if (!w.touchedFormats) w.formats = new Set(suggest(w));
      return true;
    }
    const net = t.closest('[data-wz-net]')?.dataset.wzNet;
    if (net) {
      w.nets.has(net) ? w.nets.delete(net) : w.nets.add(net);
      if (!w.touchedFormats) w.formats = new Set(suggest(w));
      return true;
    }
    const mode = t.closest('[data-wz-mode]')?.dataset.wzMode;
    if (mode) {
      w.mode = mode;
      if (!w.touchedFormats) w.formats = new Set(suggest(w));
      return true;
    }
    const format = t.closest('[data-wz-format]')?.dataset.wzFormat;
    if (format) {
      w.formats.has(format) ? w.formats.delete(format) : w.formats.add(format);
      w.touchedFormats = true;
      return true;
    }
    const day = t.closest('[data-wz-day]')?.dataset.wzDay;
    if (day) {
      const d = Number(day);
      w.days.has(d) ? w.days.delete(d) : w.days.add(d);
      return true;
    }
    const src = t.closest('[data-wz-src]')?.dataset.wzSrc;
    if (src) {
      w[src] = !w[src];
      return true;
    }
    const act = t.closest('[data-wz-act]')?.dataset.wzAct;
    if (act === 'next' || act === 'create') w.step += 1;
    else if (act === 'back') w.step -= 1;
    else if (act === 'later') close('later');
    else if (act === 'open') close('open');
    return !!act;
  }

  function input(t, S) {
    const key = t.dataset.wz;
    if (key) S.wz[key] = t.value;
  }

  window.WZ = { render, click, input, blank };
})();
