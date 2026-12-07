const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const context = vm.createContext({ document: { addEventListener() {} }, fmt: n => String(n) });
function load(file, expose) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8') + `\n;globalThis.__test = ${expose};`, context);
  return context.__test;
}
const ex = load('exercises.js', 'EX');
const fix = load('db.js', 'fixInclineWorkout');
const day = { items: [{ ex: 'incl_db', sets: 3 }] };
const original = JSON.stringify(day);
const w = { id: 'mxcnuh5jhglp', date: '2026-12-07', day: 'A', done: true, items: [
  { ex: 'bench', sets: [] },
  { ex: 'incl_db', plan: { sets: 3, lo: 8, hi: 12, rest: 120 }, note: 'Делал со штангой на наклонной скамье', sets: [
    { kg: 20, reps: 6, wm: 'each', t: 1, feel: 2 },
    { kg: 20, reps: 8, wm: 'each', t: 2, feel: 2 },
    { kg: 20, reps: 8, wm: 'total', t: 3, feel: 3 },
  ] },
] };
assert.equal(fix(w), true);
assert.equal(w.items[1].ex, 'incl_bb');
assert.equal(w.items[1].orig, 'incl_db');
assert.deepEqual(Array.from(w.items[1].sets, s => [s.kg, s.reps, s.wm, s.t, s.feel]), [[20, 6, 'total', 1, 2], [20, 8, 'total', 2, 2], [20, 8, 'total', 3, 3]]);
assert.deepEqual([w.items[1].plan.lo, w.items[1].plan.hi, w.items[1].plan.rest], [8, 12, 120]);
assert.match(w.items[1].note, /20 кг блинов суммарно \(без грифа\)/);
assert.equal(JSON.stringify(day), original, 'future Monday plan unchanged');
assert.equal(fix(w), false, 'idempotent');
const unrelated = { ...w, id: 'other', items: [{ ex: 'incl_db', sets: [{kg: 15, wm:'each'}] }] };
assert.equal(fix(unrelated), false);
assert.equal(unrelated.items[0].ex, 'incl_db');
assert.equal(ex.incl_bb.equip, 'barbell');
assert.equal(ex.incl_bb.step, 2);
assert.equal(ex.bench.step, 2);
const backup = JSON.parse(fs.readFileSync(path.join(root, '..', 'trener-data', 'trener', 'latest.json'), 'utf8'));
const savedProgram = JSON.stringify(backup.program);
const savedWorkout = backup.workouts.find(x => x.id === 'mxcnuh5jhglp');
assert.ok(savedWorkout, 'real backup has the target workout');
const savedNote = savedWorkout.items.find(x => x.ex === 'incl_db').note;
assert.equal(fix(savedWorkout), true, 'migration works on actual pre-update data');
assert.ok(savedWorkout.items.find(x => x.ex === 'incl_bb').note.startsWith(savedNote), 'original note is preserved');
assert.deepEqual(Array.from(savedWorkout.items.find(x => x.ex === 'incl_bb').sets, s => [s.kg, s.reps, s.wm]), [[20,6,'total'],[20,8,'total'],[20,8,'total']]);
assert.equal(JSON.stringify(backup.program), savedProgram, 'real Monday plan remains unchanged');
const plates = load('workout.js', 'plates');
assert.match(plates(20), /на сторону 10/);
assert.match(plates(22), /на сторону 10 \+ 1/);
assert.doesNotMatch(plates(20), /гриф 20/);
console.log('incline correction, barbell steps and plates: OK');
