// Regression: 28 Dec incline dumbbell press was 12.5 kg PER dumbbell.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const backupFile = process.env.TRENER_TEST_BACKUP;
const backup = backupFile ? JSON.parse(fs.readFileSync(backupFile, 'utf8')) : null;
const ctx = vm.createContext({ document: { addEventListener() {} }, window: {}, fmt: n => String(n).replace('.', ',') });
ctx.setTimeout = () => {};
ctx.addEventListener = () => {};
function load(file, expose) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8') + `\n;globalThis.__test = ${expose};`, ctx);
  return ctx.__test;
}
const EX = load('exercises.js', 'EX');
const fix = load('db.js', 'fixInclineDumbbellDec28');
assert.equal(EX.incl_db.defWm, 'each');
const original = backup ? backup.workouts.find(w => w.id === 'my6m32mghu54') : {
  id: 'my6m32mghu54', date: '2026-12-28', day: 'A', done: true, items: [
    { ex: 'bench', sets: [{kg: 30, wm: 'total'}] },
    { ex: 'incl_db', plan: {sets: 3, lo: 8, hi: 12, rest: 120}, note: '', sets: [
      {kg: 12.5, reps: 12, wm: 'total', feel: 2},
      {kg: 12.5, reps: 12, wm: 'total', feel: 2},
      {kg: 12.5, reps: 12, wm: 'total', feel: 3},
    ]},
  ],
};
assert.ok(original, 'real backup must contain the specific workout');
const w = structuredClone(original);
assert.equal(fix(w), true);
const target = w.items.find(i => i.ex === 'incl_db');
assert.deepEqual(target.sets.map(s => [s.kg, s.reps, s.wm]), [
  [12.5, 12, 'each'], [12.5, 12, 'each'], [12.5, 12, 'each'],
]);
assert.deepEqual(target.plan, original.items.find(i => i.ex === 'incl_db').plan);
assert.deepEqual(w.items.filter(i => i.ex !== 'incl_db'), original.items.filter(i => i.ex !== 'incl_db'));
assert.equal(fix(w), false, 'idempotent');
for (const variant of [
  { ...original, id: 'other' }, { ...original, date: '2026-12-21' },
  { ...original, done: false }, { ...original, items: [{ ex: 'incl_db', sets: [{kg: 10, wm: 'total', reps: 12}] }] },
]) {
  const copy = structuredClone(variant), before = JSON.stringify(copy);
  assert.equal(fix(copy), false);
  assert.equal(JSON.stringify(copy), before);
}
const rows = { kv: [
  { id: 'settings', val: structuredClone(backup ? backup.settings : { wmode: { incl_db: 'total', row: 'total' }, chestPressEachMode: 1 }) },
  { id: 'program', val: structuredClone(backup ? backup.program : { v: 27, days: {} }) },
  { id: 'active', val: structuredClone(backup ? backup.active : null) },
], workouts: structuredClone(backup ? backup.workouts : [original]), walks: [], body: [] };
const activeBefore = JSON.stringify(rows.kv.find(x => x.id === 'active').val);
const otherWorkoutsBefore = JSON.stringify(rows.workouts.filter(x => x.id !== original.id));
const programBefore = JSON.stringify(rows.kv.find(x => x.id === 'program').val);
const request = result => { const r = { result }; queueMicrotask(() => r.onsuccess()); return r; };
ctx.PROGRAM_V = 27;
ctx.indexedDB = { open: () => request({ transaction: store => ({ objectStore: () => ({
  getAll: () => request(rows[store]),
  put: val => {
    const i = rows[store].findIndex(x => x.id === val.id);
    if (i < 0) rows[store].push(val); else rows[store][i] = val;
    return request(val);
  },
}) }) }) };
(async () => {
  const originalWorkouts = JSON.stringify(rows.workouts);
  await vm.runInContext('dbLoad()', ctx);
  const settings = rows.kv.find(x => x.id === 'settings').val;
  assert.equal(settings.wmode.incl_db, 'each');
  assert.equal(settings.fixInclDbDec28, 1);
  assert.equal(settings.inclDbEachDec28, 1);
  assert.equal(rows.workouts.find(x => x.id === original.id).items.find(x => x.ex === 'incl_db').sets[0].wm, 'each');
  assert.equal(JSON.stringify(rows.workouts.filter(x => x.id !== original.id)), otherWorkoutsBefore);
  const expectedWorkouts = JSON.parse(originalWorkouts);
  for (const s of expectedWorkouts.find(x => x.id === original.id).items.find(x => x.ex === 'incl_db').sets) s.wm = 'each';
  assert.equal(JSON.stringify(rows.workouts), JSON.stringify(expectedWorkouts), 'only the three mode tags changed');
  assert.equal(JSON.stringify(rows.kv.find(x => x.id === 'active').val), activeBefore);
  assert.equal(JSON.stringify(rows.kv.find(x => x.id === 'program').val), programBefore);
  const first = JSON.stringify(rows.workouts);
  await vm.runInContext('dbLoad()', ctx);
  assert.equal(JSON.stringify(rows.workouts), first, 'reload idempotent');
  const { modeOf, setMode, sameMode } = load('app.js', '({ modeOf, setMode, sameMode })');
  ctx.dbLoad = async () => {};
  assert.equal(modeOf('incl_db'), 'each');
  assert.equal(setMode(target.sets[0], 'incl_db'), 'each');
  const workout = load('workout.js', '({ setText, matchedSets, lastSession })');
  ctx.render = () => {};
  ctx.setInterval = () => {};
  ctx.PRESETS = [];
  ctx.openSheet = () => {};
  assert.equal(sameMode({ it: original.items.find(x => x.ex === 'incl_db') }, 'incl_db'), false);
  assert.equal(workout.setText(EX.incl_db, target.sets[0]), '12,5 × 12');
  assert.equal(workout.setText(EX.incl_db, original.items.find(x => x.ex === 'incl_db').sets[0]), 'обе 12,5 × 12');
  assert.equal(workout.matchedSets(original.items.find(x => x.ex === 'incl_db'), 'incl_db').length, 0);
  console.log('incl_db 12.5 kg per dumbbell; precise migration, mode and isolation: OK');
})().catch(err => { console.error(err); process.exitCode = 1; });
