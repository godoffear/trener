// Хранилище: IndexedDB «trener». Данных мало, поэтому при запуске всё читается в память (объект D),
// а каждая правка сразу пишется обратно в базу.
//   kv       — settings, program, active (незавершённая тренировка), insights (заготовка для 2-й версии)
//   workouts — тренировки:  { id, date, day, check:{sleep,energy,sore}, light, items:[…], done }
//   walks    — пока не используется (шаги убраны, Андрей считает их в других приложениях)
//   body     — талия и фото: { id, date, waist, photo (Blob) }
const DB_NAME = 'trener', DB_VER = 1, STORES = ['kv', 'workouts', 'walks', 'body'];
let idb = null;

function dbOpen() {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
    };
    r.onsuccess = () => { idb = r.result; ok(idb); };
    r.onerror = () => fail(r.error);
  });
}
function req(r) { return new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); }); }
function tx(store, mode) { return idb.transaction(store, mode).objectStore(store); }
const dbAll = store => req(tx(store, 'readonly').getAll());
const dbPut = (store, val) => req(tx(store, 'readwrite').put(val));
const dbDel = (store, id) => req(tx(store, 'readwrite').delete(id));
const dbClear = store => req(tx(store, 'readwrite').clear());

function defaultSettings() {
  return {
    id: 'settings',
    weight: null,          // вес тела, кг — спрашивается при первом запуске
    start: null,           // дата начала цикла (для разгрузки каждые deloadEvery недель)
    deloadEvery: 7,
    weighSkip: '',         // понедельник (ГГГГ-ММ-ДД), когда взвешивание пропустили
    weighed: '',           // понедельник, когда взвесился здесь
    sound: 'bell',         // звук конца отдыха (js/sounds.js)
    soundVol: 2,           // 1 тихо, 2 средне, 3 громко
    pips: true,            // писк за 3-2-1 с до конца отдыха
    uiLayout: 'classic',   // только отображение; все данные общие для обоих интерфейсов
    wmode: {},             // как считается вес упражнения: { id: 'total' | 'each' } (по умолчанию гантели — 'each', остальное — 'total')
  };
}

// D — всё в памяти. Новые поля добавляй в defaultSettings, старые не переименовывай.
const D = { settings: null, program: null, active: null, insights: null, workouts: [], walks: [], body: [], hlog: {}, noteRecords: [] };

// Одноразовая точечная коррекция фактической тренировки; программу будущих дней не меняем.
function fixInclineWorkout(w) {
  if (!w || w.id !== 'mxcnuh5jhglp' || w.date !== '2026-12-07' || w.day !== 'A' || !w.done) return false;
  const it = w.items && w.items.find(x => x.ex === 'incl_db' && x.sets && x.sets.length === 3);
  if (!it || it.sets.some((s, i) => s.kg !== 20 || s.reps !== [6, 8, 8][i])) return false;
  it.orig = 'incl_db';
  it.ex = 'incl_bb';
  for (const s of it.sets) s.wm = 'total';
  it.note = [it.note, 'Уточнение: 20 кг блинов суммарно (без грифа); упражнение с гантелями открыто только ради таймера.'].filter(Boolean).join('\n');
  return true;
}

