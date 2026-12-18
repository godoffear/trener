const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ctx = vm.createContext({ document: { addEventListener() {}, querySelector() { return { innerHTML: '' }; } }, setTimeout() {}, addEventListener() {}, fmt: n => String(n) });
function load(file, expose) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8') + `\n;globalThis.__test = ${expose};`, ctx);
  return ctx.__test;
}
const EX = load('exercises.js', 'EX');
load('program.js', 'defaultProgram');
load('progression.js', 'Progression');
load('db.js', 'D');
load('workout.js', 'workSets');
const { progOf, progText } = load('app.js', '({progOf, progText})');
vm.runInContext(`D.settings = defaultSettings(); D.program = defaultProgram(); D.workouts = [
  {date:'2026-12-11',day:'D',done:true,items:[
    {ex:'cable_lat_raise',sets:[15,9,6].map(reps=>({kg:9,reps}))},
    {ex:'lat_raise',sets:[10,8,8].map(reps=>({kg:7.5,reps}))}
  ]},
  {date:'2026-12-12',day:'E',done:true,items:[
    {ex:'machine_squat',sets:[12,12,12,12].map(reps=>({kg:50,reps}))},
    {ex:'calf',sets:[15,15,15,15].map(reps=>({kg:60,reps}))}
  ]}
];`, ctx);
vm.runInContext('render=()=>{}; closeSheet=()=>{}; scrollTo=()=>{}; idb={transaction:()=>({objectStore:()=>({put:()=>({})})})};', ctx);
vm.runInContext("startWorkout('D', false)", ctx);
let live = vm.runInContext("D.active.items.filter(x => ['cable_lat_raise', 'lat_raise'].includes(x.ex))", ctx);
assert.deepEqual(Array.from(live, x => x.plan.firstKg), [undefined, 5], 'old crossover hint must not carry into new workout');
assert.deepEqual(Array.from(live, x => progOf(x.ex, x.plan, false).kg), [undefined, 5]);
assert.deepEqual(Array.from(vm.runInContext(`['cable_lat_raise', 'lat_raise'].map(ex => {
  D.active.cur = D.active.items.findIndex(x => x.ex === ex); entry = null; ensureEntry(); return entry.kg;
})`, ctx)), [null, 5], 'new block weight needs manual calibration; dumbbell remains 5');
vm.runInContext("startWorkout('E', false)", ctx);
live = vm.runInContext("D.active.items.filter(x => ['machine_squat', 'rdl', 'calf'].includes(x.ex))", ctx);
assert.deepEqual(Array.from(live, x => x.plan.noUp), [true, true, true], 'actual Saturday must retain the no-increase flags');
assert.notEqual(vm.runInContext("progOf('machine_squat', D.active.items[0].plan, false).kind", ctx), 'up');
const friday = vm.runInContext('D.program.days.D.items', ctx);
assert.equal(progOf('cable_lat_raise', friday.find(x => x.ex === 'cable_lat_raise'), false).kind, 'start');
for (const [ex, kg] of [['lat_raise', 5]]) {
  const item = friday.find(x => x.ex === ex), suggestion = progOf(ex, item, false);
  assert.equal(suggestion.kg, kg, `first ${ex} should suggest the agreed weight, not last week's`);
  assert.ok(progText(suggestion, EX[ex]).w.includes(String(kg)), 'weight visible in workout');
}
for (const ex of ['machine_squat', 'calf']) {
  const item = vm.runInContext('D.program.days.E.items', ctx).find(x => x.ex === ex);
  const suggestion = progOf(ex, item, false);
  assert.notEqual(suggestion.kind, 'up', `no automatic leg weight increase: ${ex}`);
  assert.ok(suggestion.kg <= (ex === 'calf' ? 60 : 50));
}
vm.runInContext(`D.workouts.push({date:'2026-12-18',day:'D',done:true,items:[
  {ex:'lat_raise',plan:{firstKg:5},sets:[12,12].map(reps=>({kg:5,reps}))}
]});`, ctx);
const next = progOf('lat_raise', friday.find(x => x.ex === 'lat_raise'), false);
assert.equal(next.kg, 5, 'after the first new Friday, use actual logged weight');
assert.notEqual(next.kind, 'initial', 'initial hint should not persist after completing Friday');
console.log('weight suggestions: new block needs calibration, dumbbell 5, legs no auto-increase OK');
