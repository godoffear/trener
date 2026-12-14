const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ctx = vm.createContext({ document: { addEventListener() {}, querySelector() { return { innerHTML: '' }; } }, setTimeout() {}, addEventListener() {}, scrollTo() {} });
for (const file of ['exercises.js', 'program.js', 'db.js', 'workout.js', 'app.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8'), ctx);
vm.runInContext('D.settings = defaultSettings(); D.program = defaultProgram(); D.workouts = [];', ctx);
const view = (date, day) => Array.from(vm.runInContext(`dayItems('${day}', null, new Date('${date}T12:00:00'))`, ctx), x => [x.ex, x.rest, x.sets]);
const original = view('2026-12-14', 'A');
assert.equal(vm.runInContext("planOf(new Date('2026-12-15T12:00:00'))", ctx), 'A');
assert.deepEqual(view('2026-12-15', 'A'), original.map(([ex, rest, sets]) => [ex, rest === 120 ? 90 : rest, sets]));
assert.deepEqual(view('2026-12-15', 'B'), view('2026-12-16', 'B'));
assert.deepEqual(view('2026-12-16', 'A'), original);
assert.deepEqual(view('2026-12-22', 'A'), original);
assert.deepEqual(Array.from(vm.runInContext('D.program.days.A.items', ctx), x => [x.ex, x.rest, x.sets]), original, 'stored template stays intact');
vm.runInContext(`Date = class extends Date { constructor(...args) { super(...(args.length ? args : ['2026-12-15T12:00:00'])); } static now() { return new globalThis.Date('2026-12-15T12:00:00').getTime(); } }; render=()=>{}; closeSheet=()=>{}; idb={transaction:()=>({objectStore:()=>({put:()=>({})})})}; startWorkout('A', false)`, ctx);
assert.deepEqual(Array.from(vm.runInContext('D.active.items', ctx), x => [x.ex, x.plan.rest, x.plan.sets]), view('2026-12-15', 'A'));
console.log('Dec 15: day A 120→90 only; active workout matches; template and other dates unchanged');
