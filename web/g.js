(function () {
  'use strict';
  var WL = window.WL, cfg = WL.cfg, el = WL.el, rpc = WL.rpc;
  var root = document.getElementById('root');
  var KINDS = { shared: 'Shared list', registry: 'Registry', family: 'Family', secret_santa: 'Secret Santa', white_elephant: 'White elephant' };

  function getToken() {
    var q = new URLSearchParams(location.search).get('t');
    var m = location.pathname.match(/\/g\/([^/]+)\/?$/);
    var raw = q || (m ? decodeURIComponent(m[1]) : '');
    return /^[A-Za-z0-9_-]{16,64}$/.test(raw) ? raw : null;
  }
  var token = getToken();
  if (!token) return WL.message(root, 'This link isn\u2019t valid', 'Check the invite link and try again.');
  // Joining needs an account, so the page only previews the group and hands off to the app.
  rpc('preview_group_invite', { p_token: token }).then(function (p) {
    if (!p) return WL.message(root, 'This invite isn\u2019t valid any more', 'Ask the person who runs the group for a new link.');
    document.title = p.groupName + ' \u00b7 WishList';
    root.replaceChildren(el('div', { class: 'center' }, [
      el('p', { class: 'small', text: (p.ownerName || 'Someone') + ' invited you to join' }),
      el('h1', { text: p.groupName }),
      el('p', { class: 'small', text: (KINDS[p.kind] || 'Group') + ' \u00b7 ' + p.memberCount + (p.memberCount === 1 ? ' person' : ' people') }),
      el('p', { class: 'small', text: 'Joining lets the group see your name and the wishes you add. You can leave any time.' }),
      el('a', { class: 'btn solid', href: cfg.appScheme + '://g?t=' + encodeURIComponent(token), text: p.full ? 'This group is full' : 'Open in the WishList app' }),
    ]));
  }).catch(function () { WL.message(root, 'Can\u2019t reach WishList', 'Check your connection and reload.'); });
})();