// В этой тренировке 55 кг означали сумму блинов с двух сторон.
// Старые тренировки с неизвестным смыслом веса не трогаем.
function fixChestPressWorkout(w) {
  if (!w || w.id !== 'mxicilga33p3' || w.date !== '2026-12-11' || w.day !== 'D' || !w.done) return false;
  const it = w.items && w.items.find(x => x.ex === 'chest_press');
  if (!it || !it.sets) return false;
  let changed = false;
  for (const s of it.sets) if (s.kg === 55 && s.wm === 'total') {
    s.kg = 27.5; s.wm = 'each'; changed = true;
  }
  return changed;
}
// 28.12: 12,5 кг — на одну гантель, не суммарный вес двух.
// Только подтверждённая завершённая тренировка; веса, повторы и прежние занятия не меняем.
function fixInclineDumbbellDec28(w) {
  if (!w || w.id !== 'my6m32mghu54' || w.date !== '2026-12-28' || w.day !== 'A' || !w.done) return false;
  const it = w.items && w.items.find(x => x.ex === 'incl_db' && x.sets && x.sets.length === 3);
  if (!it || it.sets.some(s => s.kg !== 12.5 || s.reps !== 12 || s.wm !== 'total')) return false;
  for (const s of it.sets) s.wm = 'each';
  return true;
}
// 21.12 скручивания записаны под упражнением на блоке, но фактически были
// выполнены на рычажном тренажёре с блинами: 25 кг на одном рычаге.
function fixPlateCrunchWorkout(w) {
  if (!w || w.id !== 'mxwlctxlpxhi' || w.date !== '2026-12-21' || w.day !== 'A' || !w.done) return false;
  const it = w.items && w.items.find(x => x.ex === 'cable_crunch' && x.sets && x.sets.length === 3);
  if (!it || it.sets.some((s, i) => s.kg !== 25 || s.reps !== [15, 13, 15][i] || s.wm !== 'total')) return false;
  it.orig = 'cable_crunch';
  it.ex = 'crunch_m';
  it.note = [it.note, 'Уточнение: 25 кг блинов на рычаге тренажёра, не на блоке.'].filter(Boolean).join('\n');
  return true;
}

