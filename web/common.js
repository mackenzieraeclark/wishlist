// Shared by the buyer page and the profile page. All data reaches the DOM through el()/textContent, never innerHTML.
(function () {
  'use strict';
  var cfg = window.WISHLIST_CONFIG || {};
  function el(tag, props, children) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'text') n.textContent = props[k];
      else if (k === 'class') n.className = props[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), props[k]);
      else if (props[k] !== undefined && props[k] !== null) n.setAttribute(k, props[k]);
    });
    (children || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function safeUrl(u) {
    try { var x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.toString() : null; } catch (e) { return null; }
  }
  function money(n, cur) {
    if (n === null || n === undefined) return '';
    try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur || 'USD' }).format(n); } catch (e) { return String(n); }
  }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }
  function rpc(fn, body) {
    return fetch(cfg.supabaseUrl + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseAnonKey, Authorization: 'Bearer ' + cfg.supabaseAnonKey },
      body: JSON.stringify(body),
    }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
  }
  function message(root, title, body) {
    root.replaceChildren(el('div', { class: 'center' }, [el('h1', { text: title }), el('p', { class: 'small', text: body || '' })]));
  }
  window.WL = { cfg: cfg, el: el, safeUrl: safeUrl, money: money, uuid: uuid, rpc: rpc, message: message };
})();
