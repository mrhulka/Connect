/* Deals imported from the old sheet have no stage and sometimes no owner.
 * They must still read as worked-on deals, in someone's book.
 *
 *   node tools/test_imported.js
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const js = f => fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', f), 'utf8');
const ctx = { console, localStorage: { getItem: () => null, setItem() {} } };
ctx.window = ctx; vm.createContext(ctx);
['util.js', 'model.js'].forEach(f => vm.runInContext(js(f), ctx, f));
const M = ctx.window.RB.model;

const users = [{ id: 'ayush', name: 'Ayush', ownerKey: 'AYUSH' }];
const schools = [{ id: 'S1' }];
const opps = [
  { id: 'O1', schoolId: 'S1', ownerKey: null, initialPotential: 100 },   // imported, no owner
  { id: 'O2', schoolId: 'S1', ownerKey: 'SID', initialPotential: 100 },  // imported, owned
  { id: 'O3', schoolId: 'S1', ownerKey: 'SID', initialPotential: 100 },  // app: rep chose the stage
  { id: 'O4', schoolId: 'S1', ownerKey: 'SID', initialPotential: 100 }   // no connect yet
];
const connects = [
  { id: 'C1', opportunityId: 'O1', by: 'ayush', response: 'Other', mode: 'Introductory Call', at: '2026-09-01T10:00:00Z' },
  { id: 'C2', opportunityId: 'O2', by: 'vikas', response: 'Meeting Fixed', at: '2026-09-01T10:00:00Z' },
  { id: 'C3', opportunityId: 'O2', by: 'vikas', response: 'Rejected', at: '2026-09-02T10:00:00Z' },
  { id: 'C4', opportunityId: 'O3', by: 'ayush', response: 'Interested', stage: 'Proposal', at: '2026-10-01T10:00:00Z' },
  { id: 'C5', opportunityId: 'O3', by: 'ayush', response: 'Other', stage: 'New School', at: '2026-10-02T10:00:00Z' }
];
const byId = (rows, id) => rows.find(r => r.id === id) || null;
ctx.window.RB.store = {
  opportunities: () => opps, connects: () => connects, users: () => users, schools: () => schools,
  schoolById: id => byId(schools, id), userById: id => byId(users, id), opportunityById: id => byId(opps, id),
  contactsFor: () => []
};
const v = id => M.view(byId(opps, id));

assert.strictEqual(v('O1').stage, 'Connected', 'a call logged means the school is connected');
assert.strictEqual(v('O1').owner, 'AYUSH', 'no owner -> whoever logged the first connect');
assert.strictEqual(v('O2').stage, 'Meeting', 'a reply that would close the deal is not inferred');
assert.strictEqual(v('O2').status, 'Open');
assert.strictEqual(v('O2').owner, 'SID', 'an owner on the deal always wins');
assert.strictEqual(v('O3').stage, 'New School', 'a stage the rep picked always wins');
assert.strictEqual(v('O4').stage, 'New School');
assert.strictEqual(M.ownerOf(connects[0]), 'AYUSH', 'team-day planning follows the same owner');

/* Robobox Caller leads: routed by region on first name, and a lead's state
 * is its latest call. */
users.push({ id: 'sid', name: 'Sid', ownerKey: 'SID' }, { id: 'gaurav', name: 'Gaurav Mishra', ownerKey: 'GAURAV' },
  { id: 'robobox', name: 'Robobox Caller', role: 'caller', ownerKey: 'ROBOBOX' });
schools.push({ id: 'S2', name: 'New One', region: 'Central' }, { id: 'S3', name: 'New Two', region: 'Pune' });
const leads = [{ id: 'L1', schoolId: 'S2', status: 'Lead' }, { id: 'L2', schoolId: 'S3', status: 'Lead' }];
ctx.window.RB.store.leads = () => leads;
ctx.window.RB.store.leadById = id => byId(leads, id);
ctx.window.RB.store.contactById = () => null;
connects.push(
  { id: 'C6', opportunityId: 'L1', schoolId: 'S2', by: 'robobox', response: 'Meeting Fixed', nextAction: 'Meeting', nextActionAt: '2026-11-19T11:30:00', at: '2026-11-18T10:00:00' },
  { id: 'C7', opportunityId: 'L2', schoolId: 'S3', by: 'robobox', response: 'To confirm in a few days', nextAction: 'Call back', nextActionAt: '2026-11-20T11:00:00', at: '2026-11-18T10:05:00' });
