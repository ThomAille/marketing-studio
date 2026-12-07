/* Écran « Planning » de la maquette : gabarit puis logique. */
DC.define('Planning', `
<div style="box-sizing: border-box; padding: 28px 36px 48px; display: flex; flex-direction: column; gap: 22px; background: #0D0E12; color: #F1F2F4; font-family: Geist, -apple-system, sans-serif; font-size: 13.5px; line-height: 1.45">

  <div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 16px">
    <div style="flex: 1 1 420px; min-width: 0">
      <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #868B98">Planning · tous les projets</div>
      <h1 style="margin: 6px 0 0; font-size: 30px; line-height: 1.15; font-weight: 600; letter-spacing: -0.025em">{{weekLabel}}</h1>
      <p style="margin: 6px 0 0; font-size: 14px; color: #AEB2BD">{{lead}}</p>
    </div>
    <div style="display: flex; align-items: center; gap: 6px">
      <button onClick="{{prev}}" aria-label="Semaine précédente" style="width: 34px; height: 34px; border-radius: 9px; border: 1px solid #2C2F38; background: #15161C; color: #C9CDD6; display: flex; align-items: center; justify-content: center; cursor: pointer"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"></path></svg></button>
      <button onClick="{{thisWeek}}" style="height: 34px; padding: 0 14px; border-radius: 9px; border: 1px solid #2C2F38; background: #15161C; color: {{thisWeekFg}}; font: inherit; font-size: 13px; font-weight: 500; cursor: pointer">Cette semaine</button>
      <button onClick="{{next}}" aria-label="Semaine suivante" style="width: 34px; height: 34px; border-radius: 9px; border: 1px solid #2C2F38; background: #15161C; color: #C9CDD6; display: flex; align-items: center; justify-content: center; cursor: pointer"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"></path></svg></button>
    </div>
  </div>

  <sc-if value="{{showManual}}" hint-placeholder-val="{{true}}">
    <section aria-label="Ce qui attend ta main" style="display: flex; flex-direction: column; gap: 12px; padding: 16px 18px; border-radius: 14px; border: 1px solid rgba(242,184,75,0.3); background: rgba(242,184,75,0.06)">
      <div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 12px">
        <h2 style="margin: 0; display: flex; align-items: center; gap: 9px; font-size: 15px; font-weight: 600"><span style="width: 8px; height: 8px; border-radius: 50%; background: #F2B84B"></span>{{manualTitle}}</h2>
        <span style="font-size: 12.5px; color: #AEB2BD">{{manualNote}}</span>
      </div>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: 10px">
        <sc-for list="{{manual}}" as="m" hint-placeholder-count="2">
          <div style="display: flex; align-items: center; gap: 12px; padding: 10px 12px 10px 10px; border-radius: 11px; background: #15161C; border: 1px solid #24262E">
            <sc-if value="{{m.isVideo}}" hint-placeholder-val="{{true}}"><img src="{{m.img}}" alt="" style="width: 44px; height: 78px; object-fit: cover; border-radius: 6px; flex: none"></sc-if>
            <sc-if value="{{m.isCarousel}}" hint-placeholder-val="{{false}}"><span aria-hidden="true" style="width: 44px; height: 55px; flex: none; box-sizing: border-box; border-radius: 6px; background: {{m.sl.bg}}; border-top: 3px solid {{m.sl.band}}; padding: 5px 4px; overflow: hidden; font-family: {{m.sl.font}}; font-size: 8.5px; line-height: 1.05; font-weight: 700; color: {{m.sl.fg}}">{{m.hook}}</span></sc-if>
            <sc-if value="{{m.isText}}" hint-placeholder-val="{{false}}"><span aria-hidden="true" style="width: 44px; height: 78px; flex: none; box-sizing: border-box; border-radius: 6px; background: #FFFFFF; padding: 7px 5px; display: flex; flex-direction: column; gap: 4px"><span style="width: 12px; height: 12px; border-radius: 50%; background: {{m.pc}}"></span><span style="height: 3px; border-radius: 2px; background: #1D2226"></span><span style="height: 3px; width: 80%; border-radius: 2px; background: #1D2226"></span><span style="height: 2px; border-radius: 2px; background: #B9C0C7; margin-top: 3px"></span><span style="height: 2px; border-radius: 2px; background: #B9C0C7"></span><span style="height: 2px; width: 70%; border-radius: 2px; background: #B9C0C7"></span></span></sc-if>
            <div style="flex: 1; min-width: 0">
              <div style="font-size: 13px; font-weight: 600; line-height: 1.35">{{m.hook}}</div>
              <div style="font-size: 12px; color: #868B98; margin-top: 3px">{{m.meta}}</div>
            </div>
            <sc-if value="{{m.done}}" hint-placeholder-val="{{false}}">
              <span style="display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 500; color: #5CD69B"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>{{m.doneText}}</span>
            </sc-if>
            <sc-if value="{{m.todo}}" hint-placeholder-val="{{true}}">
              <div style="display: flex; flex-direction: column; gap: 6px; flex: none">
                <button onClick="{{m.copy}}" style="height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid #2C2F38; background: transparent; color: #C9CDD6; font: inherit; font-size: 12px; cursor: pointer">{{m.copyLabel}}</button>
                <button onClick="{{m.markDone}}" style="height: 30px; padding: 0 10px; border-radius: 8px; border: none; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer">{{m.doneLabel}}</button>
              </div>
            </sc-if>
          </div>
        </sc-for>
      </div>
      <sc-if value="{{hasDelegated}}" hint-placeholder-val="{{false}}">
        <div style="display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: #AEB2BD"><span style="width: 8px; height: 8px; border-radius: 2px; background: {{delegatedColor}}"></span>{{delegated}}</div>
      </sc-if>
    </section>
  </sc-if>

  <div style="display: flex; flex-wrap: wrap; align-items: flex-start; gap: 18px">
    <div style="flex: 999 1 560px; min-width: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 10px">
      <sc-for list="{{days}}" as="d" hint-placeholder-count="7">
        <div style="display: flex; flex-direction: column; gap: 12px; min-width: 0">
          <div style="display: flex; align-items: center; gap: 6px; padding: 0 2px 8px; border-bottom: 1px solid {{d.line}}">
            <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; letter-spacing: 0.08em; text-transform: uppercase; color: {{d.lc}}">{{d.dow}}</span>
            <span style="font-size: 16px; font-weight: 600; padding: 0 6px; border-radius: 6px; color: {{d.nc}}; background: {{d.nbg}}">{{d.num}}</span>
          </div>
          <sc-for list="{{d.items}}" as="it" hint-placeholder-count="2">
            <button onClick="{{it.pick}}" aria-label="{{it.aria}}" style="display: flex; flex-direction: column; gap: 7px; width: 100%; padding: 0; border: none; background: transparent; color: inherit; text-align: left; cursor: pointer; font: inherit">
              <div style="position: relative; width: 100%; aspect-ratio: 9 / 16; border-radius: 10px; overflow: hidden; background: #1C1E25; box-shadow: {{it.ring}}; opacity: {{it.op}}">
                <sc-if value="{{it.isVideo}}" hint-placeholder-val="{{true}}">
                <img src="{{it.img}}" alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover">
                <div style="position: absolute; inset: 0; background: linear-gradient(180deg, rgba(8,9,12,0.55) 0%, rgba(8,9,12,0) 26%, rgba(8,9,12,0) 42%, rgba(8,9,12,0.94) 100%)"></div>
                <div style="position: absolute; left: 8px; right: 8px; bottom: 8px; font-size: 11.5px; line-height: 1.25; font-weight: 700; color: #FFFFFF">{{it.a}}<span style="color: {{it.emc}}">{{it.em}}</span>{{it.b}}</div>
                </sc-if>
                <sc-if value="{{it.isText}}" hint-placeholder-val="{{false}}">
                <div style="position: absolute; inset: 0; box-sizing: border-box; background: #FFFFFF; color: #1D2226; padding: 34px 9px 9px; display: flex; flex-direction: column; gap: 7px">
                  <span style="display: flex; align-items: center; gap: 5px"><span style="width: 18px; height: 18px; border-radius: 50%; flex: none; background: {{it.pc}}; color: #0D0E12; font-size: 7.5px; font-weight: 700; display: flex; align-items: center; justify-content: center">{{it.short}}</span><span style="font-size: 9px; font-weight: 600; line-height: 1.2">{{it.pname}}</span></span>
                  <span style="font-size: 11px; line-height: 1.3; font-weight: 700">{{it.a}}{{it.em}}{{it.b}}</span>
                  <span style="flex: 1; min-height: 0; overflow: hidden; font-size: 9.5px; line-height: 1.45; color: #56687A; white-space: pre-line">{{it.body}}</span>
                  <span style="font-size: 9px; font-weight: 600; color: #56687A">… voir plus</span>
                </div>
                </sc-if>
                <sc-if value="{{it.isCarousel}}" hint-placeholder-val="{{false}}">
                <div style="position: absolute; inset: 0; box-sizing: border-box; background: {{it.sl.bg}}; border-top: 4px solid {{it.sl.band}}; padding: 30px 9px 22px; display: flex; flex-direction: column; gap: 7px; overflow: hidden">
                  <span style="font-family: {{it.sl.font}}; font-size: {{it.sl.size}}; line-height: 1.12; font-weight: 700; color: {{it.sl.fg}}; display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden">{{it.a}}<span style="color: {{it.sl.em}}">{{it.em}}</span>{{it.b}}</span>
                  <span style="font-size: 9px; line-height: 1.4; color: {{it.sl.sub}}; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden">{{it.slide2}}</span>
                  <span style="position: absolute; left: 9px; bottom: 7px; font-family: 'Geist Mono', monospace; font-size: 9px; font-weight: 600; color: {{it.sl.sub}}">Carrousel · 1/{{it.count}}</span>
                </div>
                </sc-if>
                <div style="position: absolute; top: 7px; left: 7px; right: 7px; display: flex; align-items: center; justify-content: space-between">
                  <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; font-weight: 600; color: #FFFFFF; background: rgba(0,0,0,0.55); padding: 1px 6px; border-radius: 5px">{{it.t}}</span>
                  <span style="width: 9px; height: 9px; border-radius: 50%; background: {{it.sc}}; box-shadow: 0 0 0 2px rgba(0,0,0,0.5)"></span>
                </div>
              </div>
              <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px">
                <span style="width: 7px; height: 7px; border-radius: 2px; margin-right: 2px; background: {{it.pc}}"></span>
                <sc-for list="{{it.nets}}" as="n" hint-placeholder-count="3"><span title="{{n.title}}" style="font-family: 'Geist Mono', monospace; font-size: 9.5px; font-weight: 600; padding: 1px 4px; border-radius: 4px; color: {{n.c}}; background: {{n.bg}}">{{n.k}}</span></sc-for>
              </div>
              <div style="font-size: 11.5px; color: #8E93A0; line-height: 1.3">{{it.line}}</div>
            </button>
          </sc-for>
          <sc-if value="{{d.gap}}" hint-placeholder-val="{{false}}">
            <div style="aspect-ratio: 9 / 16; box-sizing: border-box; border-radius: 10px; border: 1.5px dashed rgba(242,184,75,0.45); padding: 10px; display: flex; flex-direction: column; justify-content: flex-end; gap: 4px">
              <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; color: #F2B84B">17:00 · Odyssea</span>
              <span style="font-size: 12px; font-weight: 600; line-height: 1.3">Réserve vide</span>
              <span style="font-size: 11px; color: #A3A8B4; line-height: 1.35">L’assistant écrit de nouveaux posts demain à 07:00.</span>
            </div>
          </sc-if>
          <sc-if value="{{d.empty}}" hint-placeholder-val="{{false}}">
            <div style="padding: 18px 8px; border-radius: 10px; border: 1px dashed #2C2F38; text-align: center; font-size: 12px; color: #7D8290">Rien de prévu</div>
          </sc-if>
        </div>
      </sc-for>
    </div>

    <sc-if value="{{hasSel}}" hint-placeholder-val="{{false}}">
      <aside aria-label="Détail du post" style="flex: 1 1 320px; max-width: 340px; box-sizing: border-box; display: flex; flex-direction: column; gap: 16px; padding: 16px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px">
          <span style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: #868B98">{{sel.when}}</span>
          <button onClick="{{close}}" aria-label="Fermer le détail" style="width: 30px; height: 30px; border-radius: 8px; border: none; background: #1C1E25; color: #AEB2BD; display: flex; align-items: center; justify-content: center; cursor: pointer"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"></path></svg></button>
        </div>
        <div style="display: flex; gap: 14px">
          <sc-if value="{{sel.isText}}" hint-placeholder-val="{{false}}">
          <div style="width: 128px; flex: none; aspect-ratio: 9 / 16; box-sizing: border-box; border-radius: 10px; background: #FFFFFF; color: #1D2226; padding: 10px 9px; display: flex; flex-direction: column; gap: 6px; overflow: hidden">
            <span style="display: flex; align-items: center; gap: 5px"><span style="width: 18px; height: 18px; border-radius: 50%; flex: none; background: {{sel.pc}}; color: #0D0E12; font-size: 7.5px; font-weight: 700; display: flex; align-items: center; justify-content: center">{{sel.short}}</span><span style="font-size: 9px; font-weight: 600">{{sel.project}}</span></span>
            <span style="font-size: 10px; line-height: 1.45; white-space: pre-line; overflow: hidden">{{sel.cap}}</span>
          </div>
          </sc-if>
          <sc-if value="{{sel.isCarousel}}" hint-placeholder-val="{{false}}">
          <div style="position: relative; width: 128px; flex: none; aspect-ratio: 4 / 5; align-self: flex-start; box-sizing: border-box; border-radius: 10px; background: {{sel.sl.bg}}; padding: 12px 10px; display: flex; flex-direction: column; justify-content: center; gap: 6px">
            <span style="font-family: {{sel.sl.font}}; font-size: {{sel.sl.size}}; line-height: 1.12; font-weight: 700; color: {{sel.sl.fg}}">{{sel.a}}<span style="color: {{sel.sl.em}}">{{sel.em}}</span>{{sel.b}}</span>
            <span style="position: absolute; right: 7px; bottom: 6px; font-family: 'Geist Mono', monospace; font-size: 9px; font-weight: 600; color: {{sel.sl.sub}}">1/{{sel.count}}</span>
          </div>
          </sc-if>
          <sc-if value="{{sel.isVideo}}" hint-placeholder-val="{{true}}">
          <div style="position: relative; width: 128px; flex: none; aspect-ratio: 9 / 16; border-radius: 10px; overflow: hidden; background: #1C1E25">
            <img src="{{sel.img}}" alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover">
            <div style="position: absolute; inset: 0; background: rgba(8,9,12,0.25); display: flex; align-items: center; justify-content: center">
              <span style="width: 40px; height: 40px; border-radius: 50%; background: rgba(255,255,255,0.92); color: #0D0E12; display: flex; align-items: center; justify-content: center"><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z"></path></svg></span>
            </div>
            <span style="position: absolute; right: 6px; bottom: 6px; font-family: 'Geist Mono', monospace; font-size: 10px; color: #FFFFFF; background: rgba(0,0,0,0.6); padding: 1px 5px; border-radius: 4px">0:14</span>
          </div>
          </sc-if>
          <div style="display: flex; flex-direction: column; gap: 8px; min-width: 0">
            <span style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #AEB2BD"><span style="width: 8px; height: 8px; border-radius: 2px; background: {{sel.pc}}"></span>{{sel.project}}</span>
            <h3 style="margin: 0; font-size: 16px; line-height: 1.3; font-weight: 600; letter-spacing: -0.01em">{{sel.a}}<span style="color: {{sel.emc}}">{{sel.em}}</span>{{sel.b}}</h3>
            <span style="align-self: flex-start; font-size: 11.5px; padding: 2px 8px; border-radius: 999px; border: 1px solid #2C2F38; color: #AEB2BD">Pilier · {{sel.pillar}}</span>
            <span style="align-self: flex-start; font-family: 'Geist Mono', monospace; font-size: 10.5px; color: #868B98">{{sel.format}}</span>
          </div>
        </div>
        <div style="display: flex; flex-direction: column; border: 1px solid #24262E; border-radius: 11px; overflow: hidden">
          <sc-for list="{{sel.nets}}" as="n" hint-placeholder-count="3">
            <div style="display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-bottom: 1px solid #1F2128">
              <span style="font-family: 'Geist Mono', monospace; font-size: 10px; font-weight: 600; width: 24px; text-align: center; padding: 2px 0; border-radius: 5px; color: {{n.c}}; background: {{n.bg}}">{{n.k}}</span>
              <div style="flex: 1; min-width: 0">
                <div style="font-size: 13px; font-weight: 500">{{n.name}}</div>
                <div style="font-size: 11.5px; color: #868B98">{{n.detail}}</div>
              </div>
              <span style="display: flex; align-items: center; gap: 6px; font-size: 12px; color: {{n.c}}"><span style="width: 7px; height: 7px; border-radius: 50%; background: {{n.c}}"></span>{{n.label}}</span>
            </div>
          </sc-for>
        </div>
        <div style="display: flex; flex-direction: column; gap: 6px">
          <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase; color: #7D8290">{{sel.capLabel}}</span>
          <p style="margin: 0; padding: 10px 12px; border-radius: 10px; background: #0D0E12; border: 1px solid #22242B; font-size: 12.5px; line-height: 1.55; color: #C9CDD6; white-space: pre-line">{{sel.cap}}</p>
        </div>
        <sc-if value="{{sel.hasWho}}" hint-placeholder-val="{{false}}">
          <div style="display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; border-radius: 10px; border: 1px solid rgba(242,184,75,0.3); background: rgba(242,184,75,0.06); font-size: 12.5px; line-height: 1.45; color: #E3E5EA"><span style="width: 7px; height: 7px; margin-top: 6px; border-radius: 50%; flex: none; background: #F2B84B"></span>{{sel.who}}</div>
        </sc-if>
        <div style="display: flex; flex-wrap: wrap; gap: 8px">
          <sc-if value="{{sel.canValidate}}" hint-placeholder-val="{{false}}"><button onClick="{{validate}}" style="flex: 1 1 100%; height: 36px; border-radius: 9px; border: none; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Valider : il part tout seul {{sel.whenShort}}</button></sc-if>
          <sc-if value="{{sel.canResend}}" hint-placeholder-val="{{false}}"><button style="flex: 1 1 100%; height: 34px; border-radius: 9px; border: 1px solid #2C2F38; background: transparent; color: #C9CDD6; font: inherit; font-size: 12.5px; cursor: pointer">Renvoyer le lien de validation</button></sc-if>
          <button onClick="{{openAtelier}}" style="flex: 1 1 100%; height: 36px; border-radius: 9px; border: {{sel.atelierBorder}}; background: {{sel.atelierBg}}; color: {{sel.atelierFg}}; font: inherit; font-size: 13px; font-weight: 600; display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8H4zM4 11l-.88-3.24a2 2 0 0 1 1.4-2.46l11.6-3.12a2 2 0 0 1 2.45 1.41L19.5 7 4 11z"></path></svg>Retoucher dans l’Atelier</button>
          <button style="flex: 1; height: 34px; border-radius: 9px; border: 1px solid #2C2F38; background: transparent; color: #C9CDD6; font: inherit; font-size: 12.5px; cursor: pointer">Copier le texte</button>
          <button style="flex: 1; height: 34px; border-radius: 9px; border: 1px solid rgba(255,110,110,0.35); background: transparent; color: #FF8A8A; font: inherit; font-size: 12.5px; cursor: pointer">Retirer</button>
        </div>
      </aside>
    </sc-if>
  </div>

  <section style="display: flex; flex-direction: column; gap: 14px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
    <div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 12px">
      <h2 style="margin: 0; font-size: 15px; font-weight: 600">Réserve de posts</h2>
      <span style="font-size: 12.5px; color: #868B98">Sous 5 jours de réserve, l’assistant écrit de nouveaux posts au passage du matin, dans le format de chaque projet.</span>
    </div>
    <sc-for list="{{reserve}}" as="r" hint-placeholder-count="3">
      <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px">
        <span style="flex: 0 0 170px; display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 500"><span style="width: 8px; height: 8px; border-radius: 2px; background: {{r.color}}"></span>{{r.name}}</span>
        <div style="flex: 1 1 200px; height: 8px; border-radius: 4px; background: #22242B; overflow: hidden"><div style="height: 100%; border-radius: 4px; width: {{r.pct}}; background: {{r.bar}}"></div></div>
        <span style="flex: 0 0 260px; font-size: 12.5px; color: {{r.fg}}">{{r.label}}</span>
      </div>
    </sc-for>
  </section>
</div>
`, function (DCLogic) {
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { week: 0, sel: null, done: {}, copied: null };
  }
  renderVals() {
    const s = this.state;
    const hidden = this.props.hidden || {};
    const eh = this.props.install === 'eh';
    const IMG = {
      dessus: 'img/q-avent-dessus.jpg', suspects: 'img/q-avent-suspects.jpg', temo: 'img/q-avent-temoignages.jpg',
      campagne: 'img/q-campagne.jpg', jeu: 'img/q-jeu.jpg',
      elarans: 'img/o-elarans.jpg', mareth: 'img/o-mareth.jpg', vorn: 'img/o-vorn.jpg'
    };
    const PRJ = {
      qatlr: { name: 'Qui a tué le Roi ?', short: 'QR', color: '#8B6CFF', em: '#FFD866' },
      odyssea: { name: 'Odyssea', short: 'O', color: '#FF8A3D', em: '#FFB47F' },
      thomas: { name: 'Thomas Ailleaume', short: 'TA', color: '#3FB6A8', em: '#86DACF', mine: true, slide: { bg: '#FFFFFF', band: '#3FB6A8', fg: '#0D0E12', em: '#1F8A7D', sub: '#56687A', font: 'Geist, sans-serif', size: '12px' } },
      ecrire: { name: 'Écrivons une histoire', short: 'EH', color: '#F07AA8', em: '#F7B3CE', mine: true, slide: { bg: '#E8F9F7', band: '#FFC577', fg: '#376B58', em: '#D0643C', sub: '#376B58', font: "'Caveat', cursive", size: '17px' } }
    };
    const ST = { pub: ['#5CD69B', 'rgba(92,214,155,0.14)', 'Publié'], prog: ['#6EA8FF', 'rgba(110,168,255,0.15)', 'Programmé'], hand: ['#F2B84B', 'rgba(242,184,75,0.16)', 'À publier'], val: ['#F2B84B', 'rgba(242,184,75,0.16)', 'À valider'], plan: ['#A3A8B4', 'rgba(163,168,180,0.12)', 'Prévu'], fail: ['#FF6E6E', 'rgba(255,110,110,0.15)', 'Échec'] };
    const NET = { TT: 'TikTok', IG: 'Instagram', YT: 'YouTube', X: 'X', LI: 'LinkedIn' };
    const WEEKS = [
      { label: '30 novembre – 6 décembre', days: ['30', '1', '2', '3', '4', '5', '6'], today: 6 },
      { label: '7 – 13 décembre', days: ['7', '8', '9', '10', '11', '12', '13'], today: -1 }
    ];
    const DOW = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.', 'Dim.'];
    const enigma = (n) => 'Énigme n°' + n + ' sur 24. Les 3 suspects sont placés et chacun témoigne… mais un seul ment. La solution arrive demain.';
    const P = (id, w, d, t, p, a, em, b, img, pillar, nets, cap) => ({ id, w, d, t, p, a, em, b, img, pillar, nets, cap, kind: 'video' });
    const K = (id, w, d, t, p, kind, a, em, b, pillar, nets, cap, extra) => Object.assign({ id, w, d, t, p, kind, a, em, b, pillar, nets, cap }, extra || {});
    const ehVal = [['IG', 'val', 'Attend ta validation, puis part tout seul']];
    const Q3 = (tt, ig, yt) => [['TT'].concat(tt), ['IG'].concat(ig), ['YT'].concat(yt)];
    const O3 = (tt, yt, x) => [['TT'].concat(tt), ['YT'].concat(yt), ['X'].concat(x)];
    const planQ = Q3(['plan', 'Brouillon envoyé le matin même'], ['prog', 'Part toute seule à 18:00'], ['plan', 'Mise en ligne 3 jours avant']);
    const progQ = Q3(['plan', 'Brouillon envoyé le matin même'], ['prog', 'Part toute seule à 18:00'], ['prog', 'Mise en ligne programmée']);
    const ALLPOSTS = [
      P('o1', 0, 0, '17:00', 'odyssea', 'First empire? The game points you to ', 'the Elarans', '', 'elarans', 'Univers', O3(['pub', '142 vues'], ['pub', '61 vues'], ['pub', '23 vues']), 'Not sure where to start? The founding screen marks the Elarans as recommended for a first game.'),
      P('q1', 0, 0, '18:00', 'qatlr', 'Le château en novembre… et ', 'en décembre', '.', 'campagne', 'Le jeu', Q3(['pub', '118 vues'], ['pub', '19 vues'], ['pub', '34 vues']), 'Tout le mois de décembre, le château se met à l’heure de Noël : neige, sapins, guirlandes.'),
      P('q2', 0, 1, '18:00', 'qatlr', 'Cette nuit, quelqu’un a ', 'volé les cadeaux', ' du château.', 'dessus', 'Énigmes', Q3(['pub', '533 vues'], ['pub', '29 vues'], ['pub', '164 vues']), 'Au pied du sapin, il n’y a plus de cadeaux ! Tout le mois de décembre, une énigme par jour.'),
      P('o2', 0, 2, '17:00', 'odyssea', 'Their cities ', 'float', '. Their fortune lies at the bottom.', 'mareth', 'Univers', O3(['pub', '96 vues'], ['pub', '44 vues'], ['fail', 'La session Chrome était fermée']), 'The Mareth: amphibious, slate-blue skin, glowing eyes, long black robes.'),
      P('q3', 0, 2, '18:00', 'qatlr', 'Énigme n°2 : ', 'un seul', ' suspect ment. Lequel ?', 'suspects', 'Énigmes', Q3(['pub', '63 vues'], ['pub', '12 vues'], ['pub', '21 vues']), enigma(2)),
      P('q4', 0, 3, '12:00', 'qatlr', 'Un sudoku… mais avec ', 'un meurtre', '.', 'temo', 'Apprendre à démasquer', Q3(['pub', '561 vues'], ['pub', '76 vues'], ['pub', '50 vues']), 'Le roi a été retrouvé mort sur son trône. Avec les indices, tu places chaque suspect.'),
      P('q5', 0, 3, '18:00', 'qatlr', 'Énigme n°3 : tu trouves ', 'le voleur', ' ?', 'temo', 'Énigmes', Q3(['pub', '64 vues'], ['pub', '11 vues'], ['pub', '19 vues']), enigma(3)),
      P('q6', 0, 4, '12:00', 'qatlr', 'Tu es sur Android ? ', 'Ce jeu est enfin pour toi.', '', 'jeu', 'Le jeu', Q3(['pub', '194 vues'], ['pub', '25 vues'], ['pub', '15 vues']), 'C’est officiel : « Qui a tué le Roi ? » est sorti sur Android !'),
      P('o3', 0, 4, '17:00', 'odyssea', 'One of these peoples can’t stand ', 'daylight', '. Which one?', 'vorn', 'Énigme', O3(['pub', '128 vues'], ['pub', '52 vues'], ['pub', '31 vues']), 'Four peoples, four homeworlds. For one of them, daylight burns.'),
      P('q7', 0, 4, '18:00', 'qatlr', 'Énigme n°4 : quelqu’un ment… ', 'mais qui', ' ?', 'dessus', 'Énigmes', Q3(['pub', '58 vues'], ['pub', '13 vues'], ['pub', '18 vues']), enigma(4)),
      P('q8', 0, 5, '18:00', 'qatlr', 'Énigme n°5 : qui a volé ', 'les cadeaux', ' ?', 'suspects', 'Énigmes', Q3(['hand', 'Brouillon dans ta boîte TikTok depuis hier'], ['pub', '14 vues'], ['pub', '22 vues']), enigma(5)),
      P('q9', 0, 6, '18:00', 'qatlr', 'Énigme n°6 : ', 'un seul', ' suspect ment. Lequel ?', 'temo', 'Énigmes', Q3(['hand', 'Brouillon envoyé ce matin à 07:02'], ['prog', 'Part toute seule à 18:00'], ['prog', 'Publication programmée à 18:00']), enigma(6)),
      P('o4', 1, 0, '17:00', 'odyssea', 'It was the ', 'Vorn', '. Daylight burns their eyes.', 'vorn', 'Réponse', O3(['plan', 'Brouillon envoyé le matin même'], ['prog', 'Mise en ligne programmée'], ['plan', 'Publié par Chrome à 17:00']), 'It was the Vorn. Daylight burns their eyes, and they have learned to read the dark.'),
      P('q10', 1, 0, '18:00', 'qatlr', 'Énigme n°7 : tu trouves ', 'le voleur', ' ?', 'dessus', 'Énigmes', progQ, enigma(7)),
      P('q11', 1, 1, '18:00', 'qatlr', 'Les cadeaux ont disparu. ', 'Un de ces 3 suspects', ' ment.', 'suspects', 'Énigmes', progQ, enigma(8)),
      P('o5', 1, 2, '17:00', 'odyssea', 'Four peoples. One empire. Who do you ', 'choose', '?', 'elarans', 'Communauté', O3(['plan', 'Brouillon envoyé le matin même'], ['prog', 'Mise en ligne programmée'], ['plan', 'Publié par Chrome à 17:00']), 'Every empire in Odyssea starts on the same screen: choosing your people.'),
      P('q12', 1, 2, '18:00', 'qatlr', 'Plus un seul cadeau sous le sapin. ', 'Qui ment ?', '', 'temo', 'Énigmes', progQ, enigma(9)),
      P('q13', 1, 3, '18:00', 'qatlr', '3 suspects, 3 témoignages… et ', 'un seul mensonge', '.', 'dessus', 'Énigmes', planQ, enigma(10)),
      P('q14', 1, 4, '18:00', 'qatlr', 'Quelqu’un a vidé le pied du sapin. ', 'Tu le trouves ?', '', 'suspects', 'Énigmes', planQ, enigma(11)),
      P('q15', 1, 5, '12:00', 'qatlr', 'Les vacances : ', 'le pire ennemi', ' de ta série de défis.', 'campagne', 'Défis du détective', planQ, 'Pendant les vacances, on oublie vite son défi du jour… Chaque jour, un nouveau château.'),
      P('q16', 1, 5, '18:00', 'qatlr', 'Le voleur de cadeaux est ', 'dans ce château', '.', 'temo', 'Énigmes', planQ, enigma(12)),
      P('q17', 1, 6, '18:00', 'qatlr', 'Le château grandit : ', '4 suspects', ', un seul voleur.', 'dessus', 'Énigmes', planQ, enigma(13)),
      K('t1', 1, 1, '08:30', 'thomas', 'text', 'Je déteste faire de la com. ', 'Alors j’ai codé l’outil qui la fait à ma place', '.', 'Les coulisses', [['LI', 'val', 'Attend ta validation, puis part tout seul']],
        'Il y a un mois, je sortais mon jeu « Qui a tué le Roi ? » et je n’avais aucune envie de passer mes soirées sur TikTok.\nAlors j’ai écrit Marketing Studio : il planifie, monte et publie une vidéo par jour sur 3 réseaux.\n\nPremière semaine :\n→ 24 publications sur 27\n→ 2 670 vues, dont 77 % sur TikTok\n→ 5 téléchargements\n\nCe que j’en retiens ↓'),
      K('t2', 1, 3, '08:30', 'thomas', 'carousel', '27 vidéos en 7 jours : ', 'ce qui a marché', ', chiffres à l’appui.', 'Les bilans', [['LI', 'prog', 'Validé vendredi · part tout seul à 08:30']],
        'J’ai publié 27 vidéos en une semaine pour mon jeu. Les chiffres, sans arrondi, et les 3 choses que je change. Le carrousel ↓', { count: 7, slide2: 'Les vidéos qui se comprennent seules font 9 fois plus de vues que les autres.' }),
      K('e1', 1, 0, '12:00', 'ecrire', 'carousel', 'Une histoire ', 'écrite en classe', ', imprimée comme un vrai livre.', 'Comment ça marche', ehVal,
        'L’enseignant lance la classe dans l’écriture d’une histoire… et chaque élève repart avec un vrai livre, imprimé en qualité professionnelle. On vous explique tout en 5 images.', { count: 5, slide2: 'L’enseignant lance les élèves dans l’élaboration d’une histoire.' }),
      K('e2', 1, 2, '12:00', 'ecrire', 'carousel', 'Un projet ', 'toujours gratuit', ' pour l’école.', 'Comment ça marche', ehVal,
        'Pas un euro pour la coopérative : les livres sont financés par les précommandes des familles. Le projet est validé dès cinq précommandes ; sinon, tout le monde est remboursé.', { count: 4, slide2: 'Les livres sont financés par les précommandes des familles.' }),
      K('e3', 1, 4, '12:00', 'ecrire', 'carousel', 'Voyage scolaire, olympiades… ', 'tout peut devenir un livre', '.', 'Les livres des classes', ehVal,
        'Premières années à l’école, voyage scolaire, olympiades, projet caritatif : l’équipe pédagogique envoie les photos et les légendes, on en fait un livre de qualité professionnelle.', { count: 6, slide2: 'L’équipe pédagogique transmet les photos et les légendes.' })
    ];
    const POSTS = ALLPOSTS.filter((p) => eh ? p.p === 'ecrire' : p.p !== 'ecrire');
    const DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
    const FORMAT = { video: 'Vidéo 9:16', text: 'Post texte LinkedIn', carousel: 'Carrousel' };
    const netsOf = (p) => p.nets.map(([k, st, detail]) => {
      const fixed = st === 'hand' && s.done[p.id];
      const valid = st === 'val' && s.done[p.id];
      const key = fixed ? 'pub' : valid ? 'prog' : st;
      return { k, st: key, name: NET[k], detail: fixed ? 'Publié à la main aujourd’hui' : valid ? 'Validé à l’instant · part tout seul à ' + p.t : detail, c: ST[key][0], bg: ST[key][1], label: ST[key][2], title: NET[k] + ' · ' + ST[key][2] };
    });
    const overall = (nets) => {
      const has = (x) => nets.some((n) => n.st === x);
      if (has('fail')) return 'fail';
      if (has('hand')) return 'hand';
      if (has('val')) return 'val';
      if (nets.every((n) => n.st === 'pub')) return 'pub';
      if (has('prog')) return 'prog';
      return 'plan';
    };
    const sum = (nets) => {
      const total = nets.filter((n) => n.st === 'pub').reduce((acc, n) => acc + (parseInt(n.detail.replace(/\D/g, ''), 10) || 0), 0);
      return total >= 1000 ? (Math.round(total / 100) / 10).toString().replace('.', ',') + ' k vues' : total + ' vues';
    };
    const W = WEEKS[s.week];
    const visible = POSTS.filter((p) => p.w === s.week && !hidden[p.p]);
    const days = W.days.map((num, d) => {
      const items = visible.filter((p) => p.d === d).map((p) => {
        const nets = netsOf(p);
        const o = overall(nets);
        const failed = nets.find((n) => n.st === 'fail');
        const handNet = nets.find((n) => n.st === 'hand');
        const line = o === 'pub' ? 'Publié · ' + sum(nets) : o === 'fail' ? 'Échec sur ' + failed.name : o === 'hand' ? 'À publier sur ' + handNet.name : o === 'val' ? (PRJ[p.p].mine ? 'À valider par toi' : 'À valider par la personne choisie') : ST[o][2];
        const pr = PRJ[p.p];
        return {
          t: p.t, a: p.a, em: p.em, b: p.b, img: IMG[p.img], emc: pr.em, pc: pr.color, sc: ST[o][0], nets, line,
          isVideo: p.kind === 'video', isText: p.kind === 'text', isCarousel: p.kind === 'carousel',
          short: pr.short, pname: pr.name, body: p.cap.split('\n').slice(0, 4).join('\n'), sl: pr.slide || {}, slide2: p.slide2 || '', count: String(p.count || 1),
          dots: Array.from({ length: Math.min(p.count || 1, 7) }, (_, i) => ({ c: i === 0 ? (pr.slide || {}).fg || '#FFFFFF' : 'rgba(80,90,100,0.3)' })),
          ring: s.sel === p.id ? '0 0 0 2px #0D0E12, 0 0 0 4px #F1F2F4' : 'none',
          op: d < W.today && o === 'pub' ? 0.82 : 1,
          aria: PRJ[p.p].name + ', ' + DOW[d] + ' ' + num + ' à ' + p.t + ' : ' + FORMAT[p.kind] + ', ' + p.a + p.em + p.b,
          pick: () => this.setState({ sel: s.sel === p.id ? null : p.id })
        };
      });
      const gap = !eh && s.week === 1 && d === 4 && !hidden.odyssea;
      const isToday = d === W.today;
      return {
        dow: DOW[d], num, items, gap, empty: !items.length && !gap,
        lc: isToday ? '#F1F2F4' : '#7D8290', nc: isToday ? '#0D0E12' : '#E3E5EA', nbg: isToday ? '#F1F2F4' : 'transparent',
        line: isToday ? '#F1F2F4' : '#22242B'
      };
    });
    const selP = POSTS.find((p) => p.id === s.sel && p.w === s.week && !hidden[p.p]);
    const selO = selP ? overall(netsOf(selP)) : '';
    const mine = selP && PRJ[selP.p].mine;
    const sel = selP ? {
      a: selP.a, em: selP.em, b: selP.b, img: IMG[selP.img], emc: PRJ[selP.p].em === '#FFD866' ? '#C7B8FF' : PRJ[selP.p].em, pc: PRJ[selP.p].color, short: PRJ[selP.p].short,
      project: PRJ[selP.p].name, pillar: selP.pillar, cap: selP.cap, nets: netsOf(selP),
      isVideo: selP.kind === 'video', isText: selP.kind === 'text', isCarousel: selP.kind === 'carousel', sl: PRJ[selP.p].slide || {}, count: String(selP.count || 1),
      format: FORMAT[selP.kind] + (selP.kind === 'carousel' ? ' · ' + selP.count + ' images' : selP.kind === 'video' ? ' · 14 s' : ' · ' + selP.cap.length + ' caractères'),
      capLabel: selP.kind === 'text' ? 'Texte du post' : 'Légende',
      when: DOW[selP.d] + ' ' + W.days[selP.d] + ' déc. · ' + selP.t, whenShort: DOW[selP.d].toLowerCase() + ' à ' + selP.t,
      canValidate: selO === 'val' && mine, canResend: selO === 'val' && !mine,
      hasWho: selO === 'val', who: mine ? 'Tu as choisi de valider chaque post de ce projet : rien ne part sans ton accord.' : 'Ce projet est validé par une autre personne : elle reçoit un lien et valide depuis son téléphone.',
      atelierBg: selO === 'val' && mine ? 'transparent' : '#F1F2F4', atelierFg: selO === 'val' && mine ? '#C9CDD6' : '#0D0E12', atelierBorder: selO === 'val' && mine ? '1px solid #2C2F38' : 'none'
    } : {};
    const manualPosts = s.week === 0 ? POSTS.filter((p) => !hidden[p.p] && (p.nets.some((n) => n[1] === 'hand') || (PRJ[p.p].mine && p.nets.some((n) => n[1] === 'val')))) : [];
    const manual = manualPosts.map((p) => {
      const valNet = p.nets.find((n) => n[1] === 'val');
      const isVal = !!valNet;
      return {
        img: IMG[p.img], hook: p.a + p.em + p.b, isVideo: p.kind === 'video', isText: p.kind === 'text', isCarousel: p.kind === 'carousel', sl: PRJ[p.p].slide || {}, pc: PRJ[p.p].color,
        meta: isVal ? NET[valNet[0]] + ' · ' + DAYS[p.d] + ' ' + WEEKS[p.w].days[p.d] + ' à ' + p.t + ' · ' + PRJ[p.p].name : 'TikTok · ' + (p.d === 6 ? 'aujourd’hui 18:00' : 'hier 18:00, encore ' + (p.d === 5 ? '24 h' : '')) + ' · ' + PRJ[p.p].name,
        done: !!s.done[p.id], todo: !s.done[p.id],
        copyLabel: isVal ? 'Relire' : s.copied === p.id ? 'Légende copiée' : 'Copier la légende',
        doneLabel: isVal ? 'Valider' : 'C’est publié', doneText: isVal ? 'Validé' : 'Publié',
        copy: isVal ? () => this.setState({ week: 1, sel: p.id }) : () => this.setState({ copied: p.id }),
        markDone: () => this.setState({ done: Object.assign({}, s.done, { [p.id]: true }) })
      };
    });
    const delegatedPosts = POSTS.filter((p) => !PRJ[p.p].mine && p.nets.some((n) => n[1] === 'val'));
    const waitingHer = delegatedPosts.length;
    const hasHand = manualPosts.some((p) => p.nets.some((n) => n[1] === 'hand'));
    const valNets = [];
    manualPosts.forEach((p) => p.nets.forEach((n) => { if (n[1] === 'val' && valNets.indexOf(NET[n[0]]) < 0) valNets.push(NET[n[0]]); }));
    const valKinds = manualPosts.every((p) => p.kind === 'carousel') ? 'carrousels' : 'posts';
    const noteParts = [hasHand ? 'Les brouillons TikTok se publient depuis l’app du téléphone' : '', valNets.length ? (hasHand ? 'tes ' : 'Tes ') + valKinds + ' ' + valNets.join(' et ') + ' partent seuls dès que tu les valides' : ''].filter(Boolean);
    const left = manual.filter((m) => m.todo).length;
    const all = POSTS.filter((p) => p.w === s.week && !hidden[p.p]);
    const published = all.filter((p) => overall(netsOf(p)) === 'pub').length;
    const reserve = (eh ? [
      { name: 'Écrivons une histoire', color: '#F07AA8', pct: '55%', bar: '#F07AA8', label: '6 carrousels · jusqu’au 16 décembre', fg: '#AEB2BD', hide: hidden.ecrire }
    ] : [
      { name: 'Qui a tué le Roi ?', color: '#8B6CFF', pct: '86%', bar: '#8B6CFF', label: '18 vidéos · jusqu’au 24 décembre', fg: '#AEB2BD', hide: hidden.qatlr },
      { name: 'Odyssea', color: '#FF8A3D', pct: '12%', bar: '#F2B84B', label: '2 vidéos · jusqu’au 9 décembre, écriture demain', fg: '#F2B84B', hide: hidden.odyssea },
      { name: 'Thomas Ailleaume', color: '#3FB6A8', pct: '40%', bar: '#3FB6A8', label: '4 posts LinkedIn · jusqu’au 17 décembre', fg: '#AEB2BD', hide: hidden.thomas },
      { name: 'Nakiros', color: '#C6E35B', pct: '0%', bar: '#C6E35B', label: 'À démarrer · rien n’est écrit', fg: '#868B98', hide: hidden.nakiros }
    ]).filter((r) => !r.hide);
    const netCount = new Set([].concat.apply([], all.map((p) => p.nets.map((n) => n[0])))).size;
    return {
      weekLabel: W.label,
      lead: all.length ? all.length + ' post' + (all.length > 1 ? 's' : '') + ' sur ' + netCount + ' réseau' + (netCount > 1 ? 'x' : '') + (published ? ' · ' + published + ' déjà publiés partout' : '') + '. Clique un post pour le voir, relire ses textes ou le retirer.' : eh && s.week === 0 ? 'Rien cette semaine : les premiers posts partent lundi 7 décembre. Ils attendent ta validation ci-dessous.' : 'Aucun post affiché cette semaine.',
      manualNote: noteParts.length ? noteParts.join(' ; ') + '.' : '',
      thisWeekFg: s.week === 0 ? '#7D8290' : '#F1F2F4',
      prev: () => this.setState({ week: 0, sel: null }), next: () => this.setState({ week: 1, sel: null }), thisWeek: () => this.setState({ week: 0, sel: null }),
      showManual: manual.length > 0,
      manualTitle: left ? (manualPosts.every((p) => p.nets.some((n) => n[1] === 'val')) ? left + ' ' + (left > 1 ? valKinds : valKinds.slice(0, -1)) + (left > 1 ? ' attendent' : ' attend') + ' ta validation' : left > 1 ? left + ' posts attendent ta main' : '1 post attend ta main') : 'Plus rien n’attend ta main',
      hasDelegated: waitingHer > 0, delegatedColor: waitingHer ? PRJ[delegatedPosts[0].p].color : '#868B98', delegated: waitingHer + ' posts attendent la validation de la personne choisie : rien à faire de ton côté.',
      validate: () => { if (selP) this.setState({ done: Object.assign({}, s.done, { [selP.id]: true }) }); },
      manual, days, hasSel: !!selP, sel, reserve,
      close: () => this.setState({ sel: null }),
      openAtelier: () => { if (this.props.onOpen) this.props.onOpen(selP ? selP.p : POSTS[0].p); }
    };
  }
}
return Component;
});
