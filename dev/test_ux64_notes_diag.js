const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const Native=Date, fixed='2027-01-04T00:15:00';
let fail=false,commit=null;const storage=new Map(),kv=new Map();
const context=vm.createContext({
 Date:class extends Native {constructor(...a){super(...(a.length?a:[fixed]))}static now(){return new Native(fixed).getTime()}},
 localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
 document:{addEventListener(){}},queueMicrotask,console,crypto:require('node:crypto').webcrypto
});
for(const f of ['exercises.js','program.js','db.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../js',f),'utf8'),context);
const ev=s=>vm.runInContext(s,context),json=s=>JSON.parse(ev('JSON.stringify('+s+')'));
context.fakeDB={transaction:(store,mode)=>{
  const staged=[];const t={objectStore:()=>({put:x=>staged.push(JSON.parse(JSON.stringify(x)))})};
  commit=()=>{if(fail){t.onabort();return;}for(const r of staged)kv.set(r.id,r.val);t.oncomplete()};return t;
}};
(async()=>{
ev(`idb=fakeDB;D.settings=defaultSettings();D.program=defaultProgram();D.workouts=[{id:"old",date:"2026-12-21",done:true,items:[{ex:"bench",note:"Старый A",sets:[{t:1,note:"Старый подход"}]},{ex:"bench",note:"Старый B",sets:[{t:1}]}]}];D.active={id:"same",date:"2027-01-04",day:"A",cur:0,items:[{ex:"bench",sets:[],note:""},{ex:"bench",sets:[],note:""}]};D.noteRecords=[]`);
const original=json('D.workouts'),legacy=json('noteHistory("bench")');assert.equal(legacy.length,3);assert.equal(new Set(legacy.map(n=>n.id)).size,3);
const a=json('noteAnchor(D.active,0,null)'),b=json('noteAnchor(D.active,1,null)'),next=json('noteAnchor(D.active,0,0)');
assert.notEqual(a.id,b.id);assert.notEqual(a.id,next.id);
context.target={...a,workoutId:'same',itemIndex:0,setIndex:null};
let promise=ev('persistNote(target,"Сохранено только после commit")');assert.equal(ev('D.noteRecords.length'),0,'not yet committed');
commit();await promise;assert.equal(ev('D.noteRecords.length'),1);assert.equal(kv.get('noteRecords')[0].text,'Сохранено только после commit');
fail=true;promise=ev('persistNote(target,"ЭТО НЕ СОХРАНЕНО")');commit();await assert.rejects(promise);assert.equal(ev('D.noteRecords[0].text'),'Сохранено только после commit');fail=false;
context.target={...next,workoutId:'same',itemIndex:0,setIndex:0};promise=ev('persistNote(target,"До подхода")');commit();await promise;
ev('stabilizeNoteRefs(D.active);D.active.items[0].sets.push({t:1,noteRef:noteSetRef(D.active,0,0),kg:20,reps:8});D.active.items[0].pendingNoteRef="next-two";D.active.items[0].sets.push({t:1,noteRef:noteSetRef(D.active,0,1),kg:20,reps:8});D.active.items[0].pendingNoteRef="next-three"');
assert.equal(ev('noteAnchor(D.active,0,0).id'),next.id);
const second=json('noteAnchor(D.active,0,1)');context.target={...second,workoutId:'same',itemIndex:0,setIndex:1};promise=ev('persistNote(target,"Второй подход")');commit();await promise;
ev('stabilizeNoteRefs(D.active);D.active.items[0].sets.splice(0,1)');assert.equal(ev('noteAnchor(D.active,0,0).id'),second.id,'deleting earlier set cannot move note anchor');
const other=json('noteAnchor(D.active,1,null)');context.target={...other,workoutId:'same',itemIndex:1,setIndex:null};promise=ev('persistNote(target,"В другом экземпляре упражнения")');commit();await promise;
assert.notEqual(ev('noteAnchor(D.active,1,null).id'),a.id);
ev('D.active=null');assert.equal(ev('D.workouts.length'),1,'note-only cancellation adds no workout');assert.equal(ev('noteHistory("bench").filter(x=>x.id.startsWith("w:same:")).length'),4);
context.target=legacy[0];promise=ev('persistNote(target,"Изменённая запись")');commit();await promise;assert.equal(ev('noteHistory("bench").filter(x=>x.id===target.id).length'),1);assert.deepEqual(json('D.workouts'),original,'legacy rows untouched');
promise=ev('persistNote(target,"")');commit();await promise;assert.equal(ev('noteHistory("bench").some(x=>x.id===target.id)'),false,'tombstone does not resurrect legacy note');
assert.equal(ev('noteDate()'),'2027-01-04');
const backup=await ev('dbExport()');assert.equal(backup.noteRecords.length,5);assert.equal(backup.workouts.length,1);
assert.ok(!Object.hasOwn(backup,'diagnostics'));assert.ok(!Object.hasOwn(backup,'usage'));
const dayKeys=json('diagWindow()');assert.equal(dayKeys.length,30);assert.equal(dayKeys[0],'2026-12-06');assert.equal(dayKeys[29],'2027-01-04');
storage.set('trener_v64_usage_local_v1',JSON.stringify({enabled:true,days:{'2026-12-05':{set:200},'2026-12-06':{set:2,noteText:'DO NOT INCLUDE',kg:999},'2027-01-04':{note:3,error:1},'2027-01-05':{set:88}},token:'DO NOT INCLUDE'}));
const cleaned=json('diagRead()');assert.deepEqual(Object.keys(cleaned.days),['2026-12-06','2027-01-04']);assert.ok(!storage.get('trener_v64_usage_local_v1').includes('DO NOT INCLUDE'));
ev('diagHit("note");diagHit("sensitive_note_text");diagHit("set")');
const diag=json('diagSnapshot()');assert.equal(diag.counts.note,4);assert.equal(diag.counts.set,3);assert.equal(diag.counts.error,1);
assert.deepEqual(Object.keys(diag).sort(),['counts','enabled','periodDays','schema']);assert.equal(Object.keys(diag.counts).length,9);assert.doesNotMatch(JSON.stringify(diag),/sensitive|2026-|bench|DO NOT INCLUDE|kg|rep/i);
ev('const paused=diagRead();paused.enabled=false;diagWrite(paused);diagHit("set")');assert.equal(ev('diagSnapshot().counts.set'),3);
ev('diagWrite({enabled:false,days:{}})');assert.equal(ev('Object.values(diagSnapshot().counts).reduce((n,x)=>n+x,0)'),0);
const cards=json('Object.values(EX)');assert.equal(cards.length,74);
assert.equal(cards.filter(x=>x.setup&&x.tech.length&&x.key.length&&x.errors.length).length,74);
assert.deepEqual(cards.filter(x=>x.setup[0].includes('°')).map(x=>x.id).sort(),['incl_bb','incl_db','incl_fly']);
for(const c of cards){assert.equal(c.visualPending?!!c.visualReason:true,true);if(!c.visualPending)for(const n of Number.isInteger(c.visualStill)?[c.visualStill]:[0,1])assert.ok(fs.existsSync(path.join(__dirname,'../img/ex',c.img,n+'.webp')),c.id);}
assert.equal(cards.filter(x=>x.visualPending).length,16);assert.equal(cards.filter(x=>Number.isInteger(x.visualStill)).length,3);
console.log('UX64_NOTES_DIAG_PASS: atomic failure/no false success; legacy duplicate note IDs, edit/tombstone, pending set identity, deleted earlier set, note-only history, backup; timezone local dates + exactly30 days/prune/sanitize/pause/reset; 74/74 setup cards and available media checks.');
})().catch(e=>{console.error(e);process.exitCode=1});
