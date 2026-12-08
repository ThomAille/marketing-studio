/*
 * Maquette du premier lancement : l'app s'ouvre tout de suite, l'installation se poursuit en fond et se
 * suit depuis une pastille de la barre du haut ; sans projet, la fenêtre « Ton premier projet » guide sa
 * création. Le dock en bas passe d'une situation à l'autre.
 */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const SCENES = [
  ['premier', 'Premier lancement'],
  ['install', 'Installation ouverte'],
  ['manque', 'Claude Code manque'],
  ['plus-tard', '« Plus tard »'],
  ['quotidien', 'Ensuite : son quotidien'],
];

const S = { scene: 'premier', wz: WZ.blank(), pop: false, notes: false, engine: 38, missing: false, toast: '', copied: null };

// ---------------------------------------------------------------- l'installation, simulée
const engineDone = () => S.engine >= 100;
setInterval(() => {
  if (engineDone() || S.scene === 'quotidien') return;
  S.engine = Math.min(100, S.engine + 2);
  if (engineDone()) flash('Moteur vidéo installé : les carrousels et les vidéos peuvent se fabriquer');
  if (S.pop || !document.activeElement?.matches('input, textarea')) render();
}, 900);

function flash(msg) {
  S.toast = msg;
  render();
  clearTimeout(flash.t);
  flash.t = setTimeout(() => ((S.toast = ''), render()), 3200);
}

/** La pastille de la barre du haut : seulement quand quelque chose s'installe ou manque. */
function pill() {
  if (S.scene === 'quotidien') return '';
  if (S.missing) return `<button class="inst-pill warn ${S.pop ? 'open' : ''}" data-act="pop"><span class="inst-dot"></span><b>À installer</b> · Claude Code</button>`;
  if (engineDone()) return '';
  return `<button class="inst-pill ${S.pop ? 'open' : ''}" data-act="pop"><span class="inst-ring" style="--p:${S.engine}"></span><b>Installation</b> · moteur vidéo ${S.engine} %</button>`;
}

function popover() {
  if (!S.pop) return '';
  const row = (state, title, text, extra = '') => `<div class="ip-row ${state}"><span class="ip-mark">${state === 'ok' ? ic('check', 13) : state === 'run' ? '<span class="spin"></span>' : state === 'todo' ? ic('alert', 13) : ic('download', 13)}</span>
    <div class="ip-t"><strong>${title}</strong><span>${text}</span>${extra}</div></div>`;
  const claude = S.missing
    ? row('todo', 'Claude Code', 'Sans lui, Claude ne peut rien écrire. Colle cette commande dans le Terminal, puis tape <code>claude</code> pour te connecter :',
      `<code class="ip-cmd">curl -fsSL https://claude.ai/install.sh | bash</code><span class="ip-acts"><button class="btn sm" data-act="copy-cmd">${ic('copy', 12)} ${S.copied === 'cmd' ? 'Copiée' : 'Copier la commande'}</button><button class="btn sm quiet" data-act="fixed">Simuler : c’est fait</button></span>`)
    : row('ok', 'Claude Code', 'Il écrit les posts et la stratégie.');
  const engine = engineDone()
    ? row('ok', 'Moteur vidéo', 'Prêt : les carrousels et les vidéos se fabriquent sur ce Mac.')
    : row('run', 'Moteur vidéo', `Navigateur de rendu (environ 190 Mo)… <b class="mono">${S.engine} %</b>`, `<span class="ip-bar"><i style="width:${S.engine}%"></i></span><span class="ip-note">Tu peux déjà tout faire ; seules les images finales des carrousels et les vidéos l’attendent.</span>`);
  return `<div class="inst-pop" role="dialog" aria-label="Installation">
    <p class="eyebrow">Sur ce Mac</p>
    ${claude}
    ${row('ok', 'Node.js', 'Il fait tourner le moteur vidéo.')}
    ${engine}
    <div class="ip-sep"></div>
    <p class="ip-label">Facultatif, quand tu veux</p>
    ${row('opt', 'Codex', 'Dessine des images pour les posts (compte ChatGPT).')}
    ${row('opt', 'Voix off, musique, clips animés', 'Modèles d’IA pour les vidéos : 7 à 38 Go chacun.')}
    <button class="btn sm ip-all">${ic('gear', 13)} Tout voir dans Réglages › Installation</button>
    <p class="ip-foot">${ic('info', 12)} Revenu du Terminal ? L’app revérifie toute seule quand tu reviens dans sa fenêtre.</p>
  </div>`;
}

