// Экран тренировки: по одному упражнению на экран, подходы, таймер отдыха, голос, итог.
// Незавершённая тренировка лежит в D.active (store kv) и сохраняется после каждого действия —
// закрыл приложение посреди тренировки, открыл — продолжаешь с того же места.
let entry = null, restTimer = 0, wakeLock = null, checkSt = null;
const saveActive = () => saveKV('active');
const curItem = () => D.active.items[D.active.cur];
function workoutDiagSaved(p,...keys){
  if(typeof diagHit==='function'&&p&&typeof p.then==='function')p.then(()=>keys.forEach(k=>diagHit(k)),()=>diagHit('error'));
}
const plateMount = ex => EX[ex].plate;
const plateStep = ex => { const m = plateMount(ex); return !m ? null : m === 'single' ? 2.5 : EX[ex].equip === 'barbell' ? 5 : modeOf(ex) === 'each' ? 2.5 : 5; };
const plateKg = (kg, ex) => { const step = plateStep(ex); return step == null || kg == null ? kg : Math.max(0, Math.floor(kg / step + 1e-9) * step); };
const itemStep = it => plateStep(it.ex) ?? (it.plan.step != null ? it.plan.step : EX[it.ex].step);
const workSets = it => (it.sets || []).filter(s => !s.warm);
const e1rm = (kg, reps) => kg * (1 + reps / 30);
const matchedSets = (it, ex) => workSets(it).filter(s => setMode(s, ex) === modeOf(ex));
const lastSession = ex => { const h = workingHistory(ex).filter(x => matchedSets(x.it, ex).length); return h.length ? h[h.length - 1] : null; };

function setText(e, s) {
  const r = s.rir != null && e.type !== 'time' ? ` · з${s.rir}` : '';
  if (e.type === 'time') return s.sides ? `${s.sec} с/сторона (${s.sides[0]} + ${s.sides[1]} с)` : `${s.sec} с`;
  if (e.type === 'bw') return `${s.reps} раз${r}`;
  if (e.type === 'assist') return `помощь ${fmt(s.kg)} × ${s.reps}${r}`;
  const m = setMode(s, e.id), pre = m === 'each' && e.equip !== 'dumbbell' ? 'по ' : m === 'total' && e.equip === 'dumbbell' ? 'обе ' : '';
  return `${pre}${fmt(s.kg)} × ${s.reps}${r}`;
}

// ───── Старт: три вопроса ─────
function sheetCheck(dayId) {
  checkSt = checkSt && checkSt.dayId === dayId ? checkSt : { dayId, sleep: 0, energy: 0, sore: 0 };
  const q = (k, t, labels) => `<div class="field"><label>${t}</label><div class="chips">${labels.map((l, i) =>
    `<button class="chip${checkSt[k] === i + 1 ? ' on' : ''}" data-a="ck" data-k="${k}" data-v="${i + 1}">${l}</button>`).join('')}</div></div>`;
  const vals = [checkSt.sleep, checkSt.energy, checkSt.sore], all = vals.every(Boolean);
  const low = all && (vals.filter(v => v === 1).length >= 2 || vals.reduce((a, b) => a + b, 0) <= 5);
  openSheet(`<h2>Как ты сегодня?</h2>
    ${q('sleep', 'Сон', ['Плохо', 'Нормально', 'Хорошо'])}
    ${q('energy', 'Энергия', ['Мало', 'Нормально', 'Много'])}
    ${q('sore', 'Мышцы после прошлой', ['Болят', 'Немного', 'Свежие'])}
    ${low ? `<div class="warnbox">Похоже, ты не восстановился. Облегчённо — те же веса, на подход меньше, без прибавок.</div>
      <button class="btn main" data-a="wo-begin" data-light="1">Облегчённо</button>
      <button class="btn" style="margin-top:8px" data-a="wo-begin">Всё равно обычно</button>`
    : `<button class="btn main" data-a="wo-begin">Поехали</button>`}
    <button class="btn ghost" style="margin-top:8px" data-a="wo-begin">Пропустить опрос</button>`);
}

function startWorkout(dayId, light) {
  const now = new Date(), dl = weekMode(now);
  const items = dayItems(dayId, dl, now).map((x,index) => ({
    ex: x.ex, plan: { sets: light ? Math.max(1, x.sets - 1) : x.sets, lo: x.lo, hi: x.hi, rest: x.rest, step: x.step, dl: dl || undefined, firstKg: x.firstKg, noUp: x.noUp },
    sets: [], warm: false, note: '', disc: [], ss: !!x.ss, noteRef:'i'+index, ...(x.oncePair ? { oncePair: x.oncePair } : {}),
  }));
  D.active = { id: uid(), date: dk(now), day: dayId, start: Date.now(), check: checkSt ? { sleep: checkSt.sleep, energy: checkSt.energy, sore: checkSt.sore } : null,
    light: !!light, deload: dl || undefined, cur: 0, items, restUntil: 0 };
  checkSt = null; entry = null;
  workoutDiagSaved(saveActive(),'start'); closeSheet(); tab = 'workout'; render(); scrollTo(0, 0);
}

// ───── Экран упражнения ─────
function ensureEntry() {
  const w = D.active, it = curItem(), key = w.id + ':' + w.cur + ':' + it.ex;
  if (entry && entry.key === key) return;
  const last = it.sets[it.sets.length - 1];
  const prev = lastSession(it.ex), prevSets = prev ? matchedSets(prev.it, it.ex) : [];
  const lastSet = last && (last.kg == null || setMode(last, it.ex) === modeOf(it.ex)) ? last : null;
  const matchingPrevSet = prevSets[it.sets.length] || prevSets[prevSets.length - 1];
  const pr = progOf(it.ex, it.plan, w.light), rec = pr.kg != null ? pr.kg : null;
  entry = {
    key,
    kg: lastSet ? lastSet.kg : rec != null ? rec : matchingPrevSet ? matchingPrevSet.kg : null,
    reps: lastSet ? lastSet.reps : matchingPrevSet ? matchingPrevSet.reps : it.plan.lo,
    sec: lastSet ? lastSet.sec : matchingPrevSet && matchingPrevSet.sec ? matchingPrevSet.sec : it.plan.lo,
  };
  if (plateStep(it.ex) != null && entry.kg != null) entry.kg = plateKg(entry.kg, it.ex);
}

// Старые веса остаются в истории; новые подходы используют только собираемые блины.
function evenBarbell(kg) { return plateKg(kg, 'bench'); }

// Записан только общий вес блинов с двух сторон, без веса грифа.
function plates(kg, ex = 'bench') {
  const m = plateMount(ex); if (!m || !(kg > 0)) return '';
  const paired = m === 'pair' || (m === 'each' && modeOf(ex) === 'total');
  const onPeg = paired ? kg / 2 : kg;
  let r = onPeg; const out = [];
  for (const p of PLATES) while (r >= p - 1e-9) { out.push(p); r -= p; }
  return `${paired ? 'на сторону ' : 'на рычаг '}${out.map(fmt).join(' + ')}${r > 0.01 ? ' (не собрать точно)' : ''} · ${EX[ex].equip === 'barbell' ? 'гриф' : 'вес тренажёра'} не учтён`;
}

