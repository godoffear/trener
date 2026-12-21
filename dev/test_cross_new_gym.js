const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ctx = vm.createContext({ document: { addEventListener() {}, querySelector() { return { innerHTML: '' }; } }, setTimeout() {}, addEventListener() {}, fmt: n => String(n) });
function load(file, expose) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8') + `\n;globalThis.__test = ${expose};`, ctx);
  return ctx.__test;
}
const { EX, STACKS } = load('exercises.js', '({EX, STACKS})');
const { PROGRAM_V, defaultProgram } = load('program.js', '({PROGRAM_V, defaultProgram})');
const Progression = load('progression.js', 'Progression');
load('db.js', 'D');
const { lastSession, ensureEntry, findRecords } = load('workout.js', '({lastSession, ensureEntry, findRecords})');
const { progOf, stackOf } = load('app.js', '({progOf, stackOf})');

assert.deepEqual(Array.from(STACKS.cross), Array.from({length: 20}, (_, i) => (i + 1) * 5), 'all photographed plates must be available');
for (const id of Object.keys(EX).filter(id => EX[id].stack === 'cross'))
  assert.deepEqual(Array.from(stackOf(id)), Array.from(STACKS.cross), `new stack for ${id}`);
assert.equal(PROGRAM_V, 27);
const friday = defaultProgram().days.D.items.find(x => x.ex === 'cable_lat_raise');
assert.equal(friday.firstKg, undefined, 'old 7 kg Friday hint must not return');
assert.equal(friday.sets, 2, 'machine switch must not add training volume');

vm.runInContext(`D.settings = defaultSettings(); D.program = defaultProgram(); D.workouts = [
  {date:'2026-12-11',day:'D',done:true,items:[
    {ex:'cable_lat_raise',sets:[15,9,6].map(reps=>({kg:9,reps}))},
    {ex:'low_crossover',sets:[15,15,12].map(reps=>({kg:18,reps}))}
  ]},
  {date:'2026-12-18',day:'D',done:true,items:[
    {ex:'cable_lat_raise',plan:{firstKg:7},sets:[16,16].map(reps=>({kg:5,reps}))}
  ]}
];`, ctx);
const lateral = progOf('cable_lat_raise', friday, false);
assert.equal(lateral.kg, 5, 'the real 5 kg × 16/16 from the new gym anchors progression');
assert.equal(lateral.kind, 'same');
assert.equal(lastSession('cable_lat_raise').date, '2026-12-18');
const unknown = defaultProgram().days.A.items.find(x => x.ex === 'low_crossover');
assert.equal(progOf('low_crossover', unknown, false).kind, 'start', 'old gym cannot calibrate a new exercise');
assert.equal(lastSession('low_crossover'), null, 'old gym must not prefill the new workout');
vm.runInContext("D.active = { id:'test', cur:0, light:false, items:[{ ex:'low_crossover', plan:{sets:3,lo:12,hi:15}, sets:[] }] }; entry = null;", ctx);
ensureEntry();
assert.equal(vm.runInContext('entry.kg', ctx), null, 'first new-gym session must ask for manual calibration');
assert.equal(vm.runInContext('entry.reps', ctx), 12);
assert.equal(findRecords({items:[{ex:'cable_lat_raise',plan:{lo:12,hi:20},sets:[{kg:5,reps:17}]}]}).length, 1,
  'new machine records must be compared only with new machine, not 9 kg from the old gym');

const cautious = Progression.suggest({sessions:[{sets:[{kg:5,reps:24},{kg:5,reps:24}]}],lo:12,hi:20,planSets:2,stack:STACKS.cross,maxJumpRatio:1.4});
assert.equal(cautious.kind, 'same', 'never auto-double 5 to 10 kg');
assert.equal(cautious.kg, 5);
const moderate = Progression.suggest({sessions:[{sets:[{kg:15,reps:17},{kg:15,reps:17}]}],lo:12,hi:15,planSets:2,stack:STACKS.cross,maxJumpRatio:1.4});
assert.equal(moderate.kind, 'up', 'allow a smaller step once rep target is reached');
assert.equal(moderate.kg, 20);
if (process.argv[2]) {
  const backup = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  ctx.backup = backup;
  vm.runInContext('D.workouts = backup.workouts; D.program = defaultProgram(); D.settings = backup.settings;', ctx);
  const fromReal = progOf('cable_lat_raise', friday, false);
  const latest = backup.workouts.filter(w=>w.done && w.date>='2026-12-18' && w.items.some(it=>it.ex==='cable_lat_raise')).at(-1);
  assert.ok(latest, 'new-gym calibration is recorded in backup');
  const lastKg = latest.items.find(it=>it.ex==='cable_lat_raise').sets.filter(s=>!s.warm).at(-1).kg;
  assert.equal(fromReal.kg, lastKg, 'real backup should recommend the last new-gym setting without mixing old records');
  assert.equal(lastSession('cable_lat_raise').date, latest.date);
  assert.ok(backup.workouts.some(w => w.date === '2026-12-11' && w.items.some(it => it.ex === 'cable_lat_raise' && it.sets.some(s => s.kg === 9))), 'old 9 kg log remains available');
}
console.log('new crossover: 20 plates, history reset at gym switch, 5 kg calibration, no extra sets, large jumps held OK');