async function dbLoad() {
  await dbOpen();
  const kv = await dbAll('kv'), get = id => (kv.find(x => x.id === id) || {}).val;
  D.settings = Object.assign(defaultSettings(), get('settings'));
  // Андрей подтвердил 28.12: 12,5 кг — на одну гантель; прежнее 'total' нельзя сохранять как настройку.
  if (!D.settings.inclDbEachDec28) {
    D.settings.wmode = Object.assign({}, D.settings.wmode, { incl_db: 'each' });
    D.settings.inclDbEachDec28 = 1;
    await dbPut('kv', { id: 'settings', val: D.settings });
  }
  if (!D.settings.chestPressEachMode) {
    D.settings.wmode = Object.assign({}, D.settings.wmode, { chest_press: 'each' });
    D.settings.chestPressEachMode = 1;
    await dbPut('kv', { id: 'settings', val: D.settings });
  }
  D.program = get('program') || defaultProgram();
  // 0.5: программа v2 (около часа, отдых 90/60 с) — заменяем старую, дни недели оставляем
  // v1–v5 → v6 (0.17): новая программа по решению Андрея (суперсеты, без grav_neg/face_pull/plank); дни недели остаются
  if ((D.program.v || 1) < 6) { const week = D.program.week; D.program = defaultProgram(); D.program.week = week; }
  // v6 → v7 (0.19): программа не заменяется (правки Андрея остаются) — в пятницу добавляем скручивания в тренажёре
  if (D.program.v === 6 && D.program.days.D && !D.program.days.D.items.some(x => x.ex === 'crunch_m')) D.program.days.D.items.push(defaultProgram().days.D.items.find(x => x.ex === 'crunch_m'));
  // v7 → v8 (16.0): в программе разведение гантелей меняем на разведение на нижнем блоке (остальные правки остаются)
  if (D.program.v < 8) for (const day of Object.values(D.program.days)) for (const x of day.items) if (x.ex === 'lat_raise') { x.ex = 'cable_lat_raise'; delete x.step; }
  // v8 → v9 (21.0): в дне C (ноги) жим ногами меняем на присед в тренажёре; жим остаётся в дне D
  if (D.program.v < 9 && D.program.days.C) { const x = D.program.days.C.items.find(y => y.ex === 'leg_press'); if (x) { x.ex = 'machine_squat'; delete x.step; } }
  // v9 → v10 (24.0): новая программа на 5 дней (ноги в субботу, бег в среду). Шаги прибавки по тем же упражнениям переносим
  if (D.program.v < 10) {
    const old = D.program, steps = {};
    for (const day of Object.values(old.days)) for (const x of day.items) if (x.step != null) steps[x.ex] = x.step;
    D.program = defaultProgram();
    for (const day of Object.values(D.program.days)) for (const x of day.items) if (steps[x.ex] != null) x.step = steps[x.ex];
  }
  // v10 → v11 (26.0): в дне E румынская тяга меняется на тягу в Смите
  if (D.program.v < 11) for (const day of Object.values(D.program.days)) for (const x of day.items) if (x.ex === 'rdl') { x.ex = 'smith_rdl'; delete x.step; }
  // v11 → v12 (29.0): в «авторской» программе во вторник (день B) и четверг (день C) сгибание на блоке меняется на подъём EZ-штанги
  if (D.program.v < 12) for (const [id, nm] of [['B', 'Спина, бицепс, трапеции'], ['C', 'Плечи и руки']]) { const d = D.program.days[id]; if (d && d.name === nm) for (const x of d.items) if (x.ex === 'curl') { x.ex = 'ez_curl'; delete x.step; } }
  // v12 → v13 (33.0): в «авторской» программе в пятницу (день D) разведения в кроссовере меняются на обратную бабочку
  if (D.program.v < 13) { const d = D.program.days.D; if (d && d.name === 'Верх: грудь, спина, дельты') for (const x of d.items) if (x.ex === 'rear_cable') { x.ex = 'rear_fly'; delete x.step; } }
  // v13 → v14 (34.0): в «авторской» программе новое время отдыха (2 мин у тяжёлых, 75 с у изоляции, 60 с у пресса). Подходы, повторы и шаги не меняются
  if (D.program.v < 14) for (const nm of ['Грудь, трицепс, пресс', 'Спина, бицепс, трапеции', 'Плечи и руки', 'Верх: грудь, спина, дельты', 'Ноги']) { const d = Object.values(D.program.days).find(x => x.name === nm); if (d) for (const x of d.items) x.rest = restOf(x.ex); }
  // v14 → v15 (36.0): в «авторской» программе в пятницу (день D) после жима от груди добавляется наклонный жим в рычажном тренажёре
  if (D.program.v < 15) { const d = D.program.days.D; if (d && d.name === 'Верх: грудь, спина, дельты' && !d.items.some(x => x.ex === 'incl_press_m')) { const i = d.items.findIndex(x => x.ex === 'chest_press'); const n = { ex: 'incl_press_m', sets: 3, lo: 8, hi: 12, rest: restOf('incl_press_m') }; d.items.splice(i < 0 ? 0 : i + 1, 0, n); } }
  // v15 → v16 (38.0): в понедельник (A) и четверг (C): сначала разгибание из-за головы, потом разгибание на блоке в суперсете с прессом на блоке
  if (D.program.v < 16) for (const [id, nm] of [['A', 'Грудь, трицепс, пресс'], ['C', 'Плечи и руки']]) { const d = D.program.days[id]; if (!d || d.name !== nm) continue; const it = d.items, p = it.findIndex(x => x.ex === 'pushdown'), r = it.findIndex(x => x.ex === 'rope_ovh'), c = it.findIndex(x => x.ex === 'cable_crunch'); if (p < 0 || r !== p + 1 || c !== r + 1) continue; const P = it[p], R = it[r]; delete R.ss; it[p] = R; it[r] = P; it[c].ss = true; }
  // v16 → v17 (40.0): косые мышцы — Пн: подъём ног по диагонали вместо прямого; Чт: дровосек на блоке в конце; Пт: боковая планка в суперсете после разведения в стороны на блоке
  if (D.program.v < 17) {
    const A = D.program.days.A, C = D.program.days.C, Dd = D.program.days.D;
    if (A && A.name === 'Грудь, трицепс, пресс') for (const x of A.items) if (x.ex === 'chair_lr') x.ex = 'chair_lr_diag';
    if (C && C.name === 'Плечи и руки' && !C.items.some(x => x.ex === 'cable_woodchop')) C.items.push({ ex: 'cable_woodchop', sets: 3, lo: 10, hi: 12, rest: restOf('cable_woodchop') });
    if (Dd && Dd.name === 'Верх: грудь, спина, дельты' && !Dd.items.some(x => x.ex === 'side_plank')) { const i = Dd.items.findIndex(x => x.ex === 'cable_lat_raise'); Dd.items.splice(i < 0 ? Dd.items.length : i + 1, 0, { ex: 'side_plank', sets: 3, lo: 30, hi: 40, rest: restOf('side_plank'), ss: true }); }
  }
  // v17 → v18 (41.0): в четверг (C) дровосек на блоке заменён боковыми наклонами с гантелью
  if (D.program.v < 18) { const C = D.program.days.C; if (C && C.name === 'Плечи и руки') for (const x of C.items) if (x.ex === 'cable_woodchop') { x.ex = 'db_side_bend'; x.sets = 3; x.lo = 12; x.hi = 15; x.rest = restOf('db_side_bend'); delete x.step; } }
  // v18 → v19 (42.0): в четверге (C) подъёмы в стороны на блоке — 3 подхода вместо 4
  if (D.program.v < 19) { const C = D.program.days.C; if (C && C.name === 'Плечи и руки') for (const x of C.items) if (x.ex === 'cable_lat_raise' && x.sets === 4) x.sets = 3; }
  // v19 → v20: Чт гантели → отдельная боковая планка; Пт планка → гантели в суперсете. Историю и незавершённую тренировку не трогаем.
  if (D.program.v < 20) {
    const C = D.program.days.C, Fri = D.program.days.D;
    if (C && C.name === 'Плечи и руки') {
      const i = C.items.findIndex((x, j) => x.ex === 'lat_raise' && x.ss && C.items[j - 1]?.ex === 'cable_lat_raise');
      if (i >= 0) C.items.splice(i, 1);
      if (!C.items.some(x => x.ex === 'side_plank')) C.items.push({ ex: 'side_plank', sets: 3, lo: 30, hi: 40, rest: restOf('side_plank') });
    }
    if (Fri && Fri.name === 'Верх: грудь, спина, дельты') {
      const i = Fri.items.findIndex((x, j) => x.ex === 'side_plank' && x.ss && Fri.items[j - 1]?.ex === 'cable_lat_raise');
      if (i >= 0) Fri.items.splice(i, 1, { ex: 'lat_raise', sets: 3, lo: 12, hi: 15, rest: restOf('lat_raise'), ss: true });
    }
  }
  // v20 → v21: убрать наклоны с гантелью для косых из четверга;
  // вернуть боковую планку в конец пятницы, сохранив разведение гантелей для плеч.
  // Завершённые и текущие тренировки не затрагиваем.
  if (D.program.v < 21) {
    const C = D.program.days.C, Fri = D.program.days.D;
    if (C && C.name === 'Плечи и руки') C.items = C.items.filter(x => x.ex !== 'db_side_bend');
    if (Fri && Fri.name === 'Верх: грудь, спина, дельты') {
      Fri.items = Fri.items.filter(x => x.ex !== 'side_plank');
      Fri.items.push({ ex: 'side_plank', sets: 3, lo: 30, hi: 40, rest: restOf('side_plank') });
    }
  }
  // v21 → v22: Пт — заменить планку наклонами с гантелью в суперсете
  // непосредственно после подъёма ног. Чт, историю и текущую тренировку не трогать.
  if (D.program.v < 22) {
    const Fri = D.program.days.D;
    if (Fri && Fri.name === 'Верх: грудь, спина, дельты') {
      Fri.items = Fri.items.filter(x => x.ex !== 'side_plank' && x.ex !== 'db_side_bend');
      const i = Fri.items.findIndex(x => x.ex === 'chair_lr');
      if (i >= 0) Fri.items.splice(i + 1, 0, { ex: 'db_side_bend', sets: 3, lo: 12, hi: 15, rest: restOf('db_side_bend'), ss: true });
    }
  }
  // v22 → v23: только в авторском четверге заменить EZ-сгибание на наклонное сгибание с гантелями.
  // Вторник, суперсеты, текущую и завершённые тренировки не менять.
  if (D.program.v < 23) {
    const Thu = D.program.days.C;
    if (Thu && Thu.name === 'Плечи и руки') {
      const i = Thu.items.findIndex((x, j) => x.ex === 'ez_curl' && Thu.items[j - 1]?.ex === 'face_pull');
      if (i >= 0) { Thu.items[i].ex = 'incl_curl'; delete Thu.items[i].step; }
    }
  }
  // v23 → v24: только авторская пятница. Историю и уже начатую тренировку не трогать.
  if (D.program.v < 24) {
    const Fri = D.program.days.D;
    if (Fri && Fri.name === 'Верх: грудь, спина, дельты') {
      for (const x of Fri.items) if (x.ex === 'db_row') {
        x.ex = 'lever_row_one'; x.rest = restOf(x.ex); delete x.step;
      }
    }
  }
  // v24 → v25: только авторские Пт/Сб. Историю и уже начатую тренировку не трогать.
  if (D.program.v < 25) {
    const Fri = D.program.days.D, Sat = D.program.days.E;
    if (Fri && Fri.name === 'Верх: грудь, спина, дельты') for (const x of Fri.items) {
      if (x.ex === 'cable_lat_raise' || x.ex === 'lat_raise') {
        x.sets = 2; x.lo = 12; x.hi = x.ex === 'cable_lat_raise' ? 20 : 15;
        x.rest = 120; x.firstKg = x.ex === 'cable_lat_raise' ? 7 : 5;
        delete x.ss;
      }
    }
    if (Sat && Sat.name === 'Ноги' && Sat.items.some(x => x.ex === 'machine_squat')) {
      Sat.items = Sat.items.filter(x => !['hyper', 'smith_rdl', 'rdl', 'leg_press', 'leg_curl', 'leg_ext'].includes(x.ex));
      const squat = Sat.items.find(x => x.ex === 'machine_squat');
      squat.sets = 2; squat.lo = 8; squat.hi = 12; squat.noUp = true;
      const i = Sat.items.indexOf(squat);
      Sat.items.splice(i + 1, 0, { ex: 'rdl', sets: 2, lo: 8, hi: 12, rest: restOf('rdl'), noUp: true });
      for (const x of Sat.items) if (x.ex === 'calf') { x.sets = 3; x.lo = 12; x.hi = 15; x.noUp = true; }
    }
  }
  // v25 → v26: убрать только прежний пятничный ориентир 7 кг на старом кроссовере.
  // Уже начатую тренировку и журнал не меняем; индивидуальный иной firstKg сохраняем.
  if (D.program.v < 26) {
    const Fri = D.program.days.D;
    if (Fri && Fri.name === 'Верх: грудь, спина, дельты') for (const x of Fri.items)
      if (x.ex === 'cable_lat_raise' && x.firstKg === 7) delete x.firstKg;
  }
  // v26 → v27: только будущие авторские Пн/Чт: блоковый пресс заменяем
  // тренажёром с блинами. Текущую тренировку и историю не меняем.
  if (D.program.v < 27) for (const [id, name] of [['A', 'Грудь, трицепс, пресс'], ['C', 'Плечи и руки']]) {
    const day = D.program.days[id];
    if (!day || day.name !== name) continue;
    const i = day.items.findIndex((x, index) => x.ex === 'cable_crunch' && x.ss && day.items[index - 1]?.ex === 'pushdown');
    if (i >= 0) { day.items[i].ex = 'crunch_m'; delete day.items[i].step; delete day.items[i].firstKg; }
  }
  if (D.program.v !== PROGRAM_V) { D.program.v = PROGRAM_V; await dbPut('kv', { id: 'program', val: D.program }); }
  D.active = get('active') || null;
  D.insights = get('insights') || { weekly: [], plateaus: [] };
  D.hlog = get('hlog') || {};
  D.noteRecords = normalizeNoteRecords(get('noteRecords'));
  // 22.0: тренировка 30.10 — приседания, записанные как гоблет-присед, на самом деле были в рычажном тренажёре
  // 32.0: жим плеч 05.11 делался в рычажном тренажёре с блинами, вес вписан на одну сторону (раньше писался как «общий»). Октябрьские записи не трогаем
  if (!D.settings.fix32) {
    const w = (await dbAll('workouts')).find(x => x.date === '2026-11-05' && x.day === 'C'), it = w && w.items.find(i => i.ex === 'sh_press');
    if (it && it.sets.some(s => s.wm === 'total')) { for (const s of it.sets) if (s.wm === 'total') s.wm = 'each'; await dbPut('workouts', w); }
    D.settings.fix32 = 1; await dbPut('kv', { id: 'settings', val: D.settings });
  }
  if (!D.settings.fix22) {
    const w = (await dbAll('workouts')).find(x => x.id === 'mvubts3oe8yw'), g = w && w.items.find(i => i.ex === 'goblet');
    if (g) { g.ex = 'machine_squat'; await dbPut('workouts', w); }
    D.settings.fix22 = 1; await dbPut('kv', { id: 'settings', val: D.settings });
  }
  if (!D.settings.fix49) {
    const w = (await dbAll('workouts')).find(x => x.id === 'mxcnuh5jhglp');
    if (fixInclineWorkout(w)) {
      await dbPut('workouts', w);
      D.settings.fix49 = 1; await dbPut('kv', { id: 'settings', val: D.settings });
    }
  }
  if (!D.settings.fixChestPressDec11) {
    const w = (await dbAll('workouts')).find(x => x.id === 'mxicilga33p3');
    if (fixChestPressWorkout(w)) {
      await dbPut('workouts', w);
      D.settings.fixChestPressDec11 = 1;
      await dbPut('kv', { id: 'settings', val: D.settings });
    }
  }
  if (!D.settings.fixPlateCrunchDec21) {
    const w = (await dbAll('workouts')).find(x => x.id === 'mxwlctxlpxhi');
    if (fixPlateCrunchWorkout(w)) {
      await dbPut('workouts', w);
      D.settings.fixPlateCrunchDec21 = 1;
      await dbPut('kv', { id: 'settings', val: D.settings });
    }
  }
  if (!D.settings.fixInclDbDec28) {
    const w = (await dbAll('workouts')).find(x => x.id === 'my6m32mghu54');
    if (fixInclineDumbbellDec28(w)) {
      await dbPut('workouts', w);
      D.settings.fixInclDbDec28 = 1;
      await dbPut('kv', { id: 'settings', val: D.settings });
    }
  }
  D.workouts = (await dbAll('workouts')).sort((a, b) => a.date < b.date ? -1 : 1);
  D.walks = (await dbAll('walks')).sort((a, b) => a.date < b.date ? -1 : 1);
  D.body = (await dbAll('body')).sort((a, b) => a.date < b.date ? -1 : 1);
  // Legacy notes copied additively to a separate history without touching workout rows.
  const existing=new Set(D.noteRecords.map(n=>n.id)), migrated=[];
  for(const w of [...D.workouts,...(D.active?[D.active]:[])])for(let i=0;i<(w.items||[]).length;i++){
    const it=w.items[i];if(!Object.prototype.hasOwnProperty.call(EX,it.ex))continue;
    const add=(text,j)=>{if(typeof text!=='string'||!text.trim())return;const a=noteAnchor(w,i,j);if(!a||existing.has(a.id))return;
      const {itemRef,setRef,...n}=a;existing.add(n.id);migrated.push({...n,text,updated:w.end||w.start||0})};
    add(it.note,null);(it.sets||[]).forEach((set,j)=>add(set.note,j));
  }
  if(migrated.length){D.noteRecords=normalizeNoteRecords([...D.noteRecords,...migrated]);await dbPut('kv',{id:'noteRecords',val:D.noteRecords})}
}
const saveKV = id => dbPut('kv', { id, val: D[id] });

