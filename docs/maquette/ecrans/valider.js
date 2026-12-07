/* Écran « Valider » de la maquette : gabarit puis logique. */
DC.define('Valider', `
<div style="box-sizing: border-box; padding: 28px 36px 48px; display: flex; flex-direction: column; gap: 20px; background: #0D0E12; color: #F1F2F4; font-family: Geist, -apple-system, sans-serif; font-size: 13.5px; line-height: 1.45">
  <div style="max-width: 820px">
    <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #868B98">À valider</div>
    <h1 style="margin: 6px 0 0; font-size: 30px; line-height: 1.15; font-weight: 600; letter-spacing: -0.025em">{{title}}</h1>
    <p style="margin: 6px 0 0; font-size: 14px; color: #AEB2BD">{{lead}}</p>
  </div>

  <div style="display: flex; flex-direction: column; gap: 14px; max-width: 820px">
    <sc-for list="{{cards}}" as="c" hint-placeholder-count="3">
      <article style="display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: 14px; border: 1px solid {{c.bd}}; background: #15161C; opacity: {{c.op}}">
        <header style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px">
          <span style="width: 34px; height: 34px; border-radius: 9px; display: flex; align-items: center; justify-content: center; background: #1C1E25; color: #C9CDD6"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{c.icon}}"></path></svg></span>
          <span style="display: flex; flex-direction: column; flex: 1 1 200px; min-width: 0">
            <span style="font-size: 13.5px; font-weight: 600">{{c.channel}}</span>
            <span style="font-size: 12px; color: #868B98">{{c.target}}</span>
          </span>
          <span style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #AEB2BD; padding: 3px 9px; border-radius: 999px; border: 1px solid #2C2F38"><span style="width: 7px; height: 7px; border-radius: 2px; background: {{c.pc}}"></span>{{c.project}}</span>
          <span style="font-family: 'Geist Mono', monospace; font-size: 11px; color: #7D8290">{{c.when}}</span>
        </header>
        <h2 style="margin: 0; font-size: 16px; line-height: 1.35; font-weight: 600; letter-spacing: -0.01em">{{c.heading}}</h2>
        <sc-if value="{{c.reading}}" hint-placeholder-val="{{true}}"><p style="margin: 0; font-size: 13px; line-height: 1.6; color: #C9CDD6; white-space: pre-line">{{c.body}}</p></sc-if>
        <sc-if value="{{c.editing}}" hint-placeholder-val="{{false}}"><textarea rows="6" aria-label="Texte du brouillon" style="width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 10px; border: 1px solid #3A3D47; background: #0D0E12; color: #F1F2F4; font: inherit; font-size: 13px; line-height: 1.6; resize: vertical">{{c.body}}</textarea></sc-if>
        <sc-if value="{{c.pending}}" hint-placeholder-val="{{true}}">
          <div style="display: flex; flex-wrap: wrap; gap: 8px">
            <button onClick="{{c.publish}}" style="height: 34px; padding: 0 14px; border-radius: 9px; border: none; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer">{{c.cta}}</button>
            <button onClick="{{c.edit}}" style="height: 34px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: transparent; color: #C9CDD6; font: inherit; font-size: 13px; cursor: pointer">{{c.editLabel}}</button>
            <button style="height: 34px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: transparent; color: #C9CDD6; font: inherit; font-size: 13px; cursor: pointer">Demander une autre version</button>
            <span style="flex-grow: 1"></span>
            <button onClick="{{c.discard}}" style="height: 34px; padding: 0 12px; border-radius: 9px; border: none; background: transparent; color: #FF8A8A; font: inherit; font-size: 13px; cursor: pointer">Écarter</button>
          </div>
        </sc-if>
        <sc-if value="{{c.sent}}" hint-placeholder-val="{{false}}">
          <span style="display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 500; color: #5CD69B"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>{{c.sentLabel}}</span>
        </sc-if>
        <sc-if value="{{c.gone}}" hint-placeholder-val="{{false}}">
          <span style="display: flex; align-items: center; gap: 10px; font-size: 13px; color: #AEB2BD">Brouillon écarté.<button onClick="{{c.undo}}" style="height: 28px; padding: 0 10px; border-radius: 8px; border: 1px solid #2C2F38; background: transparent; color: #E3E5EA; font: inherit; font-size: 12px; cursor: pointer">Annuler</button></span>
        </sc-if>
      </article>
    </sc-for>
    <sc-if value="{{none}}" hint-placeholder-val="{{false}}">
      <div style="padding: 40px; border-radius: 14px; border: 1px dashed #2C2F38; text-align: center; color: #868B98">{{noneText}}</div>
    </sc-if>
  </div>
</div>
`, function (DCLogic) {
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { status: {}, editing: null };
  }
  renderVals() {
    const s = this.state;
    const channel = this.props.channel || 'all';
    const eh = this.props.install === 'eh';
    const IC = {
      linkedin: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
      discord: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
      reddit: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
      articles: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5',
      instagram: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 11a2 2 0 1 0 0-8 2 2 0 0 0 0 8zM21 15l-5-5L5 21'
    };
    const EH = [
      { id: 'e1', ch: 'instagram', channel: 'Instagram · carrousel de 5 images', target: '@ecrivonsunehistoire · part lundi 7 déc. à 12:00 dès que tu valides', project: 'Écrivons une histoire', pc: '#F07AA8', when: 'écrit jeu. 4 déc.', cta: 'Valider', sent: 'Validé : part tout seul lundi à 12:00',
        heading: 'Une histoire écrite en classe, imprimée comme un vrai livre.',
        body: 'L’enseignant lance la classe dans l’écriture d’une histoire… et chaque élève repart avec un vrai livre, imprimé en qualité professionnelle. On vous explique tout en 5 images.' },
      { id: 'e2', ch: 'instagram', channel: 'Instagram · carrousel de 4 images', target: '@ecrivonsunehistoire · part mercredi 9 déc. à 12:00 dès que tu valides', project: 'Écrivons une histoire', pc: '#F07AA8', when: 'écrit jeu. 4 déc.', cta: 'Valider', sent: 'Validé : part tout seul mercredi à 12:00',
        heading: 'Un projet toujours gratuit pour l’école.',
        body: 'Pas un euro pour la coopérative : les livres sont financés par les précommandes des familles. Le projet est validé dès cinq précommandes ; sinon, tout le monde est remboursé.' },
      { id: 'e3', ch: 'instagram', channel: 'Instagram · carrousel de 6 images', target: '@ecrivonsunehistoire · part vendredi 11 déc. à 12:00 dès que tu valides', project: 'Écrivons une histoire', pc: '#F07AA8', when: 'écrit jeu. 4 déc.', cta: 'Valider', sent: 'Validé : part tout seul vendredi à 12:00',
        heading: 'Voyage scolaire, olympiades… tout peut devenir un livre.',
        body: 'Premières années à l’école, voyage scolaire, olympiades, projet caritatif : l’équipe pédagogique envoie les photos et les légendes, on en fait un livre de qualité professionnelle.' }
    ];
    const THOMAS = [
      { id: 'd0', ch: 'linkedin', channel: 'LinkedIn', target: 'profil perso · part mardi à 08:30 dès que tu valides', project: 'Thomas Ailleaume', pc: '#3FB6A8', when: 'écrit ven. 5 déc.', cta: 'Valider',
        heading: 'Je déteste faire de la com. Alors j’ai codé l’outil qui la fait à ma place.',
        body: 'Il y a un mois, je sortais mon jeu « Qui a tué le Roi ? » et je n’avais aucune envie de passer mes soirées sur TikTok.\nAlors j’ai écrit Marketing Studio : il planifie, monte et publie une vidéo par jour sur 3 réseaux.\nPremière semaine : 24 publications sur 27, 2 670 vues, 5 téléchargements. Ce que j’en retiens ↓' },
      { id: 'd1', ch: 'discord', channel: 'Discord', target: '#annonces · serveur de la communauté', project: 'Qui a tué le Roi ?', pc: '#8B6CFF', when: 'aujourd’hui 07:04', cta: 'Envoyer sur Discord',
        heading: 'L’énigme n°6 tombe ce soir à 18 h',
        body: 'Le voleur de cadeaux court toujours dans le château de Noël.\nCe soir, énigme n°6 : un seul suspect ment. Le mage, la chevaleresse ou le gobelin ?\nRéponds ici avant la solution de demain. Pas de spoil dans le salon général !' },
      { id: 'd2', ch: 'reddit', channel: 'Reddit', target: 'r/AndroidGaming · lien pré-rempli, publié par toi', project: 'Qui a tué le Roi ?', pc: '#8B6CFF', when: 'hier 07:03', cta: 'Ouvrir Reddit pré-rempli',
        heading: 'I made a logic puzzle where every witness tells the truth… except the culprit',
        body: 'Solo dev here. Royal Whodunit just came out on Android: you place suspects in a castle using clues, like a sudoku, then each suspect testifies and exactly one lies. That liar is the culprit.\nOne solution per castle, no guessing, a new daily castle for everyone. Free, no ads during a case.\nHappy to answer questions about how the puzzles are generated.' },
      { id: 'd3', ch: 'articles', channel: 'Article', target: 'labs.ailleaume.com · blog du studio', project: 'Odyssea', pc: '#FF8A3D', when: 'jeu. 4 déc.', cta: 'Publier sur le site',
        heading: 'Dans Odyssea, ton absence est une délégation',
        body: 'La plupart des jeux de stratégie persistants punissent l’absence : minuteurs, flottes exposées la nuit, réveils à 3 h du matin.\nDans Odyssea, tu écris le programme de tes commandants, et ils l’appliquent quand tu n’es pas là. À ton retour, chaque responsable de l’empire te rend compte.\nL’article raconte d’où vient l’idée et comment rejoindre la beta fermée.' }
    ];
    const DRAFTS = eh ? EH : THOMAS;
    const DONE = eh ? [] : [
      { id: 'p1', ch: 'discord', channel: 'Discord', target: '#annonces', project: 'Qui a tué le Roi ?', pc: '#8B6CFF', when: 'jeu. 4 déc. 12:10', heading: 'Qui a tué le Roi ? est sorti sur Android', body: '' },
      { id: 'p2', ch: 'discord', channel: 'Discord', target: '#annonces', project: 'Qui a tué le Roi ?', pc: '#8B6CFF', when: 'lun. 1 déc. 18:02', heading: 'Le calendrier de l’Avent commence ce soir', body: '' },
      { id: 'p3', ch: 'articles', channel: 'Article', target: 'labs.ailleaume.com', project: 'Qui a tué le Roi ?', pc: '#8B6CFF', when: 'sam. 29 nov.', heading: 'Comment j’ai trouvé la règle du menteur', body: '' }
    ];
    const list = channel === 'done' ? DONE : DRAFTS.filter((d) => channel === 'all' || d.ch === channel);
    const cards = list.map((d) => {
      const st = channel === 'done' ? 'sent' : (s.status[d.id] || 'pending');
      const editing = s.editing === d.id && st === 'pending';
      return {
        icon: IC[d.ch], channel: d.channel, target: d.target, project: d.project, pc: d.pc, when: d.when, heading: d.heading, body: d.body, cta: d.cta,
        reading: !editing && !!d.body, editing, pending: st === 'pending', sent: st === 'sent', gone: st === 'gone',
        sentLabel: channel === 'done' ? 'Publié · ' + d.when : d.sent ? d.sent : d.ch === 'reddit' ? 'Ouvert dans Brave, à toi de valider le post' : d.ch === 'linkedin' ? 'Validé : part tout seul mardi à 08:30' : 'Publié à l’instant',
        bd: st === 'sent' && channel !== 'done' ? 'rgba(92,214,155,0.35)' : '#24262E', op: st === 'gone' ? 0.6 : 1,
        editLabel: editing ? 'Terminer' : 'Modifier',
        publish: () => this.setState({ status: Object.assign({}, s.status, { [d.id]: 'sent' }), editing: null }),
        edit: () => this.setState({ editing: editing ? null : d.id }),
        discard: () => this.setState({ status: Object.assign({}, s.status, { [d.id]: 'gone' }) }),
        undo: () => this.setState({ status: Object.assign({}, s.status, { [d.id]: 'pending' }) })
      };
    });
    const left = DRAFTS.filter((d) => (s.status[d.id] || 'pending') === 'pending').length;
    return {
      lead: eh ? 'L’assistant écrit, tu relis. Chaque carrousel part seul sur Instagram, à l’heure prévue, une fois que tu l’as validé. Rien ne part sans ton accord.' : 'L’assistant écrit, tu relis. Tes posts LinkedIn partent seuls une fois validés, Discord par webhook, Reddit s’ouvre pré-rempli dans ton navigateur, les articles vont sur le site.',
      title: channel === 'done' ? 'Déjà publiés' : left ? left + (eh ? ' carrousel' : ' brouillon') + (left > 1 ? 's' : '') + (eh ? ' à valider' : ' à relire') : 'Tout est relu',
      noneText: channel === 'done' ? 'Rien de publié pour l’instant : les premiers posts partent lundi.' : 'Rien à relire sur ce canal.',
      cards, none: !cards.length
    };
  }
}
return Component;
});
