import fs from 'node:fs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
const path=fileURLToPath(new URL('../',import.meta.url)),dir=process.env.TRAINER_QA_OUT||fs.mkdtempSync(os.tmpdir()+'/trainer64-qa-'),profile=dir+'/chromeqa-'+Date.now();fs.mkdirSync(dir,{recursive:true});
const chrome=process.env.TRAINER_QA_CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const srv=spawn('python3',['-m','http.server','18864','--bind','127.0.0.1'],{cwd:path,stdio:'ignore'});
const p=spawn(chrome,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--user-data-dir='+profile,'--remote-debugging-port=0','--window-size=390,844','about:blank'],{stdio:'ignore'});
let ws;
try {
 let port;for(let i=0;i<100;i++){try{port=+fs.readFileSync(profile+'/DevToolsActivePort','utf8').split('\n')[0];break;}catch{await sleep(100)}}
 assert.ok(port);const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(tabs[0].webSocketDebuggerUrl);
 await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej});
 let id=0;const pending=new Map(),errors=[],external=[];
 ws.onmessage=e=>{const x=JSON.parse(e.data);if(x.id){const f=pending.get(x.id);if(f){pending.delete(x.id);x.error?f.reject(x.error):f.resolve(x.result)}}else if(x.method==='Runtime.exceptionThrown')errors.push(x.params.exceptionDetails.text+' '+x.params.exceptionDetails.exception?.description);else if(x.method==='Network.requestWillBeSent'&&/^https?:/.test(x.params.request.url)&&!x.params.request.url.startsWith('http://127.0.0.1:18864/'))external.push(x.params.request.url)};
 const send=(method,params={})=>new Promise((resolve,reject)=>{let n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}))});
 const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 const click=async selector=>{await ev(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b)throw Error('Missing '+${JSON.stringify(selector)});b.click()})()`);await sleep(65)};
 const wait=async expr=>{for(let i=0;i<100;i++){if(await ev(expr))return;await sleep(40)}throw Error('timeout '+expr)};
 const shot=async n=>{await sleep(120);const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(dir+'/'+n+'.png',Buffer.from(r.data,'base64'))};
 const viewport=async(w,h=844)=>send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:2,mobile:true});
 const zoomFit=async(kind)=>{for(const w of [320,390]){await viewport(w);await ev('document.body.style.zoom="1.25"');await checkFit(w,kind+' zoom125 '+w);if(w===320&&kind==='workout')await shot('64_workout_320_zoom125');if(w===320&&kind==='week')await shot('64_week_320_zoom125');await ev('document.body.style.zoom=""');}await viewport(390);};
 const checkFit=async(w,kind)=>{const q=await ev(`(()=>({sw:document.documentElement.scrollWidth,iw:window.innerWidth,viewport:window.visualViewport.width,screen:screen.width,root:document.documentElement.clientWidth,measure:[document.body,document.querySelector('#app'),document.querySelector('nav.tabs'),document.querySelector('#tabs')].map(el=>[el.tagName,el.clientWidth,el.scrollWidth,getComputedStyle(el).width,Math.round(el.getBoundingClientRect().width),getComputedStyle(el).zoom]),internal:[...document.querySelectorAll('body *')].filter(el=>el.getClientRects().length&&el.clientWidth>0&&el.scrollWidth>el.clientWidth+1&&!el.closest('.wo-dots')).map(el=>[el.tagName,el.className?.baseVal||el.className,el.clientWidth,el.scrollWidth,el.textContent?.slice(0,35)]).slice(0,20),ext:[...document.querySelectorAll('body *')].filter(el=>el.getClientRects().length&&el.getBoundingClientRect().right>${w}+1&&!el.closest('.wo-dots')).slice(0,20).map(el=>[el.tagName,el.className?.baseVal||el.className,Math.round(el.getBoundingClientRect().right),el.textContent?.slice(0,45)]),headerBad:(()=>{const h=document.querySelector('.wo-top');if(!h)return false;const kids=[...h.children].map(x=>x.getBoundingClientRect()),counter=h.querySelector('.wo-title b'),title=h.querySelector('.wo-title span');return kids.some((a,i)=>kids.slice(i+1).some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1))||counter.getBoundingClientRect().height>parseFloat(getComputedStyle(counter).lineHeight)*1.25+2||title.clientWidth<24})(),navBad:(()=>{const n=document.querySelector('nav.tabs');if(!n||!n.getClientRects().length)return false;const items=[...n.querySelectorAll('button')],tops=items.map(x=>Math.round(x.querySelector('svg').getBoundingClientRect().top));return Math.max(...tops)-Math.min(...tops)>2||items.some(x=>{const l=[...x.querySelectorAll('span')].find(y=>y.getClientRects().length);return !l||l.getBoundingClientRect().width>x.getBoundingClientRect().width+1||l.getBoundingClientRect().height>parseFloat(getComputedStyle(l).lineHeight)*1.25+2})})(),bad:[...document.querySelectorAll('.ux-set-row')].some(r=>[...r.children].some((el,i,a)=>i&&a[i-1].getBoundingClientRect().right>el.getBoundingClientRect().left+1)),small:[...document.querySelectorAll('.ux-icon:not(:disabled),.setup-link,.ux-note-save,.note-history-row,.diag-switch,.diag-btn,.layout-choice button')].filter(x=>x.getClientRects().length&&!x.disabled).map(x=>({w:x.getBoundingClientRect().width,h:x.getBoundingClientRect().height,left:x.getBoundingClientRect().left,right:x.getBoundingClientRect().right,t:x.textContent})).filter(x=>x.h<43||x.w<43||x.left < -1||x.right > ${w}+1)}))()`);assert.ok(q.sw<=w+1,kind+' overflow '+JSON.stringify(q));assert.equal(q.bad,false,kind+' overlapping set cells');assert.equal(q.headerBad,false,kind+' workout header overlaps/wraps');assert.equal(q.navBad,false,kind+' navigation alignment or label wrapping');assert.equal(q.small.length,0,kind+' target size '+JSON.stringify(q.small))};
 await send('Runtime.enable');await send('Page.enable');await send('Network.enable');await send('Network.setBlockedURLs',{urls:['https://*']});
 await viewport(390);
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`{const Native=Date,off=new Native('2026-12-31T12:00:00').getTime()-Native.now();window.Date=class extends Native{constructor(...a){super(...(a.length?a:[Native.now()+off]))}static now(){return Native.now()+off}};window.confirm=()=>true}`});
 await send('Page.navigate',{url:'http://127.0.0.1:18864/index.html'});
 await wait('typeof D!=="undefined"&&!!D.settings&&!!D.program');
 // Old backup with duplicated bench exercises and existing notes, no new fields.
 await ev(`(async()=>{const settings={...defaultSettings(),weight:83,start:"2026-12-28"};delete settings.uiLayout;const it=(note,setNote)=>({ex:"bench",note,sets:[{t:123,kg:20,reps:10,wm:"total",feel:2,...(setNote?{note:setNote}:{})}],plan:{sets:1,lo:6,hi:10,rest:120},disc:[]});await dbImport({app:"trener",v:1,settings,program:defaultProgram(),active:null,workouts:[{id:"legacy-fixture",date:"2026-12-24",day:"A",done:true,start:123,end:200,items:[it("Легаси первый","Легаси подход"),it("Легаси второй")]}],body:[],walks:[]});closeSheet();tab="today";render()})()`);
 assert.equal(await ev('uxNew()'),false);assert.equal(await ev('noteHistory("bench").length'),3);
 assert.equal(await ev('new Set(noteHistory("bench").map(n=>n.id)).size'),3);
 const initial=await ev('JSON.stringify({p:D.program,w:D.workouts})'), legacy=await ev('D.workouts[0].items[0].note');
 await click('[data-a="tab"][data-k="more"]');await click('details[data-k="theme"] summary');await click('[data-a="ux-layout"][data-v="new"]');await wait('uxNew() && document.body.classList.contains("ux-new")');
 assert.equal(await ev('JSON.stringify({p:D.program,w:D.workouts})'),initial);
 await shot('64_appearance_new');
 // Standalone note from actual technique, then historical edit. No workout created.
 await ev('sheetTech("bench")');await click('[data-a="note-ex"]');
 await ev(`(()=>{const x=document.querySelector('#ux-note-text');x.value="Проверка отдельной заметки 🚀";x.dispatchEvent(new Event('input',{bubbles:true}))})()`);
 assert.match(await ev('document.querySelector("#ux-note-status").textContent'),/Не сохранено/);
 await click('[data-a="note-save"]');await wait('document.querySelector("#ux-note-status").textContent.includes("Сохранено")');
 assert.equal(await ev('D.workouts.length'),1);assert.equal(await ev('D.active'),null);
 await click('.note-history-row[data-id*="legacy-fixture"]');const editedId=await ev('noteEdit.id');
 await ev(`(()=>{const x=document.querySelector('#ux-note-text');x.value="Изменено <тест> & safe";x.dispatchEvent(new Event('input',{bubbles:true}))})()`);
 await click('[data-a="note-save"]');await wait('document.querySelector("#ux-note-status").textContent.includes("Сохранено")');
 assert.equal(await ev('noteHistory("bench").length'),4);assert.equal(await ev(`noteText(${JSON.stringify(editedId)},"bench")`),'Изменено <тест> & safe');
 assert.equal(await ev('D.workouts[0].items[0].note'),legacy,'legacy workout unchanged');
 await click('[data-a="sheetclose"]');await click('[data-a="tab"][data-k="today"]');
 assert.equal(await ev('document.querySelectorAll(".once-ss-label").length'),4);
 // Verify all ordinary pairs exactly from plan, not new pair invention.
 await click('[data-a="day"][data-k="2026-12-30"]');assert.equal(await ev('document.querySelectorAll(".once-ss-label").length'),1);
 await click('[data-a="day"][data-k="2026-12-28"]');assert.equal(await ev('document.querySelectorAll(".once-ss-label").length'),2);
 await click('[data-a="day"][data-k="2027-01-02"]');assert.equal(await ev('document.querySelectorAll(".once-ss-label").length'),0);
 await click('[data-a="day"][data-k="2026-12-31"]');await shot('64_week_new');
 for(const w of [320,360,390,412,430]){await viewport(w);await checkFit(w,'week '+w)}
 await viewport(390);await zoomFit('week');
 await click('[data-a="start"]');await click('[data-a="wo-begin"]:not([data-light])');await wait('!!D.active');
 assert.equal(await ev('D.active.items.reduce((n,it)=>n+it.plan.sets,0)'),28);
 assert.match(await ev('document.querySelector(".ss-banner").textContent'),/СУПЕРСЕТ 1/);
 assert.ok(await ev('document.querySelector(".setup-inline").textContent.includes("Ручки")'));
 await shot('64_workout_new');await ev('document.querySelector(".ux-set-heading").scrollIntoView({block:"start"})');await shot('64_workout_set_rows');await ev('window.scrollTo(0,0)');
 for(const w of [320,360,390,412,430]){await viewport(w);await checkFit(w,'workout '+w)}
 await viewport(390);await zoomFit('workout');
 // Long notes sheets must be contained by the actual fixed backdrop, including enlarged text.
 const modalFit=async(kind)=>{for(const w of [320,390])for(const scale of [1,1.25]){await viewport(w);await ev(`document.body.style.zoom=${scale===1?'""':'"1.25"'}`);await ev('document.querySelector(".sheet").scrollTop=0');const q=await ev(`(()=>{const p=document.querySelector('.sheet'),b=document.querySelector('.sheet-bg'),x=p.querySelector('.sheet-x'),h=p.querySelector('h2'),r=p.getBoundingClientRect(),br=b.getBoundingClientRect(),xr=x.getBoundingClientRect(),hr=h.getBoundingClientRect();return {top:r.top,bottom:r.bottom,backTop:br.top,backBottom:br.bottom,closeTop:xr.top,closeBottom:xr.bottom,titleTop:hr.top,titleBottom:hr.bottom,client:p.clientHeight,scroll:p.scrollHeight,closeHit:document.elementFromPoint(xr.left+xr.width/2,xr.top+xr.height/2)===x,viewport:innerHeight}})()`);assert.ok(q.top>=q.backTop-1&&q.bottom<=q.backBottom+1&&q.top>=0&&q.bottom<=q.viewport+1,kind+' modal bounds '+JSON.stringify(q));assert.ok(q.closeTop>=0&&q.closeBottom<=q.viewport&&q.titleTop>=0&&q.titleBottom<=q.viewport&&q.closeHit,kind+' inaccessible title/close '+JSON.stringify(q));assert.ok(q.scroll>q.client,kind+' fixture must scroll');await ev('document.querySelector(".sheet").scrollTop=document.querySelector(".sheet").scrollHeight');assert.ok(await ev('(()=>{const p=document.querySelector(".sheet");return p.scrollTop>0&&p.scrollHeight-p.scrollTop-p.clientHeight<2})()'),kind+' scroll end');await ev('document.querySelector(".sheet").scrollTop=0');if(scale===1.25)await shot('64_'+kind+'_long_notes_'+w+'_zoom125');}await ev('document.body.style.zoom=""');await viewport(390)};
 // Inject synthetic long history into technique sheet (same original note records stay unchanged).
 const fixtureHistory=await ev('JSON.stringify(D.noteRecords)');await ev(`(()=>{for(let i=0;i<12;i++)D.noteRecords.push({id:'modal-fixture-'+i,ex:'bench',scope:'exercise',date:'2026-12-25',text:'Тест истории заметок — длинная запись '.repeat(8),updated:100+i});sheetTech('bench')})()`);await click('[data-a="note-ex"]');await modalFit('new');await click('[data-a="sheetclose"]');await ev(`D.noteRecords=JSON.parse(${JSON.stringify(fixtureHistory)})`);
 // UI note before first recorded set; note not logged as a weight or completed workout.
 await click('.ux-set-heading [data-a="note-active"]');await ev(`(()=>{const x=document.querySelector('#ux-note-text');x.value="Настройка сиденья 4";x.dispatchEvent(new Event('input',{bubbles:true}))})()`);
 await click('[data-a="note-save"]');await wait('document.querySelector("#ux-note-status").textContent.includes("Сохранено")');await click('[data-a="sheetclose"]');
 await click('.ux-set-row [data-a="note-active"][data-i="0"]');const pendingID=await ev('noteEdit.id');
 await ev(`(()=>{const x=document.querySelector('#ux-note-text');x.value="Заметка подхода 1";x.dispatchEvent(new Event('input',{bubbles:true}))})()`);
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await click('[data-a="note-save"]');await wait('document.querySelector("#ux-note-status").textContent.includes("Сохранено")');
 assert.equal(await ev('D.active.items[0].sets.length'),0);assert.equal(await ev('D.workouts.length'),1);
 await shot('64_notes_new');
 for(const w of [320,360,390,412,430]){await viewport(w);await checkFit(w,'note '+w)}
 await zoomFit('note');await viewport(390,480);await ev('document.querySelector("#ux-note-text").focus()');await ev('document.querySelector("[data-a=note-save]").scrollIntoView({block:"center"})');assert.ok(await ev('document.querySelector(".sheet").getBoundingClientRect().height<=480'));await shot('64_notes_keyboard_sim');
 await viewport(390);
 await click('[data-a="sheetclose"]');
 await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 // Classic toggle during active workout shares data. Reopen exact active snapshot.
 const active=await ev('JSON.stringify(D.active)');await ev("tab='more';spoil.add('theme');render()");await click('[data-a="ux-layout"][data-v="classic"]');await wait('!uxNew()');
 assert.equal(await ev('JSON.stringify(D.active)'),active);
 await click('[data-a="tab"][data-k="today"]');await click('[data-a="resume"]');assert.equal(await ev('document.querySelectorAll(".ux-set-row").length'),0);
 await shot('64_workout_classic');
 await ev("tab='more';spoil.add('theme');render()");await click('[data-a="ux-layout"][data-v="new"]');await wait('uxNew()');await click('[data-a="tab"][data-k="today"]');await click('[data-a="resume"]');
 assert.equal(await ev('JSON.stringify(D.active)'),active);
 // Complete exactly 28 through buttons with preserved sequence and notes.
 const seq=[];
 for(let i=0;i<28;i++){
  const k=await ev('curItem().ex');seq.push(k);
  await ev(`(()=>{const it=curItem(),kg=document.querySelector('#e-kg'),rp=document.querySelector('#e-reps');if(kg)kg.value='20';if(rp)rp.value=String(it.plan.lo);document.querySelector('[data-a=wo-log]').click()})()`);await sleep(40);
  assert.equal(await ev('curItem().sets.at(-1).feel??null'),null);
  if(i===0)assert.equal(await ev('noteAnchor(D.active,0,0).id'),pendingID);
  const info=await ev('({pair:curItem().oncePair||0,ss:curItem().ss,rest:curItem().plan.rest,left:Math.round((D.active.restUntil-Date.now())/1000),timer:!!D.active.restUntil})');
  if(info.pair&&!info.ss)assert.equal(info.timer,false,k);else{assert.ok(info.timer,k);assert.ok(Math.abs(info.left-info.rest)<=1,k)}
  await click('[data-a="wo-rate"][data-v="2"]');
  if(i===1){
    assert.ok(await ev('(()=>{const input=document.querySelector("#e-reps");input.focus();input.value="9";const obj=input;D.active.restUntil=Date.now()-1;alarm=()=>{};tick();return obj===document.querySelector("#e-reps")&&obj.value==="9"&&document.activeElement===obj&&!!document.querySelector(".ux-rest-idle")})()'),'timer expiration preserves focused input and value');
  }
  if(i===4){await sleep(150);await send('Page.reload');await wait('typeof D!=="undefined" && !!D.active');assert.equal(await ev('D.active.cur'),1);await click('[data-a="resume"]');assert.equal(await ev(`hasSavedNote(${JSON.stringify(pendingID)},"chest_press")`),true);}
 }
 assert.deepEqual(seq,[...Array(3).fill(['chest_press','gravitron']).flat(),...Array(3).fill(['incl_press_m','lever_row_one']).flat(),...Array(3).fill(['incl_fly','rear_fly']).flat(),'cable_lat_raise','cable_lat_raise','lat_raise','lat_raise',...Array(3).fill(['chair_lr','db_side_bend']).flat()]);
 assert.equal(await ev('D.active.items.flatMap(workSets).length'),28);
 assert.match(await ev('document.querySelector("#sheet").textContent'),/Тренировка выполнена/);
 await click('[data-a="wo-finish-now"]');await wait('!D.active&&D.workouts.length===2');
 assert.equal(await ev('D.workouts.at(-1).items.flatMap(workSets).length'),28);
 assert.equal(await ev(`hasSavedNote(${JSON.stringify(pendingID)},"chest_press")`),true);
 assert.equal(await ev('JSON.stringify(D.program)'),JSON.parse(initial).p?JSON.stringify(JSON.parse(initial).p):'');
 if(await ev('sheetOpen'))await click('[data-a="sheetclose"]');
 await ev("tab='more';spoil.add('theme');render()");await click('[data-a="ux-layout"][data-v="classic"]');await wait('!uxNew()');
 await ev(`(()=>{for(let i=0;i<12;i++)D.noteRecords.push({id:'modal-fixture-'+i,ex:'bench',scope:'exercise',date:'2026-12-25',text:'Тест истории заметок — длинная запись '.repeat(8),updated:100+i});sheetTech('bench')})()`);await click('[data-a="note-ex"]');await modalFit('classic');await click('[data-a="sheetclose"]');await sleep(200);await ev(`D.noteRecords=D.noteRecords.filter(n=>!n.id.startsWith('modal-fixture-'))`);
 await ev("tab='more';spoil.add('theme');render()");await click('[data-a="ux-layout"][data-v="new"]');await wait('uxNew()');
 // Diagnostics snapshot exact schema / whitelist / no personal or workout data, pause/reset and preview.
 await click('[data-a="tab"][data-k="more"]');await click('[data-k="diag64"] summary');await ev('document.querySelector("[data-k=diag64]").scrollIntoView({block:"start"})');await shot('64_diagnostics_new');await ev('document.querySelector("[data-a=diag-preview]").scrollIntoView({block:"center"})');await shot('64_diagnostics_actions');
 for(const w of [320,360,390,412,430]){await viewport(w);await checkFit(w,'diag '+w)}
 await viewport(390);await zoomFit('diag');await click('[data-a="diag-preview"]');await wait('!!document.querySelector(".diag-json")');
 const diag=JSON.parse(await ev('document.querySelector(".diag-json").textContent'));
 assert.deepEqual(Object.keys(diag).sort(),['counts','enabled','periodDays','schema']);
 assert.deepEqual(Object.keys(diag.counts).sort(),['error','finish','layout','note','rest','set','start','technique','week']);
 assert.ok(diag.counts.set>=28);assert.ok(diag.counts.note>=4);
 assert.doesNotMatch(JSON.stringify(diag),/Легаси|подхода 1|сиденья|chest_press|legacy-fixture|kg|reps|photo/i);
 await shot('64_diagnostic_preview');
 // User-requested preview/export button generates exactly the previewed report in an isolated download dir.
 const downloadDir=profile+'/downloads';fs.mkdirSync(downloadDir,{recursive:true});await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloadDir});
 await click('[data-a="diag-export"]');for(let i=0;i<80&&!fs.existsSync(downloadDir+'/Trener_diagnostic_30d.json');i++)await sleep(50);
 assert.equal(fs.readFileSync(downloadDir+'/Trener_diagnostic_30d.json','utf8'),JSON.stringify(diag,null,2));
 await click('[data-a="sheetclose"]');await click('[data-a="diag-toggle"]');
 const paused=await ev('JSON.stringify(diagSnapshot().counts)');await click('[data-a="tab"][data-k="prog"]');assert.equal(await ev('JSON.stringify(diagSnapshot().counts)'),paused);
 await click('[data-a="tab"][data-k="more"]');if(!await ev('document.querySelector("[data-k=diag64]").open'))await click('[data-k="diag64"] summary');
 await click('[data-a="diag-reset"]');assert.equal(await ev('Object.values(diagSnapshot().counts).reduce((a,b)=>a+b,0)'),0);
 const backup=await ev('dbExport()');assert.ok(backup.noteRecords.length>=5);assert.equal(backup.workouts.length,2);
 assert.equal(backup.diagnostics,undefined);assert.equal(backup.usage,undefined);assert.ok(!JSON.stringify(backup).includes('trener_v64_usage_local_v1'));
 const beforeRestore=await ev('JSON.stringify({notes:D.noteRecords,workouts:D.workouts,p:D.program})');
 await ev(`(async()=>{const backup=await dbExport();await dbImport(backup);render()})()`);
 assert.equal(await ev('JSON.stringify({notes:D.noteRecords,workouts:D.workouts,p:D.program})'),beforeRestore);
 await ev('tab="today";selDay="2027-01-08";render()');assert.equal(await ev('document.querySelectorAll(".once-ss-label").length'),1);
 // Layout test with increased font-size/zoom. Responsive width is based on actual client width.
 await viewport(320);await ev('document.body.style.zoom="1.25"');await checkFit(320,'zoom 125% week');
 await ev('document.body.style.zoom=""');
 assert.equal(errors.length,0,errors.join('\n'));assert.ok(external.every(x=>x==='https://api.github.com/repos/godoffear/trener/releases/latest'),external.join('\n'));
 console.log('V64_BROWSER_PASS: all 28 exact sets; existing pairs only outside 31.12; classic/new switch active data exact; local offline notes, duplicate historical exercise notes and edit, pending note anchor survives log+reload, no note-only workout, backup roundtrip, diagnostic preview/export byte match + pause/reset + no diagnostic external requests (existing public update lookup blocked); 320/360/390/412/430 widths x 4 screens, 125% zoom, keyboard-height simulation; no JS exceptions.');
}finally{if(ws)ws.close();p.kill();srv.kill()}
