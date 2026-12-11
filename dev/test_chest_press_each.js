const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const ctx = vm.createContext({ document: { addEventListener() {} }, setTimeout() {}, addEventListener() {}, fmt: n => String(n).replace('.', ',') });
function load(file, expose) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8') + `\n;globalThis.__test = ${expose};`, ctx);
  return ctx.__test;
}
const ex = load('exercises.js', 'EX');
assert.equal(ex.chest_press.defWm, 'each');
const fix = load('db.js', 'fixChestPressWorkout');
const original = { id: 'mxicilga33p3', date: '2026-12-11', day: 'D', done: true, items: [
  { ex: 'chest_press', plan: { sets: 3 }, sets: [
    { kg: 55, wm: 'total', reps: 12 }, { kg: 55, wm: 'total', reps: 12 }, { kg: 55, wm: 'total', reps: 10 },
  ] },
] };
const saved = JSON.parse(JSON.stringify(original));
assert.equal(fix(saved), true);
const sets = saved.items.find(it => it.ex === 'chest_press').sets;
assert.deepEqual(sets.map(s => [s.kg, s.wm, s.reps]), [[27.5, 'each', 12], [27.5, 'each', 12], [27.5, 'each', 10]]);
assert.equal(fix(saved), false, 'migration idempotent');
assert.equal(saved.items.find(it => it.ex === 'chest_press').plan.sets, 3);
const older = { ...original, id: 'older', date: '2026-11-27', items: [{ ex: 'chest_press', sets: [{ kg: 55, wm: 'total' }] }] };
const olderBefore = JSON.stringify(older);
assert.equal(fix(older), false);
assert.equal(JSON.stringify(older), olderBefore, 'past workouts unchanged');
const active = { ...original, done: false };
assert.equal(fix(active), false);
assert.equal(JSON.stringify(active.items), JSON.stringify(original.items), 'no edit to unfinished workouts');
const other = { ...original, id: 'other' };
assert.equal(fix(other), false);
assert.equal(JSON.stringify(other.items), JSON.stringify(original.items));
const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
vm.runInContext(app.slice(app.indexOf('const defMode ='), app.indexOf('const sameMode =')), ctx);
const { setText } = load('workout.js', '({ setText })');
assert.match(setText(ex.chest_press, sets[0]), /^по 27,5 × 12$/);
const four = JSON.parse(JSON.stringify(original));
four.items[0].sets.push({ kg: 55, wm: 'total', reps: 10 });
assert.equal(fix(four), true);
assert.equal(four.items[0].sets[3].kg, 27.5, 'fourth set, if logged, is also per side');
// Exercise the real dbLoad path with an in-memory IndexedDB substitute.
const rows = { kv: [
  { id: 'settings', val: { fix22: 1, fix32: 1, fix49: 1, wmode: { chest_press: 'total', bench: 'total' } } },
  { id: 'program', val: { v: 24, days: {} } },
], workouts: [JSON.parse(JSON.stringify(original)), older], walks: [], body: [] };
const request = result => { const r = { result }; queueMicrotask(() => r.onsuccess()); return r; };
ctx.PROGRAM_V = 24;
ctx.indexedDB = { open: () => request({ transaction: store => ({ objectStore: () => ({
  getAll: () => request(rows[store]),
  put: val => {
    const i = rows[store].findIndex(x => x.id === val.id);
    if (i < 0) rows[store].push(val); else rows[store][i] = val;
    return request(val);
  },
}) }) }) };
(async () => {
  await vm.runInContext('dbLoad()', ctx);
  const settings = rows.kv.find(x => x.id === 'settings').val;
  assert.equal(settings.wmode.chest_press, 'each');
  assert.equal(settings.wmode.bench, 'total');
  assert.equal(settings.fixChestPressDec11, 1);
  assert.equal(rows.workouts.find(w => w.id === original.id).items[0].sets[0].kg, 27.5);
  assert.equal(rows.workouts.find(w => w.id === older.id).items[0].sets[0].kg, 55);
  await vm.runInContext('dbLoad()', ctx);
  assert.equal(rows.workouts.find(w => w.id === original.id).items[0].sets[0].kg, 27.5, 'restart is idempotent');
  console.log('chest press per-side correction and dbLoad: OK');
})().catch(err => { console.error(err); process.exitCode = 1; });