// ───── Бэкап ─────
const blobToData = b => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
async function dbExport() {
  const body = [];
  for (const b of D.body) body.push(Object.assign({}, b, { photo: b.photo ? await blobToData(b.photo) : null }));
  return { app: 'trener', v: 1, at: new Date().toISOString(), exportedAt: new Date().toISOString(), apkVersion: typeof APP_VERSION === 'string' ? APP_VERSION : null,
    settings: D.settings, program: D.program, active: D.active, insights: D.insights,
    workouts: D.workouts, walks: D.walks, body, hlog: D.hlog, noteRecords: normalizeNoteRecords(D.noteRecords) };
}
async function dbImport(o) {
  if (!o || o.app !== 'trener') throw new Error('Это не файл бэкапа «Тренера»');
  for (const s of STORES) await dbClear(s);
  for (const k of ['settings', 'program', 'active', 'insights', 'hlog', 'noteRecords']) if (o[k]) await dbPut('kv', { id: k, val: o[k] });
  for (const w of o.workouts || []) await dbPut('workouts', w);
  for (const w of o.walks || []) await dbPut('walks', w);
  for (const b of o.body || []) {
    const photo = b.photo ? await (await fetch(b.photo)).blob() : null;
    await dbPut('body', Object.assign({}, b, { photo }));
  }
  await dbLoad();
}

