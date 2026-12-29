const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const context = vm.createContext({ document: { addEventListener() {} } });
const load = (file, expose) => {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8') + `\n;globalThis.__test = ${expose};`, context);
  return context.__test;
};
const EX = load('exercises.js', 'EX');
const { musclesHTML } = load('muscles.js', '({musclesHTML})');
const { defaultProgram, restOf, PROGRAM_V } = load('program.js', '({defaultProgram, restOf, PROGRAM_V})');
assert.equal(PROGRAM_V, 27);
assert.equal(EX.lever_row_one.defWm, 'each');
assert.equal(EX.lever_row_one.equip, 'machine');
assert.equal(EX.lever_row_one.step, 2.5);
assert.equal(EX.lever_row_one.img, 'Chest_Supported_Lever_Row');
for (const frame of ['0.webp', '1.webp']) {
  const file = path.join(root, 'img', 'ex', EX.lever_row_one.img, frame);
  assert.ok(fs.statSync(file).size > 1000, `${file} missing or empty`);
  assert.equal(fs.readFileSync(file).toString('ascii', 8, 12), 'WEBP');
}
const map = musclesHTML(EX.lever_row_one);
assert.ok(map.includes('class="mmap"') && map.includes('mm-p') && map.includes('mm-s'), 'muscle map needs primary and secondary zones');
assert.ok(map.includes('aria-label="Сзади"') && map.includes('aria-label="Спереди"'));
assert.equal(musclesHTML(EX.db_row).includes('class="mmap"'), true);
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
assert.match(sw, /filter\(Boolean\)/);
assert.match(sw, /\/0\.webp/);
assert.match(sw, /\/1\.webp/);
const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
assert.match(app, /function photosHTML\(e, withMap\)/);
assert.match(app, /const mus = musclesHTML\(e\)/);
assert.match(app, /img\/ex\/\$\{e\.img\}\/0\.webp/);
assert.match(app, /img\/ex\/\$\{e\.img\}\/1\.webp/);
assert.ok(Number(app.match(/const APP_VERSION = '([0-9]+)\.[0-9]+'/)[1]) >= 60, 'current version retains the lever-row regression');
assert.equal(restOf('lever_row_one'), 120);
const item = defaultProgram().days.D.items.find(x => x.ex === 'lever_row_one');
assert.deepEqual([item.sets, item.lo, item.hi, item.rest], [3, 8, 12, 120]);
assert.equal(defaultProgram().days.D.items.some(x => x.ex === 'db_row'), false);
const saved = { program: { ...defaultProgram(), v: 23 }, workouts: [{ id: 'unrelated', date: '2026-11-27', done: true, items: [{ ex: 'db_row', sets: [{ kg: 20, wm: 'each', reps: 12 }] }] }], active: null, walks: [], body: [] };
saved.program.days.D.items.find(x => x.ex === 'lever_row_one').ex = 'db_row';
const originalWorkouts = JSON.stringify(saved.workouts);
const originalActive = JSON.stringify(saved.active);
const originalOtherDays = JSON.stringify(Object.fromEntries(Object.entries(saved.program.days).filter(([id]) => !['D', 'E'].includes(id))));
assert.equal(saved.program.v, 23);
assert.equal(saved.program.days.D.items.find(x => x.ex === 'db_row').rest, 120);
const rows = { kv: [{ id: 'settings', val: { fix22: 1, fix32: 1, fix49: 1 } }, { id: 'program', val: saved.program }], workouts: saved.workouts, walks: saved.walks || [], body: saved.body || [] };
const request = result => { const r = { result }; queueMicrotask(() => r.onsuccess()); return r; };
context.indexedDB = { open: () => request({ transaction: store => ({ objectStore: () => ({
  getAll: () => request(rows[store]),
  put: val => { const i = rows[store].findIndex(x => x.id === val.id); if (i < 0) rows[store].push(val); else rows[store][i] = val; return request(val); },
}) }) }) };
load('db.js', 'dbLoad');
(async () => {
  await vm.runInContext('dbLoad()', context);
  const program = rows.kv.find(x => x.id === 'program').val;
  assert.equal(program.v, 27);
  assert.equal(program.days.D.items.some(x => x.ex === 'db_row'), false);
  const migrated = program.days.D.items.find(x => x.ex === 'lever_row_one');
  assert.deepEqual([migrated.sets, migrated.lo, migrated.hi, migrated.rest], [3, 8, 12, 120]);
  assert.equal(JSON.stringify(Object.fromEntries(Object.entries(program.days).filter(([id]) => !['D', 'E'].includes(id)))), originalOtherDays);
  assert.equal(JSON.stringify(rows.workouts), originalWorkouts);
  assert.equal(JSON.stringify(saved.active), originalActive);
  await vm.runInContext('dbLoad()', context);
  assert.equal(rows.kv.find(x => x.id === 'program').val.days.D.items.filter(x => x.ex === 'lever_row_one').length, 1);
  console.log('lever row: default, saved-program migration, unchanged history, idempotency OK');
})().catch(err => { console.error(err); process.exitCode = 1; });
