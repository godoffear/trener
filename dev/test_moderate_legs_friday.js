const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const context = vm.createContext({ document: { addEventListener() {} } });
const load = (file, expose) => {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8') + `\n;globalThis.__test = ${expose};`, context);
  return context.__test;
};
load('exercises.js', 'EX');
const { defaultProgram, PROGRAM_V } = load('program.js', '({defaultProgram, PROGRAM_V})');
const saved = defaultProgram();
saved.v = 24;
saved.days.E.items[1].ex = 'hyper'; // телефонная программа отличается от дефолта v24
const others = JSON.stringify(Object.fromEntries(Object.entries(saved.days).filter(([id]) => !['D', 'E'].includes(id))));
const history = [{ id: 'old', date: '2026-12-12', day: 'E', done: true, items: [{ ex: 'hyper', sets: [{kg: 15, reps: 12}] }] }];
const active = { id: 'active', day: 'E', items: [{ ex: 'hyper', sets: [{kg: 15, reps: 12}] }] };
const originalHistory = JSON.stringify(history), originalActive = JSON.stringify(active);
const rows = { kv: [{ id: 'settings', val: { fix22: 1, fix32: 1, fix49: 1, fix54: 1 } }, { id: 'program', val: saved }, { id: 'active', val: active }], workouts: history, walks: [], body: [] };
const request = result => { const r = { result }; queueMicrotask(() => r.onsuccess()); return r; };
context.indexedDB = { open: () => request({ transaction: store => ({ objectStore: () => ({
  getAll: () => request(rows[store]),
  put: val => { const i = rows[store].findIndex(x => x.id === val.id); if (i < 0) rows[store].push(val); else rows[store][i] = val; return request(val); },
}) }) }) };
load('db.js', 'dbLoad');
const checkPlan = p => {
  assert.equal(p.v, 26);
  const E = p.days.E.items, D = p.days.D.items;
  assert.deepEqual(Array.from(E, x => [x.ex, x.sets, x.lo, x.hi]), [
    ['machine_squat', 2, 8, 12], ['rdl', 2, 8, 12], ['calf', 3, 12, 15],
  ]);
  assert.ok(E.every(x => x.noUp === true), 'leg days must not prompt automatic increases');
  assert.deepEqual(Array.from(D.filter(x => ['cable_lat_raise', 'lat_raise'].includes(x.ex)), x =>
    [x.ex, x.sets, x.lo, x.hi, x.rest, x.ss, x.firstKg]), [
    ['cable_lat_raise', 2, 12, 20, 120, undefined, undefined],
    ['lat_raise', 2, 12, 15, 120, undefined, 5],
  ]);
  assert.equal(JSON.stringify(Object.fromEntries(Object.entries(p.days).filter(([id]) => !['D', 'E'].includes(id)))), others);
};
(async () => {
  assert.equal(PROGRAM_V, 26);
  checkPlan(defaultProgram());
  await vm.runInContext('dbLoad()', context);
  checkPlan(rows.kv.find(x => x.id === 'program').val);
  assert.equal(JSON.stringify(rows.workouts), originalHistory);
  assert.equal(JSON.stringify(rows.kv.find(x => x.id === 'active').val), originalActive);
  await vm.runInContext('dbLoad()', context);
  checkPlan(rows.kv.find(x => x.id === 'program').val);
  console.log('moderate legs and Friday: defaults, phone migration, history and idempotency OK');
})().catch(err => { console.error(err); process.exitCode = 1; });