// ---------------------------------------------------------------- coque
const hasProject = () => S.scene === 'quotidien';

function rail() {
  return `<nav class="rail"><span class="logo">${ic('play', 16)}</span>
    <button class="rail-btn on" title="Aujourd’hui">${ic('inbox', 19)}${hasProject() ? '<span class="badge">1</span>' : ''}</button>
    <button class="rail-btn" title="Planning">${ic('calendar', 19)}</button>
    <button class="rail-btn" title="Claude">${ic('sparkles', 19)}</button>
    <span class="rail-sep"></span>
    ${hasProject() ? '<button class="rail-proj on" style="--pc:#F07AA8">EH</button>' : ''}
    <button class="rail-add" title="Nouveau projet">${ic('plus', 16)}</button><span class="grow"></span>
    <button class="rail-btn" title="Réglages">${ic('gear', 18)}</button></nav>`;
}

function side() {
  return `<aside class="side">
    <div class="side-title">${ic('inbox', 16)} Aujourd’hui</div>
    <p class="side-lead">Ce qui attend ton clic, ce qui part aujourd’hui et demain.</p>
    ${hasProject() ? `<div class="side-label">Projets</div><button class="nav"><span class="dot" style="--pc:#F07AA8"></span>Écrivons une histoire<span class="n">1</span></button>` : '<div class="side-label">Projets</div><p class="side-lead">Aucun projet pour l’instant.</p>'}
  </aside>`;
}

function topBar() {
  return `<header class="top"><span class="crumb"><b>Aujourd’hui</b></span><span class="sp"></span>${pill()}${popover()}</header>`;
}

// ---------------------------------------------------------------- pages
function pageEmpty() {
  return `<div class="ph"><div><p class="eyebrow">Aujourd’hui · mercredi 9 décembre</p><h1>Bienvenue dans Marketing Studio</h1>
    <p class="lead">Claude écrit tes posts, l’app les met en forme et te les présente à l’heure prévue.</p></div></div>
    <section class="card first-card">
      <span class="first-ic">${ic('plus', 22)}</span>
      <div><h2>Crée ton premier projet</h2><p>Quatre questions : ce que c’est, où tu publies, ce que tu publies, ce que Claude peut lire. Deux minutes.</p></div>
      <button class="btn primary" data-act="wizard">${ic('sparkles', 14)} Commencer</button>
    </section>`;
}

const thumb = (bg, label) => `<span class="thumb" style="background:${bg}"><span class="th-l">${label}</span></span>`;

