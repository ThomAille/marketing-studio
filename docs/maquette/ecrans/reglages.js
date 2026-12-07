/* Écran « Reglages » de la maquette : gabarit puis logique. */
DC.define('Reglages', `
<div style="box-sizing: border-box; padding: 28px 36px 48px; display: flex; flex-direction: column; gap: 20px; background: #0D0E12; color: #F1F2F4; font-family: Geist, -apple-system, sans-serif; font-size: 13.5px; line-height: 1.45; max-width: 980px">
  <div>
    <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #868B98">{{eyebrow}}</div>
    <h1 style="margin: 6px 0 0; font-size: 30px; line-height: 1.15; font-weight: 600; letter-spacing: -0.025em">{{title}}</h1>
    <p style="margin: 6px 0 0; max-width: 700px; font-size: 14px; color: #AEB2BD">{{lead}}</p>
  </div>

  <sc-if value="{{isNetworks}}" hint-placeholder-val="{{true}}">
    <div style="display: flex; flex-wrap: wrap; gap: 8px">
      <sc-for list="{{summary}}" as="x" hint-placeholder-count="2">
        <span style="display: flex; align-items: center; gap: 7px; height: 28px; padding: 0 11px; border-radius: 999px; border: 1px solid #24262E; background: #15161C; font-size: 12.5px; color: #C9CDD6"><span style="width: 7px; height: 7px; border-radius: 50%; background: {{x.c}}"></span>{{x.text}}</span>
      </sc-for>
    </div>

    <section aria-label="Tes comptes" style="display: flex; flex-direction: column; gap: 12px">
      <h2 style="margin: 0; font-size: 15px; font-weight: 600">Tes comptes</h2>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(440px, 1fr)); gap: 12px">
        <sc-for list="{{inUse}}" as="n" hint-placeholder-count="4">
          <section style="display: flex; flex-direction: column; gap: 12px; padding: 16px 18px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
            <div style="display: flex; align-items: center; gap: 12px">
              <span style="width: 36px; height: 36px; border-radius: 10px; flex: none; display: flex; align-items: center; justify-content: center; font-family: 'Geist Mono', monospace; font-size: 11.5px; font-weight: 600; background: #1C1E25; color: #E3E5EA">{{n.k}}</span>
              <span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><span style="font-size: 14.5px; font-weight: 600">{{n.name}}</span><span style="font-size: 12px; color: #868B98">{{n.route}}</span></span>
              <span style="display: flex; align-items: center; gap: 6px; font-size: 12px; white-space: nowrap; color: {{n.c}}"><span style="width: 7px; height: 7px; border-radius: 50%; background: {{n.c}}"></span>{{n.state}}</span>
            </div>
            <div style="display: flex; flex-direction: column; border-radius: 10px; border: 1px solid #22242B; overflow: hidden">
              <sc-for list="{{n.accounts}}" as="a" hint-placeholder-count="2">
                <div style="display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-bottom: 1px solid #1F2128; background: #111217">
                  <div style="display: flex; align-items: center; gap: 10px">
                    <span style="display: flex; gap: 3px; flex: none"><sc-for list="{{a.dots}}" as="dt" hint-placeholder-count="1"><span style="width: 7px; height: 7px; border-radius: 2px; background: {{dt}}"></span></sc-for></span>
                    <span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><span style="font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{a.account}}</span><span style="font-size: 11.5px; color: #868B98">{{a.projects}}</span></span>
                    <sc-if value="{{a.hasCta}}" hint-placeholder-val="{{true}}"><button onClick="{{a.go}}" style="height: 28px; padding: 0 10px; border-radius: 7px; font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap; border: 1px solid {{a.bd}}; background: {{a.bg}}; color: {{a.fg}}">{{a.cta}}</button></sc-if>
                  </div>
                  <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px">
                    <div role="group" aria-label="{{a.groupLabel}}" style="display: flex; gap: 2px; padding: 2px; border-radius: 8px; background: #0D0E12; border: 1px solid #22242B">
                      <sc-for list="{{a.opts}}" as="o" hint-placeholder-count="3">
                        <button onClick="{{o.go}}" aria-pressed="{{o.on}}" title="{{o.title}}" style="height: 24px; padding: 0 9px; border-radius: 6px; border: none; font: inherit; font-size: 11.5px; font-weight: 500; white-space: nowrap; cursor: {{o.cursor}}; background: {{o.bg}}; color: {{o.fg}}">{{o.label}}</button>
                      </sc-for>
                    </div>
                    <span style="flex: 1 1 160px; font-size: 11.5px; line-height: 1.4; color: #A3A8B4">{{a.note}}</span>
                  </div>
                </div>
              </sc-for>
            </div>
            <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px">
              <button onClick="{{n.addAccount}}" style="height: 28px; padding: 0 10px; border-radius: 7px; border: 1px dashed #353843; background: transparent; color: #AEB2BD; font: inherit; font-size: 12px; cursor: pointer">+ Ajouter un compte {{n.name}}</button>
              <sc-if value="{{n.hasWarn}}" hint-placeholder-val="{{false}}"><span style="flex: 1 1 220px; font-size: 12px; line-height: 1.5; color: #F2C66E">{{n.warn}}</span></sc-if>
            </div>
          </section>
        </sc-for>
      </div>
    </section>

    <section aria-label="Ajouter un réseau" style="display: flex; flex-direction: column; gap: 4px; padding: 18px 20px 14px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
      <div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 12px; padding-bottom: 10px">
        <h2 style="margin: 0; font-size: 15px; font-weight: 600">Ajouter un réseau</h2>
        <span style="font-size: 12.5px; color: #868B98">Chaque réseau accepte les posts à sa façon : l’app te dit d’avance comment elle y publiera.</span>
      </div>
      <sc-for list="{{groups}}" as="g" hint-placeholder-count="4">
        <div style="display: flex; flex-wrap: wrap; gap: 10px 18px; padding: 14px 0; border-top: 1px solid #1F2128">
          <div style="flex: 0 0 200px; display: flex; flex-direction: column; gap: 4px">
            <span style="display: flex; align-items: baseline; gap: 8px; font-size: 13.5px; font-weight: 600"><span style="font-family: 'Geist Mono', monospace; font-size: 11px; font-weight: 500; color: #868B98">{{g.n}}</span>{{g.title}}</span>
            <span style="font-size: 12px; line-height: 1.45; color: #868B98">{{g.note}}</span>
          </div>
          <div style="flex: 1 1 400px; display: flex; flex-wrap: wrap; align-content: flex-start; gap: 8px">
            <sc-for list="{{g.items}}" as="t" hint-placeholder-count="3">
              <button class="rg-tile" onClick="{{t.go}}" aria-label="{{t.aria}}" style="width: 200px; box-sizing: border-box; display: flex; align-items: center; gap: 9px; padding: 8px 10px; border-radius: 10px; font: inherit; text-align: left; cursor: {{t.cursor}}; border: 1px solid {{t.bd}}; background: {{t.bg}}; color: #F1F2F4">
                <span style="width: 28px; height: 28px; border-radius: 8px; flex: none; display: flex; align-items: center; justify-content: center; font-family: 'Geist Mono', monospace; font-size: 10px; font-weight: 600; background: #1C1E25; color: #D9DCE2">{{t.k}}</span>
                <span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><span style="font-size: 13px; font-weight: 500">{{t.name}}</span><span style="font-size: 11px; line-height: 1.3; color: #868B98">{{t.sub}}</span></span>
                <span style="font-size: 11px; white-space: nowrap; color: {{t.stateFg}}">{{t.state}}</span>
              </button>
            </sc-for>
          </div>
        </div>
      </sc-for>
      <div style="padding-top: 12px; border-top: 1px solid #1F2128">
        <sc-if value="{{customClosed}}" hint-placeholder-val="{{true}}">
          <button onClick="{{openCustom}}" style="width: 100%; height: 40px; border-radius: 10px; border: 1px dashed #353843; background: transparent; color: #C9CDD6; font: inherit; font-size: 13px; font-weight: 500; cursor: pointer">+ Un réseau qui n’est pas dans la liste</button>
        </sc-if>
        <sc-if value="{{customOpen}}" hint-placeholder-val="{{false}}">
          <div style="display: flex; flex-direction: column; gap: 12px; padding: 14px 16px; border-radius: 12px; border: 1px solid #2E313B; background: #111217">
            <span style="font-size: 13.5px; font-weight: 600">Un réseau qui n’est pas dans la liste</span>
            <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px">
              <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">Son nom<input value="{{custom.name}}" onChange="{{setCustomName}}" placeholder="Par exemple : Substack, Tumblr, un forum" style="height: 34px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font: inherit; font-size: 13px"></label>
              <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">L’adresse de ton compte<input value="{{custom.url}}" onChange="{{setCustomUrl}}" placeholder="https://…" style="height: 34px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font-family: 'Geist Mono', monospace; font-size: 12.5px"></label>
            </div>
            <div style="display: flex; flex-direction: column; gap: 6px">
              <span style="font-size: 12.5px; color: #AEB2BD">Comment l’app y publie</span>
              <sc-for list="{{customModes}}" as="cm" hint-placeholder-count="2">
                <button onClick="{{cm.go}}" aria-pressed="{{cm.on}}" style="display: flex; align-items: flex-start; gap: 10px; padding: 9px 12px; border-radius: 10px; text-align: left; font: inherit; color: inherit; cursor: pointer; border: 1px solid {{cm.bd}}; background: {{cm.bg}}">
                  <span style="width: 15px; height: 15px; border-radius: 50%; flex: none; margin-top: 1px; box-sizing: border-box; border: {{cm.ring}}"></span>
                  <span style="display: flex; flex-direction: column; gap: 2px"><span style="font-size: 13px; font-weight: 500">{{cm.label}}</span><span style="font-size: 12px; color: #868B98">{{cm.text}}</span></span>
                </button>
              </sc-for>
            </div>
            <div style="display: flex; gap: 8px">
              <button onClick="{{addCustom}}" style="height: 32px; padding: 0 14px; border-radius: 8px; border: none; background: {{customBtnBg}}; color: #0D0E12; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer">Ajouter ce réseau</button>
              <button onClick="{{closeCustom}}" style="height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid #2C2F38; background: transparent; color: #C9CDD6; font: inherit; font-size: 12.5px; cursor: pointer">Annuler</button>
            </div>
          </div>
        </sc-if>
      </div>
    </section>

    <section style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; padding: 14px 18px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
      <span style="flex: 1 1 320px; display: flex; flex-direction: column; gap: 2px"><span style="font-size: 13.5px; font-weight: 600">Intermédiaire facultatif · Upload-Post</span><span style="font-size: 12px; color: #868B98">Non utilisé : chaque réseau ci-dessus passe par sa propre connexion. Utile seulement pour un réseau que l’app ne sait pas joindre ; la clé reste dans .env, sur ce Mac.</span></span>
      <input aria-label="Clé d’API Upload-Post" placeholder="Colle ta clé ici" style="flex: 0 1 240px; height: 34px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font-family: 'Geist Mono', monospace; font-size: 12.5px">
    </section>
  </sc-if>

  <sc-if value="{{isComments}}" hint-placeholder-val="{{false}}">
    <section style="display: flex; flex-direction: column; border-radius: 14px; border: 1px solid #24262E; background: #15161C; overflow: hidden">
      <sc-for list="{{replies}}" as="r" hint-placeholder-count="3">
        <label style="display: flex; align-items: center; gap: 12px; padding: 14px 18px; border-bottom: 1px solid #1F2128; cursor: pointer">
          <span style="width: 8px; height: 8px; border-radius: 2px; background: {{r.pc}}"></span>
          <span style="flex: 1; display: flex; flex-direction: column"><span style="font-size: 14px; font-weight: 600">{{r.name}}</span><span style="font-size: 12px; color: #868B98">{{r.note}}</span></span>
          <input type="checkbox" checked="{{r.on}}" onChange="{{r.toggle}}" style="width: 18px; height: 18px; accent-color: #5CD69B">
        </label>
      </sc-for>
      <p style="margin: 0; padding: 14px 18px; font-size: 12.5px; line-height: 1.55; color: #AEB2BD">Claude répond seul aux remerciements et aux questions dont la réponse est dans les sources du projet : son site, sa fiche, ses textes. Pour un jeu à énigmes, il ne donne jamais de verdict avant la solution. 20 réponses par jour et par compte au plus, rien entre 23 h et 8 h. Le reste arrive dans « À valider ».</p>
    </section>
  </sc-if>

  <sc-if value="{{isAuto}}" hint-placeholder-val="{{false}}">
    <sc-if value="{{hasAutoWarn}}" hint-placeholder-val="{{true}}">
      <section style="display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; border-radius: 14px; border: 1px solid rgba(242,184,75,0.35); background: rgba(242,184,75,0.06)">
        <span style="display: flex; align-items: center; gap: 8px; font-size: 13.5px; font-weight: 600"><span style="width: 8px; height: 8px; border-radius: 50%; background: #F2B84B"></span>Sons tendance TikTok : la page Creative Center a disparu</span>
        <span style="font-size: 12.5px; color: #C9CDD6">Le passage du matin n’arrive plus à lire le classement des sons. Les vidéos partent quand même, sans son conseillé.</span>
      </section>
    </sc-if>
    <section style="display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; padding: 16px 18px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
      <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">Fuseau horaire<select style="height: 34px; padding: 0 10px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font: inherit; font-size: 13px"><option>Europe/Paris</option><option>America/Montreal</option></select></label>
      <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">Passage du matin<input value="07:00" style="height: 34px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font-family: 'Geist Mono', monospace; font-size: 13px"></label>
      <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">Rappel du soir<input value="18:00" style="height: 34px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font-family: 'Geist Mono', monospace; font-size: 13px"></label>
      <span style="grid-column: 1 / -1; font-size: 12px; color: #868B98">Le rappel du soir te prévient si un post de demain attend ta validation ou ta main, avec le texte déjà copié.</span>
    </section>
    <section style="display: flex; flex-direction: column; border-radius: 14px; border: 1px solid #24262E; background: #15161C; overflow: hidden">
      <sc-for list="{{jobs}}" as="j" hint-placeholder-count="3">
        <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; padding: 14px 18px; border-bottom: 1px solid #1F2128">
          <span style="flex: 1 1 280px; display: flex; flex-direction: column"><span style="font-size: 14px; font-weight: 600">{{j.name}}</span><span style="font-size: 12px; color: #868B98">{{j.note}}</span></span>
          <span style="font-family: 'Geist Mono', monospace; font-size: 12px; color: #C9CDD6">{{j.when}}</span>
          <span style="display: flex; align-items: center; gap: 6px; font-size: 12px; color: {{j.c}}"><span style="width: 7px; height: 7px; border-radius: 50%; background: {{j.c}}"></span>{{j.state}}</span>
        </div>
      </sc-for>
    </section>
  </sc-if>
</div>
`, function (DCLogic) {
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { mode: {}, connected: {}, added: [], extra: {}, replies: {}, custom: { open: false, name: '', url: '', mode: 'browser' }, customs: [] };
  }
  renderVals() {
    const s = this.state;
    const install = this.props.install === 'eh' ? 'eh' : 'thomas';
    const raw = this.props.section || 'networks';
    const section = ['networks', 'comments', 'auto'].indexOf(raw) >= 0 ? raw : 'networks';
    const ok = '#5CD69B', warn = '#F2B84B', off = '#868B98';
    const PJ = { qatlr: ['Qui a tué le Roi ?', '#8B6CFF'], odyssea: ['Odyssea', '#FF8A3D'], thomas: ['Thomas Ailleaume', '#3FB6A8'], ecrire: ['Écrivons une histoire', '#F07AA8'], nakiros: ['Nakiros', '#C6E35B'] };
    const META = {
      networks: ['Réseaux et comptes', 'Tous les réseaux n’acceptent pas les posts de la même façon. Pour chacun, l’app dit comment elle y publie ; compte par compte, tu choisis si elle publie seule, attend ta relecture, te laisse un brouillon ou te prépare tout pour que tu publies toi-même.'],
      comments: ['Commentaires', 'Les réponses automatiques, projet par projet. Désactivées par défaut.'],
      auto: ['Automatisation', 'Ce qui tourne tout seul sur ce Mac, et quand.']
    };
    const M = META[section];
    const btn = (primary) => primary ? { bd: '#F1F2F4', bg: '#F1F2F4', fg: '#0D0E12' } : { bd: '#2C2F38', bg: 'transparent', fg: '#C9CDD6' };

    // Catalogue : comment l’app peut publier sur chaque réseau.
    const MODE_LABEL = { auto: 'Publie seule', review: 'Après relecture', draft: 'Brouillon', browser: 'Navigateur', hand: 'À la main' };
    const CAT = [
      ['api', 'Publie seule', 'Le réseau a une connexion officielle : l’app y poste elle-même, à l’heure prévue.', [
        ['LI', 'LinkedIn', 'Profil et page entreprise', 'Connexion officielle LinkedIn', ['auto', 'review', 'hand']],
        ['IG', 'Instagram', 'Reels, carrousels, photos', 'Instagram API · compte professionnel', ['auto', 'review', 'draft', 'hand']],
        ['FB', 'Facebook', 'Page : posts, photos, Reels', 'API des Pages Facebook', ['auto', 'review', 'hand']],
        ['TH', 'Threads', 'Posts courts et carrousels', 'API Threads', ['auto', 'review', 'hand']],
        ['YT', 'YouTube', 'Shorts et vidéos', 'API YouTube Data · client OAuth de bureau', ['auto', 'review', 'draft', 'hand']],
        ['BS', 'Bluesky', 'Mot de passe d’application', 'Protocole AT · mot de passe d’application', ['auto', 'review', 'hand']],
        ['MA', 'Mastodon', 'N’importe quelle instance', 'API de ton instance', ['auto', 'review', 'hand']],
        ['PI', 'Pinterest', 'Épingles · accès à demander', 'API Pinterest', ['auto', 'review', 'hand']],
        ['TG', 'Telegram', 'Une chaîne, par un bot', 'Bot Telegram administrateur de la chaîne', ['auto', 'review', 'hand']],
        ['DC', 'Discord', 'Un salon, par un webhook', 'Webhook du salon', ['auto', 'review', 'hand']],
        ['WEB', 'Site ou blog', 'Articles de ton site', 'Dépôt du site ou WordPress', ['auto', 'review', 'hand']]
      ]],
      ['draft', 'Brouillon à finir', 'L’app dépose le post dans l’app du réseau ; tu le publies d’un geste depuis ton téléphone.', [
        ['TT', 'TikTok', 'Publication directe après audit', 'Content Posting API · bac à sable', ['auto', 'draft', 'hand']]
      ]],
      ['browser', 'Par ton navigateur', 'Claude ouvre le réseau dans Brave, avec l’extension Claude in Chrome, et publie comme tu le ferais.', [
        ['X', 'X', 'Sans passer par l’API de X', 'Claude dans Brave · extension Claude in Chrome', ['browser', 'hand']]
      ]],
      ['hand', 'Tu publies, l’app prépare', 'Texte et visuels prêts dans « À valider », au bon format ; l’app te prévient, tu publies et tu le marques.', [
        ['RD', 'Reddit', 'Lien pré-rempli, publié par toi', 'Lien pré-rempli · publié par toi', ['browser', 'hand']],
        ['NL', 'Newsletter', 'Prête pour ton outil d’envoi', 'Texte prêt à coller dans ton outil d’envoi', ['hand']],
        ['WA', 'WhatsApp', 'Chaîne WhatsApp', 'Texte et visuels prêts à transférer', ['hand']]
      ]]
    ];
    const NET = {};
    CAT.forEach(([g, , , items]) => items.forEach(([k, name, sub, route, opts]) => { NET[k] = { k, name, sub, route, opts, group: g }; }));
    const LOCKED = { TT: { auto: 'Possible quand TikTok aura audité l’app' } };
    const NOTE = {
      auto: { YT: 'Short programmé, public à l’heure du créneau', _: 'Publié à l’heure du créneau' },
      review: { _: 'Attend dans « À valider » ; l’app publie dès que tu as relu' },
      draft: { YT: 'Mis en ligne en privé : tu le rends public dans YouTube Studio', IG: 'Arrive dans l’album Photos « Marketing Studio », pour ajouter une musique', TT: 'Brouillon dans ta boîte de réception TikTok, le matin même', _: 'Brouillon à finir dans l’app du réseau' },
      browser: { RD: 'Claude ouvre le post pré-rempli dans Brave ; tu cliques sur Publier', _: 'Publié par Claude dans Brave, à l’heure prévue' },
      hand: { RD: 'Lien pré-rempli dans « À valider » : tu publies toi-même', _: 'Texte et visuels prêts dans « À valider » ; tu publies et tu le marques' }
    };
    const NOLINK = { RD: true, NL: true, WA: true };

    // Comptes de cette installation : [réseau, id, projets, compte, mode, connecté, validé dans le projet]
    const ACC = {
      thomas: [
        ['YT', 'yt1', ['qatlr'], '@quiatueleroi', 'auto', true], ['YT', 'yt2', ['odyssea'], 'Ailleaume Labs', 'auto', true],
        ['TT', 'tt1', ['qatlr'], '@quiatueleroi', 'draft', true], ['TT', 'tt2', ['odyssea'], 'Ailleaume Labs', 'draft', true],
        ['IG', 'ig1', ['qatlr'], '@quiatueleroi', 'auto', true], ['IG', 'ig2', ['odyssea'], 'Ailleaume Labs', 'auto', false],
        ['LI', 'li1', ['thomas'], 'Thomas Ailleaume · profil perso', 'auto', false, true],
        ['X', 'x1', ['odyssea'], 'Ailleaume Labs', 'browser', true],
        ['DC', 'dc1', ['qatlr'], 'Serveur de la communauté · #annonces', 'review', true],
        ['WEB', 'web1', ['qatlr', 'odyssea'], 'labs.ailleaume.com · blog', 'review', true],
        ['RD', 'rd1', ['qatlr'], 'Ton compte Reddit', 'hand', true]
      ],
      eh: [
        ['IG', 'ig1', ['ecrire'], '@ecrivonsunehistoire', 'auto', false, true]
      ]
    }[install];
    const WARN = install === 'thomas' ? {
      YT: 'Audit de l’API demandé : tant qu’il n’est pas accepté, les vidéos restent privées.',
      IG: 'Pour les vues et partages, ajoute instagram_manage_insights à ta configuration Meta puis reconnecte.'
    } : {};

    const accounts = ACC.map(([k, id, projects, account, mode, linked, validated]) => ({ k, id, projects, account, mode, linked, validated }));
    s.added.forEach((k) => accounts.push({ k, id: 'new-' + k, projects: [], account: 'Nouveau compte ' + NET[k].name, mode: NET[k].opts[0], linked: false, fresh: true }));
    Object.keys(s.extra).forEach((k) => { for (let i = 0; i < s.extra[k]; i++) accounts.push({ k, id: 'extra-' + k + i, projects: [], account: 'Nouveau compte ' + (NET[k] ? NET[k].name : k), mode: (NET[k] || { opts: ['hand'] }).opts[0], linked: false, fresh: true }); });
    s.customs.forEach((c, i) => {
      NET['C' + i] = { k: c.name.slice(0, 2).toUpperCase(), name: c.name, route: 'Ajouté par toi · ' + (c.mode === 'browser' ? 'Claude publie dans ton navigateur' : 'tu publies, l’app prépare'), opts: ['browser', 'hand'], group: 'custom' };
      accounts.push({ k: 'C' + i, id: 'custom' + i, projects: [], account: c.url || 'Ton compte ' + c.name, mode: c.mode, linked: true, fresh: true, custom: true });
    });

    const order = [];
    accounts.forEach((a) => { if (order.indexOf(a.k) < 0) order.push(a.k); });
    const isLinked = (a) => a.linked || !!s.connected[a.id] || (NOLINK[a.k] && !a.fresh) || a.custom;
    const inUse = order.map((k) => {
      const n = NET[k];
      const rows = accounts.filter((a) => a.k === k).map((a) => {
        const cur = s.mode[a.id] || a.mode;
        const on = isLinked(a);
        const needLink = !NOLINK[k] && !a.custom;
        const opts = n.opts.map((m) => {
          const locked = (LOCKED[k] || {})[m];
          const sel = cur === m;
          return { label: MODE_LABEL[m], on: sel, title: locked || MODE_LABEL[m], cursor: locked ? 'not-allowed' : 'pointer', bg: sel ? '#F1F2F4' : 'transparent', fg: sel ? '#0D0E12' : locked ? '#4A4E5B' : '#AEB2BD', go: () => { if (!locked) this.setState({ mode: Object.assign({}, s.mode, { [a.id]: m }) }); } };
        });
        const base = (NOTE[cur][k] || NOTE[cur]._);
        const note = !on && needLink ? 'Pas encore connecté : ' + (a.validated ? 'les posts validés attendront' : 'les posts de ce compte attendront') : cur === 'auto' && a.validated ? 'Part seul à l’heure, une fois que tu l’as validé' : (s.connected[a.id] && !a.linked ? 'Connecté à l’instant · ' : '') + base;
        return Object.assign({
          account: a.account, groupLabel: 'Mode de publication · ' + a.account,
          dots: a.projects.length ? a.projects.map((p) => PJ[p][1]) : ['#4A4E5B'],
          projects: a.projects.length ? a.projects.map((p) => PJ[p][0]).join(' · ') : 'à rattacher à un projet',
          hasCta: needLink, cta: on ? 'Reconnecter' : 'Connecter', opts, note,
          go: () => this.setState({ connected: Object.assign({}, s.connected, { [a.id]: true }) })
        }, btn(!on));
      });
      const missing = accounts.filter((a) => a.k === k && !NOLINK[k] && !a.custom && !isLinked(a)).length;
      const nothing = NOLINK[k] || n.group === 'custom';
      return {
        k: n.k, name: n.name, route: n.route, accounts: rows,
        state: nothing ? 'Rien à connecter' : missing ? (missing > 1 ? missing + ' à connecter' : 'À connecter') : 'Connecté',
        c: nothing ? off : missing ? warn : ok,
        warn: WARN[k] || '', hasWarn: !!WARN[k],
        addAccount: () => this.setState({ extra: Object.assign({}, s.extra, { [k]: (s.extra[k] || 0) + 1 }) })
      };
    });
    const groups = CAT.map(([g, title, note, items], i) => ({
      n: String(i + 1).padStart(2, '0'), title, note,
      items: items.map(([k, name, sub]) => {
        const used = order.indexOf(k) >= 0;
        return {
          k, name, sub, aria: name + (used ? ', déjà dans tes comptes' : ', ajouter'),
          state: used ? 'Ajouté' : '+ Ajouter', stateFg: used ? ok : '#AEB2BD',
          bd: used ? 'rgba(92,214,155,0.3)' : '#24262E', bg: used ? 'rgba(92,214,155,0.04)' : 'transparent', cursor: used ? 'default' : 'pointer',
          go: () => { if (!used) this.setState({ added: s.added.concat([k]) }); }
        };
      })
    }));
    const total = accounts.length;
    const toLink = accounts.filter((a) => !NOLINK[a.k] && !a.custom && !isLinked(a)).length;
    const summary = [{ text: total + ' compte' + (total > 1 ? 's' : '') + ' sur ' + order.length + ' réseau' + (order.length > 1 ? 'x' : ''), c: ok }].concat(toLink ? [{ text: toLink + ' à connecter', c: warn }] : []);
    const cu = s.custom;
    const setCustom = (patch) => this.setState({ custom: Object.assign({}, s.custom, patch) });
    const customModes = [['browser', 'Claude publie dans ton navigateur', 'Il ouvre le réseau dans Brave et poste à l’heure prévue, comme pour X.'], ['hand', 'Tu publies, l’app prépare tout', 'Texte et visuels prêts dans « À valider » ; l’app te prévient à l’heure prévue.']].map(([id, label, text]) => {
      const on = cu.mode === id;
      return { label, text, on, bd: on ? '#F1F2F4' : '#2C2F38', bg: on ? '#1C1E25' : 'transparent', ring: on ? '4px solid #F1F2F4' : '1.5px solid #4A4E5B', go: () => setCustom({ mode: id }) };
    });

    const REPLY = {
      thomas: [['qatlr', 'YouTube, Instagram et TikTok'], ['odyssea', 'YouTube, TikTok et X'], ['thomas', 'LinkedIn']],
      eh: [['ecrire', 'Instagram']]
    }[install];
    const replies = REPLY.map(([id, where]) => {
      const on = !!s.replies[id];
      return { name: PJ[id][0], pc: PJ[id][1], on, note: on ? 'Claude répond seul sur ' + where : 'Réponses automatiques désactivées', toggle: () => this.setState({ replies: Object.assign({}, s.replies, { [id]: !on }) }) };
    });
    const jobs = install === 'thomas' ? [
      { name: 'Passage du matin', note: 'Planifie, prépare les vidéos et les posts, programme 3 jours à l’avance, écrit quand la réserve baisse', when: 'tous les jours 07:00', state: 'Aujourd’hui 07:02 · tout est bon', c: ok },
      { name: 'Publication et relevés', note: 'Publie à l’heure là où l’app publie seule, suit les brouillons, relève les statistiques', when: 'toutes les 15 min', state: 'Il y a 4 min', c: ok },
      { name: 'Sons tendance TikTok', note: 'Lit le classement des sons dans Brave et en propose un par vidéo', when: 'tous les jours 07:00', state: 'Échec depuis le 5 déc.', c: '#FF6E6E' }
    ] : [
      { name: 'Passage du matin', note: 'Prépare les carrousels de la semaine, écrit quand la réserve baisse', when: 'tous les jours 07:00', state: 'Aujourd’hui 07:02 · tout est bon', c: ok },
      { name: 'Publication et relevés', note: 'Publie sur Instagram à l’heure, relève les statistiques', when: 'toutes les 15 min', state: 'Il y a 6 min', c: ok }
    ];
    return {
      eyebrow: 'Réglages · ce Mac', title: M[0], lead: M[1],
      isNetworks: section === 'networks', isComments: section === 'comments', isAuto: section === 'auto',
      summary, inUse, groups,
      customOpen: cu.open, customClosed: !cu.open, custom: cu, customModes,
      customBtnBg: cu.name.trim() ? '#F1F2F4' : '#5A5F6B',
      openCustom: () => setCustom({ open: true }), closeCustom: () => setCustom({ open: false }),
      setCustomName: (e) => setCustom({ name: e.target.value }), setCustomUrl: (e) => setCustom({ url: e.target.value }),
      addCustom: () => { if (cu.name.trim()) this.setState({ customs: s.customs.concat([{ name: cu.name.trim(), url: cu.url.trim(), mode: cu.mode }]), custom: { open: false, name: '', url: '', mode: 'browser' } }); },
      replies, jobs, hasAutoWarn: install === 'thomas'
    };
  }
}
return Component;
});
