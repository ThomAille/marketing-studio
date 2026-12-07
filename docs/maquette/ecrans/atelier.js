/* Écran « Atelier » de la maquette : gabarit puis logique. */
DC.define('Atelier', `
<div style="box-sizing: border-box; padding: 24px 36px 40px; display: flex; flex-direction: column; gap: 18px; background: #0D0E12; color: #F1F2F4; font-family: Geist, -apple-system, sans-serif; font-size: 13.5px; line-height: 1.45">

  <sc-if value="{{empty}}" hint-placeholder-val="{{false}}">
    <div style="display: flex; flex-direction: column; align-items: center; text-align: center; gap: 12px; padding: 90px 24px; border: 1px dashed #2C2F38; border-radius: 16px">
      <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #868B98">{{pname}} · Atelier</div>
      <h1 style="margin: 0; font-size: 26px; font-weight: 600; letter-spacing: -0.02em">Aucune vidéo en cours</h1>
      <p style="margin: 0; max-width: 460px; color: #AEB2BD; font-size: 14px">Décris une idée à Claude : il écrit les scènes, choisit les visuels de la médiathèque et tu vois la vidéo tout de suite.</p>
      <button style="margin-top: 6px; height: 38px; padding: 0 18px; border-radius: 9px; border: none; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer">Nouvelle vidéo avec Claude</button>
    </div>
  </sc-if>

  <sc-if value="{{full}}" hint-placeholder-val="{{true}}">
    <div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 14px">
      <div style="flex: 1 1 420px; min-width: 0">
        <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #868B98">{{pname}} · Atelier</div>
        <h1 style="margin: 6px 0 0; font-size: 26px; line-height: 1.2; font-weight: 600; letter-spacing: -0.02em">{{post.a}}<span style="color: {{light}}">{{post.em}}</span>{{post.b}}</h1>
      </div>
      <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
        <button style="height: 34px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #15161C; color: #C9CDD6; font: inherit; font-size: 12.5px; display: flex; align-items: center; gap: 8px; cursor: pointer"><span style="font-family: 'Geist Mono', monospace; color: #F1F2F4">{{version}}</span>il y a 2 min<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg></button>
        <sc-if value="{{notAdded}}" hint-placeholder-val="{{true}}"><button onClick="{{add}}" style="height: 34px; padding: 0 14px; border-radius: 9px; border: none; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Ajouter au prochain créneau</button></sc-if>
        <sc-if value="{{added}}" hint-placeholder-val="{{false}}"><span style="height: 34px; padding: 0 12px; border-radius: 9px; background: rgba(92,214,155,0.12); color: #5CD69B; font-size: 12.5px; font-weight: 500; display: flex; align-items: center; gap: 7px"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>{{addedLabel}}</span></sc-if>
      </div>
    </div>

    <div role="tablist" aria-label="Vidéos en cours" style="display: flex; flex-wrap: wrap; gap: 6px; border-bottom: 1px solid #1C1D23; padding-bottom: 12px">
      <sc-for list="{{tabs}}" as="tb" hint-placeholder-count="2">
        <button role="tab" aria-selected="{{tb.on}}" onClick="{{tb.go}}" style="height: 32px; padding: 0 12px; border-radius: 8px; font: inherit; font-size: 12.5px; font-weight: 500; display: flex; align-items: center; gap: 8px; cursor: pointer; border: 1px solid {{tb.bd}}; background: {{tb.bg}}; color: {{tb.fg}}"><span style="width: 6px; height: 6px; border-radius: 50%; background: {{tb.dot}}"></span>{{tb.label}}</button>
      </sc-for>
      <button style="height: 32px; padding: 0 12px; border-radius: 8px; border: 1px dashed #353843; background: transparent; color: #868B98; font: inherit; font-size: 12.5px; cursor: pointer">+ Nouvelle vidéo</button>
      <span style="flex-grow: 1"></span>
      <span style="align-self: center; font-size: 12px; color: #7D8290">Réserve : 18 vidéos · Déjà parties : 41</span>
    </div>

    <div style="display: flex; flex-wrap: wrap; align-items: stretch; gap: 18px">

      <section aria-label="Discussion avec Claude" style="flex: 1 1 290px; max-width: 320px; min-width: 0; display: flex; flex-direction: column; gap: 12px; padding: 14px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
        <div style="display: flex; align-items: center; justify-content: space-between">
          <span style="font-size: 13px; font-weight: 600">Claude</span>
          <span style="font-family: 'Geist Mono', monospace; font-size: 11px; color: #868B98">social-content · Édition auto</span>
        </div>
        <div style="flex-grow: 1; display: flex; flex-direction: column; gap: 12px">
          <sc-for list="{{msgs}}" as="m" hint-placeholder-count="3">
            <sc-if value="{{m.user}}" hint-placeholder-val="{{false}}">
              <div style="align-self: flex-end; max-width: 88%; padding: 8px 11px; border-radius: 12px 12px 4px 12px; background: #23252E; font-size: 12.5px; line-height: 1.5">{{m.text}}</div>
            </sc-if>
            <sc-if value="{{m.claude}}" hint-placeholder-val="{{true}}">
              <div style="display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; line-height: 1.55; color: #D9DCE2">
                <span>{{m.text}}</span>
                <sc-if value="{{m.hasTool}}" hint-placeholder-val="{{false}}"><span style="align-self: flex-start; font-family: 'Geist Mono', monospace; font-size: 10.5px; color: #AEB2BD; padding: 2px 7px; border-radius: 5px; background: #1C1E25; border: 1px solid #2A2D35">{{m.tool}}</span></sc-if>
              </div>
            </sc-if>
          </sc-for>
        </div>
        <sc-if value="{{hasPending}}" hint-placeholder-val="{{true}}">
          <div style="display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 10px; background: rgba(242,184,75,0.07); border: 1px solid rgba(242,184,75,0.28)">
            <span style="font-size: 12px; font-weight: 600; color: #F2C66E">{{pendingTitle}}</span>
            <sc-for list="{{pending}}" as="c" hint-placeholder-count="1">
              <div style="display: flex; align-items: flex-start; gap: 8px; font-size: 12px; color: #D9DCE2"><span style="font-family: 'Geist Mono', monospace; font-size: 11px; color: #F2B84B; flex: none">{{c.time}}</span><span style="flex: 1">{{c.text}}</span><button onClick="{{c.remove}}" aria-label="Retirer ce commentaire" style="width: 20px; height: 20px; border: none; border-radius: 5px; background: transparent; color: #868B98; cursor: pointer; padding: 0; display: flex; align-items: center; justify-content: center"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"></path></svg></button></div>
            </sc-for>
            <button onClick="{{sendPending}}" style="height: 30px; border-radius: 8px; border: none; background: #F2B84B; color: #1A1406; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer">Envoyer à Claude</button>
          </div>
        </sc-if>
        <label style="display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 11px; background: #0D0E12; border: 1px solid #2A2D35">
          <span style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0)">Message à Claude</span>
          <textarea rows="2" placeholder="Demande une retouche… @ pour citer un visuel" style="border: none; outline: none; resize: none; background: transparent; color: #F1F2F4; font: inherit; font-size: 12.5px"></textarea>
          <span style="display: flex; align-items: center; gap: 6px">
            <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; color: #AEB2BD; padding: 2px 6px; border-radius: 5px; background: #1C1E25">Opus</span>
            <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; color: #AEB2BD; padding: 2px 6px; border-radius: 5px; background: #1C1E25">/ méthode</span>
            <span style="flex-grow: 1"></span>
            <span aria-hidden="true" style="width: 28px; height: 28px; border-radius: 8px; background: #F1F2F4; color: #0D0E12; display: flex; align-items: center; justify-content: center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"></path></svg></span>
          </span>
        </label>
      </section>

      <section aria-label="Aperçu de la vidéo" style="flex: 999 1 380px; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 14px">
        <div style="display: flex; flex-wrap: wrap; justify-content: center; gap: 6px">
          <sc-for list="{{templates}}" as="tp" hint-placeholder-count="6">
            <button onClick="{{tp.go}}" aria-pressed="{{tp.on}}" style="height: 28px; padding: 0 10px; border-radius: 999px; font: inherit; font-size: 12px; font-weight: 500; display: flex; align-items: center; gap: 6px; cursor: pointer; border: 1px solid {{tp.bd}}; background: {{tp.bg}}; color: {{tp.fg}}">{{tp.label}}<sc-if value="{{tp.advised}}" hint-placeholder-val="{{false}}"><span style="font-family: 'Geist Mono', monospace; font-size: 9.5px; color: {{tp.adv}}">conseillé</span></sc-if></button>
          </sc-for>
        </div>

        <div style="position: relative; width: 270px; aspect-ratio: 9 / 16; border-radius: 22px; overflow: hidden; background: #000000; box-shadow: 0 0 0 1px #2C2F38, 0 24px 60px rgba(0,0,0,0.55)">
          <sc-if value="{{scene.isEnd}}" hint-placeholder-val="{{false}}">
            <div style="position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 24px; text-align: center; background: {{endBg}}">
              <sc-if value="{{hasIcon}}" hint-placeholder-val="{{false}}"><img src="img/o-icon.png" alt="" style="width: 72px; height: 72px"></sc-if>
              <span style="font-size: 26px; line-height: 1.1; font-weight: 800; letter-spacing: -0.02em; color: #FFFFFF">{{scene.em}}</span>
              <span style="font-size: 13px; font-weight: 600; color: rgba(255,255,255,0.85); padding: 6px 12px; border-radius: 999px; background: rgba(0,0,0,0.3)">{{scene.sub}}</span>
            </div>
          </sc-if>
          <sc-if value="{{scene.isShot}}" hint-placeholder-val="{{true}}">
            <img src="{{scene.img}}" alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transform: scale({{zoom}}); transition: transform 0.1s linear">
            <div style="position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 25%, rgba(0,0,0,0) 50%, rgba(0,0,0,0.75) 100%)"></div>
            <sc-if value="{{tplBoxes}}" hint-placeholder-val="{{false}}">
              <div style="position: absolute; left: 16px; right: 16px; bottom: 70px; display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center">
                <span style="background: #FFFFFF; color: #0D0E12; font-size: 17px; font-weight: 700; line-height: 1.25; padding: 5px 10px; border-radius: 6px">{{scene.a}}{{scene.em}}{{scene.b}}</span>
              </div>
            </sc-if>
            <sc-if value="{{tplPlain}}" hint-placeholder-val="{{true}}">
              <div style="position: absolute; left: 18px; right: 18px; bottom: 64px; text-align: center; font-size: 20px; line-height: 1.2; font-weight: 800; letter-spacing: -0.01em; color: #FFFFFF; text-shadow: 0 2px 12px rgba(0,0,0,0.6)">{{scene.a}}<span style="color: {{emColor}}">{{scene.em}}</span>{{scene.b}}</div>
            </sc-if>
          </sc-if>
          <sc-if value="{{tplList}}" hint-placeholder-val="{{false}}"><span style="position: absolute; top: 16px; left: 16px; width: 34px; height: 34px; border-radius: 10px; background: {{pcolor}}; color: #FFFFFF; font-size: 17px; font-weight: 800; display: flex; align-items: center; justify-content: center">{{scene.n}}</span></sc-if>
          <sc-if value="{{tplTuto}}" hint-placeholder-val="{{false}}">
            <div style="position: absolute; top: 12px; left: 12px; right: 12px; display: flex; gap: 4px">
              <sc-for list="{{bars}}" as="b" hint-placeholder-count="4"><span style="flex: 1; height: 3px; border-radius: 2px; background: rgba(255,255,255,0.3); overflow: hidden"><span style="display: block; height: 100%; background: #FFFFFF; width: {{b.w}}"></span></span></sc-for>
            </div>
          </sc-if>
          <sc-if value="{{tplDefi}}" hint-placeholder-val="{{false}}">
            <div style="position: absolute; top: 12px; left: 12px; right: 12px; display: flex; align-items: center; gap: 8px">
              <span style="flex: 1; height: 6px; border-radius: 3px; background: rgba(255,255,255,0.22); overflow: hidden"><span style="display: block; height: 100%; border-radius: 3px; width: {{fuse}}; background: {{fuseColor}}"></span></span>
              <span style="font-family: 'Geist Mono', monospace; font-size: 12px; font-weight: 600; color: {{fuseColor}}">{{fuseLabel}}</span>
            </div>
          </sc-if>
          <sc-if value="{{tplWipe}}" hint-placeholder-val="{{false}}">
            <div style="position: absolute; top: 0; bottom: 0; left: 50%; width: 3px; background: #FFFFFF"></div>
            <span style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 30px; height: 30px; border-radius: 50%; background: #FFFFFF; color: #0D0E12; font-size: 12px; font-weight: 800; display: flex; align-items: center; justify-content: center">‹›</span>
            <span style="position: absolute; top: 16px; left: 14px; font-size: 11px; font-weight: 700; color: #FFFFFF; background: rgba(0,0,0,0.5); padding: 2px 7px; border-radius: 5px">Avant</span>
            <span style="position: absolute; top: 16px; right: 14px; font-size: 11px; font-weight: 700; color: #FFFFFF; background: rgba(0,0,0,0.5); padding: 2px 7px; border-radius: 5px">Après</span>
          </sc-if>
          <sc-for list="{{pins}}" as="pn" hint-placeholder-count="0">
            <sc-if value="{{pn.here}}" hint-placeholder-val="{{false}}"><span style="position: absolute; left: 50%; top: 42%; transform: translate(-50%, -50%); max-width: 200px; padding: 6px 10px; border-radius: 10px; background: #F2B84B; color: #1A1406; font-size: 12px; font-weight: 600; box-shadow: 0 6px 20px rgba(0,0,0,0.4)">{{pn.text}}</span></sc-if>
          </sc-for>
        </div>

        <div style="width: 100%; max-width: 520px; display: flex; flex-direction: column; gap: 10px">
          <div style="position: relative; display: flex; gap: 3px; height: 30px">
            <sc-for list="{{segments}}" as="sg" hint-placeholder-count="4">
              <button onClick="{{sg.go}}" aria-label="{{sg.aria}}" style="flex-grow: {{sg.grow}}; flex-basis: 0; min-width: 0; border: none; border-radius: 6px; padding: 0 8px; font-family: 'Geist Mono', monospace; font-size: 10.5px; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; background: {{sg.bg}}; color: {{sg.fg}}">{{sg.label}}</button>
            </sc-for>
            <span style="position: absolute; top: -4px; bottom: -4px; width: 2px; border-radius: 1px; background: #FFFFFF; pointer-events: none; left: {{playhead}}"></span>
            <sc-for list="{{pins}}" as="pn" hint-placeholder-count="1"><span title="{{pn.text}}" style="position: absolute; top: -9px; width: 9px; height: 9px; margin-left: -4px; border-radius: 50%; background: #F2B84B; border: 2px solid #0D0E12; pointer-events: none; left: {{pn.left}}"></span></sc-for>
          </div>
          <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px">
            <button onClick="{{toggle}}" aria-label="{{playLabel}}" style="width: 36px; height: 36px; border-radius: 50%; border: none; background: #F1F2F4; color: #0D0E12; display: flex; align-items: center; justify-content: center; cursor: pointer">
              <sc-if value="{{playing}}" hint-placeholder-val="{{false}}"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"></path></svg></sc-if>
              <sc-if value="{{paused}}" hint-placeholder-val="{{true}}"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z"></path></svg></sc-if>
            </button>
            <span style="font-family: 'Geist Mono', monospace; font-size: 12.5px; color: #C9CDD6">{{timeLabel}} <span style="color: #6E7380">/ 0:14,0</span></span>
            <span style="flex-grow: 1"></span>
            <input value="{{draft}}" onChange="{{typeDraft}}" aria-label="Commentaire sur ce moment" placeholder="Un commentaire sur ce moment…" style="flex: 1 1 180px; height: 32px; padding: 0 10px; border-radius: 8px; border: 1px solid #2C2F38; background: #15161C; color: #F1F2F4; font: inherit; font-size: 12.5px">
            <button onClick="{{pin}}" style="height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid rgba(242,184,75,0.4); background: rgba(242,184,75,0.1); color: #F2C66E; font: inherit; font-size: 12.5px; font-weight: 500; cursor: pointer">Épingler à {{timeShort}}</button>
          </div>
        </div>
      </section>

      <section aria-label="Scènes" style="flex: 1 1 260px; max-width: 290px; min-width: 0; display: flex; flex-direction: column; gap: 10px">
        <div style="display: flex; align-items: baseline; justify-content: space-between">
          <span style="font-size: 13px; font-weight: 600">Scènes</span>
          <span style="font-size: 12px; color: #868B98">{{sceneCount}} · 14 s</span>
        </div>
        <sc-for list="{{sceneCards}}" as="sc" hint-placeholder-count="4">
          <button onClick="{{sc.go}}" style="display: flex; gap: 10px; align-items: center; width: 100%; padding: 8px; border-radius: 11px; text-align: left; font: inherit; color: inherit; cursor: pointer; border: 1px solid {{sc.bd}}; background: {{sc.bg}}">
            <span style="position: relative; width: 38px; height: 68px; flex: none; border-radius: 6px; overflow: hidden; background: {{sc.tile}}">
              <sc-if value="{{sc.hasImg}}" hint-placeholder-val="{{true}}"><img src="{{sc.img}}" alt="" style="width: 100%; height: 100%; object-fit: cover"></sc-if>
            </span>
            <span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px">
              <span style="display: flex; align-items: center; gap: 6px"><span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; color: #868B98">{{sc.n}}</span><span style="font-size: 12.5px; font-weight: 600">{{sc.label}}</span></span>
              <span style="font-size: 11.5px; color: #AEB2BD; line-height: 1.35; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical">{{sc.text}}</span>
              <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; color: #7D8290">{{sc.range}} · {{sc.crop}}</span>
            </span>
          </button>
        </sc-for>
        <div style="margin-top: 4px; display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 12px; border: 1px dashed #2E313B">
          <span style="font-size: 12.5px; font-weight: 600">Visuels du projet</span>
          <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px">
            <sc-for list="{{shelf}}" as="sh" hint-placeholder-count="4"><img src="{{sh}}" alt="" style="width: 100%; aspect-ratio: 3 / 4; object-fit: cover; border-radius: 6px"></sc-for>
          </div>
          <span style="font-size: 11.5px; color: #868B98">Glisse un visuel sur une scène, ou dépose des fichiers du Finder.</span>
        </div>
      </section>
    </div>
  </sc-if>
</div>
`, function (DCLogic) {
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = {
      t: 3.4, playing: false, tab: 0, tpl: 'defi', added: false, draft: '',
      pending: [{ t: 3.1, text: 'Le témoignage du gobelin doit rester lisible plus longtemps' }],
      sent: []
    };
  }
  componentDidMount() {
    this.timer = setInterval(() => {
      if (this.state.playing) this.setState((st) => ({ t: st.t + 0.1 >= 14 ? 0 : Math.round((st.t + 0.1) * 10) / 10 }));
    }, 100);
  }
  componentWillUnmount() { clearInterval(this.timer); }
  renderVals() {
    const s = this.state;
    const p = this.props.project || { id: 'qatlr', name: 'Qui a tué le Roi ?', color: '#8B6CFF', light: '#BBA9FF' };
    const B = (id) => DC.img(id);
    const IMG = {
      dessus: B('1a5aca801cbf32bb79479922207d2060'), suspects: B('6b42980a2f43c73a7852e7d6dd36aca7'), temo: B('581fabea67c8d2cc6b9d62d3734b2968'),
      campagne: B('4ead30f5151f926a0eda5b2769040866'), jeu: B('26f26d5dd083a479fa2e0d45c71682b8'),
      elarans: B('f119e8ecd5f23038a223800080d07aaa'), mareth: B('9c63add3b09d619d1c0413867268eb58'), vorn: B('50496e0be1630861d2560f9f60e94b96')
    };
    const DATA = {
      qatlr: {
        em: '#FFD866', endBg: '#4B2FB8', icon: false, advised: ['defi', 'recit'],
        posts: [
          { a: 'Énigme n°6 : ', em: 'un seul', b: ' suspect ment. Lequel ?', v: 'v3', scenes: [
            ['Accroche', 0, 2.5, 'dessus', 'Énigme n°6 : ', 'un seul', ' suspect ment. Lequel ?', 'ensemble'],
            ['Témoignages', 2.5, 6.5, 'temo', 'Lis bien ', 'les témoignages', '…', 'témoignages'],
            ['Suspects', 6.5, 10.5, 'suspects', 'Qui ment ? ', 'Réponds en commentaire', '', 'suspects'],
            ['Écran de fin', 10.5, 14, '', '', 'Qui a tué le Roi ?', '', 'Gratuit sur iOS et Android'] ] },
          { a: 'Le défi du ', em: 'dimanche', b: ' est le plus grand de la semaine.', v: 'v1', scenes: [
            ['Accroche', 0, 3, 'campagne', 'Le défi du ', 'dimanche', ' est le plus grand.', 'carte'],
            ['Le château', 3, 7, 'jeu', 'Un château ', '10 × 10', ' pour tout le monde.', 'château'],
            ['Défi', 7, 10.5, 'dessus', 'Tu tiens ', 'jusqu’où', ' ?', 'ensemble'],
            ['Écran de fin', 10.5, 14, '', '', 'Qui a tué le Roi ?', '', 'Le défi du jour, chaque jour'] ] }
        ]
      },
      odyssea: {
        em: '#FFB47F', endBg: '#0B0C10', icon: true, advised: ['recit', 'liste'],
        posts: [
          { a: 'It was the ', em: 'Vorn', b: '. Daylight burns their eyes.', v: 'v2', scenes: [
            ['Hook', 0, 3, 'vorn', 'It was the ', 'Vorn', '.', 'portrait'],
            ['Answer', 3, 7, 'vorn', 'Daylight ', 'burns', ' their eyes.', 'visage'],
            ['Peoples', 7, 10.5, 'mareth', 'Four peoples, ', 'four homeworlds', '.', 'portrait'],
            ['Écran de fin', 10.5, 14, '', '', 'ODYSSEA', '', 'Join the closed beta'] ] },
          { a: 'Four peoples. One empire. Who do you ', em: 'choose', b: '?', v: 'v1', scenes: [
            ['Hook', 0, 3, 'elarans', 'Four peoples. ', 'One empire.', '', 'portrait'],
            ['Elarans', 3, 6, 'elarans', 'The ', 'Elarans', ' build.', 'portrait'],
            ['Mareth', 6, 10.5, 'mareth', 'The ', 'Mareth', ' dive.', 'portrait'],
            ['Écran de fin', 10.5, 14, '', '', 'ODYSSEA', '', 'Join the closed beta'] ] }
        ]
      }
    };
    const D = DATA[p.id];
    if (!D) return { empty: true, full: false, pname: p.name };
    const post = D.posts[s.tab] || D.posts[0];
    const scenes = post.scenes.map(([label, from, to, img, a, em, b, crop], i) => ({ n: i + 1, label, from, to, img: IMG[img], hasImg: !!img, isEnd: !img, isShot: !!img, a, em, b, crop, sub: crop }));
    const cur = scenes.find((x) => s.t >= x.from && s.t < x.to) || scenes[scenes.length - 1];
    const fmt = (t) => '0:' + String(Math.floor(t)).padStart(2, '0') + ',' + Math.floor((t * 10) % 10);
    const short = (t) => '0:' + String(Math.floor(t)).padStart(2, '0');
    const set = (patch) => () => this.setState(patch);
    const TPL = [['classique', 'Classique'], ['liste', 'Liste'], ['tuto', 'Tuto'], ['defi', 'Défi'], ['recit', 'Récit'], ['avant-apres', 'Avant / après']];
    const templates = TPL.map(([id, label]) => {
      const on = s.tpl === id;
      return { label, on, advised: D.advised.indexOf(id) >= 0, adv: on ? '#5A4A00' : '#F2C66E', bd: on ? '#F1F2F4' : '#2C2F38', bg: on ? '#F1F2F4' : 'transparent', fg: on ? '#0D0E12' : '#C9CDD6', go: set({ tpl: id }) };
    });
    const local = s.t - cur.from, len = cur.to - cur.from;
    const left = Math.max(0, 10.5 - s.t);
    const pins = s.pending.map((c) => ({ text: c.text, left: (c.t / 14 * 100) + '%', here: Math.abs(s.t - c.t) < 0.6 }));
    const segments = scenes.map((x) => {
      const on = x === cur;
      return { label: x.n + ' ' + x.label, grow: x.to - x.from, bg: on ? 'rgba(241,242,244,0.92)' : '#22242B', fg: on ? '#0D0E12' : '#AEB2BD', aria: 'Aller à la scène ' + x.n + ', ' + x.label, go: set({ t: x.from + 0.05 }) };
    });
    const sceneCards = scenes.map((x) => {
      const on = x === cur;
      return {
        n: String(x.n).padStart(2, '0'), label: x.label, text: x.isEnd ? x.em + ' · ' + x.sub : x.a + x.em + x.b, img: x.img, hasImg: x.hasImg, tile: x.isEnd ? D.endBg : '#1C1E25',
        range: short(x.from) + '–' + short(x.to), crop: x.isEnd ? 'écran de fin' : 'cadrage ' + x.crop,
        bd: on ? '#4A4E5B' : '#24262E', bg: on ? '#1C1E25' : '#15161C', go: set({ t: x.from + 0.05 })
      };
    });
    const baseMsgs = [
      { claude: true, text: 'J’ai préparé la vidéo avec le modèle Défi : accroche, témoignages, suspects, écran de fin. 14 secondes, sans musique.', tool: 'Écrit · atelier/' + (p.id === 'qatlr' ? 'noel-avent-06' : 'answer-vorn') + '.json · v1' },
      { user: true, text: 'La 2e scène passe trop vite, et cadre sur le témoignage du gobelin.' },
      { claude: true, text: 'Scène 2 allongée à 4 s, cadrage « témoignages » centré sur le gobelin. ' + post.v + ' prête : regarde à 0:03.', tool: 'Modifié · scènes 2 et 3' }
    ];
    const msgs = baseMsgs.concat(s.sent).map((m) => ({ user: !!m.user, claude: !!m.claude, text: m.text, hasTool: !!m.tool, tool: m.tool || '' }));
    const tabs = D.posts.map((x, i) => {
      const on = s.tab === i;
      return { label: (x.a + x.em + x.b).slice(0, 34) + ((x.a + x.em + x.b).length > 34 ? '…' : ''), on, bd: on ? '#3A3D47' : '#24262E', bg: on ? '#1C1E25' : 'transparent', fg: on ? '#F1F2F4' : '#AEB2BD', dot: i === 0 ? '#F2B84B' : '#868B98', go: set({ tab: i, t: 0.5, added: false }) };
    });
    const bars = scenes.map((x) => ({ w: s.t >= x.to ? '100%' : s.t < x.from ? '0%' : ((s.t - x.from) / (x.to - x.from) * 100) + '%' }));
    return {
      empty: false, full: true, pname: p.name, light: p.light, pcolor: p.color, post, version: post.v,
      notAdded: !s.added, added: s.added, addedLabel: 'Ajoutée · dim. 13 déc. 18:00', add: set({ added: true }),
      tabs, templates, scene: cur, endBg: D.endBg, hasIcon: D.icon, emColor: D.em,
      zoom: (1 + Math.min(1, local / len) * 0.06).toFixed(3),
      tplBoxes: s.tpl === 'recit', tplPlain: s.tpl !== 'recit', tplList: s.tpl === 'liste' && !cur.isEnd, tplTuto: s.tpl === 'tuto', tplDefi: s.tpl === 'defi' && !cur.isEnd, tplWipe: s.tpl === 'avant-apres' && !cur.isEnd,
      bars, fuse: (left / 10.5 * 100) + '%', fuseColor: left <= 3 ? '#FF6E6E' : '#FFFFFF', fuseLabel: '0:' + String(Math.ceil(left)).padStart(2, '0'),
      pins, segments, playhead: (s.t / 14 * 100) + '%', playing: s.playing, paused: !s.playing, playLabel: s.playing ? 'Pause' : 'Lecture',
      toggle: set({ playing: !s.playing }), timeLabel: fmt(s.t), timeShort: short(s.t), draft: s.draft,
      typeDraft: (e) => this.setState({ draft: e.target.value }),
      pin: () => this.setState({ pending: s.pending.concat([{ t: s.t, text: s.draft.trim() || 'Retoucher ce moment' }]), draft: '' }),
      hasPending: s.pending.length > 0,
      pendingTitle: s.pending.length > 1 ? s.pending.length + ' commentaires épinglés, prêts à partir' : '1 commentaire épinglé, prêt à partir',
      pending: s.pending.map((c, i) => ({ time: short(c.t), text: c.text, remove: () => this.setState({ pending: s.pending.filter((_, j) => j !== i) }) })),
      sendPending: () => this.setState({
        sent: s.sent.concat([
          { user: true, text: s.pending.map((c) => short(c.t) + ' — ' + c.text).join(' · ') },
          { claude: true, text: 'Je reprends ' + (s.pending.length > 1 ? 'ces ' + s.pending.length + ' moments' : 'ce moment') + ' et je te prépare la version suivante.', tool: 'En cours…' }
        ]),
        pending: []
      }),
      msgs, sceneCards, sceneCount: scenes.length + ' scènes',
      shelf: p.id === 'qatlr' ? [IMG.dessus, IMG.temo, IMG.suspects, IMG.campagne] : [IMG.vorn, IMG.mareth, IMG.elarans, IMG.vorn]
    };
  }
}
return Component;
});