// ───── Заметки 64.0 ─────
// Старые note в упражнениях/подходах читаются без переписывания журнала.
// Отдельный KV-слой содержит новые тексты и правки старых (включая пустую правку).
// В полной резервной копии сохраняются; локальная диагностика сюда не входит.
const NOTE_MAX = 1000;
const noteRef = () => typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() :
  Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2);
const noteDate = () => {const a=new Date();return a.getFullYear()+'-'+String(a.getMonth()+1).padStart(2,'0')+'-'+String(a.getDate()).padStart(2,'0')};
function normalizeNoteRecords(rows) {
  const out = new Map();
  for (const x of Array.isArray(rows) ? rows : []) {
    if (!x || typeof x.id!=='string' || !x.id || x.id.length>500 || !Object.prototype.hasOwnProperty.call(EX,x.ex) ||
        !['exercise','set'].includes(x.scope) || !/^\d{4}-\d{2}-\d{2}$/.test(x.date||'') || typeof x.text!=='string') continue;
    const n = {id:x.id, ex:x.ex, scope:x.scope, date:x.date, text:x.text.slice(0,NOTE_MAX),
      updated:Number.isFinite(x.updated)?x.updated:0};
    if(x.scope==='set'&&Number.isInteger(x.ordinal)&&x.ordinal>0) n.ordinal=x.ordinal;
    out.set(x.id,n);
  }
  return [...out.values()];
}
function noteItemRef(w,i) {return w.items[i].noteRef || 'legacy-i'+i}
function noteSetRef(w,i,j) {
  const it=w.items[i], s=it.sets[j];
  return s ? (s.noteRef || 'legacy-s'+j+'-'+(s.t||0)) : (it.pendingNoteRef || 'next-'+(j?noteSetRef(w,i,j-1):'first'));
}
function noteAnchor(w,i,j, pendingRef) {
  const it=w?.items?.[i]; if(!it||typeof w.id!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(w.date||'')||!Object.prototype.hasOwnProperty.call(EX,it.ex)) return null;
  if(j!=null&&(!Number.isInteger(j)||j<0||j>it.sets.length))return null;
  const iRef=noteItemRef(w,i), sRef=j==null?null:(pendingRef || noteSetRef(w,i,j));
  return {id:'w:'+encodeURIComponent(w.id)+':'+encodeURIComponent(iRef)+(sRef==null?'':':s:'+encodeURIComponent(sRef)),
    ex:it.ex,scope:j==null?'exercise':'set',date:w.date,ordinal:j==null?undefined:j+1,itemRef:iRef,setRef:sRef};
}
function stabilizeNoteRefs(w) {
  if(!w?.items)return;
  w.items.forEach((it,i)=>{if(!it.noteRef)it.noteRef=noteItemRef(w,i);
    (it.sets||[]).forEach((s,j)=>{if(!s.noteRef)s.noteRef=noteSetRef(w,i,j)})});
}
function noteHistory(ex) {
  const all=new Map();
  for(const w of [...(D.workouts||[]),...(D.active?[D.active]:[])]) {
    if(!w?.items)continue;
    w.items.forEach((it,i)=>{
      if(it.ex!==ex)return;
      const put=(text,j)=>{if(typeof text==='string'&&text.trim()) {
        const n=noteAnchor(w,i,j);if(n) {const {itemRef,setRef,...r}=n;all.set(r.id,{...r,text,updated:w.end||w.start||0})}
      }};
      put(it.note,null);(it.sets||[]).forEach((s,j)=>put(s.note,j));
    });
  }
  for(const n of normalizeNoteRecords(D.noteRecords))if(n.ex===ex)all.set(n.id,n);
  return [...all.values()].filter(n=>n.text.trim()).sort((a,b)=>b.date.localeCompare(a.date)||b.updated-a.updated||a.id.localeCompare(b.id));
}
function noteText(id,ex) {
  const saved=normalizeNoteRecords(D.noteRecords).find(n=>n.id===id);
  if(saved)return saved.text;
  return noteHistory(ex).find(n=>n.id===id)?.text||'';
}
function hasSavedNote(id,ex) {return !!noteText(id,ex).trim()}
// Только после завершения IDB-транзакции сообщаем «Сохранено». При отказе не меняем D.
function putNotesTransaction(rows) {
  return new Promise((resolve,reject)=>{
    try {
      const t=idb.transaction('kv','readwrite'), st=t.objectStore('kv');
      t.oncomplete=()=>resolve();t.onabort=t.onerror=()=>reject(new Error('Не удалось записать заметку'));
      st.put({id:'noteRecords',val:rows});
    }catch(e){reject(e)}
  });
}
let noteSaveInFlight=false;
async function persistNote(target, text) {
  if(noteSaveInFlight)throw new Error('Сохранение уже идёт');
  if(!target||typeof target.id!=='string'||typeof text!=='string'||text.length>NOTE_MAX)throw new Error('Проверь заметку');
  noteSaveInFlight=true;
  try {
    const n={id:target.id,ex:target.ex,scope:target.scope,date:target.date,text:text.trim(),updated:Date.now(),...(target.ordinal?{ordinal:target.ordinal}:{})};
    const rows=normalizeNoteRecords([...normalizeNoteRecords(D.noteRecords).filter(x=>x.id!==n.id),n]);
    if(!rows.some(x=>x.id===n.id))throw new Error('Некорректная заметка');
    // Проверяем стабильную привязку к текущему снимку; запись не заменяет сам снимок.
    const active = D.active; let item=null, set=null, pending=false;
    if(target.workoutId!=null&&active?.id===target.workoutId) {
      item=active.items[target.itemIndex];
      if(!item||item.ex!==target.ex)throw new Error('Упражнение изменилось, открой заново');
      if(target.scope==='set') {
        set=item.sets[target.setIndex];pending=target.setIndex===item.sets.length;
        if(!set&&!pending)throw new Error('Подход изменился');
      }
      const anchor=noteAnchor(active,target.itemIndex,target.scope==='set'?target.setIndex:null);
      if(!anchor||anchor.id!==target.id)throw new Error('Подход изменился, открой заново');
    }
    await putNotesTransaction(rows);
    D.noteRecords=rows;
    return n;
  }finally{noteSaveInFlight=false}
}