function pageDaily() {
  const copy = (k, label) => `<button class="btn sm" data-copy="${k}">${ic('copy', 13)} ${S.copied === k ? 'Copié' : label}</button>`;
  return `<div class="ph"><div><p class="eyebrow">Aujourd’hui · mardi 15 décembre</p><h1>1 contenu attend ton clic</h1>
    <p class="lead">Valide d’ici, ou ouvre un contenu pour le retoucher avec Claude. Tu publies toi-même : l’app te prépare le texte et les images.</p></div></div>
    <div class="two"><div>
      <section class="block"><h2>À publier maintenant <span class="c">1</span></h2>
        <div class="card todo-row hand">${thumb('linear-gradient(160deg,#f7c8da,#F07AA8)', 'Post image')}
          <div class="body"><span class="line"><span class="chip proj" style="--pc:#F07AA8">Écrivons une histoire</span><span class="net">IG</span><span class="stchip st-valider">18:00 · c’est l’heure</span></span>
            <span class="title">Le livre des CE1 de l’école Jean-Moulin est arrivé !</span>
            <span class="how-line main">${ic('phone', 13)}<span>Post image validé, à coller sur Instagram : la légende, puis l’image.</span></span>
            <span class="hand-acts">${copy('legende', 'Copier la légende')}<button class="btn sm">${ic('download', 13)} Enregistrer l’image</button><button class="btn sm quiet">${ic('link', 13)} Ouvrir Instagram</button><span class="sp"></span><button class="btn sm primary">${ic('check', 13)} C’est publié</button></span>
          </div></div>
      </section>
      <section class="block"><h2>À valider <span class="c">1</span></h2>
        <div class="card todo-row">${thumb('linear-gradient(160deg,#fde2b8,#f0a35e)', 'Carrousel')}
          <div class="body"><span class="line"><span class="chip proj" style="--pc:#F07AA8">Écrivons une histoire</span><span class="net">IG</span><span class="fmt muted">${ic('carousel', 12)} Carrousel · 6 images</span></span>
            <span class="title">5 étapes pour écrire un livre avec sa classe</span>
            <span class="how-line main">${ic('phone', 13)}<span>à publier jeudi à 18:00, depuis ton Mac ou ton téléphone</span></span></div>
          <span class="acts"><button class="btn sm primary">${ic('check', 13)} Valider</button><button class="btn sm">Ouvrir</button></span></div>
      </section>
      <section class="block"><h2>Aujourd’hui et demain</h2>
        <div class="timeline">
          <div class="tl"><span class="t">mar. 18:00</span><span>Le livre des CE1 de l’école Jean-Moulin est arrivé !</span><span class="stchip st-valider">À publier</span></div>
          <div class="tl"><span class="t">jeu. 18:00</span><span>5 étapes pour écrire un livre avec sa classe</span><span class="stchip st-brouillon">À valider</span></div>
        </div></section>
    </div>
    <aside class="aside-card card"><p class="eyebrow">Cette semaine</p><span>3 posts prévus : mar., jeu., sam. à 18:00</span>
      <span class="hint">Pas d’alerte « Aucun réseau connecté » : ce projet est en « Je publie moi-même ».</span></aside></div>`;
}

// ---------------------------------------------------------------- notes et dock
function notes() {
  if (!S.notes) return '';
  const li = (t) => `<li>${ic('check', 14)}<span>${t}</span></li>`;
  return `<div class="drawer-bg" data-act="notes"></div><aside class="drawer"><button class="btn icon quiet x" data-act="notes">${ic('x', 16)}</button>
    <p class="eyebrow">Maquette</p><h2>Ce qui change</h2>
    <h3>L’app s’ouvre tout de suite</h3><ul class="changes">
      ${li('Plus d’écran de bienvenue qui occupe tout : l’app s’ouvre sur Aujourd’hui, l’installation continue en fond.')}
      ${li('Une pastille dans la barre du haut, seulement quand quelque chose s’installe (avec le pourcentage) ou manque (en orange). Un clic : le détail, et le lien vers Réglages › Installation.')}
      ${li('Elle disparaît quand tout est prêt, avec un message. L’app revérifie quand on revient dans sa fenêtre : plus besoin de « Vérifier à nouveau » après le Terminal ; le moteur vidéo se lance seul dès que Node.js est là.')}
      ${li('Pendant l’installation, tout marche : seules les images finales des carrousels et les vidéos attendent le moteur.')}
    </ul>
    <h3>Le premier projet</h3><ul class="changes">
      ${li('Sans projet, la fenêtre « Ton premier projet » : 4 questions, une par écran, puis « C’est prêt » et les 3 choses à faire ensuite.')}
      ${li('« Plus tard » la ferme ; une carte sur Aujourd’hui la rouvre. Le + du rail garde la page Nouveau projet complète.')}
    </ul>
    <h3>« Je publie moi-même »</h3><ul class="changes">
      ${li('Nouveau choix à côté de « Je valide, l’app publie » et « L’app publie seule » : l’app n’envoie rien pour ce projet, même si un compte est connecté. Chaque post arrive dans Aujourd’hui à son heure, avec Copier la légende, Enregistrer l’image, C’est publié.')}
      ${li('Choix par défaut d’un premier projet, et sans vidéo (sauf pour un jeu) : rien à connecter, pas de moteur vidéo nécessaire pour commencer.')}
      ${li('Plus d’alerte « Aucun réseau connecté » ni « Vidéos muettes » pour un projet qui publie à la main et ne fait pas de vidéo. Claude sait que les posts seront collés à la main.')}
      ${li('Se change dans les Réglages du projet.')}
    </ul></aside>`;
}