M.invalidate();
const owners = r => M.leadOwners(r).map(u => u.id).sort().join(',');
assert.strictEqual(owners('Central'), 'ayush,sid', 'Central goes to both Sid and Ayush');
assert.strictEqual(owners('Pune'), 'gaurav', 'a name with no login (Pramod) is skipped');
const L = M.leads();
assert.strictEqual(L.find(l => l.lead.id === 'L1').state, 'With sales');
assert.strictEqual(L.find(l => l.lead.id === 'L2').state, 'Callback', 'to confirm stays with the caller');
const leadIds = id => M.tasks(id).filter(t => t.leadId).map(t => t.leadId).join(',');
assert.strictEqual(leadIds('sid'), 'L1'); assert.strictEqual(leadIds('ayush'), 'L1');
assert.strictEqual(leadIds('gaurav'), '', 'a callback is not sent to sales');
assert.strictEqual(leadIds('robobox'), 'L2', 'the callback is on the caller\'s list');
assert.ok(M.views().every(v => v.opp.status !== 'Lead'), 'a lead is never a deal');

/* Location: a salesperson at the school sets its location once; every
 * connect after that is measured against it; only visits are flagged for
 * distance; several schools from one spot on one day are flagged. */
const A = { lat: 19.2183, lng: 72.9781 };          // the school
const FAR = { lat: 19.2450, lng: 72.9781 };         // ~3 km north
connects.push(
  { id: 'G0', schoolId: 'S9', by: 'sid', mode: 'Call', at: '2026-11-30T10:00:00', commercial: { geo: FAR } },
  { id: 'G1', schoolId: 'S9', by: 'sid', mode: 'School Visit', at: '2026-12-01T10:00:00', commercial: { geo: Object.assign({ pin: true }, A) } },
  { id: 'G2', schoolId: 'S9', by: 'sid', mode: 'Meeting', at: '2026-12-02T10:00:00', commercial: { geo: { lat: 19.2186, lng: 72.9784 } } },
  { id: 'G3', schoolId: 'S9', by: 'sid', mode: 'Meeting', at: '2026-12-03T10:00:00', commercial: { geo: Object.assign({ flag: 'away', km: 3, reason: 'Logging after leaving the school' }, FAR) } },
  { id: 'G4', schoolId: 'S8', by: 'sid', mode: 'Meeting', at: '2026-12-02T11:00:00', commercial: { geo: { lat: 19.2186, lng: 72.9784 } } },
  { id: 'G5', schoolId: 'S9', by: 'sid', mode: 'Call', at: '2026-12-04T10:00:00', commercial: { geo: FAR } },
  { id: 'G6', schoolId: 'S9', by: 'sid', mode: 'Meeting', at: '2026-11-01T10:00:00' },
  // S7's location searched on the map; a later visit 600 m away is flagged.
  { id: 'G7', schoolId: 'S7', by: 'sid', mode: 'Call', at: '2026-12-01T09:00:00', commercial: { geo: Object.assign({ school: Object.assign({ name: 'S7 on OSM' }, A) }, FAR) } },
  { id: 'G8', schoolId: 'S7', by: 'sid', mode: 'Meeting', at: '2026-12-02T09:00:00', commercial: { geo: { lat: 19.2237, lng: 72.9781, flag: 'away', km: 0.6, reason: 'Says they are at the school' } } });
