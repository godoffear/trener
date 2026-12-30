const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const NativeDate = Date;
function makeContext(date) {
  const fixed = date + 'T12:00:00';
  const ctx = vm.createContext({
    Date: class extends NativeDate {
      constructor(...args) { super(...(args.length ? args : [fixed])); }
      static now() { return new NativeDate(fixed).getTime(); }
    },
    document: { addEventListener() {}, querySelector() { return { innerHTML: '' }; } },
    setTimeout() {}, addEventListener() {}, scrollTo() {},
  });
  for (const file of ['exercises.js','program.js','progression.js','db.js','workout.js','app.js']) {
    let src = fs.readFileSync(path.join(__dirname,'..','js',file),'utf8');
    if (file === 'app.js') src = src.split('// ───── Запуск ─────')[0];
    vm.runInContext(src,ctx);
  }
  vm.runInContext('D.settings = defaultSettings(); D.program = defaultProgram(); D.workouts = [];',ctx);
  return ctx;
}
const expected = {
  '2026-12-27':'rest','2026-12-28':'A','2026-12-29':'B','2026-12-30':'C','2026-12-31':'D',
  '2027-01-01':'rest','2027-01-02':'E','2027-01-03':'rest',
  '2027-01-04':'A','2027-01-05':'B','2027-01-06':'walk','2027-01-07':'C',
  '2027-01-08':'D','2027-01-09':'E','2027-01-10':'rest',
  '2026-12-14':'rest','2026-12-15':'A','2026-12-16':'B','2026-12-17':'C','2026-12-18':'D','2026-12-19':'E','2026-12-20':'rest'
};
const ctx=makeContext('2026-12-29');
for (const [date, plan] of Object.entries(expected)) {
  assert.equal(vm.runInContext('planOf(pk('+JSON.stringify(date)+'))',ctx),plan,date);
}
const week = vm.runInContext("vWeek(pk('2027-01-01'),pk('2026-12-29'))",ctx);
for (const [date,dot] of [['2026-12-30','train'],['2026-12-31','train'],['2027-01-01',''],['2027-01-02','train'],['2027-01-03','']]) {
  const row=week.split('data-k="'+date+'"')[1].split('</button>')[0];
  assert.ok(row.includes('<i class="'+dot+'">'),date);
}
for (const [from,to] of [['2026-12-29','2026-12-30'],['2026-12-30','2026-12-31'],['2026-12-31','2027-01-02'],['2027-01-01','2027-01-02'],['2027-01-02','2027-01-04'],['2027-01-03','2027-01-04']]) assert.equal(vm.runInContext('dk(nextTraining(pk('+JSON.stringify(from)+')).d)',ctx),to,from);
assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify(Array.from({length:7},(_,i)=>planOf(addDays(pk('2026-12-28'),i))))",ctx)),['A','B','C','D','rest','E','rest']);
for(const date of ['2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03','2027-01-04','2027-01-08','2027-01-09']) {
  const c=makeContext(date), p=expected[date];
  const before=vm.runInContext('JSON.stringify(D)',c), html=vm.runInContext('vToday()',c);
  assert.equal(vm.runInContext('JSON.stringify(D)',c),before,'view does not write storage');
  assert.equal(html.includes('Начать тренировку'),p!=='rest',date);
  if(p==='rest') { assert.ok(html.includes('Силовой нет.')); continue; }
  vm.runInContext("render=()=>{};closeSheet=()=>{};idb={transaction:()=>({objectStore:()=>({put:()=>({})})})};startWorkout(planOf(new Date()),false)",c);
  assert.equal(vm.runInContext('D.active.day',c),p);
  assert.equal(vm.runInContext('D.active.date',c),date);
  assert.equal(vm.runInContext('JSON.stringify(D.active.items.map(x=>x.ex))',c),vm.runInContext('JSON.stringify(dayItems(D.active.day, weekMode(new Date()), new Date()).map(x=>x.ex))',c));
  assert.equal(vm.runInContext('JSON.stringify(D.program)',c),JSON.stringify(JSON.parse(before).program));
}
console.log('Holiday schedule: 22 dates, calendar dots, 6 next-workout checks, 8 day views, 6 starts; ordinary template unchanged.');
