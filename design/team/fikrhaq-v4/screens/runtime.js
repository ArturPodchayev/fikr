/* fikrhaq prototype runtime: renders a Design Component template ({{holes}}, sc-for, sc-if, events) with DOM morphing. */
(function () {
  class DCLogic { constructor(props) { this.props = props || {}; this.state = {}; } setState(o) { Object.assign(this.state, typeof o === 'function' ? o(this.state) : o); schedule(); } forceUpdate() { schedule(); } }
  window.DCLogic = DCLogic;
  let comp, tpl, root, queued = false;
  const get = (path, scope) => {
    path = path.trim();
    if (path === 'true') return true; if (path === 'false') return false;
    if (/^-?\d+(\.\d+)?$/.test(path)) return +path;
    const parts = path.split('.'); let v = scope;
    for (const p of parts) { if (v == null) return undefined; v = v[p]; }
    return v;
  };
  const ONE = /^\s*\{\{\s*([\w$.]+)\s*\}\}\s*$/;
  const interp = (str, scope) => str.replace(/\{\{\s*([\w$.]+)\s*\}\}/g, (_, p) => { const v = get(p, scope); return v == null ? '' : String(v); });
  const EVT = { onclick: 'click', oninput: 'input', onchange: 'change', onkeydown: 'keydown', onsubmit: 'submit', onfocus: 'focus', onblur: 'blur' };
  function build(node, scope, out) {
    if (node.nodeType === 3) { out.push(document.createTextNode(interp(node.nodeValue, scope))); return; }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toLowerCase();
    const sc = tag === 'template' ? node.getAttribute('data-sc') : null;
    if (sc === 'if') { const m = ONE.exec(node.getAttribute('value') || ''); if (m && get(m[1], scope)) node.content.childNodes.forEach(c => build(c, scope, out)); return; }
    if (sc === 'for') {
      const m = ONE.exec(node.getAttribute('list') || ''); const list = (m && get(m[1], scope)) || []; const as = node.getAttribute('as') || 'item';
      list.forEach((item, i) => { const s = Object.create(scope); s[as] = item; s.$index = i; node.content.childNodes.forEach(c => build(c, s, out)); });
      return;
    }
    const el = node.namespaceURI === 'http://www.w3.org/2000/svg' ? document.createElementNS(node.namespaceURI, node.tagName) : document.createElement(tag);
    const handlers = {};
    for (const a of Array.from(node.attributes)) {
      const name = a.name, low = name.toLowerCase(), m = ONE.exec(a.value);
      if (EVT[low] && m) { const fn = get(m[1], scope); if (typeof fn === 'function') handlers[EVT[low]] = fn; continue; }
      if (name.startsWith('hint-')) continue;
      let v = m ? get(m[1], scope) : interp(a.value, scope);
      if ((low === 'href') && typeof v === 'string') v = v.replace(/\.dc\.html(#.*)?$/, '.html$1');
      if (low === 'value' || low === 'checked') { el['__' + low] = v; if (low === 'value') el.setAttribute('value', v == null ? '' : v); continue; }
      if (v === false || v == null) continue;
      el.setAttribute(name, v === true ? '' : v);
    }
    el.__h = handlers;
    const kids = []; node.childNodes.forEach(c => build(c, scope, kids)); kids.forEach(k => el.appendChild(k));
    out.push(el);
  }
  function bindEvents(el) {
    if (!el.__bound) { el.__bound = {}; }
    const h = el.__h || {};
    for (const ev of Object.keys(h)) { if (!el.__bound[ev]) { el.__bound[ev] = true; el.addEventListener(ev, (e) => { const f = el.__h && el.__h[ev]; if (f) f(e); }); } }
  }
  function morph(a, b) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.replaceWith(b); hydrate(b); return; }
    if (a.nodeType === 3) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    for (const at of Array.from(a.attributes)) if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
    for (const at of Array.from(b.attributes)) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
    a.__h = b.__h; bindEvents(a);
    if ('__value' in b && a !== document.activeElement && a.value !== String(b.__value ?? '')) a.value = b.__value ?? '';
    if ('__value' in b && a === document.activeElement && a.value !== String(b.__value ?? '') && !(a.tagName === 'TEXTAREA' || a.tagName === 'INPUT')) a.value = b.__value ?? '';
    if ('__checked' in b) a.checked = !!b.__checked;
    const ak = Array.from(a.childNodes), bk = Array.from(b.childNodes);
    for (let i = 0; i < bk.length; i++) { if (ak[i]) morph(ak[i], bk[i]); else { a.appendChild(bk[i]); hydrate(bk[i]); } }
    for (let i = bk.length; i < ak.length; i++) ak[i].remove();
  }
  function hydrate(n) { if (n.nodeType !== 1) return; bindEvents(n); if ('__value' in n) n.value = n.__value ?? ''; if ('__checked' in n) n.checked = !!n.__checked; n.childNodes.forEach(hydrate); }
  function render() {
    queued = false;
    const vals = comp.renderVals() || {};
    const out = []; tpl.content.childNodes.forEach(c => build(c, vals, out));
    const frag = document.createElement('div'); out.forEach(o => frag.appendChild(o));
    if (!root.firstChild) { while (frag.firstChild) { const n = frag.firstChild; root.appendChild(n); hydrate(n); } return; }
    const r = root.cloneNode(false); while (frag.firstChild) r.appendChild(frag.firstChild);
    morph(root, r);
  }
  function schedule() { if (!queued) { queued = true; Promise.resolve().then(render); } }
  window.__dcStart = function (Component) {
    tpl = document.getElementById('dc-template'); root = document.getElementById('dc-root');
    comp = new Component({}); if (!comp.state) comp.state = {};
    render(); if (comp.componentDidMount) comp.componentDidMount();
  };
})();
