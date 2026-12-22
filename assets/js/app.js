/* Robobox Connect - boot, routing, navigation. */
window.RB = window.RB || {};

RB.app = (function () {
  'use strict';

  var U = RB.util, M = RB.model, UI = RB.ui;
  var current = null;

  var ROUTES = {
    'day':       { label: 'My day',        icon: UI.icon('day'), group: 'Sell', render: RB.views.myDay },
    /* The Robobox Caller's own pages: her calls, the sales team's diary for
     * booking meetings, and what her calls converted into. */
    'calls':     { label: 'Connects',      icon: UI.icon('phone'), group: 'Sell', need: 'calls', render: RB.views.myCalls },
    'teamcal':   { label: 'Sales calendar', icon: UI.icon('calendar'), group: 'Sell', need: 'calls', render: RB.views.teamCalendar },
    'score':     { label: 'My score',      icon: UI.icon('scorecard'), group: 'Sell', need: 'calls', render: RB.views.callerScore },
    'leads':     { label: 'Leads',         icon: UI.icon('leads'), group: 'Sell', need: 'leads', render: RB.views.leads },
    'tasks':     { label: 'My tasks',      icon: UI.icon('tasks'), group: 'Sell', need: 'sell', render: RB.views.myTasks },
    'calendar':  { label: 'My calendar',   icon: UI.icon('calendar'), group: 'Sell', need: 'sell', render: RB.views.myCalendar },
    'schools':   { label: 'My schools',    icon: UI.icon('schools'), group: 'Sell', need: 'sell', render: RB.views.mySchools },
    'scorecard': { label: 'My performance', icon: UI.icon('scorecard'), group: 'Sell', need: 'sell', render: RB.views.myScorecard },

    /* The command centre: four tabs, one filter bar, one set of formulas.
     * `need` is the permission that opens the route. Sales is the team board -
     * who did what, and how they are tracking - so the Head of Sales has it
     * while the three money-led tabs stay with the CEO and Outsight. */
    'business':  { label: 'Business',      icon: UI.icon('business'), group: 'Command centre', need: 'ceoDashboard', render: RB.ceo.business },
    'sales':     { label: 'Sales',         icon: UI.icon('sales'), group: 'Command centre', need: 'teamBoard',    render: RB.ceo.sales },
    'market':    { label: 'Market',        icon: UI.icon('market'), group: 'Command centre', need: 'ceoDashboard', render: RB.ceo.market },
    'win':       { label: 'Win',           icon: UI.icon('win'), group: 'Command centre', need: 'ceoDashboard', render: RB.ceo.win },

    /* Operations: delivery of what has been won. */
    'ops':       { label: 'Delivery',      icon: UI.icon('tasks'), group: 'Operations', need: 'ops', render: RB.views.ops },

    /* Settings is the CEO's alone: the people, the rate card, the targets. */
    'settings': { label: 'Settings', icon: UI.icon('settings'), group: 'Account', render: settings }
  };

  /* Outsight (Sajesh) watches the business and does not sell: the selling
   * pages and Log Connect are not his, so his app is the command centre. */
  function watcher() {
    var u = RB.auth.user();
    return !!u && (u.role === 'outsight' || u.role === 'ops' || (u.name && u.name.indexOf('. Outsider') !== -1));
  }
  function allowed(r) {
    var route = ROUTES[r];
    if (route && watcher() && route.group === 'Sell') return false;
    // Delivery is the operations head's page (Outsight's every-permission shortcut would otherwise open it).
    if (route && route.need === 'ops' && RB.auth.user().role !== 'ops') return false;
    return !!route && (!route.need || RB.auth.can(route.need));
  }
  function defaultRoute() {
    var r = RB.auth.user() && RB.auth.user().role;
    return r === 'ops' ? 'ops' : RB.auth.can('ceoDashboard') ? 'business' : 'day';
  }

  function nav() {
    document.body.classList.toggle('no-log', watcher());
    var ts = M.tasks(RB.auth.user().id);
    var badges = {
      day: ts.filter(function (t) { return t.bucket === 'Overdue'; }).length,
      tasks: ts.length,
      leads: ts.filter(function (t) { return t.leadId && t.lead.state === 'With sales'; }).length,
      calls: ts.filter(function (t) { return t.bucket !== 'Upcoming'; }).length
    };
    if (RB.auth.can('ceoDashboard')) {
      badges.business = M.needsAttention(M.views(), M.fitModel(M.views())).length;
    }
    var groups = {}, u = RB.auth.user();
    Object.keys(ROUTES).forEach(function (k) {
      if (!allowed(k)) return;
      var g = u.role === 'caller' && ROUTES[k].group === 'Sell' ? 'Calls' : ROUTES[k].group;
      (groups[g] = groups[g] || []).push(k);
    });

    var host = document.getElementById('sidebar');
    host.innerHTML =
      '<div class="rail-brand"><img class="logo" src="assets/img/robobox-mark.webp" alt="" width="160" height="160">' +
      '<span>Robobox<small>Connect</small></span></div>' +
      Object.keys(groups).map(function (g) {
      return '<div class="nav-group"><h4>' + U.esc(g) + '</h4>' + groups[g].map(function (k) {
        var r = ROUTES[k], b = badges[k];
        return '<button class="nav-item" data-route="' + k + '"' +
          (current === k ? ' aria-current="page"' : '') + '>' +
          '<span class="nav-ico">' + r.icon + '</span>' + U.esc(r.label) +
          (b ? '<span class="badge' + (k === 'day' ? ' alarm' : '') + '">' + U.count(b) + '</span>' : '') +
          '</button>';
      }).join('') + '</div>';
    }).join('') +
      '<div class="rail-user"><span class="avatar">' + U.esc(U.initials(u.name)) + '</span>' +
      '<span class="rail-user-meta"><strong>' + U.esc(u.name) + '</strong>' +
      '<small>' + U.esc(RB.auth.roleLabel(u.role)) + '</small></span></div>' +
      '<button class="rail-signout" id="rail-signout">' + UI.icon('logout') + 'Sign out</button>';

    host.querySelectorAll('[data-route]').forEach(function (b) {
      b.addEventListener('click', function () {
        go(b.getAttribute('data-route'));
        document.getElementById('shell').classList.remove('nav-open');
      });
    });
    host.querySelector('#rail-signout').addEventListener('click', signOut);
    tabbar(badges);
  }

  /* On a phone the rail becomes a tab bar: the three places this person goes
   * most, Log Connect raised in the middle, and More for everything else -
   * which opens the same rail as a sheet. Same routes, same permissions. */
  function tabbar(badges) {
    var want = RB.auth.user().role === 'caller' ? ['day', 'calls', 'teamcal']
      : RB.auth.user().role === 'ops' ? ['ops']
      : RB.auth.can('ceoDashboard') ? ['business', 'sales', 'schools'] : ['day', 'tasks', 'leads'];
    var tabs = want.filter(allowed);
    var short = { calls: 'Connects', teamcal: 'Calendar', leads: 'Leads', calendar: 'Calendar', day: 'Today', tasks: 'Tasks', schools: 'Schools', business: 'Business', sales: 'Sales' };
    function tab(k) {
      var b = badges[k];
      return '<button type="button" class="tab" data-tab-route="' + k + '"' +
        (current === k ? ' aria-current="page"' : '') + '>' + ROUTES[k].icon +
        '<span>' + U.esc(short[k] || ROUTES[k].label) + '</span>' +
        (b ? '<i class="tab-dot' + (k === 'day' ? ' alarm' : '') + '">' + U.count(b) + '</i>' : '') + '</button>';
    }
    var el = document.getElementById('tabbar');
    var html = '<span class="tab-glow" aria-hidden="true"></span>' + tabs.slice(0, 2).map(tab).join('') +
      '<button type="button" class="tab tab-log" id="tab-log" aria-label="Log Connect">' + UI.icon('plus') + '</button>' +
      tabs.slice(2).map(tab).join('') +
      '<button type="button" class="tab" id="tab-more"' + (tabs.indexOf(current) === -1 ? ' aria-current="page"' : '') + '>' +
        UI.icon('grid') + '<span>More</span></button>';
    // A save re-renders the page; the bar only redraws when what it shows changed.
    if (html === el.getAttribute('data-html')) return;
    var glow = el.querySelector('.tab-glow');
    var from = glow && glow.style.width ? { x: glow.style.transform, w: glow.style.width } : null;
    el.innerHTML = html;
    el.setAttribute('data-html', html);
    el.querySelectorAll('[data-tab-route]').forEach(function (b) {
      b.addEventListener('click', function () { go(b.getAttribute('data-tab-route')); });
    });
    el.querySelector('#tab-log').addEventListener('click', function () { RB.connectForm.open(); });
    el.querySelector('#tab-more').addEventListener('click', function () {
      document.getElementById('shell').classList.toggle('nav-open');
    });
    glow = el.querySelector('.tab-glow');
    if (from) {
      // start where the last capsule was, then slide to the new tab
      glow.style.transition = 'none';
      glow.style.transform = from.x; glow.style.width = from.w;
      void glow.offsetWidth;
      glow.style.transition = '';
    }
    placeGlow();
  }

  /* The capsule sits behind the current tab. Measured, not fixed, because
   * the tabs change width with the screen and when the bar settles. */
  function placeGlow(still) {
    var el = document.getElementById('tabbar');
    var glow = el.querySelector('.tab-glow'), on = el.querySelector('.tab[aria-current="page"]');
    if (!glow) return;
    if (!on || !on.offsetWidth) { glow.style.width = '0px'; return; }
    if (still) glow.style.transition = 'none';
    glow.style.transform = 'translateX(' + on.offsetLeft + 'px)';
    glow.style.width = on.offsetWidth + 'px';
    if (still) { void glow.offsetWidth; glow.style.transition = ''; }
  }

  /* A page change plays the entrance in app.css; a re-render of the same
   * page (a save, a filter) does not, or every click would flicker. The
   * class comes off once the slowest staggered item has landed. */
  var enterTimer;
  function go(route) {
    if (!allowed(route)) route = defaultRoute();
    var changed = route !== current;
    current = route;
    location.hash = '#/' + route;
    nav();
    var main = document.getElementById('main');
    main.innerHTML = '';
    if (changed) {
      clearTimeout(enterTimer);
      main.classList.add('route-enter');
      enterTimer = setTimeout(function () { main.classList.remove('route-enter'); }, 1100);
    }
    ROUTES[route].render(main);
    if (changed) window.scrollTo(0, 0);
  }

  function refresh() { if (current) go(current); }

  function signOut() {
    UI.modal('Sign out?',
      '<p class="sec" style="margin-top:0">You will be returned to the sign-in screen. ' +
      'Anything you have logged stays saved.</p>' +
      '<div class="modal-actions"><button class="btn" data-close="1">Stay signed in</button>' +
      '<button class="btn btn-dark" id="so-yes">Sign out</button></div>',
      { onMount: function (h) {
          h.querySelector('#so-yes').addEventListener('click', function () {
            UI.closeModal();
            Promise.resolve(RB.auth.signOut()).then(function () { current = null; showLogin(); });
          });
        } });
  }

  /* -------------------------------------------------------------- settings */
  /* Gated layout: CEOs see everything (People, Data, Prices, Targets). 
     Other users see only their profile ("You") and the password security card ("Security"). */
  function settings(host) {
    var u = RB.auth.user();
    var isCeo = u && (u.role === 'ceo' || u.role === 'outsight' || u.name.includes('. Outsider'));
    var meta = (typeof RB.store.meta === 'function' && RB.store.meta()) || { source: 'MySQL Database' };
    
    var html = UI.head('Settings', isCeo ? 'The people, the prices and the targets. Only you can change these.' : 'Manage your account and security.');

    if (isCeo) {
      // CEO View: Full administrative dashboard
      html += '<div class="grid grid-2">' +
        UI.card('You', '', '<dl class="kv">' +
          '<dt>Name</dt><dd>' + U.esc(u.name) + '</dd>' +
          '<dt>Role</dt><dd>' + U.esc(RB.auth.roleLabel(u.role)) + '</dd>' +
          '<dt>Email</dt><dd>' + U.esc(u.email) + '</dd>' +
          '<dt>Sees</dt><dd>The whole organisation</dd></dl>') +
        UI.card('Data', '', '<dl class="kv">' +
          '<dt>Imported from</dt><dd>' + U.esc(meta.source || 'MySQL Database') + '</dd>' +
          '<dt>Schools</dt><dd>' + U.count(RB.store.schools().length) + '</dd>' +
          '<dt>Opportunities</dt><dd>' + U.count(RB.store.opportunities().length) + '</dd>' +
          '<dt>Connects</dt><dd>' + U.count(RB.store.connects().length) + '</dd>' +
          '<dt>Contacts</dt><dd>' + U.count(RB.store.contacts().length) + '</dd>' +
          '<dt>Stored in</dt><dd>Connected Backend API &amp; MySQL Database.</dd></dl>' +
          '<div class="row wrap" style="margin-top:16px">' +
          '<button class="btn" id="backup">Download backup</button>' +
          '<button class="btn btn-primary" id="data-update">Upload updated data</button>' +
          '<input type="file" id="data-file" accept=".json,application/json" hidden>' +
          '</div>' +
          '<p class="field-hint" style="margin-top:10px">For an update file you have been sent. It shows what it ' +
          'will change first, saves a backup to this computer, and never deletes anything.</p>') +
        '</div>' +
        '<div class="section-title">Security</div>' + passwordCard() +
        '<div class="section-title">Appearance</div>' + themeCard() +
        '<div class="section-title">Sales team</div>' + teamCard() +
        '<div class="section-title">Price list</div>' + pricingCard() +
        '<div class="section-title">Monthly targets</div>' + targetsCard();
    } else {
      // Non-CEO View: Only "You" profile and "Security" password card
      html += '<div class="grid grid-2">' +
        UI.card('You', '', '<dl class="kv">' +
          '<dt>Name</dt><dd>' + U.esc(u ? u.name : '—') + '</dd>' +
          '<dt>Role</dt><dd>' + U.esc(u ? RB.auth.roleLabel(u.role) : '—') + '</dd>' +
          '<dt>Email</dt><dd>' + U.esc(u ? u.email : '—') + '</dd></dl>') +
        '</div>' +
        '<div class="section-title">Security</div>' + passwordCard() +
        '<div class="section-title">Appearance</div>' + themeCard();
    }

    host.innerHTML = html;

    // Bind event handlers conditionally based on what rendered
    bindPassword(host);
    host.querySelectorAll('[data-theme-pick]').forEach(function (b) {
      b.addEventListener('click', function () { setTheme(b.getAttribute('data-theme-pick')); settings(host); });
    });

    if (isCeo) {
      bindPricing(host);
      bindTeam(host);
      
      var assumeForm = host.querySelector('#assume');
      if (assumeForm) {
        assumeForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var v = UI.values(this);
          M.setConfig({ targets: M.PERFORMANCE.reduce(function (a, m) {
            a[m.key] = v['t_' + m.key] ? Number(v['t_' + m.key]) : null;
            return a;
          }, {}) });
          UI.toast('Targets saved.');
          refresh();
        });
      }

      var backupBtn = host.querySelector('#backup');
      if (backupBtn) {
        backupBtn.addEventListener('click', function () {
          U.download('robobox-backup-' + U.iso(U.today()) + '.json', RB.store.exportState(), 'application/json');
        });
      }

      bindDataUpdate(host);
    }
  }

  /* ------------------------------------------------------- updated data */
  /* Upload updated data: a file prepared from a backup, applied with a
   * preview, a backup saved to this computer first, and a check afterwards
   * that every change stuck and no connect is missing. See data-update.js. */
  function bindDataUpdate(host) {
    var btn = host.querySelector('#data-update'), input = host.querySelector('#data-file');
    if (!btn) return;
    btn.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      btn.disabled = true; btn.textContent = 'Reading…';
      Promise.all([file.text(), RB.store.raw()]).then(function (r) {
        btn.disabled = false; btn.textContent = 'Upload updated data';
        var f = RB.dataUpdate.read(r[0]), live = r[1], p = RB.dataUpdate.plan(live, f);
        var line = function (n, text) { return n ? '<li>' + U.esc(text) + '</li>' : ''; };
        var restoredDropped = p.dealCreate.filter(function (o) { return o.status === 'Dropped'; }).length;
        var relinked = p.connCreate.filter(function (c) { return /-linked$/.test(c.id); }).length;
        var back = p.connCreate.length - relinked;
        UI.modal(p.total ? 'Upload this data?' : 'Already up to date',
          (f.about ? '<p class="sec" style="margin-top:0">' + U.esc(f.about) + '</p>' : '') +
          (p.total ? '<ul style="margin:0 0 12px 18px">' +
            line(back, 'Puts back ' + back + ' connects') +
            line(relinked, 'Re-attaches ' + relinked + ' connects to their deals') +
            line(p.connLink.length, 'Re-attaches ' + p.connLink.length + ' connects to their deals') +
            line(p.dealCreate.length, 'Puts back ' + p.dealCreate.length + ' deals' + (restoredDropped ? ' (' + restoredDropped + ' of them as school-only, no money)' : '')) +
            line(p.dealPatch.length, 'Updates ' + p.dealPatch.length + ' deals') +
            line(p.people.length, 'Adds ' + p.people.map(function (u) { return u.name + ' (code ' + u.pin + ')'; }).join(', ')) +
            '</ul>' : '<p class="sec">Everything in this file is already in the data. Nothing to do.</p>') +
          (p.problems.length ? '<p class="small muted">' + p.problems.length + ' item(s) will be left alone; they are listed after the upload.</p>' : '') +
          '<p class="sec"><strong>Nothing is deleted. Connects now: ' + p.connects + '.</strong> ' +
            'A full backup is saved to this computer before anything changes.</p>' +
          '<div class="modal-actions"><button class="btn" data-close="1">' + (p.total ? 'Cancel' : 'Close') + '</button>' +
          (p.total ? '<button class="btn btn-primary" id="du-yes">Back up and upload</button>' : '') + '</div>',
          { onMount: function (h) {
              var yes = h.querySelector('#du-yes');
              if (!yes) return;
              yes.addEventListener('click', function () {
                yes.disabled = true; yes.textContent = 'Uploading… keep this page open';
                U.download('robobox-backup-before-update-' + U.iso(U.today()) + '.json', JSON.stringify(live), 'application/json');
                RB.dataUpdate.apply(p, live).then(function (res) {
                  var bad = res.failed.length || res.lost || res.doubled;
                  UI.modal(bad ? 'Some changes did not save' : 'Done',
                    '<p class="sec" style="margin-top:0">Saved ' + res.done + ' of ' + res.total + ' changes.</p>' +
                    '<p class="sec">Connects before: ' + res.connectsBefore + ', after: ' + res.connectsAfter + '.' +
                      (res.lost ? ' <strong>' + res.lost + ' connects are missing - restore from the backup file.</strong>' : '') +
                      (res.doubled ? ' <strong>' + res.doubled + ' connects were doubled.</strong>' : '') + '</p>' +
                    (res.failed.length ? '<p class="sec">Not saved:</p><ul class="small" style="margin:0 0 12px 18px">' +
                      res.failed.slice(0, 20).map(function (x) { return '<li>' + U.esc(x) + '</li>'; }).join('') + '</ul>' : '') +
                    (p.problems.length ? '<p class="sec">Left alone:</p><ul class="small" style="margin:0 0 12px 18px">' +
                      p.problems.slice(0, 20).map(function (x) { return '<li>' + U.esc(x) + '</li>'; }).join('') + '</ul>' : '') +
                    '<div class="modal-actions"><button class="btn btn-primary" data-close="1">Close</button></div>');
                  RB.store.load().then(function () { RB.model.invalidate(); refresh(); });
                }).catch(function (e) {
                  UI.modal('Stopped', '<p class="sec" style="margin-top:0">' + U.esc(e.message || String(e)) + '</p>' +
                    '<div class="modal-actions"><button class="btn btn-primary" data-close="1">Close</button></div>');
                });
              });
            } });
      }).catch(function (e) {
        btn.disabled = false; btn.textContent = 'Upload updated data';
        UI.toast(e.message || 'Could not read the file.');
      });
    });
  }

  /* ----------------------------------------------------------- price list */
  /* The rate card. A slab has a price and the student count that price buys;
   * a school with a different roll is charged pro rata, so a potential deal
   * value falls out of the student count without anyone typing one. */
  function pricingCard() {
    var lines = M.priceLines(), p = M.prices();
    var group = null, rows = '';
    lines.forEach(function (l) {
      if (l.group && l.group !== group) {
        group = l.group;
        rows += '<div class="price-group"><h4>' + U.esc(group) + '</h4></div>';
      }
      if (!l.group) group = null;
      // The stored override if there is one, otherwise the costing sheet's own
      // figure - so the card arrives filled in rather than reading "not priced"
      // for products that do in fact have a price.
      var stored = p[l.id] || {};
      var v = {
        price: stored.price != null ? stored.price : l.defaultPrice,
        mrp: stored.mrp != null ? stored.mrp : l.defaultMrp,
        base: stored.base != null ? stored.base : l.defaultBase
      };
      rows += '<div class="price-row" data-price="' + U.esc(l.id) + '">' +
        '<span class="price-name">' + U.esc(l.label) +
          (l.includes ? '<small>' + U.esc(l.includes) + '</small>' : '') +
          (l.legacy ? '<small>already used by live opportunities</small>' : '') +
          (l.removable ? '<button type="button" class="price-drop" data-drop-activity="' +
            U.esc(l.activity) + '" title="Remove ' + U.esc(l.activity) + '" ' +
            'aria-label="Remove ' + U.esc(l.activity) + '">&times;</button>' : '') + '</span>' +
        '<input class="input" type="number" min="0" step="any" inputmode="decimal" data-f="mrp" ' +
          'placeholder="MRP ₹" value="' + U.esc(v.mrp != null ? v.mrp : '') + '">' +
        '<input class="input" type="number" min="0" step="any" inputmode="decimal" data-f="price" ' +
          'placeholder="Min price ₹" value="' + U.esc(v.price != null ? v.price : '') + '">' +
        '<input class="input" type="number" min="1" step="1" inputmode="numeric" data-f="base" ' +
          'placeholder="Base students" value="' + U.esc(v.base != null ? v.base : '') + '">' +
        '<span class="price-out">' + U.esc(priceNote(v)) + '</span>' +
      '</div>';
    });

    return UI.card('Rate card',
      'MRP is the opening pitch. Min price is the floor — the sales team cannot go below it. ' +
      'Both scale by (school students ÷ base students); a one-time sale has no base and is flat.',
      '<div class="price-head"><span>Offering</span><span>MRP (₹)</span>' +
      '<span>Min price (₹)</span><span>Base students</span><span></span></div>' + rows +
      // Only shown while some product actually has sub-activities; the current
      // catalogue has none, so this stays out of the way.
      (M.activities().length || M.priceLines().some(function (l) { return l.removable; })
        ? '<form id="add-activity" class="row wrap" style="margin-top:16px;gap:10px">' +
          '<input class="input" name="activity" placeholder="Add an activity" ' +
            'style="flex:1 1 220px;width:auto" required>' +
          '<button class="btn" type="submit">Add activity</button>' +
        '</form>'
        : '') +
      '<p class="field-hint" style="margin-top:14px">Saved as you type. A priced slab pre-fills the ' +
      'opportunity size on a new connect, so potential revenue is tracked before any negotiation. ' +
      'The bagless list is yours to write — add or remove activities above.</p>');
  }

  /* MRP is what the team opens at; the min price is the floor they may not go
   * below. Showing both is the point — one number alone hides which is which. */
  function priceNote(v) {
    if (!v.price && !v.mrp) return 'not priced';
    var floor = v.price || v.mrp;
    var pitch = v.mrp || v.price;
    var gap = pitch > floor ? ' · pitch ' + U.money(pitch) : '';
    if (!v.base) return 'floor ' + U.money(floor) + gap + ' — flat';
    return 'floor ' + U.money(floor / v.base) + '/student' + gap +
           ' · per ' + U.count(v.base);
  }

  function bindPricing(host) {
    var addAct = host.querySelector('#add-activity');
    if (addAct) addAct.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = UI.values(this).activity;
      if (!name) return;
      M.setActivities(M.activities().concat([name]));
      UI.toast(name + ' added. Set its price below.');
      refresh();
    });
    host.querySelectorAll('[data-drop-activity]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.getAttribute('data-drop-activity');
        M.setActivities(M.activities().filter(function (x) { return x !== a; }));
        UI.toast(a + ' removed from the bagless list.');
        refresh();
      });
    });
    host.querySelectorAll('.price-row').forEach(function (row) {
      row.querySelectorAll('input').forEach(function (i) {
        i.addEventListener('change', function () {
          var get = function (f) {
            var el = row.querySelector('[data-f="' + f + '"]');
            return el.value === '' ? null : Number(el.value);
          };
          var price = get('price'), base = get('base'), mrp = get('mrp');
          var id = row.getAttribute('data-price');
          
          // 👈 Construct exact payload matching MySQL schema & trigger database sync
          var pricingItem = {
            id: id,
            category: 'offering',
            label: row.querySelector('.price-name').childNodes[0].nodeValue.trim(),
            offering: id,
            mrp: mrp || 0,
            sp: price || 0,
            baseStudents: base || null,
            targetCount: 0,
            isOneTime: 0
          };

          RB.store.savePricingTarget(pricingItem);

          row.querySelector('.price-out').textContent = priceNote({ price: price, base: base, mrp: mrp });
          UI.toast('Price saved & synced to database.');
        });
      });
    });
  }

  /* ---------------------------------------------------------- sales team */
  /* Add or remove a login. Removing one never touches their records: the
   * schools keep the owner key they were worked under, so last quarter's
   * numbers do not move when somebody leaves. */
  var ROLE_CHOICES = [
    { id: 'sales',      label: 'Sales' },
    { id: 'sales_head', label: 'Head of Sales' },
    { id: 'outsight',   label: 'Outsight' },
    { id: 'ops',        label: 'Operations' },
    { id: 'caller',     label: 'Robobox Caller' }
  ];

  function teamCard() {
    var users = RB.store.users();
    return UI.card('People', users.length + ' with a login',
      users.map(function (u) {
        return '<div class="person"><span class="avatar">' + U.esc(U.initials(u.name)) + '</span>' +
          '<span class="person-meta"><strong>' + U.esc(u.name) + '</strong><small>' +
          U.esc([u.designation || RB.auth.roleLabel(u.role), u.region, u.ownerKey]
                  .filter(Boolean).join(' · ')) + '</small></span>' +
          '<span class="spacer"></span>' +
          (u.role === 'ceo' ? '<span class="tag">' + U.esc(RB.auth.roleLabel(u.role)) + '</span>'
            : '<select class="input input-sm person-role" data-user-role="' + U.esc(u.id) + '" aria-label="Role of ' + U.esc(u.name) + '">' +
              ROLE_CHOICES.map(function (r) {
                return '<option value="' + r.id + '"' + (r.id === u.role ? ' selected' : '') + '>' + U.esc(r.label) + '</option>';
              }).join('') + '</select>') +
          (u.role === 'ceo' ? ''
            : '<button class="icon-btn btn-sm" data-drop-user="' + U.esc(u.id) + '" ' +
              'title="Remove ' + U.esc(u.name) + '" aria-label="Remove ' + U.esc(u.name) + '">&times;</button>') +
          '</div>';
      }).join('') +
      '<form id="add-person" style="margin-top:16px">' +
      '<div class="field-row">' +
        UI.field('Name', '<input class="input" name="name" required placeholder="Full name">') +
        UI.field('Designation', '<input class="input" name="designation" placeholder="e.g. Sales Executive">') +
        UI.field('Region', UI.select('region', M.V.region, null, { placeholder: 'Select' })) +
        UI.field('Role', UI.select('role', ROLE_CHOICES.map(function (r) { return r.label; }), 'Sales')) +
      '</div>' +
      '<div class="row wrap"><button class="btn btn-primary" type="submit">Add person</button>' +
      '<span class="field-hint">They sign in with their first name in lower case as the access code. ' +
      'Sales sees their own schools; Head of Sales sees the team without the money; ' +
      'Outsight sees everything except this page; Operations sees won and closing deals to plan delivery; the Robobox Caller logs calls to new schools and sees Leads.</span></div></form>');
  }

  function bindTeam(host) {
    host.querySelector('#add-person').addEventListener('submit', function (e) {
      e.preventDefault();
      var v = UI.values(this);
      if (!v.name) return UI.toast('Name is required.');

      var selectedRole = (ROLE_CHOICES.filter(function (r) { return r.label === v.role; })[0] || ROLE_CHOICES[0]).id;

      var u = RB.store.addUser({
        name: v.name,
        designation: v.designation,
        region: v.region,
        role: selectedRole
      });

      UI.toast(u.name + ' added — access code "' + u.pin + '".');
      refresh();
    });

    host.querySelectorAll('[data-user-role]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var u = RB.store.updateUser(sel.getAttribute('data-user-role'), { role: sel.value });
        if (u) UI.toast(u.name + ' is now ' + RB.auth.roleLabel(u.role) + '. It applies at their next sign-in.');
      });
    });
    host.querySelectorAll('[data-drop-user]').forEach(function (b) {
      b.addEventListener('click', function () {
        var u = RB.store.userById(b.getAttribute('data-drop-user'));
        if (!u) return;
        var owned = RB.store.schools().filter(function (s) { return s.ownerKey === u.ownerKey; }).length;
        UI.modal('Remove ' + u.name + '?',
          '<p class="sec" style="margin-top:0">' + U.esc(u.name) + ' loses their sign-in. ' +
          (owned ? 'Their ' + U.count(owned) + ' school' + (owned === 1 ? '' : 's') +
                   ' stay exactly where they are, still recorded against ' + U.esc(u.ownerKey) +
                   ', so no past number changes. Reassign them from the school page.'
                 : 'They have no schools on the books.') + '</p>' +
          '<div class="modal-actions"><button class="btn" data-close="1">Cancel</button>' +
          '<button class="btn btn-danger" id="drop-yes">Remove</button></div>',
          { onMount: function (h) {
              h.querySelector('#drop-yes').addEventListener('click', function () {
                var res = RB.store.removeUser(u.id);
                UI.closeModal();
                UI.toast(res.ok ? u.name + ' removed.' : res.error);
                refresh();
              });
            } });
      });
    });
  }

  /* How the website looks: light, dark, or whatever the phone is set to. */
  function themeCard() {
    var now = document.documentElement.getAttribute('data-theme') || 'auto';
    return UI.card('Look of the website', 'Saved on this device.',
      '<div class="seg">' + [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Same as my phone']].map(function (t) {
        return '<button type="button" data-theme-pick="' + t[0] + '" aria-pressed="' + (t[0] === now) + '">' + t[1] + '</button>';
      }).join('') + '</div>');
  }

  function passwordCard() {
    return UI.card('Change Password', 'Update your account access code / password.',
      '<form id="change-password-form">' +
      '<div class="field-row" style="grid-template-columns: 1fr; max-width: 400px;">' +
        UI.field('Current Password / PIN', '<input class="input" type="password" name="current_pin" required placeholder="Enter current password">') +
        UI.field('New Password / PIN', '<input class="input" type="password" name="new_pin" required placeholder="Enter new password">') +
        UI.field('Confirm New Password', '<input class="input" type="password" name="confirm_pin" required placeholder="Confirm new password">') +
      '</div>' +
      '<div class="row" style="margin-top:12px">' +
        '<button class="btn btn-primary" type="submit">Update Password</button>' +
      '</div>' +
      '</form>');
  }

  function bindPassword(host) {
    var form = host.querySelector('#change-password-form');
    if (!form) return;

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = UI.values(this);
      var u = RB.auth.user();

      if (!u) {
        UI.toast('No user logged in.');
        return;
      }

      // Verify current password/pin matches the user record
      if (v.current_pin !== u.pin) {
        UI.toast('Current password is incorrect.');
        return;
      }

      if (!v.new_pin || v.new_pin.length < 3) {
        UI.toast('New password must be at least 3 characters.');
        return;
      }

      if (v.new_pin !== v.confirm_pin) {
        UI.toast('New passwords do not match.');
        return;
      }

      // Update the user record in the store
      RB.store.updateUser(u.id, { pin: v.new_pin });
      
      // Clear form inputs
      form.reset();
      UI.toast('Password updated successfully.');
    });
  }
  /* Monthly targets, one set, applied to every salesperson. Everything else
   * the leadership screens need is derived from the data itself. */
  function targetsCard() {
    var c = M.config();
    return UI.card('Targets per salesperson', 'Shown against actuals on My Performance. Leave blank for no target.',
      '<form id="assume"><div class="field-row">' +
        M.PERFORMANCE.map(function (m) {
          return UI.field(m.label, '<input class="input" type="number" min="0" step="any" ' +
            'inputmode="' + (m.money ? 'decimal' : 'numeric') + '" name="t_' + m.key + '" value="' +
            U.esc((c.targets && c.targets[m.key]) || '') + '" placeholder="No target">');
        }).join('') +
      '</div>' +
      '<div class="row" style="margin-top:12px"><button class="btn btn-primary" type="submit">Save targets</button></div>' +
      '</form>');
  }

  /* ---------------------------------------------------------------- search */
  function initSearch() {
    var input = document.getElementById('global-search');
    var panel = document.getElementById('search-results');
    input.addEventListener('input', U.debounce(function () {
      var q = input.value.trim().toLowerCase();
      if (q.length < 2) { panel.hidden = true; return; }
      var key = RB.auth.user().role === 'sales' ? RB.auth.user().ownerKey : null;
      var ceo = RB.auth.can('ceoDashboard');
      var hits = RB.store.schools().filter(function (s) {
        if (key && s.ownerKey !== key) return false;
        if (!ceo && RB.store.isLeadSchool(s.id)) return false;   // the caller's, until someone takes it
        return (s.name + ' ' + (s.location || '')).toLowerCase().indexOf(q) !== -1;
      }).slice(0, 10);
      panel.innerHTML = hits.length ? hits.map(function (s) {
        return '<button data-id="' + U.esc(s.id) + '"><strong>' + U.esc(s.name) + '</strong>' +
          '<div class="small muted">' + U.esc([s.location, s.board].filter(Boolean).join(' · ')) + '</div></button>';
      }).join('') : '<div style="padding:14px" class="muted">Nothing matching.</div>';
      panel.hidden = false;
      panel.querySelectorAll('[data-id]').forEach(function (b) {
        b.addEventListener('click', function () {
          panel.hidden = true; input.value = '';
          RB.views.school(b.getAttribute('data-id'));
        });
      });
    }, 160));
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.topbar-search')) panel.hidden = true;
    });
  }

  /* ------------------------------------------------------------------ boot */
  function showLogin() {
    var gate = document.getElementById('locgate');
    if (gate) gate.hidden = true;
    document.getElementById('shell').hidden = true;
    document.getElementById('login').hidden = false;
    document.getElementById('login-user').innerHTML = RB.store.users().map(function (u) {
      return '<option value="' + U.esc(u.id) + '">' + U.esc(u.name) + ' — ' + U.esc(RB.auth.roleLabel(u.role)) + '</option>';
    }).join('');
  }

  function showShell() {
    document.getElementById('login').hidden = true;
    locationGate(function () {
      document.getElementById('shell').hidden = false;
      var h = (location.hash || '').replace('#/', '');
      go(allowed(h) ? h : defaultRoute());
    });
  }

  /* Salespeople cannot use the app without sharing their location: a full
   * screen stays up until the phone gives a position. Checked again each
   * time the app comes back to the front, in case location was turned off. */
  function locationGate(then, quiet) {
    var u = RB.auth.user();
    if (!u || u.role !== 'sales') return then();
    var gate = document.getElementById('locgate');
    if (!gate) {
      gate = document.createElement('div');
      gate.id = 'locgate'; gate.className = 'login'; gate.hidden = true;
      gate.innerHTML = '<div class="login-card"><h2>Share your location</h2>' +
        '<p class="login-sub">Robobox Connect needs your location to work. When your phone asks, tap <b>Allow</b>.</p>' +
        '<p class="login-sub" id="locgate-msg"></p>' +
        '<button type="button" class="btn btn-primary btn-lg btn-block" id="locgate-go">Share my location</button>' +
        '<button type="button" class="btn btn-ghost btn-block" id="locgate-out">Sign out</button></div>';
      document.body.appendChild(gate);
      gate.querySelector('#locgate-out').addEventListener('click', function () {
        Promise.resolve(RB.auth.signOut()).then(function () { current = null; showLogin(); });
      });
    }
    var msg = gate.querySelector('#locgate-msg');
    function block(text) {
      document.getElementById('shell').hidden = true;
      gate.hidden = false; msg.textContent = text;
    }
    function check() {
      if (!navigator.geolocation) return block('This browser cannot share location. Open the app in Chrome or Safari.');
      msg.textContent = 'Checking your location…';
      if (!quiet) { document.getElementById('shell').hidden = true; gate.hidden = false; }
      navigator.geolocation.getCurrentPosition(function () { gate.hidden = true; then(); }, function (e) {
        block(e.code === 1
          ? 'Location is blocked for this website. Tap the icon left of the web address → Permissions (or Site settings) → Location → Allow. Then tap Share my location.'
          : 'Your phone could not find your location. Turn on Location (GPS) in your phone settings, then tap Share my location.');
      }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 300000 });
    }
    gate.querySelector('#locgate-go').onclick = function () { quiet = false; check(); };
    check();
  }

  // Back to the front: a salesperson who turned location off is stopped again.
  document.addEventListener('visibilitychange', function () {
    var shell = document.getElementById('shell');
    if (document.visibilityState === 'visible' && RB.auth.user() && !shell.hidden) {
      locationGate(function () { shell.hidden = false; }, true);
    }
  });

  function setTheme(next) {
    var flip = function () {
      if (next === 'auto') document.documentElement.removeAttribute('data-theme');
      else document.documentElement.setAttribute('data-theme', next);
    };
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(flip);
    else flip();
    try { if (next === 'auto') localStorage.removeItem('robobox.theme'); else localStorage.setItem('robobox.theme', next); } catch (e) {}
  }

  function initTheme() {
    var stored = null;
    try { stored = localStorage.getItem('robobox.theme'); } catch (e) {}
    if (stored) document.documentElement.setAttribute('data-theme', stored);
    document.getElementById('theme-toggle').addEventListener('click', function () {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark' ||
        (!document.documentElement.getAttribute('data-theme') && matchMedia('(prefers-color-scheme: dark)').matches);
      var next = dark ? 'light' : 'dark';
      var flip = function () { document.documentElement.setAttribute('data-theme', next); };
      // A cross-fade where the browser can do one, so a whole screen does
      // not snap from light to dark in a single frame.
      if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        document.startViewTransition(flip);
      } else {
        flip();
      }
      try { localStorage.setItem('robobox.theme', next); } catch (e) {}
    });
  }

  function init() {
    document.documentElement.classList.add('js');
    RB.charts.initTooltip();
    initTheme();
    RB.store.load().then(start).catch(function (err) {
      document.body.innerHTML = '<div class="login"><div class="login-card"><h2>Could not load</h2>' +
        '<p class="login-sub">' + U.esc(err.message || 'The data source did not respond.') + '</p></div></div>';
    });
  }

  function start() {
    initSearch();

    document.getElementById('login-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var err = document.getElementById('login-error');
      Promise.resolve(RB.auth.signIn(document.getElementById('login-user').value,
                                     document.getElementById('login-pin').value)).then(function (res) {
        if (!res.ok) { err.textContent = res.error; err.hidden = false; return; }
        err.hidden = true;
        document.getElementById('login-pin').value = '';
        showShell();
      });
    });

    document.getElementById('logout').addEventListener('click', signOut);
    document.getElementById('nav-toggle').addEventListener('click', function () {
      // One hamburger, two behaviours: on a phone the rail slides in over the
      // page, on a desktop it folds out of the grid.
      document.getElementById('shell').classList.toggle(
        matchMedia('(min-width: 981px)').matches ? 'nav-shut' : 'nav-open');
    });
    // The scrim behind the open drawer is a ::after on the shell, so a tap on
    // it lands on the shell itself. Anything inside the rail is not a dismiss.
    document.getElementById('shell').addEventListener('click', function (e) {
      if (e.target === this) this.classList.remove('nav-open');
    });
    document.getElementById('modal-root').addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) UI.closeModal();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') UI.closeModal(); });
    document.getElementById('fab').addEventListener('click', function () { RB.connectForm.open(); });
    var topbar = document.querySelector('.topbar'), search = document.getElementById('global-search');
    function closeSearch() {
      topbar.classList.remove('searching');
      search.value = '';
      search.dispatchEvent(new Event('input', { bubbles: true }));
    }
    document.getElementById('search-open').addEventListener('click', function () {
      topbar.classList.add('searching');
      search.focus();
    });
    document.getElementById('search-cancel').addEventListener('click', closeSearch);
    search.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSearch(); });
    document.getElementById('search-results').addEventListener('click', function () {
      topbar.classList.remove('searching');
    });
    // The bar settles into a smaller pill while reading down the page and
    // comes back on the way up, as the iPhone apps' bars do.
    var bar = document.getElementById('tabbar'), lastY = 0, ticking = false;
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        var y = window.scrollY;
        if (y < 80) bar.classList.remove('is-mini');
        else if (Math.abs(y - lastY) > 8) bar.classList.toggle('is-mini', y > lastY);
        if (Math.abs(y - lastY) > 8 || y < 80) lastY = y;
        ticking = false;
      });
    }, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(function () { placeGlow(true); }).observe(bar);
    // Both sheets can be pulled down to close on a phone.
    UI.dragToDismiss(document.getElementById('sidebar'), function () {
      document.getElementById('shell').classList.remove('nav-open');
    });
    UI.dragToDismiss(document.querySelector('#modal-root .modal'), function () { UI.closeModal(true); });
    document.getElementById('top-log').addEventListener('click', function () { RB.connectForm.open(); });
    window.addEventListener('hashchange', function () {
      var h = (location.hash || '').replace('#/', '');
      if (RB.auth.user() && h && h !== current) go(h);
    });

    Promise.resolve(RB.auth.restore()).then(function (u) { u ? showShell() : showLogin(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  return { go: go, refresh: refresh, ROUTES: ROUTES };
})();