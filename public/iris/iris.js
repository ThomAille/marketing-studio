/* Iris, composant autonome. La taille du corps est définie par la largeur de l’élément. */
(() => {
  const TAU = Math.PI * 2;
  const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
  const mix = (a, b, t) => a + (b - a) * t;
  const stillMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const palettes = {
    iris:    ['#5f4bfb', '#bf72f1', '#ff897e', '#ffce80'],
    // L'accent de nakiros.com (oklch 78 % 0,1 195) : la couleur de Marketing Studio, outil Nakiros.
    nakiros: ['#007494', '#5ecbcb', '#72e9da', '#c5fcec'],
    lagoon:  ['#413aea', '#498afa', '#52dcea', '#b4ffed'],
    mint:    ['#167cb6', '#18bbad', '#77edb2', '#e3fc99'],
    sunset:  ['#db317a', '#fe6669', '#ffad5c', '#ffe8a6'],
    orchid:  ['#7340e8', '#be63ed', '#fa83bd', '#ffbdd9'],
    mono:    ['#e1e2eb', '#f3f4f8', '#ffffff', '#ffffff'],
    ink:     ['#0d0e12', '#13141b', '#1d1d25', '#23232d'],
    muted:   ['#4a5560', '#66737f', '#95a3ad', '#d5dee4'],
  };

  function palette(key) {
    if (Object.hasOwn(palettes, key)) return palettes[key];
    if (!/^#[a-f\d]{6}$/i.test(key)) return palettes.nakiros;

    const rgb = key.slice(1).match(/../g).map(hex => parseInt(hex, 16));
    const format = values => '#' + values.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
    const shade = (to, amount) => format(rgb.map((v, i) => mix(v, to[i], amount)));
    return [
      shade([21, 17, 81], .46), key,
      shade([255, 242, 255], .34), shade([255, 252, 226], .76)
    ];
  }

  // Les aplats de lumière restent en mémoire pendant les déformations du contour.
  function makeSurface(key) {
    const canvas = document.createElement('canvas');
    canvas.width = 740;
    canvas.height = 560;
    const c = canvas.getContext('2d');
    c.scale(2, 2);
    c.translate(50, 20);
    const [deep, base, warm, gold] = palette(key);
    const grey = key === 'muted';
    const mono = key === 'mono' || key === 'ink';
    const wash = (paint, alpha = 1) => {
      c.globalAlpha = alpha;
      c.fillStyle = paint;
      c.fillRect(-50, -20, 370, 280);
    };
    const pool = (x, y, radius, color, alpha) => {
      const g = c.createRadialGradient(x, y, 0, x, y, radius);
      g.addColorStop(0, color);
      g.addColorStop(1, color + '00');
      wash(g, alpha);
    };
    const g = c.createLinearGradient(64, 230, 245, 4);
    g.addColorStop(0, deep);
    g.addColorStop(.44, base);
    g.addColorStop(.8, warm);
    g.addColorStop(1, gold);
    wash(g);
    if (!mono) {
      pool(137, 147, 161, grey ? '#2c3640' : '#14202a', grey ? .72 : .48);
      pool(63, 165, 109, deep, .98);
      pool(79, 55, 96, base, .94);
      pool(263, 57, 140, warm, .8);
      pool(278, 17, 99, gold, 1);
      pool(212, 229, 98, warm, .55);
      pool(145, 255, 81, base, .92);
      pool(116, -7, 88, '#f2fbff', .48);
      pool(22, 225, 75, grey ? '#d8e6ee' : '#b6dfff', .89);
      pool(202, 180, 119, '#152129', grey ? .22 : .27);
      pool(282, 176, 90, warm, .42);

      // Un grain fin évite les bandes visibles dans les grands dégradés.
      const pixels = c.getImageData(0, 0, canvas.width, canvas.height);
      const data = pixels.data;
      for (let i = 0; i < data.length; i += 4) {
        const d = (Math.random() - .5) * 7;
        data[i] += d;
        data[i + 1] += d;
        data[i + 2] += d;
      }
      c.putImageData(pixels, 0, 0);
    }
    return canvas;
  }

  const fixedSurfaces = new Map();
  let customSurface;
  function surface(key) {
    if (!Object.hasOwn(palettes, key)) {
      if (customSurface?.key !== key) customSurface = {key, texture: makeSurface(key)};
      return customSurface.texture;
    }
    if (!fixedSurfaces.has(key)) fixedSurfaces.set(key, makeSurface(key));
    return fixedSurfaces.get(key);
  }

  // Repère local 300 × 240, avec la pointe en bas à gauche.
  function silhouette(tip, curl) {
    const p = new Path2D();
    p.moveTo(10 - tip, 213 + curl);
    p.bezierCurveTo(2 - tip, 213 + curl, 0 - tip, 209 + curl, 4 - tip, 201 + curl);
    p.bezierCurveTo(29, 156 + curl * .5, 35, 101, 72, 58);
    p.bezierCurveTo(103, 21, 142, 2, 182, 2);
    p.bezierCurveTo(248, 2, 298, 51, 298, 115);
    p.bezierCurveTo(298, 183, 242, 238, 170, 238);
    p.bezierCurveTo(115, 238, 72 - tip, 213 + curl * .7, 10 - tip, 213 + curl);
    return p;
  }

  function paintBody(c, path, texture, muted, mono) {
    c.save();
    c.clip(path);
    c.drawImage(texture, -50, -20, 370, 280);
    if (muted > 0) {
      c.globalAlpha = muted;
      c.drawImage(surface('muted'), -50, -20, 370, 280);
      c.globalAlpha = 1;
    }
    if (!mono) {
      const rim = c.createLinearGradient(0, 190, 262, 64);
      rim.addColorStop(0, '#e1f1ff');
      rim.addColorStop(.34, '#c8efe6');
      rim.addColorStop(.65, '#e2f9d8');
      rim.addColorStop(1, '#fbffe0');
      c.strokeStyle = rim;
      c.lineJoin = 'round';
      for (const [width, alpha] of [[60,.022], [42,.035], [28,.045], [17,.06], [9,.08], [4,.12], [2.4,.48]]) {
        c.lineWidth = width;
        c.globalAlpha = alpha;
        c.stroke(path);
      }
    }
    c.restore();
  }

  // Une même courbe passe des yeux ouverts au clignement, au sourire ou au repos.
  function eye(c, x, y, open, bend, mono) {
    c.save();
    c.translate(x, y);
    const w = mix(21, 0, open);
    const h = 12 * open;
    const a = bend * 12;
    c.lineCap = 'round';
    c.lineWidth = mix(12, 24.5, open);
    c.strokeStyle = mono ? '#12131b' : '#fffdfd';
    c.shadowColor = mono ? 'transparent' : '#ffffff73';
    c.shadowBlur = 7 * c.getTransform().a;
    c.beginPath();
    c.moveTo(-w, h - a);
    c.bezierCurveTo(-w, h + a * .1, -w * .57, a, 0, a);
    c.bezierCurveTo(w * .57, a, w, -h + a * .1, w, -h - a);
    c.stroke();
    c.restore();
  }

  function gleam(c, x, y, size, color, alpha) {
    c.save();
    c.globalAlpha = alpha;
    c.translate(x, y);
    c.scale(size, size * 1.16);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, -1);
    c.quadraticCurveTo(.12, -.12, 1, 0);
    c.quadraticCurveTo(.12, .12, 0, 1);
    c.quadraticCurveTo(-.12, .12, -1, 0);
    c.quadraticCurveTo(-.12, -.12, 0, -1);
    c.fill();
    c.restore();
  }

  function paintShadow(c, colors, height, opacity) {
    c.save();
    c.translate(6, 176);
    c.scale(1 + height * .0035, .185);
    for (const [x, color] of [[-21, colors[0]], [21, colors[2]]]) {
      const light = c.createRadialGradient(x, 0, 0, x, 0, 76);
      light.addColorStop(0, color);
      light.addColorStop(.45, color + '72');
      light.addColorStop(1, color + '00');
      c.fillStyle = light;
      c.globalAlpha = opacity * .45;
      c.fillRect(x - 76, -76, 152, 152);
    }
    c.restore();
  }

  const poses = {
    // Ouverture, courbure, inclinaison, hauteur, saturation atténuée, vol, échelle.
    awake:    [1, 0, 0, 0, 0, 0, 1],
    waiting:  [1, 0, .115, 9, 1, 0, .95],
    thinking: [0, 1, -.08, 4, .94, 0, .97],
    flying:   [1, 0, -.065, 0, 0, 1, .86],
    ready:    [0, -1, -.04, -5, 0, 0, 1],
    sleeping: [0, .5, .22, 30, .87, 0, .91],
  };
  const names = Object.keys(poses);
  const transitionTime = .42;

  class NakirosIris extends HTMLElement {
    static observedAttributes = ['state', 'color', 'still', 'bare'];
    static palette = palette;
    static states = names.slice();

    constructor() {
      super();
      this.attachShadow({mode:'open'}).innerHTML = `
        <style>
          :host { display:block; position:relative; aspect-ratio:5 / 4 }
          canvas { display:block; pointer-events:none; position:absolute; width:220%; height:200%; top:-50%; left:-60% }
        </style>
        <canvas aria-hidden="true"></canvas>`;
      this.canvas = this.shadowRoot.querySelector('canvas');
      this.ctx = this.canvas.getContext('2d');
      this.resize = new ResizeObserver(() => this.fit());
      this.time = 0;
      this.since = 1;
      this.reaction = 5;
      this.gaze = {x: 0, y: 0};
      this.aim = {x: 0, y: 0};
      this.from = this.pose = poses.awake;
      this.tick = this.tick.bind(this);
      this.updateMotion = this.updateMotion.bind(this);
    }

    connectedCallback() {
      this.reaction = 5;
      this.pose = this.from = poses[this.state];
      this.setColor();
      this.resize.observe(this);
      document.addEventListener('visibilitychange', this.updateMotion);
      stillMotion.addEventListener('change', this.updateMotion);
      this.fit();
      this.updateMotion();
    }

    disconnectedCallback() {
      this.resize.disconnect();
      document.removeEventListener('visibilitychange', this.updateMotion);
      stillMotion.removeEventListener('change', this.updateMotion);
      cancelAnimationFrame(this.frame);
      clearTimeout(this.resetTimer);
    }

    get state() {
      const key = this.getAttribute('state');
      return names.includes(key) ? key : 'awake';
    }
    set state(value) { this.setAttribute('state', value) }
    // Dans Marketing Studio, Iris prend la couleur de Nakiros (Nakiros Studio garde « iris »).
    get color() { return this.getAttribute('color') || 'nakiros' }
    set color(value) { this.setAttribute('color', value) }
    get still() { return this.hasAttribute('still') }
    get motion() { return !this.still && !stillMotion.matches }

    attributeChangedCallback(name, prev, value) {
      if (!this.isConnected || !this.texture || prev === value) return;
      if (name === 'state') {
        this.from = this.pose;
        this.since = 0;
        this.reaction = 5;
      }
      if (name === 'color') this.setColor();
      this.updateMotion();
    }

    setColor() {
      this.colors = palette(this.color);
      this.texture = surface(this.color);
    }

    fit() {
      const scale = this.still ? 3 : Math.min(3, window.devicePixelRatio || 1);
      const width = Math.max(1, Math.round(this.clientWidth * scale * 2.2));
      if (this.canvas.width !== width) {
        this.canvas.width = width;
        this.canvas.height = Math.round(width * 480 / 660);
      }
      this.draw();
    }

    updateMotion() {
      cancelAnimationFrame(this.frame);
      if (document.hidden) return;
      if (!this.motion) {
        this.reaction = 5;
        this.pose = poses[this.state];
        this.since = 1;
        this.gaze = {x:0, y:0};
      }
      this.draw();
      this.last = performance.now();
      if (this.motion) this.frame = requestAnimationFrame(this.tick);
    }

    lookAt(x, y) {
      this.aim = {x:clamp(x, -1, 1), y:clamp(y, -1, 1)};
    }

    react() {
      if (this.still) return;
      this.reaction = 0;
      if (!this.motion) {
        this.draw();
        clearTimeout(this.resetTimer);
        this.resetTimer = setTimeout(() => {
          this.reaction = 5;
          this.draw();
        }, 850);
      }
    }

    tick(now) {
      const dt = clamp((now - this.last) / 1000, 0, .06);
      this.last = now;
      this.time += dt;
      this.since += dt;
      this.reaction += dt;
      const progress = clamp(this.since / transitionTime);
      const k = progress * progress * (3 - 2 * progress);
      const target = poses[this.state];
      this.pose = k === 1 ? target : this.from.map((v, i) => mix(v, target[i], k));
      for (const axis of ['x','y']) {
        this.gaze[axis] = mix(this.gaze[axis], this.aim[axis], 1 - Math.exp(-dt * 6));
      }
      this.draw();
      this.frame = requestAnimationFrame(this.tick);
    }

    draw() {
      const c = this.ctx;
      const {width, height} = this.canvas;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, width, height);
      c.setTransform(width / 660, 0, 0, height / 480, width / 2, height / 2);
      const [open, bend, tilt, level, muted, flight, size] = this.pose;
      const {state, motion, gaze, reaction, since} = this;
      const mono = this.color === 'mono' || this.color === 'ink';
      const bare = this.hasAttribute('bare');
      const t = motion ? this.time : 0;
      const fly = flight * Math.sin(t * 4.7);
      const sleep = state === 'sleeping';
      const breathe = Math.sin(t * (sleep ? 1.7 : 2.25));
      const nod = state === 'thinking' ? Math.sin(t * 3.2) : 0;
      const happy = motion ? clamp(reaction * 8) * clamp((1.1 - reaction) * 5) : +(reaction < 1);
      const jumpTime = state === 'ready' ? Math.min(since, reaction) : reaction;
      const jump = motion ? Math.sin(Math.PI * clamp((jumpTime - .09) / .55)) : 0;
      const squash = motion ? Math.sin(clamp(jumpTime / .18) * Math.PI) * .085
        + Math.sin(clamp((jumpTime - .58) / .2) * Math.PI) * .05 - jump * .04 : 0;
      const focus = (1 - muted) * (1 - flight);
      const dx = (this.still ? 35 : 59) * flight + fly * 15 + gaze.x * 9 * focus;
      const dy = level + breathe * (sleep ? 4 : 9) + fly * 8 - jump * 34 + squash * 95 + gaze.y * 6 * focus;
      const turn = tilt + Math.sin(t * 1.72) * .036 + nod * .075 + jump * .12 + gaze.x * .054 * focus;
      const sway = Math.sin(t * 2.25 - .4) * 7 + fly * 15;
      const body = silhouette(flight * 27 + sway * .3, sway + fly * 5);
      const colors = muted > .7 && !mono ? palettes.muted : this.colors;

      if (!bare && !this.still) {
        paintShadow(c, colors, dy, clamp(.88 + dy / 112 - .48 * flight));
      }
      c.save();
      c.translate(dx, dy);
      c.rotate(turn);
      c.scale(size * (1 + squash + .006 * breathe + flight * .04), size * (1 - squash + breathe * (sleep ? .032 : .01)) - .08 * flight);
      c.translate(-150, -120);

      if (flight > 0) {
        for (let i = 3; i >= 1; i--) {
          c.save();
          c.translate(-i * (59 + fly * 6), 13 * i + Math.sin(t * 4 - i) * 5);
          c.globalAlpha = flight * (.42 - i * .093);
          c.clip(body);
          c.drawImage(this.texture, -50, -20, 370, 280);
          c.restore();
        }
      }
      paintBody(c, body, this.texture, mono ? 0 : muted, mono);
      c.save();
      c.translate(209 + gaze.x * focus * 19 - muted * 2, 124 + gaze.y * focus * 14 + muted * 4);
      c.rotate(-.172 + gaze.x * focus * .037);
      const blink = clamp((Math.abs((t + .7) % 4.8 - 3.4) - .025) / .079);
      const openness = open * (1 - happy) * blink;
      const curve = mix(bend, -1, happy);
      eye(c, -33, 0, openness, curve, this.color === 'mono');
      eye(c, 33, 0, openness, curve, this.color === 'mono');
      c.restore();

      const small = this.still;
      const fade = motion ? clamp(since * 3) : 1;
      if (state === 'thinking') {
        c.fillStyle = '#a9d3d6';
        for (let i = 0; i < 3; i++) {
          const wave = motion ? Math.sin(t * 5 - i * .9) : 0;
          c.globalAlpha = fade * (.74 + wave * .25);
          c.beginPath();
          c.arc(276 + i * (small ? 35 : 23), 12 - i * 6 - wave * 6, small ? 11 : 6, 0, TAU);
          c.fill();
        }
      }
      if (sleep) {
        c.lineCap = c.lineJoin = 'round';
        c.strokeStyle = '#abd2d6';
        for (let i = 0; i < 2; i++) {
          c.save();
          const wave = motion ? Math.sin(t * 2.1 - i * .8) : 0;
          c.translate(265 + i * 42, 4 - i * 43 - wave * 5);
          c.rotate(-.42);
          const s = (small ? 23 : 16) + i * 6;
          c.lineWidth = small ? 9 : 5;
          c.globalAlpha = fade * (.78 + wave * .2);
          c.beginPath();
          c.moveTo(0, 0);
          c.lineTo(s, 0);
          c.lineTo(0, s);
          c.lineTo(s, s);
          c.stroke();
          c.restore();
        }
      }
      if (state === 'ready') {
        const s = small ? 22 : 14;
        const twinkle = 1 + .21 * Math.sin(4 * t);
        gleam(c, 26, 42, s * twinkle, colors[3], fade);
        gleam(c, 55, 9, s * .55, colors[2], fade);
        gleam(c, 322, 138, s * .76 / twinkle, colors[1], fade);
      }
      c.restore();

      if (happy > 0 && !small) {
        const radius = motion ? 216 - 74 * (1 - reaction) ** 3 : 200;
        for (const side of [-1, 1]) {
          for (let i = 0; i < 4; i++) {
            const angle = .82 + i * .61;
            const x = side * Math.sin(angle) * radius + dx;
            const y = -Math.cos(angle) * radius * .9 + dy * .4;
            gleam(c, x, y, (i % 3 + 1) * 4.5 * happy, colors[(i + side + 4) % 4], happy);
          }
        }
      }
    }
  }

  customElements.define('nakiros-iris', NakirosIris);
})();
