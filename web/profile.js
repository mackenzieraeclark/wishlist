(function () {
  'use strict';
  var WL = window.WL, cfg = WL.cfg, el = WL.el, safeUrl = WL.safeUrl, money = WL.money, rpc = WL.rpc;
  var root = document.getElementById('root');
  var brands = window.WL_BRANDS || {};

  function getHandle() {
    var q = new URLSearchParams(location.search).get('h');
    var m = location.pathname.match(/\/u\/([^/]+)\/?$/);
    var raw = q || (m ? decodeURIComponent(m[1]) : '');
    raw = raw.trim().replace(/^@+/, '').toLowerCase();
    return /^[a-z0-9_.]{3,30}$/.test(raw) ? raw : null;
  }
  var handle = getHandle();

  function render(p) {
    document.title = (p.name || '@' + p.handle) + ' \u00b7 WishList';
    var appLink = cfg.appScheme + '://u/' + encodeURIComponent(p.handle);
    var sections = p.lists.map(function (l) {
      var rows = l.items.map(function (i) {
        var href = safeUrl(i.url), img = safeUrl(i.imageUrl);
        return el('div', { class: 'row' }, [
          img ? el('img', { class: 'thumb', src: img, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : el('div', { class: 'thumb' }),
          el('div', { class: 'grow' }, [
            el('div', { class: 'brand', text: i.brand }),
            el('div', { class: 'title', text: i.title }),
            el('div', { class: 'small', text: [money(i.price, i.currency), i.note].filter(Boolean).join(' \u00b7 ') }),
          ]),
          href ? el('div', { class: 'actions' }, [el('a', { href: href, target: '_blank', rel: 'noopener noreferrer', text: 'View \u2197' })]) : null,
        ]);
      });
      return el('div', {}, [el('h2', { text: l.name + ' \u00b7 ' + l.items.length }), rows.length ? el('div', {}, rows) : el('p', { class: 'small', text: 'Nothing here yet.' })]);
    });
    var chips = p.brands.map(function (b) { return el('span', { class: 'chip', text: brands[b] || b }); });
    root.replaceChildren(el('div', {}, [
      el('div', { class: 'banner' }, [el('span', { text: 'Have the WishList app?' }), el('a', { href: appLink, text: 'Open in app' })]),
      safeUrl(p.avatar) || (p.avatar && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(p.avatar)) ? el('img', { class: 'avatar', src: p.avatar, alt: '', width: '72', height: '72' }) : null,
      el('h1', { text: p.name || '@' + p.handle }),
      p.name ? el('div', { class: 'small', text: '@' + p.handle }) : null,
      el('h2', { text: 'Likes' }),
      chips.length ? el('div', { class: 'chips' }, chips) : el('p', { class: 'small', text: 'No brands yet.' }),
      p.lists.length ? el('div', {}, sections) : el('p', { class: 'small', text: 'No public lists.' }),
    ]));
  }

  if (!handle) return WL.message(root, 'This link isn\u2019t valid', 'Check the profile link and try again.');
  rpc('get_public_profile', { p_handle: handle }).then(function (p) {
    if (!p) return WL.message(root, 'Profile not found', 'It may be private, or the link may be wrong.');
    render(p);
  }).catch(function () { WL.message(root, 'Can\u2019t reach WishList', 'Check your connection and reload.'); });
})();