function compactSetRows(w,it,e) {
  const limit=Math.max(it.plan.sets,it.sets.length,it.sets.length+Number(!!it.extra)),rows=[];
  for(let i=0;i<limit;i++){
    const set=it.sets[i],next=i===it.sets.length;
    const anchor=(set||next)?noteAnchor(w,w.cur,i):null,marked=anchor&&hasSavedNote(anchor.id,it.ex);
    let primary='—',secondary='Не записан';
    if(set){
      primary=e.type==='time'?fmt(set.sec)+' с':e.type==='bw'?fmt(set.reps)+' раз':fmt(set.kg)+' кг';
      secondary=(e.type==='w'||e.type==='assist')?fmt(set.reps)+' повторов':e.type==='time'?'Время':'Повторы';
      if(e.type==='assist'){primary='Помощь '+primary;}else if(e.type==='w'&&setMode(set,it.ex)==='each')secondary+=' · '+(e.equip==='dumbbell'?'на гантель':'на сторону');
    }
    rows.push(`<div class="ux-set-row${next?' next':''}${set?' recorded':''}"><b>${i+1}</b><div class="ux-set-values"><b>${esc(primary)}</b><span>${esc(secondary)}</span></div>
      <button class="ux-icon${marked?' marked':''}" aria-label="Заметка к подходу ${i+1}" ${set||next?`data-a="note-active" data-i="${i}"`:'disabled'}>✎</button>
      ${set?`<button class="ux-icon ux-check${set.feel?' rated':''}" data-a="wo-set" data-i="${i}" aria-label="Редактировать подход ${i+1}">${set.feel?'✓':'◉'}</button>`:`<span class="ux-check ux-inactive" aria-label="Подход ${i+1} не записан">○</span>`}</div>`);
  }
  return `<div class="ux-set-heading"><h3>Подходы</h3><button class="setup-link" data-a="note-active">✎ Заметки</button></div><div class="ux-set-list">${rows.join('')}</div>`;
}
function restCard(w,it,compact=false){
  const running=w.restUntil>Date.now();
  if(!running)return compact?'<div class="ux-rest-idle">Отдых · готов к следующему подходу</div>':'';
  return `<div class="rest${compact?' ux-rest-inline':''}" id="rest"><div><span class="muted small">${it.oncePair?'Отдых после пары':'Отдых'}</span><b class="num" id="rest-t">${mmss(w.restUntil-Date.now())}</b></div>
    <button class="btn" data-a="wo-rest-add">+30 с</button><button class="btn" data-a="wo-rest-skip">Закончить отдых</button></div>`;
}
function vWorkout() {
  const w = D.active; if (!w) { tab = 'today'; return vToday(); }
  const it = curItem(), e = EX[it.ex], n = w.items.length, day = D.program.days[w.day];
  ensureEntry();
  const done = workSets(it).length, need = it.plan.sets;
  const prev = lastSession(it.ex), pr = progOf(it.ex, it.plan, w.light), pt = progText(pr, e);
  let h = `<div class="wo-top"><button class="ibtn" data-a="wo-back" aria-label="Выйти на главную">‹</button>
    <div class="wo-title"><b class="num">${w.cur + 1} / ${n}</b><span title="${esc(day?day.name:'Тренировка')}">${esc(day?(uxNew()?day.name.split(/[:,]/)[0]:day.name):'Тренировка')}${w.deload ? (w.deload === 'cb' ? ' · после перерыва' : ' · разгрузка') : ''}${w.light ? ' · облегчённо' : ''}</span></div>
    <div class="wo-clock num" id="wo-clock" aria-label="Время тренировки">${clockText()}</div>
    <button class="btn small-btn" data-a="wo-finish">Завершить</button></div>
    <div class="wo-dots">${w.items.map((x, i) => `<button data-a="wo-go" data-i="${i}" class="${i === w.cur ? 'on' : ''}${(x.extra ? workSets(x).length : workSets(x).length >= x.plan.sets) ? ' done' : ''}" aria-label="Упражнение ${i + 1}"${i === w.cur ? ' aria-current="step"' : ''}>${i + 1}</button>`).join('')}</div>`;

  const sp = ssPair(w.cur), pair = plannedPairs(w.items)[w.cur];
  h += `<div class="card wo">
    ${sp ? `<div class="ss-banner"><b>СУПЕРСЕТ ${pair?.number||it.oncePair||''}${uxNew()?` · РАУНД ${Math.min(Math.max(w.items[sp.main].plan.sets,w.items[sp.ss].plan.sets),Math.min(workSets(w.items[sp.main]).length,workSets(w.items[sp.ss]).length)+1)}/${Math.max(w.items[sp.main].plan.sets,w.items[sp.ss].plan.sets)}`:''}</b><span>${uxNew()?`Следом — ${esc(EX[w.items[w.cur===sp.main?sp.ss:sp.main].ex].name)}`:`${esc(EX[w.items[sp.main].ex].name)} ⇄ ${esc(EX[w.items[sp.ss].ex].name)}`}</span></div>` : ''}
    <div class="wo-name"><h2>${esc(e.name)}${it.orig ? ' <span class="tag">замена</span>' : ''}</h2></div>
    ${uxNew()?setupHTML(e):''}
    <div class="wo-target"><b>${repsLabel(Object.assign({ ex: it.ex }, it.plan))}</b>${pt.w ? `<span class="wt ${pr.kind === 'up' ? 'up' : ''}">${pt.w}</span>` : ''}${modeNote(it.ex)}</div>
    ${prev ? `<div class="wo-prev">Прошлый раз: ${matchedSets(prev.it, it.ex).map(s => setText(e, s)).join(' · ')}</div>` : (e.type === 'w' || e.type === 'assist') ? `<div class="wo-prev">Подбери ${e.type === 'assist' ? 'помощь' : 'вес'}: чтобы сделать повторы и остались 2–3 в запасе.</div>` : ''}
    ${pt.hint ? `<div class="prog ${pr.kind}">${esc(pt.hint)}</div>` : ''}
    ${(()=>{const n=noteHistory(it.ex).find(n=>n.scope==='exercise');return n?`<div class="wo-note">${esc(n.text)}</div>`:''})()}
    ${it.disc.length ? `<div class="warnbox">Дискомфорт: ${esc(it.disc.map(d => `${d.zone} ${d.lvl}/5`).join(', '))}. Прибавки не будет.</div>` : ''}`;
  const pending = it.sets.findIndex(s => !s.warm && !s.feel);
  if(!uxNew() && it.sets.length) h += `<div class="sets">${it.sets.map((s, i) => `<button class="setchip${s.feel ? ' f' + s.feel : ''}" data-a="wo-set" data-i="${i}"><b>${i + 1}</b>${setText(e, s)}</button>`).join('')}</div>`;
  if (pending >= 0) h += `<div class="rate-in"><span>Как прошёл подход ${pending + 1}?</span><div><button data-a="wo-rate" data-i="${pending}" data-v="1" class="f1">Легко</button><button data-a="wo-rate" data-i="${pending}" data-v="2" class="f2">Нормально</button><button data-a="wo-rate" data-i="${pending}" data-v="3" class="f3">Тяжело</button></div></div>`;

  // Ввод подхода
  const md = modeOf(it.ex);
  const kgLabel = e.type === 'assist' ? 'Помощь' : e.equip === 'barbell' ? 'Кг блинов (обе стороны, без грифа)' : plateMount(it.ex) ? md === 'each' ? 'Кг блинов (на сторону)' : plateMount(it.ex) === 'single' ? 'Кг блинов (на рычаг)' : 'Кг блинов (обе стороны)' : md === 'each' ? (e.equip === 'dumbbell' ? 'Кг (1 гант.)' : 'Кг (сторона)') : e.equip === 'dumbbell' ? 'Кг (обе)' : 'Кг';
  const stepper = (f, label, val, mode) => `<div class="field line"><label>${label}</label><div class="stepper">
    <button class="ibtn" data-a="wo-dec" data-f="${f}">−</button><input class="inp num" id="e-${f}" inputmode="${mode}" value="${val != null ? fmt(val) : ''}">
    <button class="ibtn" data-a="wo-inc" data-f="${f}">+</button></div></div>`;
  const lastHint = !e.base && (e.type === 'w' || e.type === 'bw') && !it.extra && need > 0 && done === need - 1 ? ' · почти до отказа' : '';
  h += `<div class="entry"><div class="muted small">${it.extra ? `Дополнительный подход ${done + 1}` : `Подход ${done + 1} из ${need}${done >= need ? ' · сверх плана' : ''}${lastHint}`}</div>`;
  if (e.type === 'time') {
    if (it.ex === 'side_plank') h += `<div class="muted small">${it.pendingSide != null ? `Первая сторона — ${it.pendingSide} с ✓ · теперь вторая сторона` : 'Первая сторона · затем вторая. Подход запишется после обеих.'}</div>`;
    h += stepper('sec', it.ex === 'side_plank' ? 'Цель на сторону, секунд' : 'Цель, секунд', entry.sec, 'numeric');
    h += hold ? `<div class="hold"><b class="num" id="hold-t">${Math.ceil((hold.start + hold.target * 1000 - Date.now()) / 1000)}</b><span>из ${hold.target} с</span>
        <button class="btn main" data-a="wo-hold-stop">Стоп — записать</button></div>`
      : `<button class="btn main hold-go" data-a="wo-hold">▶ Старт ${entry.sec || it.plan.lo} с</button>`;
  } else {
    h += e.type === 'bw' ? stepper('reps', 'Повторы', entry.reps, 'numeric')
      : stepper('kg', kgLabel, entry.kg, 'decimal') + stepper('reps', 'Повторы', entry.reps, 'numeric');
  }
  if (plateMount(it.ex) && entry.kg) h += `<p class="note" style="margin:-6px 0 10px">${plates(entry.kg, it.ex)}</p>`;
  const voice = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.SpeechRecognition;
  h += `<button class="btn ${e.type === 'time' ? '' : 'main'}" data-a="wo-log">${it.ex === 'side_plank' ? (it.pendingSide != null ? 'Записать вторую сторону вручную' : 'Записать первую сторону вручную') : `Записать подход${e.type === 'time' ? ' вручную' : ''}`}</button>
    <div class="entry-links"><button data-a="note-active" data-i="${it.sets.length}">Заметка к подходу</button>${prev ? '<button data-a="wo-like">Как в прошлый раз</button>' : ''}${voice ? '<button data-a="wo-voice" id="voice-btn">Голосом</button>' : ''}</div>`;
  h += `</div>`;
  if(uxNew())h+=compactSetRows(w,it,e)+`<div class="ux-rest-slot">${restCard(w,it,true)}</div>`;

  // Всё второстепенное — под спойлерами
  h += `<details class="spoil wo-sp" data-k="wo-how"${spoilOpen('wo-how')}><summary>Как делать</summary>
    <div class="cue">${keyHTML(e)}<b>${esc(e.cue)}</b><span class="muted small">Темп: ${esc(e.tempo)}</span></div>
    ${photosHTML(e, true)}
    <button class="btn ghost" data-a="tech" data-ex="${it.ex}" style="margin:8px 0 4px">Подробная техника</button></details>`;
  h += `<details class="spoil wo-sp" data-k="wo-more"${spoilOpen('wo-more')}><summary>Ещё</summary>
    <button class="btn ghost ux-notes-open" data-a="note-active">Заметки и история упражнения ›</button>
    ${e.type === 'w' ? `<p class="muted small" style="margin:0 0 10px">Нет такого веса? Возьми ближайший: меньше — сделай побольше повторов, больше — поменьше (но не меньше ${it.plan.lo}). Впиши тот вес, что взял, — дальше приложение считает от него.</p>` : ''}
    ${e.base && e.type === 'w' ? (it.warm ? `<button class="warm on" data-a="wo-warm">✓ разминка сделана</button>` : `<button class="warm" data-a="wo-warm"><i></i>Разминка: ${e.equip === 'barbell' ? 'пустой гриф' : 'лёгкий вес'} × 10–12</button>`) : ''}
    ${e.type === 'w' && e.equip !== 'barbell' ? `<div class="wmode"><button class="chip${md === 'total' ? ' on' : ''}" data-a="wo-wmode" data-v="total">${e.equip === 'dumbbell' ? 'Вес обеих вместе' : 'Общий вес'}</button><button class="chip${md === 'each' ? ' on' : ''}" data-a="wo-wmode" data-v="each">${e.equip === 'dumbbell' ? 'Вес одной гантели' : 'Вес на сторону'}</button></div>` : ''}
    <div class="wo-tools"><button class="btn ghost" data-a="wo-swap">Заменить</button></div>
    <button class="btn ghost danger" style="margin-top:6px" data-a="wo-cancel">Отменить тренировку без записи</button></details>`;
  h += `${it.ss && w.cur > 0 ? `<button class="btn ghost" data-a="wo-go" data-i="${w.cur - 1}">‹ К «${esc(EX[w.items[w.cur - 1].ex].name)}»</button>` : ''}
    ${w.items[w.cur + 1] && w.items[w.cur + 1].ss ? `<button class="btn ghost" data-a="wo-go" data-i="${w.cur + 1}">Суперсет: ${esc(EX[w.items[w.cur + 1].ex].name)} ›</button>` : ''}`;
  const last = w.cur === n - 1;
  h += `<button class="btn ${done >= need ? 'main' : 'ghost'}" style="margin-top:8px" data-a="${last ? 'wo-finish' : 'wo-next'}">${last ? 'Завершить тренировку' : 'Следующее упражнение →'}</button></div>`;
  if(!uxNew())h+=restCard(w,it);
  return h;
}
const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// ───── Таймер отдыха ─────
// Таймер отдыха не управляет переходом — только звонком и уведомлением.
let lastPip = 0;
let hold = null;
const unratedSet = w => w && w.items.some(it => it.sets.some(s => !s.warm && !s.feel));
function afterRating(w, i) {
  const pendingExercise = w.items.findIndex(it => it.sets.some(s => !s.warm && !s.feel));
  if (pendingExercise >= 0) {
    w.cur = pendingExercise; saveActive(); entry = null; render(); return;
  }
  const pair = ssPair(i), left = x => workSets(x).length < x.plan.sets;
  if (pair) {
    const other = i === pair.main ? pair.ss : pair.main;
    if (left(w.items[other])) w.cur = other;
    else if (!left(w.items[i]) && pair.ss < w.items.length - 1) w.cur = pair.ss + 1;
  } else if (!w.items[i].extra && !left(w.items[i]) && i < w.items.length - 1) w.cur = i + 1;
  saveActive(); entry = null; render();
  if (w.items.every(x => workSets(x).length >= x.plan.sets) && !unratedSet(w)) finishPrompt();
}
// Суперсет: основное упражнение i и следующий за ним пункт с ss. → { main, ss } или null
function ssPair(i) {
  const w = D.active, a = w.items[i]; if (!a) return null;
  if (w.items[i + 1] && w.items[i + 1].ss && !a.ss) return { main: i, ss: i + 1 };
  if (a.ss && i > 0) return { main: i - 1, ss: i };
  return null;
}
// Часы всей тренировки в шапке: сколько прошло с «Начать тренировку». Обновляются раз в секунду, только на экране тренировки.
let clockT = 0;
// Чистое время тренировки: без пауз (простой > 10 мин)
const activeMs = w => (w.pauseAt || Date.now()) - w.start - (w.paused || 0);
function clockText() { const s = Math.max(0, Math.floor(activeMs(D.active) / 1000)), m = Math.floor(s / 60); return `${m >= 60 ? Math.floor(m / 60) + ':' + pad(m % 60) : m}:${pad(s % 60)}`; }
function clockLoop() {
  clearInterval(clockT);
  if (document.hidden || tab !== 'workout' || !D.active) return;
  clockT = setInterval(() => { const el = $('#wo-clock'); if (!el || !D.active || tab !== 'workout') return clearInterval(clockT); if (checkIdle()) return; el.textContent = clockText(); }, 1000);
}
// Простой: 10 минут без действий — пауза (часы встают на моменте последнего действия) и вопрос «Продолжить / Завершить»
const IDLE_MS = 10 * 60 * 1000;
const lastAct = w => w.lastAct || Math.max(w.start, ...w.items.flatMap(it => it.sets.map(s => s.t || 0)));
function touch() { const w = D.active; if (w && !w.pauseAt) w.lastAct = Date.now(); }
function checkIdle() {
  const w = D.active; if (!w) return false;
  if (!w.pauseAt && Date.now() - lastAct(w) > IDLE_MS) { w.pauseAt = lastAct(w); w.restUntil = 0; hold = null; saveActive(); }
  if (w.pauseAt && !(sheetOpen && $('[data-a="wo-resume"]'))) { sheetPaused(); return true; }
  return !!w.pauseAt;
}
function sheetPaused() {
  const w = D.active, min = Math.round(activeMs(w) / 60000);
  openSheet(`<h2>Тренировка на паузе</h2>
    <p class="muted" style="margin:0 0 14px">10 минут без действий — часы остановились на ${min} ${plural(min, 'минуте', 'минутах', 'минутах')}. Время простоя в тренировку не идёт.</p>
    <button class="btn main" data-a="wo-resume">Продолжить</button>
    <button class="btn" style="margin-top:8px" data-a="wo-finish-paused">Завершить тренировку</button>`);
}
function restLoop() {
  clearInterval(restTimer);
  if (document.hidden || !D.active || (!D.active.restUntil && !hold)) return;
  restTimer = setInterval(tick, 1000);
}
function tick() {
  const w = D.active; if (!w) return clearInterval(restTimer);
  const now = Date.now();
  if (w.restUntil) {
    const left = w.restUntil - now, el = $('#rest-t');
    if (left <= 0) {
      w.restUntil = 0; saveActive(); alarm();
      if (tab === 'workout') { const r = $('#rest'); if (r) {if(typeof uxNew==='function'&&uxNew()){const slot=r.closest('.ux-rest-slot');if(slot)slot.innerHTML=restCard(w,curItem(),true);else r.remove();}else r.remove();} }
      toast('Отдых закончился — следующий подход');
    } else {
      if (el) el.textContent = mmss(left);
      const sec = Math.ceil(left / 1000); if (sec <= 3 && sec !== lastPip) { lastPip = sec; pip(); }
    }
  }
  if (hold) {
    const left = hold.start + hold.target * 1000 - now, el = $('#hold-t');
    if (left <= 0) { const t = hold.target; hold = null; alarm(w.items[w.cur].ex === 'side_plank' && w.items[w.cur].pendingSide == null ? 'Время! Перейди на другую сторону' : 'Время! Записал ' + t + ' с'); entry.sec = t; logSet(true); return; }
    if (el) el.textContent = Math.ceil(left / 1000);
    const sec = Math.ceil(left / 1000); if (sec <= 3 && sec !== lastPip) { lastPip = sec; pip(); }
  }
  if (!w.restUntil && !hold) clearInterval(restTimer);
}
// Конец отдыха и конец таймера планки: выбранный звук (js/sounds.js), вибрация и системное уведомление —
// его звук Android проигрывает поверх музыки, даже в наушниках. Громкость и выбор звука — «Ещё» → «Звук отдыха».
function pip() { playPip(); }
function alarm(text) {
  if (navigator.vibrate) navigator.vibrate([300, 120, 300]);
  playAlarmSound();
  notify(text || 'Отдых закончился — следующий подход');
}
// Отдых при выключенном экране: пока приложение свёрнуто, конец отдыха ставим системным будильником
// (LocalNotifications) — WebView в фоне замирает и сам таймер не сработает.
const LN = () => window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.LocalNotifications;
async function notify(text) { /* в приложении звук и вибрацию играет alarm(); фоновое уведомление — schedRest() */ }
let lnReady = false;
async function askNotify() {
  const ln = LN(); if (!ln) return;
  try {
    const p = await ln.requestPermissions(); lnReady = p.display === 'granted';
    if (lnReady) await ln.createChannel({ id: 'rest', name: 'Конец отдыха', importance: 5, vibration: true, visibility: 1 });
  } catch (e) {}
}
async function schedRest() {
  const ln = LN(), w = D.active; if (!ln || !lnReady) return;
  try {
    await ln.cancel({ notifications: [{ id: 1 }] });
    if (document.hidden && w && w.restUntil > Date.now() + 500)
      await ln.schedule({ notifications: [{ id: 1, title: 'Тренер', body: 'Отдых закончился — следующий подход', channelId: 'rest', schedule: { at: new Date(w.restUntil), allowWhileIdle: true } }] });
  } catch (e) {}
}
document.addEventListener('visibilitychange', schedRest);

