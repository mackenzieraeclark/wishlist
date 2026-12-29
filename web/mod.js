// Moderation queue. Moderators sign in with an email code; every action is a server-side RPC that checks the moderator list.
// The sign-in token lives in memory only (reloading signs you out). All data reaches the DOM through textContent.
(function () {
  'use strict';
  var WL = window.WL, cfg = WL.cfg, el = WL.el;
  var root = document.getElementById('root');
  var token = null, status = 'open', email = '';

  function call(path, body, auth) {
    return fetch(cfg.supabaseUrl + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseAnonKey, Authorization: 'Bearer ' + (auth || cfg.supabaseAnonKey) },
      body: JSON.stringify(body),
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        if (!r.ok) { var e = new Error((j && (j.message || j.msg || j.error_description)) || 'http ' + r.status); e.status = r.status; throw e; }
        return j;
      });
    });
  }
  var rpc = function (fn, body) { return call('/rest/v1/rpc/' + fn, body, token); };
  function fail(e) { return el('div', { class: 'err', role: 'alert', text: e && e.status === 401 ? 'Your session expired. Reload and sign in again.' : (e && e.message) || 'Something went wrong.' }); }

  function signIn(note) {
    var input = el('input', { type: 'email', autocomplete: 'email', placeholder: 'you@example.com', 'aria-label': 'Email', value: email });
    var msg = el('div');
    var go = el('button', { class: 'btn solid', text: 'Email me a code' });
    go.addEventListener('click', function () {
      email = input.value.trim(); if (!email) return;
      go.disabled = true;
      call('/auth/v1/otp', { email: email, create_user: false }).then(function () { code(); }, function (e) { go.disabled = false; msg.replaceChildren(fail(e)); });
    });
    root.replaceChildren(el('div', {}, [el('h1', { text: 'Moderation' }), el('p', { class: 'small', text: 'Staff only. Sign in with your moderator email.' }), note ? el('div', { class: 'err', text: note }) : null, input, msg, go]));
  }
  function code() {
    var input = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: 'Code', 'aria-label': 'Code' });
    var msg = el('div');
    var go = el('button', { class: 'btn solid', text: 'Sign in' });
    go.addEventListener('click', function () {
      go.disabled = true;
      call('/auth/v1/verify', { type: 'email', email: email, token: input.value.trim() }).then(function (s) {
        token = s && s.access_token; if (!token) throw new Error('Sign-in failed');
        return rpc('is_moderator', {});
      }).then(function (isMod) {
        if (isMod !== true) { token = null; return signIn('That account is not a moderator.'); }
        load();
      }, function (e) { go.disabled = false; msg.replaceChildren(fail(e)); });
    });
    root.replaceChildren(el('div', {}, [el('h1', { text: 'Check your email' }), el('p', { class: 'small', text: 'Enter the code we sent to ' + email + '.' }), input, msg, go]));
  }

  function when(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString(); }
  function age(iso) { var h = (Date.now() - new Date(iso).getTime()) / 36e5; return h < 1 ? 'under 1h' : h < 48 ? Math.floor(h) + 'h' : Math.floor(h / 24) + 'd'; }

  function card(r) {
    var t = r.target, open = r.status === 'open';
    var note = el('input', { type: 'text', class: 'note', placeholder: 'Note (optional)', maxlength: '500', 'aria-label': 'Note' });
    var msg = el('div');
    function act(label, solid, fn, confirmText) {
      var b = el('button', { class: 'btn' + (solid ? ' solid' : ''), text: label });
      var armed = false;
      b.addEventListener('click', function () {
        if (confirmText && !armed) { armed = true; b.textContent = confirmText; setTimeout(function () { armed = false; b.textContent = label; }, 4000); return; }
        b.disabled = true;
        fn(note.value).then(load, function (e) { b.disabled = false; msg.replaceChildren(fail(e)); });
      });
      return b;
    }
    var buttons = [];
    if (open) {
      buttons.push(act('Dismiss', false, function (n) { return rpc('mod_resolve_report', { p_id: r.id, p_outcome: 'dismissed', p_note: n }); }));
      buttons.push(act('Mark actioned', false, function (n) { return rpc('mod_resolve_report', { p_id: r.id, p_outcome: 'actioned', p_note: n }); }));
    }
    buttons.push(t.suspended
      ? act('Restore account', false, function (n) { return rpc('mod_set_suspended', { p_target: t.id, p_suspended: false, p_note: n }); })
      : act('Suspend account', true, function (n) { return rpc('mod_set_suspended', { p_target: t.id, p_suspended: true, p_note: n }); }, 'Tap again to confirm'));

    // Photos are only fetched when a moderator asks, so reviewing a queue never shows one by surprise.
    var photoBox = el('div');
    var show = el('button', { class: 'btn', text: 'Show profile photo' });
    show.addEventListener('click', function () {
      show.disabled = true;
      rpc('mod_avatar', { p_target: t.id }).then(function (uri) {
        show.remove();
        if (!uri || !/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(uri)) { photoBox.replaceChildren(el('p', { class: 'small', text: 'No profile photo.' })); return; }
        photoBox.replaceChildren(el('img', { class: 'avatar', src: uri, alt: '', width: '72', height: '72' }));
        buttons.push(act('Remove photo', true, function (n) { return rpc('mod_remove_avatar', { p_target: t.id, p_note: n }); }, 'Tap again to confirm'));
        btnBox.appendChild(buttons[buttons.length - 1]);
      }, function (e) { show.disabled = false; msg.replaceChildren(fail(e)); });
    });
    photoBox.appendChild(show);
    var btnBox = el('div', { class: 'btns' }, buttons);

    var lists = (t.lists || []).map(function (l) {
      return el('div', { class: 'small' }, [el('strong', { text: l.name + ': ' }), document.createTextNode((l.items || []).join(', ') || 'empty')]);
    });
    var flags = [];
    if (t.suspended) flags.push('Suspended');
    else if (!t.public) flags.push('Profile hidden');
    if (t.reportsOpen > 1) flags.push(t.reportsOpen + ' open reports');
    if (t.reportsTotal > 1) flags.push(t.reportsTotal + ' reports in total');
    return el('div', { class: 'card modcard' }, [
      el('div', { class: 'brand', text: (open ? 'Waiting ' + age(r.createdAt) : (r.status + ' ' + when(r.resolvedAt))) + ' \u00b7 reported by ' + (r.reporter ? '@' + r.reporter : 'a deleted account') }),
      el('div', { class: 'title', text: (t.name || '(no name)') + (t.handle ? '  @' + t.handle : '') }),
      flags.length ? el('div', { class: 'chips mt8' }, flags.map(function (f) { return el('span', { class: 'chip', text: f }); })) : null,
      el('h2', { text: 'Reason' }), el('div', { class: 'reason', text: r.reason }),
      r.note ? el('p', { class: 'small', text: 'Note: ' + r.note }) : null,
      el('h2', { text: 'Public content' }), lists.length ? el('div', {}, lists) : el('p', { class: 'small', text: 'No public lists.' }),
      el('h2', { text: 'Profile photo' }), photoBox,
      note, msg, el('div', { class: 'gap' }), btnBox,
    ]);
  }

  function load() {
    var tabs = ['open', 'actioned', 'dismissed'].map(function (s) {
      var b = el('button', { class: 'chip' + (s === status ? ' on' : ''), text: s[0].toUpperCase() + s.slice(1), 'aria-pressed': String(s === status) });
      b.addEventListener('click', function () { status = s; load(); });
      return b;
    });
    var list = el('div', {}, [el('p', { class: 'small', text: 'Loading\u2026' })]);
    root.replaceChildren(el('div', {}, [el('h1', { text: 'Reports' }), el('div', { class: 'chips' }, tabs), list]));
    rpc('mod_list_reports', { p_status: status, p_limit: 50 }).then(function (rows) {
      list.replaceChildren.apply(list, rows.length ? rows.map(card) : [el('p', { class: 'center small', text: status === 'open' ? 'No open reports. \ud83c\udf89' : 'Nothing here.' })]);
    }, function (e) { list.replaceChildren(fail(e)); });
  }

  if (!cfg.supabaseUrl || /YOUR-PROJECT/.test(cfg.supabaseUrl)) WL.message(root, 'Not configured', 'Set supabaseUrl and supabaseAnonKey in config.js.');
  else signIn();
})();
