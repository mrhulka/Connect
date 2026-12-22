window.RB = window.RB || {};

RB.connectForm = (function () {
  'use strict';

  var U = RB.util, M = RB.model, UI = RB.ui, V = RB.model.V;
  var d = null;   // draft carried across the steps of one connect

  function open(preset) {
    d = Object.assign({ kind: null, schoolId: null, opportunityId: null, contactId: null },
      preset || {});
    if (RB.auth.user().role === 'caller') return stepCall();
    startFix();
    if (d.takeLead) return takeLead(d.takeLead);
    if (d.opportunityId) {
      // Opened from a deal (a task's Connect button): the connect belongs to
      // that deal's school - for its contacts, the saved record, and the
      // location check against the school's pin.
      var o = RB.store.opportunityById(d.opportunityId);
      d.schoolId = d.schoolId || (o && o.schoolId) || null;
      d.kind = 'Existing'; return needPin() ? stepSchoolPin(stepConnect) : stepConnect();
    }
    if (d.schoolId) { d.kind = 'Existing'; return stepPickOpportunity(); }
    stepKind();
  }

  /* The school this draft is about, whichever path got us here: typed on a
   * new lead, or picked from the database on an existing one. */
  function draftSchool() {
    return d.school || RB.store.schoolById(d.schoolId) || {};
  }

  function shell(title, body, onMount) {
    return UI.modal(title, body, {
      onMount: function (host) {
        UI.bindDatePickers(host);
        if (onMount) onMount(host);
      }
    });
  }

  function owners() {
    return RB.store.users().filter(function (u) { return u.ownerKey; })
      .map(function (u) { return { value: u.ownerKey, label: u.name }; });
  }

  /* ------------------------------------------------------------- entry */
  function stepKind() {
    shell('Log a Connect',
      '<div class="cx-step"><h3>Which is it?</h3>' +
      UI.choice('kind', [
        { value: 'New', label: 'New School Connect', sub: 'Create and convert a new school lead' },
        { value: 'Existing', label: 'Existing School Connect', sub: 'Grow an opportunity at a school we know' }
      ], d.kind) + '</div>',
      function (host) {
        UI.bindChoices(host, function (_, v) {
          d.kind = v;
          v === 'New' ? stepNewLead() : stepSearchSchool();
        });
      });
  }

  /* ============================================ where it was saved ==== */
  /* The phone's position is taken when the form opens and saved with the
   * connect. A school with no location is first searched on OpenStreetMap
   * and set. A visit saved over 200 m from the school (not a call, WhatsApp or email) asks if they are away,
   * then why; location off or a connect dated another day also asks why. */
  var fix = null, fixDone = true, picked = null;
  var WHY = ['Logging after leaving the school', 'Met them at another place', 'Phone location is wrong',
             'Location is off on my phone', 'Other'];

  function startFix() {
    fix = null; picked = null;
    fixDone = !(navigator.geolocation && window.isSecureContext !== false);
    if (fixDone) return;
    navigator.geolocation.getCurrentPosition(function (p) {
      fix = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6),
              acc: Math.round(p.coords.accuracy), at: new Date().toISOString() };
      fixDone = true;
    }, function () { fixDone = true; }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    setTimeout(function () { fixDone = true; }, 16000);
  }

  function schoolName() {
    var s = d.schoolId ? RB.store.schoolById(d.schoolId) : d.school;
    return (s && s.name) || '';
  }

  /* The school has no location yet (and none was picked in this connect). */
  function needPin() { return !!M.placeFlag(d.schoolId, '', null, null, picked).askPin; }

  /* Place search on OpenStreetMap data, two ways at once: Photon matches
   * partial and misspelt names, Nominatim matches full addresses. Searches on
   * a tap or Enter, never per keystroke (the free services allow about one
   * request a second). Many Indian schools are not on OpenStreetMap at all,
   * so any pick can be moved on the map, and a school that is not listed is
   * placed by searching its area and tapping the spot. */
  /* Google Places, when a key is set in config.js on the server (never in
   * the code repository). With Google on, the pin map is a Google map too:
   * Google's terms do not allow its results on another company's map. */
  function gkey() { return (window.RB_CONFIG || {}).googleMapsKey; }
  var gmaps = null;
  function loadGoogle() {
    if (!gmaps) gmaps = new Promise(function (ok, no) {
      window.__rbGoogle = function () { ok(window.google.maps); };
      var js = document.createElement('script');
      js.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(gkey()) +
        '&v=weekly&loading=async&libraries=places&callback=__rbGoogle';
      js.onerror = function () { gmaps = null; no(); };
      document.head.appendChild(js);
    });
    return gmaps;
  }
  function googlePlaces(text) {
    if (!gkey()) return Promise.resolve([]);
    return loadGoogle().then(function (g) {
      var req = { textQuery: text, fields: ['displayName', 'formattedAddress', 'location'], region: 'in', maxResultCount: 6 };
      if (fix) req.locationBias = { lat: fix.lat, lng: fix.lng };
      return g.places.Place.searchByText(req);
    }).then(function (r) {
      return (r.places || []).map(function (p) {
        return { lat: +p.location.lat().toFixed(6), lng: +p.location.lng().toFixed(6), src: 'google',
                 name: p.displayName + ', ' + p.formattedAddress };
      });
    }).catch(function () { return []; });
  }

  /* Ola Maps place search, when olaMapsKey is set in config.js on the server. */
  function olaPlaces(text) {
    var key = (window.RB_CONFIG || {}).olaMapsKey;
    if (!key) return Promise.resolve([]);
    return fetch('https://api.olamaps.io/places/v1/autocomplete?input=' + encodeURIComponent(text) +
      (fix ? '&location=' + fix.lat + ',' + fix.lng : '') + '&api_key=' + encodeURIComponent(key))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        return (j.predictions || j.results || []).filter(function (p) { return p.geometry && p.geometry.location; }).map(function (p) {
          var ll = p.geometry.location;
          return { lat: +(+ll.lat).toFixed(6), lng: +(+ll.lng).toFixed(6), src: 'ola',
                   name: p.formatted_address ? [p.name, p.formatted_address].filter(Boolean).join(', ') : (p.description || p.name) };
        });
      }).catch(function () { return []; });
  }

  function searchPlaces(text) {
    var t = encodeURIComponent(text);
    var photon = fetch('https://photon.komoot.io/api/?limit=8&lang=en' + (fix ? '&lat=' + fix.lat + '&lon=' + fix.lng : '') + '&q=' + t)
      .then(function (r) { return r.json(); })
      .then(function (j) {
        return (j.features || []).filter(function (f) { return f.properties.countrycode === 'IN'; }).map(function (f) {
          var p = f.properties;
          return { lat: +(+f.geometry.coordinates[1]).toFixed(6), lng: +(+f.geometry.coordinates[0]).toFixed(6), src: 'osm',
                   name: U.uniq([p.name, p.street, p.district, p.locality, p.city, p.county, p.state].filter(Boolean)).join(', ') };
        });
      }).catch(function () { return []; });
    var near = fix ? '&viewbox=' + (fix.lng - 0.5) + ',' + (fix.lat + 0.5) + ',' + (fix.lng + 0.5) + ',' + (fix.lat - 0.5) : '';
    var nomi = fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&limit=6' + near + '&q=' + t)
      .then(function (r) { return r.json(); })
      .then(function (rows) {
        return rows.map(function (r) { return { lat: +(+r.lat).toFixed(6), lng: +(+r.lon).toFixed(6), name: r.display_name, src: 'osm' }; });
      }).catch(function () { return []; });
    return Promise.all([googlePlaces(text), olaPlaces(text), photon, nomi]).then(function (all) {
      return all[0].concat(all[1], all[2], all[3]).filter(function (h, i, all) {   // the same place from both: keep the first
        return !all.slice(0, i).some(function (x) { return M.kmBetween(x, h) < 0.05; });
      }).slice(0, 10);
    });
  }

  var leaflet = null;
  function loadLeaflet() {
    if (!leaflet) leaflet = new Promise(function (ok, no) {
      var css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css';
      document.head.appendChild(css);
      var js = document.createElement('script');
      js.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js';
      js.onload = function () { ok(window.L); };
      js.onerror = function () { leaflet = null; no(); };
      document.head.appendChild(js);
    });
    return leaflet;
  }

  /* A map in `box` centred on `at`; tapping it or dragging the pin calls onMove. */
  function pinMap(box, at, zoom, withPin, onMove) {
    box.innerHTML = '<div class="pin-map"></div><p class="muted">' +
      (withPin ? 'Not quite right? Drag the pin onto the school.' : 'Zoom in and tap the school on the map.') + '</p>';
    var el = box.firstChild;
    var leafletMap = function () { return loadLeaflet().then(function (L) {
      var map = L.map(el).setView([at.lat, at.lng], zoom), pin = null;
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
      function put(ll, quiet) {
        if (!pin) {
          pin = L.marker(ll, { draggable: true }).addTo(map);
          pin.on('dragend', function () { onMove(pin.getLatLng()); });
        } else pin.setLatLng(ll);
        if (!quiet) onMove(L.latLng(ll));
      }
      if (withPin) put([at.lat, at.lng], true);
      map.on('click', function (e) { put(e.latlng); });
    }); };
    var googleMap = function () { return loadGoogle().then(function (g) {
      // Map / Satellite switch: a school is often easier to spot from above.
      var map = new g.Map(el, { center: { lat: at.lat, lng: at.lng }, zoom: zoom, clickableIcons: false,
        streetViewControl: false, fullscreenControl: false, mapTypeControl: true }), pin = null;
      var plain = function (ll) { return { lat: ll.lat(), lng: ll.lng() }; };
      function put(ll, quiet) {
        if (!pin) {
          pin = new g.Marker({ position: ll, map: map, draggable: true });
          pin.addListener('dragend', function () { onMove(plain(pin.getPosition())); });
        } else pin.setPosition(ll);
        if (!quiet) onMove(plain(pin.getPosition()));
      }
      if (withPin) put({ lat: at.lat, lng: at.lng }, true);
      map.addListener('click', function (e) { put(e.latLng); });
    }); };
    (gkey() ? googleMap().catch(leafletMap) : leafletMap()).catch(function () { box.innerHTML = '<p class="muted">The map did not load. Check the internet, then search again.</p>'; });
  }

  function mapSearch(host, query, onPick) {
    host.innerHTML = '<div class="pin-search"><input class="input" id="pin-q" type="search" placeholder="School name and area" value="' + U.esc(query || '') + '">' +
      '<button type="button" class="btn btn-sm" id="pin-go">Search</button></div>' +
      '<div id="pin-list" class="pin-list"></div><div id="pin-map"></div>' +
      '<div class="pin-other"><button type="button" class="btn btn-ghost btn-sm" id="pin-tap">Not in the list? Pick it on the map</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="pin-here">Use where I am now</button></div>';
    var q = host.querySelector('#pin-q'), list = host.querySelector('#pin-list'), box = host.querySelector('#pin-map'), hits = [];
    var who = RB.auth.user().name, today = U.fmtDate(U.iso(U.today()));
    function set(p) { picked = p; if (onPick) onPick(p); }
    function moved(name, src) {
      return function (ll) { set({ lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6), name: name, src: src }); };
    }
    function show(p) {
      list.innerHTML = '';
      set(p);
      pinMap(box, p, 17, true, moved(p.name, p.src));
      box.insertAdjacentHTML('afterbegin', '<p><b>' + U.esc(p.name) + '</b></p>');
    }
    function go() {
      if (!q.value.trim()) return UI.toast('Type the school name.');
      list.innerHTML = '<p class="muted">Searching the map…</p>';
      searchPlaces(q.value.trim()).then(function (rows) {
        hits = rows;
        list.innerHTML = rows.length ? rows.map(function (r, i) {
          return '<button type="button" class="pin-hit" data-i="' + i + '">' + U.esc(r.name) + '</button>';
        }).join('') + (rows.some(function (r) { return r.src === 'google'; }) ? '<p class="muted small">Powered by Google</p>' : '') +
          (rows.some(function (r) { return r.src === 'ola'; }) ? '<p class="muted small">Results include Ola Maps</p>' : '')
          : '<p class="muted">Not found. Search just the area (e.g. "Naupada Thane"), or pick it on the map.</p>';
        list.querySelectorAll('[data-i]').forEach(function (b) {
          b.addEventListener('click', function () { show(hits[+b.getAttribute('data-i')]); });
        });
      });
    }
    host.querySelector('#pin-go').addEventListener('click', go);
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    host.querySelector('#pin-tap').addEventListener('click', function () {
      // Start where the salesperson is, else at the first result (often the area), else Mumbai.
      var at = fix || hits[0] || { lat: 19.076, lng: 72.8777 };
      list.innerHTML = '';
      pinMap(box, at, fix || hits[0] ? 16 : 11, false, moved('Pinned on the map by ' + who + ', ' + today, 'map'));
    });
    host.querySelector('#pin-here').addEventListener('click', function () {
      if (!fix) return UI.toast('Your location is not available. Turn location on for this website.');
      show({ lat: fix.lat, lng: fix.lng, name: 'Where ' + who + ' stood, ' + today, src: 'here' });
    });
    if (query) go();
  }

  /* An existing school with no location: setting it is the first step. */
  function stepSchoolPin(next) {
    var s = RB.store.schoolById(d.schoolId) || {};
    shell(s.name + ' · location',
      '<div class="cx-step"><h3>First, set this school\'s location</h3>' +
      '<p class="muted">Pick the school from the results, or tap it on the map. This is done once; every connect after is checked against it.</p>' +
      '<div id="loc"></div></div>' +
      '<div class="modal-actions"><button type="button" id="loc-next" class="btn btn-primary btn-lg btn-block" disabled>Continue</button></div>',
      function (host) {
        var btn = host.querySelector('#loc-next');
        mapSearch(host.querySelector('#loc'), [s.name, s.location].filter(Boolean).join(', '), function () { btn.disabled = false; });
        btn.addEventListener('click', next);
      });
  }

  /* Fallback at save, for any way into the form that skipped the steps above. */
  function pinBox(why) {
    why.innerHTML = '<div class="cx-step place-why is-pin"><h3>Set this school\'s location</h3><div id="loc"></div></div><div id="place-ask"></div>';
    mapSearch(why.querySelector('#loc'), schoolName());
  }

  /* True when the save can go ahead, with d.place set. False while it waits
   * for the phone, or when it has asked a question in the form. */
  function placeOk(f, form) {
    if (!fixDone) {
      UI.toast('Getting your location…');
      setTimeout(function () { form.requestSubmit(); }, 800);
      return false;
    }
    var need = M.placeFlag(d.schoolId, f.mode, f.date, fix, picked);
    var why = form.querySelector('#place-why');
    if (need && need.askPin) {
      if (!why.querySelector('#pin-q')) pinBox(why);
      why.scrollIntoView({ block: 'center', behavior: 'smooth' });
      UI.toast('Set the school\'s location, then save again.');
      return false;
    }
    if (need && need.flag && !why.querySelector('[name="placeReason"]')) {
      var away = need.flag === 'away', host = why.querySelector('#place-ask') || why;
      host.innerHTML = '<div class="cx-step place-why"><h3>' + U.esc(
        need.flag === 'none' ? 'We could not get your location. Turn location on for this website, or tell us why.'
        : need.flag === 'late' ? 'This connect is dated ' + U.fmtDate(f.date) + ', not today. Why is it being logged later?'
        : 'You are about ' + M.distText(need.km) + ' from the school. Are you away from the school?') + '</h3>' +
        (away ? UI.choice('awayChoice', [
          { value: 'away', label: 'Yes, I am away', sub: 'Tell us why' },
          { value: 'here', label: 'No, I am at the school', sub: 'My phone\'s location is off' }
        ], null) : '') +
        '<div class="field-row" id="place-reason"' + (away ? ' hidden' : '') + '>' +
        UI.field('Reason', UI.select('placeReason', WHY, null, { placeholder: 'Select' })) +
        UI.field('Details', '<input class="input" name="placeNote" placeholder="Optional, required for Other">') + '</div></div>';
      UI.bindChoices(host, function (n, v) { host.querySelector('#place-reason').hidden = v !== 'away'; });
      host.scrollIntoView({ block: 'center', behavior: 'smooth' });
      UI.toast(away ? 'Are you away from the school? Answer, then save again.' : 'Tell us why, then save again.');
      return false;
    }
    var atSchool = need && need.flag === 'away' && f.awayChoice === 'here';
    if (need && need.flag === 'away' && !f.awayChoice) { UI.toast('Are you away from the school?'); return false; }
    if (need && need.flag && !atSchool && !f.placeReason) { UI.toast('Pick a reason.'); return false; }
    if (need && need.flag && !atSchool && f.placeReason === 'Other' && !String(f.placeNote || '').trim()) { UI.toast('Write the reason.'); return false; }
    d.place = fix ? Object.assign({}, fix) : {};
    if (picked) {
      d.place.school = picked;
      // The coordinates go on the school record too: a new school carries
      // them when it is created; an existing one is re-sent with them. The
      // server keeps them once it has lat/lng columns on schools, and drops
      // them quietly until then (the connect above holds them either way).
      var geo = { lat: picked.lat, lng: picked.lng, locationSource: picked.src };
      if (!d.schoolId && d.school) Object.assign(d.school, geo);
      var s = d.schoolId && RB.store.schoolById(d.schoolId);
      if (s) { Object.assign(s, geo); RB.store.send({ type: 'school_add', school: s }).catch(function () {}); }
    }
    if (need && need.flag) Object.assign(d.place, need, { reason: atSchool ? 'Says they are at the school'
      : f.placeReason === 'Other' ? f.placeNote.trim() : f.placeReason + (f.placeNote ? ' - ' + f.placeNote.trim() : '') });
    return true;
  }

  function placeField() { return d.place && Object.keys(d.place).length ? { geo: d.place } : {}; }

  /* ====================================================== CALLER ==== */
  /* The Robobox Caller's call to a new school: name, region, outcome. A
   * rejection ends there; a callback stays with her on a date; anything else
   * goes to the region's salespeople as a lead, with the meeting and contact. */
  var CALLBACK = 'To confirm in a few days';

  function stepCall() {
    var me = RB.auth.user(), today = U.iso(U.today());
    var lead = d.leadId ? RB.store.leadById(d.leadId) : null;
    var school = lead ? RB.store.schoolById(lead.schoolId) : null;
    shell(lead ? 'Call again · ' + school.name : 'Log a call',
      '<form id="f">' +
      (lead ? '' : UI.field('Name of the school', '<input class="input" name="name" required autocomplete="off">') +
        '<div id="dupe"></div>') +
      '<div class="field-row">' +
      UI.field('Location', UI.select('region', V.region, school ? school.region : null, { placeholder: 'Select', required: true })) +
      UI.field('Outcome', UI.select('response', V.response, null, { placeholder: 'Select', required: true })) +
      '</div>' +
      '<div id="more"></div>' +
      UI.field('Notes', '<input class="input" name="notes" placeholder="Optional">') +
      '<div class="modal-actions"><button type="submit" class="btn btn-primary btn-lg btn-block">Save call</button></div>' +
      '</form>',
      function (host) {
        var f = host.querySelector('#f'), more = host.querySelector('#more'), blocked = false;

        // The salespeople's day, so a meeting is not booked over another one.
        function calendarFor(owners, date) {
          if (!date || !owners.length) return '';
          return '<div class="cal-peek">' + owners.map(function (u) {
            var items = M.calendar(u.id, date, 1)[0].items;
            return '<div><strong>' + U.esc(u.name) + '</strong> on ' + U.esc(U.fmtDate(date)) + ': ' +
              (items.length ? items.map(function (t) {
                // Times and what is booked, not the deals behind them.
                return U.esc((t.due ? t.due.slice(11, 16) + ' ' : '') + (t.leadId ? 'Meeting (new lead)' : String(t.title).split(' — ')[0]));
              }).join(' · ') : '<span class="muted">nothing booked</span>') + '</div>';
          }).join('') + '</div>';
        }

        function draw() {
          var v = UI.values(f), r = v.response;
          if (!r || r === 'Rejected') { more.innerHTML = ''; return; }
          if (r === CALLBACK) {
            more.innerHTML = '<div class="field-row">' +
              UI.field('Call back on', '<input class="input" type="date" name="date" min="' + today + '" required value="' + U.esc(v.date || '') + '">') +
              UI.field('Time', '<input class="input" type="time" name="time" value="' + U.esc(v.time || '') + '">') +
              '</div><p class="field-hint">Stays with you; it shows in your calls and calendar on that day.</p>';
            return;
          }
          var owners = M.leadOwners(v.region);
          var meeting = r === 'Meeting Fixed';
          more.innerHTML = '<div class="field-row">' +
            UI.field(meeting ? 'Meeting date' : 'Follow-up date', '<input class="input" type="date" name="date" min="' + today + '"' +
              (meeting ? ' required' : '') + ' value="' + U.esc(v.date || '') + '">') +
            UI.field('Time', '<input class="input" type="time" name="time"' + (meeting ? ' required' : '') + ' value="' + U.esc(v.time || '') + '">') +
            '</div><div class="field-row">' +
            UI.field('Contact person', '<input class="input" name="contactName" required value="' + U.esc(v.contactName || '') + '">') +
            UI.field('Phone', '<input class="input" type="tel" name="contactPhone" required inputmode="tel" value="' + U.esc(v.contactPhone || '') + '">') +
            '</div>' +
            '<p class="field-hint">' + (owners.length
              ? 'Goes to ' + U.esc(owners.map(function (u) { return u.name; }).join(' and ')) +
                (owners.length > 1 ? '. Both see it; whoever acts first owns it.' : '.')
              : v.region ? 'Nobody is set up for ' + U.esc(v.region) + ' yet; the CEO sees it in Leads.' : 'Pick a location to see who it goes to.') + '</p>' +
            calendarFor(owners, v.date);
        }
        f.addEventListener('change', function (e) {
          if (/^(region|response|date)$/.test(e.target.name)) draw();
        });

        // New schools only: an existing school belongs to the sales team.
        var name = f.querySelector('[name=name]'), dupe = host.querySelector('#dupe');
        if (name) name.addEventListener('input', U.debounce(function () {
          var t = name.value.trim().toLowerCase();
          var hit = t.length > 2 && RB.store.schools().filter(function (s) {
            return s.name.toLowerCase().indexOf(t) !== -1;
          })[0];
          var hitLead = hit && RB.store.leads().filter(function (l) { return l.schoolId === hit.id; })[0];
          blocked = !!hit && !hitLead && hit.name.trim().toLowerCase() === t;
          dupe.innerHTML = !hit ? '' : hitLead
            ? '<div class="prev-connect"><div class="pc-label">Already called</div>' + U.esc(hit.name) +
              ' <button type="button" class="btn btn-sm" data-again="' + U.esc(hitLead.id) + '">Call again</button></div>'
            : '<div class="prev-connect"><div class="pc-label">Existing school</div>' + U.esc(hit.name) +
              ' is already in the app. The sales team calls existing schools.</div>';
          var b = dupe.querySelector('[data-again]');
          if (b) b.addEventListener('click', function () { d.leadId = b.getAttribute('data-again'); stepCall(); });
        }, 200));

        f.addEventListener('submit', function (e) {
          e.preventDefault();
          if (blocked) return UI.toast('That school is already with the sales team.');
          var v = UI.values(f), r = v.response;
          var at = v.date ? v.date + 'T' + (v.time || '11:00') + ':00' : null;
          if (school && school.region !== v.region) RB.store.updateSchool(school.id, { region: v.region });
          RB.store.addLead(school ? { id: school.id } : { name: v.name.trim(), region: v.region, leadSource: 'Robobox Caller', ownerKey: null },
            v.contactName ? { name: v.contactName, phone: v.contactPhone || null } : null, {
              opportunityId: d.leadId || null, by: me.id, kind: lead ? 'Reconnect' : 'New', mode: 'Call',
              response: r, notes: v.notes || null,
              nextAction: r === 'Rejected' ? null : r === CALLBACK ? 'Call back' : r === 'Meeting Fixed' ? 'Meeting' : (at ? 'Follow-up' : null),
              nextActionAt: r === 'Rejected' ? null : at,
              nextActionOwner: r === CALLBACK ? me.ownerKey : null,
              at: today + 'T' + new Date().toTimeString().slice(0, 8)
            });
          var to = M.leadOwners(v.region).map(function (u) { return u.name; }).join(' and ');
          UI.closeModal();
          UI.toast(r === 'Rejected' ? 'Saved as rejected.' : r === CALLBACK ? 'Saved. Call back on ' + U.fmtDate(v.date) + '.'
            : 'Saved' + (to ? ' and sent to ' + to : '') + '.');
          RB.app.refresh();
        });
      });
  }

  /* A salesperson acts on a lead: the New School Connect, filled in with what
   * the caller has, on the school she created. Saving makes it their deal. */
  function takeLead(id) {
    var l = RB.store.leadById(id);
    if (!l) return UI.toast('Someone has already taken this lead.');
    d = { kind: 'New', leadId: id, schoolId: l.schoolId, school: Object.assign({}, RB.store.schoolById(l.schoolId)) };
    stepNewLead();
  }

  /* ============================================ NEW SCHOOL CONNECT ==== */
  /* 1. Create new school lead — the name is typed, not searched. */
  function stepNewLead() {
    var pre = d.leadId ? d.school : {};
    shell(d.leadId ? 'Take lead · ' + pre.name : 'New school lead',
      '<form id="f">' +
      '<div class="field-row">' +
      UI.field('School name', '<input class="input" name="name" required autofocus autocomplete="off" value="' + U.esc(pre.name || '') + '">') +
      (needPin() ? '' : UI.field('Location', '<input class="input" name="location" required value="' + U.esc(pre.location || '') + '">')) +
      '</div>' +
      (needPin() ? UI.field('Location on the map', '<div id="loc"></div><input type="hidden" name="location" value="' + U.esc(pre.location || '') + '">') : '') +
      '<div class="field-row">' +
      UI.field('Sales region', UI.select('region', V.region, pre.region || null, { placeholder: 'Select', required: true })) +
      UI.field('Board', UI.select('board', V.board, null, { placeholder: 'Select', required: true })) +
      UI.field('Student count', '<input class="input" type="number" name="students" min="0" step="1" inputmode="numeric">') +
      '</div>' +
      '<div class="field-row">' +
      UI.field('Lead source', UI.select('leadSource', d.leadId ? ['Robobox Caller'].concat(V.leadSource) : V.leadSource,
        pre.leadSource || null, { placeholder: 'Select', required: true })) +
      UI.field('Referral person', '<input class="input" name="referredBy" placeholder="Only if referred">') +
      '</div>' +
      '<div id="dupe"></div>' +
      '<div class="modal-actions"><button type="submit" class="btn btn-primary btn-lg btn-block">Continue</button></div>' +
      '</form>',
      function (host) {
        var f = host.querySelector('#f'), dupe = host.querySelector('#dupe');
        var loc = host.querySelector('#loc');
        // The area (the result minus its first part) is the school's location text.
        if (loc) mapSearch(loc, pre.name ? [pre.name, pre.location].filter(Boolean).join(', ') : '', function (p) {
          f.querySelector('[name=location]').value = (p.src === 'osm' || p.src === 'google' || p.src === 'ola') ? p.name.split(', ').slice(1, 3).join(', ') : (f.querySelector('#pin-q').value.trim());
        });
        // A school exists once — warn before a second record is created.
        f.querySelector('[name=name]').addEventListener('input', U.debounce(function () {
          var t = this.value.trim();
          if (d.leadId) return;   // the school is the lead's own
          var hit = t.length > 2 && RB.store.schools().filter(function (s) {
            return s.name.toLowerCase().indexOf(t.toLowerCase()) !== -1;
          })[0];
          if (hit && RB.store.isLeadSchool(hit.id)) {
            dupe.innerHTML = '<div class="prev-connect"><div class="pc-label">A Robobox Caller lead</div>' +
              U.esc(hit.name) + ' was set up by the Robobox Caller. If it was sent to you, take it from Leads.</div>';
            return;
          }
          dupe.innerHTML = hit
            ? '<div class="prev-connect"><div class="pc-label">Already on file</div>' +
            U.esc(hit.name) + ' — ' + U.esc(hit.location || '') +
            '. <button type="button" class="btn btn-sm" data-use="' + U.esc(hit.id) + '">Use that school</button></div>'
            : '';
          var b = dupe.querySelector('[data-use]');
          if (b) b.addEventListener('click', function () {
            d.schoolId = b.getAttribute('data-use'); d.kind = 'Existing'; stepPickOpportunity();
          });
        }, 200));

        f.addEventListener('submit', function (e) {
          e.preventDefault();
          if (needPin()) return UI.toast('Search the school on the map and pick it.');
          var v = UI.values(this);
          d.school = {
            name: v.name, location: v.location, region: v.region, board: v.board,
            students: v.students ? Number(v.students) : null,
            leadSource: v.leadSource || null,
            referredBy: v.referredBy || null,
            ownerKey: RB.auth.user().ownerKey
          };
          stepStemLab();
        });
      });
  }

  /* 2. Does a STEM lab already exist? */
  function stepStemLab() {
    shell(d.school.name + ' · existing lab',
      '<div class="cx-step"><h3>Does a STEM lab already exist?</h3>' +
      UI.choice('stemLab', [
        { value: 'Yes', label: 'Yes', sub: 'Capture who runs it and what they spend' },
        { value: 'No', label: 'No', sub: 'Straight to the opportunity' }
      ], null) + '</div>',
      function (host) {
        UI.bindChoices(host, function (_, v) {
          d.school.stemLab = v;
          v === 'Yes' ? stepLabProfile() : stepOpportunity();
        });
      });
  }

  /* 2a. Existing lab profile. */
  function stepLabProfile() {
    shell(d.school.name + ' · existing lab profile',
      '<form id="f">' +
      UI.field('Competition name', UI.select('competitor', V.competitor2, null, { placeholder: 'Select', required: true })) +
      '<div class="field-row">' +
      UI.field('Type of lab', UI.select('labType', V.labType, null, { placeholder: 'Select' })) +
      UI.field('Spend on existing lab (₹)', '<input class="input" type="number" name="labSpend" min="0" step="any" inputmode="decimal">') +
      '</div>' +
      '<div class="modal-actions"><button type="submit" class="btn btn-primary btn-lg btn-block">Continue</button></div>' +
      '</form>',
      function (host) {
        host.querySelector('#f').addEventListener('submit', function (e) {
          e.preventDefault();
          var v = UI.values(this);
          d.school.competitor = v.competitor;
          d.school.existingLab = 'Competitor';
          d.school.labType = v.labType || null;
          d.school.labSpend = v.labSpend ? Number(v.labSpend) : null;
          stepOpportunity();
        });
      });
  }

  function submitAllConnects() {
    if (d.school && !d.schoolId) d.schoolId = RB.store.addSchool(d.school).id;
    else if (d.leadId) RB.store.updateSchool(d.schoolId, d.school);

    var createdOppIds = [];
    var primaryForm = null;

    // 1. Create or update all selected opportunities from the queue
    d.opportunityQueue.forEach(function (oppItem, index) {
      var f = oppItem.formData || {};
      if (index === 0) primaryForm = f; // Capture primary form data for the shared connect log

      var fields = Object.assign({
        schoolId: d.schoolId,
        ownerKey: RB.auth.user().ownerKey,
        offering: oppItem.offering,
        variant: oppItem.variant || null,
        initialPotential: oppItem.initialPotential,
        expectedClosure: f.expectedClosure || null,
        probability: f.probability ? Number(f.probability) : null,
        stage: f.stage || null,
        salesYear: f.salesYear || null
      }, oppItem);
      // The lead becomes the first deal, so the caller's calls are on it.
      var opp = (index === 0 && d.leadId && RB.store.takeLead(d.leadId, fields)) ||
        RB.store.addOpportunity(fields);
      createdOppIds.push(opp.id);
    });

    // 2. Log EXACTLY ONE connect record for this school visit, linking to the primary opportunity
    if (primaryForm && createdOppIds.length > 0) {
      var f = primaryForm;
      var contactId = f.contactId && f.contactId !== '__new' ? f.contactId : null;
      if (!contactId && f.contactName) {
        contactId = RB.store.addContact({
          schoolId: d.schoolId, name: f.contactName,
          role: f.contactRole || null, phone: f.contactPhone || null
        }).id;
      }

      var stopped = M.CLOSED[f.stage] && f.stage !== 'Won';
      var closed = M.CLOSED[f.stage];

      RB.store.logConnect({
        schoolId: d.schoolId,
        opportunityId: createdOppIds[0],
        by: RB.auth.user().id,
        kind: d.kind === 'New' ? 'New' : 'Reconnect',
        mode: f.mode,
        contactId: contactId,
        response: f.response,
        blocker: f.blocker || 'None',
        blockerDetail: f.blockerDetail || null,
        stage: f.stage,
        expectedValue: f.expectedValue ? Number(f.expectedValue) : null,
        probability: f.probability ? Number(f.probability) : null,
        expectedClosure: f.expectedClosure || null,
        salesYear: f.salesYear || null,
        remarks: stopped ? (f.lossReasonNote || null) : (f.remarks || null),
        nextAction: stopped ? 'No Further Action' : f.nextAction,
        nextActionOwner: stopped ? null : f.nextActionOwner,
        nextActionAt: stopped ? null : f.nextDate + 'T11:00:00',
        at: f.date + 'T' + new Date().toTimeString().slice(0, 8),
        commercial: placeField(), notes: M.geoNote(d.place),
        close: closed ? { status: closed, reason: f.lossReason || null, value: f.expectedValue ? Number(f.expectedValue) : null } : null
      });
    }

    UI.closeModal();
    UI.toast('Saved 1 school connect across ' + d.opportunityQueue.length + ' opportunities.');
    RB.app.refresh();
  }

  /* ================================================= sequential connect loop === */
  function stepConnectLoop() {
    if (!d.opportunityQueue || d.opportunityQueueIndex >= d.opportunityQueue.length) {
      submitAllConnects();
      return;
    }

    var currentOppDraft = d.opportunityQueue[d.opportunityQueueIndex];
    d.opportunity = currentOppDraft;

    var isNew = d.kind === 'New';
    var schoolName = draftSchool().name;
    var contacts = d.schoolId ? RB.store.contactsFor(d.schoolId) : [];
    var today = U.iso(U.today());
    var currentItemNum = d.opportunityQueueIndex + 1;
    var totalItems = d.opportunityQueue.length;

    var savedData = currentOppDraft.formData || {};

    shell(schoolName + ' · connect (' + currentItemNum + ' of ' + totalItems + ': ' + currentOppDraft.offering + (currentOppDraft.variant ? ' - ' + currentOppDraft.variant : '') + ')',
      '<form id="f">' +
      '<div class="modal-actions" style="margin-bottom:12px;">' +
      '<button type="button" class="btn btn-sm" id="btn-back-step">← Back</button>' +
      '</div>' +

      '<div class="cx-step"><h3>Type of connect</h3>' +
      // New schools are called by the Robobox Caller; sales still call schools they have.
      UI.choice('mode', isNew ? V.connectMode.filter(function (m) { return m !== 'Call'; }) : V.connectMode,
        savedData.mode || null, { tight: true }) + '</div>' +

      '<div class="field-row">' +
      UI.field('Date of connect', '<input class="input" type="date" name="date" value="' + (savedData.date || today) + '" max="' + today + '" required>') +
      UI.field('Contact person',
        contacts.length
          ? UI.select('contactId', contacts.map(function (c) { return { value: c.id, label: c.name + (c.role ? ' — ' + c.role : '') }; })
            .concat([{ value: '__new', label: '+ New contact' }]), savedData.contactId || contacts[0].id)
          : '<input class="input" name="contactName" value="' + U.esc(savedData.contactName || '') + '" placeholder="Name">') +
      '</div>' +
      '<div id="new-contact" hidden></div>' +

      '<div class="cx-step"><h3>Response / outcome</h3>' +
      UI.choice('response', V.response, savedData.response || null, { tight: true }) + '</div>' +

      '<div id="blocker-step" hidden></div>' +

      '<div class="cx-step" id="next-step"><h3>Next action</h3>' +
      '<div class="field-row">' +
      UI.field('Action', UI.select('nextAction', V.nextAction, savedData.nextAction || null, { placeholder: 'Select action', required: true })) +
      UI.field('Owner', UI.select('nextActionOwner', owners(), savedData.nextActionOwner || RB.auth.user().ownerKey, { required: true })) +
      UI.field('Follow-up date', '<input class="input" type="date" name="nextDate" value="' + (savedData.nextDate || U.addDays(today, 7)) + '" required>') +
      '</div></div>' +

      '<div class="cx-step"><h3>Pipeline stage</h3>' +
      UI.choice('stage', V.stage, savedData.stage || null, { tight: true }) + '</div>' +

      '<div class="cx-step" id="commercial"><h3>Expected deal size &amp; closure</h3>' +
      '<div class="field-row">' +
      UI.field('Expected deal size (₹)', '<input class="input" type="number" name="expectedValue" min="0" step="any" inputmode="decimal" value="' + (savedData.expectedValue != null ? savedData.expectedValue : currentOppDraft.initialPotential) + '">') +
      UI.field('Expected closure date', '<input class="input" type="date" name="expectedClosure" value="' + U.esc(savedData.expectedClosure || '') + '">') +
      UI.field('Probability (%)', UI.select('probability', V.probability, savedData.probability || null, { placeholder: 'Select' })) +
      UI.field('Sales year', UI.select('salesYear', V.salesYear, savedData.salesYear || M.currentSalesYear(), { required: true })) +
      '</div>' +
      UI.field('Remarks', '<input class="input" name="remarks" value="' + U.esc(savedData.remarks || '') + '" placeholder="Optional">') +
      '</div>' +

      '<div id="close-wrap"></div>' +
      '<div id="place-why"></div>' +

      '<div class="modal-actions">' +
      '<button type="submit" class="btn btn-primary btn-lg btn-block">' +
      (currentItemNum < totalItems ? 'Save & Continue to Next Opportunity' : (isNew ? 'Save lead & opportunities' : 'Save all opportunities')) + '</button></div>' +
      '</form>',
      function (host) {
        var form = host.querySelector('#f');

        function saveCurrentState() {
          currentOppDraft.formData = UI.values(form);
        }

        host.querySelector('#btn-back-step').addEventListener('click', function () {
          saveCurrentState();
          if (d.opportunityQueueIndex > 0) {
            d.opportunityQueueIndex--;
            stepConnectLoop();
          } else {
            stepOpportunity();
          }
        });

        var blockerStep = host.querySelector('#blocker-step');
        function showBlockers(rejected) {
          blockerStep.hidden = !rejected;
          blockerStep.innerHTML = rejected
            ? '<div class="cx-step"><h3>Why was it rejected?</h3>' +
            UI.choice('blocker', V.blocker.filter(function (b) { return b !== 'None'; }), savedData.blocker || null, { tight: true }) +
            '<div id="blocker-detail" ' + (savedData.blockerDetail ? '' : 'hidden') + ' style="margin-top:12px">' +
            (savedData.blockerDetail ? UI.field('Blocker detail (optional)', '<input class="input" name="blockerDetail" value="' + U.esc(savedData.blockerDetail) + '">') : '') +
            '</div></div>'
            : '';
          if (rejected) UI.bindChoices(blockerStep, onPick);
        }

        var closeWrap = host.querySelector('#close-wrap');
        var stageGroup = host.querySelector('[data-choice="stage"]');
        var stageHidden = host.querySelector('input[name="stage"]');

        function onPick(name, val) {
          if (name === 'response' || name === 'mode') {
            var f = UI.values(form);
            if (!d.stageTouched) setStage(M.suggestStage(f.response, f.mode));
            if (name === 'response') showBlockers(val === 'Rejected');
          }
          if (name === 'stage') {
            d.stageTouched = true;
            showClose(M.CLOSED[val] && val !== 'Won' ? val : null);
          }
        }
        UI.bindChoices(host, onPick);
        showBlockers(savedData.response === 'Rejected');

        function showClose(stage) {
          var closing = !!stage;
          [host.querySelector('#next-step'), host.querySelector('#commercial')].forEach(function (el) {
            el.hidden = closing;
            el.querySelectorAll('[required]').forEach(function (i) {
              if (closing) { i.dataset.wasRequired = '1'; i.required = false; }
            });
            if (!closing) {
              el.querySelectorAll('[data-was-required]').forEach(function (i) { i.required = true; });
            }
          });
          closeWrap.innerHTML = closing ? closeFields(stage, savedData.lossReason) : '';
        }

        function closeFields(stage, selectedReason) {
          return '<div class="cx-step"><h3>' +
            (stage === 'On Hold' ? 'Why is it on hold?' : 'Why was it lost?') + '</h3>' +
            UI.field('Reason', UI.select('lossReason', V.lossReason, selectedReason || null, { placeholder: 'Select a reason', required: true })) +
            '<div id="reason-note" ' + (selectedReason === 'Other' ? '' : 'hidden') + '></div></div>';
        }

        function setStage(stage) {
          stageGroup.querySelectorAll('button').forEach(function (b) {
            b.setAttribute('aria-pressed', b.getAttribute('data-value') === stage);
          });
          stageHidden.value = stage;
          showClose(M.CLOSED[stage] && stage !== 'Won' ? stage : null);
        }

        if (savedData.stage) {
          setStage(savedData.stage);
        }

        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var f = UI.values(this);
          if (!f.mode) return UI.toast('Pick the type of connect.');
          if (!f.response) return UI.toast('Record the response.');
          if (!f.stage) return UI.toast('Set the pipeline stage.');
          if (d.opportunityQueueIndex === 0 && !placeOk(f, this)) return;

          currentOppDraft.formData = f;

          d.opportunityQueueIndex++;
          stepConnectLoop();
        });
      });
  }

  /* ==================================== opportunity multi-select step === */
  function stepOpportunity() {
    var school = draftSchool();

    shell(school.name + ' · opportunities',
      '<form id="f">' +
      '<div class="cx-step"><h3>Opportunity types (Select multiple)</h3>' +
      '<div class="choice tight" data-choice-multi="offering">' +
      V.offering.map(function (o) {
        var label = V.offeringLabel[o] || o;
        var sub = V.offeringDetail[o];
        return '<button type="button" class="btn-multi" data-value="' + U.esc(o) + '" aria-pressed="false">' +
          U.esc(label) + (sub ? '<small>' + U.esc(sub) + '</small>' : '') + '</button>';
      }).join('') +
      '</div></div>' +

      '<div id="bagless-container" hidden style="margin-top:16px;">' +
      '<div class="cx-step"><h3>Bagless skills (Select multiple)</h3>' +
      '<div class="choice tight" data-choice-multi="bagless">' +
      (M.activities() || []).map(function (act) {
        return '<button type="button" class="btn-multi" data-value="' + U.esc(act) + '" aria-pressed="false">' + U.esc(act) + '</button>';
      }).join('') +
      '</div></div>' +
      '</div>' +

      '<div id="sizes-container" style="margin-top:16px;"></div>' +

      '<div class="field-row" style="margin-top:16px;">' +
      UI.field('Total Opportunity Size (₹)',
        '<input class="input" type="number" name="initialPotential" min="0" step="any" inputmode="decimal" readonly required>',
        'Auto-aggregated sum of all selected opportunity sizes.') +
      '</div>' +

      '<div class="modal-actions"><button type="submit" class="btn btn-primary btn-lg btn-block">Continue</button></div>' +
      '</form>',

      function (host) {
        var selectedOfferings = [];
        var selectedBagless = [];
        var sizesContainer = host.querySelector('#sizes-container');
        var baglessContainer = host.querySelector('#bagless-container');
        var totalInput = host.querySelector('[name=initialPotential]');

        function updateSizesAndTotals() {
          sizesContainer.innerHTML = '';
          var activeItems = [];
          selectedOfferings.forEach(function (off) {
            if (off === 'Bagless') {
              selectedBagless.forEach(function (b) {
                activeItems.push({ key: 'Bagless', variant: b, label: 'Bagless: ' + b, isBagless: true });
              });
            } else {
              activeItems.push({ key: off, variant: null, label: V.offeringLabel[off] || off, isBagless: false });
            }
          });

          activeItems.forEach(function (item, idx) {
            var q = M.priceFor(item.key, item.variant, school.students);
            var defaultVal = q && q.value ? Math.round(q.value) : '';
            var defaultStudents = item.isBagless ? (school.students || '') : '';

            var fieldHtml = '<div class="field-row" style="margin-top:12px;" data-size-row="' + idx + '">' +
              (item.isBagless ? UI.field(item.label + ' Student Strength', '<input class="input item-students-input" type="number" min="0" step="1" inputmode="numeric" data-key="' + U.esc(item.key) + '" data-variant="' + U.esc(item.variant || '') + '" value="' + defaultStudents + '" placeholder="No. of students">') : '') +
              UI.field(item.label + ' Size (₹)', '<input class="input item-size-input" type="number" min="0" step="any" data-key="' + U.esc(item.key) + '" data-variant="' + U.esc(item.variant || '') + '" value="' + defaultVal + '" required>') +
              '</div>';
            sizesContainer.insertAdjacentHTML('beforeend', fieldHtml);
          });

          sizesContainer.querySelectorAll('.item-size-input').forEach(function (inp) {
            inp.addEventListener('input', recalculateTotal);
          });

          recalculateTotal();
        }

        function recalculateTotal() {
          var sum = 0;
          sizesContainer.querySelectorAll('.item-size-input').forEach(function (inp) {
            sum += Number(inp.value) || 0;
          });
          totalInput.value = sum;
        }

        host.querySelectorAll('[data-choice-multi=offering] button').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var val = btn.getAttribute('data-value');
            var pressed = btn.getAttribute('aria-pressed') === 'true';
            btn.setAttribute('aria-pressed', !pressed);

            if (!pressed) {
              if (selectedOfferings.indexOf(val) === -1) selectedOfferings.push(val);
            } else {
              selectedOfferings = selectedOfferings.filter(function (x) { return x !== val; });
            }

            baglessContainer.hidden = selectedOfferings.indexOf('Bagless') === -1;
            updateSizesAndTotals();
          });
        });

        host.querySelectorAll('[data-choice-multi=bagless] button').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var val = btn.getAttribute('data-value');
            var pressed = btn.getAttribute('aria-pressed') === 'true';
            btn.setAttribute('aria-pressed', !pressed);

            if (!pressed) {
              if (selectedBagless.indexOf(val) === -1) selectedBagless.push(val);
            } else {
              selectedBagless = selectedBagless.filter(function (x) { return x !== val; });
            }
            updateSizesAndTotals();
          });
        });

        host.querySelector('#f').addEventListener('submit', function (e) {
          e.preventDefault();
          if (selectedOfferings.length === 0) return UI.toast('Pick at least one opportunity type.');

          var collectedOpportunities = [];
          sizesContainer.querySelectorAll('[data-size-row]').forEach(function (row) {
            var sizeInp = row.querySelector('.item-size-input');
            var studInp = row.querySelector('.item-students-input');

            collectedOpportunities.push({
              offering: sizeInp.getAttribute('data-key'),
              variant: sizeInp.getAttribute('data-variant') || null,
              initialPotential: Number(sizeInp.value) || 0,
              studentCount: studInp ? (Number(studInp.value) || null) : null
            });
          });

          if (collectedOpportunities.length === 0) return UI.toast('Please select valid opportunity items.');

          d.opportunityQueue = collectedOpportunities;
          d.opportunityQueueIndex = 0;
          stepConnectLoop();
        });
      });
  }
  /* 2b / 3. The opportunity.
   *
   * The size is quoted off the CEO's rate card - price x (this school's
   * students / the base count that price buys) - so potential revenue is
   * tracked before any negotiation. It stays editable: the rate card is the
   * list price, not the deal. */

  /* ======================================= EXISTING SCHOOL CONNECT ==== */
  /* 1. Search the school. */
  function stepSearchSchool() {
    var recent = recentSchools();
    shell('Existing school',
      '<input class="input" id="q" type="search" placeholder="Search school name…" autocomplete="off">' +
      '<div class="section-title" id="lbl">Recent</div><div class="pick-list" id="list"></div>',
      function (host) {
        var list = host.querySelector('#list'), q = host.querySelector('#q');
        draw(recent); q.focus();
        q.addEventListener('input', U.debounce(function () {
          var t = q.value.trim().toLowerCase();
          host.querySelector('#lbl').textContent = t ? 'Matches' : 'Recent';
          draw(t ? RB.store.schools().filter(function (s) {
            // A lead's school is taken from Leads, not picked here.
            if (RB.store.isLeadSchool(s.id)) return false;
            return (s.name + ' ' + (s.location || '')).toLowerCase().indexOf(t) !== -1;
          }).slice(0, 20) : recent);
        }, 140));

        function draw(items) {
          list.innerHTML = items.length ? items.map(function (s) {
            var n = RB.store.opportunitiesFor(s.id).filter(function (o) { return o.status === 'Open'; }).length;
            return '<button type="button" class="pick" data-id="' + U.esc(s.id) + '">' +
              '<span class="pick-main"><strong>' + U.esc(s.name) + '</strong><small>' +
              U.esc([s.location, s.region, s.board].filter(Boolean).join(' · ')) + '</small></span>' +
              '<span class="pick-right small muted">' + n + ' open</span></button>';
          }).join('') : '<div class="empty">No school matches. Start a New School Connect instead.</div>';
          list.querySelectorAll('[data-id]').forEach(function (b) {
            b.addEventListener('click', function () { d.schoolId = b.getAttribute('data-id'); stepPickOpportunity(); });
          });
        }
      });
  }

  function recentSchools() {
    var me = RB.auth.user(), seen = [], out = [];
    RB.store.connects().slice().sort(function (a, b) {
      return String(b.at || '').localeCompare(String(a.at || ''));
    }).forEach(function (c) {
      if (out.length >= 8 || seen.indexOf(c.schoolId) !== -1) return;
      var s = RB.store.schoolById(c.schoolId);
      if (!s || (me.role === 'sales' && s.ownerKey !== me.ownerKey)) return;
      seen.push(c.schoolId); out.push(s);
    });
    return out;
  }

  /* 2. Existing opportunity, or a new one at the same school. */
  function stepPickOpportunity() {
    if (needPin()) return stepSchoolPin(stepPickOpportunity);
    var school = RB.store.schoolById(d.schoolId);
    var opps = RB.store.opportunitiesFor(d.schoolId).map(M.view)
      .filter(function (v) { return v.status === 'Open'; });

    shell(school.name,
      '<p class="sec small" style="margin-top:0">Existing opportunity, or a new one at this school?</p>' +
      '<div class="pick-list">' +
      opps.map(function (v) {
        return '<button type="button" class="pick" data-id="' + U.esc(v.opp.id) + '">' +
          '<span class="pick-main"><strong>' + U.esc(v.opp.offering || 'Opportunity') + '</strong><small>' +
          U.esc(v.stage + (v.lastAt ? ' · last ' + U.fmtDate(v.lastAt) : '')) + '</small></span>' +
          '<span class="pick-right"><strong>' + U.esc(U.money(v.current)) + '</strong></span></button>';
      }).join('') +
      '<button type="button" class="pick" data-new="1"><span class="pick-main">' +
      '<strong>+ New (additional opportunity)</strong><small>A different offering at this school</small>' +
      '</span></button></div>',
      function (host) {
        host.querySelectorAll('[data-id]').forEach(function (b) {
          b.addEventListener('click', function () { d.opportunityId = b.getAttribute('data-id'); stepContext(); });
        });
        host.querySelector('[data-new]').addEventListener('click', stepOpportunity);
      });
  }

  /* 3. Current opportunity + context. */
  function stepContext() {
    var v = M.view(RB.store.opportunityById(d.opportunityId));
    shell(v.school.name + ' · context',
      '<form id="f">' +
      '<div class="field-row">' +
      UI.field('Existing program / lab', '<input class="input" name="existingProgram" value="' +
        U.esc(v.school.labType || (v.school.competitor !== 'None' ? v.school.competitor : '')) + '">') +
      UI.field('Current need', '<input class="input" name="currentNeed" value="' + U.esc(v.opp.currentNeed || '') + '">') +
      '</div>' +
      '<div class="field-row">' +
      UI.field('Decision maker', '<input class="input" name="decisionMaker" value="' + U.esc(v.opp.decisionMaker || '') + '">') +
      UI.field('Owner', UI.select('ownerKey', owners(), v.owner || RB.auth.user().ownerKey)) +
      '</div>' +
      '<div class="modal-actions"><button type="submit" class="btn btn-primary btn-lg btn-block">Continue</button></div>' +
      '</form>',
      function (host) {
        host.querySelector('#f').addEventListener('submit', function (e) {
          e.preventDefault();
          var f = UI.values(this);
          RB.store.updateOpportunity(d.opportunityId, {
            currentNeed: f.currentNeed || null,
            decisionMaker: f.decisionMaker || null,
            ownerKey: f.ownerKey || null
          });
          if (f.existingProgram) RB.store.updateSchool(d.schoolId, { labType: f.existingProgram });
          stepConnect();
        });
      });
  }

  /* ================================= the connect itself (both flows) === */
  function stepConnect() {
    var isNew = d.kind === 'New';
    var v = d.opportunityId ? M.view(RB.store.opportunityById(d.opportunityId)) : null;
    var schoolName = v ? v.school.name : draftSchool().name;
    var contacts = d.schoolId ? RB.store.contactsFor(d.schoolId) : [];
    var prev = v && v.last;
    var today = U.iso(U.today());

    shell(schoolName + ' · connect',
      (prev
        ? '<p class="prev-connect">Last time, ' + U.esc(prev.at ? U.fmtDate(prev.at.slice(0, 10)) : 'undated') + ': ' +
        U.esc([prev.mode, prev.response].filter(Boolean).join(', ')) +
        (prev.nextAction ? '. Next was ' + U.esc(prev.nextAction.toLowerCase()) + '.' : '.') + '</p>'
        : '') +
      '<form id="f">' +

      '<div class="cx-step"><h3>Type of connect</h3>' +
      UI.choice('mode', V.connectMode, null, { tight: true }) + '</div>' +

      '<div class="field-row">' +
      UI.field('Date of connect', '<input class="input" type="date" name="date" value="' + today + '" max="' + today + '" required>') +
      UI.field(isNew ? 'Contact person / decision maker' : 'Contact person',
        contacts.length
          ? UI.select('contactId', contacts.map(function (c) { return { value: c.id, label: c.name + (c.role ? ' — ' + c.role : '') }; })
            .concat([{ value: '__new', label: '+ New contact' }]), contacts[0].id)
          : '<input class="input" name="contactName" placeholder="Name">') +
      '</div>' +
      '<div id="new-contact" hidden></div>' +

      '<div class="cx-step"><h3>Response / outcome</h3>' +
      UI.choice('response', V.response, null, { tight: true }) + '</div>' +

      '<div id="blocker-step" hidden></div>' +

      '<div class="cx-step" id="next-step"><h3>Next action</h3>' +
      '<div class="field-row">' +
      UI.field('Action', UI.select('nextAction', V.nextAction, null, { placeholder: 'Select action', required: true })) +
      UI.field('Owner', UI.select('nextActionOwner', owners(), RB.auth.user().ownerKey, { required: true })) +
      UI.field('Follow-up date', '<input class="input" type="date" name="nextDate" value="' + U.addDays(today, 7) + '" required>') +
      '</div></div>' +

      '<div class="cx-step"><h3>Pipeline stage</h3>' +
      UI.choice('stage', V.stage, null, { tight: true }) + '</div>' +

      UI.field('Remarks', '<input class="input" name="remarks" placeholder="Optional">') +

      // Deal size and closure, folded when the deal already carries them: the
      // line under the heading says what is set, one tap opens it to change.
      '<details class="cx-step cx-more" id="commercial"' + (v && v.current != null && v.expectedClosure ? '' : ' open') + '>' +
      '<summary><h3>Deal size and closure</h3>' +
        (v && v.current != null ? '<span class="cx-more-sub">' + U.esc(U.money(v.current) +
          (v.expectedClosure ? ', closing ' + U.fmtDate(v.expectedClosure.slice(0, 10)) : '') +
          (v.probability != null ? ', ' + v.probability + '% likely' : '')) + '</span>' : '') + '</summary>' +
      '<div class="field-row">' +
      UI.field('Expected deal size (₹)', '<input class="input" type="number" name="expectedValue" min="0" step="any" inputmode="decimal" value="' +
        (v && v.current != null ? v.current : (d.opportunity ? d.opportunity.initialPotential : '')) + '">') +
      UI.field('Expected closure date', '<input class="input" type="date" name="expectedClosure" value="' +
        U.esc(v && v.expectedClosure ? v.expectedClosure : '') + '">') +
      UI.field('Probability (%)', UI.select('probability', V.probability, v && v.probability != null ? String(v.probability) : null, { placeholder: 'Select' })) +
      UI.field('Sales year',
        UI.select('salesYear', V.salesYear,
          v && v.salesYear ? v.salesYear : M.currentSalesYear(), { required: true }),
        'Which year this sale counts towards. A workshop or bagless activity ' +
        'is usually this year; a lab for next session is the year after.') +
      '</div>' +
      kitBandFields() +
      '<p class="field-hint" id="floor-hint"></p>' +
      '</details>' +

      '<div id="close-wrap"></div>' +
      '<div id="place-why"></div>' +

      '<div class="modal-actions">' +
      '<button type="submit" class="btn btn-primary btn-lg btn-block">' +
      (isNew ? 'Save lead' : 'Save connect') + '</button></div>' +
      '</form>',
      function (host) {
        var blockerStep = host.querySelector('#blocker-step');

        /* Why the deal was turned down is only worth asking once it has been.
         * On any other outcome the blocker list is not shown at all, so
         * nothing gets a blocker by default. */
        function showBlockers(rejected) {
          blockerStep.hidden = !rejected;
          blockerStep.innerHTML = rejected
            ? '<div class="cx-step"><h3>Why was it rejected?</h3>' +
            UI.choice('blocker', V.blocker.filter(function (b) { return b !== 'None'; }),
              null, { tight: true }) +
            '<div id="blocker-detail" hidden style="margin-top:12px"></div></div>'
            : '';
          if (rejected) UI.bindChoices(blockerStep, onPick);
        }
        var closeWrap = host.querySelector('#close-wrap');
        var stageGroup = host.querySelector('[data-choice="stage"]');
        var stageHidden = host.querySelector('input[name="stage"]');

        function onPick(name, val) {
          if (name === 'response' || name === 'mode') {
            // Pre-select the stage the response implies; the rep can override.
            var f = UI.values(host.querySelector('#f'));
            if (!d.stageTouched) setStage(M.suggestStage(f.response, f.mode));
            if (name === 'response') showBlockers(val === 'Rejected');
          }
          if (name === 'stage') {
            d.stageTouched = true;
            showClose(M.CLOSED[val] && val !== 'Won' ? val : null);
          }
          if (name === 'blocker') {
            var detail = host.querySelector('#blocker-detail');
            detail.hidden = false;
            detail.innerHTML = UI.field('Blocker detail (optional)',
              '<input class="input" name="blockerDetail">');
          }
        }
        UI.bindChoices(host, onPick);
        showBlockers(false);

        /* Lost or On Hold: the reason is the only question left. Hidden inputs
         * keep their `required` flag, and a hidden required field the browser
         * cannot focus blocks submit with no message at all — so the flag comes
         * off with the block. */
        function showClose(stage) {
          var closing = !!stage;
          [host.querySelector('#next-step'), host.querySelector('#commercial')].forEach(function (el) {
            el.hidden = closing;
            el.querySelectorAll('[required]').forEach(function (i) {
              if (closing) { i.dataset.wasRequired = '1'; i.required = false; }
            });
            if (!closing) {
              el.querySelectorAll('[data-was-required]').forEach(function (i) { i.required = true; });
            }
          });
          closeWrap.innerHTML = closing ? closeFields(stage) : '';
          if (!closing) return;
          var pick = closeWrap.querySelector('[name=lossReason]');
          var note = closeWrap.querySelector('#reason-note');
          pick.addEventListener('change', function () {
            var other = pick.value === 'Other';
            note.hidden = !other;
            note.innerHTML = other
              ? UI.field('Tell us more', '<textarea class="input" name="lossReasonNote" ' +
                'placeholder="Why, in your words" required></textarea>')
              : '';
          });
        }

        function setStage(stage) {
          stageGroup.querySelectorAll('button').forEach(function (b) {
            b.setAttribute('aria-pressed', b.getAttribute('data-value') === stage);
          });
          stageHidden.value = stage;
          showClose(M.CLOSED[stage] && stage !== 'Won' ? stage : null);
        }

        var contactSel = host.querySelector('select[name="contactId"]');
        if (contactSel) contactSel.addEventListener('change', function () {
          var nc = host.querySelector('#new-contact');
          nc.hidden = this.value !== '__new';
          nc.innerHTML = this.value !== '__new' ? '' :
            '<div class="field-row">' +
            UI.field('Name', '<input class="input" name="contactName">') +
            UI.field('Role', UI.select('contactRole', V.contactRole, null, { placeholder: 'Select' })) +
            UI.field('Phone', '<input class="input" type="tel" name="contactPhone">') + '</div>';
        });

        var form = host.querySelector('#f');
        wireFloor(form);
        // A required field inside the folded section opens it, so the browser can show what is missing.
        form.addEventListener('invalid', function (e) {
          var fold = e.target.closest && e.target.closest('details');
          if (fold) fold.open = true;
        }, true);
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          submit(UI.values(this), this);
        });
      });
  }

  /* A deal that stops needs one thing: why. Everything else on the form is
   * about a deal that is still moving, so it comes off the screen. */
  /* Robobox Kits are bought by standard, not by school: the same kit covers
   * Sr KG to 2nd, another covers 3rd to 5th, and so on. Ask how many students
   * sit in each band the school is actually buying for, and the price falls
   * out of that. Only shown for that product. */
  /* What is being sold, from whichever path got here: the new-school flow
   * stashes a draft on `d.opportunity`, the existing-school flow carries an
   * id. Both end up in the same connect form, so both have to be read. */
  function dealContext() {
    var opp = d.opportunity ||
      (d.opportunityId ? RB.store.opportunityById(d.opportunityId) : null) || {};
    var school = d.schoolId ? RB.store.schoolById(d.schoolId) : null;
    if (!school && d.school) school = d.school;
    return {
      offering: opp.offering || null,
      variant: opp.variant || null,
      students: school ? school.students : null
    };
  }

  function kitBandFields() {
    var row = (M.CATALOGUE || []).filter(function (c) { return c.key === dealContext().offering; })[0];
    if (!row || !row.bands) return '';
    return '<div id="kit-bands" style="margin-top:6px">' +
      '<span class="field-label">Students by standard</span>' +
      '<div class="field-row">' +
      row.bands.map(function (b) {
        return UI.field(b.label,
          '<input class="input" type="number" min="0" step="1" inputmode="numeric" ' +
          'data-band="' + U.esc(b.key) + '" placeholder="0">',
          U.money(b.sp) + ' each, floor');
      }).join('') +
      '</div></div>';
  }

  /* Read the band boxes back off the form. */
  function bandCounts(form) {
    var out = null;
    form.querySelectorAll('[data-band]').forEach(function (i) {
      var n = Number(i.value || 0);
      if (n > 0) { out = out || {}; out[i.getAttribute('data-band')] = n; }
    });
    return out;
  }

  /* The floor, live, as the deal size is typed. The team may pitch at MRP and
   * settle anywhere down to this, and no lower. */
  function wireFloor(form) {
    var hint = form.querySelector('#floor-hint');
    if (!hint) return;
    var box = form.querySelector('[name="expectedValue"]');

    function quote() {
      var c = dealContext();
      if (!c.offering) return null;
      return M.priceFor(c.offering, c.variant, c.students, { bands: bandCounts(form) });
    }

    function show() {
      var q = quote();
      if (!q || q.sp == null) { hint.textContent = ''; hint.classList.remove('is-bad'); return; }
      var floor = q.sp;
      var typed = Number(box && box.value || 0);
      var under = typed > 0 && typed < floor - 0.5;
      hint.innerHTML = 'Pitch ' + U.esc(U.money(q.mrp)) + ' · floor ' + U.esc(U.money(floor)) +
        (under ? ' — <strong>below the minimum operating price</strong>' : '');
      hint.style.color = under ? 'var(--red)' : '';
      form.dataset.floor = String(floor);
    }

    show();
    if (box) box.addEventListener('input', show);
    // For kits the bands ARE the deal size, so the box follows them. Typing
    // over it afterwards still works - until the bands change again.
    form.querySelectorAll('[data-band]').forEach(function (i) {
      i.addEventListener('input', function () {
        var q = quote();
        if (box && q && q.byBand) box.value = q.sp ? Math.round(q.sp) : '';
        show();
      });
    });
  }

  function closeFields(stage) {
    return '<div class="cx-step"><h3>' +
      (stage === 'On Hold' ? 'Why is it on hold?' : 'Why was it lost?') + '</h3>' +
      UI.field('Reason', UI.select('lossReason', V.lossReason, null,
        { placeholder: 'Select a reason', required: true })) +
      '<div id="reason-note" hidden></div></div>';
  }

  function submit(f, form) {
    if (!f.mode) return UI.toast('Pick the type of connect.');
    if (!f.response) return UI.toast('Record the response.');
    if (!f.stage) return UI.toast('Set the pipeline stage.');

    var stopped = M.CLOSED[f.stage] && f.stage !== 'Won';
    if (stopped) {
      if (!f.lossReason) return UI.toast('Pick a reason.');
      if (f.lossReason === 'Other' && !String(f.lossReasonNote || '').trim()) {
        return UI.toast('Tell us the reason.');
      }
    } else if (!f.nextAction || !f.nextActionOwner || !f.nextDate) {
      return UI.toast('Next action, owner and follow-up date are all required.');
    }
    if (form && !placeOk(f, form)) return;

    // Create the school and opportunity now, so an abandoned form leaves nothing.
    if (d.school && !d.schoolId) d.schoolId = RB.store.addSchool(d.school).id;
    if (d.opportunity && !d.opportunityId) {
      d.opportunityId = RB.store.addOpportunity(Object.assign({
        schoolId: d.schoolId, ownerKey: RB.auth.user().ownerKey
      }, d.opportunity)).id;
    }

    var contactId = f.contactId && f.contactId !== '__new' ? f.contactId : null;
    if (!contactId && f.contactName) {
      contactId = RB.store.addContact({
        schoolId: d.schoolId, name: f.contactName,
        role: f.contactRole || null, phone: f.contactPhone || null
      }).id;
    }

    // The floor is a commercial rule, not a suggestion: a deal below the
    // minimum operating price does not get saved.
    var floor = Number((form && form.dataset.floor) || 0);
    var asked = f.expectedValue ? Number(f.expectedValue) : 0;
    if (floor && asked && asked < floor - 0.5) {
      UI.toast('That is below the minimum operating price of ' + U.money(floor) + '.');
      return;
    }

    var closed = M.CLOSED[f.stage];
    RB.store.logConnect({
      schoolId: d.schoolId, opportunityId: d.opportunityId, by: RB.auth.user().id,
      kind: d.kind === 'New' ? 'New' : 'Reconnect',
      mode: f.mode, contactId: contactId, response: f.response,
      blocker: f.blocker || 'None', blockerDetail: f.blockerDetail || null,
      stage: f.stage,
      expectedValue: f.expectedValue ? Number(f.expectedValue) : null,
      probability: f.probability ? Number(f.probability) : null,
      expectedClosure: f.expectedClosure || null,
      salesYear: f.salesYear || null,
      kitBands: (form && bandCounts(form)) || null,
      remarks: stopped ? (f.lossReasonNote || null) : (f.remarks || null),
      nextAction: stopped ? 'No Further Action' : f.nextAction,
      nextActionOwner: stopped ? null : f.nextActionOwner,
      nextActionAt: stopped ? null : f.nextDate + 'T11:00:00',
      at: f.date + 'T' + new Date().toTimeString().slice(0, 8),
      commercial: placeField(), notes: M.geoNote(d.place),
      // On Hold closes the deal too — it just closes it differently.
      close: closed
        ? {
          status: closed, reason: f.lossReason || null,
          value: f.expectedValue ? Number(f.expectedValue) : null
        }
        : null
    });

    UI.closeModal();
    UI.toast(closed ? 'Marked ' + closed + '.' : 'Connect saved · follow-up ' + U.fmtDate(f.nextDate),
      { label: 'Log another', run: function () { open(); } });
    RB.app.refresh();
  }

  return { open: open };
})();