function dock() {
  return `<div class="dock"><span class="tag">Maquette</span>${SCENES.map(([id, label]) => `<button class="${S.scene === id ? 'on' : ''}" data-scene="${id}">${label}</button>`).join('')}
    <span class="sep"></span><button class="${S.notes ? 'on' : ''}" data-act="notes">${ic('list', 13)} Ce qui change</button></div>`;
}

// ---------------------------------------------------------------- rendu
function render() {
  const wizard = (S.scene === 'premier' || S.scene === 'install' || S.scene === 'manque') && S.wz.open !== false;
  const focus = document.activeElement?.dataset?.wz;
  const caret = document.activeElement?.selectionStart;
  document.getElementById('app').innerHTML = `<div class="app">${rail()}${side()}
    <main class="zone">${topBar()}<div class="page">${hasProject() ? pageDaily() : pageEmpty()}</div></main></div>
    ${wizard ? WZ.render(S) : ''}${notes()}${dock()}${S.toast ? `<div class="pl-toast">${ic('check', 14)} ${esc(S.toast)}</div>` : ''}`;
  if (focus) {
    const el = document.querySelector(`[data-wz="${focus}"]`);
    el?.focus();
    if (caret != null && el?.setSelectionRange && el.type !== 'time') el.setSelectionRange(caret, caret);
  }
}

function goScene(id) {
  S.scene = id;
  S.pop = id === 'install' || id === 'manque';
  S.missing = id === 'manque';
  S.wz.open = id === 'plus-tard' ? false : true;
  if (id === 'premier' || id === 'install' || id === 'manque') {
    if (S.wz.step === 5) S.wz = WZ.blank();
    if (engineDone()) S.engine = 38;
  }
  render();
}

document.addEventListener('click', (ev) => {
  const t = ev.target;
  const scene = t.closest('[data-scene]')?.dataset.scene;
  if (scene) return goScene(scene);
  if (t.closest('.wz')) {
    const redraw = WZ.click(t, S, (how) => {
      if (how === 'later') goScene('plus-tard');
      else goScene('quotidien');
    });
    if (redraw) render();
    return;
  }
  const act = t.closest('[data-act]')?.dataset.act;
  if (act === 'pop') return ((S.pop = !S.pop), render());
  if (act === 'notes') return ((S.notes = !S.notes), render());
  if (act === 'wizard') {
    S.scene = 'premier';
    S.wz.open = true;
    return render();
  }
  if (act === 'copy-cmd') return ((S.copied = 'cmd'), render());
  if (act === 'fixed') {
    S.missing = false;
    S.copied = null;
    flash('Claude Code trouvé : Claude peut écrire');
    return;
  }
  const copy = t.closest('[data-copy]')?.dataset.copy;
  if (copy) {
    S.copied = copy;
    flash('Légende copiée : colle-la dans Instagram');
    return;
  }
  if (S.pop && !t.closest('.inst-pop')) {
    S.pop = false;
    render();
  }
});

document.addEventListener('input', (ev) => {
  if (ev.target.closest('.wz')) WZ.input(ev.target, S);
});

// Lien direct vers une situation : #install, #quotidien… ; #premier/3 ouvre la fenêtre à l'étape 3, déjà remplie.
const [hashScene, hashStep] = location.hash.slice(1).split('/');
if (SCENES.some(([id]) => id === hashScene)) goScene(hashScene);
else render();
if (hashStep) {
  document.querySelector('[data-wz-kind="activite"]')?.click();
  Object.assign(S.wz, { name: 'Écrivons une histoire', pitch: 'Des livres écrits par les élèves en classe, gratuits pour les écoles, pour les enseignants du primaire.', step: Number(hashStep) });
  render();
}
