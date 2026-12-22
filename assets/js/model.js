/* Robobox Connect - vocabulary and every derived number.
 *
 * The whole model is: a School has Opportunities; an Opportunity has Connects.
 * Nothing else is stored. Stage, last contact, current value, tasks and the
 * calendar are all computed from Connect history, so they can never drift from
 * what actually happened and a salesperson never maintains them by hand.
 */
window.RB = window.RB || {};

RB.model = (function () {
  'use strict';

  var U = RB.util;

  /* ======================================================== vocabulary ==== */
  /* Every list here is a dropdown in the UI. Free text exists only for school
   * name, contact name, blocker detail and notes. */

  /* The financial year a sale is booked into. A bagless activity or a
   * workshop lands almost at once; a lab installed next session belongs to the
   * year after. The salesperson says which, because only they know. */
  function salesYears(n) {
    var now = U.today();
    // India's year runs April to March, so Jan-Mar still belongs to the year
    // that opened last April.
    var start = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    var out = [];
    for (var i = 0; i < (n || 3); i++) {
      var y = start + i;
      out.push(String(y).slice(2) + '-' + String(y + 1).slice(2));
    }
    return out;
  }
  function currentSalesYear() { return salesYears(1)[0]; }

  var V = {
    connectKind: ['New Connect', 'Reconnect'],

    salesYear: salesYears(3),

    board: ['CBSE', 'ICSE', 'SSC', 'CBSE-ICSE', 'Cambridge International', 'IB', 'CISCE', 'NIOS'],

    /* Sales regions, per the Connect flow. */
    region: ['Central', 'KDMC', 'Navi Mumbai', 'Western', 'Pune'],

    /* "Does a STEM lab already exist?" — the branch at the top of a new lead. */
    stemLab: ['Yes', 'No'],
    labType: ['STEM Lab', 'Robotics Lab', 'Composite Lab', 'Tinkering / ATL', 'Computer Lab', 'Other'],
    existingLab: ['None', 'Robobox', 'Competitor', 'Internal School Program', "Don't Know"],

    competitor: ['None', 'Aerobay', 'Eduvate', 'STEMROBO', 'RCOM', 'OLL', 'NEXT', 'iRobo', 'Other'],

    leadSource: ['Cold', 'Eldrocks', '91 Media', 'BNI', 'Referral', 'Existing Relationship',
      'Internal', 'Event / Exhibition', 'Other'],

    /* Opportunity type. offering / coreOfferings / offeringLabel /
     * offeringDetail are filled from CATALOGUE further down, so the picker
     * offers exactly what the price list holds. */

    baglessActivity: ['Hydroponics', 'Planetarium', 'Bank in School', 'Pottery',
      'Animal Bonding', 'Industry 4.0'],

    workshopType: ['One-day Robotics', 'Multi-day Bootcamp', 'Competition Prep',
      'Teacher Training', 'Exhibition / Demo Day', 'Other'],

    contactRole: ['Trustee / Owner', 'CEO / Director', 'Principal', 'Vice Principal',
      'Academic Head', 'School Coordinator', 'STEM / Robotics Coordinator',
      'Teacher', 'Admin', 'Purchase / Procurement', 'Other'],

    /* One mode list and one response list — the flow uses the same set on both
     * sides, so there is nothing to keep in step. */
    connectMode: ['Call', 'Meeting', 'School Visit', 'Demo', 'WhatsApp', 'Email', 'Other'],

    response: ['Interested', 'Rejected', 'Meeting Fixed', 'To confirm in a few days',
      'Negotiation', 'Proposal Requested', 'Other'],

    interest: ['Hot', 'Warm', 'Cold'],

    blocker: ['None', 'Budget / Pricing', 'Decision Maker Access', 'Existing Internal Program',
      'Student Strength / Capacity', 'Lack of Space / Infra', 'Parental Acceptance',
      'Existing Competition', 'Timing', 'Other'],

    nextAction: ['Follow-up', 'Fix meeting', 'Schedule demo', 'Send proposal',
      'Management connect', 'Calendar addition', 'Negotiation follow-up',
      'Close by calendar addition', 'Other', 'No Further Action'],

    /* Set explicitly on every connect, not inferred. Six steps, plus the two
     * ways a deal leaves the pipeline. */
    stage: ['New School', 'Connected', 'Meeting', 'Proposal', 'Closing / Negotiations',
      'Won', 'Lost', 'On Hold'],

    probability: ['10', '25', '40', '50', '60', '75', '90', '100'],

    opportunityKind: ['Existing (Additional / Upgrade)', 'New (Additional Opportunity)'],

    /* Why a deal stops — the same list whether it is lost or parked. */
    lossReason: ['Budget Constraints',
      'Not willing to switch from existing vendor',
      'Better Deal from Competition Brands',
      'Infrastructure Not Available',
      'Lack of Trust in Robobox',
      'Incorrect timing',
      'Other'],

    competitor2: ['Aerobay', 'Eduvate', 'STEMROBO', 'RCOM', 'OLL', 'NEXT', 'iRobo', 'Other']
  };

  /* ============================================================= stages ==== */
  /* Derived, never stored. A response only ever moves an opportunity forward;
   * Won and Lost come from the explicit close flow. */

  /* The pipeline stage the flow asks the rep to set on every connect. Open
   * stages in order; Won / Lost / On Hold are the three final outcomes. */
  var STAGES = ['New School', 'Connected', 'Meeting', 'Proposal', 'Closing / Negotiations', 'Won'];
  var RANK = {};
  STAGES.forEach(function (s, i) { RANK[s] = i; });
  var CLOSED = { Won: 'Won', Lost: 'Lost', 'On Hold': 'On Hold' };

  /* The nine-stage list this replaced. Anything already recorded against an
   * old name still resolves, so shortening the pipeline did not orphan a
   * single connect. */
  var STAGE_ALIAS = {
    'New Lead': 'New School',
    'Contacted': 'Connected',
    'Meeting Fixed': 'Meeting',
    'Meeting Done': 'Meeting',
    'Demo-Presentation': 'Proposal',
    'Negotiation': 'Closing / Negotiations',
    'Verbal Confirmation': 'Closing / Negotiations'
  };
  function stageOf(name) { return STAGE_ALIAS[name] || name || null; }

  /* The products were renamed. Deals already on the books keep whatever they
   * were tagged with, so this maps the old name to the new one as the data
   * loads — the same trick STAGE_ALIAS plays for stages. Nothing is rewritten
   * on the server until a deal is next saved, so it is reversible: take an
   * entry out and those deals read as they did before. */
  var OFFERING_ALIAS = {
    'STEM Lab': 'Innovation Stem Lab + Curriculum',
    'Advanced Lab': 'Advance Composite Skill Lab + Curriculum',
    'Kit Class': 'RBX Kits + Curriculum'
    // 'Bagless' stays Bagless.
  };
  function offeringOf(name) { return OFFERING_ALIAS[name] || name || null; }

  /* Retired products. A deal tagged with one of these is dropped as the data
   * loads, along with the connects logged against it, so nothing in the app
   * counts it: not the pipeline, not a target, not the export. The record
   * itself is left alone on the server, so taking a name out of here brings
   * those deals back. The school stays either way — it is still a real lead. */
  var OFFERING_RETIRED = { 'Advanced Lab Pro': true };

  /* Only used to pre-select the stage picker from the response, so the common
   * case is one tap. The rep's choice always wins and is what gets stored. */
  var RESPONSE_STAGE = {
    'Interested': 'Connected',
    'To confirm in a few days': 'Connected',
    'Meeting Fixed': 'Meeting',
    'Proposal Requested': 'Proposal',
    'Negotiation': 'Closing / Negotiations',
    'Rejected': 'Lost'
  };

  function suggestStage(response, mode) {
    if (RESPONSE_STAGE[response]) return RESPONSE_STAGE[response];
    if (/^(Meeting|School Visit|Demo)$/.test(mode || '')) return 'Meeting';
    return 'Connected';
  }

  /* The stage a connect put the deal at. Connects imported from the old sheet
   * carry none, so read one off their response with the same rule the form
   * pre-selects with - a school someone has spoken to is not an untouched
   * New School. Never infers a close: only a rep can win, lose or park a deal. */
  function connectStage(c) {
    if (c.stage) return stageOf(c.stage);
    if (!c.response && !c.mode) return null;
    var s = suggestStage(c.response, c.mode);
    return CLOSED[s] ? null : s;
  }

  /* ========================================================= derivation ==== */

  function connectsFor(oppId) {
    return RB.store.connects()
      .filter(function (c) { return c.opportunityId === oppId; })
      .sort(function (a, b) { return String(a.at || '').localeCompare(String(b.at || '')); });
  }

  /* Everything the rest of the app reads about an opportunity. Computed once
   * per render pass and cached, because the CEO screens call it per row. */
  var cache = null;
  function invalidate() { cache = null; firstOppCache = null; }

  function view(opp) {
    if (!cache) cache = {};
    if (cache[opp.id]) return cache[opp.id];

    var cs = connectsFor(opp.id);
    var last = cs[cs.length - 1] || null;
    var school = RB.store.schoolById(opp.schoolId);

    // Commercial journey: each value is the most recent one a Connect recorded.
    var quoted = null, negotiated = null;
    cs.forEach(function (c) {
      if (c.commercial && c.commercial.quoted != null) quoted = c.commercial.quoted;
      if (c.commercial && c.commercial.negotiated != null) negotiated = c.commercial.negotiated;
    });

    /* Stage is whatever the most recent connect recorded, falling back to the
     * opportunity's own field for imported rows that have no connect stage. */
    var stageSet = null;
    cs.forEach(function (c) { stageSet = connectStage(c) || stageSet; });
    stageSet = stageSet || stageOf(opp.stage) || 'New School';
    var stageRank = RANK[stageSet] != null ? RANK[stageSet] : 0;
    if (quoted != null && stageRank < RANK.Proposal) stageRank = RANK.Proposal;
    if (negotiated != null && stageRank < RANK['Closing / Negotiations']) {
      stageRank = RANK['Closing / Negotiations'];
    }

    var status = CLOSED[stageSet] ? (stageSet === 'On Hold' ? 'On Hold' : stageSet)
      : (opp.status && opp.status !== 'Open' ? opp.status : 'Open');
    var stage = stageSet;

    /* Expected deal size, set on any connect, is the live commercial number. */
    var expected = null;
    cs.forEach(function (c) { if (c.expectedValue != null) expected = c.expectedValue; });

    var current = opp.closedValue != null ? opp.closedValue
      : negotiated != null ? negotiated
        : expected != null ? expected
          : quoted != null ? quoted
            : opp.initialPotential;

    var probability = null, closureAt = null, remarks = null, salesYear = null;
    cs.forEach(function (c) {
      if (c.probability != null) probability = c.probability;
      if (c.expectedClosure) closureAt = c.expectedClosure;
      if (c.remarks) remarks = c.remarks;
      if (c.salesYear) salesYear = c.salesYear;
    });

    var nextAction = null, nextAt = null;
    if (status === 'Open' && last && last.nextAction && last.nextAction !== 'No Further Action') {
      nextAction = last.nextAction;
      nextAt = last.nextActionAt;
    }

    var lastAt = last && last.at ? last.at.slice(0, 10) : null;
    var daysSince = lastAt ? U.daysSince(lastAt) : null;

    var v = {
      opp: opp, school: school, connects: cs, last: last,
      stage: stage, stageRank: stageRank, status: status,
      initialPotential: opp.initialPotential,
      quoted: quoted, negotiated: negotiated, closed: opp.closedValue,
      expected: expected, current: current,
      probability: probability != null ? probability : opp.probability,
      expectedClosure: closureAt || opp.expectedClosure,
      // Which year this sale is booked into. Null on deals logged before the
      // field existed; the dashboards show those as "year not set" rather
      // than guessing one.
      salesYear: salesYear || opp.salesYear || null,
      remarks: remarks,
      newConnects: cs.filter(function (c) { return c.kind === 'New'; }).length,
      reconnects: cs.filter(function (c) { return c.kind === 'Reconnect'; }).length,
      lastAt: lastAt, daysSinceConnect: daysSince,
      nextAction: nextAction, nextActionAt: nextAt,
      overdue: !!(nextAt && U.daysSince(nextAt.slice(0, 10)) > 0),
      blocker: last && last.blocker && last.blocker !== 'None' ? last.blocker : null,
      interest: last ? last.interest : null,
      owner: opp.ownerKey || (school && school.ownerKey) || loggedBy(cs)
    };

    /* Stalled, per the four rules the CEO asked for. */
    v.stalledReasons = [];
    if (status === 'Open') {
      if (v.overdue) v.stalledReasons.push('Next action overdue');
      if (!nextAction) v.stalledReasons.push('No next action');
      if (daysSince === null || daysSince > 7) v.stalledReasons.push('No activity for 7+ days');
      if (stageMovedDaysAgo(cs) > 14) v.stalledReasons.push('No stage movement for 14+ days');
    }
    v.stalled = v.stalledReasons.length > 0;

    /* ---- fields the leadership dashboard is built on. All derived. ---- */
    v.pipelineAge = opp.createdAt ? U.daysSince(opp.createdAt) : null;
    var movedAt = stageChangedAt(cs, opp);
    v.stageChangedAt = movedAt;
    v.stageAge = movedAt ? U.daysSince(movedAt) : null;
    v.weighted = status === 'Open' && v.probability != null
      ? (v.current || 0) * (v.probability / 100) : 0;
    v.daysToClose = status === 'Won' && opp.createdAt && opp.closedAt
      ? U.daysBetween(opp.createdAt, opp.closedAt) : null;
    // The value at the point of loss, not whatever the number says today.
    v.lostAtValue = status === 'Lost'
      ? (opp.finalValue != null ? opp.finalValue : v.current) : null;
    v.hasContact = !!(opp.decisionMaker || RB.store.contactsFor(opp.schoolId).length ||
      cs.some(function (c) { return c.contactId; }));
    v.needEstablished = !!(opp.currentNeed || cs.some(function (c) { return c.response; }));
    /* Record every check, not just up to the first failure - the dashboard
     * reports which conditions are missing, so a short-circuit would lie. */
    v.qualification = {};
    QUAL.forEach(function (q) { v.qualification[q.key] = q.test(v); });
    v.qualified = QUAL.every(function (q) { return v.qualification[q.key]; });
    v.schoolKind = firstOpp(opp.schoolId) === opp.id ? 'New School' : 'Existing School';
    v.studentBand = studentBand(school && school.students);

    cache[opp.id] = v;
    return v;
  }

  /* Imported deals can arrive with no owner on the deal or the school. The
   * person who logged the first connect on it is working it, so it lands in
   * their day instead of in nobody's. */
  function loggedBy(cs) {
    for (var i = 0; i < cs.length; i++) {
      var u = RB.store.userById(cs[i].by);
      if (u && u.ownerKey) return u.ownerKey;
    }
    return null;
  }

  /* The school's first opportunity is the one the new-school flow created;
   * anything after it is an existing-school opportunity. */
  var firstOppCache = null;
  function firstOpp(schoolId) {
    if (!firstOppCache) {
      firstOppCache = {};
      U.sortBy(RB.store.opportunities(), function (o) { return o.createdAt || '9999'; }, 'asc')
        .forEach(function (o) { if (!firstOppCache[o.schoolId]) firstOppCache[o.schoolId] = o.id; });
    }
    return firstOppCache[schoolId];
  }

  function stageMovedDaysAgo(cs) {
    var best = -1, movedAt = null;
    cs.forEach(function (c) {
      var r = RANK[connectStage(c)];
      if (r != null && r > best) { best = r; movedAt = c.at; }
    });
    if (!movedAt) return Infinity;
    var d = U.daysSince(movedAt.slice(0, 10));
    return d === null ? Infinity : d;
  }

  /* Business in play: an open deal someone has put a size on. A school that
   * is only a lead (no size yet, or the size was cleared) is still worked and
   * still shows its connects, but it is not money in play. */
  function inPlay(v) { return v.status === 'Open' && v.current != null; }

  function views(opps) { return (opps || RB.store.opportunities()).map(view); }

  /* ============================================================== tasks ==== */
  /* A task is not an entity. It is the open next action on the newest Connect
   * of a live opportunity - so logging the next Connect closes it, and the two
   * can never disagree. */

  function tasks(userId) {
    var me = userId ? RB.store.userById(userId) : null;
    return views()
      .filter(function (v) {
        if (!v.nextAction) return false;
        if (me && v.owner !== me.ownerKey) return false;
        return true;
      })
      .map(function (v) {
        var due = v.nextActionAt || null;
        var days = due ? U.daysSince(due.slice(0, 10)) : null;
        return {
          id: 'TASK-' + v.opp.id,
          title: v.nextAction + ' — ' + (v.school ? v.school.name : ''),
          opportunityId: v.opp.id,
          schoolId: v.opp.schoolId,
          offering: v.opp.offering,
          value: v.current,
          due: due,
          owner: v.owner,
          bucket: days === null ? 'Upcoming' : days > 0 ? 'Overdue' : days === 0 ? 'Today' : 'Upcoming',
          view: v
        };
      })
      .concat(leadTasks(me))
      .sort(function (a, b) { return String(a.due || '9999').localeCompare(String(b.due || '9999')); });
  }

  /* =========================================================== location ==== */
  /* Where a connect was saved from: commercial.geo = {lat, lng, acc, at},
   * plus {pin: true} on the connect that set the school's location, and
   * {flag, km, reason} when the form had to ask why, and {school: {lat, lng,
   * name}} on the connect that set the school's location. It sits inside
   * `commercial` because the server stores that field as it is sent.
   * A school with no location is searched on OpenStreetMap and set once, from
   * the connect form; every connect after that is measured against it.
   * (Older connects carry {pin: true}: the spot the salesperson stood on.) */
  var GEO_AWAY_KM = 0.2;      // calibration: phone GPS indoors can be 50-100 m off; raise if honest visits get flagged
  var GEO_SAME_SPOT_KM = 0.15;
  var REMOTE = /call|whatsapp|email/i;   // distance is shown, never questioned

  /* The live server drops `commercial`, so the location also travels in the
   * connect's `notes` (which it keeps, and which salespeople's connects never
   * use) as one short coded line: "geo:" + compact JSON, at most 230
   * characters - the longest free text the server is known to keep.
   *   a,o lat,lng  c accuracy (m)  t time  s [lat,lng,source] the school's
   *   location set on this connect  p pin (older)  f flag  k km  r reason */
  var GEO_NOTE = 'geo:', NOTE_MAX = 230;
  function geoNote(g) {
    if (!g || !Object.keys(g).length) return null;
    var o = {};
    if (g.lat != null) { o.a = g.lat; o.o = g.lng; }
    if (g.acc != null) o.c = g.acc;
    if (g.at) o.t = String(g.at).slice(0, 16);
    if (g.school) o.s = [g.school.lat, g.school.lng, g.school.src || null];
    if (g.pin) o.p = 1;
    if (g.flag) o.f = g.flag;
    if (g.km != null) o.k = g.km;
    var text = GEO_NOTE + JSON.stringify(o);
    if (g.reason) {
      // the reason takes whatever room is left; a long one is cut, never the coordinates
      var room = NOTE_MAX - text.length - 8;
      o.r = String(g.reason).slice(0, Math.max(0, room));
      text = GEO_NOTE + JSON.stringify(o);
    }
    return text.length <= NOTE_MAX ? text : null;
  }
  function geoFromNote(notes) {
    if (typeof notes !== 'string' || notes.indexOf(GEO_NOTE) !== 0) return null;
    try {
      var o = JSON.parse(notes.slice(GEO_NOTE.length)), g = {};
      if (o.a != null) { g.lat = +o.a; g.lng = +o.o; }
      if (o.c != null) g.acc = o.c;
      if (o.t) g.at = o.t;
      if (o.s) g.school = { lat: +o.s[0], lng: +o.s[1], src: o.s[2] || null };
      if (o.p) g.pin = true;
      if (o.f) g.flag = o.f;
      if (o.k != null) g.km = o.k;
      if (o.r) g.reason = o.r;
      return g;
    } catch (e) { return null; }
  }
  /* The note a person wrote, never the coded location line. */
  function userNotes(c) { return c && c.notes && !geoFromNote(c.notes) ? c.notes : null; }
  function placeOf(c) {
    if (!c) return null;
    return (c.commercial && c.commercial.geo) || geoFromNote(c.notes);
  }

  function kmBetween(a, b) {
    var r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 12742 * Math.asin(Math.sqrt(h));
  }

  /* The school's location: on the school record (lat, lng) once the server
   * keeps those columns, else the first connect that set it. Both are plain
   * coordinates in our own data - no map provider is needed to read them. */
  function schoolPin(schoolId) {
    var s = RB.store.schoolById(schoolId);
    if (s && s.lat != null && s.lng != null) return { lat: +s.lat, lng: +s.lng, src: s.locationSource || null, at: '' };
    var pin = null;
    RB.store.connects().forEach(function (c) {
      var g = placeOf(c);
      var at = g && (g.school || (g.pin && g.lat != null && g));
      if (c.schoolId !== schoolId || !at) return;
      if (!pin || String(c.at) < String(pin.at)) pin = { lat: at.lat, lng: at.lng, name: at.name, src: at.src || null, at: c.at, by: c.by, id: c.id };
    });
    return pin;
  }

  /* At save time: what the form has to ask before it saves.
   *   {askPin: true}  the school has no location -> search it on the map
   *   {flag: 'none'}  location is off            -> a reason
   *   {flag: 'late'}  dated another day          -> a reason
   *   {flag: 'away'}  over 200 m away, not a call/WhatsApp/email    -> "are you away?", then a reason
   * null when nothing needs asking. `pin` is a location just picked in the form. */
  function placeFlag(schoolId, mode, dateISO, fix, pin) {
    pin = pin || (schoolId ? schoolPin(schoolId) : null);
    if (!pin) return { askPin: true };
    if (!fix) return { flag: 'none' };
    if (dateISO && dateISO !== U.iso(U.today())) return { flag: 'late' };
    var km = kmBetween(pin, fix);
    return !REMOTE.test(mode || '') && km > GEO_AWAY_KM ? { flag: 'away', km: Math.round(km * 100) / 100 } : null;
  }

  function distText(km) { return km < 1 ? Math.round(km * 1000) + ' m' : Math.round(km * 10) / 10 + ' km'; }

  /* For the dashboard and the Excel: what the location says about a connect. */
  function placeCheck(c) {
    var g = placeOf(c), remote = REMOTE.test(c.mode || '');
    if (!g) return null;                                     // saved before this existed
    var out = { reason: g.reason || null, map: g.lat != null ? 'https://www.google.com/maps?q=' + g.lat + ',' + g.lng : null,
                lat: g.lat, lng: g.lng, acc: g.acc };
    if (g.flag === 'none') return Object.assign(out, { label: 'No location', bad: true });
    if (g.flag === 'late') return Object.assign(out, { label: 'Logged later', bad: true });
    if (g.pin) return Object.assign(out, { label: 'Set the school location', bad: false });
    var pin = schoolPin(c.schoolId);
    if (!pin || String(pin.at) > String(c.at)) return Object.assign(out, { label: 'School location not set', bad: false });
    out.km = g.km != null ? g.km : Math.round(kmBetween(pin, g) * 100) / 100;
    out.bad = !remote && out.km > GEO_AWAY_KM;
    out.label = (g.school ? 'Set the school location · ' : '') +
      (out.km <= GEO_AWAY_KM ? 'At the school' : distText(out.km) + ' from the school');
    if (remote) return out;
    // Several schools from one spot on one day is the pattern of a desk, not a market.
    var day = String(c.at || '').slice(0, 10);
    var same = U.uniq(RB.store.connects().filter(function (x) {
      var h = placeOf(x);
      return x.by === c.by && x.schoolId !== c.schoolId && h && h.lat != null && !REMOTE.test(x.mode || '') &&
        String(x.at || '').slice(0, 10) === day && kmBetween(g, h) <= GEO_SAME_SPOT_KM;
    }).map(function (x) { return x.schoolId; })).length;
    if (same) { out.label += ' · same spot as ' + same + ' other school' + (same === 1 ? '' : 's'); out.bad = true; }
    return out;
  }

  /* ============================================================== leads ==== */
  /* The Robobox Caller calls new schools; a call that is not a rejection or a
   * callback goes to the salespeople of the school's region. Matched on first
   * name, so a person added later in Settings is picked up with no change. */
  var LEAD_ROUTE = {
    'KDMC': ['Suraj'], 'Central': ['Sid', 'Ayush'], 'Western': ['Sohan', 'Soham'],
    'Navi Mumbai': ['Hemal'], 'Pune': ['Pramod', 'Gaurav']
  };
  var CALLBACK = 'To confirm in a few days';

  function leadOwners(region) {
    var names = (LEAD_ROUTE[region] || []).map(function (n) { return n.toLowerCase(); });
    return RB.store.users().filter(function (u) {
      return u.ownerKey && names.indexOf(String(u.name || '').split(/\s+/)[0].toLowerCase()) !== -1;
    });
  }

  function leadView(lead) {
    var cs = connectsFor(lead.id), last = cs[cs.length - 1] || {};
    var school = RB.store.schoolById(lead.schoolId) || {};
    var state = last.response === 'Rejected' ? 'Rejected' : last.response === CALLBACK ? 'Callback' : 'With sales';
    return {
      lead: lead, school: school, connects: cs, last: last, state: state,
      owners: state === 'With sales' ? leadOwners(school.region) : [],
      contact: last.contactId ? RB.store.contactById(last.contactId) : null,
      due: last.nextActionAt || null, caller: RB.store.userById(last.by)
    };
  }

  function leads() { return RB.store.leads().map(leadView); }

  /* For a salesperson: the meetings on leads routed to them. For the caller:
   * her callbacks. Either way a lead task stops once someone acts on it. */
  function leadTasks(me) {
    return leads().filter(function (l) {
      if (!me) return l.state !== 'Rejected';
      if (l.state === 'Callback') return l.last.by === me.id;
      return l.state === 'With sales' && l.owners.some(function (u) { return u.id === me.id; });
    }).map(function (l) {
      var days = l.due ? U.daysSince(l.due.slice(0, 10)) : null;
      return {
        id: 'LEAD-' + l.lead.id, lead: l, leadId: l.lead.id, schoolId: l.school.id,
        title: (l.state === 'Callback' ? 'Call back' : (l.last.nextAction || 'New lead')) + ' — ' + (l.school.name || ''),
        offering: l.state === 'Callback' ? 'Callback' : 'New lead · ' + (l.last.response || ''),
        value: null, due: l.due,
        bucket: days === null ? 'Upcoming' : days > 0 ? 'Overdue' : days === 0 ? 'Today' : 'Upcoming'
      };
    });
  }

  /* What the caller's calls turned into, for a period. A lead counts as taken
   * once a salesperson has made it a deal; it then has the caller's call on it. */
  function callerScore(userId, range) {
    var all = RB.store.connects().filter(function (c) { return c.by === userId; });
    var calls = all.filter(function (c) { return inRange(c.at, range); });
    var by = function (r) { return calls.filter(function (c) { return c.response === r; }).length; };
    var schools = U.uniq(calls.map(function (c) { return c.schoolId; }));
    var deals = U.uniq(calls.map(function (c) { return c.opportunityId; }))
      .map(function (id) { return RB.store.opportunityById(id); }).filter(Boolean).map(view);
    var sent = calls.filter(function (c) { return c.response !== 'Rejected' && c.response !== CALLBACK; }).length;
    return {
      calls: calls.length, schools: schools.length,
      meetings: by('Meeting Fixed'), rejected: by('Rejected'), callbacks: by(CALLBACK), sent: sent,
      meetingRate: calls.length ? (by('Meeting Fixed') / calls.length) * 100 : null,
      taken: deals.length, won: deals.filter(function (v) { return v.status === 'Won'; }).length,
      pipeline: U.sum(deals.filter(inPlay), function (v) { return v.current || 0; }),
      deals: deals
    };
  }

  /* The calendar is the same list, grouped by day. No second source of truth. */
  function calendar(userId, fromISO, days) {
    var start = fromISO || U.iso(U.today());
    var out = [];
    for (var i = 0; i < (days || 14); i++) {
      var day = U.addDays(start, i);
      out.push({
        date: day, items: tasks(userId).filter(function (t) {
          return t.due && t.due.slice(0, 10) === day;
        })
      });
    }
    return out;
  }

  /* ========================================================== scorecard ==== */

  /* An undated record (the workbook rows whose contact date was free text)
   * belongs to no bounded period - counting it in "today" and "this month"
   * alike would inflate every one of them. It only shows under All time. */
  function inRange(iso, range) {
    if (!range) return true;
    if (!iso) return range.from === '0000-01-01';
    var d = iso.slice(0, 10);
    return d >= range.from && d <= range.to;
  }

  function RANGES() {
    var t = U.today(), iso = U.iso;
    var dow = (t.getDay() + 6) % 7;                       // Monday = 0
    var weekStart = new Date(t.getTime() - dow * 86400000);
    var q = Math.floor(t.getMonth() / 3) * 3;
    return {
      'Today': { from: iso(t), to: iso(t) },
      'This week': { from: iso(weekStart), to: iso(t) },
      'This month': { from: iso(new Date(t.getFullYear(), t.getMonth(), 1)), to: iso(t) },
      'This quarter': { from: iso(new Date(t.getFullYear(), q, 1)), to: iso(t) },
      'All time': { from: '0000-01-01', to: '9999-12-31' }
    };
  }

  /* Activity, opportunity, pipeline, conversion, closure, realisation and loss
   * are deliberately separate - Connect count is effort, not performance. */
  function scorecard(opts) {
    opts = opts || {};
    var range = opts.range || RANGES()['All time'];
    var ownerKey = opts.ownerKey || null;

    var vs = (opts.filter ? opts.filter(views()) : views()).filter(function (v) {
      return !ownerKey || v.owner === ownerKey;
    });
    var keep = {};
    vs.forEach(function (v) { keep[v.opp.id] = true; });

    // Connects follow the same filter as the opportunities they belong to, so
    // activity and pipeline on a filtered screen describe the same slice.
    var cs = RB.store.connects().filter(function (c) {
      if (!inRange(c.at, range)) return false;
      if (c.opportunityId && !keep[c.opportunityId] && !RB.store.leadById(c.opportunityId)) return false;
      if (!ownerKey) return true;

      // Match either by ownerKey or directly by user reference / ID
      var u = RB.store.userById(c.by);
      return (u && u.ownerKey === ownerKey) || c.by === ownerKey || (u && u.id === ownerKey);
    });

    var created = vs.filter(function (v) { return inRange(v.opp.createdAt, range); });
    var open = vs.filter(function (v) { return v.status === 'Open'; });
    var won = vs.filter(function (v) { return v.status === 'Won' && inRange(v.opp.closedAt, range); });
    var lost = vs.filter(function (v) { return v.status === 'Lost' && inRange(v.opp.closedAt, range); });

    var reached = function (rank) {
      return vs.filter(function (v) { return v.stageRank >= rank || v.status === 'Won'; });
    };

    var potentialCreated = U.sum(created, function (v) { return v.initialPotential || 0; });
    var closedRevenue = U.sum(won, function (v) { return v.closed || 0; });
    var quotedTotal = U.sum(vs, function (v) { return v.quoted || 0; });

    return {
      range: range,
      // Activity
      newConnects: cs.filter(function (c) { return c.kind === 'New'; }).length,
      reconnects: cs.filter(function (c) { return c.kind === 'Reconnect'; }).length,
      totalConnects: cs.length,
      connects: cs,
      // Opportunity
      opportunitiesCreated: created.length,
      potentialCreated: potentialCreated,
      // Pipeline
      activeCount: open.filter(inPlay).length,
      activePipeline: U.sum(open, function (v) { return v.current || 0; }),
      quotedValue: quotedTotal,
      negotiatedValue: U.sum(vs, function (v) { return v.negotiated || 0; }),
      // Closure
      wonCount: won.length, closedRevenue: closedRevenue,
      lostCount: lost.length, lostValue: U.sum(lost, function (v) { return v.current || 0; }),
      // Realisation
      realisation: potentialCreated ? (closedRevenue / potentialCreated) * 100 : null,
      leakage: quotedTotal ? quotedTotal - closedRevenue : 0,
      // Conversion
      conversion: {
        'New Connect → Opportunity': pct(created.length, cs.filter(function (c) { return c.kind === 'New'; }).length),
        'Opportunity → Proposal': pct(reached(RANK.Proposal).length, vs.length),
        'Proposal → Closing': pct(reached(RANK['Closing / Negotiations']).length, reached(RANK.Proposal).length),
        'Proposal → Won': pct(vs.filter(function (v) { return v.status === 'Won'; }).length, reached(RANK.Proposal).length)
      },
      views: vs, open: open, won: won, lost: lost, created: created,
      stalled: open.filter(function (v) { return v.stalled; })
    };
  }

  function pct(a, b) { return b ? (a / b) * 100 : null; }

  /* Sales funnel: cumulative "reached at least this stage". */
  function funnel(vs) {
    var live = vs.filter(function (v) { return v.status !== 'Lost' && v.status !== 'On Hold'; });
    return STAGES.map(function (name, i) {
      var at = name === 'Won'
        ? live.filter(function (v) { return v.status === 'Won'; })
        : live.filter(function (v) { return v.stageRank >= i || v.status === 'Won'; });
      return { key: name, n: at.length, value: U.sum(at, function (v) { return v.current || 0; }), rows: at };
    });
  }

  /* Commercial funnel: Potential -> Quoted -> Negotiated -> Closed. */
  function commercialFunnel(vs) {
    return [
      {
        key: 'Potential', value: U.sum(vs, function (v) { return v.initialPotential || 0; }),
        n: vs.filter(function (v) { return v.initialPotential; }).length,
        rows: vs.filter(function (v) { return v.initialPotential; })
      },
      {
        key: 'Quoted', value: U.sum(vs, function (v) { return v.quoted || 0; }),
        n: vs.filter(function (v) { return v.quoted != null; }).length,
        rows: vs.filter(function (v) { return v.quoted != null; })
      },
      {
        key: 'Negotiated', value: U.sum(vs, function (v) { return v.negotiated || 0; }),
        n: vs.filter(function (v) { return v.negotiated != null; }).length,
        rows: vs.filter(function (v) { return v.negotiated != null; })
      },
      {
        key: 'Closed', value: U.sum(vs, function (v) { return v.closed || 0; }),
        n: vs.filter(function (v) { return v.status === 'Won'; }).length,
        rows: vs.filter(function (v) { return v.status === 'Won'; })
      }
    ];
  }

  /* Group views by any dimension, with the numbers every CEO table needs. */
  var DIMENSIONS = {
    owner: { label: 'Salesperson', get: function (v) { return v.owner || 'Unassigned'; } },
    offering: { label: 'Offering', get: function (v) { return v.opp.offering || 'Not set'; } },
    region: { label: 'Region', get: function (v) { return v.school ? v.school.region : '—'; } },
    cluster: { label: 'Area', get: function (v) { return v.school ? v.school.cluster : '—'; } },
    board: { label: 'Board', get: function (v) { return v.school && v.school.board || '—'; } },
    stage: { label: 'Stage', get: function (v) { return v.stage; } },
    blocker: { label: 'Blocker', get: function (v) { return v.blocker || 'None'; } },
    lossReason: { label: 'Reason', get: function (v) { return v.opp.lossReason || v.opp.holdReason || '—'; } },
    leadSource: { label: 'Lead source', get: function (v) { return v.school && v.school.leadSource || 'Not recorded'; } },
    competitor: { label: 'Competitor', get: function (v) { return v.school && v.school.competitor || 'None'; } },
    interest: { label: 'Interest', get: function (v) { return v.interest || '—'; } },
    existingLab: { label: 'Existing lab', get: function (v) { return v.school && v.school.existingLab || '—'; } },
    schoolKind: { label: 'School', get: function (v) { return v.schoolKind; } },
    studentBand: { label: 'Student count', get: function (v) { return v.studentBand; } },
    stemLab: { label: 'STEM lab', get: function (v) { return schoolTrait(v.school || {}, 'stemLab'); } },
    location: { label: 'Location', get: function (v) { return v.school && v.school.location || '—'; } }
  };

  function groupBy(vs, dim) {
    var get = DIMENSIONS[dim].get;
    var map = new Map();
    vs.forEach(function (v) {
      var k = get(v) || '—';
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(v);
    });
    var out = [];
    map.forEach(function (rows, key) { out.push(rollup(key, rows)); });
    return U.sortBy(out, function (g) { return g.pipeline + g.closed; }, 'desc');
  }

  function rollup(key, rows) {
    var open = rows.filter(function (v) { return v.status === 'Open'; });
    var won = rows.filter(function (v) { return v.status === 'Won'; });
    var lost = rows.filter(function (v) { return v.status === 'Lost'; });
    var potential = U.sum(rows, function (v) { return v.initialPotential || 0; });
    var closed = U.sum(won, function (v) { return v.closed || 0; });
    var decided = won.length + lost.length;
    return {
      key: key, rows: rows, count: rows.length,
      potential: potential,
      pipeline: U.sum(open, function (v) { return v.current || 0; }),
      quoted: U.sum(rows, function (v) { return v.quoted || 0; }),
      negotiated: U.sum(rows, function (v) { return v.negotiated || 0; }),
      proposals: rows.filter(function (v) { return v.stageRank >= RANK.Proposal || v.status === 'Won'; }).length,
      wonCount: won.length, closed: closed,
      lostCount: lost.length, lostValue: U.sum(lost, function (v) { return v.current || 0; }),
      winRate: decided ? (won.length / decided) * 100 : null,
      avgDeal: won.length ? closed / won.length : (open.length ? U.sum(open, function (v) { return v.current || 0; }) / open.length : 0),
      realisation: potential ? (closed / potential) * 100 : null,
      stalled: open.filter(function (v) { return v.stalled; })
    };
  }

  /* ============================================================== a day ==== */
  /* What a salesperson planned for a date and what they actually logged on it.
   * Both come out of the connect list: a connect whose next action falls on the
   * date is a plan made for it, and one logged on the date is work done. That
   * holds for past days too, which a live task list could not do. */
  /* The connect modes the day board counts, in column order. Matched loosely
   * so imported wording ("Introductory Call") lands in the right column. */
  var MODE_COLUMNS = [
    { key: 'calls', label: 'Calls', re: /call/i },
    { key: 'meetings', label: 'Meetings', re: /^meeting/i },
    { key: 'visits', label: 'Visits', re: /visit/i },
    { key: 'demos', label: 'Demos', re: /demo|present/i },
    { key: 'whatsapp', label: 'WhatsApp', re: /whatsapp/i },
    { key: 'emails', label: 'Emails', re: /mail/i }
  ];

  function dayActivity(dateISO, filter) {
    var vs = filter ? filter(views()) : views();
    var keep = {};
    vs.forEach(function (v) { keep[v.opp.id] = true; });
    var day = { from: dateISO, to: dateISO };

    var all = RB.store.connects().filter(function (c) {
      return !c.opportunityId || keep[c.opportunityId] || !!RB.store.leadById(c.opportunityId);
    });

    return RB.store.users().filter(function (u) { return u.ownerKey; }).map(function (u) {
      var planned = all.filter(function (c) {
        return c.nextActionAt && c.nextActionAt.slice(0, 10) === dateISO &&
          ownerOf(c) === u.ownerKey && c.nextAction !== 'No Further Action';
      });
      var done = all.filter(function (c) {
        return c.at && c.at.slice(0, 10) === dateISO && c.by === u.id;
      });
      // A plan counts as kept once a later connect exists on that opportunity.
      var keptIds = {};
      done.forEach(function (c) { keptIds[c.opportunityId] = true; });
      /* Opportunities the person created that day, and the pipeline that
       * actually advanced a stage on it - activity without movement is not
       * the same thing as productive selling. */
      var created = vs.filter(function (v) {
        return v.owner === u.ownerKey && inRange(v.opp.createdAt, day);
      });
      var moved = vs.filter(function (v) {
        return v.owner === u.ownerKey && advancedIn(v, day);
      });

      var row = {
        user: u, planned: planned, done: done,
        kept: planned.filter(function (c) { return keptIds[c.opportunityId]; }).length,
        newConnects: done.filter(function (c) { return c.kind === 'New'; }).length,
        reconnects: done.filter(function (c) { return c.kind === 'Reconnect'; }).length,
        meetings: done.filter(function (c) { return /Meeting|Visit|Demo/.test(c.mode || ''); }).length,
        quoted: U.sum(done, function (c) { return (c.commercial && c.commercial.quoted) || 0; }),
        created: created, createdCount: created.length,
        moved: moved, movedValue: U.sum(moved, function (v) { return v.current || 0; })
      };
      MODE_COLUMNS.forEach(function (m) {
        row[m.key] = done.filter(function (c) { return m.re.test(c.mode || ''); }).length;
      });
      return row;
    });
  }

  function ownerOf(c) {
    var o = c.opportunityId && RB.store.opportunityById(c.opportunityId);
    if (o) return view(o).owner;
    var s = RB.store.schoolById(c.schoolId);
    return s && s.ownerKey;
  }

  /* ======================================================= my performance ==== */
  /* Four numbers a salesperson is actually measured on, and the monthly target
   * the CEO set for each. A blank target shows actuals with nothing to miss. */
  var PERFORMANCE = [
    { key: 'connections', label: 'Connections' },
    { key: 'meetings', label: 'Meetings' },
    { key: 'newSchools', label: 'New Schools' },
    { key: 'businessWon', label: 'Business Won', money: true }
  ];

  /* ================================================== targets per person ==== */
  /* The annual plan, straight from the targets sheet: how many of each product
   * each salesperson is to sell.
   *
   * Counts only. The rupee target is the count times the rate card, so there
   * is one number to maintain rather than two that drift apart - and every
   * value in the sheet is exactly that product already.
   *
   * Lives here rather than in Settings because it is the same plan for
   * everyone and the app's own storage is per browser: a target typed into one
   * laptop would be invisible on every other. Moving it to the backend is a
   * one-line swap once there is an endpoint for it.
   * ponytail: edit this table to change the plan; no UI for it until the year
   * actually changes mid-flight. */
  var TARGETS = {
    'PARTH': {
      'Innovation Stem Lab + Curriculum': 6, 'Advance Composite Skill Lab + Curriculum': 4,
      'RBX Kits + Curriculum': 2, 'Composite Skill Labs + Kits Curriculum': 2,
      'Composite Skill Lab (One Time Sale)': 2, 'Robobox Kits': 0
    },
    'AYUSH': {
      'Innovation Stem Lab + Curriculum': 5, 'Advance Composite Skill Lab + Curriculum': 3,
      'RBX Kits + Curriculum': 2, 'Composite Skill Labs + Kits Curriculum': 2,
      'Composite Skill Lab (One Time Sale)': 3, 'Robobox Kits': 0
    },
    'SACHIN C': {
      'Innovation Stem Lab + Curriculum': 4, 'Advance Composite Skill Lab + Curriculum': 1,
      'RBX Kits + Curriculum': 0, 'Composite Skill Labs + Kits Curriculum': 0,
      'Composite Skill Lab (One Time Sale)': 1, 'Robobox Kits': 2
    },
    'SID': {
      'Innovation Stem Lab + Curriculum': 3, 'Advance Composite Skill Lab + Curriculum': 0,
      'RBX Kits + Curriculum': 0, 'Composite Skill Labs + Kits Curriculum': 0,
      'Composite Skill Lab (One Time Sale)': 0, 'Robobox Kits': 3
    },
    'BHAVIK': {
      'Innovation Stem Lab + Curriculum': 3, 'Advance Composite Skill Lab + Curriculum': 0,
      'RBX Kits + Curriculum': 1, 'Composite Skill Labs + Kits Curriculum': 0,
      'Composite Skill Lab (One Time Sale)': 1, 'Robobox Kits': 1
    },
    'SURAJ K': {
      'Innovation Stem Lab + Curriculum': 3, 'Advance Composite Skill Lab + Curriculum': 1,
      'RBX Kits + Curriculum': 0, 'Composite Skill Labs + Kits Curriculum': 0,
      'Composite Skill Lab (One Time Sale)': 1, 'Robobox Kits': 2
    },
    'GAURAV': {
      'Innovation Stem Lab + Curriculum': 6, 'Advance Composite Skill Lab + Curriculum': 1,
      'RBX Kits + Curriculum': 0, 'Composite Skill Labs + Kits Curriculum': 1,
      'Composite Skill Lab (One Time Sale)': 2, 'Robobox Kits': 2
    }
  };

  /* Everyone the plan names, whether or not they have a login yet. */
  function targetOwners() { return Object.keys(TARGETS); }

  /** The unit price the plan values a product at - the rate card, so a price
   *  change moves the target with it. */
  /* The plan values a deal at the floor price, which is the number the sheet's
   * own target values are built from — not MRP, which is only the opening
   * pitch and is not what anyone commits to. */
  function unitPrice(offering) {
    var row = prices()[offering];
    if (row && row.price != null) return row.price;
    var c = catalogueRow(offering);
    return c && c.sp != null ? c.sp : 0;
  }

  /* Target against actual, per product, for one salesperson.
   *
   * "Achieved" is deals WON, not deals in play: a target is a sales number,
   * and counting a proposal towards it would report a year that has not
   * happened. `filter` is the dashboard's filter, so the figure follows
   * whatever the page is showing. */
  function productTargets(ownerKey, filter, year) {
    var plan = TARGETS[String(ownerKey || '').toUpperCase()] || {};
    var won = (filter ? filter(views()) : views()).filter(function (v) {
      if (v.owner !== ownerKey || v.status !== 'Won') return false;
      // A sale counts towards the year the salesperson booked it into, not
      // the year it was signed: a lab sold now for next session belongs to
      // next session. Deals logged before the field existed have no year and
      // are counted separately rather than dropped or guessed at.
      return !year || v.salesYear === year;
    });
    var rows = CATALOGUE.map(function (c) {
      var n = plan[c.key] || 0;
      var mine = won.filter(function (v) { return v.opp.offering === c.key; });
      var value = U.sum(mine, function (v) { return v.closed || v.current || 0; });
      var target = n * unitPrice(c.key);
      return {
        key: c.key, label: c.label, oneTime: !!c.oneTime,
        targetCount: n, targetValue: target,
        wonCount: mine.length, wonValue: value, rows: mine,
        pct: target ? (value / target) * 100 : null
      };
    });
    // Anything won that the plan does not name still counts towards the total,
    // so the money on the page always adds up to the money in the book.
    var named = {};
    CATALOGUE.forEach(function (c) { named[c.key] = true; });
    var other = won.filter(function (v) { return !named[v.opp.offering]; });
    if (other.length) {
      rows.push({
        key: '—', label: 'Other / older offerings', oneTime: false, other: true,
        targetCount: 0, targetValue: 0,
        wonCount: other.length, rows: other,
        wonValue: U.sum(other, function (v) { return v.closed || v.current || 0; }),
        pct: null
      });
    }
    var targetValue = U.sum(rows, function (r) { return r.targetValue; });
    var wonValue = U.sum(rows, function (r) { return r.wonValue; });
    return {
      owner: ownerKey, rows: rows,
      inPlan: !!TARGETS[String(ownerKey || '').toUpperCase()],
      targetCount: U.sum(rows, function (r) { return r.targetCount; }),
      wonCount: U.sum(rows, function (r) { return r.wonCount; }),
      targetValue: targetValue, wonValue: wonValue,
      pct: targetValue ? (wonValue / targetValue) * 100 : null
    };
  }

  /* Deals won with no sales year on them — logged before the field existed,
   * so they belong to no year's achievement until someone says which. */
  function unattributed(filter) {
    return (filter ? filter(views()) : views())
      .filter(function (v) { return v.status === 'Won' && !v.salesYear; });
  }

  /* Every salesperson in the plan, plus anyone selling who is not in it. */
  function allTargets(filter, year) {
    var keys = targetOwners().slice();
    RB.store.users().forEach(function (u) {
      if (u.ownerKey && keys.indexOf(u.ownerKey.toUpperCase()) === -1) keys.push(u.ownerKey);
    });
    return keys.map(function (k) {
      var t = productTargets(k, filter, year);
      var u = RB.store.users().filter(function (x) {
        return x.ownerKey && x.ownerKey.toUpperCase() === k.toUpperCase();
      })[0];
      t.name = u ? u.name : k;
      t.hasLogin = !!u;
      return t;
    });
  }

  function performanceOf(ownerKey, range, filter) {
    var vs = (filter ? filter(views()) : views()).filter(function (v) { return v.owner === ownerKey; });
    var keep = {};
    vs.forEach(function (v) { keep[v.opp.id] = true; });
    var cs = RB.store.connects().filter(function (c) {
      if (!inRange(c.at, range)) return false;
      if (c.opportunityId && !keep[c.opportunityId] && !RB.store.leadById(c.opportunityId)) return false;
      var u = RB.store.userById(c.by);
      return u && u.ownerKey === ownerKey;
    });
    var schools = U.uniq(RB.store.schools()
      .filter(function (sc) { return sc.ownerKey === ownerKey && inRange(sc.createdAt, range); })
      .map(function (sc) { return sc.id; }));
    var won = vs.filter(function (v) { return v.status === 'Won' && inRange(v.opp.closedAt, range); });
    var t = cfg.targets || {};

    var actual = {
      connections: cs.length,
      meetings: cs.filter(function (c) { return /meeting|visit|demo/i.test(c.mode || ''); }).length,
      newSchools: schools.length,
      businessWon: U.sum(won, function (v) { return v.closed != null ? v.closed : (v.current || 0); })
    };
    return PERFORMANCE.map(function (m) {
      var target = t[m.key] || null;
      return {
        key: m.key, label: m.label, money: !!m.money,
        actual: actual[m.key], target: target,
        pct: target ? (actual[m.key] / target) * 100 : null
      };
    });
  }

  /* The five next steps that matter most: overdue first, then by money. */
  function topSteps(userId, n) {
    return U.sortBy(tasks(userId), function (t) {
      return (t.bucket === 'Overdue' ? 2e12 : t.bucket === 'Today' ? 1e12 : 0) + (t.value || 0);
    }, 'desc').slice(0, n || 5);
  }

  /* =========================================================== attention ==== */
  /* The CEO's action centre. Each item resolves to a list of opportunities. */

  function attention(filter) {
    var vs = filter ? filter(views()) : views();
    var open = vs.filter(function (v) { return v.status === 'Open'; });
    var out = [];

    var stalledHigh = U.sortBy(open.filter(function (v) { return v.stalled; }),
      function (v) { return v.current || 0; }, 'desc');
    if (stalledHigh.length) {
      out.push({
        icon: '◷', tone: 'red',
        title: stalledHigh.length + ' opportunities stalled',
        detail: U.money(U.sum(stalledHigh, function (v) { return v.current || 0; })) + ' not moving',
        rows: stalledHigh
      });
    }

    var awaiting = open.filter(function (v) { return v.stage === 'Proposal'; });
    if (awaiting.length) {
      out.push({
        icon: '✎', tone: 'yellow',
        title: U.money(U.sum(awaiting, function (v) { return v.current || 0; })) + ' in proposals awaiting response',
        detail: awaiting.length + ' opportunities at proposal stage',
        rows: awaiting
      });
    }

    var overdue = open.filter(function (v) { return v.overdue; });
    if (overdue.length) {
      out.push({
        icon: '!', tone: 'red',
        title: overdue.length + ' overdue reconnects',
        detail: 'Next action date has passed',
        rows: U.sortBy(overdue, function (v) { return v.nextActionAt; }, 'asc')
      });
    }

    var noNext = open.filter(function (v) { return !v.nextAction; });
    if (noNext.length) {
      out.push({
        icon: '?', tone: 'grey',
        title: noNext.length + ' opportunities without a next action',
        detail: U.money(U.sum(noNext, function (v) { return v.current || 0; })) + ' unforecastable',
        rows: noNext
      });
    }

    var week = RANGES()['This week'];
    var lostWeek = vs.filter(function (v) { return v.status === 'Lost' && inRange(v.opp.closedAt, week); });
    if (lostWeek.length) {
      out.push({
        icon: '×', tone: 'red',
        title: U.money(U.sum(lostWeek, function (v) { return v.current || 0; })) + ' potential lost this week',
        detail: lostWeek.length + ' opportunities closed lost',
        rows: lostWeek
      });
    }

    return out;
  }

  /* ====================================================== assumptions ==== */
  /* Nothing on the dashboard is a typed-in number. Where the spec needs an
   * assumption (whitespace value, stale threshold, what counts as a big deal)
   * it is configurable, and blank means "derive it from the data" - every
   * screen that uses one shows which number it used and where it came from. */

  var CFG_KEY = 'robobox.assumptions';
  var cfg = readConfig();

  function readConfig() {
    var d = {
      avgLabValue: null, staleDays: 30, highValue: null, minWinSample: 10,
      target: null, pricing: {}, targets: {}
    };
    try { return Object.assign(d, JSON.parse(window.localStorage.getItem(CFG_KEY) || '{}')); }
    catch (e) { return d; }
  }
  function config() { return cfg; }
  function setConfig(patch) {
    Object.assign(cfg, patch);
    try { window.localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) { }
  }

  function percentile(nums, p) {
    var a = nums.filter(function (n) { return typeof n === 'number' && !isNaN(n); })
      .sort(function (x, y) { return x - y; });
    if (!a.length) return null;
    var i = (a.length - 1) * (p / 100), lo = Math.floor(i), hi = Math.ceil(i);
    return lo === hi ? a[lo] : a[lo] + (a[hi] - a[lo]) * (i - lo);
  }

  /* The average value of one STEM lab opportunity. Won deals if there are
   * enough of them, otherwise the median opportunity actually on the books. */
  function avgLabValue() {
    if (cfg.avgLabValue) return { value: cfg.avgLabValue, basis: 'set in Settings', derived: false, n: null };
    var all = views();
    var won = all.filter(function (v) { return v.status === 'Won' && v.closed; });
    var use = won.length >= 5;
    var pool = use ? won.map(function (v) { return v.closed; })
      : all.map(function (v) { return v.initialPotential; }).filter(Boolean);
    return {
      value: U.median(pool) || 0, derived: true, n: pool.length,
      basis: use ? 'median won deal' : 'median opportunity size on the books'
    };
  }

  /* "Large deal" for the attention rules: the top quartile of what is live. */
  function highValue() {
    if (cfg.highValue) return cfg.highValue;
    return percentile(views().map(function (v) { return v.current; }).filter(Boolean), 75) || 0;
  }

  /* ====================================================== price list ==== */
  /* The CEO's rate card. A slab carries a price and the student count that
   * price buys; a school with a different roll is charged pro rata. This is
   * what turns a school's student count into a potential deal value without
   * anyone typing a number.
   *
   * Prices start empty on purpose - inventing a rate card would put made-up
   * revenue on the CEO's dashboard. Until a slab is priced it simply does not
   * auto-calculate, and the Settings screen says so.
   *
   * `stored` is the value already on record for that offering, so renaming a
   * label never orphans the 169 imported opportunities.
   */
  /* The products Robobox sells, and what each costs, from the costing sheet.
   *
   * The first four are priced for a 700-student school and charged pro rata on
   * the actual roll, so a 350-student school is half. `price` is the whole
   * package - lab plus two teachers plus textbook and exam where the sheet
   * includes them - not the lab on its own.
   *
   * The last two are one-time sales. They are flat: `base: null` means the
   * student count does not come into it, which is what makes the rate card
   * read "flat rate" rather than pro-rating something that was never per head.
   *
   * These are defaults, not a lock. Anything Parth types into Settings
   * overrides the row; clearing it falls back to here. */
  /* Robobox Kits are sold by standard, not by school: a school buys for the
   * years it wants. The kit is the same across Sr KG to 2nd, so those share a
   * price, and so on up. `students` is the sheet's own illustrative split,
   * which is what makes the plan's unit value add up; a real quote uses the
   * counts the salesperson enters.
   *
   * MRP is the opening pitch. SP is the floor — the minimum operating price,
   * below which the team may not sell. */
  var KIT_BANDS = [
    { key: 'srkg-2', label: 'Sr KG, 1st, 2nd', mrp: 1999, sp: 1199.4, students: 80 },
    { key: '3-5', label: '3rd, 4th, 5th', mrp: 2999, sp: 1799.4, students: 80 },
    { key: '6-8', label: '6th, 7th, 8th', mrp: 3999, sp: 1999.5, students: 40 },
    { key: '9-10', label: '9th & 10th', mrp: 4999, sp: 2499.5, students: 40 }
  ];

  /* The sheet's illustrative split, added up. This is the unit the plan values
   * a Robobox Kits sale at. */
  var KIT_TOTAL = KIT_BANDS.reduce(function (t, b) {
    t.mrp += b.mrp * b.students;
    t.sp += b.sp * b.students;
    return t;
  }, { mrp: 0, sp: 0 });

  var CATALOGUE = [
    {
      key: 'Innovation Stem Lab + Curriculum', label: 'Innovation Stem Lab + Curriculum',
      mrp: 1511738.1196, sp: 1511738.1196, base: 700,
      includes: 'STEM Lab + 2 Teachers + Text book / Exam'
    },
    {
      key: 'Advance Composite Skill Lab + Curriculum', label: 'Advance Composite Skill Lab + Curriculum',
      mrp: 2002527, sp: 2002527, base: 700,
      includes: 'Composite Skill Lab + 2 Teachers + Text book / Exam'
    },
    {
      key: 'RBX Kits + Curriculum', label: 'RBX Kits + Curriculum',
      mrp: 2294610, sp: 2294610, base: 700,
      includes: 'Kits + 2 Teachers + Text book / Exam'
    },
    {
      key: 'Composite Skill Labs + Kits Curriculum', label: 'Composite Skill Labs + Kits Curriculum',
      mrp: 2977137, sp: 2977137, base: 700,
      includes: 'Composite Skill Lab + Kits + 2 Teachers'
    },
    {
      key: 'Composite Skill Lab (One Time Sale)', label: 'Composite Skill Lab (One Time Sale)',
      mrp: 1403610, sp: 982527, base: null, oneTime: true,
      includes: 'One-time sale'
    },
    {
      key: 'Robobox Kits', label: 'Robobox Kits',
      // Both totals are the bands added up at the sheet's own split, never
      // typed in: a figure copied by hand is a figure that drifts.
      mrp: KIT_TOTAL.mrp, sp: KIT_TOTAL.sp, base: null, oneTime: true, bands: KIT_BANDS,
      includes: 'One-time sale — priced per standard band, not per school'
    },
    {
      key: 'Bagless', label: 'Bagless Skills', activities: [
        'Hydroponics', 'Planetarium', 'Bank in School', 'Pottery', 'Animal Bonding', 'Industry 4.0'
      ]
    }
  ];

  /* The picker reads off the catalogue: one list to keep in step, and a new
   * deal is created under the name the price list uses. Workshop is sold but
   * isn't in the costing sheet, so it hangs off the end with no price. */
  V.offering = CATALOGUE.map(function (c) { return c.key; }).concat('Workshop');
  V.coreOfferings = CATALOGUE.map(function (c) { return c.key; });
  V.offeringLabel = CATALOGUE.reduce(function (m, c) {
    if (c.label !== c.key) m[c.key] = c.label;
    return m;
  }, {});
  V.offeringDetail = CATALOGUE.reduce(function (m, c) {
    m[c.key] = c.includes || 'Sold per activity';
    return m;
  }, { 'Workshop': 'Paid workshops run for the school' });

  /* Every priceable line: the four labs plus one row per bagless activity,
   * plus anything already in the data that the catalogue does not name, so no
   * live opportunity is left unpriceable. */
  /* The bagless list is the CEO's to write. The catalogue's six are only the
   * starting list; once Settings saves one, `cfg.activities` is the list. */
  function activities() {
    if (cfg && cfg.activities) return cfg.activities.slice();
    var c = CATALOGUE.filter(function (x) { return x && x.activities; })[0];
    return c ? c.activities.slice() : [];
  }

  function setActivities(list) {
    setConfig({
      activities: U.uniq(list.map(function (a) { return String(a).trim(); })
        .filter(Boolean))
    });
  }
  var BAGLESS = 'Bagless';

  function priceLines() {
    var lines = [];
    CATALOGUE.forEach(function (c) {
      if (!c.activities) return lines.push({
        id: c.key, offering: c.key, label: c.label,
        // What the costing sheet says, shown in Settings until Parth types
        // something else over it.
        defaultPrice: c.sp, defaultMrp: c.mrp, defaultBase: c.base,
        oneTime: !!c.oneTime, bands: c.bands || null, includes: c.includes || null
      });
      activities().forEach(function (a) {
        lines.push({
          id: c.key + ' · ' + a, offering: c.key, activity: a, label: a,
          group: c.label, removable: true
        });
      });
    });
    var named = {}, listed = {};
    CATALOGUE.forEach(function (c) { named[c.key] = true; });
    lines.forEach(function (l) { listed[l.id] = true; });
    U.uniq(RB.store.opportunities().map(function (o) { return o.offering; }))
      .filter(function (o) { return o && !named[o]; })
      .forEach(function (o) { lines.push({ id: o, offering: o, label: o, legacy: true }); });
    // A bagless activity the CEO has taken off the list but live opportunities
    // still use stays priceable, flagged, rather than silently losing its rate.
    U.uniq(RB.store.opportunities()
      .filter(function (o) { return o.offering === BAGLESS && o.variant; })
      .map(function (o) { return o.variant; }))
      .forEach(function (a) {
        var id = BAGLESS + ' · ' + a;
        if (!listed[id]) lines.push({
          id: id, offering: BAGLESS, activity: a, label: a,
          group: 'Bagless Skills', legacy: true
        });
      });
    return lines;
  }

  function prices() { return cfg.pricing || (cfg.pricing = {}); }

  /* `price` is the floor — the minimum operating price. `mrp` is the opening
   * pitch. Clearing all three drops the override and the catalogue's own
   * figures take over again. */
  function setPrice(id, price, baseStudents, mrp) {
    var p = prices();
    if (price == null && baseStudents == null && mrp == null) delete p[id];
    else p[id] = { price: price, base: baseStudents, mrp: mrp };
    setConfig({ pricing: p });
  }

  /* What one opportunity is worth at list price, pro rata on the roll.
   * Returns null - never a guess - when the slab is unpriced or the school's
   * student count is unknown. */
  /* The catalogue's own price, used when Settings has nothing for that row -
   * so the rate card arrives filled in from the costing sheet rather than
   * blank, and a deal can be sized on day one. */
  function catalogueRow(id) {
    return CATALOGUE.filter(function (c) { return c.key === id; })[0] || null;
  }

  /* What one deal is worth.
   *
   * Two numbers, not one. MRP is the opening pitch; SP is the minimum
   * operating price, the floor the team may not sell below. Both pro-rate the
   * same way, so a half-size school gets half of each.
   *
   * Returns null - never a guess - when the slab is unpriced, or when a
   * per-student product meets a school whose roll nobody has recorded.
   *
   * `opts.bands` is the per-standard student split for Robobox Kits, where
   * the price follows the standards the school actually buys for.
   */
  function priceFor(offering, activity, students, opts) {
    var id = activity ? offering + ' · ' + activity : offering;
    var c = catalogueRow(id);
    var stored = prices()[id];

    if (c && c.bands) return kitPrice(c, (opts && opts.bands) || null);

    var mrp = stored && stored.mrp != null ? stored.mrp : (c ? c.mrp : null);
    var sp = stored && stored.price != null ? stored.price : (c ? c.sp : null);
    var base = stored && stored.base != null ? stored.base : (c ? c.base : null);
    if (sp == null && mrp == null) return null;
    if (sp == null) sp = mrp;
    if (mrp == null) mrp = sp;

    if (!base) {
      return {
        value: sp, mrp: mrp, sp: sp, price: sp, base: null, students: students,
        oneTime: !!(c && c.oneTime),
        note: 'flat rate — not priced per student'
      };
    }
    if (!students) {
      return {
        value: null, mrp: null, sp: null, price: sp, base: base, students: null,
        note: 'student count not recorded for this school'
      };
    }
    var factor = students / base;
    return {
      value: sp * factor, mrp: mrp * factor, sp: sp * factor,
      price: sp, base: base, students: students,
      note: U.money(sp) + ' per ' + U.count(base) + ' students, pro rata on ' + U.count(students)
    };
  }

  /* Robobox Kits. Not every school buys for every year, so the price is the
   * sum over the standard bands they do buy, at that band's rate.
   *
   * With no counts entered it falls back to the sheet's own illustrative
   * split, which is what makes the plan's unit value add up. */
  function kitPrice(c, bands) {
    var counts = bands || null;
    var mrp = 0, sp = 0, heads = 0, lines = [];
    c.bands.forEach(function (b) {
      var n = counts ? Number(counts[b.key] || 0) : b.students;
      if (!n) return;
      heads += n;
      mrp += b.mrp * n;
      sp += b.sp * n;
      lines.push({ band: b, students: n, mrp: b.mrp * n, sp: b.sp * n });
    });
    return {
      value: sp, mrp: mrp, sp: sp, price: sp, base: null, students: heads,
      oneTime: true, bands: lines, byBand: true,
      note: heads
        ? U.count(heads) + ' students across ' + lines.length + ' band' + (lines.length === 1 ? '' : 's')
        : 'no standards chosen yet'
    };
  }

  /* The floor, for one deal. Nothing may be sold below it. */
  function floorFor(offering, activity, students, opts) {
    var q = priceFor(offering, activity, students, opts);
    return q && q.sp != null ? q.sp : null;
  }

  /* List-price value of a set of opportunities, and how much of it could not
   * be priced. The CEO's "potential revenue before negotiation". */
  function listValue(vs) {
    var priced = [], unpriced = [];
    vs.forEach(function (v) {
      var q = priceFor(v.opp.offering, v.opp.variant, v.school && v.school.students);
      if (q && q.value) priced.push({ v: v, value: q.value, quote: q });
      else unpriced.push(v);
    });
    return {
      rows: priced, unpriced: unpriced,
      value: U.sum(priced, function (r) { return r.value; })
    };
  }

  /* ==================================================== qualification ==== */
  /* All six must hold. Kept as a list so the dashboard can show which one is
   * missing rather than only that the count is low. */
  var QUAL = [
    { key: 'opportunity', label: 'Opportunity identified', test: function (v) { return !!v.opp.offering; } },
    { key: 'contact', label: 'Decision maker known', test: function (v) { return v.hasContact; } },
    { key: 'need', label: 'Need established', test: function (v) { return v.needEstablished; } },
    { key: 'value', label: 'Deal size entered', test: function (v) { return v.current != null; } },
    { key: 'next', label: 'Next action entered', test: function (v) { return !!v.nextAction; } },
    { key: 'date', label: 'Follow-up date entered', test: function (v) { return !!v.nextActionAt; } }
  ];

  /* Where the six checks fail across a set - the CEO's "why is so little of
   * my pipeline forecastable" answer. */
  function qualificationGap(vs) {
    var open = vs.filter(function (v) { return v.status === 'Open'; });
    return QUAL.map(function (q) {
      var miss = open.filter(function (v) { return !q.test(v); });
      return {
        key: q.key, label: q.label, missing: miss.length, rows: miss,
        value: U.sum(miss, function (v) { return v.current || 0; }),
        share: open.length ? (miss.length / open.length) * 100 : null
      };
    }).filter(function (r) { return r.missing; });
  }

  /* ======================================================== stage time ==== */
  /* Stage age comes from connect history: the date of the connect that last
   * moved the opportunity forward. Never a stored "last updated" column. */
  function stageChangedAt(cs, opp) {
    var best = -1, at = null;
    cs.forEach(function (c) {
      var r = RANK[connectStage(c)];
      if (r != null && r > best) { best = r; at = c.at; }
    });
    if (at) return at.slice(0, 10);
    return opp.createdAt || (cs[0] && cs[0].at ? cs[0].at.slice(0, 10) : null);
  }

  /* Did this opportunity advance a stage inside the period? Read off the
   * connect history, so a past month reports what was true in that month. */
  function advancedIn(v, range) {
    var best = -1, moved = false;
    v.connects.forEach(function (c) {
      var r = RANK[connectStage(c)];
      if (r == null || r <= best) return;
      best = r;
      if (inRange(c.at, range)) moved = true;
    });
    return moved;
  }

  /* ========================================================== business ==== */
  /* Tab 1. Market tapped -> pipeline -> qualified -> weighted -> won / lost. */
  function business(vs, range, schoolList) {
    var open = vs.filter(function (v) { return v.status === 'Open'; });
    /* Not Lost, and only where a commercial value actually exists - a school
     * in the database is not pipeline until someone has sized the deal. */
    var identified = vs.filter(function (v) { return v.status !== 'Lost' && v.current != null; });
    var qual = open.filter(function (v) { return v.qualified; });
    var active = open.filter(function (v) { return v.status === 'Open'; });
    var won = vs.filter(function (v) { return v.status === 'Won' && inRange(v.opp.closedAt, range); });
    var lost = vs.filter(function (v) { return v.status === 'Lost' && inRange(v.opp.closedAt, range); });

    var potential = U.sum(identified, function (v) { return v.current || 0; });
    var weighted = U.sum(open, function (v) { return v.weighted; });
    var noProb = open.filter(function (v) { return v.probability == null; });

    var today = U.iso(U.today());
    function closureIn(days) {
      var to = U.addDays(today, days);
      var rows = open.filter(function (v) {
        return v.expectedClosure && v.expectedClosure >= today && v.expectedClosure <= to;
      });
      return {
        days: days, rows: rows, n: rows.length,
        value: U.sum(rows, function (v) { return v.weighted; }),
        gross: U.sum(rows, function (v) { return v.current || 0; })
      };
    }

    if (!schoolList) {
      var seen = {};
      vs.forEach(function (v) { if (v.school) seen[v.school.id] = v.school; });
      schoolList = Object.keys(seen).map(function (k) { return seen[k]; });
    }
    /* Three answers, not two. A school nobody has asked about is not a school
     * without a lab, and counting it as one would invent whitespace. */
    var noLab = schoolList.filter(function (s) { return s.stemLab === 'No' || s.existingLab === 'None'; });
    var hasLab = schoolList.filter(function (s) {
      return s.stemLab === 'Yes' || s.existingLab === 'Competitor' ||
        s.existingLab === 'Robobox' || s.existingLab === 'Internal School Program';
    });
    var notAsked = schoolList.filter(function (s) {
      return noLab.indexOf(s) === -1 && hasLab.indexOf(s) === -1;
    });
    var withOpp = {};
    vs.forEach(function (v) { withOpp[v.opp.schoolId] = true; });
    var avg = avgLabValue();

    var ages = open.map(function (v) { return v.pipelineAge; }).filter(function (n) { return n != null; });
    var stale = open.filter(function (v) { return v.stageAge != null && v.stageAge > cfg.staleDays; });

    return {
      potential: potential, potentialCount: identified.length, identified: identified,
      qualified: U.sum(qual, function (v) { return v.current || 0; }),
      qualifiedCount: qual.length, qualifiedRows: qual,
      qualifiedShare: potential ? (U.sum(qual, function (v) { return v.current || 0; }) / potential) * 100 : null,
      qualifiedRate: active.length ? (qual.length / active.length) * 100 : null,
      weighted: weighted, weightedShare: potential ? (weighted / potential) * 100 : null,
      noProbability: noProb,
      wonValue: U.sum(won, function (v) { return v.closed != null ? v.closed : (v.current || 0); }),
      wonCount: won.length, won: won,
      wonSchools: U.uniq(won.map(function (v) { return v.opp.schoolId; })).length,
      lostValue: U.sum(lost, function (v) { return v.lostAtValue || 0; }),
      lostCount: lost.length, lost: lost,
      closure: { 30: closureIn(30), 60: closureIn(60), 90: closureIn(90) },
      open: open, active: active, inPlay: open.filter(inPlay),
      activePipeline: U.sum(open, function (v) { return v.current || 0; }),
      // Market
      schools: schoolList, schoolsTapped: schoolList.length,
      untapped: noLab, hasLab: hasLab, notAsked: notAsked,
      noOpportunity: schoolList.filter(function (s) { return !withOpp[s.id]; }),
      students: U.sum(schoolList, function (s) { return s.students || 0; }),
      whitespace: noLab.length * avg.value, whitespaceBasis: avg,
      // Quality
      medianAge: U.median(ages), avgAge: ages.length ? U.sum(ages, function (n) { return n; }) / ages.length : null,
      stale: stale, staleValue: U.sum(stale, function (v) { return v.current || 0; }),
      staleDays: cfg.staleDays,
      gap: qualificationGap(vs),
      coverage: cfg.target ? (U.sum(qual, function (v) { return v.current || 0; }) / cfg.target) : null
    };
  }

  /* Pipeline movement: the nine open stages plus the two exits. */
  function stageBoard(vs) {
    var live = vs.filter(function (v) { return v.status !== 'Lost' && v.status !== 'On Hold'; });
    var steps = funnel(live);
    var exits = ['Lost', 'On Hold'].map(function (k) {
      var rows = vs.filter(function (v) { return v.status === k; });
      return {
        key: k, n: rows.length, rows: rows,
        value: U.sum(rows, function (v) { return (k === 'Lost' ? v.lostAtValue : v.current) || 0; })
      };
    });
    return { steps: steps, exits: exits };
  }

  /* ======================================================== the journey ==== */
  /* The pipeline is already the six steps the CEO reads, so the journey is
   * just the stage list, cumulative: a deal at Proposal has been through
   * Meeting. */
  function journey(vs) {
    var live = vs.filter(function (v) { return v.status !== 'Lost' && v.status !== 'On Hold'; });
    return STAGES.map(function (key, i) {
      var rows = key === 'Won'
        ? live.filter(function (v) { return v.status === 'Won'; })
        : live.filter(function (v) { return v.stageRank >= i || v.status === 'Won'; });
      return {
        key: key, n: rows.length, rows: rows,
        value: U.sum(rows, function (v) { return v.current || 0; })
      };
    });
  }

  /* ===================================================== business health ==== */
  /* Four ways a deal goes wrong, each one a list you can open and act on. */
  function health(vs) {
    var open = vs.filter(function (v) { return v.status === 'Open'; });
    var today = U.iso(U.today());
    function band(label, rows, note) {
      return {
        key: label, rows: rows, n: rows.length, note: note,
        value: U.sum(rows, function (v) { return v.current || 0; })
      };
    }
    return [
      band('Stuck', open.filter(function (v) {
        return v.stageAge != null && v.stageAge > cfg.staleDays;
      }), 'no movement for ' + cfg.staleDays + '+ days'),
      band('Overdue', open.filter(function (v) {
        return (v.expectedClosure && v.expectedClosure < today) ||
          (v.nextActionAt && v.nextActionAt.slice(0, 10) < today);
      }), 'a date we committed to has passed'),
      band('No Next Step', open.filter(function (v) { return !v.nextAction; }),
        'nothing scheduled to move it on'),
      band('Missing Information', open.filter(function (v) {
        return QUAL.some(function (q) { return !v.qualification[q.key]; });
      }), 'cannot be forecast until it is filled in')
    ];
  }

  /* ============================================================= sales ==== */
  /* Tab 2. The same metric set, grouped by whichever dimension is selected. */
  function performance(vs, dim, range) {
    return groupBy(vs, dim).map(function (g) {
      var open = g.rows.filter(function (v) { return v.status === 'Open'; });
      var qual = open.filter(function (v) { return v.qualified; });
      var won = g.rows.filter(function (v) { return v.status === 'Won'; });
      var moved = g.rows.filter(function (v) { return advancedIn(v, range); });
      var newSchools = U.uniq(g.rows.filter(function (v) {
        return v.schoolKind === 'New School' && inRange(v.opp.createdAt, range);
      }).map(function (v) { return v.opp.schoolId; }));
      return Object.assign(g, {
        leads: newSchools.length,
        created: g.rows.filter(function (v) { return inRange(v.opp.createdAt, range); }).length,
        qualifiedValue: U.sum(qual, function (v) { return v.current || 0; }),
        qualifiedCount: qual.length,
        weighted: U.sum(open, function (v) { return v.weighted; }),
        avgDays: U.mean(won.map(function (v) { return v.daysToClose; })),
        movedValue: U.sum(moved, function (v) { return v.current || 0; }),
        movedCount: moved.length, movedRows: moved
      });
    });
  }

  /* ============================================================ blockers ==== */
  /* Ranked by money at risk and how long it has been stuck, not by frequency. */
  function blockerRisk(vs) {
    var open = vs.filter(function (v) { return v.status === 'Open' && v.blocker; });
    var total = U.sum(vs.filter(function (v) { return v.status === 'Open'; }),
      function (v) { return v.current || 0; });
    var out = [];
    U.groupBy(open, function (v) { return v.blocker; }).forEach(function (rows, key) {
      var atRisk = U.sum(rows, function (v) { return v.weighted || 0; });
      var value = U.sum(rows, function (v) { return v.current || 0; });
      var ages = rows.map(function (v) { return v.stageAge; }).filter(function (n) { return n != null && isFinite(n); });
      out.push({
        key: key, rows: rows, count: rows.length,
        schools: U.uniq(rows.map(function (v) { return v.opp.schoolId; })).length,
        atRisk: atRisk, value: value,
        avgStuck: ages.length ? Math.round(U.sum(ages, function (n) { return n; }) / ages.length) : null,
        share: total ? (value / total) * 100 : null,
        // Age factor per the spec: money stuck for 45 days outranks the same
        // money stuck for 5.
        weightedKnown: rows.filter(function (v) { return v.probability != null; }).length,
        priority: U.sum(rows, function (v) {
          var age = v.pipelineAge != null && isFinite(v.pipelineAge) ? v.pipelineAge : 0;
          return (v.weighted || v.current || 0) * Math.min(age / 30, 3);
        })
      });
    });
    return U.sortBy(out, function (g) { return g.priority; }, 'desc');
  }

  /* =========================================================== attention ==== */
  /* Five rules, each one an opportunity the CEO can act on today. */
  function needsAttention(vs, fit) {
    var open = vs.filter(function (v) { return v.status === 'Open'; });
    var big = highValue();
    var today = U.iso(U.today());
    var seen = {}, out = [];

    // kind names the rule, so a screen can group and mark them; problem is
    // the sentence a person reads.
    // why: the rule spelt out with this deal's own numbers, for the export.
    function push(v, problem, action, kind, why) {
      if (seen[v.opp.id]) return;
      seen[v.opp.id] = true;
      out.push({ v: v, problem: problem, action: action, kind: kind, why: why });
    }
    var rs = function (n) { return U.money(n); };
    var ago = function (iso) { var n = U.daysSince(iso.slice(0, 10)); return n + ' day' + (n === 1 ? '' : 's') + ' ago'; };

    U.sortBy(open, function (v) { return v.current || 0; }, 'desc').forEach(function (v) {
      var value = v.current || 0;
      if (value >= big && v.stageAge != null && v.stageAge > cfg.staleDays) {
        push(v, 'High value, stuck ' + v.stageAge + ' days', 'Management connect this week', 'stuck',
          'Worth ' + rs(value) + ' (a high-value deal is ' + rs(big) + ' or more) and has sat at "' + v.stage + '" for ' +
          v.stageAge + ' days - over the ' + cfg.staleDays + '-day limit.');
      } else if (v.probability >= 70 && v.nextActionAt && v.nextActionAt.slice(0, 10) < today) {
        push(v, 'Likely to close, follow-up overdue', 'Call today — ' + (v.nextAction || 'follow up'), 'overdue',
          'Probability ' + v.probability + '% (70% or more), but the follow-up "' + (v.nextAction || 'follow up') + '" was due ' +
          U.fmtDate(v.nextActionAt.slice(0, 10)) + ' (' + ago(v.nextActionAt) + ') and has not been done.');
      } else if (value >= big && !v.nextAction) {
        push(v, 'Large deal with no next action', 'Set the next action and a date', 'no-next',
          'Worth ' + rs(value) + ' (a high-value deal is ' + rs(big) + ' or more) and has no next action set.');
      } else if (v.expectedClosure && v.expectedClosure < today) {
        push(v, 'Closure date passed, still open', 'Re-forecast or close it out', 'date-passed',
          'Expected to close by ' + U.fmtDate(v.expectedClosure.slice(0, 10)) + ' (' + ago(v.expectedClosure) + '), but it is still open.');
      } else if (fit && fit.score(v.school).score >= 70 && value >= big &&
        (v.daysSinceConnect == null || v.daysSinceConnect > 21)) {
        push(v, 'Strategic school gone quiet', 'Reconnect — strong fit profile', 'quiet',
          'Strong-fit school (score ' + fit.score(v.school).score + ' of 100) worth ' + rs(value) + ', and ' +
          (v.lastAt ? 'the last connect was ' + ago(v.lastAt) + ' (over 21 days).' : 'no one has connected with it yet.'));
      }
    });
    return out;
  }

  /* ============================================================== market ==== */
  /* Observed competitive revenue only - what the team actually recorded a
   * school spending. Never an estimate of a competitor's total business. */
  function competitors(vs) {
    var schools = {};
    vs.forEach(function (v) { if (v.school) schools[v.school.id] = v.school; });
    var list = Object.keys(schools).map(function (k) { return schools[k]; });

    var out = [];
    U.groupBy(list.filter(function (s) { return s.competitor && s.competitor !== 'None'; }),
      function (s) { return s.competitor; }).forEach(function (rows, key) {
        out.push(competitorRow(key, rows));
      });

    /* Robobox counts a school as ours when a deal closed there, or the record
     * says the existing lab is ours. */
    var oursIds = {};
    vs.forEach(function (v) { if (v.status === 'Won' && v.school) oursIds[v.school.id] = true; });
    list.forEach(function (s) { if (s.existingLab === 'Robobox') oursIds[s.id] = true; });
    var ours = list.filter(function (s) { return oursIds[s.id]; });
    var row = competitorRow('Robobox', ours);
    row.us = true;
    row.observed = U.sum(vs.filter(function (v) { return v.status === 'Won'; }),
      function (v) { return v.closed || 0; });
    row.avg = ours.length ? row.observed / ours.length : 0;
    out.unshift(row);
    return out;
  }

  function competitorRow(key, schools) {
    var observed = U.sum(schools, function (s) { return s.labSpend || 0; });
    return {
      key: key, schools: schools, count: schools.length,
      students: U.sum(schools, function (s) { return s.students || 0; }),
      observed: observed, avg: schools.length ? observed / schools.length : 0,
      known: schools.filter(function (s) { return s.labSpend; }).length
    };
  }

  /* Lead source, with the conversions the spec names. Not called ROI - no
   * acquisition cost is collected, so no return can honestly be computed. */
  function leadSources(vs, schools) {
    var leadCount = {};
    (schools || []).forEach(function (sc) {
      var k = sc.leadSource || 'Not recorded';
      leadCount[k] = (leadCount[k] || 0) + 1;
    });
    var out = [];
    U.groupBy(vs, function (v) { return (v.school && v.school.leadSource) || 'Not recorded'; })
      .forEach(function (rows, key) {
        var g = rollup(key, rows);
        var leads = leadCount[key] != null ? leadCount[key]
          : U.uniq(rows.map(function (v) { return v.opp.schoolId; })).length;
        var open = rows.filter(function (v) { return v.status === 'Open'; });
        var qual = open.filter(function (v) { return v.qualified; });
        out.push(Object.assign(g, {
          leads: leads,
          qualifiedValue: U.sum(qual, function (v) { return v.current || 0; }),
          toOpportunity: leads ? (rows.length / leads) * 100 : null,
          toWin: leads ? (g.wonCount / leads) * 100 : null,
          revenuePerLead: leads ? g.closed / leads : 0,
          pipelinePerLead: leads ? g.pipeline / leads : 0
        }));
      });
    return U.sortBy(out, function (g) { return g.pipeline + g.closed; }, 'desc');
  }

  /* Boards, with the sales-cycle column the other group tables do not carry. */
  function segments(vs, dim, schools, schoolField) {
    var bySeg = {};
    if (schools && schoolField) {
      schools.forEach(function (sc) {
        var k = sc[schoolField] || '—';
        if (!bySeg[k]) bySeg[k] = [];
        bySeg[k].push(sc);
      });
    }
    return groupBy(vs, dim).map(function (g) {
      var won = g.rows.filter(function (v) { return v.status === 'Won'; });
      var segSchools = bySeg[g.key] ||
        U.uniq(g.rows.map(function (v) { return v.school; })).filter(Boolean);
      return Object.assign(g, {
        schools: segSchools.length,
        students: U.sum(segSchools, function (s) { return s.students || 0; }),
        avgDays: U.mean(won.map(function (v) { return v.daysToClose; })),
        avgWon: won.length ? U.sum(won, function (v) { return v.closed || 0; }) / won.length : null
      });
    });
  }

  /* ================================================================= win ==== */
  function salesSpeed(vs) {
    var days = vs.filter(function (v) { return v.status === 'Won'; })
      .map(function (v) { return v.daysToClose; })
      .filter(function (n) { return n != null; });
    return {
      n: days.length, avg: U.mean(days), fastest: percentile(days, 10),
      slowest: percentile(days, 90)
    };
  }

  /* The profile of a Robobox win. Refuses to answer on a small sample - a
   * "winning profile" from three deals is a story, not a finding. */
  var PROFILE_DIMS = ['board', 'region', 'offering', 'leadSource', 'stemLab', 'studentBand', 'owner', 'competitor'];

  function winningProfile(vs) {
    var won = vs.filter(function (v) { return v.status === 'Won'; });
    var need = cfg.minWinSample;
    if (won.length < need) {
      return { enough: false, have: won.length, need: need };
    }
    var traits = PROFILE_DIMS.map(function (dim) {
      var best = U.sortBy(groupBy(won, dim), function (g) { return g.count; }, 'desc')[0];
      if (!best) return null;
      return {
        dim: dim, label: DIMENSIONS[dim].label, value: best.key, n: best.count,
        share: (best.count / won.length) * 100
      };
    }).filter(Boolean);
    var deals = won.map(function (v) { return v.closed; }).filter(Boolean);
    return {
      enough: true, n: won.length, traits: traits, rows: won,
      dealLow: percentile(deals, 25), dealHigh: percentile(deals, 75),
      avgDays: U.mean(won.map(function (v) { return v.daysToClose; }))
    };
  }

  /* ------------------------------------------------------- the fit score ---
   * Rules-based today, data-driven the moment there are closed deals: each
   * factor scores a segment against the best-performing segment on the same
   * factor. The basis is reported so nobody mistakes one for the other. */
  var FIT = [
    { key: 'studentBand', w: 20, label: 'Student count' },
    { key: 'board', w: 15, label: 'Board' },
    { key: 'offering', w: 15, label: 'Opportunity type' },
    { key: 'stemLab', w: 15, label: 'STEM lab status' },
    { key: 'region', w: 10, label: 'Region' },
    { key: 'leadSource', w: 5, label: 'Lead source' },
    { key: 'contact', w: 10, label: 'Decision maker access' },
    { key: 'competition', w: 10, label: 'Competitive intensity' }
  ];

  function fitModel(vs) {
    var decided = vs.filter(function (v) { return v.status === 'Won' || v.status === 'Lost'; });
    var useWinRate = decided.length >= cfg.minWinSample;
    var tables = {};

    FIT.forEach(function (f) {
      if (f.key === 'contact' || f.key === 'competition') return;   // rules, not history
      var table = {}, best = 0;
      groupBy(vs, f.key).forEach(function (g) {
        var d = g.wonCount + g.lostCount;
        var score = useWinRate
          ? (d >= 3 ? g.wonCount / d : null)
          // No closed deals yet: rank on the pipeline the segment carries per
          // school, which is real recorded data rather than a guess.
          : (g.count >= 3 ? g.pipeline / g.count : null);
        if (score != null) { table[g.key] = score; if (score > best) best = score; }
      });
      tables[f.key] = { table: table, best: best };
    });

    function score(school) {
      if (!school) return { score: 0, reasons: [], parts: [] };
      var total = 0, parts = [];
      FIT.forEach(function (f) {
        var t = 0, note = null, seg = null;
        if (f.key === 'contact') {
          var cs = RB.store.contactsFor(school.id);
          var senior = cs.filter(function (c) { return /Trustee|CEO|Director|Principal|Owner/i.test(c.role || ''); });
          t = senior.length ? 1 : cs.length ? 0.5 : 0;
          seg = senior.length ? 'Senior contact on file' : cs.length ? 'Contact on file' : 'No contact yet';
        } else if (f.key === 'competition') {
          t = !school.competitor || school.competitor === 'None' ? 1
            : school.competitor === 'Other' ? 0.6 : 0.35;
          seg = !school.competitor || school.competitor === 'None' ? 'No competitor on site' : school.competitor + ' incumbent';
        } else {
          seg = schoolTrait(school, f.key);
          var tb = tables[f.key];
          t = tb && tb.best && tb.table[seg] != null ? tb.table[seg] / tb.best : 0.5;
          if (!tb || tb.table[seg] == null) note = 'no history';
        }
        var got = t * f.w;
        total += got;
        parts.push({ label: f.label, weight: f.w, got: got, segment: seg, note: note });
      });
      var top = U.sortBy(parts, function (p) { return p.got / p.weight; }, 'desc')
        .filter(function (p) { return p.got / p.weight >= 0.7; }).slice(0, 3);
      return {
        score: Math.round(total), parts: parts,
        reasons: top.map(function (p) { return p.segment; }),
        why: top.length
          ? 'Matches Robobox’s strongest segment on ' +
          top.map(function (p) { return p.label.toLowerCase() + ' (' + p.segment + ')'; }).join(', ')
          : 'No strong match with what Robobox has sold so far'
      };
    }

    return {
      score: score, basis: useWinRate ? 'win rate' : 'pipeline per school',
      useWinRate: useWinRate, decided: decided.length, need: cfg.minWinSample
    };
  }

  /* A school's value on a fit factor. */
  function schoolTrait(school, key) {
    if (key === 'studentBand') return studentBand(school.students);
    if (key === 'stemLab') return school.stemLab || (school.existingLab === 'None' ? 'No' : school.existingLab === "Don't Know" ? 'Not known' : 'Yes');
    if (key === 'offering') {
      var os = RB.store.opportunitiesFor(school.id);
      return (os[0] && os[0].offering) || 'Not set';
    }
    return school[key] || 'Not recorded';
  }

  function studentBand(n) {
    if (!n) return 'Not recorded';
    if (n < 500) return 'Under 500';
    if (n < 1500) return '500–1,500';
    if (n < 3000) return '1,500–3,000';
    return '3,000+';
  }

  /* Schools that look like the ones Robobox wins, ranked. Excludes anything
   * already won - a lookalike list is for where to sell next. */
  function lookalikes(vs, fit, schools) {
    var byId = {}, wonAt = {};
    (schools || []).forEach(function (sc) { byId[sc.id] = sc; });
    vs.forEach(function (v) {
      if (v.school) byId[v.school.id] = v.school;
      if (v.status === 'Won') wonAt[v.opp.schoolId] = true;
    });
    var avg = avgLabValue().value;
    var best = {};
    vs.forEach(function (v) {
      if (v.status === 'Lost' || !v.school) return;
      var cur = best[v.school.id];
      if (!cur || (v.current || 0) > cur) best[v.school.id] = v.current || 0;
    });
    return U.sortBy(Object.keys(byId).filter(function (id) { return !wonAt[id]; })
      .map(function (id) {
        var s = byId[id], f = fit.score(s);
        return {
          school: s, fit: f.score, why: f.why, parts: f.parts,
          value: best[id] || avg,
          action: f.score >= 75 ? 'Prioritise' : f.score >= 55 ? 'Work it' : 'Lower priority'
        };
      }), function (r) { return r.fit * 1000 + (r.value || 0) / 1e6; }, 'desc');
  }

  return {
    V: V, STAGES: STAGES, KIT_BANDS: KIT_BANDS,
    salesYears: salesYears, currentSalesYear: currentSalesYear,
    OFFERING_ALIAS: OFFERING_ALIAS, OFFERING_RETIRED: OFFERING_RETIRED, offeringOf: offeringOf, RANK: RANK, CLOSED: CLOSED, suggestStage: suggestStage, inPlay: inPlay, placeFlag: placeFlag, placeCheck: placeCheck, geoNote: geoNote, geoFromNote: geoFromNote, userNotes: userNotes, schoolPin: schoolPin, distText: distText, kmBetween: kmBetween, leads: leads, leadView: leadView, leadOwners: leadOwners, callerScore: callerScore, LEAD_ROUTE: LEAD_ROUTE, DIMENSIONS: DIMENSIONS,
    connectsFor: connectsFor, view: view, views: views, invalidate: invalidate,
    tasks: tasks, calendar: calendar, scorecard: scorecard, RANGES: RANGES,
    funnel: funnel, commercialFunnel: commercialFunnel, groupBy: groupBy, rollup: rollup,
    attention: attention, inRange: inRange, dayActivity: dayActivity, ownerOf: ownerOf,
    QUAL: QUAL, FIT: FIT, config: config, setConfig: setConfig, percentile: percentile,
    avgLabValue: avgLabValue, highValue: highValue, qualificationGap: qualificationGap,
    CATALOGUE: CATALOGUE, priceLines: priceLines, activities: activities, setActivities: setActivities, prices: prices, setPrice: setPrice,
    priceFor: priceFor, floorFor: floorFor, listValue: listValue,
    business: business, stageBoard: stageBoard, performance: performance, advancedIn: advancedIn,
    journey: journey, health: health, stageOf: stageOf, STAGE_ALIAS: STAGE_ALIAS,
    PERFORMANCE: PERFORMANCE, performanceOf: performanceOf, topSteps: topSteps,
    TARGETS: TARGETS, targetOwners: targetOwners, productTargets: productTargets,
    allTargets: allTargets, unitPrice: unitPrice, unattributed: unattributed,
    blockerRisk: blockerRisk, needsAttention: needsAttention, competitors: competitors,
    leadSources: leadSources, segments: segments, salesSpeed: salesSpeed,
    winningProfile: winningProfile, fitModel: fitModel, lookalikes: lookalikes,
    studentBand: studentBand, schoolTrait: schoolTrait, MODE_COLUMNS: MODE_COLUMNS
  };
})();
