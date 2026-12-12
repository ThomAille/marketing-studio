/*
 * L'état de la maquette et ce que tous les morceaux partagent : la diapositive ouverte, l'élément choisi,
 * l'historique (⌘Z), le contexte de rendu, quelques icônes de plus et la notification du bas.
 */
(function () {
  const S = {
    mode: 'apres', // apres (la proposition), avant (aujourd'hui), gabarits (Identité › Mises en page)
    slide: 0,
    sel: null, // l'élément choisi
    editing: null, // l'élément dont on écrit le texte sur la diapositive
    bakedSel: false, // aujourd'hui : toute l'image est choisie
    tab: 'slide',
    shapes: false, // la palette des formes est ouverte
    naming: false, // on nomme une nouvelle mise en page
    drawer: false,
    freedom: 'libre',
    composer: '',
    msgs: { apres: R.clone(D.chat.apres), avant: R.clone(D.chat.avant) },
    undo: [],
    redo: [],
    pending: null, // l'état d'avant un réglage en cours (curseur, champ de texte)
  };

  const deck = () => (S.mode === 'avant' ? D.baked : D.slides);
  const curSlide = () => deck()[S.slide];
  const cur = () => (S.mode === 'apres' && curSlide()?.elements.find((e) => e.id === S.sel)) || null;

  const snap = () => JSON.stringify({ slides: D.slides, slide: S.slide, sel: S.sel });
  function push(before = snap()) {
    S.undo.push(before);
    if (S.undo.length > 100) S.undo.shift();
    S.redo = [];
  }
  function restore(str) {
    const o = JSON.parse(str);
    D.slides.splice(0, D.slides.length, ...o.slides);
    S.slide = Math.min(o.slide, D.slides.length - 1);
    S.sel = o.sel;
    S.editing = null;
  }
  function undo() {
    if (!S.undo.length) return;
    S.redo.push(snap());
    restore(S.undo.pop());
    App.renderEditor();
  }
  function redo() {
    if (!S.redo.length) return;
    S.undo.push(snap());
    restore(S.redo.pop());
    App.renderEditor();
  }

  /** Le contexte de rendu d'une diapositive du carrousel ouvert. */
  const ctx = (extra) => ({ b: D.brand, handle: D.project.handle, src: D.src, n: deck().length, ratio: '4:5', ...extra });

  const P = {
    rot: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.8"/>',
    type: '<path d="M4 7V5h16v2M9 19h6M12 5v14"/>',
    shape: '<circle cx="8" cy="8" r="5"/><rect x="11" y="11" width="10" height="10" rx="1.5"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.3 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/>',
    up: '<path d="m18 15-6-6-6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
    leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.4 5.1-6"/>',
  };
  const X = (name, size = 14) =>
    `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;

  let timer = null;
  function toast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.innerHTML = msg;
    t.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => t.classList.remove('show'), 3600);
  }

  Object.assign(window, { S, deck, curSlide, cur, snap, push, undo, redo, ctx, X, toast });
})();
