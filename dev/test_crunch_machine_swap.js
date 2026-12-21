const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..', 'js');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const original = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : null;
const ctx = vm.createContext({ document:{addEventListener(){}}, addEventListener(){}, queueMicrotask, setTimeout(){} });
for (const name of ['exercises.js', 'program.js', 'db.js']) vm.runInContext(read(name), ctx);
const expected = {
  A:['bench','calf','incl_db','low_crossover','cable_lat_raise','rope_ovh','pushdown','crunch_m','chair_lr_diag'],
  C:['sh_press','cable_lat_raise','face_pull','incl_curl','rope_ovh','pushdown','crunch_m','side_plank'],
};
function checkProgram(program) {
  assert.equal(program.v,27);
  for (const [id, ids] of Object.entries(expected)) {
    const day = program.days[id];
    assert.deepEqual(Array.from(day.items, x=>x.ex), ids, `full ${id} exercise order`);
    const i = ids.indexOf('crunch_m'), abs = day.items[i];
    assert.equal(day.items[i-1].ex, 'pushdown', 'same superset partner');
    assert.deepEqual([abs.sets,abs.lo,abs.hi,abs.rest,abs.ss], [3,10,15,60,true], `${id} crunch plan`);
  }
}
checkProgram(vm.runInContext('defaultProgram()',ctx));
function rowsFor(backup) {
  const kv = ['settings','program','active','insights','hlog'].map(id=>({id,val:structuredClone(backup[id])}));
  const rows = {kv, workouts:structuredClone(backup.workouts||[]), walks:structuredClone(backup.walks||[]), body:structuredClone(backup.body||[]), hlog:structuredClone(backup.hlog||[])};
  const req = result => {const r={result};queueMicrotask(()=>r.onsuccess());return r};
  ctx.indexedDB = {open:()=>req({transaction: store=>({objectStore:()=>({getAll:()=>req(rows[store]),put:val=>{const a=rows[store],i=a.findIndex(x=>x.id===val.id);i<0?a.push(val):a[i]=val;return req(val)}})})})};
  return rows;
}
async function checkMigration(backup) {
  const before = structuredClone(backup);
  const rows = rowsFor(backup);
  await vm.runInContext('dbLoad()',ctx);
  const saved = rows.kv.find(x=>x.id==='program').val;
  checkProgram(saved);
  for (const id of ['B','D','E']) assert.equal(JSON.stringify(saved.days[id]),JSON.stringify(before.program.days[id]), `${id} unchanged`);
  assert.equal(JSON.stringify(saved.week),JSON.stringify(before.program.week));
  assert.equal(JSON.stringify(rows.kv.find(x=>x.id==='active').val),JSON.stringify(before.active), 'in-progress workout untouched');
  if(backup.workouts.some(w=>w.id==='mxwlctxlpxhi'&&w.date==='2026-12-21')) {
    const originalOthers=before.workouts.filter(w=>w.id!=='mxwlctxlpxhi');
    const migratedOthers=rows.workouts.filter(w=>w.id!=='mxwlctxlpxhi');
    assert.equal(JSON.stringify(migratedOthers),JSON.stringify(originalOthers),'other completed history untouched');
  } else assert.equal(JSON.stringify(rows.workouts),JSON.stringify(before.workouts), 'completed history untouched');
  assert.equal(JSON.stringify(rows.kv.find(x=>x.id==='hlog').val),JSON.stringify(before.hlog), 'health log untouched');
  assert.equal(JSON.stringify(rows.hlog),JSON.stringify(before.hlog||[]), 'exported health log untouched');
  const snapshot = JSON.stringify(saved);
  await vm.runInContext('dbLoad()',ctx);
  assert.equal(JSON.stringify(rows.kv.find(x=>x.id==='program').val),snapshot,'idempotent');
}
(async()=>{
  const old = vm.runInContext('defaultProgram()',ctx);
  old.v=26;
  for(const id of ['A','C']) { const abs=old.days[id].items.find(x=>['crunch_m','cable_crunch'].includes(x.ex)); abs.ex='cable_crunch'; }
  const ongoing = {id:'ongoing',day:'A',items:[{ex:'cable_crunch',plan:{sets:3,lo:10,hi:15},sets:[{kg:25,reps:15},{kg:25,reps:13}]}]};
  await checkMigration({settings:{},program:old,active:ongoing,workouts:[{date:'2026-12-21',done:true,items:[{ex:'cable_crunch',sets:[{kg:25,reps:15}]}]}]});
  if(original) await checkMigration(original);
  const custom = structuredClone(old);
  delete custom.days.A.items.find(x=>x.ex==='cable_crunch').ss;
  const customRows = rowsFor({settings:{},program:custom,active:null,workouts:[],hlog:{}});
  await vm.runInContext('dbLoad()',ctx);
  const customProgram = customRows.kv.find(x=>x.id==='program').val;
  assert.equal(customProgram.days.A.items[7].ex,'cable_crunch','do not replace customized A without its superset');
  assert.equal(customProgram.days.C.items[6].ex,'crunch_m','unmodified C still migrates');
  for(const name of ['progression.js','workout.js']) vm.runInContext(read(name),ctx);
  vm.runInContext(read('app.js').split('// ───── Запуск ─────')[0],ctx);
  vm.runInContext("D.workouts=[{date:'2026-11-09',done:true,items:[{ex:'crunch_m',sets:[{kg:30,reps:12}]}]},{date:'2026-12-21',done:true,items:[{ex:'cable_crunch',sets:[{kg:25,reps:13}]}]}]",ctx);
  assert.equal(vm.runInContext("workingHistory('crunch_m').length",ctx),0,'old gym and cable weights must not calibrate the new plate machine');
  assert.equal(vm.runInContext("progOf('crunch_m',{sets:3,lo:10,hi:15}).kind",ctx),'start');
  vm.runInContext("D.workouts.push({date:'2026-12-22',done:true,items:[{ex:'crunch_m',sets:[{kg:5,reps:12}]}]})",ctx);
  assert.equal(vm.runInContext("workingHistory('crunch_m').length",ctx),1,'future sessions may calibrate the machine');
  if(original) {
    const recorded=original.workouts.find(w=>w.id==='mxwlctxlpxhi' && w.date==='2026-12-21' && w.day==='A' && w.done);
    assert.ok(recorded,'latest backup must contain the corrected workout; pass a current export');
    const fix=vm.runInContext('fixPlateCrunchWorkout',ctx);
    for(const bad of [
      w=>{w.id='different'}, w=>{w.date='2026-12-20'}, w=>{w.day='C'},
      w=>{w.done=false}, w=>{w.items.find(it=>it.ex==='cable_crunch').sets[0].kg=30},
      w=>{w.items.find(it=>it.ex==='cable_crunch').sets[1].reps=12},
      w=>{w.items.find(it=>it.ex==='cable_crunch').sets.push({...w.items.find(it=>it.ex==='cable_crunch').sets[0]})},
    ]) {
      const sample=structuredClone(recorded);bad(sample);const before=JSON.stringify(sample);
      assert.equal(fix(sample),false,'mismatching record must not be changed');
      assert.equal(JSON.stringify(sample),before,'mismatching record stays byte-equivalent');
    }
    assert.deepEqual(Array.from(recorded.items.find(it=>it.ex==='cable_crunch').sets,s=>[s.kg,s.reps,s.wm]),[[25,15,'total'],[25,13,'total'],[25,15,'total']]);
      const corrected=structuredClone(original);
      corrected.settings={...corrected.settings};
      const rows=rowsFor(corrected);
      await vm.runInContext('dbLoad()',ctx);
      const fixed=rows.workouts.find(w=>w.id==='mxwlctxlpxhi');
      const crunch=fixed.items.find(it=>it.ex==='crunch_m');
      assert.ok(crunch && !fixed.items.some(it=>it.ex==='cable_crunch'),'actual workout relabeled');
      assert.deepEqual(crunch.sets.map(s=>[s.kg,s.reps,s.wm]),[[25,15,'total'],[25,13,'total'],[25,15,'total']]);
      assert.equal(vm.runInContext("workingHistory('crunch_m').at(-1)?.date",ctx),'2026-12-21','25 kg on plate machine calibrates new gym');
      const snapshot=JSON.stringify(fixed);
      await vm.runInContext('dbLoad()',ctx);
      assert.equal(JSON.stringify(rows.workouts.find(w=>w.id==='mxwlctxlpxhi')),snapshot,'historical correction idempotent');
      const correctedOther=structuredClone(corrected.workouts);
      const index=correctedOther.findIndex(w=>w.id==='mxwlctxlpxhi');correctedOther[index]=fixed;
    assert.equal(JSON.stringify(rows.workouts),JSON.stringify(correctedOther),'all other workouts untouched');
  }
  console.log('future A/C crunch machine: order, superset, migration, active/history, calibration and idempotence OK');
})().catch(err=>{console.error(err);process.exitCode=1});
