/*
 * Moteur de la maquette : rend les gabarits des écrans ({{chemin}}, <sc-for>, <sc-if>, <dc-import>)
 * avec un état local par écran, sans dépendance ni serveur.
 */
(function () {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const VOID = /<(img|input|br|hr|meta|link|source)(\s[^<>]*?)?\s*\/?>/g;
  const WHOLE = /^\{\{\s*([^}]+?)\s*\}\}$/;
  const HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
  const EVENTS = { onClick: 'click', onChange: 'change', onInput: 'input', onMouseEnter: 'mouseenter', onMouseLeave: 'mouseleave' };
  const IMAGES = {
    '1a5aca801cbf32bb79479922207d2060': 'q-avent-dessus.jpg',
    '6b42980a2f43c73a7852e7d6dd36aca7': 'q-avent-suspects.jpg',
    '581fabea67c8d2cc6b9d62d3734b2968': 'q-avent-temoignages.jpg',
    '4ead30f5151f926a0eda5b2769040866': 'q-campagne.jpg',
    '26f26d5dd083a479fa2e0d45c71682b8': 'q-jeu.jpg',
    'd53a09d3fba85050f947535e6a2435be': 'q-avent-solution.jpg',
    'f119e8ecd5f23038a223800080d07aaa': 'o-elarans.jpg',
    '9c63add3b09d619d1c0413867268eb58': 'o-mareth.jpg',
    '50496e0be1630861d2560f9f60e94b96': 'o-vorn.jpg',
    '9a02fcf61407d9686d5e3cdf0f840574': 'o-icon.png'
  };
  const registry = {};

  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = {}; }
    setState(update) {
      const patch = typeof update === 'function' ? update(this.state, this.props) : update;
      this.state = Object.assign({}, this.state, patch);
      if (this.__inst) this.__inst.schedule();
    }
    forceUpdate() { if (this.__inst) this.__inst.schedule(); }
  }

  function parse(name, src) {
    const xml = '<root>' + src.replace(VOID, (m, tag, attrs) => '<' + tag + (attrs || '') + ' />') + '</root>';
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const err = doc.getElementsByTagName('parsererror')[0];
    if (err) throw new Error('Gabarit ' + name + ' illisible : ' + err.textContent);
    return doc.documentElement;
  }

  function lookup(scope, path) {
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (path === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    const parts = path.split('.');
    let v;
    for (let i = scope.length - 1; i >= 0; i--) {
      if (scope[i] && parts[0] in Object(scope[i])) { v = scope[i][parts[0]]; break; }
    }
    for (let j = 1; j < parts.length && v != null; j++) v = v[parts[j]];
    return v;
  }
  const interp = (str, scope) => str.replace(HOLE, (m, p) => { const v = lookup(scope, p); return v == null ? '' : String(v); });
  function value(raw, scope) {
    const m = WHOLE.exec(raw);
    if (m) return lookup(scope, m[1]);
    return raw.indexOf('{{') < 0 ? raw : interp(raw, scope);
  }
  const camel = (s) => s.replace(/-([a-z])/g, (m, c) => c.toUpperCase());

  function renderChildren(nodes, scope, parent, inst, key, svg) {
    for (let i = 0; i < nodes.length; i++) renderNode(nodes[i], scope, parent, inst, key + '.' + i, svg);
  }

  function renderNode(node, scope, parent, inst, key, svg) {
    if (node.nodeType === 3) {
      const t = node.nodeValue;
      parent.appendChild(document.createTextNode(t.indexOf('{{') < 0 ? t : interp(t, scope)));
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.nodeName;
    if (tag === 'helmet') return;
    if (tag === 'sc-if') {
      if (value(node.getAttribute('value') || '', scope)) renderChildren(node.childNodes, scope, parent, inst, key, svg);
      return;
    }
    if (tag === 'sc-for') {
      const list = value(node.getAttribute('list') || '', scope) || [];
      const as = node.getAttribute('as') || 'item';
      list.forEach((item, i) => renderChildren(node.childNodes, scope.concat([{ [as]: item, $index: i }]), parent, inst, key + '[' + i + ']', svg));
      return;
    }
    if (tag === 'dc-import') { mountChild(node, scope, parent, inst, key); return; }
    const inSvg = svg || tag === 'svg';
    const el = inSvg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
    const events = [];
    for (const a of Array.from(node.attributes)) {
      if (a.name.startsWith('hint-')) continue;
      const v = value(a.value, scope);
      if (EVENTS[a.name]) { if (typeof v === 'function') events.push([a.name, v]); continue; }
      if (a.name === 'checked') { el.checked = !!v; continue; }
      if (a.name === 'value' && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) { el.value = v == null ? '' : v; el.setAttribute('value', v == null ? '' : v); continue; }
      if (a.name.startsWith('aria-')) { el.setAttribute(a.name, String(v)); continue; }
      if (v === false || v == null) continue;
      el.setAttribute(a.name, v === true ? '' : String(v));
    }
    for (const [name, fn] of events) {
      let type = EVENTS[name];
      if (name === 'onChange' && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/checkbox|radio/.test(el.type)))) type = 'input';
      el.addEventListener(type, fn);
    }
    renderChildren(node.childNodes, scope, el, inst, key, inSvg);
    parent.appendChild(el);
  }

  function mountChild(node, scope, parent, inst, key) {
    const name = node.getAttribute('name');
    const props = {};
    for (const a of Array.from(node.attributes)) {
      if (a.name === 'name' || a.name.startsWith('hint-')) continue;
      props[camel(a.name)] = value(a.value, scope);
    }
    let child = inst.children.get(key);
    if (!child || child.name !== name) {
      if (child) child.destroy();
      child = new Instance(name, props);
      inst.children.set(key, child);
    } else child.setProps(props);
    inst.used.add(key);
    parent.appendChild(child.host);
  }

  function saveFocus(host) {
    const a = document.activeElement;
    if (!a || !host.contains(a) || !/^(INPUT|TEXTAREA)$/.test(a.tagName)) return null;
    const path = [];
    for (let n = a; n && n !== host; n = n.parentNode) path.unshift(Array.prototype.indexOf.call(n.parentNode.childNodes, n));
    return { path, start: a.selectionStart, end: a.selectionEnd };
  }
  function restoreFocus(host, f) {
    if (!f) return;
    let n = host;
    for (const i of f.path) n = n && n.childNodes[i];
    if (n && n.focus) { n.focus(); try { n.setSelectionRange(f.start, f.end); } catch (e) { /* champ sans sélection */ } }
  }

  class Instance {
    constructor(name, props) {
      const def = registry[name];
      if (!def) throw new Error('Écran inconnu : ' + name);
      this.name = name;
      this.def = def;
      this.host = document.createElement('div');
      this.host.style.display = 'contents';
      this.host.dataset.ecran = name;
      this.children = new Map();
      this.logic = new def.Logic(props || {});
      this.logic.props = props || {};
      this.logic.__inst = this;
      this.render();
      queueMicrotask(() => { if (!this.dead && this.logic.componentDidMount) this.logic.componentDidMount(); });
    }
    setProps(props) { this.logic.props = props; this.render(); }
    schedule() {
      if (this.pending) return;
      this.pending = true;
      queueMicrotask(() => { this.pending = false; if (!this.dead) this.render(); });
    }
    render() {
      const vals = this.logic.renderVals() || {};
      const focus = saveFocus(this.host);
      this.used = new Set();
      const frag = document.createDocumentFragment();
      renderChildren(this.def.tpl.childNodes, [vals], frag, this, 'r', false);
      this.host.replaceChildren(frag);
      for (const [k, c] of this.children) if (!this.used.has(k)) { c.destroy(); this.children.delete(k); }
      restoreFocus(this.host, focus);
    }
    destroy() {
      this.dead = true;
      if (this.logic.componentWillUnmount) this.logic.componentWillUnmount();
      for (const c of this.children.values()) c.destroy();
    }
  }

  window.DCLogic = DCLogic;
  window.DC = {
    img: (id) => 'img/' + (IMAGES[id] || id),
    define(name, template, makeLogic) {
      registry[name] = { tpl: parse(name, template), Logic: makeLogic(DCLogic) };
    },
    mount(name, target) {
      try {
        const inst = new Instance(name, {});
        target.replaceChildren(inst.host);
      } catch (e) {
        target.innerHTML = '';
        const pre = document.createElement('pre');
        pre.id = 'erreur';
        pre.style.cssText = 'color:#FF8A8A;padding:24px;white-space:pre-wrap;font:13px monospace';
        pre.textContent = String(e && e.stack || e);
        target.appendChild(pre);
      }
    }
  };
})();