// Экран не гаснет, пока открыта тренировка
async function keepAwake() {
  try {
    if (tab === 'workout' && D.active && 'wakeLock' in navigator && !wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (tab !== 'workout' && wakeLock) { wakeLock.release(); wakeLock = null; }
  } catch (e) { /* нет поддержки — не страшно */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { keepAwake(); if (tab === 'workout') checkIdle(); } restLoop(); clockLoop(); });

// ───── Запись подхода ─────
function readEntry() {
  for (const f of ['kg', 'reps', 'sec']) { const el = $('#e-' + f); if (el) entry[f] = num(el.value); }
}
function logSet(fromHold) {
  const w = D.active, it = curItem(), e = EX[it.ex];
  if (unratedSet(w)) return toast('Сначала оцени записанный подход');
  if (!fromHold) readEntry();
  const s = { t: Date.now() };
  if (e.type === 'time') {
    if (!(entry.sec > 0)) return toast('Впиши секунды');
    s.sec = Math.round(entry.sec);
    if (it.ex === 'side_plank') {
      if (it.pendingSide == null) {
        it.pendingSide = s.sec; touch(); saveActive(); render(); toast('Первая сторона готова — теперь вторая'); return;
      }
      s.sides = [it.pendingSide, s.sec]; s.sec = Math.min(...s.sides);
      delete it.pendingSide;
    }
  }
  else {
    if (!entry.reps) return toast('Впиши повторы');
    s.reps = Math.round(entry.reps);
    if (e.type !== 'bw') { if (entry.kg == null) return toast(e.type === 'assist' ? 'Впиши помощь' : 'Впиши вес');
      const step = plateStep(it.ex);
      if (step != null && (entry.kg < 0 || Math.abs(entry.kg / step - Math.round(entry.kg / step)) > 1e-9))
        return toast(`Этот вес не собрать: доступны ${fmt(plateKg(entry.kg, it.ex))} или ${fmt(plateKg(entry.kg, it.ex) + step)} кг`);
      s.kg = entry.kg; if (e.type === 'w') s.wm = modeOf(it.ex); }
  }
  if(typeof stabilizeNoteRefs==='function'){
    stabilizeNoteRefs(w);s.noteRef=noteSetRef(w,w.cur,it.sets.length);it.pendingNoteRef='s-'+noteRef();
  }
  it.sets.push(s);
  const pair = it.oncePair && ssPair(w.cur);
  if (pair && w.items[pair.main].oncePair === it.oncePair && w.items[pair.ss].oncePair === it.oncePair) {
    const other = w.items[w.cur === pair.main ? pair.ss : pair.main];
    // На разовой тренировке отдых начинается после пары, не во время упражнения-партнёра.
    const nextIsOther = workSets(other).length < workSets(it).length && workSets(other).length < other.plan.sets;
    w.restUntil = nextIsOther ? 0 : Date.now() + Math.max(it.plan.rest, other.plan.rest) * 1000;
    lastPip = 0;
  } else if (!it.ss) { w.restUntil = Date.now() + it.plan.rest * 1000; lastPip = 0; }
  workoutDiagSaved(saveActive(),'set',...(w.restUntil>Date.now()?['rest']:[])); render(); restLoop();
}

// После оценки последнего подхода предлагаем завершить; без явного выбора тренировку не закрываем.
function finishPrompt() {
  const w = D.active; if (!w || tab !== 'workout' || sheetOpen || unratedSet(w)) return;
  openSheet(`<h2>Тренировка выполнена</h2>
    <p class="muted" style="margin:0 0 14px">${hasGrav() ? 'Завершить или добавить ещё подходы гравитрона?' : 'Завершить тренировку?'}</p>
    <button class="btn main" data-a="wo-finish-now">Завершить тренировку</button>
    ${hasGrav() ? '<button class="btn" style="margin-top:8px" data-a="wo-extra">Ещё подходы гравитрона</button>' : ''}
    <button class="btn ghost" style="margin-top:8px" data-a="sheetclose">Вернуться</button>`);
}

// ───── Итог ─────
function tonnage(w) {
  let t = 0;
  for (const it of w.items) { const e = EX[it.ex]; if (e.type === 'w') for (const s of workSets(it)) t += (s.kg || 0) * s.reps * (setMode(s, it.ex) === 'each' ? 2 : 1); }
  return Math.round(t);
}
// Рекорды: лучше всех прошлых тренировок (по расчётному 1ПМ; в гравитроне — меньше помощь; на время — дольше)
function findRecords(w) {
  const out = [];
  for (const it of w.items) {
    const e = EX[it.ex], sets = workSets(it); if (!sets.length) continue;
    const prior = workingHistory(it.ex).flatMap(h => matchedSets(h.it, it.ex)); // текущая ещё не в истории; старый кроссовер не сравниваем
    if (!prior.length) continue;
    let best, old, txt;
    if (e.type === 'w') { const f = s => e1rm(s.kg || 0, s.reps); best = sets.reduce((a, b) => f(b) > f(a) ? b : a); old = Math.max(...prior.map(f)); if (f(best) > old + 0.01) txt = setText(e, best); }
    else if (e.type === 'assist') { const ok = s => s.reps >= it.plan.lo; const t = sets.filter(ok), p = prior.filter(ok); if (t.length && p.length) { best = t.reduce((a, b) => b.kg < a.kg ? b : a); if (best.kg < Math.min(...p.map(s => s.kg))) txt = setText(e, best); } }
    else if (e.type === 'bw') { best = sets.reduce((a, b) => b.reps > a.reps ? b : a); if (best.reps > Math.max(...prior.map(s => s.reps))) txt = setText(e, best); }
    else { best = sets.reduce((a, b) => b.sec > a.sec ? b : a); if (best.sec > Math.max(...prior.map(s => s.sec || 0))) txt = setText(e, best); }
    if (txt) out.push({ ex: it.ex, txt });
  }
  return out;
}
async function finishWorkout(skipAsk) {
  const w = D.active, total = w.items.reduce((a, it) => a + workSets(it).length, 0);
  if (!total) {
    if (!confirm('Ни одного подхода не записано. Отменить тренировку?')) return;
    D.active = null; await saveActive(); tab = 'today'; render(); return;
  }
  const left = w.items.reduce((a, it) => a + Math.max(0, it.plan.sets - workSets(it).length), 0);
  if (left && !skipAsk && !confirm(`Осталось подходов: ${left}. Завершить тренировку?`)) return;
  // Забыл нажать «Завершить»: если после последнего действия прошло больше 10 минут, тренировка закончилась тогда
  const idleTail = Date.now() - lastAct(w) > IDLE_MS;
  const end = w.pauseAt || (idleTail ? lastAct(w) + 60000 : Date.now());
  if(typeof stabilizeNoteRefs==='function')stabilizeNoteRefs(w);
  const included=w.items.filter(it=>it.sets.length||it.warm);
  const rec = { id: w.id, date: w.date, day: w.day, start: w.start, end, paused: w.paused || 0, check: w.check, light: w.light, deload: w.deload, done: true,
    items: included.map(it => {
      const i=w.items.indexOf(it), paired=it.ss&&i>0&&included.includes(w.items[i-1])&&!w.items[i-1].ss;
      return {ex:it.ex,orig:it.orig||null,plan:it.plan,warm:it.warm,sets:it.sets,note:it.note,disc:it.disc,extra:it.extra||undefined,
        ...(it.noteRef?{noteRef:it.noteRef}:{}),...(paired?{ss:true}:{}),...(paired&&it.oncePair?{oncePair:it.oncePair}:{})};
    }) };
  rec.records = findRecords(rec);
  D.workouts.push(rec); await dbPut('workouts', rec);
  D.active = null; await saveActive(); if(typeof diagHit==='function')diagHit('finish');
  clearInterval(restTimer); tab = 'today'; selDay = null; render(); keepAwake();
  sheetSummary(rec);
}
// «Завершить»: вместо «Точно завершить?» — выбор по ситуации
function sheetFinish() {
  const w = D.active, total = w.items.reduce((a, it) => a + workSets(it).length, 0);
  if (!total) return finishWorkout();
  const left = w.items.reduce((a, it) => a + Math.max(0, it.plan.sets - workSets(it).length), 0);
  if (left) openSheet(`<h2>Осталось подходов: ${left}</h2>
    <p class="muted" style="margin:0 0 14px">Можно вернуться и доделать или закончить как есть — записанное сохранится.</p>
    <button class="btn main" data-a="sheetclose">Вернуться к тренировке</button>
    <button class="btn" style="margin-top:8px" data-a="wo-finish-now">Завершить как есть</button>`);
  else openSheet(`<h2>Все подходы по плану сделаны</h2>
    <p class="muted" style="margin:0 0 14px">${hasGrav() ? 'Завершить тренировку или добавить ещё подходы гравитрона?' : 'Завершить тренировку?'}</p>
    <button class="btn main" data-a="wo-finish-now">Завершить тренировку</button>
    ${hasGrav() ? '<button class="btn" style="margin-top:8px" data-a="wo-extra">Ещё подходы гравитрона</button>' : ''}
    <button class="btn ghost" style="margin-top:8px" data-a="sheetclose">Вернуться</button>`);
}
function sheetSummary(w) {
  const min = Math.max(1, Math.round((w.end - w.start - (w.paused || 0)) / 60000)), ton = tonnage(w), sets = w.items.reduce((a, it) => a + workSets(it).length, 0);
  const prev = D.workouts.filter(x => x.done && x.day === w.day && x.date < w.date).slice(-1)[0];
  let cmp = '';
  if (prev && ton) { const pt = tonnage(prev); if (pt) { const d = Math.round((ton - pt) / pt * 100); cmp = `${d > 0 ? '+' : ''}${d}% к прошлому разу`; } }
  const recs = w.records || [];
  openSheet(`<h2>Тренировка записана</h2>
    <div class="sum"><div><span class="num">${min}</span><small>${plural(min, 'минута', 'минуты', 'минут')}</small></div><div><span class="num">${sets}</span><small>${plural(sets, 'подход', 'подхода', 'подходов')}</small></div>
      <div><span class="num">${ton ? ton.toLocaleString('ru-RU') : '—'}</span><small>кг поднято</small></div></div>
    ${cmp ? `<p class="note" style="margin:0 0 10px;text-align:center">${cmp}</p>` : ''}
    ${recs.length ? `<div class="sec">Есть рекорды!</div><ul class="exl">${recs.map(r => `<li><div class="n"><b>${esc(EX[r.ex].name)}</b><span>${esc(r.txt)}</span></div><div class="w acc">★</div></li>`).join('')}</ul>` : ''}
    ${w.deload ? `<p class="note">${w.deload === 'cb' ? 'Неделя после перерыва' : 'Разгрузочная неделя'} — эта тренировка не влияет на прибавки, следующий раз веса вернутся к рабочим.</p>` : ''}
    ${w.light ? '<p class="note">Облегчённая тренировка — прибавок по ней не будет.</p>' : ''}
    <button class="btn main" style="margin-top:12px" data-a="sheetclose">Отлично</button>`);
}

// ───── Листы: подход, замена, дискомфорт, заметка ─────
function sheetSet(i) {
  const it = curItem(), e = EX[it.ex], s = it.sets[i];
  const f = (id, label, v, m) => `<div class="field"><label>${label}</label><input class="inp" id="${id}" inputmode="${m}" value="${v != null ? fmt(v) : ''}"></div>`;
  openSheet(`<h2>Подход ${i + 1}</h2>
    ${e.type === 'time' ? f('s-sec', 'Секунд', s.sec, 'numeric') : `<div class="row2">${e.type !== 'bw' ? f('s-kg', e.type === 'assist' ? 'Помощь, кг' : 'Кг', s.kg, 'decimal') : ''}${f('s-reps', 'Повторы', s.reps, 'numeric')}</div>`}
    <div class="rate-in"><span>Ощущение после подхода</span><div>${['Легко', 'Нормально', 'Тяжело'].map((label, k) => `<button type="button" class="f${k + 1}${s.feel === k + 1 ? ' selected' : ''}" data-a="wo-set-rate" data-i="${i}" data-v="${k + 1}">${label}</button>`).join('')}</div></div>
    <button class="btn main" data-a="wo-set-save" data-i="${i}">Сохранить</button>
    <button class="btn ghost ux-notes-open" data-a="note-active" data-i="${i}">Заметка к подходу ›</button>
    <button class="btn ghost danger" style="margin-top:8px" data-a="wo-set-del" data-i="${i}">Удалить подход</button>`);
}
function swapChoices(ex) {
  const e = EX[ex], out = e.subs.slice();
  for (const id in EX) if (id !== ex && !out.includes(id) && EX[id].group === e.group && id !== 'hang' && id !== 'neg') out.push(id);
  return out;
}
function sheetSwap() {
  const it = curItem();
  openSheet(`<h2>Заменить на сегодня</h2><p class="muted small" style="margin:-4px 0 10px">Тренажёр занят или неудобно. Программа не меняется.</p>
    ${(() => { const all = swapChoices(it.ex), top = all.filter(id => EX[it.ex].subs.includes(id)), rest = all.filter(id => !top.includes(id));
      const li = id => `<li data-a="wo-swap-view" data-ex="${id}"><div class="n"><b>${esc(EX[id].name)}</b><span>${esc(EX[id].muscles)}</span></div><div class="w muted">›</div></li>`;
      return (top.length ? `<h3 class="sub-h">Подходят</h3><ul class="exl ex-pick">${top.map(li).join('')}</ul><h3 class="sub-h">Другие упражнения группы</h3>` : '') + `<ul class="exl ex-pick">${rest.map(li).join('')}</ul>`; })()}`);
}
// Просмотр упражнения перед заменой: фото, подсказка, техника → «Выбрать» или «К списку»
function sheetSwapView(id) {
  const e = EX[id];
  openSheet(`<h2>${esc(e.name)}</h2>${photosHTML(e)}
    <p class="muted small" style="margin:0 0 6px">${esc(e.muscles)}</p>
    <div class="cue">${keyHTML(e)}<b>${esc(e.cue)}</b><span class="muted small">Темп: ${esc(e.tempo)}</span></div>
    <ol class="tech">${e.tech.map(t => `<li>${esc(t)}</li>`).join('')}</ol>
    <div class="row2 sticky-actions"><button class="btn" data-a="wo-swap">← К списку</button><button class="btn main" data-a="wo-swap-to" data-ex="${id}">Выбрать</button></div>`);
}
const ZONES = ['Плечо', 'Локоть', 'Запястье', 'Шея', 'Спина', 'Поясница', 'Колено', 'Другое'];
let discSt = null;
function sheetDisc() {
  discSt = discSt || { zone: null, lvl: null };
  openSheet(`<h2>Дискомфорт</h2>
    <div class="field"><label>Где</label><div class="chips">${ZONES.map(z => `<button class="chip${discSt.zone === z ? ' on' : ''}" data-a="dz" data-v="${z}">${z}</button>`).join('')}</div></div>
    <div class="field"><label>Насколько сильно</label><div class="chips">${[1, 2, 3, 4, 5].map(l => `<button class="chip${discSt.lvl === l ? ' on' : ''}" data-a="dl" data-v="${l}">${l}</button>`).join('')}</div></div>
    <button class="btn main" data-a="wo-disc-save">Отметить</button>`);
}
function sheetDiscAfter() {
  const it = curItem(), prev = lastSession(it.ex), twice = prev && prev.it.disc && prev.it.disc.length;
  const subs = EX[it.ex].subs;
  openSheet(`<h2>Записал</h2><p class="muted" style="margin:0 0 12px">Прибавки по этому упражнению не будет. Если болит — попробуй замену:</p>
    <div class="chips" style="margin-bottom:14px">${subs.map(id => `<button class="chip" data-a="wo-swap-view" data-ex="${id}">${esc(EX[id].name)}</button>`).join('')}</div>
    ${twice ? `<div class="warnbox">Второй раз подряд на этом упражнении. Заменить его в программе насовсем?</div>
      <div class="chips" style="margin-bottom:14px">${subs.map(id => `<button class="chip" data-a="wo-prog-swap" data-ex="${id}">${esc(EX[id].name)}</button>`).join('')}</div>` : ''}
    <button class="btn" data-a="sheetclose">Продолжить как есть</button>`);
}
// ───── Клики экрана тренировки ─────
document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-a]'); if (!el) return;
  const a = el.dataset.a, ds = el.dataset;
  if (!/^(wo-|ck$|dz$|dl$|sheetclose$)/.test(a)) return;
  ensureAudio();
  const w = D.active;
  if (a !== 'wo-resume' && a !== 'wo-finish-paused' && a !== 'wo-finish' && a !== 'wo-finish-now') touch();
  if (['wo-go', 'wo-next', 'wo-back', 'wo-log', 'wo-hold', 'wo-finish', 'wo-finish-now', 'wo-finish-paused'].includes(a) && unratedSet(w)) {
    const i = w.items.findIndex(it => it.sets.some(s => !s.warm && !s.feel));
    if (i !== w.cur) { w.cur = i; entry = null; saveActive(); render(); }
    return toast('Сначала оцени записанный подход');
  }
  switch (a) {
    case 'wo-resume': if (w && w.pauseAt) { w.paused = (w.paused || 0) + Date.now() - w.pauseAt; w.pauseAt = 0; w.lastAct = Date.now(); saveActive(); } closeSheet(); render(); break;
    case 'wo-finish-paused': closeSheet(); finishWorkout(true); break;
    case 'wo-finish-now': closeSheet(); finishWorkout(true); break;
    case 'sheetclose': closeSheet(); break;
    case 'ck': checkSt[ds.k] = +ds.v; sheetCheck(checkSt.dayId); break;
    case 'wo-begin': askNotify(); startWorkout(checkSt.dayId, !!ds.light); break;
    case 'wo-back': hold = null; readEntry(); tab = 'today'; render(); keepAwake(); break;
    case 'wo-go': hold = null; readEntry(); w.cur = +ds.i; saveActive(); render(); scrollTo(0, 0); break;
    case 'wo-next': hold = null; readEntry(); w.cur = Math.min(w.items.length - 1, w.cur + 1); saveActive(); render(); scrollTo(0, 0); break;
    case 'wo-finish': readEntry(); sheetFinish(); break;
    case 'wo-cancel':
      if (!confirm('Отменить тренировку? Ничего не сохранится.')) return;
      D.active = null; await saveActive(); clearInterval(restTimer); entry = null; tab = 'today'; render(); toast('Тренировка отменена'); break;
    case 'wo-rate': {
      const i = w.cur, st = curItem().sets[+ds.i];
      if (!st || st.feel || ![1, 2, 3].includes(+ds.v)) break;
      st.feel = +ds.v; saveActive(); afterRating(w, i); break;
    }
    case 'wo-warm': { const it = curItem(); it.warm = !it.warm; saveActive(); render(); break; }
    case 'wo-inc': case 'wo-dec': {
      readEntry(); const it = curItem(), d = a === 'wo-inc' ? 1 : -1;
      const stk = stackOf(it.ex), k0 = entry.kg || 0;
      if (ds.f === 'kg' && stk) entry.kg = d > 0 ? (stk.find(x => x > k0 + 0.001) ?? k0) : ([...stk].reverse().find(x => x < k0 - 0.001) ?? k0);
      else if (ds.f === 'kg' && plateStep(it.ex) != null) { const step = plateStep(it.ex); entry.kg = Math.max(0, d > 0 ? Math.floor(k0 / step) * step + step : Math.ceil(k0 / step) * step - step); }
      else if (ds.f === 'kg') entry.kg = Math.max(0, Math.round(((entry.kg || 0) + d * (itemStep(it) || 1)) * 100) / 100);
      if (ds.f === 'reps') entry.reps = Math.max(1, (entry.reps || 0) + d);
      if (ds.f === 'sec') entry.sec = Math.max(5, (entry.sec || 0) + d * 5);
      render(); break;
    }
    case 'wo-voice': voiceSet(); break;
    case 'wo-log': hold = null; logSet(); break;
    case 'wo-hold': {
      readEntry(); const target = Math.round(entry.sec || curItem().plan.lo);
      w.restUntil = 0; lastPip = 0; hold = { start: Date.now(), target };
      render(); restLoop(); break;
    }
    case 'wo-hold-stop': {
      if (!hold) return; const done = Math.max(1, Math.round((Date.now() - hold.start) / 1000));
      hold = null; entry.sec = done; logSet(true);
      if (curItem().ex !== 'side_plank' || curItem().pendingSide == null) toast(`Записал ${done} с`);
      break;
    }
    case 'wo-wmode': {
      readEntry(); const it = curItem();
      if (plateMount(it.ex) && it.sets.length && modeOf(it.ex) !== ds.v)
        return toast('Режим веса нельзя менять после записи подходов: начни отдельное упражнение');
      D.settings.wmode = Object.assign({}, D.settings.wmode, { [it.ex]: ds.v }); await saveKV('settings');
      if (!it.sets.length) { entry.kg = null; entry = null; }   // прошлые подходы считались иначе — подсказку по весу начинаем заново
      render(); break;
    }
    case 'wo-like': {
      const it = curItem(), prev = lastSession(it.ex); if (!prev) return;
      const ps = matchedSets(prev.it, it.ex);
      const s = ps[workSets(it).length] || ps[ps.length - 1]; if (!s) return;
      Object.assign(entry, { kg: s.kg != null ? plateKg(s.kg, it.ex) : entry.kg, reps: s.reps || entry.reps, sec: s.sec || entry.sec });
      render(); break;
    }
    case 'wo-rest-add': w.restUntil = Math.max(w.restUntil, Date.now()) + 30000; saveActive(); restLoop(); { const t = $('#rest-t'); if (t) t.textContent = mmss(w.restUntil - Date.now()); } break;
    case 'wo-rest-skip': w.restUntil = 0; saveActive(); clearInterval(restTimer); render(); break;
    case 'wo-set': sheetSet(+ds.i); break;
    case 'wo-set-rate': {
      const it = curItem(), s = it.sets[+ds.i];
      if (!s || ![1, 2, 3].includes(+ds.v)) break;
      const row = el.closest('.rate-in');
      row.querySelectorAll('button').forEach(btn => btn.classList.toggle('selected', btn === el));
      row.dataset.feel = ds.v; break;
    }
    case 'wo-set-save': {
      const it = curItem(), s = it.sets[+ds.i], wasUnrated = !s.feel, i = w.cur;
      const g = id => { const x = $(id); return x ? num(x.value) : null; };
      const kg = g('#s-kg');
      const step = plateStep(it.ex);
      // Старый вес, которого теперь не собрать, разрешаем оставить без изменения при правке повторов;
      // новое значение обязано соответствовать доступным блинам.
      if (step != null && kg != null && kg !== s.kg && (kg < 0 || Math.abs(kg / step - Math.round(kg / step)) > 1e-9))
        return toast(`Этот вес не собрать: доступны ${fmt(plateKg(kg, it.ex))} или ${fmt(plateKg(kg, it.ex) + step)} кг`);
      if ($('#s-sec')) { s.sec = g('#s-sec'); if (s.sides) s.sides = [s.sec, s.sec]; } else { if ($('#s-kg')) s.kg = g('#s-kg'); s.reps = g('#s-reps'); }
      const selectedFeel = document.querySelector('#sheet .rate-in[data-feel]');
      if (selectedFeel) s.feel = +selectedFeel.dataset.feel;
      saveActive(); entry = null; closeSheet();
      if (wasUnrated && s.feel) afterRating(w, i); else render();
      break;
    }
    case 'wo-set-del': if(typeof stabilizeNoteRefs==='function')stabilizeNoteRefs(w);curItem().sets.splice(+ds.i, 1); saveActive(); entry = null; closeSheet(); render(); break;
    case 'wo-extra': {
      readEntry(); closeSheet();
      let xi = w.items.findIndex(x => x.extra);
      if (xi < 0) { w.items.push({ ex: 'gravitron', extra: true, plan: { sets: 0, lo: 6, hi: 10, rest: 90 }, sets: [], warm: false, note: '', disc: [], ss: false }); xi = w.items.length - 1; }
      w.cur = xi; entry = null; saveActive(); render(); scrollTo(0, 0); break;
    }
    case 'wo-pin': {   // закрепить замену в программе — только в этом дне
      const it = curItem(), from = ds.from;
      for (const x of D.program.days[w.day].items) if (x.ex === from) { x.ex = it.ex; delete x.step; delete x.pull; }
      await saveKV('program'); delete it.orig; saveActive(); closeSheet(); render(); toast('Закрепил в программе'); break;
    }
    case 'wo-swap': sheetSwap(); break;
    case 'wo-swap-view': sheetSwapView(ds.ex); break;
    case 'wo-swap-to': {
      const it = curItem();
      if (it.sets.length && !confirm('Записанные подходы этого упражнения сбросятся. Заменить?')) return;
      const was = it.orig || it.ex;
      if(typeof stabilizeNoteRefs==='function'){stabilizeNoteRefs(w);it.noteRef='i-'+noteRef();delete it.pendingNoteRef;}
      it.orig = it.orig || it.ex; it.ex = ds.ex; it.sets = []; it.note=''; delete it.pendingSide; it.warm = false; delete it.plan.step;
      if (EX[ds.ex].type === 'time' && EX[it.orig].type !== 'time') { it.plan.lo = 30; it.plan.hi = 45; }
      if (EX[ds.ex].type !== 'time' && EX[it.orig].type === 'time') { it.plan.lo = 10; it.plan.hi = 15; }
      entry = null; saveActive(); render();
      const pw = D.workouts.filter(x => x.done && x.day === w.day).slice(-1)[0];
      if (pw && pw.items.some(x => x.orig === was)) {   // в прошлый раз это упражнение тоже заменяли — предложим закрепить
        openSheet(`<h2>Закрепить замену?</h2><p class="muted" style="margin:0 0 12px">«${esc(EX[was].name)}» ты заменяешь уже не первый раз подряд. Поставить в программу «${esc(EX[ds.ex].name)}» насовсем?</p>
          <button class="btn main" data-a="wo-pin" data-from="${was}">Закрепить в программе</button>
          <button class="btn ghost" style="margin-top:8px" data-a="sheetclose">Только на сегодня</button>`);
      } else { closeSheet(); toast('Заменил на сегодня'); }   // окно «Закрепить» открываем поверх, не закрывая лист (иначе popstate закроет его)
      break;
    }
    case 'wo-disc': discSt = null; sheetDisc(); break;
    case 'dz': discSt.zone = ds.v; sheetDisc(); break;
    case 'dl': discSt.lvl = +ds.v; sheetDisc(); break;
    case 'wo-disc-save':
      if (!discSt.zone || !discSt.lvl) return toast('Выбери где и насколько');
      curItem().disc.push({ zone: discSt.zone, lvl: discSt.lvl }); saveActive(); render(); sheetDiscAfter(); break;
    case 'wo-prog-swap': {
      const it = curItem(), from = it.orig || it.ex;
      for (const d of Object.values(D.program.days)) for (const x of d.items) if (x.ex === from) { x.ex = ds.ex; delete x.step; }
      await saveKV('program');
      if(typeof stabilizeNoteRefs==='function'){stabilizeNoteRefs(w);it.noteRef='i-'+noteRef();delete it.pendingNoteRef;}
      it.orig = it.orig || it.ex; it.ex = ds.ex; it.note=''; if (!it.sets.length) entry = null;
      saveActive(); closeSheet(); render(); toast('Заменил в программе'); break;
    }
  }
});
document.addEventListener('input', ev => {
  if (D.active && /^e-/.test(ev.target.id)) touch();
  if (entry && /^e-/.test(ev.target.id)) entry[ev.target.id.slice(2)] = num(ev.target.value);
});

