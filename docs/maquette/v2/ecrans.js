/*
 * Écrans de la maquette hors éditeur : Aujourd'hui, Planning, Claude, Réglages, et la Vue d'ensemble
 * d'un projet. Contenus, Créer, Stratégie et les pages simples sont dans contenus.js.
 */
const X = (function () {
  const step = (id) => D.steps.find((s) => s.id === id);
  const stchip = (id, extra) => `<span class="stchip st-${id}">${esc(step(id)?.one ?? 'Échec')}${extra ? ` · ${esc(extra)}` : ''}</span>`;
  const fmt = (f) => `<span class="fmt">${ic(D.formats[f].icon, 13)}${D.formats[f].label}</span>`;
  const nets = (list) => list.map((n) => `<span class="net" title="${D.nets[n]}">${n.toUpperCase()}</span>`).join('');
  const how = (c) =>
    c.how === 'auto' ? `<span class="how auto">${ic('bolt', 12)} part tout seul</span>` : c.how === 'main' ? `<span class="how main">${ic('phone', 12)} à publier depuis ton téléphone</span>` : '';
  const thumb = (c) =>
    c.img ? `<span class="thumb" style="background-image:url('${c.img}')"></span>` : `<span class="thumb txt">${esc(c.excerpt ?? '')}</span>`;
  const open = (c) => `#/p/${c.p}/editeur/${c.f}`;
  const proj = (id) => D.projects[id];
  const projChip = (id) => `<span class="chip proj" style="--pc:${proj(id).color}">${esc(proj(id).name)}</span>`;

  // ---------------------------------------------------------------- Aujourd'hui
  const WHY = { carrousel: 'Instagram ne publie pas encore les carrousels tout seul', story: 'Instagram ne pose pas le sondage par son API' };

  function todoRow(c) {
    const state = S.done[c.id];
    if (state === 'gone') {
      return `<div class="card todo-row done"><div class="body"><span>« ${esc(c.title)} » écarté.</span></div><button class="btn sm" data-act="annuler" data-id="${c.id}">Annuler</button></div>`;
    }
    const going = c.how === 'auto' ? `part ${c.when} tout seul, dès que tu valides` : `à publier ${c.when} depuis ton téléphone : ${WHY[c.f] ?? ''}`;
    const acts =
      state === 'ok'
        ? `${stchip('programme', c.when)}<button class="btn sm quiet" data-act="annuler" data-id="${c.id}">Annuler</button>`
        : `<button class="btn sm primary" data-act="valider" data-id="${c.id}">${ic('check', 13)} Valider</button>
           <button class="btn sm" data-go="${open(c)}">Ouvrir</button>
           <button class="btn sm danger" data-act="ecarter" data-id="${c.id}">Écarter</button>`;
    return `<div class="card todo-row ${state === 'ok' ? 'done' : ''}">${thumb(c)}
      <div class="body"><div class="line">${projChip(c.p)}${fmt(c.f)}${nets(c.nets)}</div>
        <span class="title">${esc(c.title)}</span>
        ${c.meta ? `<div class="line hint">${esc(c.meta)}</div>` : ''}<div class="how-line ${c.how}">${c.how === 'auto' ? ic('bolt', 13) : ic('phone', 13)}<span>${esc(going)}</span></div></div>
      <div class="acts">${acts}</div></div>`;
  }

  function aujourdhui() {
    const waiting = D.contents.filter((c) => c.step === 'valider');
    const left = waiting.filter((c) => !S.done[c.id]).length;
    const hand = D.byHand.map((h) => `<div class="card todo-row">${thumb(h)}
        <div class="body"><div class="line">${projChip(h.p)}${fmt(h.f)}<span class="net">TT</span></div>
          <span class="title">${esc(h.title)}</span><div class="how-line main">${ic('phone', 13)}<span>${esc(h.when)} · ${esc(h.what)}</span></div></div>
        <div class="acts"><button class="btn sm">Fait</button><button class="btn sm quiet" data-go="#/p/${h.p}/editeur/${h.f}">Ouvrir</button></div></div>`).join('');
    const fix = D.toFix.map((f) => `<div class="card fix"><span class="ic-box">${ic(f.icon, 17)}</span>
        <div class="body" style="flex:1"><strong>${esc(f.title)}</strong><div class="hint">${esc(f.text)}</div></div>
        <button class="btn sm">${esc(f.cta)}</button></div>`).join('');
    const line = (t, c, st, extra) => `<div class="tl"><span class="t">${t}</span>
        <span style="display:flex;gap:8px;align-items:center;min-width:0">${projChip(c.p)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.title)}</span></span>
        <span style="display:flex;gap:8px;align-items:center">${extra ?? ''}${st}</span></div>`;
    const byId = (id) => D.contents.find((c) => c.id === id);
    const tl = [
      line('auj. 18:00', byId('e7'), stchip('publie'), `<span class="hint">${ic('eye', 12)} 4 vues</span>`),
      line('mar. 08:00', byId('marketing'), S.done.marketing === 'ok' ? stchip('programme') : stchip('valider'), how(byId('marketing'))),
      line('mar. 12:00', byId('cadeaux'), S.done.cadeaux === 'ok' ? stchip('programme') : stchip('valider'), how(byId('cadeaux'))),
      line('mar. 17:00', byId('vote'), S.done.vote === 'ok' ? stchip('programme') : stchip('valider'), how(byId('vote'))),
      line('mar. 18:00', byId('e8'), stchip('programme'), how(byId('e8'))),
    ].join('');
    return `<div class="ph"><div><div class="eyebrow">Aujourd’hui · lundi 7 décembre</div>
        <h1>${left ? `${left} contenu${left > 1 ? 's' : ''} attendent ton clic` : 'Rien à valider : tout part tout seul'}</h1>
        <p class="lead">Tout le reste part tout seul. Valide d’ici, ou ouvre un contenu pour le retoucher avec Claude.</p></div></div>
      <div class="two"><div>
        <section class="block" style="margin-top:0"><h2>À valider <span class="c">${left}</span></h2><div class="todo">${waiting.map(todoRow).join('')}</div></section>
        <section class="block"><h2>À publier depuis ton téléphone <span class="c">${D.byHand.length}</span></h2><div class="todo">${hand}</div></section>
        <section class="block"><h2>À régler <span class="c">${D.toFix.length}</span></h2><div class="todo">${fix}</div></section>
        <section class="block"><h2>Aujourd’hui et demain</h2><div class="timeline">${tl}</div></section>
      </div>
      <aside style="display:flex;flex-direction:column;gap:12px">
        <div class="card aside-card"><div class="eyebrow">Cette semaine</div>
          <div style="font-size:22px;font-weight:600">13 contenus</div>
          <div class="hint">1 publié · 9 programmés · 3 à valider · aucun échec</div>
          <button class="btn sm" data-go="#/planning">${ic('calendar', 13)} Voir le planning</button></div>
        <div class="card aside-card"><div class="eyebrow">Commentaires</div>
          <div class="hint">Aucune réponse à relire. Claude répond seul aux questions simples (Réglages › Commentaires).</div></div>
      </aside></div>`;
  }

  // ---------------------------------------------------------------- Planning
  function planning() {
    const days = ['lun. 7', 'mar. 8', 'mer. 9', 'jeu. 10', 'ven. 11', 'sam. 12', 'dim. 13'];
    const cols = days.map((d) => {
      const items = D.contents.filter((c) => c.when && c.when.startsWith(d + ' ')).sort((a, b) => a.when.localeCompare(b.when)).map((c) => `<button class="kc" data-go="${open(c)}" style="--pc:${proj(c.p).color};border-left:3px solid var(--pc)">
          <div class="m"><span class="mono">${esc(c.when.split(' · ')[1])}</span>${ic(D.formats[c.f].icon, 12)}${nets(c.nets)}</div><div class="tt">${esc(c.title)}</div>
          <div class="m">${stchip(S.done[c.id] === 'ok' ? 'programme' : c.step)}${c.step === 'programme' || S.done[c.id] === 'ok' ? how(c).replace('à publier depuis ton téléphone', 'à la main') : ''}</div></button>`).join('');
      return `<div class="col"><div class="col-head"><div class="row">${d}</div></div>${items || '<span class="hint" style="padding:4px">—</span>'}</div>`;
    }).join('');
    return `<div class="ph"><div><div class="eyebrow">Planning · tous les projets</div><h1>7 décembre – 13 décembre</h1>
        <p class="lead">Un clic ouvre le contenu dans son éditeur. Les statuts sont ceux de Contenus.</p></div>
        <button class="btn icon">${ic('chevL', 15)}</button><button class="btn">Cette semaine</button><button class="btn icon">${ic('chevR', 15)}</button></div>
      <div class="board" style="grid-template-columns:repeat(7,minmax(150px,1fr))">${cols}</div>`;
  }

  // ---------------------------------------------------------------- Claude et Réglages
  function claude() {
    const ideas = ['Quelles sont les 3 actions marketing les plus utiles cette semaine ?', 'Fais le point sur la file de chaque projet', 'Comment trouver mes premiers joueurs sur Reddit sans passer pour du spam ?', 'Propose un plan de lancement pour Odyssea'];
    return `<div style="max-width:840px;margin:0 auto;display:flex;flex-direction:column;gap:16px;min-height:100%">
      <div><div class="eyebrow">Claude · méthodes OpenClaudia</div><h1>Tout le studio</h1>
      <p class="lead">Pose une question marketing ou demande une tâche : Claude choisit la bonne méthode OpenClaudia et lit tes projets.</p></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${ideas.map((i) => `<button class="card" style="padding:12px 14px;text-align:left">${esc(i)}</button>`).join('')}</div>
      <span style="flex:1"></span>${E.composer()}</div>`;
  }

  function reglages() {
    const sub = S.route.sub || 'comptes';
    if (sub === 'claude') {
      const cmds = ['ls *', 'python3 *', 'date *', 'cp *', 'git log *', 'grep *'];
      return `<div class="eyebrow">Réglages · ce Mac</div><h1>Claude</h1>
        <p class="lead">Comment Claude travaille, dans toutes les conversations : l’assistant, la création et les éditeurs.</p>
        <div class="card sketch" style="max-width:760px;margin-top:20px;display:flex;flex-direction:column;gap:16px">
          <label class="field">Modèle<select><option>Automatique : Claude choisit</option><option>Opus 5.5</option><option>Sonnet 5.5</option><option>Haiku 5.5</option></select></label>
          <label class="field">Quand Claude veut modifier un contenu ou un fichier<select><option>Il modifie directement</option><option>Il me demande avant</option><option>Il propose un plan d’abord</option></select></label>
          <div class="field">Commandes qu’il lance sans demander
            <div style="display:flex;flex-wrap:wrap;gap:6px">${cmds.map((c) => `<span class="chip mono">${esc(c)} ${ic('x', 11)}</span>`).join('')}</div></div>
        </div>`;
    }
    if (sub !== 'comptes') {
      const t = { commentaires: 'Commentaires', auto: 'Automatisation' }[sub];
      return `<div class="eyebrow">Réglages · ce Mac</div><h1>${t}</h1>${N.inline(sub === 'auto' ? 'reglages-auto' : 'reglages-commentaires')}`;
    }
    const rows = [
      ['YouTube', 'quiatueleroi', 'Qui a tué le Roi ?', true, 'Part tout seul'],
      ['YouTube', 'ailleaume-labs', 'Odyssea', false, 'Part tout seul'],
      ['TikTok', 'quiatueleroi', 'Qui a tué le Roi ?', true, 'Brouillon à finir sur le téléphone'],
      ['Instagram', 'quiatueleroi', 'Qui a tué le Roi ?', true, 'Part tout seul (vidéos, stories sans sticker)'],
      ['LinkedIn', 'Thomas Ailleaume', 'Thomas Ailleaume', true, 'Part tout seul'],
    ];
    return `<div class="eyebrow">Réglages · ce Mac</div><h1>Comptes et réseaux</h1>
      <p class="lead">Le seul endroit où l’on relie un compte. Chaque projet choisit ensuite lequel utiliser, dans ses propres réglages.</p>
      <table class="mix card" style="margin-top:20px;max-width:980px"><tr><th>Réseau</th><th>Compte</th><th>Utilisé par</th><th>Comment ça part</th><th></th></tr>
      ${rows.map(([n, a, p, ok, m]) => `<tr><td><strong>${n}</strong></td><td>${esc(a)}</td><td>${esc(p)}</td><td class="muted">${esc(m)}</td>
        <td style="text-align:right">${ok ? '<span class="stchip st-publie">Relié</span>' : '<button class="btn sm primary">Relier</button>'}</td></tr>`).join('')}</table>`;
  }

  // ---------------------------------------------------------------- Vue d'ensemble d'un projet
  function vue(p) {
    const mine = D.contents.filter((c) => c.p === p.id);
    const waiting = mine.filter((c) => c.step === 'valider');
    const next = mine.find((c) => c.step === 'programme');
    const todo = waiting.map((c) => `<div class="tl"><span class="t">${esc(c.when ?? '')}</span><span>${fmt(c.f)} · ${esc(c.title)}</span>
        <span style="display:flex;gap:6px">${stchip('valider')}<button class="btn sm" data-go="${open(c)}">Ouvrir</button></span></div>`).join('');
    const sources = p.id === 'ta' ? ['Médiathèque · à déposer', 'Tes autres projets', 'Fiche produit'] : ['Dossier du code', 'Sites', 'Documents', 'Fiche produit', 'Médiathèque · 1 à analyser'];
    return `<div class="card hero"><div class="eyebrow">${esc(p.line)}</div><h1 style="font-size:24px">${esc(p.name)}</h1>
        <p class="lead">${p.id === 'ta' ? 'Le profil LinkedIn de Thomas : des posts tech et IA, trois fois par semaine.' : 'Un jeu d’enquête logique : tu places les suspects dans le château grâce aux indices, puis tu démasques celui qui ment.'}</p></div>
      <section class="block"><h2>Ce qui attend ton clic <span class="c">${waiting.length}</span></h2>
        ${waiting.length ? `<div class="timeline">${todo}</div>` : '<p class="hint">Rien : tout part tout seul.</p>'}</section>
      <div class="stats">
        <div class="card stat"><div class="k">Programmés</div><div class="v">${p.id === 'qr' ? '37' : mine.filter((c) => c.step === 'programme').length}</div><div class="s">${p.id === 'qr' ? 'jusqu’au 10 janv.' : 'cette semaine'}</div></div>
        <div class="card stat"><div class="k">Publiés · 30 j</div><div class="v">${p.id === 'qr' ? 11 : 2}</div><div class="s">${p.id === 'qr' ? 'chaque jour à 18:00' : 'mar, mer, jeu à 08:00'}</div></div>
        <div class="card stat"><div class="k">Prochain</div><div class="v" style="font-size:14px">${esc(next?.title ?? '—')}</div><div class="s">${esc(next?.when ?? '')}</div></div>
        <div class="card stat"><div class="k">Stratégie</div><div class="v">${p.strategy} / 5</div><div class="s">${p.strategy === 5 ? 'à jour le 29 nov.' : `<a href="#/p/${p.id}/strategie">Construire avec Claude</a>`}</div></div>
      </div>
      <section class="block"><h2>Ce que Claude lit pour écrire</h2>
        <div style="display:flex;flex-wrap:wrap;gap:8px">${sources.map((s) => `<span class="chip">${esc(s)}</span>`).join('')}<button class="chip">${ic('plus', 12)} Ajouter une source</button></div></section>`;
  }

  return {
    stchip, fmt, nets, how, thumb, open, projChip,
    global(view) {
      return { aujourdhui, planning, claude, reglages }[view]?.() ?? aujourdhui();
    },
    project(p, page) {
      if (page === 'vue') return vue(p);
      return C.page(p, page);
    },
  };
})();