M.invalidate();
const pc = id => M.placeCheck(connects.find(c => c.id === id));
assert.strictEqual(pc('G0').label, 'School location not set', 'before anyone set it');
assert.strictEqual(pc('G1').label, 'Set the school location');
assert.ok(/^At the school · same spot as 1 other school$/.test(pc('G2').label) && pc('G2').bad, 'two schools from one spot on one day');
assert.ok(pc('G3').bad && pc('G3').reason === 'Logging after leaving the school');
assert.ok(pc('G5').label === '3 km from the school' && !pc('G5').bad, 'a call far away is shown, not flagged');
assert.strictEqual(pc('G6'), null, 'connects from before this are not judged');
assert.strictEqual(M.placeFlag('S9', 'Meeting', null, FAR).flag, 'away');
assert.strictEqual(M.placeFlag('S9', 'Call', null, FAR), null, 'a call is not asked about distance');
assert.strictEqual(M.placeFlag('S9', 'WhatsApp', null, FAR), null);
assert.strictEqual(M.placeFlag('S9', 'Email', null, FAR), null);
assert.strictEqual(M.placeFlag('S9', 'Meeting', null, { lat: 19.2190, lng: 72.9790 }), null, 'within 200 m');
assert.strictEqual(M.placeFlag('S9', 'Meeting', null, { lat: 19.2228, lng: 72.9781 }).flag, 'away', '500 m is away');
assert.strictEqual(M.placeFlag('S9', 'Call', null, null).flag, 'none', 'location is needed for every connect');
assert.ok(M.placeFlag('S6', 'Meeting', null, FAR).askPin, 'a school with no location: search it on the map');
assert.ok(M.placeFlag('S6', 'Meeting', null, null).askPin, 'the map search comes first, even with location off');
assert.strictEqual(M.placeFlag('S6', 'Meeting', null, FAR, A).flag, 'away', 'measured against the location just picked');
// Coordinates on the school record itself win, whichever map they came from.
schools.push(Object.assign({ id: 'S5', locationSource: 'ola' }, A));
assert.strictEqual(M.placeFlag('S5', 'Meeting', null, { lat: 19.2186, lng: 72.9784 }), null, 'located by its own record');
assert.strictEqual(M.placeFlag('S5', 'Meeting', null, FAR).flag, 'away');
assert.strictEqual(M.schoolPin('S5').src, 'ola');
assert.strictEqual(pc('G7').label, 'Set the school location · 3 km from the school');
assert.ok(pc('G8').label === '600 m from the school' && pc('G8').bad && pc('G8').reason === 'Says they are at the school');
// The server drops `commercial`: the location travels in `notes` and reads back the same.
const placeG = { lat: 19.2237, lng: 72.9781, acc: 18, at: '2026-12-22T10:15:00.000Z',
  school: { lat: 19.2183, lng: 72.9781, name: 'S4 on Ola', src: 'ola' }, flag: 'away', km: 0.6, reason: 'Met them at another place' };
const note = M.geoNote(placeG);
assert.ok(note.startsWith('geo:') && note.length <= 230, 'a short coded line');
const back = M.geoFromNote(note);
assert.deepStrictEqual([back.lat, back.lng, back.acc, back.flag, back.km, back.reason, back.school.lat, back.school.src],
  [19.2237, 72.9781, 18, 'away', 0.6, 'Met them at another place', 19.2183, 'ola']);
const long = M.geoNote(Object.assign({}, placeG, { reason: 'x'.repeat(500) }));
assert.ok(long.length <= 230 && M.geoFromNote(long).lat === 19.2237, 'a long reason is cut, never the coordinates');
connects.push(
  { id: 'N1', schoolId: 'S4', by: 'sid', mode: 'Call', at: '2026-12-22T10:00:00', notes: M.geoNote({ lat: 19.2183, lng: 72.9781, school: { lat: 19.2183, lng: 72.9781, src: 'osm' } }) },
  { id: 'N2', schoolId: 'S4', by: 'sid', mode: 'Meeting', at: '2026-12-22T11:00:00', commercial: null, notes: note });
M.invalidate();
assert.strictEqual(pc('N1').label, 'Set the school location · At the school', 'read from notes alone');
assert.ok(pc('N2').bad && pc('N2').label.endsWith('600 m from the school') && pc('N2').reason === 'Met them at another place', pc('N2').label);
assert.strictEqual(M.schoolPin('S4').src, 'osm', 'the school location survives in notes');
assert.strictEqual(M.userNotes(connects.find(c => c.id === 'N2')), null, 'the coded line is never shown as a note');
assert.strictEqual(M.userNotes({ notes: 'Principal on leave till Monday' }), 'Principal on leave till Monday');
console.log('imported: all checks passed');
