/* Écran « Assistant » de la maquette : gabarit puis logique. */
DC.define('Assistant', `
<div style="box-sizing: border-box; padding: 24px 36px 32px; display: flex; flex-direction: column; gap: 18px; background: #0D0E12; color: #F1F2F4; font-family: Geist, -apple-system, sans-serif; font-size: 13.5px; line-height: 1.45; max-width: 920px">
  <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">
    <span style="font-size: 12.5px; color: #868B98; margin-right: 4px">Projet</span>
    <sc-for list="{{projects}}" as="p" hint-placeholder-count="3">
      <button onClick="{{p.go}}" aria-pressed="{{p.on}}" style="height: 30px; padding: 0 11px; border-radius: 999px; font: inherit; font-size: 12.5px; font-weight: 500; display: flex; align-items: center; gap: 7px; cursor: pointer; border: 1px solid {{p.bd}}; background: {{p.bg}}; color: {{p.fg}}"><span style="width: 7px; height: 7px; border-radius: 2px; background: {{p.color}}"></span>{{p.label}}</button>
    </sc-for>
    <span style="flex-grow: 1"></span>
    <span style="font-family: 'Geist Mono', monospace; font-size: 11.5px; color: #AEB2BD; padding: 4px 9px; border-radius: 7px; background: #15161C; border: 1px solid #24262E">Méthode · {{c.method}}</span>
  </div>

  <div style="display: flex; flex-direction: column; gap: 18px">
    <div style="align-self: flex-end; max-width: 75%; padding: 10px 14px; border-radius: 14px 14px 4px 14px; background: #23252E; font-size: 13.5px; line-height: 1.55">{{c.ask}}</div>

    <div style="display: flex; gap: 12px">
      <span aria-hidden="true" style="width: 28px; height: 28px; border-radius: 8px; flex: none; display: flex; align-items: center; justify-content: center; background: #1C1E25; color: #E3E5EA"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 3v4M21 5h-4"></path></svg></span>
      <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; font-size: 13.5px; line-height: 1.6; color: #D9DCE2">
        <span style="display: flex; flex-wrap: wrap; gap: 6px">
          <sc-for list="{{c.reads}}" as="rd" hint-placeholder-count="2"><span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; color: #AEB2BD; padding: 2px 7px; border-radius: 5px; background: #15161C; border: 1px solid #2A2D35">{{rd}}</span></sc-for>
        </span>
        <p style="margin: 0">{{c.introA}}<strong style="color: #F1F2F4">{{c.introStrong}}</strong>{{c.introB}}</p>
        <ol style="margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 4px">
          <sc-for list="{{c.steps}}" as="st" hint-placeholder-count="3"><li>{{st}}</li></sc-for>
        </ol>
      </div>
    </div>

    <section aria-label="Question de Claude" style="margin-left: 40px; display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; border-radius: 13px; border: 1px solid #2E313B; background: #15161C">
      <span style="font-size: 13.5px; font-weight: 600">{{c.choice}}</span>
      <sc-for list="{{options}}" as="o" hint-placeholder-count="3">
        <button onClick="{{o.go}}" aria-pressed="{{o.on}}" style="display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border-radius: 10px; text-align: left; font: inherit; color: inherit; cursor: pointer; border: 1px solid {{o.bd}}; background: {{o.bg}}">
          <span style="width: 16px; height: 16px; border-radius: 50%; flex: none; margin-top: 1px; box-sizing: border-box; border: {{o.ring}}"></span>
          <span style="display: flex; flex-direction: column; gap: 2px"><span style="font-size: 13px; font-weight: 500">{{o.label}}</span><span style="font-size: 12px; color: #868B98">{{o.desc}}</span></span>
        </button>
      </sc-for>
    </section>

    <sc-if value="{{answered}}" hint-placeholder-val="{{false}}">
      <div style="display: flex; flex-direction: column; gap: 14px">
        <div style="align-self: flex-end; max-width: 75%; padding: 10px 14px; border-radius: 14px 14px 4px 14px; background: #23252E; font-size: 13.5px">{{answer}}</div>
        <div style="display: flex; gap: 12px">
          <span aria-hidden="true" style="width: 28px; height: 28px; border-radius: 8px; flex: none; display: flex; align-items: center; justify-content: center; background: #1C1E25; color: #E3E5EA"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 3v4M21 5h-4"></path></svg></span>
          <section aria-label="Demande d’autorisation" style="flex: 1; display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; border-radius: 13px; border: 1px solid {{permBd}}; background: {{permBg}}">
            <span style="display: flex; align-items: center; gap: 8px; font-size: 13.5px; font-weight: 600"><span style="width: 8px; height: 8px; border-radius: 50%; background: {{permDot}}"></span>{{permTitle}}</span>
            <code style="font-family: 'Geist Mono', monospace; font-size: 12px; color: #C9CDD6; padding: 8px 10px; border-radius: 8px; background: #0D0E12; border: 1px solid #22242B">{{c.file}}</code>
            <sc-if value="{{permAsk}}" hint-placeholder-val="{{true}}">
              <div style="display: flex; flex-wrap: wrap; gap: 8px">
                <button onClick="{{allow}}" style="height: 32px; padding: 0 14px; border-radius: 8px; border: none; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer">Autoriser</button>
                <button onClick="{{always}}" style="height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid #2C2F38; background: transparent; color: #E3E5EA; font: inherit; font-size: 12.5px; cursor: pointer">Toujours pour ce dossier</button>
                <button onClick="{{refuse}}" style="height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid rgba(255,110,110,0.35); background: transparent; color: #FF8A8A; font: inherit; font-size: 12.5px; cursor: pointer">Refuser avec une note</button>
              </div>
            </sc-if>
          </section>
        </div>
      </div>
    </sc-if>
  </div>

  <div style="display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 14px; border: 1px solid #2A2D35; background: #15161C">
    <textarea rows="2" aria-label="Message à l’assistant" placeholder="Écris à l’assistant… / pour choisir une méthode OpenClaudia" style="border: none; outline: none; resize: none; background: transparent; color: #F1F2F4; font: inherit; font-size: 13.5px"></textarea>
    <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">
      <div role="group" aria-label="Mode" style="display: flex; gap: 3px; padding: 3px; border-radius: 9px; background: #0D0E12; border: 1px solid #22242B">
        <sc-for list="{{modes}}" as="m" hint-placeholder-count="4">
          <button onClick="{{m.go}}" aria-pressed="{{m.on}}" style="height: 24px; padding: 0 9px; border-radius: 6px; border: none; font: inherit; font-size: 11.5px; font-weight: 500; cursor: pointer; background: {{m.bg}}; color: {{m.fg}}">{{m.label}}</button>
        </sc-for>
      </div>
      <span style="font-family: 'Geist Mono', monospace; font-size: 11px; color: #AEB2BD; padding: 4px 8px; border-radius: 6px; background: #1C1E25">Opus · effort élevé</span>
      <span style="flex-grow: 1"></span>
      <span style="font-size: 11.5px; color: #7D8290">{{modeHint}}</span>
      <span aria-hidden="true" style="width: 30px; height: 30px; border-radius: 9px; background: #F1F2F4; color: #0D0E12; display: flex; align-items: center; justify-content: center"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"></path></svg></span>
    </div>
  </div>
</div>
`, function (DCLogic) {
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { project: null, option: -1, perm: 'ask', mode: 'auto' };
  }
  renderVals() {
    const s = this.state;
    const eh = this.props.install === 'eh';
    const CONV = eh ? {
      method: 'social-content', ask: 'Je voudrais que les enseignants pensent à nous avant les projets du printemps. On publie quoi en janvier ?',
      reads: ['Lu · site › offre écoles', 'Lu · stratégie de contenu du 4 déc.'],
      introA: 'Ta stratégie de contenu vise les enseignants du primaire, et le site répond déjà à leur première question : ', introStrong: 'le projet ne coûte rien à l’école', introB: '. Pour janvier, je propose :',
      steps: ['un carrousel « Comment ça marche » en 5 étapes, repris du site, épinglé en haut du profil ;', 'chaque semaine, un livre terminé : la couverture et une double page, sans visage d’enfant ;', 'une fin de légende qui dit quoi faire : « Enseignant ? Le lien pour inscrire votre classe est dans la bio. »'],
      choice: 'Pour parler aux enseignants, tu préfères :',
      opts: [['Le vouvoiement, comme sur le site (recommandé)', 'C’est le ton que les enseignants lisent déjà sur l’offre écoles.'], ['Le tutoiement', 'Plus proche sur Instagram, mais différent du site.'], ['Selon le post', '« Vous » pour les enseignants, « tu » pour les familles.']],
      file: 'config/projects/ecrivons-une-histoire/posts.json · 6 légendes', allowed: 'Autorisé · 6 légendes réécrites, la réserve est à jour'
    } : {
      method: 'content-calendar', ask: 'Les énigmes numérotées font 60 vues. On change quoi pour les n°8 à 24 ?',
      reads: ['Lu · strategy/review.json', 'Lu · posts.json · 17 énigmes'],
      introA: 'D’après le bilan du 5 décembre, les vidéos qui se comprennent seules font environ ', introStrong: '9 fois plus de vues', introB: ' que les énigmes numérotées. Pour les n°8 à 24, je propose :',
      steps: ['une accroche qui tient seule, comme la n°1 : « Le voleur de cadeaux est dans ce château » ;', 'le numéro passe dans la légende, plus dans l’accroche ;', 'la question de fin propose les suspects au choix, pour qu’un commentaire ne coûte qu’un mot.'],
      choice: 'Pour la question en fin de vidéo, tu préfères :',
      opts: [['Les suspects au choix (recommandé)', '« Le mage, la sorcière ou le gobelin ? » : un mot suffit pour répondre.'], ['Une question ouverte', '« Qui ment ? » : plus court, mais 0 commentaire sur les 5 premières énigmes.'], ['Les deux en alternance', 'Un jour sur deux, pour comparer au prochain bilan.']],
      file: 'config/games/qui-a-tue-le-roi/posts.json · 17 accroches et 17 légendes', allowed: 'Autorisé · 17 posts réécrits, la réserve est à jour'
    };
    const LIST = eh ? [['ecrire', 'Écrivons une histoire', '#F07AA8']] : [['qatlr', 'Qui a tué le Roi ?', '#8B6CFF'], ['odyssea', 'Odyssea', '#FF8A3D'], ['thomas', 'Thomas Ailleaume', '#3FB6A8'], ['nakiros', 'Nakiros', '#C6E35B']];
    const cur = s.project && LIST.some((x) => x[0] === s.project) ? s.project : LIST[0][0];
    const projects = LIST.map(([id, label, color]) => {
      const on = cur === id;
      return { label, color, on, bd: on ? '#F1F2F4' : '#2C2F38', bg: on ? '#1C1E25' : 'transparent', fg: on ? '#F1F2F4' : '#C9CDD6', go: () => this.setState({ project: id }) };
    });
    const OPTS = CONV.opts;
    const options = OPTS.map(([label, desc], i) => {
      const on = s.option === i;
      return { label, desc, on, bd: on ? '#F1F2F4' : '#2A2D35', bg: on ? '#1C1E25' : 'transparent', ring: on ? '5px solid #F1F2F4' : '1.5px solid #5A5F6B', go: () => this.setState({ option: i }) };
    });
    const MODES = [['read', 'Lecture', 'Claude lit, ne modifie rien'], ['plan', 'Plan', 'Claude propose un plan avant d’agir'], ['manual', 'Manuel', 'Chaque modification te sera demandée'], ['auto', 'Édition auto', 'Les réglages du projet passent sans question']];
    const modes = MODES.map(([id, label]) => {
      const on = s.mode === id;
      return { label, on, bg: on ? '#F1F2F4' : 'transparent', fg: on ? '#0D0E12' : '#AEB2BD', go: () => this.setState({ mode: id }) };
    });
    const PERM = {
      ask: ['Claude veut modifier un fichier', '#F2B84B', 'rgba(242,184,75,0.35)', 'rgba(242,184,75,0.05)'],
      allowed: [CONV.allowed, '#5CD69B', 'rgba(92,214,155,0.35)', 'rgba(92,214,155,0.05)'],
      always: ['Autorisé pour ce dossier · accord enregistré', '#5CD69B', 'rgba(92,214,155,0.35)', 'rgba(92,214,155,0.05)'],
      refused: ['Refusé · Claude attend ta note', '#FF6E6E', 'rgba(255,110,110,0.35)', 'rgba(255,110,110,0.05)']
    }[s.perm];
    return {
      c: CONV, projects, options, modes,
      modeHint: (MODES.find((m) => m[0] === s.mode) || [])[2],
      answered: s.option >= 0, answer: s.option >= 0 ? OPTS[s.option][0].replace(' (recommandé)', '').replace(', comme sur le site', '') : '',
      permTitle: PERM[0], permDot: PERM[1], permBd: PERM[2], permBg: PERM[3], permAsk: s.perm === 'ask',
      allow: () => this.setState({ perm: 'allowed' }), always: () => this.setState({ perm: 'always' }), refuse: () => this.setState({ perm: 'refused' })
    };
  }
}
return Component;
});