// ───── Локальная диагностика: счётчики whitelist за 30 местных календарных дней ─────
// Только localStorage, никаких текстовых аргументов, сетевых вызовов или бэкапов.
const DIAG_KEY='trener_v64_usage_local_v1', DIAG_LABELS=Object.freeze({
  week:'План недели', technique:'Техника', note:'Сохранение заметок', rest:'Таймер отдыха',
  set:'Запись подхода', start:'Начало тренировки', finish:'Завершение тренировки', layout:'Смена интерфейса',
  error:'Ошибки приложения'
});
function diagWindow(now = new Date()) {
  const list=[];for(let i=29;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()-i);
    list.push(d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'))}
  return list;
}
function diagRead(now=new Date()) {
  let raw={};try{raw=JSON.parse(localStorage.getItem(DIAG_KEY)||'{}')||{}}catch(e){return {enabled:false,days:{},unavailable:true}}
  const days={};for(const d of diagWindow(now)) {
    const bucket=raw.days?.[d];if(!bucket||typeof bucket!=='object')continue;
    const clean={};for(const k of Object.keys(DIAG_LABELS))if(Number.isSafeInteger(bucket[k])&&bucket[k]>0)clean[k]=Math.min(1000000,bucket[k]);
    if(Object.keys(clean).length)days[d]=clean;
  }
  const out={enabled:raw.enabled!==false,days};
  // Удаляем просроченные/неизвестные поля из хранилища, сохраняя паузу.
  try{if(JSON.stringify(raw)!==JSON.stringify(out))localStorage.setItem(DIAG_KEY,JSON.stringify(out))}catch(e){out.unavailable=true;out.enabled=false}
  return out;
}
function diagWrite(o) {try{localStorage.setItem(DIAG_KEY,JSON.stringify({enabled:!!o.enabled,days:o.days||{}}));return true}catch(e){return false}}
function diagHit(action) {
  if(!Object.prototype.hasOwnProperty.call(DIAG_LABELS,action))return;
  const now=new Date(),o=diagRead(now);if(!o.enabled||o.unavailable)return;
  const day=diagWindow(now).at(-1),b=o.days[day]||{};b[action]=Math.min(1000000,(b[action]||0)+1);o.days[day]=b;diagWrite(o);
}
function diagSnapshot() {
  const o=diagRead(), counts={};for(const k of Object.keys(DIAG_LABELS))counts[k]=Object.values(o.days).reduce((n,b)=>n+(b[k]||0),0);
  return {schema:1,periodDays:30,enabled:o.enabled,counts};
}