// ───── Голосовой ввод: «80 на 8», «восемьдесят на восемь», «12 повторов», «40 секунд» ─────
const WORDS = { ноль: 0, один: 1, одна: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19, двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90, сто: 100 };
function spokenNumbers(text) {
  const t = text.toLowerCase().replace(/,/g, '.').replace(/(\d)\s*\.\s*(\d)/g, '$1.$2').replace(/\bи пять\b|\bс половиной\b/g, ' .5');
  const out = []; let acc = null;
  for (const tok of t.split(/[^а-яё0-9.]+/).filter(Boolean)) {
    if (/^\d+(\.\d+)?$/.test(tok)) { if (acc != null) { out.push(acc); acc = null; } out.push(parseFloat(tok)); }
    else if (tok in WORDS) { acc = (acc || 0) + WORDS[tok]; }
    else if (acc != null) { out.push(acc); acc = null; }
  }
  if (acc != null) out.push(acc);
  return out;
}
async function voiceSet() {
  const sr = Capacitor.Plugins.SpeechRecognition, it = curItem(), e = EX[it.ex], b = $('#voice-btn');
  try {
    const p = await sr.requestPermissions();
    if (p.speechRecognition !== 'granted') return toast('Нужен доступ к микрофону');
    if (b) b.textContent = '🎤 Слушаю…';
    const r = await sr.start({ language: 'ru-RU', maxResults: 3, prompt: 'Скажи подход', partialResults: false, popup: false });
    const said = (r.matches || [])[0] || '', n = spokenNumbers(said);
    if (b) b.textContent = '🎤 Сказать подход';
    if (!n.length) return toast('Не расслышал: «' + said + '»');
    if (e.type === 'time') entry.sec = n[0];
    else if (e.type === 'bw') entry.reps = Math.round(n[0]);
    else if (n.length >= 2) { entry.kg = n[0]; entry.reps = Math.round(n[1]); }
    else return toast('Скажи вес и повторы: «80 на 8»');
    render(); toast('Понял: ' + (e.type === 'time' ? n[0] + ' с' : e.type === 'bw' ? entry.reps + ' повт.' : entry.kg + ' × ' + entry.reps) + ' — проверь и жми «Записать»');
  } catch (err) { if (b) b.textContent = '🎤 Сказать подход'; toast('Голос не сработал'); }
}
