/* Écran « Nouveau » de la maquette : gabarit puis logique. */
DC.define('Nouveau', `
<div style="box-sizing: border-box; padding: 28px 36px 48px; display: flex; flex-direction: column; gap: 22px; background: #0D0E12; color: #F1F2F4; font-family: Geist, -apple-system, sans-serif; font-size: 13.5px; line-height: 1.45">
  <div>
    <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #868B98">Nouveau projet</div>
    <h1 style="margin: 6px 0 0; font-size: 30px; line-height: 1.15; font-weight: 600; letter-spacing: -0.025em">Qu’est-ce qu’on fait connaître ?</h1>
    <p style="margin: 6px 0 0; max-width: 760px; font-size: 14px; color: #AEB2BD">Un jeu, un logiciel, toi, une activité ou une page : dis ce que c’est, où ça se passe et ce que Claude peut lire. OpenClaudia propose le reste, et tu changes ce que tu veux.</p>
  </div>

  <sc-if value="{{created}}" hint-placeholder-val="{{false}}">
    <section style="display: flex; flex-direction: column; gap: 12px; padding: 20px 22px; border-radius: 14px; border: 1px solid rgba(92,214,155,0.35); background: rgba(92,214,155,0.06); max-width: 760px">
      <h2 style="margin: 0; display: flex; align-items: center; gap: 9px; font-size: 16px; font-weight: 600"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5CD69B" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>{{nameOrDefault}} est créé</h2>
      <p style="margin: 0; font-size: 13.5px; line-height: 1.55; color: #D9DCE2">OpenClaudia lit les sources, puis ouvre l’assistant pour ses premières questions sur le positionnement. Les autres sections suivent, dans l’ordre proposé à droite.</p>
      <div style="display: flex; gap: 8px">
        <button class="ms-prim" onClick="{{cancel}}" style="height: 36px; padding: 0 16px; border: none; border-radius: 9px; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 13px; font-weight: 600">Retour au planning</button>
        <button class="ms-ghost" onClick="{{again}}" style="height: 36px; padding: 0 14px; border: 1px solid #2C2F38; border-radius: 9px; background: transparent; color: #C9CDD6; font: inherit; font-size: 13px">Créer un autre projet</button>
      </div>
    </section>
  </sc-if>

  <sc-if value="{{editing}}" hint-placeholder-val="{{true}}">
  <div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start">
    <div style="flex: 3 1 520px; min-width: 0; display: flex; flex-direction: column; gap: 14px">

      <section style="display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
        <h2 style="margin: 0; display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 600"><span style="font-family: 'Geist Mono', monospace; font-size: 11px; color: #868B98">01</span>Ce que c’est</h2>
        <div style="display: flex; flex-wrap: wrap; gap: 6px">
          <sc-for list="{{kinds}}" as="k" hint-placeholder-count="5">
            <button onClick="{{k.go}}" aria-pressed="{{k.on}}" style="height: 32px; padding: 0 12px; border-radius: 999px; font: inherit; font-size: 12.5px; font-weight: 500; cursor: pointer; border: 1px solid {{k.bd}}; background: {{k.bg}}; color: {{k.fg}}">{{k.label}}</button>
          </sc-for>
        </div>
        <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">En une phrase, pour qui et pourquoi
          <textarea value="{{desc}}" onChange="{{setDesc}}" rows="2" placeholder="Ex. : des livres écrits en classe, pour les enseignants du primaire" style="resize: vertical; padding: 10px 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font: inherit; font-size: 14px; line-height: 1.5"></textarea>
        </label>
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px">
          <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">Nom<input value="{{name}}" onChange="{{setName}}" placeholder="Le nom du projet, de la marque ou le tien" style="height: 38px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font: inherit; font-size: 14px"></label>
          <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">Langue des posts<select style="height: 38px; padding: 0 10px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font: inherit; font-size: 14px"><option>Français</option><option>English</option><option>Español</option></select></label>
        </div>
      </section>

      <section style="display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
        <div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 12px">
          <h2 style="margin: 0; display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 600"><span style="font-family: 'Geist Mono', monospace; font-size: 11px; color: #868B98">02</span>Où ça se passe</h2>
          <span style="font-size: 12.5px; color: #868B98">{{netsHint}}</span>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 6px">
          <sc-for list="{{nets}}" as="n" hint-placeholder-count="12">
            <button onClick="{{n.go}}" aria-pressed="{{n.on}}" style="height: 32px; padding: 0 12px; border-radius: 999px; font: inherit; font-size: 12.5px; font-weight: 500; display: flex; align-items: center; gap: 7px; cursor: pointer; border: 1px solid {{n.bd}}; background: {{n.bg}}; color: {{n.fg}}"><span style="font-family: 'Geist Mono', monospace; font-size: 10.5px">{{n.k}}</span>{{n.name}}</button>
          </sc-for>
          <sc-if value="{{customNetClosed}}" hint-placeholder-val="{{true}}"><button onClick="{{openCustomNet}}" style="height: 32px; padding: 0 12px; border-radius: 999px; border: 1px dashed #353843; background: transparent; color: #AEB2BD; font: inherit; font-size: 12.5px; cursor: pointer">+ Un autre réseau</button></sc-if>
          <sc-if value="{{customNetOpen}}" hint-placeholder-val="{{false}}"><span style="display: flex; gap: 6px"><input value="{{customNet}}" onChange="{{setCustomNet}}" aria-label="Nom du réseau" placeholder="Son nom" style="width: 150px; height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid #3A3D47; background: #0D0E12; color: #F1F2F4; font: inherit; font-size: 12.5px"><button onClick="{{addCustomNet}}" style="height: 32px; padding: 0 12px; border-radius: 999px; border: none; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer">Ajouter</button></span></sc-if>
        </div>
      </section>

      <section style="display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
        <div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 12px">
          <h2 style="margin: 0; display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 600"><span style="font-family: 'Geist Mono', monospace; font-size: 11px; color: #868B98">03</span>Ce que Claude peut lire</h2>
          <span style="font-size: 12.5px; color: #868B98">rien n’est obligatoire : un compte perso n’a pas de dossier de code</span>
        </div>
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 8px">
          <sc-for list="{{sources}}" as="so" hint-placeholder-count="6">
            <div style="display: flex; flex-direction: column; gap: 8px; padding: 11px 12px; border-radius: 11px; border: 1px solid {{so.bd}}; background: {{so.bg}}">
              <button onClick="{{so.go}}" aria-pressed="{{so.on}}" style="display: flex; align-items: center; gap: 9px; padding: 0; border: none; background: transparent; color: #F1F2F4; font: inherit; font-size: 13px; font-weight: 500; text-align: left; cursor: pointer">
                <span style="width: 16px; height: 16px; flex: none; border-radius: 5px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; border: 1.5px solid {{so.box}}; background: {{so.boxBg}}; color: #0D0E12"><sc-if value="{{so.on}}" hint-placeholder-val="{{false}}"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg></sc-if></span>
                {{so.label}}
              </button>
              <sc-if value="{{so.on}}" hint-placeholder-val="{{false}}"><input placeholder="{{so.placeholder}}" aria-label="{{so.label}}" style="height: 32px; padding: 0 10px; border-radius: 8px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font-family: {{so.font}}; font-size: 12.5px"></sc-if>
            </div>
          </sc-for>
        </div>
      </section>

      <section style="display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
        <h2 style="margin: 0; display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 600"><span style="font-family: 'Geist Mono', monospace; font-size: 11px; color: #868B98">04</span>Qui valide avant publication</h2>
        <div role="radiogroup" aria-label="Validation" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px">
          <sc-for list="{{modes}}" as="mo" hint-placeholder-count="3">
            <button role="radio" aria-checked="{{mo.on}}" onClick="{{mo.go}}" style="display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 11px 13px; border-radius: 11px; text-align: left; font: inherit; cursor: pointer; border: 1px solid {{mo.bd}}; background: {{mo.bg}}; color: #F1F2F4">
              <span style="display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600"><span style="width: 14px; height: 14px; border-radius: 50%; box-sizing: border-box; border: {{mo.ring}}"></span>{{mo.label}}</span>
              <span style="font-size: 12px; line-height: 1.45; color: #AEB2BD">{{mo.text}}</span>
            </button>
          </sc-for>
        </div>
        <sc-if value="{{isOther}}" hint-placeholder-val="{{false}}">
          <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD; max-width: 420px">Son adresse e-mail : elle reçoit un lien par post, et valide depuis son téléphone<input placeholder="prenom@exemple.fr" style="height: 36px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font: inherit; font-size: 13.5px"></label>
        </sc-if>
      </section>
    </div>

    <aside aria-label="Ce qu’OpenClaudia va préparer" style="flex: 2 1 320px; min-width: 0; position: sticky; top: 20px; display: flex; flex-direction: column; gap: 14px; padding: 18px 20px; border-radius: 14px; border: 1px solid #2E313B; background: #121318">
      <div>
        <div style="display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#C9CDD6" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 3v4M21 5h-4"></path></svg>Ce qu’OpenClaudia va préparer</div>
        <span style="font-size: 12px; color: #868B98">Calculé d’après tes réponses ; ajusté après lecture des sources.</span>
      </div>
      <div style="display: flex; flex-direction: column; border: 1px solid #24262E; border-radius: 11px; overflow: hidden">
        <sc-for list="{{plan}}" as="pl" hint-placeholder-count="5">
          <div style="display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-bottom: 1px solid #1F2128; opacity: {{pl.op}}">
            <span style="display: flex; align-items: center; justify-content: space-between; gap: 8px"><span style="font-size: 13px; font-weight: 600; text-decoration: {{pl.deco}}">{{pl.title}}</span><span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; color: #868B98; text-align: right">{{pl.skill}}</span></span>
            <span style="font-size: 12px; line-height: 1.45; color: #AEB2BD">{{pl.text}}</span>
          </div>
        </sc-for>
      </div>
      <div style="display: flex; flex-direction: column; gap: 10px">
        <sc-for list="{{facts}}" as="f" hint-placeholder-count="4">
          <div style="display: flex; flex-direction: column; gap: 2px">
            <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; letter-spacing: 0.08em; text-transform: uppercase; color: #7D8290">{{f.label}}</span>
            <span style="font-size: 13px; line-height: 1.45; color: {{f.fg}}">{{f.value}}</span>
          </div>
        </sc-for>
      </div>
      <div style="display: flex; gap: 8px; padding-top: 4px">
        <button class="ms-prim" onClick="{{create}}" style="flex: 1; height: 38px; border: none; border-radius: 9px; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 13.5px; font-weight: 600">Créer et lancer OpenClaudia</button>
        <button class="ms-ghost" onClick="{{cancel}}" style="height: 38px; padding: 0 14px; border: 1px solid #2C2F38; border-radius: 9px; background: transparent; color: #AEB2BD; font: inherit; font-size: 13px">Annuler</button>
      </div>
    </aside>
  </div>
  </sc-if>
</div>
`, function (DCLogic) {
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { kind: null, desc: '', name: '', nets: [], netsTouched: false, sources: [], mode: 'me', created: false, customNets: [], customNet: '', customNetOpen: false };
  }
  renderVals() {
    const s = this.state;
    const KINDS = [
      ['jeu', 'Un jeu', 'Mon jeu d’enquête sort sur mobile : je veux des joueurs qui reviennent chaque jour.', ['TT', 'IG', 'YT'], ['code', 'site', 'media'], 'Téléchargements, puis joueurs qui reviennent'],
      ['logiciel', 'Une app ou un logiciel', 'Un outil open source pour les développeurs qui utilisent Claude Code.', ['X', 'RD', 'LI'], ['code'], 'Installations ou inscriptions'],
      ['perso', 'Toi, ta marque perso', 'Moi, développeur indé : je raconte ce que je construis avec Claude.', ['LI'], ['other', 'old'], 'Abonnés et messages reçus'],
      ['activite', 'Une activité, une boutique', 'Des livres écrits en classe, pour les enseignants du primaire.', ['IG', 'FB'], ['site', 'media'], 'Demandes, inscriptions ou commandes'],
      ['page', 'Une page, une communauté', 'Une page Instagram autour de l’écriture et des histoires.', ['IG'], ['media', 'old'], 'Abonnés et partages']
    ];
    const NETS = [['LI', 'LinkedIn'], ['IG', 'Instagram'], ['FB', 'Facebook'], ['TH', 'Threads'], ['TT', 'TikTok'], ['YT', 'YouTube'], ['X', 'X'], ['BS', 'Bluesky'], ['MA', 'Mastodon'], ['PI', 'Pinterest'], ['RD', 'Reddit'], ['TG', 'Telegram'], ['DC', 'Discord'], ['WA', 'WhatsApp'], ['NL', 'Newsletter'], ['WEB', 'Site ou blog']].concat(s.customNets.map((n) => [n.slice(0, 2).toUpperCase(), n]));
    const SOURCES = [
      ['code', 'Un dossier de code', '~/Perso/mon-projet', true], ['site', 'Un site web', 'https://…', true], ['media', 'Des photos et vidéos', 'un dossier, ou glisse des fichiers', false],
      ['docs', 'Des documents', 'PDF, plaquette, présentation', false], ['old', 'Tes anciens posts', 'export Instagram ou LinkedIn', false], ['other', 'Un de tes autres projets', this.props.install === 'eh' ? 'ses posts, ses bilans, ses nouveautés' : 'Qui a tué le Roi ?, Odyssea…', false]
    ];
    const K = KINDS.find((k) => k[0] === s.kind);
    const kinds = KINDS.map(([id, label, example, nets, srcs]) => {
      const on = s.kind === id;
      return {
        label, on, bd: on ? '#F1F2F4' : '#2C2F38', bg: on ? '#F1F2F4' : 'transparent', fg: on ? '#0D0E12' : '#C9CDD6',
        go: () => this.setState((st) => ({
          kind: id,
          desc: !st.desc || KINDS.some((k) => k[2] === st.desc) ? example : st.desc,
          nets: st.netsTouched ? st.nets : nets.slice(),
          sources: st.sources.length ? st.sources : srcs.slice()
        }))
      };
    });
    const has = (k) => s.nets.indexOf(k) >= 0;
    const nets = NETS.map(([k, name]) => {
      const custom = s.customNets.indexOf(name) >= 0;
      const on = has(k) || custom;
      return { k, name, on, bd: on ? '#F1F2F4' : '#2C2F38', bg: on ? '#1C1E25' : 'transparent', fg: on ? '#F1F2F4' : '#868B98', go: custom ? () => this.setState((st) => ({ customNets: st.customNets.filter((x) => x !== name) })) : () => this.setState((st) => ({ netsTouched: true, nets: on ? st.nets.filter((x) => x !== k) : st.nets.concat([k]) })) };
    });
    const sources = SOURCES.map(([id, label, placeholder, mono]) => {
      const on = s.sources.indexOf(id) >= 0;
      return { label, placeholder, on, font: mono ? "'Geist Mono', monospace" : 'inherit', bd: on ? '#3A3D47' : '#24262E', bg: on ? '#1A1C22' : 'transparent', box: on ? '#F1F2F4' : '#4A4E5B', boxBg: on ? '#F1F2F4' : 'transparent', go: () => this.setState((st) => ({ sources: on ? st.sources.filter((x) => x !== id) : st.sources.concat([id]) })) };
    });
    const modes = [['auto', 'L’app publie seule', 'Les posts partent à l’heure prévue.'], ['me', 'Je valide chaque post', 'Rien ne part sans ton accord.'], ['other', 'Une autre personne valide', 'Elle reçoit un lien sur son téléphone.']].map(([id, label, text]) => {
      const on = s.mode === id;
      return { label, text, on, bd: on ? '#F1F2F4' : '#2C2F38', bg: on ? '#1C1E25' : 'transparent', ring: on ? '4px solid #F1F2F4' : '1.5px solid #4A4E5B', go: () => this.setState({ mode: id }) };
    });

    const social = ['IG', 'TT', 'YT', 'FB', 'PI', 'TH'].some(has);
    const contentSkills = ['content-calendar'].concat(has('LI') ? ['linkedin-content'] : [], social ? ['social-content'] : [], has('RD') ? ['reddit-marketing'] : [], has('NL') ? ['newsletter'] : [], has('X') || has('BS') || has('MA') ? ['thread-writer'] : [], has('WEB') ? ['write-blog'] : []);
    const launches = s.kind === 'jeu' || s.kind === 'logiciel';
    const plan = [
      ['Positionnement', s.kind === 'perso' ? 'icp-builder' : 'product-marketing, icp-builder', s.kind === 'perso' ? 'Qui doit te lire, ce que tu leur apportes, ce que tu ne dis jamais.' : 'Pour qui, en quoi c’est différent, et 3 promesses avec leurs preuves.', true],
      ['Stratégie de contenu', contentSkills.join(', '), 'Piliers, rythme et formats, réseau par réseau.', true],
      ['Lancement', 'launch-strategy', launches ? 'Le plan de la sortie, phase par phase.' : 'Pas proposé : rien à lancer pour l’instant. Tu pourras l’ajouter.', launches],
      ['Croissance', 'growth-strategy', 'La métrique qui compte et les expériences à tenter.', true],
      ['Calendrier et bilan', 'content-calendar', 'La réserve d’idées, puis un bilan chaque semaine.', true]
    ].map(([title, skill, text, on]) => ({ title, skill, text, op: on ? 1 : 0.5, deco: on ? 'none' : 'line-through' }));

    const F = { LI: ['Post texte', 'Carrousel PDF'], IG: ['Carrousel', 'Photo', 'Reel'], FB: ['Post', 'Photo'], TT: ['Vidéo 9:16'], YT: ['Vidéo 9:16'], X: ['Post court', 'Thread'], TH: ['Post court'], BS: ['Post court', 'Thread'], MA: ['Post court', 'Thread'], RD: ['Post de discussion'], PI: ['Épingle'], TG: ['Message de chaîne'], DC: ['Annonce'], WA: ['Message de chaîne'], NL: ['Lettre'], WEB: ['Article'] };
    const formats = [];
    s.nets.forEach((k) => (F[k] || []).forEach((f) => { if (formats.indexOf(f) < 0) formats.push(f); }));
    const videoAtelier = formats.some((f) => /Vidéo|Reel/.test(f));
    const postAtelier = formats.some((f) => !/Vidéo|Reel/.test(f));
    const facts = [
      ['Formats', formats.length ? formats.join(' · ') + (s.customNets.length ? ' · ' + s.customNets.join(', ') + ' : à préciser avec Claude' : '') : s.customNets.length ? s.customNets.join(', ') + ' : à préciser avec Claude' : 'choisis au moins un réseau', formats.length || s.customNets.length ? '#E3E5EA' : '#868B98'],
      ['Atelier', videoAtelier && postAtelier ? 'Montage vidéo et éditeur de posts' : videoAtelier ? 'Montage vidéo' : postAtelier ? 'Éditeur de posts et de carrousels' : '—', '#E3E5EA'],
      ['Objectif proposé', K ? K[5] : 'dépend de ce que c’est', K ? '#E3E5EA' : '#868B98'],
      ['Validation', s.mode === 'auto' ? 'L’app publie seule' : s.mode === 'me' ? 'Tu valides chaque post' : 'Une autre personne valide, par un lien', '#E3E5EA']
    ].map(([label, value, fg]) => ({ label, value, fg }));

    return {
      kinds, nets, sources, modes, plan, facts, desc: s.desc, name: s.name, isOther: s.mode === 'other',
      netsHint: s.nets.length + s.customNets.length ? (s.nets.length + s.customNets.length) + ' réseau' + (s.nets.length + s.customNets.length > 1 ? 'x' : '') + ' : les comptes se connectent ensuite dans Réglages › Réseaux et comptes' : 'choisis où le projet publie',
      customNetOpen: s.customNetOpen, customNetClosed: !s.customNetOpen, customNet: s.customNet,
      openCustomNet: () => this.setState({ customNetOpen: true }),
      setCustomNet: (e) => this.setState({ customNet: e.target.value }),
      addCustomNet: () => { const n = s.customNet.trim(); if (n) this.setState((st) => ({ customNets: st.customNets.concat([n]), customNet: '', customNetOpen: false })); },
      setDesc: (e) => this.setState({ desc: e.target.value }), setName: (e) => this.setState({ name: e.target.value }),
      created: s.created, editing: !s.created, nameOrDefault: s.name || 'Le projet',
      create: () => this.setState({ created: true }),
      again: () => this.setState({ kind: null, desc: '', name: '', nets: [], netsTouched: false, sources: [], mode: 'me', created: false, customNets: [], customNet: '', customNetOpen: false }),
      cancel: () => { if (this.props.onCancel) this.props.onCancel(); }
    };
  }
}
return Component;
});
