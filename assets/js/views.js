/* Robobox Connect - every screen. */
window.RB = window.RB || {};

RB.views = (function () {
  'use strict';

  var U = RB.util, M = RB.model, UI = RB.ui, C = RB.charts, V = RB.model.V;

  var F = RB.filters;

  /* Every data screen gets the same filter bar and the same export button.
   * `scope` returns the views the screen is about; the export always reflects
   * exactly what is on screen, filters included. */
  function toolbar(views, exportId) {
    var on = F.active().length;
    return '<div class="toolbar">' +
      '<details class="filter-drop"' + (on ? ' open' : '') + '>' +
        '<summary>Filters' + (on ? ' <span class="filter-count">' + on + '</span>' : '') + '</summary>' +
        F.bar(views) +
      '</details>' +
      '<button class="btn btn-sm" id="' + exportId + '">↓ Export Excel</button>' +
      (on ? '<span class="small muted">' + U.esc(F.describe()) + '</span>' : '') +
    '</div>';
  }

  function bindToolbar(host, exportId, redraw, buildSheets, filename) {
    F.bind(host, redraw);
    var b = host.querySelector('#' + exportId);
    if (b) b.addEventListener('click', function () {
      RB.excel.download(filename, buildSheets(), { filters: F.describe() });
    });
  }

  function me() { return RB.auth.user(); }
  function myKey() { return me().ownerKey; }
  function scopeKey() { 
  return (me().role === 'sales' || me().role === 'sales_head') ? myKey() : null; 
}

  /* ============================================================ MY DAY ==== */
  function myDay(host) {
    if (me().role === 'caller') return callerDay(host);
    var key = myKey();
    var sc = M.scorecard({ ownerKey: key, range: M.RANGES()['Today'] });
    var ts = M.tasks(me().id);
    var buckets = { Overdue: [], Today: [], Upcoming: [] };
    ts.forEach(function (t) { buckets[t.bucket].push(t); });
    var newLeads = ts.filter(function (t) { return t.leadId; }).length;

    // The day reads top to bottom: how it stands, then what to do next.
    // Business in Play and Won live on My performance, where they are earned.
    host.innerHTML =
      UI.head('Hello, ' + me().name, U.fmtDate(U.iso(U.today()))) +
      UI.strip([
        { label: 'overdue', value: U.count(buckets.Overdue.length), tone: buckets.Overdue.length ? 'bad' : '', onClick: 'overdue' },
        { label: 'due today', value: U.count(buckets.Today.length), onClick: 'today' },
        newLeads ? { label: newLeads === 1 ? 'new lead' : 'new leads', value: U.count(newLeads), tone: 'brand', onClick: 'leads' } : null,
        { label: sc.totalConnects === 1 ? 'connect today' : 'connects today', value: U.count(sc.totalConnects) }
      ]) +
      taskGroup('Today', buckets.Today, 8, 'Nothing due today.') +
      taskGroup('Overdue', buckets.Overdue, 5) +
      taskGroup('Coming up', buckets.Upcoming, 5, null, true);
    bindTasks(host);
    bindStats(host, { overdue: ['Overdue', buckets.Overdue], today: ['Due today', buckets.Today] }, true);
    var lb = host.querySelector('[data-stat="leads"]');
    if (lb) lb.addEventListener('click', function () { RB.app.go('leads'); });
    var all = host.querySelector('[data-all-tasks]');
    if (all) all.addEventListener('click', function () { RB.app.go('tasks'); });
  }

  /* A group of tasks: the first few, and the rest one tap away. */
  function taskGroup(title, tasks, show, empty, toTasks) {
    if (!tasks.length && !empty) return '';
    var head = '<div class="section-title">' + U.esc(title) + (tasks.length ? '<span class="st-sub">' + tasks.length + '</span>' : '') + '</div>';
    if (!tasks.length) return head + '<div class="empty">' + U.esc(empty) + '</div>';
    var rest = tasks.length - show;
    return head + '<div class="tasks">' + taskList(tasks.slice(0, show)) + '</div>' +
      (rest > 0
        ? (toTasks
            ? '<button type="button" class="more-link" data-all-tasks="1">See all ' + tasks.length + ' in Tasks</button>'
            : '<details class="more"><summary>Show ' + rest + ' more</summary><div class="tasks">' + taskList(tasks.slice(show)) + '</div></details>')
        : '');
  }

  /* One row per task: the school, what to do, when. Tapping the row logs the
   * connect; the small button beside it opens the school. */
  function taskList(tasks) {
    return tasks.map(function (t) {
      var parts = String(t.title || '').split(' — ');
      var what = parts.length > 1 ? parts[0] : '', where = parts.length > 1 ? parts.slice(1).join(' — ') : parts[0];
      var when = t.due ? U.fmtDate(t.due.slice(0, 10)) + (t.due.slice(11, 16) && t.due.slice(11, 16) !== '11:00' ? ', ' + t.due.slice(11, 16) : '') : 'No date';
      var hook = !t.leadId ? ' data-log-opp="' + U.esc(t.opportunityId) + '"'
        : t.lead.state === 'Callback' ? ' data-call-again="' + U.esc(t.leadId) + '"'
        : ' data-take-lead="' + U.esc(t.leadId) + '"';
      var verb = !t.leadId ? 'Log connect' : t.lead.state === 'Callback' ? 'Call again' : 'Take lead';
      return '<div class="task ' + (t.bucket === 'Overdue' ? 'overdue' : t.bucket === 'Today' ? 'today' : '') + '">' +
        '<button type="button" class="task-main"' + hook + ' aria-label="' + U.esc(verb + ': ' + where) + '">' +
          '<strong>' + U.esc(where) + '</strong>' +
          '<span class="task-meta"><span>' + U.esc(what || verb) + '</span><span>' + U.esc(when) + '</span>' +
            (t.value != null ? '<span>' + U.esc(U.money(t.value)) + '</span>' : '') + '</span>' +
        '</button>' +
        '<button type="button" class="task-school" data-open-school="' + U.esc(t.schoolId) + '" aria-label="Open ' + U.esc(where) + '">' +
          UI.icon('schools') + '</button>' +
        '</div>';
    }).join('');
  }

  function bindTasks(host) {
    host.querySelectorAll('[data-take-lead]').forEach(function (b) {
      b.addEventListener('click', function () { RB.connectForm.open({ takeLead: b.getAttribute('data-take-lead') }); });
    });
    host.querySelectorAll('[data-call-again]').forEach(function (b) {
      b.addEventListener('click', function () { RB.connectForm.open({ leadId: b.getAttribute('data-call-again') }); });
    });
    host.querySelectorAll('[data-log-opp]').forEach(function (b) {
      b.addEventListener('click', function () {
        RB.connectForm.open({ opportunityId: b.getAttribute('data-log-opp') });
      });
    });
    host.querySelectorAll('[data-open-school]').forEach(function (b) {
      b.addEventListener('click', function () { school(b.getAttribute('data-open-school')); });
    });
  }

  function bindStats(host, map, asTasks) {
    host.querySelectorAll('[data-stat]').forEach(function (b) {
      b.addEventListener('click', function () {
        var hit = map[b.getAttribute('data-stat')];
        if (!hit) return;
        if (asTasks) UI.drill(hit[0], hit[1].map(function (t) { return t.view; }).filter(Boolean));
        else UI.drill(hit[0], hit[1]);
      });
    });
  }

  /* ======================================================== OPERATIONS ==== */
  /* The operations head runs delivery, not sales: what has been won and has
   * to be set up, what is about to close so it can be planned for, and the
   * demos and meetings the team has this week (kits, people, travel). Read
   * only; every row opens its school. */
  function ops(host) {
    var vs = M.views();
    var won = U.sortBy(vs.filter(function (v) { return v.status === 'Won'; }),
      function (v) { return v.opp.closedAt || ''; }, 'desc');
    var soon = U.sortBy(vs.filter(function (v) {
      return v.status === 'Open' && (/closing|negotiation/i.test(v.stage || '') || (v.probability || 0) >= 70);
    }), function (v) { return v.expectedClosure || '9999'; }, 'asc');
    var today = U.iso(U.today()), week = U.addDays(today, 7);
    var visits = U.sortBy(vs.filter(function (v) {
      var d = v.nextActionAt ? v.nextActionAt.slice(0, 10) : null;
      return v.status === 'Open' && d && d >= today && d <= week && /demo|meeting|visit/i.test(v.nextAction || '');
    }), function (v) { return v.nextActionAt; }, 'asc');
    var byOffer = {};
    won.forEach(function (v) { var k = v.opp.offering || 'Not set'; byOffer[k] = (byOffer[k] || 0) + 1; });

    function row(v, when, extra) {
      return '<div class="task">' +
        '<button type="button" class="task-main" data-open-school="' + U.esc(v.opp.schoolId) + '">' +
          '<strong>' + U.esc(v.school ? v.school.name : 'Unknown school') + '</strong>' +
          '<span class="task-meta"><span>' + U.esc(v.opp.offering || 'Offering not set') + '</span>' +
            (v.school && v.school.students ? '<span>' + U.esc(U.count(v.school.students)) + ' students</span>' : '') +
            (v.school && v.school.region ? '<span>' + U.esc(v.school.region) + '</span>' : '') +
            (when ? '<span>' + U.esc(when) + '</span>' : '') + '</span>' +
        '</button>' +
        '<div class="att-row-side"><span class="att-row-val">' + U.esc(U.money(v.current)) + '</span>' +
          '<span class="att-row-owner">' + U.esc(extra || v.owner || '') + '</span></div>' +
      '</div>';
    }
    function list(title, sub, rows, render, empty) {
      return '<div class="section-title">' + U.esc(title) + '<span class="st-sub">' + U.esc(sub) + '</span></div>' +
        (rows.length ? '<div class="tasks">' + rows.slice(0, 12).map(render).join('') + '</div>' +
          (rows.length > 12 ? '<details class="more"><summary>Show ' + (rows.length - 12) + ' more</summary><div class="tasks">' +
            rows.slice(12).map(render).join('') + '</div></details>' : '')
          : '<div class="empty">' + U.esc(empty) + '</div>');
    }

    host.innerHTML = UI.head('Delivery', 'What has been won and has to be set up, and what is coming next.') +
      UI.strip([
        { label: won.length === 1 ? 'deal won, to deliver' : 'deals won, to deliver', value: U.count(won.length) },
        { label: 'won value', value: U.money(U.sum(won, function (v) { return v.current || 0; })) },
        { label: 'about to close', value: U.count(soon.length), tone: soon.length ? 'brand' : '' },
        { label: 'demos and meetings this week', value: U.count(visits.length) }
      ]) +
      (won.length ? '<div class="att-mix">' + Object.keys(byOffer).sort(function (a, b) { return byOffer[b] - byOffer[a]; }).map(function (k) {
        return '<span class="att-chip tone-grey">' + U.esc(k) + '<b>' + byOffer[k] + '</b></span>';
      }).join('') + '</div>' : '') +
      list('Won, to deliver', 'newest first', won, function (v) {
        return row(v, v.opp.closedAt ? 'Won ' + U.fmtDate(v.opp.closedAt.slice(0, 10)) : 'Won');
      }, 'Nothing won yet. Won deals land here, ready to set up.') +
      list('About to close', 'closing stage or 70% likely; plan ahead', soon, function (v) {
        var c = v.expectedClosure ? v.expectedClosure.slice(0, 10) : null;
        return row(v, (v.stage || '') + (c ? (c < today ? ', closing date ' + U.fmtDate(c) + ' has passed' : ', by ' + U.fmtDate(c)) : ''));
      }, 'Nothing is close to closing right now.') +
      list('This week', 'demos, meetings and visits the team has lined up', visits, function (v) {
        return row(v, (v.nextAction || '') + ', ' + U.fmtDate(v.nextActionAt.slice(0, 10)));
      }, 'No demos or meetings lined up for the next 7 days.');
    host.querySelectorAll('[data-open-school]').forEach(function (b) {
      b.addEventListener('click', function () { school(b.getAttribute('data-open-school')); });
    });
  }

  /* ============================================================ CALLER ==== */
  /* The Robobox Caller sees five things: her day (the schools to call back),
   * her connects, the sales team's calendar, her score, and Settings. */
  function callerDay(host) {
    var me = RB.auth.user(), today = U.iso(U.today());
    var b = { Overdue: [], Today: [], Upcoming: [] };
    M.tasks(me.id).forEach(function (t) { b[t.bucket].push(t); });
    var calls = RB.store.connects().filter(function (c) { return c.by === me.id && c.at && c.at.slice(0, 10) === today; });
    host.innerHTML = UI.head('Hello, ' + me.name, U.fmtDate(today) + ' · the schools to call back.') +
      UI.stats([
        UI.stat({ cls: 'stat-hero', label: 'Call back today', value: U.count(b.Today.length) }),
        UI.stat({ label: 'Overdue', value: U.count(b.Overdue.length), cls: b.Overdue.length ? 'stat-red' : '',
                  footBad: !!b.Overdue.length, foot: b.Overdue.length ? 'call these first' : 'all clear' }),
        UI.stat({ label: 'Calls today', value: U.count(calls.length) })
      ]) +
      (b.Overdue.length ? '<div class="section-title">Overdue</div>' + taskList(b.Overdue) : '') +
      '<div class="section-title">Today</div>' +
      (b.Today.length ? taskList(b.Today) : '<div class="empty">No call-backs today.</div>') +
      (b.Upcoming.length ? '<div class="section-title">Coming up</div>' + taskList(b.Upcoming) : '');
    bindTasks(host);
  }

  function myCalls(host) {
    var me = RB.auth.user(), today = U.iso(U.today()), weekAgo = U.addDays(today, -6);
    var mine = RB.store.connects().filter(function (c) { return c.by === me.id && c.at; });
    var todays = mine.filter(function (c) { return c.at.slice(0, 10) === today; });
    var week = mine.filter(function (c) { var d = c.at.slice(0, 10); return d < today && d >= weekAgo; });
    host.innerHTML = UI.head('Connects', 'Calls to new schools. Existing schools are the sales team\'s.') +
      '<div class="row wrap" style="margin-bottom:18px"><button class="btn btn-primary btn-lg" id="log-call">' +
        UI.icon('plus') + 'Log a call</button></div>' +
      '<div class="section-title">Today · ' + todays.length + '</div>' +
      (activity(todays, true) || '<div class="empty">No calls logged yet today.</div>') +
      (week.length ? '<div class="section-title">Earlier this week · ' + week.length + '</div>' + activity(week, true) : '');
    host.querySelector('#log-call').addEventListener('click', function () { RB.connectForm.open(); });
    bindTasks(host);
  }

  /* The diary of the people her leads go to, so a meeting is booked into a
   * free slot. Times and what is booked; not the deals behind them. */
  var teamWho = '', teamDay = null, teamMonth = null;

  function teamCalendar(host) {
    var today = U.iso(U.today()), day = teamDay || today, month = teamMonth || day.slice(0, 7);
    var people = [];
    Object.keys(M.LEAD_ROUTE).forEach(function (r) {
      M.leadOwners(r).forEach(function (u) { if (people.indexOf(u) === -1) people.push(u); });
    });
    var shown = teamWho ? people.filter(function (u) { return u.id === teamWho; }) : people;
    var byDay = {};
    shown.forEach(function (u) {
      M.tasks(u.id).forEach(function (t) {
        if (!t.due) return;
        var k = t.due.slice(0, 10);
        (byDay[k] = byDay[k] || []).push({ u: u, t: t });
      });
    });
    var items = U.sortBy(byDay[day] || [], function (x) { return x.t.due; }, 'asc');
    host.innerHTML = UI.head('Sales calendar', 'What the sales team has booked, so you can fix meetings in a free slot.') +
      '<div class="tabs">' + [{ id: '', name: 'Everyone' }].concat(people).map(function (u) {
        return '<button type="button" data-who="' + U.esc(u.id) + '" aria-pressed="' + (teamWho === u.id) + '">' + U.esc(u.name) + '</button>';
      }).join('') + '</div>' +
      '<div class="grid grid-2">' +
        UI.card('Month', 'The number on a day is how much is booked',
          UI.monthGrid({ month: month, selected: day, get: function (iso) {
            var n = (byDay[iso] || []).length;
            return { n: n, title: n ? n + ' booked' : 'free' };
          } })) +
        UI.card(U.fmtDate(day) + (day === today ? ' · today' : ''), items.length ? items.length + ' booked' : 'Nothing booked',
          items.length ? items.map(function (x) {
            return '<div class="task"><div class="task-main"><strong>' + U.esc(x.t.due.slice(11, 16)) + ' · ' + U.esc(x.u.name) + '</strong>' +
              '<small>' + U.esc(x.t.leadId ? (x.t.lead.last.nextAction || 'Meeting') + ' (new lead)' : String(x.t.title).split(' — ')[0]) + '</small></div></div>';
          }).join('') : '<div class="cal-empty">Everyone shown is free this day.</div>') +
      '</div>';
    host.querySelectorAll('[data-who]').forEach(function (b) {
      b.addEventListener('click', function () { teamWho = b.getAttribute('data-who'); teamCalendar(host); });
    });
    UI.bindMonthGrid(host,
      function (d) { teamDay = d; teamMonth = d.slice(0, 7); teamCalendar(host); },
      function (n) { teamMonth = U.shiftMonth(month, n); teamCalendar(host); });
  }

  var callRange = 'This month';
  function callerScore(host) {
    host.innerHTML = UI.head('My score', 'What your calls turned into.') + callerCard(RB.auth.user().id, callRange, true);
    bindRange(host, function (r) { callRange = r; callerScore(host); });
  }

  /* One caller's numbers for a period. Her own page shows the conversions
   * only; the CEO's Sales tab shows the full picture. */
  function callerCard(userId, rangeKey, conversionsOnly) {
    var s = M.callerScore(userId, M.RANGES()[rangeKey]);
    var pct = function (a, b) { return b ? Math.round(a / b * 100) + '% of ' : ''; };
    var stat = function (label, value, foot, cls) {
      return UI.stat({ small: true, label: label, value: value, foot: foot, cls: cls || '' });
    };
    var conv = [
      stat('Meetings fixed', U.count(s.meetings), pct(s.meetings, s.calls) + U.count(s.calls) + ' calls', 'stat-hero'),
      stat('Sent to sales', U.count(s.sent), 'leads handed over'),
      stat('Taken by sales', U.count(s.taken), pct(s.taken, s.sent) + 'leads sent'),
      stat('Won', U.count(s.won), pct(s.won, s.taken) + 'leads taken', 'stat-brand')
    ];
    return rangeBar(rangeKey) + UI.stats(conversionsOnly ? conv : [
      stat('Calls', U.count(s.calls), U.count(s.schools) + ' schools', 'stat-hero')
    ].concat(conv.slice(0, 3)).concat([
      stat('Won', U.count(s.won), ''),
      stat('Call back', U.count(s.callbacks), 'to confirm in a few days'),
      stat('Rejected', U.count(s.rejected), '')
    ]).concat(RB.auth.can('money') ? [stat('Business in Play', U.money(s.pipeline), 'from these schools')] : []));
  }

  /* ============================================================ LEADS ==== */
  /* Where the caller's leads land. A salesperson sees the ones routed to
   * them; the head of sales, the CEO and the caller see all of them. */
  var leadTab = 'With sales';

  function leads(host) {
    var me = RB.auth.user();
    var all = M.leads();
    // The sales team sees only the leads sent to them; the CEO sees them all.
    var everyone = RB.auth.can('ceoDashboard');
    var mine = all.filter(function (l) {
      return l.state === 'With sales' && l.owners.some(function (u) { return u.id === me.id; });
    });
    var tabs = ['With sales', 'Callback', 'Rejected'];
    var rows = everyone ? all.filter(function (l) { return l.state === leadTab; }) : mine;
    rows = U.sortBy(rows, function (l) { return l.due || l.last.at || ''; }, 'asc');

    host.innerHTML = UI.head('Leads', everyone
      ? 'New schools from the Robobox Caller, and where each one stands.'
      : 'New schools the Robobox Caller has set up for you. Take one to make it your deal.') +
      (everyone ? '<div class="tabs">' + tabs.map(function (k) {
        var n = all.filter(function (l) { return l.state === k; }).length;
        return '<button type="button" data-lead-tab="' + k + '" aria-pressed="' + (k === leadTab) + '">' + U.esc(k) + ' · ' + n + '</button>';
      }).join('') + '</div>' : '') +
      (rows.length ? rows.map(function (l) { return leadRow(l, me); }).join('')
        : '<div class="empty">' + (everyone ? 'Nothing here.' : 'No new leads for you right now.') + '</div>');
    host.querySelectorAll('[data-lead-tab]').forEach(function (b) {
      b.addEventListener('click', function () { leadTab = b.getAttribute('data-lead-tab'); leads(host); });
    });
    bindTasks(host);
  }

  function leadRow(l, me) {
    var c = l.contact, others = l.owners.filter(function (u) { return u.id !== me.id; });
    var mineToTake = l.state === 'With sales' && l.owners.some(function (u) { return u.id === me.id; });
    var when = l.due ? U.fmtDate(l.due.slice(0, 10)) + ' ' + l.due.slice(11, 16) : null;
    return '<div class="task' + (l.due && l.due.slice(0, 10) < U.iso(U.today()) ? ' overdue' : '') + '"><div class="task-main">' +
      '<strong>' + U.esc(l.school.name || '') + '</strong>' +
      '<small>' + U.esc([l.school.region, l.last.response,
        when ? (l.last.nextAction || 'Next') + ' ' + when : null].filter(Boolean).join(' · ')) + '</small>' +
      '<small>' + (c ? U.esc(c.name) + (c.phone ? ' · <a href="tel:' + U.esc(c.phone) + '">' + U.esc(c.phone) + '</a>' : '') + ' · ' : '') +
        'called by ' + U.esc(l.caller ? l.caller.name : '—') + (l.last.at ? ' on ' + U.esc(U.fmtDate(l.last.at.slice(0, 10))) : '') +
        (l.state === 'With sales' ? ' · ' + (mineToTake
          ? (others.length ? 'also with ' + U.esc(others.map(function (u) { return u.name; }).join(', ')) : 'yours')
          : 'with ' + U.esc(l.owners.map(function (u) { return u.name; }).join(' / ') || 'nobody yet')) : '') + '</small>' +
      (M.userNotes(l.last) ? '<small class="muted">' + U.esc(M.userNotes(l.last)) + '</small>' : '') +
      '</div><div class="task-right">' +
      '<button class="btn btn-sm" data-open-school="' + U.esc(l.school.id) + '">School</button>' +
      (mineToTake ? '<button class="btn btn-dark btn-sm" data-take-lead="' + U.esc(l.lead.id) + '">Take lead</button>' : '') +
      (me.role === 'caller' && l.state !== 'With sales' ? '<button class="btn btn-dark btn-sm" data-call-again="' + U.esc(l.lead.id) + '">Call again</button>' : '') +
      '</div></div>';
  }

  /* ============================================================= TASKS ==== */
  function myTasks(host) {
    var ts = M.tasks(me().id);
    var b = { Overdue: [], Today: [], Upcoming: [] };
    ts.forEach(function (t) { b[t.bucket].push(t); });
    // "Completed" is not stored: an opportunity that closed, or whose latest
    // Connect superseded the task, simply stops appearing above.
    var closed = M.views().filter(function (v) {
      return v.owner === myKey() && v.status !== 'Open';
    });

    host.innerHTML = UI.head('My tasks', 'Log the next connect to finish a task.') +
      UI.strip([
        { label: 'overdue', value: U.count(b.Overdue.length), tone: b.Overdue.length ? 'bad' : '' },
        { label: 'today', value: U.count(b.Today.length) },
        { label: 'coming up', value: U.count(b.Upcoming.length) }
      ]) +
      taskGroup('Overdue', b.Overdue, 10, 'Nothing overdue.') +
      taskGroup('Today', b.Today, 10, 'Nothing due today.') +
      taskGroup('Coming up', b.Upcoming, 10, 'Nothing coming up.') +
      (closed.length
        ? '<details class="more more-block"><summary>Closed deals <span class="st-sub">' + closed.length + '</span></summary><div class="tasks">' +
          closed.slice(0, 12).map(function (v) {
            return '<div class="task"><div class="task-main is-static"><strong>' + U.esc(v.school.name) + '</strong>' +
              '<span class="task-meta"><span>' + U.esc(v.opp.offering || '') + '</span><span>' + U.esc(U.money(v.current)) + '</span>' +
              (v.opp.lossReason ? '<span>' + U.esc(v.opp.lossReason) + '</span>' : '') + '</span></div>' +
              '<div class="task-right">' + UI.stageTag(v) + '</div></div>';
          }).join('') + '</div></details>'
        : '');
    bindTasks(host);
  }

  /* ========================================================== CALENDAR ==== */
  /* A month, not a scroll of 21 days. Ahead of today the badge on a day is how
   * many next actions fall on it; on a past day it is how many connects you
   * logged, and picking the day lists them. */
  var calMonth = null, calDay = null;

  function myCalendar(host) {
    var today = U.iso(U.today());
    var month = calMonth || today.slice(0, 7);
    var day = calDay || today;
    var byDay = {}, logged = {};
    M.tasks(me().id).forEach(function (t) {
      if (!t.due) return;
      var d = t.due.slice(0, 10);
      (byDay[d] = byDay[d] || []).push(t);
    });
    RB.store.connects().forEach(function (c) {
      if (c.by !== me().id || !c.at) return;
      var d = c.at.slice(0, 10);
      (logged[d] = logged[d] || []).push(c);
    });
    var items = byDay[day] || [];
    var done = U.sortBy(logged[day] || [], function (c) { return c.at; }, 'asc');
    var past = day < today;

    host.innerHTML = UI.head('My calendar', 'Built from your Connects. Nothing to add by hand.') +
      '<div class="grid grid-2">' +
        UI.card('Month', 'Past days: connects you logged. Today on: next steps due.',
          UI.monthGrid({ month: month, selected: day,
            get: function (iso) {
              if (iso < today) {
                var k = (logged[iso] || []).length;
                return { n: k, title: k ? k + ' connect' + (k === 1 ? '' : 's') + ' logged' : '' };
              }
              var n = (byDay[iso] || []).length;
              return { n: n, title: n ? n + ' next step' + (n === 1 ? '' : 's') : '' };
            } })) +
        UI.card(U.fmtDate(day) + (day === today ? ' · today' : ''),
          (day <= today ? done.length + ' connect' + (done.length === 1 ? '' : 's') + ' logged · ' : '') +
            items.length + ' next step' + (items.length === 1 ? '' : 's') + (past ? ' still open' : ''),
          activity(done, true) +
          (items.length ? (done.length ? '<div class="section-title">Next steps</div>' : '') + taskList(items) : '') +
          (!done.length && !items.length
            ? '<div class="cal-empty">' + (past ? 'Nothing logged on this day.' : 'Nothing due on this day.') + '</div>' : '')) +
      '</div>';
    UI.bindMonthGrid(host,
      function (d) { calDay = d; calMonth = d.slice(0, 7); myCalendar(host); },
      function (n) { calMonth = U.shiftMonth(month, n); myCalendar(host); });
    bindTasks(host);
  }

  /* ======================================================= MY PERFORMANCE ==== */
  /* Four numbers, each against the target the CEO set, then the five next
   * steps that matter most. Nothing else — a rep does not need a funnel. */
  var scoreRange = 'This month';

  function myScorecard(host) {
    var key = myKey();
    var range = M.RANGES()[scoreRange];
    var rows = M.performanceOf(key, range, F.apply);
    var steps = M.topSteps(me().id, 5);
    var noTarget = rows.every(function (r) { return !r.target; });

    host.innerHTML = UI.head('My Performance',
      'What you did ' + scoreRange.toLowerCase() + ', against target.') +
      '<div class="toolbar">' + rangeBar(scoreRange) +
        '<button class="btn btn-sm" id="x-me">↓ Export Excel</button></div>' +

      '<div class="kpis kpis-4">' + rows.map(function (r) {
        var val = r.money ? U.money(r.actual) : U.count(r.actual);
        var tone = r.pct == null ? '' : r.pct >= 100 ? '' : r.pct < 50 ? 'is-risk' : 'is-warn';
        if (r.key === 'businessWon') tone += ' kpi-dark';
        return '<div class="kpi ' + tone + '">' +
          '<span class="kpi-label">' + U.esc(r.label) + '</span>' +
          '<span class="kpi-value">' + U.esc(val) + '</span>' +
          (r.target
            ? '<span class="kpi-foot">of ' + U.esc(r.money ? U.money(r.target) : U.count(r.target)) +
              ' target · ' + Math.round(r.pct) + '%</span>' +
              '<span class="meter"><span style="width:' + Math.min(100, r.pct) + '%"></span></span>'
            : '<span class="kpi-foot">no target set</span>') +
        '</div>';
      }).join('') + '</div>' +

      (noTarget
        ? '<p class="small muted">Targets are set once by the CEO in Settings and apply to everyone.</p>'
        : '') +

      targetTable(key) +

      '<div class="section-title">My Actions<span class="st-sub">the 5 that matter most</span></div>' +
      (steps.length ? taskList(steps) : '<div class="empty">Nothing outstanding.</div>');
    bindRange(host, function (r) { scoreRange = r; myScorecard(host); });
    host.querySelectorAll('[data-year]').forEach(function (b) {
      b.addEventListener('click', function () { targetYear = b.getAttribute('data-year'); myScorecard(host); });
    });
    // Everyone can take their own book away as a workbook, not just the CEO.
    host.querySelector('#x-me').addEventListener('click', function () {
      var mine = M.views().filter(function (v) { return v.owner === key; });
      RB.excel.download('robobox-' + me().name.toLowerCase(), RB.excel.workbook(mine),
                        { title: me().name, filters: F.describe() });
    });
    bindTasks(host);
  }

  /* The year's plan, product by product, against what has actually been won.
   * Counts first because that is how the plan is written - "six Innovation
   * Stem Labs" - with the rupee value beside it. */
  var targetYear = null;   // set on first render, then whatever is picked

  function yearBar(current) {
    return '<div class="seg">' + M.V.salesYear.map(function (y) {
      return '<button type="button" data-year="' + U.esc(y) + '" aria-pressed="' +
        (y === current) + '">' + U.esc(y) + '</button>';
    }).join('') + '</div>';
  }

  function targetTable(ownerKey) {
    if (!targetYear) targetYear = M.currentSalesYear();
    var t = M.productTargets(ownerKey, F.apply, targetYear);
    var noYear = M.unattributed(F.apply).filter(function (v) { return v.owner === ownerKey; });
    if (!t.inPlan) {
      return '<div class="section-title">My targets</div>' +
        '<div class="empty">No target set for ' + U.esc(ownerKey) + ' in this year\'s plan.</div>';
    }
    return '<div class="section-title">My targets' +
        '<span class="st-sub">the plan for ' + U.esc(targetYear) + ', against deals won</span></div>' +
      '<div class="filters">' + yearBar(targetYear) + '</div>' +
      (noYear.length
        ? '<p class="small muted">' + U.count(noYear.length) + ' won deal' +
          (noYear.length === 1 ? '' : 's') + ' with no sales year set — not counted in any year.</p>'
        : '') +
      '<div class="table-wrap"><table class="data"><thead><tr>' +
        '<th>Product</th><th class="num">Target</th><th class="num">Won</th>' +
        '<th class="num">Target value</th><th class="num">Won value</th>' +
        '<th class="num">Achieved</th></tr></thead><tbody>' +
      t.rows.map(function (r) { return targetRow(r); }).join('') +
      '</tbody><tfoot><tr>' +
        '<td class="strong">Total</td>' +
        '<td class="num strong">' + U.count(t.targetCount) + '</td>' +
        '<td class="num strong">' + U.count(t.wonCount) + '</td>' +
        '<td class="num strong">' + U.money(t.targetValue) + '</td>' +
        '<td class="num strong">' + U.money(t.wonValue) + '</td>' +
        '<td class="num strong">' + pctCell(t.pct) + '</td>' +
      '</tr></tfoot></table></div>';
  }

  /* One product line. A one-time sale is marked, because its target is a
   * flat price rather than anything per student. */
  function targetRow(r) {
    return '<tr><td>' + U.esc(r.label) +
        (r.oneTime ? ' <span class="tag">one-time</span>' : '') +
        (r.other ? ' <span class="tag">not in the plan</span>' : '') + '</td>' +
      '<td class="num">' + (r.targetCount ? U.count(r.targetCount) : '<span class="muted">—</span>') + '</td>' +
      '<td class="num">' + (r.wonCount ? U.count(r.wonCount) : '<span class="muted">—</span>') + '</td>' +
      '<td class="num">' + (r.targetValue ? U.money(r.targetValue) : '<span class="muted">—</span>') + '</td>' +
      '<td class="num">' + (r.wonValue ? U.money(r.wonValue) : '<span class="muted">—</span>') + '</td>' +
      '<td class="num">' + pctCell(r.pct) + '</td></tr>';
  }

  /* Colour means the same thing here as on the KPI tiles: on track, behind,
   * well behind. Nothing to show where there is no target to be behind. */
  function pctCell(pct) {
    if (pct == null) return '<span class="muted">—</span>';
    var cls = pct >= 100 ? '' : pct < 50 ? 'tag-red' : 'tag-warm';
    return '<span class="tag ' + cls + '">' + Math.round(pct) + '%</span>';
  }

  function rangeBar(current) {
    return '<div class="filters"><div class="seg">' +
      Object.keys(M.RANGES()).map(function (k) {
        return '<button type="button" data-range="' + U.esc(k) + '" aria-pressed="' + (k === current) + '">' +
          U.esc(k) + '</button>';
      }).join('') + '</div></div>';
  }

  function bindRange(host, fn) {
    host.querySelectorAll('[data-range]').forEach(function (b) {
      b.addEventListener('click', function () { fn(b.getAttribute('data-range')); });
    });
  }

  /* ======================================================== MY SCHOOLS ==== */
  function mySchools(host) {
    var key = scopeKey();
    var all = M.views().filter(function (v) { return !key || v.owner === key; });
    var vs = F.apply(all);

    host.innerHTML = UI.head(key ? 'My schools' : 'All schools',
      U.count(vs.length) + ' of ' + U.count(all.length) + ' opportunities. Click a row for the full history.') +
      toolbar(all, 'x1') + '<div id="t"></div>';
    bindToolbar(host, 'x1', function () { mySchools(host); },
      function () { return RB.excel.workbook(vs); }, 'robobox-schools');
    UI.table(host.querySelector('#t'), {
      rows: vs, rowId: function (v) { return v.opp.schoolId; }, sortKey: 'value', pageSize: 25,
      columns: UI.oppColumns(key ? { hide: ['owner'] } : {}),
      onRowClick: school, empty: 'Nothing matches these filters.'
    });
  }

  /* ======================================================= SCHOOL VIEW ==== */
  /* The institutional memory: profile, contacts, opportunities, and every
   * Connect ever logged, newest first. */
  function school(schoolId) {
    var s = RB.store.schoolById(schoolId);
    if (!s) return;
    var opps = RB.store.opportunitiesFor(schoolId).map(M.view);
    var cs = RB.store.connectsForSchool(schoolId);
    var contacts = RB.store.contactsFor(schoolId);

    var body =
      '<div class="row wrap" style="margin-bottom:16px">' +
        '<span class="tag tag-dark">' + U.esc(s.region || '—') + '</span>' +
        (s.board ? '<span class="tag">' + U.esc(s.board) + '</span>' : '') +
        (s.students ? '<span class="tag">' + U.count(s.students) + ' students</span>' : '') +
        (s.competitor && s.competitor !== 'None' ? '<span class="tag tag-red">' + U.esc(s.competitor) + '</span>' : '') +
        '<button class="btn btn-primary btn-sm" style="margin-left:auto" id="sv-log">+ Log Connect</button>' +
      '</div>' +

      '<div class="grid grid-2">' +
      '<div><div class="section-title" style="margin-top:0">Profile</div><dl class="kv">' +
        kv('Location', [s.location, s.cluster].filter(Boolean).join(' · ') || '—') +
        kv('Board', s.board || '—') +
        kv('Students', s.students ? U.count(s.students) : '—') +
        kv('Existing lab', s.existingLab || '—') +
        kv('Competitor', s.competitor || 'None') +
        kv('Lead source', s.leadSource || '—') +
        kv('Owner', s.ownerKey || 'Unassigned') +
      '</dl></div>' +
      '<div><div class="section-title" style="margin-top:0">Contacts</div>' +
        (contacts.length ? contacts.map(function (c) {
          return '<div style="padding:8px 0;border-bottom:1px solid var(--line)">' +
            '<strong>' + U.esc(c.name) + '</strong> <span class="tag">' + U.esc(c.role || '—') + '</span>' +
            (c.phone || c.email ? '<div class="small muted">' + U.esc([c.phone, c.email].filter(Boolean).join(' · ')) + '</div>' : '') +
            '</div>';
        }).join('') : '<div class="empty">No contacts recorded.</div>') +
      '</div></div>' +

      '<div class="section-title">Opportunities</div>' +
      (opps.length ? opps.map(function (v) {
        return '<div class="task"><div class="task-main">' +
          '<strong>' + U.esc(v.opp.offering || 'Opportunity') +
          (v.opp.variant ? ' · ' + U.esc(v.opp.variant) : '') + '</strong>' +
          '<small>' + U.esc('Potential ' + U.money(v.initialPotential) +
            (v.quoted != null ? ' → quoted ' + U.money(v.quoted) : '') +
            (v.negotiated != null ? ' → negotiated ' + U.money(v.negotiated) : '') +
            (v.closed != null ? ' → closed ' + U.money(v.closed) : '')) + '</small></div>' +
          '<div class="task-right">' + UI.stageTag(v) +
          '<strong class="tnum">' + U.esc(U.money(v.current)) + '</strong>' +
          (v.status === 'Open' ? '<button class="btn btn-primary btn-sm" data-log-opp="' + U.esc(v.opp.id) + '">Connect</button>' : '') +
          '</div></div>';
      }).join('') : '<div class="empty">No opportunities yet.</div>') +

      '<div class="section-title">Connect timeline · ' + cs.length + '</div>' +
      (cs.length ? '<ul class="timeline">' + cs.map(function (c) { return connectItem(c); }).join('') + '</ul>' : '<div class="empty">No connects logged yet.</div>');

    UI.modal(s.name, body, {
      wide: true,
      onMount: function (h) {
        h.querySelector('#sv-log').addEventListener('click', function () {
          RB.connectForm.open({ schoolId: schoolId, kind: 'Reconnect' });
        });
        h.querySelectorAll('[data-log-opp]').forEach(function (b) {
          b.addEventListener('click', function () {
            RB.connectForm.open({ opportunityId: b.getAttribute('data-log-opp') });
          });
        });
      }
    });
  }

  /* One connect as a row of a school's timeline. */
  function connectItem(c) {
    var opp = RB.store.opportunityById(c.opportunityId);
    var contact = c.contactId ? RB.store.contactById(c.contactId) : null;
    var cls = c.kind === 'New' ? 'brand' : /Not Interested|Lost|No Response/.test(c.response || '') ? 'red' : '';
    return '<li class="' + cls + '"><div class="tl-head">' +
      '<strong>' + U.esc(c.mode || 'Connect') + '</strong>' +
      '<span class="tag">' + U.esc(c.response || '—') + '</span>' +
      (contact ? '<span class="small sec">' + U.esc(contact.name) + '</span>' : '') +
      '<span class="tl-date">' + U.esc(c.at ? U.fmtDate(c.at.slice(0, 10)) : (c.dateRaw || 'undated')) +
      ' · ' + U.esc(userName(c.by)) + '</span></div>' +
      (opp ? '<div class="small muted">' + U.esc(opp.offering || 'Opportunity') + '</div>' : '') +
      (c.commercial && (c.commercial.quoted != null || c.commercial.negotiated != null)
        ? '<div class="small"><strong>' +
          (c.commercial.quoted != null ? 'Quoted ' + U.money(c.commercial.quoted) : '') +
          (c.commercial.negotiated != null ? ' Negotiated ' + U.money(c.commercial.negotiated) : '') +
          '</strong></div>' : '') +
      (c.blocker && c.blocker !== 'None'
        ? '<div class="small"><span class="tag tag-red">' + U.esc(c.blocker) + '</span> ' +
          U.esc(c.blockerDetail || '') + '</div>' : '') +
      (M.userNotes(c) ? '<div class="tl-body">' + U.esc(M.userNotes(c)) + '</div>' : '') +
      (c.nextAction ? '<div class="small muted" style="margin-top:5px">Next: ' + U.esc(c.nextAction) +
        (c.nextActionAt ? ' · ' + U.esc(U.fmtDate(c.nextActionAt.slice(0, 10))) : '') + '</div>' : '') +
      '</li>';
  }

  /* A day's connects: the school, the kind of connect and who made it (left
   * out on your own calendar), each with a Next steps toggle - what was
   * agreed on it, and where the deal stands now. <details> does the opening
   * and closing; bindTasks wires the buttons. */
  function activity(cs, mine) {
    if (!cs.length) return '';
    return '<ul class="act">' + U.sortBy(cs, function (c) { return c.at || ''; }, 'asc').map(function (c) {
      var sc = RB.store.schoolById(c.schoolId);
      var o = c.opportunityId && RB.store.opportunityById(c.opportunityId);
      var v = o ? M.view(o) : null;
      var owner = c.nextActionOwner && RB.store.users().filter(function (u) { return u.ownerKey === c.nextActionOwner; })[0];
      var agreed = c.nextAction && c.nextAction !== 'No Further Action'
        ? c.nextAction + (c.nextActionAt ? ' by ' + U.fmtDate(c.nextActionAt.slice(0, 10)) : ', no date set') +
          (owner ? ' · ' + owner.name : '')
        : 'No next step was set.';
      var later = v && v.last && v.last.id !== c.id;
      var now = !v ? null : v.status !== 'Open' ? 'Closed as ' + v.status
        : v.stage + ' · ' + (v.nextAction ? 'next: ' + v.nextAction +
            (v.nextActionAt ? ' by ' + U.fmtDate(v.nextActionAt.slice(0, 10)) : '') : 'no next step');
      return '<li><div class="act-head">' + U.esc(sc ? sc.name : 'School not found') + '</div>' +
        '<div class="act-meta"><span class="tag">' + U.esc(c.mode || 'Connect') + '</span> ' + U.esc([
          mine ? null : userName(c.by),
          // Imported rows carry a placeholder clock time, not a real one.
          c.origin !== 'import' && c.at ? c.at.slice(11, 16) : null].filter(Boolean).join(' · ')) + '</div>' +
        placeLine(M.placeCheck(c)) +
        '<details><summary class="btn btn-sm">Next steps</summary><div class="act-next">' +
          '<div><span class="muted">Agreed: </span>' + U.esc(agreed) + '</div>' +
          (now ? '<div><span class="muted">' + (later ? 'Since then: ' : 'Now: ') + '</span>' + U.esc(now) + '</div>' : '') +
          '<div class="row wrap">' +
            (sc ? '<button class="btn btn-sm" data-open-school="' + U.esc(sc.id) + '">School</button>' : '') +
            (v && v.status === 'Open' ? '<button class="btn btn-dark btn-sm" data-log-opp="' + U.esc(o.id) + '">Log next connect</button>' : '') +
          '</div></div></details></li>';
    }).join('') + '</ul>';
  }

  /* Where the connect was saved from: a tag, the reason when one was asked
   * for, and a link to the spot on a map. */
  function placeLine(p) {
    if (!p) return '';
    return '<div class="act-place"><span class="tag' + (p.bad ? ' tag-red' : '') + '">' + U.esc(p.label) + '</span>' +
      (p.reason ? ' <span class="small">' + U.esc(p.reason) + '</span>' : '') +
      (p.map ? ' <a class="small" href="' + U.esc(p.map) + '" target="_blank" rel="noopener">Map</a>' : '') + '</div>';
  }

  function kv(k, v) { return '<dt>' + U.esc(k) + '</dt><dd>' + U.esc(v) + '</dd>'; }
  function userName(id) { var u = RB.store.userById(id); return u ? u.name : (id || '—'); }

  return {
    ops: ops, myDay: myDay, myTasks: myTasks, myCalendar: myCalendar, myScorecard: myScorecard,
    mySchools: mySchools, school: school, activity: activity, bindActivity: bindTasks,
    myCalls: myCalls, leads: leads, callerCard: callerCard, teamCalendar: teamCalendar, callerScore: callerScore
  };
})();
