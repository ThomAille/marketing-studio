(() => {
  const $ = selector => document.querySelector(selector);
  const root = document.documentElement;
  const iris = $('#iris');
  const mascot = $('#mascot');
  const stage = $('.stage');
  const play = $('#demo');
  const hint = $('#hint span');
  const poses = [...document.querySelectorAll('[data-state]')];
  const colors = [...document.querySelectorAll('[data-color]')];
  const picker = $('.picker input');
  const { palette } = customElements.get('nakiros-iris');
  const compact = matchMedia('(max-width: 720px)');
  const touch = matchMedia('(pointer:coarse)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  new ResizeObserver(([entry]) => {
    stage.style.setProperty('--stage-h', entry.contentRect.height + 'px');
  }).observe(stage);
  const labels = {
    awake: 'Iris se réveille',
    waiting: 'Iris attend ta demande',
    thinking: 'Iris réfléchit',
    flying: 'Iris apporte son message',
    ready: 'C’est prêt !',
    sleeping: 'Iris se repose'
  };

  function updateButtons() {
    const running = document.body.classList.contains('running');
    const label = running ? 'Arrêter la démo' : 'Lancer la démo';
    play.setAttribute('aria-label', label);
    play.setAttribute('aria-pressed', running);
    $('#demo span').textContent = compact.matches ? (running ? 'Arrêter' : 'Démo') : label;
    hint.textContent = running ? labels[iris.state] :
      (touch.matches ? 'Touche Iris' : 'Clique sur Iris') + ' pour la faire réagir';
    $('#hint svg').style.display = running ? 'none' : '';
  }
  compact.addEventListener('change', updateButtons);
  touch.addEventListener('change', updateButtons);
  updateButtons();

  function select(index) {
    const button = poses[index];
    const state = button.dataset.state;
    if (iris.state === state && !document.body.classList.contains('running')) iris.react();
    iris.state = state;
    poses.forEach(item => item.setAttribute('aria-pressed', item === button));
    $('#status').textContent = labels[state];
    $('.light').style.opacity = ['waiting', 'thinking', 'sleeping'].includes(state) ? '.38' : '';
    updateButtons();
  }

  let timer;
  function stopDemo() {
    clearTimeout(timer);
    document.body.classList.remove('running');
    updateButtons();
  }
  function showStep(index) {
    const duration = [2200, 2400, 3000, 2600, 2700, 2600][index];
    root.style.setProperty('--duration', duration + 'ms');
    select(index);
    timer = setTimeout(() => {
      if (index + 1 < poses.length) showStep(index + 1);
      else {
        stopDemo();
        select(0);
      }
    }, duration);
  }
  play.addEventListener('click', () => {
    if (document.body.classList.contains('running')) return stopDemo();
    document.body.classList.add('running');
    showStep(0);
  });
  poses.forEach((button, index) => {
    button.addEventListener('click', () => {
      stopDemo();
      select(index);
    });
  });

  let selectedColor = 'nakiros';
  function colorize(key) {
    selectedColor = key;
    const [deep, , warm] = key === 'mono' ? ['#85859e', null, '#bcbcc9'] : palette(key);
    root.style.setProperty('--glow', key === 'iris' ? '' : deep);
    root.style.setProperty('--warm', key === 'iris' ? '' : warm);
    colors.forEach(button => button.setAttribute('aria-pressed', button.dataset.color === key));
    $('.picker').classList.toggle('selected', key.startsWith('#'));
    const color = key === 'mono' && root.dataset.theme === 'light' ? 'ink' : key;
    document.querySelectorAll('main nakiros-iris').forEach(item => item.color = color);
  }
  for (const button of colors) {
    const key = button.dataset.color;
    const [deep, base, warm, gold] = palette(key);
    button.style.setProperty('--a', deep);
    button.style.setProperty('--b', base);
    button.style.setProperty('--c', key === 'iris' ? warm : gold);
    button.addEventListener('click', () => colorize(key));
  }
  picker.addEventListener('input', () => colorize(picker.value));
  picker.addEventListener('change', () => colorize(picker.value));
  const projectColor = new URLSearchParams(location.search).get('color');
  if (/^#[0-9a-f]{6}$/i.test(projectColor)) {
    picker.value = projectColor;
    colorize(projectColor);
  } else colorize('nakiros');
  $('#theme').addEventListener('click', event => {
    const light = root.dataset.theme === 'dark';
    root.dataset.theme = light ? 'light' : 'dark';
    if (selectedColor === 'mono') colorize('mono');
    const title = light ? 'Passer au fond sombre' : 'Passer au fond clair';
    event.currentTarget.title = title;
    event.currentTarget.setAttribute('aria-label', title);
  });

  const focus = $('#focus');
  focus.addEventListener('click', () => {
    const isolated = document.body.classList.toggle('isolated');
    focus.setAttribute('aria-pressed', isolated);
    focus.title = isolated ? 'Afficher les commandes (Échap)' : 'Isoler Iris';
    focus.setAttribute('aria-label', focus.title);
    mascot.removeAttribute('aria-describedby');
    if (!isolated) mascot.setAttribute('aria-describedby', 'hint');
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (document.body.classList.contains('isolated')) focus.click();
      else stopDemo();
    }
    if (event.target === picker || event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      const active = poses.findIndex(item => item.dataset.state === iris.state);
      const next = poses[(active + direction + poses.length) % poses.length];
      next.click();
      if (poses.includes(document.activeElement)) next.focus();
    }
  });

  // Le regard suit doucement la souris. Sur écran tactile, seul le geste sur Iris est capturé.
  let drag = null;
  let dragged = false;
  window.addEventListener('pointermove', event => {
    if (drag || event.pointerType === 'touch') return;
    const box = mascot.getBoundingClientRect();
    iris.lookAt((event.clientX - box.x - box.width / 2) / Math.max(220, innerWidth * .38),
                (event.clientY - box.y - box.height / 2) / (innerHeight * .42));
  });
  root.addEventListener('pointerleave', () => iris.lookAt(0, 0));
  mascot.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    const box = mascot.getBoundingClientRect();
    const area = stage.getBoundingClientRect();
    dragged = false;
    drag = {
      x: event.clientX, y: event.clientY, id: event.pointerId,
      left: area.left - box.left, right: area.right - box.right,
      top: area.top - box.top, bottom: area.bottom - box.bottom
    };
    mascot.setPointerCapture(event.pointerId);
  });
  mascot.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    const x = Math.min(drag.right, Math.max(drag.left, event.clientX - drag.x));
    const y = Math.min(drag.bottom, Math.max(drag.top, event.clientY - drag.y));
    if (!dragged && Math.hypot(x, y) < 6) return;
    dragged = true;
    mascot.style.transition = 'none';
    mascot.style.transform = 'translate(' + x + 'px, ' + y + 'px)';
    iris.lookAt(x / 120, y / 75);
  });
  mascot.addEventListener('lostpointercapture', event => {
    if (event.pointerId !== drag?.id) return;
    drag = null;
    mascot.style.transition = reduced.matches ? '' : 'transform .72s cubic-bezier(.27, 1.48, .37, 1)';
    mascot.style.transform = '';
    iris.lookAt(0, 0);
  });
  mascot.addEventListener('click', event => {
    if (!dragged || !event.detail) iris.react();
  });

  // Quelques étoiles fixes et des points distribués avec une graine stable.
  const sky = $('.sky');
  let seed = 113;
  function random() {
    seed = seed * 16807 % 2147483647;
    return seed / 2147483647;
  }
  function star(x, y, size, alpha, color, spark = false) {
    const item = document.createElement('i');
    item.className = spark ? 'star spark' : 'star';
    item.style.cssText = `left:${x}%;top:${y}%;--size:${size}px;--opacity:${alpha};
      --star:${color};--tempo:${2 + random() * 2}s;--delay:${-random() * 6}s`;
    sky.appendChild(item);
  }
  for (let n = 0; n < 82; n++) {
    const x = random() * 100;
    const y = random() * 100;
    const d = Math.hypot((x - 50) * 1.32, y - 50);
    if (d < 17 || d > 65 || (y < 14 && Math.abs(x - 50) < 16)) continue;
    star(x, y, .9 + random() * 2, .14 + random() * .42, random() > .35 ? '#aea4ff' : '#f8c5bd');
  }
  star(28, 33, 15, .95, '#bca2ff', true);
  star(29.6, 31.7, 5, .82, '#ddd8ff', true);
  star(33, 75, 8, .83, '#aea5f9', true);
  star(66, 22, 8, .77, '#ffd4ba', true);
  star(70, 60, 16, .95, '#ffc1b8', true);
  star(71.8, 57, 6, .84, '#ffdccf', true);
  star(18, 55, 6, .76, '#b9b4fd', true);
  star(83, 39, 7, .7, '#c6b6ff', true);
})();
