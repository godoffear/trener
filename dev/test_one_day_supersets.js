const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const fixed = '2026-12-31T12:00:00', NativeDate = Date;
const c = vm.createContext({
  Date: class extends NativeDate { constructor(...args) { super(...(args.length ? args : [fixed])); } static now(){return new NativeDate(fixed).getTime()} },
  document: { hidden:false, addEventListener(){}, querySelector(){return null} },
  navigator: {}, setTimeout(){}, clearTimeout(){}, setInterval(){return 1}, clearInterval(){}, addEventListener(){}, scrollTo(){}
});
for (const f of ['exercises.js','program.js','progression.js','db.js','workout.js','app.js']) {
  let s = fs.readFileSync(path.join(__dirname,'../js',f),'utf8');
  if(f==='app.js')s=s.split('// ───── Запуск ─────')[0];
  vm.runInContext(s,c);
}
const ev=s=>vm.runInContext(s,c), json=s=>JSON.parse(ev('JSON.stringify('+s+')'));
ev("D.settings=defaultSettings();D.settings.weight=83;D.program=defaultProgram();D.workouts=[];D.body=[];D.walks=[];render=()=>{};closeSheet=()=>{};openSheet=html=>{globalThis.lastSheet=html};idb={transaction:()=>({objectStore:()=>({put:()=>({})})})}");
const original=json('D.program'), snapshot=JSON.stringify(original);
const today=json("dayItems('D',null,pk('2026-12-31'))");
const exs=['chest_press','gravitron','incl_press_m','lever_row_one','incl_fly','rear_fly','cable_lat_raise','lat_raise','chair_lr','db_side_bend'];
assert.deepEqual(today.map(x=>x.ex),exs);
assert.deepEqual(today.map(x=>x.oncePair||0),[1,1,2,2,3,3,0,0,4,4]);
assert.deepEqual(today.map(x=>!!x.ss),[false,true,false,true,false,true,false,false,false,true]);
assert.equal(today.reduce((n,x)=>n+x.sets,0),28);
const strip=x=>{let {oncePair,ss,...rest}=x;return rest};
for(const item of today){
  const old=original.days.D.items.find(x=>x.ex===item.ex);
  assert.deepEqual(strip(item),strip(old),'same complete plan fields '+item.ex);
  const w=ev("JSON.stringify(progOf("+JSON.stringify(item.ex)+","+JSON.stringify(item)+"))");
  assert.equal(w,ev("JSON.stringify(progOf("+JSON.stringify(item.ex)+","+JSON.stringify(old)+"))"),'same weights '+item.ex);
}
for(const dt of ['2026-12-29','2026-12-30','2027-01-01','2027-01-02','2027-01-03','2027-01-08','2027-02-05']){
  assert.deepEqual(json("dayItems('D',null,pk('"+dt+"'))"),original.days.D.items);
}
for(const d of ['A','B','C','E'])assert.deepEqual(json("dayItems('"+d+"',null,pk('2026-12-31'))"),original.days[d].items);
assert.equal(ev('JSON.stringify(D.program)'),snapshot);
let html=ev('vToday()');
assert.equal([...html.matchAll(/class="once-ss-label">Суперсет [1-4]/g)].length,4);
ev("selDay='2027-01-08'");assert.equal([...ev('vToday()').matchAll(/class="once-ss-label">Суперсет /g)].length,1,'ordinary D shows only pre-existing abs pair');
ev("selDay='2026-12-30'");assert.equal([...ev('vToday()').matchAll(/class="once-ss-label">Суперсет /g)].length,1,'C shows only pre-existing pair');
ev("selDay=null;D.program.days.D.items[0].sets=4");assert.equal(json("dayItems('D',null,pk('2026-12-31'))")[0].sets,4);
assert.equal(ev("dayItems('D',null,pk('2026-12-31')).some(x=>x.oncePair)"),false,'custom unequal pair counts not mutated');
ev('D.program=defaultProgram();startWorkout("D",false);sheetOpen=false;tab="workout"');
assert.equal(ev('D.active.date'),'2026-12-31');
assert.deepEqual(json('D.active.items.map(x=>x.ex)'),exs);
assert.deepEqual(json('D.active.items.map(x=>x.oncePair||0)'),[1,1,2,2,3,3,0,0,4,4]);
let sequence=[];for(let i=0;i<28;i++){
  const index=ev('D.active.cur'), item=json('curItem()');
  sequence.push(item.ex);ev('entry={kg:20,reps:curItem().plan.lo};logSet(true)');
  // each paired first exercise has no rest; latter starts full normal rest;
  // isolated exercises retain old timer.
  const expectedRest=item.oncePair&&!item.ss?0:item.oncePair ? Math.max(today[index].rest,today[index-1].rest):today[index].rest;
  assert.equal(ev('D.active.restUntil ? (D.active.restUntil-Date.now())/1000 : 0'),expectedRest,item.ex);
  ev('curItem().sets.at(-1).feel=2;afterRating(D.active,D.active.cur)');
  if(i===4){ev('D.active=JSON.parse(JSON.stringify(D.active))');assert.equal(ev('curItem().oncePair'),1,'saved snapshot resumes same pair');}
}
assert.deepEqual(sequence,[
  ...Array(3).fill(['chest_press','gravitron']).flat(),...Array(3).fill(['incl_press_m','lever_row_one']).flat(),
  ...Array(3).fill(['incl_fly','rear_fly']).flat(), 'cable_lat_raise','cable_lat_raise','lat_raise','lat_raise',
  ...Array(3).fill(['chair_lr','db_side_bend']).flat()
]);
assert.equal(ev('D.active.items.flatMap(workSets).length'),28);
assert.equal(ev('D.active.items.every(x=>workSets(x).length===x.plan.sets)'),true);
assert.equal(ev('JSON.stringify(D.program)'),snapshot);
assert.match(c.lastSheet,/Тренировка выполнена/);
assert.equal(ev('D.workouts.length'),0,'workout remains active until explicit finish');
console.log('ONE_DAY_SUPERSETS_PASS: 28/28 sets, 4 pairs, complete stored plan/weights unchanged, 7 other dates, other 4 days, three new pairs only 31.12, old pair labels elsewhere, custom fallback, resume, exact rest timer, finish gate');
console.log('Actual estimate ≈',ev("dayMinutes({items:dayItems('D',null,pk('2026-12-31'))})"),'minutes; baseline displayed estimate ≈',ev("dayMinutes(D.program.days.D)"),'minutes (legacy omits core second working time)');
