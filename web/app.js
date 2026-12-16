(function () {
  'use strict';
  var cfg = window.WISHLIST_CONFIG || {};
  var root = document.getElementById('root');

  // ---------- helpers (all data is inserted with textContent, never innerHTML) ----------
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
  function getToken() {
    var q = new URLSearchParams(location.search).get('t');
    if (q) return q;
    var m = location.pathname.match(/\/s\/([0-9a-f]{32})\/?$/i);
    return m ? m[1] : null;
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
    }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    });
  }

  // ---------- state ----------
  var token = getToken();
  var code = null;
  var data = null;
  var removed = {};
  var opened = {};
  var key = uuid(); // one per visit: a retried submit is never counted twice

  function show() { root.replaceChildren.apply(root, arguments); }
  function message(title, body) {
    show(el('div', { class: 'center' }, [el('h1', { text: title }), el('p', { class: 'small', text: body || '' })]));
  }

  function load() {
    if (!token) return message('This link isn\u2019t valid', 'Ask the sender to share their list again.');
    show(el('p', { class: 'small', text: 'Loading\u2026' }));
    rpc('get_shared', { p_token: token, p_code: code }).then(function (res) {
      if (res && res.error) {
        if (res.error === 'code_required' || res.error === 'bad_code') return askCode(res.error === 'bad_code');
        if (res.error === 'locked') return message('Too many tries', 'Wait 15 minutes and try again.');
        return message('This link is no longer active', 'Ask the sender to share their list again.');
      }
      data = res;
      render();
    }).catch(function () {
      message('Can\u2019t reach WishList', 'Check your connection and reload.');
    });
  }

  function askCode(wrong) {
    var input = el('input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', maxlength: '12', 'aria-label': 'Access code' });
    var go = el('button', { class: 'btn solid', text: 'Open list', onclick: function () { code = input.value.trim(); if (code.length >= 6) load(); } });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') go.click(); });
    show(el('div', {}, [
      el('h1', { text: 'Private list' }),
      el('p', { class: 'small', text: 'Enter the access code you were sent.' }),
      wrong ? el('div', { class: 'err', text: 'That code is not right.' }) : null,
      input, go,
    ]));
    input.focus();
  }

  // ---------- main view ----------
  function kept() { return data.items.filter(function (i) { return !removed[i.id]; }); }

  function render() {
    var k = kept();
    var total = k.reduce(function (n, i) { return n + (Number(i.price) || 0); }, 0);
    var ships = data.ships || {};
    var addr = [ships.name, ships.line1, ships.line2, [ships.city, ships.region, ships.postal].filter(Boolean).join(', '), ships.country, ships.phone]
      .filter(function (x) { return x && String(x).trim(); }).join('\n');

    var appLink = cfg.appScheme + '://s?t=' + encodeURIComponent(token) + (code ? '&c=' + encodeURIComponent(code) : '');
    var banner = el('div', { class: 'banner' }, [
      el('span', { text: 'Have the WishList app?' }),
      el('a', { href: appLink, text: 'Open in app' }),
    ]);

    var rows = data.items.map(function (i) {
      var off = !!removed[i.id];
      var href = safeUrl(i.url);
      var img = safeUrl(i.imageUrl);
      return el('div', { class: 'row' + (off ? ' off' : '') }, [
        img ? el('img', { class: 'thumb', src: img, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : el('div', { class: 'thumb' }),
        el('div', { class: 'grow' }, [
          el('div', { class: 'brand', text: i.brand }),
          el('div', { class: 'title', text: i.title }),
          el('div', { class: 'small', text: [money(i.price, i.currency), i.note].filter(Boolean).join(' \u00b7 ') }),
        ]),
        el('div', { class: 'actions' }, [
          el('button', { class: 'link', text: off ? 'Put back' : 'Remove', onclick: function () { if (off) delete removed[i.id]; else removed[i.id] = true; render(); } }),
          !off && href ? el('a', { href: href, target: '_blank', rel: 'noopener noreferrer', text: opened[i.id] ? 'Opened \u2713' : 'Buy \u2197', onclick: function () { opened[i.id] = true; setTimeout(render, 50); } }) : null,
        ]),
      ]);
    });

    var copyBtn = addr ? el('button', { class: 'link', text: 'Copy address', onclick: function (e) {
      var b = e.currentTarget;
      var done = function () { b.textContent = 'Copied \u2713'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(addr).then(done, done); else done();
    } }) : null;

    var finish = el('button', { class: 'btn solid', id: 'finish', text: 'I\u2019m done', onclick: confirmFinish });
    if (!k.length && !Object.keys(removed).length) finish.disabled = true;

    show(el('div', {}, [
      banner,
      el('h1', { text: data.listName }),
      el('div', { class: 'small', text: 'from ' + (data.ownerName || 'a friend') + (data.ownerHandle ? ' (@' + data.ownerHandle + ')' : '') }),
      el('h2', { text: 'Ships to' }),
      el('div', { class: 'card' }, [el('div', { text: addr || 'No address provided' }), copyBtn ? el('div', { class: 'mt8' }, [copyBtn]) : null]),
      el('h2', { text: 'Items \u00b7 ' + k.length }),
      data.items.length ? el('div', {}, rows) : el('p', { class: 'small', text: 'Nothing left to buy on this list.' }),
      el('div', { class: 'total' }, [el('span', { text: 'Total' }), el('span', { id: 'total', text: money(total, 'USD') })]),
      el('p', { class: 'small', text: 'Before tax and shipping. Each brand charges you on its own site.' }),
      el('div', { class: 'gap' }),
      finish,
    ]));
  }

  function confirmFinish() {
    var k = kept();
    var notOpened = k.filter(function (i) { return !opened[i.id]; }).length;
    var msg = k.length + ' ordered, ' + Object.keys(removed).length + ' left off. ' + (data.ownerName || 'They') + ' will see which is which.' +
      (notOpened ? '\n\n' + notOpened + ' item(s) were never opened. Only finish once you have ordered them.' : '');
    if (!window.confirm(msg)) return;
    var btn = document.getElementById('finish');
    btn.disabled = true; btn.textContent = 'Saving\u2026';
    rpc('fulfil_share', { p_token: token, p_code: code, p_purchased: k.map(function (i) { return i.id; }), p_declined: Object.keys(removed), p_key: key })
      .then(function (res) {
        if (res && res.error) throw new Error(res.error);
        var taken = (res.alreadyTaken || []).length;
        message('Thank you', taken ? taken + ' item(s) had just been bought by someone else. Cancel those orders if you placed them.' : (data.ownerName || 'They') + ' can see what you ordered.');
      })
      .catch(function () {
        btn.disabled = false; btn.textContent = 'I\u2019m done';
        window.alert('Could not save. Check your connection and tap again. Nothing will be counted twice.');
      });
  }

  load();
})();
