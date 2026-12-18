const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const input = process.argv[2];
if (!input) { console.log('SKIP real backup: pass path/to/latest.json'); process.exit(0); }
const backup = JSON.parse(fs.readFileSync(input, 'utf8'));
const root = path.join(__dirname, '..', 'js');
async function migrate(source) {
  const ctx = vm.createContext({ document: { addEventListener() {} }, queueMicrotask });
  for (const [file, name] of [['exercises.js', 'EX'], ['program.js', 'PROGRAM_V'], ['db.js', 'dbLoad']])
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8') + `\n;globalThis.__test = ${name}`, ctx);
  const rows = { kv: ['settings', 'program', 'active', 'insights'].map(id => ({ id, val: structuredClone(source[id]) })),
    workouts: structuredClone(source.workouts), walks: structuredClone(source.walks), body: structuredClone(source.body), hlog: structuredClone(source.hlog || []) };
  const request = result => { const r = {result}; queueMicrotask(() => r.onsuccess()); return r; };
  ctx.indexedDB = { open: () => request({ transaction: store => ({ objectStore: () => ({
    getAll: () => request(rows[store]),
    put: val => { const i = rows[store].findIndex(x => x.id === val.id); if (i < 0) rows[store].push(val); else rows[store][i] = val; return request(val); },
  }) }) }) };
  await vm.runInContext('dbLoad()', ctx);
  return { ctx, rows, program: rows.kv.find(x => x.id === 'program').val };
}
(async () => {
  // Control run starts at v25; the new migration must preserve every unrelated field.
  const control = await migrate({ ...backup, program: { ...backup.program, v: 25 } });
  const result = await migrate(backup);
  const p = result.program;
  assert.equal(p.v, 26);
  assert.deepEqual(Array.from(p.days.E.items, x => [x.ex, x.sets]), [['machine_squat', 2], ['rdl', 2], ['calf', 3]]);
  assert.deepEqual(Array.from(p.days.D.items, x => x.ex), [
    'chest_press', 'incl_press_m', 'gravitron', 'lever_row_one', 'incl_fly',
    'cable_lat_raise', 'lat_raise', 'rear_fly', 'chair_lr', 'db_side_bend',
  ]);
  assert.deepEqual(Array.from(p.days.D.items, x => !!x.ss), [false, false, false, false, false, false, false, false, false, true]);
  assert.deepEqual(Array.from(p.days.D.items.filter(x => ['cable_lat_raise', 'lat_raise'].includes(x.ex)), x => [x.ex, x.sets, x.rest, x.ss, x.firstKg]),
    [['cable_lat_raise', 2, 120, undefined, undefined], ['lat_raise', 2, 120, undefined, 5]]);
  assert.equal(p.days.D.items.at(-1).ss, true, 'unrelated last superset remains');
  for (const d of ['A', 'B', 'C']) assert.equal(JSON.stringify(p.days[d]), JSON.stringify(control.program.days[d]));
  assert.equal(JSON.stringify(p.week), JSON.stringify(control.program.week));
  for (const store of ['workouts', 'walks', 'body', 'hlog']) assert.equal(JSON.stringify(result.rows[store]), JSON.stringify(control.rows[store]), `v25 should not change ${store}`);
  assert.equal(JSON.stringify(result.rows.kv.find(x => x.id === 'active').val), JSON.stringify(control.rows.kv.find(x => x.id === 'active').val));
  // A started workout remains untouched even when its old snapshot has firstKg: 7.
  const active = { id: 'ongoing', date: '2026-12-18', items: [{ ex: 'cable_lat_raise', plan: { firstKg: 7, sets: 2 }, sets: [{ kg: 5, reps: 16 }] }] };
  const resumed = await migrate({ ...backup, active });
  assert.equal(JSON.stringify(resumed.rows.kv.find(x => x.id === 'active').val), JSON.stringify(active));
  // A personally edited starting weight must not be overwritten by the targeted migration.
  const custom = structuredClone(backup.program);
  custom.days.D.items.find(x => x.ex === 'cable_lat_raise').firstKg = 10;
  const personalized = await migrate({ ...backup, program: custom });
  assert.equal(personalized.program.days.D.items.find(x => x.ex === 'cable_lat_raise').firstKg, 10);
  const snapshot = JSON.stringify(p);
  await vm.runInContext('dbLoad()', result.ctx);
  assert.equal(JSON.stringify(result.rows.kv.find(x => x.id === 'program').val), snapshot, 'idempotent');
  console.log('real backup migration: complete days D/E, old fixes unchanged, history/active preserved, idempotent OK');
})().catch(err => { console.error(err); process.exitCode = 1; });
