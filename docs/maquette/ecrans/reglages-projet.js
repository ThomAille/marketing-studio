/* Écran « ReglagesProjet » de la maquette : gabarit puis logique. */
DC.define('ReglagesProjet', `
<div style="box-sizing: border-box; padding: 28px 36px 48px; display: flex; flex-direction: column; gap: 20px; background: #0D0E12; color: #F1F2F4; font-family: Geist, -apple-system, sans-serif; font-size: 13.5px; line-height: 1.45; max-width: 980px">
  <div>
    <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #868B98">{{pname}} · Réglages du projet</div>
    <h1 style="margin: 6px 0 0; font-size: 30px; line-height: 1.15; font-weight: 600; letter-spacing: -0.025em">Comptes, sources et validation</h1>
    <p style="margin: 6px 0 0; font-size: 14px; color: #AEB2BD">Où le projet publie, ce que Claude lit pour écrire, et qui donne son accord avant que ça parte.</p>
  </div>

  <div role="tablist" aria-label="Langues" style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px; border-bottom: 1px solid #1C1D23; padding-bottom: 12px">
    <sc-for list="{{tabs}}" as="t" hint-placeholder-count="3">
      <button role="tab" aria-selected="{{t.on}}" onClick="{{t.go}}" style="height: 34px; padding: 0 12px; border-radius: 9px; font: inherit; font-size: 13px; font-weight: 500; display: flex; align-items: center; gap: 8px; cursor: pointer; border: 1px solid {{t.bd}}; background: {{t.bg}}; color: {{t.fg}}"><span style="font-family: 'Geist Mono', monospace; font-size: 11px; font-weight: 600; padding: 1px 5px; border-radius: 4px; background: #23252E">{{t.code}}</span>{{t.label}}<span style="width: 7px; height: 7px; border-radius: 50%; background: {{t.dot}}"></span></button>
    </sc-for>
    <button style="height: 34px; padding: 0 12px; border-radius: 9px; border: 1px dashed #353843; background: transparent; color: #868B98; font: inherit; font-size: 13px; cursor: pointer">+ Ajouter une langue</button>
  </div>

  <section style="display: flex; flex-direction: column; border-radius: 14px; border: 1px solid #24262E; background: #15161C; overflow: hidden">
    <label style="display: flex; align-items: center; gap: 12px; padding: 14px 18px; border-bottom: 1px solid #1F2128; cursor: pointer">
      <span style="flex: 1; display: flex; flex-direction: column"><span style="font-size: 14px; font-weight: 600">Publier dans cette langue</span><span style="font-size: 12px; color: #868B98">{{activeNote}}</span></span>
      <input type="checkbox" checked="{{lang.active}}" onChange="{{toggleActive}}" style="width: 18px; height: 18px; accent-color: #5CD69B">
    </label>
    <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; padding: 16px 18px; border-bottom: 1px solid #1F2128">
      <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">Nom dans cette langue<input value="{{lang.name}}" style="height: 36px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font: inherit; font-size: 13.5px"></label>
      <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">Compte<input value="{{lang.account}}" style="height: 36px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font: inherit; font-size: 13.5px"></label>
    </div>
    <div style="display: flex; flex-direction: column; gap: 10px; padding: 16px 18px; border-bottom: 1px solid #1F2128">
      <span style="font-size: 12.5px; color: #AEB2BD">Réseaux</span>
      <div style="display: flex; flex-wrap: wrap; gap: 6px">
        <sc-for list="{{nets}}" as="n" hint-placeholder-count="4">
          <button onClick="{{n.go}}" aria-pressed="{{n.on}}" style="height: 32px; padding: 0 12px; border-radius: 999px; font: inherit; font-size: 12.5px; font-weight: 500; display: flex; align-items: center; gap: 7px; cursor: pointer; border: 1px solid {{n.bd}}; background: {{n.bg}}; color: {{n.fg}}"><span style="font-family: 'Geist Mono', monospace; font-size: 10.5px">{{n.k}}</span>{{n.name}}</button>
        </sc-for>
      </div>
    </div>
    <div style="display: flex; flex-direction: column; gap: 10px; padding: 16px 18px; border-bottom: 1px solid #1F2128">
      <span style="font-size: 12.5px; color: #AEB2BD">Créneaux</span>
      <div style="display: flex; flex-wrap: wrap; gap: 8px">
        <sc-for list="{{lang.slots}}" as="sl" hint-placeholder-count="2">
          <span style="display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 12px; border-radius: 9px; background: #0D0E12; border: 1px solid #2A2D35; font-size: 13px">{{sl.days}}<span style="font-family: 'Geist Mono', monospace; color: #E3E5EA">{{sl.time}}</span></span>
        </sc-for>
        <button style="height: 34px; padding: 0 12px; border-radius: 9px; border: 1px dashed #353843; background: transparent; color: #868B98; font: inherit; font-size: 12.5px; cursor: pointer">+ Créneau</button>
      </div>
    </div>
    <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; padding: 16px 18px">
      <sc-if value="{{lang.hasEnd}}" hint-placeholder-val="{{true}}"><label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">Textes de l’écran de fin<input value="{{lang.end}}" style="height: 36px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font: inherit; font-size: 13.5px"></label></sc-if>
      <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">Lien dans les légendes<input value="{{lang.link}}" style="height: 36px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font-family: 'Geist Mono', monospace; font-size: 12.5px"></label>
    </div>
  </section>

  <sc-if value="{{needsTexts}}" hint-placeholder-val="{{false}}">
    <section style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 14px; border: 1px solid rgba(242,184,75,0.35); background: rgba(242,184,75,0.06)">
      <span style="flex: 1 1 300px; font-size: 13px; color: #E3E5EA">{{textsNote}}</span>
      <button style="height: 32px; padding: 0 12px; border-radius: 8px; border: none; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer" class="ms-prim">{{textsCta}}</button>
    </section>
  </sc-if>

  <section style="display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
    <div>
      <h2 style="margin: 0; font-size: 15px; font-weight: 600">Qui valide avant publication</h2>
      <span style="font-size: 12.5px; color: #868B98">Pour tout le projet, toutes langues confondues.</span>
    </div>
    <div role="radiogroup" aria-label="Validation" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px">
      <sc-for list="{{modes}}" as="mo" hint-placeholder-count="3">
        <button role="radio" aria-checked="{{mo.on}}" onClick="{{mo.go}}" style="display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 12px 14px; border-radius: 11px; text-align: left; font: inherit; cursor: pointer; border: 1px solid {{mo.bd}}; background: {{mo.bg}}; color: #F1F2F4">
          <span style="display: flex; align-items: center; gap: 8px; font-size: 13.5px; font-weight: 600"><span style="width: 14px; height: 14px; border-radius: 50%; box-sizing: border-box; border: {{mo.ring}}"></span>{{mo.label}}</span>
          <span style="font-size: 12px; line-height: 1.45; color: #AEB2BD">{{mo.text}}</span>
        </button>
      </sc-for>
    </div>
    <sc-if value="{{isOther}}" hint-placeholder-val="{{false}}">
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px">
        <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">Nom de la personne<input value="{{validator.name}}" placeholder="Qui gère la page" style="height: 36px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font: inherit; font-size: 13.5px"></label>
        <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">Où elle reçoit le lien<input value="{{validator.contact}}" placeholder="adresse e-mail" style="height: 36px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font: inherit; font-size: 13.5px"></label>
      </div>
    </sc-if>
  </section>

  <section style="display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
    <div>
      <h2 style="margin: 0; font-size: 15px; font-weight: 600">Sources</h2>
      <span style="font-size: 12.5px; color: #868B98">Ce que Claude lit pour écrire : rien n’est obligatoire, un projet peut n’avoir aucun dossier de code.</span>
    </div>
    <div style="display: flex; flex-direction: column; border: 1px solid #24262E; border-radius: 11px; overflow: hidden">
      <sc-for list="{{sources}}" as="so" hint-placeholder-count="3">
        <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: 10px 14px; border-bottom: 1px solid #1F2128">
          <span style="flex: 0 0 160px; font-size: 13px; font-weight: 500">{{so.kind}}</span>
          <span style="flex: 1 1 260px; min-width: 0; font-family: {{so.font}}; font-size: 12.5px; color: #C9CDD6; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{so.value}}</span>
          <button style="height: 28px; padding: 0 10px; border-radius: 7px; border: 1px solid #2C2F38; background: transparent; color: #AEB2BD; font: inherit; font-size: 12px; cursor: pointer">Changer</button>
        </div>
      </sc-for>
    </div>
    <div style="display: flex; flex-wrap: wrap; gap: 6px">
      <sc-for list="{{addSources}}" as="ad" hint-placeholder-count="5"><button style="height: 30px; padding: 0 11px; border-radius: 999px; border: 1px dashed #353843; background: transparent; color: #AEB2BD; font: inherit; font-size: 12px; cursor: pointer">+ {{ad}}</button></sc-for>
    </div>
  </section>

  <section style="display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
    <h2 style="margin: 0; font-size: 15px; font-weight: 600">Commun à toutes les langues</h2>
    <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px">
      <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">Ce que c’est<input value="{{kind}}" style="height: 36px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12; color: #F1F2F4; font: inherit; font-size: 13.5px"></label>
      <label style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #AEB2BD">Couleur du projet<span style="display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #0D0E12"><span style="width: 16px; height: 16px; border-radius: 4px; background: {{pcolor}}"></span><span style="font-family: 'Geist Mono', monospace; font-size: 12.5px; color: #F1F2F4">{{pcolor}}</span></span></label>
    </div>
    <div style="display: flex; flex-wrap: wrap; gap: 8px; padding-top: 6px; border-top: 1px solid #1F2128">
      <button style="height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid #2C2F38; background: transparent; color: #C9CDD6; font: inherit; font-size: 12.5px; cursor: pointer">Mettre le projet en pause</button>
      <button style="height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid rgba(255,110,110,0.35); background: transparent; color: #FF8A8A; font: inherit; font-size: 12.5px; cursor: pointer">Retirer ce projet</button>
    </div>
  </section>
</div>
`, function (DCLogic) {
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { tab: 0, active: {}, nets: {}, mode: {} };
  }
  renderVals() {
    const s = this.state;
    const p = this.props.project || { id: 'qatlr', name: 'Qui a tué le Roi ?', color: '#8B6CFF' };
    const L = {
      qatlr: { langs: [
        { code: 'FR', label: 'Français', name: 'Qui a tué le Roi ?', account: '@quiatueleroi', active: true, nets: ['TT', 'IG', 'YT'], slots: [['Tous les jours', '18:00'], ['Samedi', '12:00']], end: 'Gratuit sur iPhone et Android', link: 'https://labs.ailleaume.com/qui-a-tue-le-roi/', texts: '' },
        { code: 'EN', label: 'Anglais', name: 'Royal Whodunit', account: '@royal-whodunit', active: false, nets: ['TT', 'YT'], slots: [['Tous les jours', '19:00']], end: 'Free on iPhone and Android', link: 'https://labs.ailleaume.com/en/royal-whodunit/', texts: '7 posts sur 21 ne sont pas encore traduits.|Traduire maintenant' },
        { code: 'ES', label: 'Espagnol', name: '¿Quién mató al Rey?', account: '', active: false, nets: [], slots: [], end: 'Gratuit sur iPhone et Android', link: 'https://labs.ailleaume.com/qui-a-tue-le-roi/', texts: 'Le nom, l’écran de fin et le lien sont encore en français.|Faire écrire les textes par Claude' }
      ] },
      odyssea: { langs: [
        { code: 'EN', label: 'Anglais', name: 'Odyssea', account: 'Ailleaume Labs', active: true, nets: ['TT', 'YT', 'X'], slots: [['Lun., mer., ven.', '17:00']], end: 'Play on your computer, no sign-up', link: 'https://odyssea.space', texts: '' }
      ] },
      thomas: { langs: [
        { code: 'FR', label: 'Français', name: 'Thomas Ailleaume', account: 'Profil perso', active: true, nets: ['LI'], slots: [['Mardi, jeudi', '08:30']], end: '', link: 'https://labs.ailleaume.com', texts: 'Ton profil LinkedIn n’est pas encore connecté : les posts validés attendront.|Connecter LinkedIn' }
      ] },
      ecrire: { langs: [
        { code: 'FR', label: 'Français', name: 'Écrivons une histoire', account: '@ecrivonsunehistoire', active: true, nets: ['IG'], slots: [['Lun., mer., ven.', '12:00']], end: '', link: '', texts: 'Le lien vers l’offre écoles n’est pas encore renseigné : les légendes renvoient vers la bio.|Ajouter le lien' }
      ] },
      nakiros: { langs: [
        { code: 'EN', label: 'Anglais', name: 'Nakiros', account: '', active: false, nets: [], slots: [], end: '', link: '', texts: 'Aucun compte choisi : OpenClaudia propose X, Reddit et LinkedIn.|Choisir les comptes' }
      ] }
    }[p.id] || null;
    const D = L || { langs: [] };
    const X = {
      qatlr: { kind: 'Jeu mobile', mode: 'auto', sources: [['Dossier de code', '~/Perso/qui-a-tue-le-roi-prototype', true], ['Site', 'labs.ailleaume.com/qui-a-tue-le-roi', true], ['Médiathèque', '96 visuels', false]] },
      odyssea: { kind: 'Jeu navigateur', mode: 'auto', sources: [['Dossier de code', '~/Perso/odyssea', true], ['Site', 'odyssea.space', true], ['Médiathèque', '22 visuels', false]] },
      thomas: { kind: 'Marque perso', mode: 'me', sources: [['Autres projets', 'Qui a tué le Roi ?, Odyssea, Nakiros', false], ['Profil LinkedIn', 'à importer', false], ['Notes', 'dossier à choisir', false]] },
      ecrire: { kind: 'Livres écrits en classe', mode: 'me', sources: [['Site', 'offre écoles, livres photo, boutique', false], ['Photos', 'à déposer dans la médiathèque', false], ['Podcast', 'à relier', false]] },
      nakiros: { kind: 'Logiciel open source', mode: 'me', sources: [['Dossier de code', '~/Perso/nakirosai/nakiros', true]] }
    }[p.id] || { kind: '', mode: 'auto', sources: [] };
    const mode = s.mode[p.id] || X.mode;
    const modes = [['auto', 'L’app publie seule', 'Les posts partent à l’heure prévue. Tu peux toujours en retirer un.'], ['me', 'Je valide chaque post', 'Rien ne part sans ton accord : les posts attendent dans « À valider ».'], ['other', 'Une autre personne valide', 'Elle reçoit un lien et valide depuis son téléphone, sans installer l’app.']].map(([id, label, text]) => {
      const on = mode === id;
      return { label, text, on, bd: on ? '#F1F2F4' : '#2C2F38', bg: on ? '#1C1E25' : 'transparent', ring: on ? '4px solid #F1F2F4' : '1.5px solid #4A4E5B', go: () => this.setState({ mode: Object.assign({}, s.mode, { [p.id]: id }) }) };
    });
    const idx = Math.min(s.tab, D.langs.length - 1);
    const lg = D.langs[idx];
    const key = p.id + idx;
    const active = s.active[key] !== undefined ? s.active[key] : lg.active;
    const curNets = s.nets[key] || lg.nets;
    const tabs = D.langs.map((l, i) => {
      const on = i === idx;
      const act = s.active[p.id + i] !== undefined ? s.active[p.id + i] : l.active;
      return { code: l.code, label: l.label + (i === 0 ? ' · principale' : ''), on, dot: act ? '#5CD69B' : '#5A5F6B', bd: on ? '#3A3D47' : '#24262E', bg: on ? '#1C1E25' : 'transparent', fg: on ? '#F1F2F4' : '#AEB2BD', go: () => this.setState({ tab: i }) };
    });
    const nets = [['LI', 'LinkedIn'], ['IG', 'Instagram'], ['FB', 'Facebook'], ['TH', 'Threads'], ['TT', 'TikTok'], ['YT', 'YouTube'], ['X', 'X'], ['BS', 'Bluesky'], ['MA', 'Mastodon'], ['PI', 'Pinterest'], ['RD', 'Reddit'], ['TG', 'Telegram'], ['DC', 'Discord'], ['WA', 'WhatsApp'], ['NL', 'Newsletter'], ['WEB', 'Site ou blog']].map(([k, name]) => {
      const on = curNets.indexOf(k) >= 0;
      return { k, name, on, bd: on ? '#F1F2F4' : '#2C2F38', bg: on ? '#1C1E25' : 'transparent', fg: on ? '#F1F2F4' : '#868B98', go: () => this.setState({ nets: Object.assign({}, s.nets, { [key]: on ? curNets.filter((x) => x !== k) : curNets.concat([k]) }) }) };
    });
    const [note, cta] = (lg.texts || '|').split('|');
    return {
      pname: p.name, pcolor: p.color, kind: X.kind, tabs, nets, modes, isOther: mode === 'other', validator: X.validator || { name: '', contact: '' },
      sources: X.sources.map(([kind, value, mono]) => ({ kind, value, font: mono ? "'Geist Mono', monospace" : 'inherit' })),
      addSources: ['Dossier de code', 'Site web', 'Photos et vidéos', 'Documents', 'Anciens posts', 'Un autre de tes projets'],
      lang: { name: lg.name, account: lg.account, active, slots: lg.slots.map(([days, time]) => ({ days, time })), end: lg.end, link: lg.link, hasEnd: !!lg.end },
      activeNote: active ? 'Les posts partent sur les réseaux choisis, aux créneaux ci-dessous' : 'En pause : rien ne part dans cette langue',
      toggleActive: () => this.setState({ active: Object.assign({}, s.active, { [key]: !active }) }),
      needsTexts: !!lg.texts, textsNote: note, textsCta: cta
    };
  }
}
return Component;
});
