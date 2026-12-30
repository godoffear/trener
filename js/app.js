// Тренер — экраны и навигация. Ванильный JS без зависимостей.
// Отрисовка: функции v*() возвращают HTML-строку, клики ловит один обработчик по data-a.
const APP_VERSION = '64.0';
const UPDATE_REPO = 'godoffear/trener';

// ───── Даты ─────
const pad = n => String(n).padStart(2, '0');
const dk = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const pk = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monday = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return addDays(x, -((x.getDay() + 6) % 7)); };
const WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const WD_FULL = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const fmtDate = d => `${WD[d.getDay()]}, ${d.getDate()} ${MON[d.getMonth()]}`;

// ───── Числа ─────
const fmt = x => String(Math.round(x * 100) / 100).replace('.', ',');
const num = s => { const x = parseFloat(String(s).replace(',', '.')); return isFinite(x) ? x : null; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ───── Иконки ─────
const I = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  prog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19h16M6 15l4-5 4 3 5-7"/></svg>',
  ach: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>',
};

// ───── План ─────
// Разовые переносы по датам: порядок A–E сохраняется, обычная неделя не меняется.
const ONE_WEEK_PLAN = {
  '2026-12-14': 'rest', '2026-12-15': 'A', '2026-12-16': 'B', '2026-12-17': 'C', '2026-12-18': 'D', '2026-12-19': 'E', '2026-12-20': 'rest',
  // Новогодняя неделя: C в среду, D в четверг, E в субботу. 1 и 3 января — отдых.
  '2026-12-30': 'C', '2026-12-31': 'D', '2027-01-01': 'rest', '2027-01-02': 'E', '2027-01-03': 'rest',
};
const planOf = d => ONE_WEEK_PLAN[dk(d)] || D.program.week[d.getDay()] || 'rest';
const isTrain = p => !!D.program.days[p];

// Подходы упражнения по всем завершённым тренировкам: [{date, it:{ex,sets,…}}], новые в конце.
function exHistory(ex) {
  const out = [];
  for (const w of D.workouts) if (w.done) for (const it of w.items) if (it.ex === ex && !it.extra && it.sets && it.sets.some(s => !s.warm)) out.push({ date: w.date, it, light: w.light, deload: !!w.deload });
  return out;
}
// Новый зал с 18.12: старые записи доступны в журнале, но не калибруют
// новый кроссовер или рычажный тренажёр для скручиваний; их шкалы не взаимозаменяемы.
const workingHistory = ex => exHistory(ex).filter(h => (EX[ex].stack !== 'cross' && ex !== 'crunch_m') || h.date >= '2026-12-18');
// Список доступных весов для упражнения (гантели — только когда вес считается на одну гантель)
const stackOf = ex => { const e = EX[ex]; return e.stack && !(e.equip === 'dumbbell' && modeOf(ex) !== 'each') ? STACKS[e.stack] : null; };
// Подсказка по весу на сегодня — js/progression.js (двойная прогрессия по повторам)
function progOf(ex, item, light) {
  const e = EX[ex]; if (e.type !== 'w' && e.type !== 'assist') return { kind: 'none' };
  const sessions = workingHistory(ex)
    .map(h => ({ h, sets: workSets(h.it).filter(s => setMode(s, ex) === modeOf(ex)) }))
    .filter(({ h, sets }) => !h.deload && sets.length)
    .map(({ h, sets }) => {
      const rated = sets.filter(x => x.feel);
      return { sets, disc: h.it.disc || [], light: !!h.light,
        hard: rated.length >= 2 && rated.filter(x => x.feel === 3).length * 2 >= rated.length,
        easy: rated.length >= 2 && rated.every(x => x.feel === 1) };
    });
  const step = plateStep(ex) ?? (item.step != null ? item.step : e.step), stack = stackOf(ex);
  const r = Progression.suggest({ assist: e.type === 'assist', sessions, lo: item.lo, hi: item.hi, step, planSets: item.sets, light: !!light, stack, maxJumpRatio: e.stack === 'cross' || plateStep(ex) != null ? 1.4 : Infinity });
  if (plateStep(ex) != null && r.kg != null) r.kg = plateKg(r.kg, ex);
  // Разгрузочная неделя: вес −15 % от рабочего (в гравитроне помощь та же), история разгрузок в прогрессию не идёт
  if (item.dl && r.kind !== 'start' && r.kind !== 'none' && r.kg != null) {
    const cb = item.dl === 'cb';
    if (e.type === 'assist') return { kind: 'dl', kg: r.kg, from: r.kg, goal: item.hi, same: true, cb };
    const base = r.kind === 'up' ? r.from : r.kg;
    const kg = deloadKg(base, step, stack, cb ? COMEBACK_KG : DELOAD_KG);
    return { kind: 'dl', kg: plateKg(kg, ex), from: base, goal: item.hi, cb };
  }
  // Пятничный ориентир на гантелях действует до первой тренировки по новому плану;
  // старые 7,5 кг не должны автоматически заменить согласованные 5 кг.
  if (item.firstKg != null && !light && !item.dl && !exHistory(ex).some(h => h.it.plan?.firstKg === item.firstKg))
    return { kind: 'initial', kg: plateKg(item.firstKg, ex) };
  if (item.noUp && r.kind === 'up') return { kind: 'same', kg: plateKg(r.from, ex), goal: item.hi, held: 'plan' };
  return r;
}
// Короткая подпись веса и подсказка для экрана тренировки
function progText(r, e) {
  const unit = e.type === 'assist' ? 'помощь ' : '', kg = v => unit + fmt(v) + ' кг';
  if (r.kind === 'initial') return { w: kg(r.kg), hint: 'Стартовый ориентир: оцени чистоту повторов и оставь 2–3 в запасе' };
  if (r.kind === 'up') return { w: '↑ ' + kg(r.kg), hint: `${e.type === 'assist' ? 'Пора снизить помощь' : 'Пора прибавить'}: в прошлый раз ${fmt(r.from)} кг × ${r.reps}+ во всех подходах` };
  if (r.kind === 'dl') return { w: kg(r.kg), hint: r.cb
    ? (r.same ? 'После перерыва: помощь та же, подходов меньше' : `После перерыва: ${fmt(r.kg)} кг (−10 % от рабочих ${fmt(r.from)} кг), без отказа`)
    : (r.same ? 'Разгрузка: помощь та же, подходов меньше, без отказа' : `Разгрузка: ${fmt(r.kg)} кг (−15 % от рабочих ${fmt(r.from)} кг), без отказа — оставь 2–3 повтора в запасе`) };
  if (r.kind === 'down') return { w: kg(r.kg), hint: `Повторов не хватило при ${fmt(r.from)} кг — ${e.type === 'assist' ? 'добавь помощи' : 'сбавь вес'}` };
  if (r.kind === 'same') return { w: kg(r.kg), hint: r.held === 'jump' ? 'Следующая плита слишком тяжёлая для автоматической прибавки. Подбирай вручную, сохраняя технику.' : (r.held === 'disc' ? 'Без прибавки: был дискомфорт. ' : r.held === 'light' ? 'Без прибавки: облегчённый день. ' : r.held === 'hard' ? 'Без прибавки: подходы были тяжёлыми. ' : r.held === 'plan' ? 'Без плановой прибавки веса на ноги. ' : '') + `Цель: ${r.goal} повт. в каждом подходе` };
  return { w: '', hint: '' };
}
// Помощь в гравитроне на прошлой тренировке — по самому тяжёлому подходу (все подходы должны быть с этой помощью или меньше)
function curAssist() {
  const h = exHistory('gravitron'); if (!h.length) return null;
  const ks = workSets(h[h.length - 1].it).map(s => s.kg).filter(x => x != null);
  return ks.length ? Math.max(...ks) : null;
}
// Пора добавлять негативы: во всех подходах прошлого раза помощь меньше 30% веса тела
function negReady() {
  const a = curAssist(), bw = D.settings.weight;
  return a != null && bw && a < bw * 0.3;
}
// Разовая группировка 31.12: используем фактический план и не трогаем его,
// историю или веса. Если Андрей менял состав/суперсеты, не вмешиваемся в его правки.
const ONE_DAY_SUPERSET_DATE = '2026-12-31';
function oneDaySupersets(items) {
  const expected = ['chest_press','incl_press_m','gravitron','lever_row_one','incl_fly',
    'cable_lat_raise','lat_raise','rear_fly','chair_lr','db_side_bend'];
  if (items.length !== expected.length || expected.some((ex, i) =>
    items[i].ex !== ex || !!items[i].ss !== (ex === 'db_side_bend'))) return items;
  const byEx = new Map(items.map(x => [x.ex, x]));
  const pairs = [['chest_press','gravitron'], ['incl_press_m','lever_row_one'],
    ['incl_fly','rear_fly'], ['chair_lr','db_side_bend']];
  if (pairs.some(([a,b]) => byEx.get(a).sets !== byEx.get(b).sets)) return items;
  const pair = (a, b, n) => [
    { ...byEx.get(a), oncePair:n, ss:false },
    { ...byEx.get(b), oncePair:n, ss:true }
  ];
  return [...pair(...pairs[0],1), ...pair(...pairs[1],2), ...pair(...pairs[2],3),
    byEx.get('cable_lat_raise'), byEx.get('lat_raise'), ...pair(...pairs[3],4)];
}
// Упражнения дня с учётом этапа пути к подтягиванию.
function dayItems(dayId, mode, date = new Date()) {
  const day = D.program.days[dayId]; if (!day) return [];
  const neg = negReady();
  const list = day.items.filter(x => x.pull !== 'neg' || neg);
  const items = mode ? list.map(x => ({ ...x, sets: deloadSets(x.sets, mode), dl: mode })) : list;
  // Только 31 декабря: суперсеты в день D; остальные дни и сохранённые планы прежние.
  if (dayId === 'D' && dk(date) === ONE_DAY_SUPERSET_DATE) return oneDaySupersets(items);
  // Только 15 декабря: короткие паузы на перенесённой тренировке A, без изменения шаблона.
  return dayId === 'A' && dk(date) === '2026-12-15'
    ? items.map(x => x.rest === 120 ? { ...x, rest: 90 } : x) : items;
}

// Режим недели: 'dl' — разгрузка (авто каждые 6 недель, можно пропустить или включить), 'cb' — после перерыва, null — обычная
const dlAnchor = () => D.settings.dlAnchor ? pk(D.settings.dlAnchor) : DELOAD_FROM;
function weekMode(d) {
  if (D.settings.cbWeek === dk(monday(d))) return 'cb';
  return deloadStart(d, dlAnchor(), D.settings.dlOff || {}) ? 'dl' : null;
}
const lowCheck = c => { const v = c ? [c.sleep, c.energy, c.sore] : []; return v.length === 3 && v.every(Boolean) && (v.filter(x => x === 1).length >= 2 || v.reduce((a, b) => a + b, 0) <= 5); };
// Плашка режима недели на экране «Сегодня»: спойлер с галочками (без кнопок). Закрыта по умолчанию.
function vWeekMode(sel, now) {
  const mk = dk(monday(sel)), mode = weekMode(sel), cur = dk(monday(now)) === mk, nxt = mk >= dk(monday(now));
  const box = (k, on, t) => `<label class="snd-pips"><input type="checkbox" data-a="${k}" ${on ? 'checked' : ''} ${nxt ? '' : 'disabled'}> ${t}</label>`;
  const wrap = (title, tag, txt, boxes) => `<details class="card spoil" data-k="wk-mode"${spoilOpen('wk-mode')} style="border-color:var(--acc)"><summary><span>${title}</span>${tag ? `<span class="tag acc">${tag}</span>` : ''}</summary>
    ${txt ? `<p class="muted small" style="margin:0 0 6px">${txt}</p>` : ''}${boxes}</details>`;
  if (mode === 'dl') return wrap('Разгрузочная неделя', 'вкл', `Подходов меньше, вес на 15 % легче, без отказа — оставляй 2–3 повтора в запасе. Следующая — с ${fmtDate(deloadNext(sel, dlAnchor()))}.`, box('wk-dl', true, 'Разгрузочная неделя включена'));
  if (mode === 'cb') return wrap('Неделя после перерыва', 'вкл', 'Подходов на один меньше, вес на 10 % легче, без отказа. Потом всё вернётся как было.', box('wk-cb', true, 'Неделя после перерыва включена'));
  if (!nxt) return '';
  const done = D.workouts.filter(w => w.done).map(w => w.date).sort(), last = done.length ? pk(done[done.length - 1]) : null;
  const gap = last ? Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - last) / 86400000) : 0;
  const lows = D.workouts.filter(w => w.done && lowCheck(w.check) && (now - pk(w.date)) / 86400000 <= 10).length;
  const recent = [1, 2].some(i => weekMode(addDays(monday(sel), -7 * i)) === 'dl');
  const boxes = box('wk-dl', false, 'Разгрузочная неделя') + box('wk-cb', false, 'Был перерыв (облегчённая неделя)');
  if (cur && gap >= 5) return wrap('Режим недели', gap + ' дн. без тренировок', 'Давно не было тренировок. Если был перерыв (болел, уезжал), включи облегчённую неделю: подходов на один меньше, вес на 10 % легче.', boxes);
  if (cur && lows >= 2 && !recent && D.settings.dlAdv !== mk) return wrap('Режим недели', 'рекомендую разгрузку', 'За последние дни ты дважды отметил плохое самочувствие — похоже, копится усталость. Лучше сделать эту неделю разгрузочной.', boxes);
  return cur ? wrap('Режим недели', '', '', boxes) : '';
}

function repsLabel(x) {
  const e = EX[x.ex], r = x.lo === x.hi ? x.lo : `${x.lo}–${x.hi}`;
  return `${x.sets}×${r}${e.type === 'time' ? ' с' : ''}`;
}
// Вес справа в строке упражнения. Пусто, если истории нет — подсказка одна на всю карточку.
function workLabel(x) { const r = progOf(x.ex, x); return r.kind === 'none' || r.kind === 'start' ? '' : progText(r, EX[x.ex]).w; }
const needsPick = x => (EX[x.ex].type === 'w' || EX[x.ex].type === 'assist') && progOf(x.ex, x).kind === 'start';
// Как считается вес: 'total' — общий (штанга, блок, стек тренажёра), 'each' — на каждую сторону / одну гантель.
// В подходе запоминается (s.wm), чтобы прошлые записи не менялись, если потом переключить; сравниваются только подходы в одном режиме.
const defMode = ex => EX[ex].defWm || (EX[ex].equip === 'dumbbell' ? 'each' : 'total');
const modeOf = ex => EX[ex].equip === 'barbell' ? 'total' : (D.settings.wmode && D.settings.wmode[ex]) || defMode(ex);
const setMode = (s, ex) => s.wm || defMode(ex);
const sameMode = (h, ex) => { const ws = workSets(h.it); return !ws.length || setMode(ws[0], ex) === modeOf(ex); };
const modeNote = ex => { const e = EX[ex], m = modeOf(ex); if (e.type !== 'w') return '';
  return m === 'each' ? (e.equip === 'dumbbell' ? ' · на гантель' : ' · на каждую сторону') : (e.equip === 'dumbbell' ? ' · обе вместе' : ''); };
const perDb = x => (modeOf(x.ex) !== defMode(x.ex) || (EX[x.ex].equip === 'dumbbell' && workLabel(x))) ? modeNote(x.ex) : '';

// ───── Состояние экрана ─────
let tab = 'today';
const $ = s => document.querySelector(s);

const uxNew = () => D.settings?.uiLayout === 'new';
const THEMES = { lime: ['Лайм', null], gold: ['Золото', { '--bg': '#14120B', '--card': '#221E12', '--card2': '#2C2718', '--line': '#3A3320', '--acc': '#F5C542', '--on-acc': '#14120B' }] };
function applyTheme() {
  const t = THEMES[D.settings.theme] || THEMES.lime, st = document.documentElement.style;
  document.body.classList.toggle('ux-new',uxNew());
  for (const k of ['--bg', '--card', '--card2', '--line', '--acc', '--on-acc']) st.removeProperty(k);
  if (t[1]) for (const k in t[1]) st.setProperty(k, t[1][k]);
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t[1] ? t[1]['--bg'] : '#101214';
}
const spoil = new Set(['a-ex']);
const spoilOpen = k => spoil.has(k) ? ' open' : '';
document.addEventListener('click', ev => { const sm = ev.target.closest && ev.target.closest('details.spoil>summary'); if (!sm) return; const d = sm.parentElement, k = d.dataset.k; if (k) d.open ? spoil.delete(k) : spoil.add(k); });
function render() {
  applyTheme();
  const v = { today: vToday, prog: vProgram, stats: vStats, ach: vAch, more: vMore, workout: vWorkout }[tab];
  $('#app').innerHTML = v();
  if (tab === 'workout') {
    const row = document.querySelector('.wo-dots'), current = row && row.querySelector('[aria-current="step"]');
    if (row && current) row.scrollLeft = Math.max(0, current.offsetLeft - row.offsetLeft - (row.clientWidth - current.offsetWidth) / 2);
  }
  document.body.classList.toggle('in-workout', tab === 'workout');
  keepAwake(); clockLoop();
  $('#tabs').innerHTML = [['today', 'Сегодня'], ['prog', 'Программа'], ['stats', 'Прогресс'], ['ach', 'Награды'], ['more', 'Ещё']]
    .map(([k, t]) => `<button data-a="tab" data-k="${k}" class="${tab === k ? 'on' : ''}">${I[k]}<span class="tab-label-long">${t}</span><span class="tab-label-short">${k==='prog'?'План':t}</span></button>`).join('');
}

// ───── Сегодня ─────
// selDay — выбранный день (ключ ГГГГ-ММ-ДД) или null = сегодня. Полоса недели листается стрелками и свайпом.
let selDay = null;
const doneOn = key => D.workouts.find(w => w.date === key && w.done);
function plannedPairs(items) {
  const out=Array(items.length).fill(null);let n=0;
  for(let i=0;i+1<items.length;i++)if(!items[i].ss&&items[i+1].ss){
    const number=++n;out[i]={number,start:true,other:i+1};out[i+1]={number,start:false,other:i};i++;
  }
  return out;
}
const pairCount = items=>plannedPairs(items).filter(x=>x?.start).length;
const pairClass = p=>p?' once-ss '+(p.start?'once-ss-start':'once-ss-end'):'';
const pairLabel = p=>p?.start?`<span class="once-ss-label">Суперсет ${p.number}</span>`:'';
function setupHTML(e,link=true) {
  if(!e.setup)return '';
  return `<div class="setup-inline"><div><b>${esc(e.setup[0])}</b><span>${esc(e.setup[1])}</span></div>${link?`<button class="setup-link" data-a="tech" data-ex="${esc(e.id)}">Как делать ›</button>`:''}</div>`;
}

function vWeek(sel, now) {
  const m = monday(sel), tk = dk(now), sk = dk(sel);
  let h = '<div class="weekbar"><button class="wnav" data-a="wk" data-v="-7" aria-label="Прошлая неделя">‹</button><button class="wnav" data-a="wk" data-v="7" aria-label="Следующая неделя">›</button></div><div class="week" id="week">';
  for (let i = 0; i < 7; i++) {
    const d = addDays(m, i), key = dk(d), p = planOf(d);
    const dot = doneOn(key) ? 'done' : isTrain(p) ? 'train' : p === 'walk' ? 'walk' : '';
    h += `<button class="wd${key === tk ? ' today' : ''}${key === sk ? ' sel' : ''}" data-a="day" data-k="${key}"><b>${WD[d.getDay()]}</b><span class="num">${d.getDate()}</span><i class="${dot}"></i></button>`;
  }
  const selectedPlan=planOf(sel), stored=doneOn(sk), active=D.active?.date===sk?D.active:null;
  const pairN=pairCount(stored?.items||active?.items||(isTrain(selectedPlan)?dayItems(selectedPlan,weekMode(sel),sel):[]));
  return h + '</div>' + (pairN?`<div class="week-pair-count" aria-label="Запланировано суперсетов: ${pairN}">Суперсеты · ${pairN}</div>`:'');
}

function vToday() {
  const now = new Date(), tk = dk(now);
  if (selDay === tk) selDay = null;
  const sel = selDay ? pk(selDay) : now, key = dk(sel), p = planOf(sel);
  const isToday = key === tk, past = key < tk;
  const dlBan = vWeekMode(sel, now);
  let h = `<div class="top"><h1>${fmtDate(sel)}</h1>${isToday ? '' : '<button class="btn small-btn" data-a="day" data-k="">Сегодня</button>'}</div>` + vWeek(sel, now) + dlBan;
  if (isToday && D.active) {
    const w = D.active, day = D.program.days[w.day], n = w.items.reduce((a, it) => a + workSets(it).length, 0);
    return h + `<div class="card"><div class="card-h"><h2>${esc(day ? day.name : 'Тренировка')}</h2><span class="tag acc">идёт</span></div>
      <p class="muted" style="margin:0 0 14px">Записано подходов: ${n}. Упражнение ${w.cur + 1} из ${w.items.length}.</p>
      <button class="btn main" data-a="resume">Продолжить тренировку</button></div>`;
  }
  const done = doneOn(key);
  if (done) return h + vDone(done);
  if (isTrain(p)) {
    const day = D.program.days[p], mode = weekMode(sel), items = dayItems(p, mode, sel);
    h += `<div class="card"><div class="card-h"><h2>${esc(day.name)}</h2>${past ? '<span class="tag warn">пропущено</span>' : `<span class="tag dur">≈ ${dayMinutes({ items })} мин</span>`}</div>`;
    if (sel.getDay() === 1 && !past) h += isToday && weighedOn(key)
      ? `<p class="weigh-line done">${I.check} Взвесился — ${fmt(D.settings.weight)} кг</p>`
      : `<p class="weigh-line"${isToday ? ' data-a="weighopen"' : ''}>⚖ Понедельник — сначала взвесься${isToday ? ' <b>›</b>' : ', потом тренировка'}</p>`;
    const todayFree = !doneOn(tk) && !D.active;
    const pick = items.filter(needsPick).length, weighted = items.filter(x => EX[x.ex].type === 'w' || EX[x.ex].type === 'assist').length;
    if (pick && !past) h += `<p class="hint">${pick === weighted ? 'Первая тренировка — веса подберёшь по ходу' : 'Где веса нет — подберёшь по ходу'}</p>`;
    if (items.some(x => x.oncePair)) {
      const baseline = day.items.map(x => {
        const actual = items.find(y => y.ex === x.ex);
        return actual?.oncePair === 4 ? { ...x, sets: actual.sets, oncePair:4 } : { ...x, sets:actual?.sets ?? x.sets };
      });
      h += `<p class="muted small once-ss-hint">По подходу каждого, затем отдых. Объём и веса прежние. Без новых пар ≈ ${dayMinutes({items:baseline})} мин при том же расчёте.</p>`;
    }
    else if(pairCount(items))h+='<p class="muted small once-ss-hint">Уже запланированные пары показаны вместе. Обычный отдых и нагрузка прежние.</p>';
    h += '<ul class="exl paired-list">';
    const pairs=plannedPairs(items);
    items.forEach((x,i)=>{
      const pair=pairs[i];
      h += `<li class="tap${pairClass(pair)}" data-a="tech" data-ex="${x.ex}"><div class="n">${pairLabel(pair)}<b>${esc(EX[x.ex].name)}</b><span>${repsLabel(x)}${perDb(x)}${x.oncePair && x.ss ? ' · отдых после пары' : ''}</span></div><div class="w${progOf(x.ex,x).kind==='up'?' up':''}">${workLabel(x)}</div></li>`;
    });
    h += '</ul>';
    h += '</div>';
    if (isToday && items.some(x => x.ex === 'gravitron')) h += vPull();
    if (isToday) h += `<div class="dock"><button class="btn main" data-a="start" data-d="${p}">Начать тренировку</button></div>`;
    else if (past && todayFree) h += `<div class="dock"><button class="btn" data-a="start" data-d="${p}">Сделать сегодня</button></div>`;
  } else {
    const next = nextTraining(sel);
    h += `<div class="card"><h2>${p === 'walk' ? 'Бег' : 'Отдых'}</h2>
      <p class="muted" style="margin:6px 0 0">${p === 'walk' ? 'Лёгкий бег или быстрая ходьба — по самочувствию.' : 'Силовой нет.'}</p>
      ${p === 'walk' ? walkHTML(key, isToday) : ''}
      ${next ? `<p class="note">Дальше — ${WD_FULL[next.d.getDay()]}: ${esc(next.day.name.toLowerCase())}.</p>` : ''}</div>`;
  }
  return h;
}
function nextTraining(from) {
  for (let i = 1; i <= 7; i++) { const d = addDays(from, i), p = planOf(d); if (isTrain(p)) return { d, day: D.program.days[p] }; }
  return null;
}

// Фраза дня: номер тренировочного дня от QUOTE_FROM → без повторов, пока не кончится список
const QUOTE_FROM = new Date(2026, 9, 5);
function quoteFor(d) {
  let n = 0; const x = new Date(QUOTE_FROM);
  if (d >= x) for (; dk(x) < dk(d); x.setDate(x.getDate() + 1)) { if (isTrain(planOf(x))) n++; }
  else for (; dk(x) > dk(d); x.setDate(x.getDate() - 1)) { if (isTrain(planOf(x))) n--; }
  return QUOTES[((n % QUOTES.length) + QUOTES.length) % QUOTES.length];
}

// ───── Взвешивание по понедельникам ─────
function maybeWeigh() {
  const now = new Date(), key = dk(now);
  if (now.getDay() !== 1 || D.settings.weight == null || sheetOpen || tab === 'workout') return;
  if (D.settings.weighSkip === key || weighedOn(key) || doneOn(key)) return;
  sheetWeigh();
}
const weighedOn = key => D.settings.weighed === key;
function sheetWeigh() {
  openSheet(`<h2>Понедельник — сначала взвесься</h2>
    <p class="muted" style="margin:0 0 14px">Встань на весы до тренировки. Вес запишу сюда — для пути к подтягиванию.</p>
    <div class="field"><input class="inp" id="wg" inputmode="decimal" placeholder="${fmt(D.settings.weight)} кг"></div>
    <button class="btn main" data-a="weigh">Записать</button>
    <button class="btn ghost" style="margin-top:8px" data-a="weighskip">Сегодня без весов</button>`);
}

// Сделанная тренировка: что и как, рекорды — звёздочкой
function vDone(w) {
  const day = D.program.days[w.day], recs = new Set((w.records || []).map(r => r.ex));
  const min = w.end && w.start ? Math.round((w.end - w.start - (w.paused || 0)) / 60000) : null, ton = tonnage(w);
  let h = `<div class="card"><div class="card-h"><div><h2>${esc(day ? day.name : 'Тренировка')}</h2>
    <div class="muted small">${[min ? min + ' мин' : '', ton ? ton.toLocaleString('ru-RU') + ' кг' : '', w.deload ? (w.deload === 'cb' ? 'после перерыва' : 'разгрузка') : '', w.light ? 'облегчённо' : ''].filter(Boolean).join(' · ')}</div></div>
    <span class="tag acc">сделано</span></div><ul class="exl">`;
  const pairs=plannedPairs(w.items);
  for (let i=0;i<w.items.length;i++) {
    const it=w.items[i],e=EX[it.ex],sets=workSets(it); if(!sets.length)continue;
    const anchor=noteAnchor(w,i,null), text=anchor?noteText(anchor.id,it.ex):it.note;
    h += `<li class="tap${pairClass(pairs[i])}" data-a="tech" data-ex="${it.ex}"><div class="n">${pairLabel(pairs[i])}<b>${esc(e.name)}</b><span>${sets.map(s=>setText(e,s)).join(', ')}</span>
      ${text?`<span class="wo-note">${esc(text)}</span>`:''}</div>${recs.has(it.ex)?'<div class="w acc">★</div>':''}</li>`;
  }
  return h + `</ul><div class="row2"><button class="btn" data-a="summary" data-id="${w.id}">Итог</button><button class="btn ghost danger" data-a="wdel" data-id="${w.id}">Удалить</button></div></div>`;
}

// Путь к первому подтягиванию: помощь в гравитроне → негативы (помощь < 30% веса) → чистое подтягивание
function vPull() {
  const bw = D.settings.weight, h = exHistory('gravitron');
  const step = (D.program.days.B && (D.program.days.B.items.find(x => x.ex === 'gravitron') || {}).step) || EX.gravitron.step;
  const best = it => { const s = workSets(it).filter(x => x.reps >= 6).map(x => x.kg); return s.length ? Math.min(...s) : null; };
  const hist = h.map(x => best(x.it)).filter(x => x != null);
  let body;
  if (!hist.length || !bw) body = '<p class="muted" style="margin:0">Сегодня подбери помощь, с которой сделаешь 6–10 повторов. С неё начнётся путь.</p>';
  else {
    const first = hist[0], cur = hist[hist.length - 1], target = bw * 0.3;
    const stage = cur <= 0 ? 3 : cur < target ? 2 : 1;
    const left = stage === 1 ? Math.ceil((cur - target) / step + 0.0001) : Math.ceil(cur / step);
    const pct = first > 0 ? Math.round((first - cur) / first * 100) : 100;
    body = `<div><span class="num big">${fmt(cur)}</span> <span class="muted">кг помощи</span></div>
      <div class="bar"><i style="width:${Math.max(4, pct)}%"></i></div>
      <p class="muted small" style="margin:0">${stage === 1 ? `Этап 1 из 3: снижаешь помощь в гравитроне. До негативов — помощь меньше ${fmt(Math.round(target * 10) / 10)} кг, ≈ ${left} ${left === 1 ? 'шаг' : left < 5 ? 'шага' : 'шагов'} по ${fmt(step)} кг.`
        : stage === 2 ? `Этап 2 из 3: + негативы в гравитроне (вниз 4–5 с). До подтягивания без помощи ≈ ${left} ${left === 1 ? 'шаг' : left < 5 ? 'шага' : 'шагов'} по ${fmt(step)} кг.`
        : 'Этап 3: подтягиваешься сам — на рукоятях гравитрона без платформы! 🎉'}</p>`;
  }
  return `<div class="card"><div class="card-h"><h2>Путь к подтягиванию</h2></div>${body}</div>`;
}

// ───── Программа ─────
// По умолчанию только просмотр; правка включается кнопкой «Изменить», чтобы не задеть в зале.
let progEdit = false;
function vProgram() {
  const P = D.program, todayId = planOf(new Date());
  let h = `<div class="top"><h1>Программа</h1><button class="btn small-btn${progEdit ? ' on' : ''}" data-a="progedit">${progEdit ? 'Готово' : 'Изменить'}</button></div>`;
  for (const id of Object.keys(P.days)) {
    const day = P.days[id], min = dayMinutes(day), k = 'day-' + id;
    if (!spoil.has(k) && !spoil.has('seen-' + id) && (id === todayId || progEdit)) { spoil.add(k); }
    spoil.add('seen-' + id);
    const when = [1, 2, 3, 4, 5, 6, 0].filter(i => P.week[i] === id).map(i => WD[i]).join(', ') || 'не стоит в неделе';
    h += `<details class="card spoil day" data-k="${k}"${spoilOpen(k)}><summary><span class="dbadge${id === todayId ? ' now' : ''}">${when.split(',')[0].slice(0, 2)}</span>
      <div class="sum-t"><b>${esc(day.name)}</b><span class="muted small">${day.items.length} упр. · <span class="${min > MAX_MIN ? 'warn-t' : ''}">≈ ${min} мин</span>${when.includes(',') ? ' · ' + when : ''}</span></div></summary>`;
    if (min > MAX_MIN) h += `<div class="warnbox">Выходит больше ${MAX_MIN} минут — убери подход или упражнение.</div>`;
    h += '<ul class="exl paired-list">';
    const pairs=plannedPairs(day.items);
    day.items.forEach((x, i) => {
      const act = progEdit ? `data-a="edit" data-d="${id}" data-i="${i}"` : `data-a="tech" data-ex="${x.ex}"`;
      h += `<li class="tap${pairClass(pairs[i])}" ${act}><div class="n">${pairLabel(pairs[i])}<b>${esc(EX[x.ex].name)}</b><span>${repsLabel(x)}${x.pull === 'neg' ? ' · появятся, когда помощь < 30% веса' : ''}${x.ss ? ' · суперсет, в паузах предыдущего' : ''}</span></div>${progEdit ? '<div class="w muted">›</div>' : ''}</li>`;
    });
    h += '</ul>';
    if (progEdit) h += `<button class="btn ghost" data-a="add" data-d="${id}">+ Упражнение</button>`;
    h += '</details>';
  }
  return h;
}

function sheetEdit(dayId, i) {
  const x = D.program.days[dayId].items[i], e = EX[x.ex];
  const timed = e.type === 'time';
  const rests = [45, 60, 75, 90, 120, 150, 180];
  let h = `<h2>${esc(e.name)}</h2>
    <div class="field"><label>Подходы</label><div class="stepper"><button class="ibtn" data-a="ed-n" data-f="sets" data-v="-1">−</button>
      <input class="inp" id="f-sets" inputmode="numeric" value="${x.sets}"><button class="ibtn" data-a="ed-n" data-f="sets" data-v="1">+</button></div></div>
    <div class="row2"><div class="field"><label>${timed ? 'Секунд от' : 'Повторов от'}</label><input class="inp" id="f-lo" inputmode="numeric" value="${x.lo}"></div>
      <div class="field"><label>до</label><input class="inp" id="f-hi" inputmode="numeric" value="${x.hi}"></div></div>
    <div class="field"><label>Отдых между подходами</label><div class="chips">${rests.map(r => `<button class="chip${x.rest === r ? ' on' : ''}" data-a="ed-rest" data-v="${r}">${r >= 120 ? fmt(r / 60) + ' мин' : r + ' с'}</button>`).join('')}</div></div>`;
  if (e.type === 'w' || e.type === 'assist')
    h += `<div class="field"><label>Шаг ${e.type === 'assist' ? 'снижения помощи' : 'прибавки'}, кг${e.equip === 'dumbbell' ? ' (на гантель)' : ''}</label>
      <input class="inp" id="f-step" inputmode="decimal" value="${fmt(x.step != null ? x.step : e.step)}"></div>`;
  h += `<div class="field"><label>Заменить на</label><div class="chips">${replaceOptions(x.ex).map(id => `<button class="chip" data-a="ed-swap" data-ex="${id}">${esc(EX[id].name)}</button>`).join('')}</div></div>
    <button class="btn main" data-a="ed-save" data-d="${dayId}" data-i="${i}">Сохранить</button>
    <div class="row2" style="margin-top:8px"><button class="btn" data-a="ed-move" data-d="${dayId}" data-i="${i}" data-v="-1">↑ Выше</button>
      <button class="btn" data-a="ed-move" data-d="${dayId}" data-i="${i}" data-v="1">↓ Ниже</button></div>
    <button class="btn ghost danger" style="margin-top:8px" data-a="ed-del" data-d="${dayId}" data-i="${i}">Убрать из дня</button>`;
  edit = { dayId, i, rest: x.rest, ex: x.ex };
  openSheet(h);
}
let edit = null;
// Замены: сначала из справочника упражнения, потом остальные той же группы.
function replaceOptions(ex) {
  const e = EX[ex], out = e.subs.slice();
  for (const id in EX) if (id !== ex && !out.includes(id) && EX[id].group === e.group && !['hang', 'neg', 'hlr', 'grav_neg'].includes(id)) out.push(id);
  return out;
}

function sheetAdd(dayId) {
  let h = '<h2>Добавить упражнение</h2>';
  for (const g in GROUPS) {
    h += `<div class="sec">${GROUPS[g]}</div><ul class="exl ex-pick">`;
    for (const id in EX) if (EX[id].group === g && !['hang', 'neg', 'hlr'].includes(id))
      h += `<li data-a="add-ex" data-d="${dayId}" data-ex="${id}"><div class="n"><b>${esc(EX[id].name)}</b><span>${esc(EX[id].muscles)}</span></div><div class="w muted">+</div></li>`;
    h += '</ul>';
  }
  openSheet(h);
}

// ───── Техника упражнения ─────
// Фото старт/финиш на всю ширину, целиком, без обрезки — везде под спойлером «Фото»
// withMap — схема мышц внутри спойлера (экран тренировки); в «Технике» и при замене схема видна сразу под спойлером
const keyHTML = e => e.key ? `<ul class="keys">${e.key.map(k => `<li>${esc(k)}</li>`).join('')}</ul>` : '';
function photosHTML(e, withMap) {
  const mus = musclesHTML(e);
  return (e.visualPending ? `<div class="note">Анимация пока скрыта: ${esc(e.visualReason || 'соответствие не подтверждено.')} Ориентируйся на текст техники.</div>` : Number.isInteger(e.visualStill)?`<details class="fold photos"><summary>Положение тела</summary><img class="exercise-still" src="img/ex/${e.img}/${e.visualStill}.webp" alt="${esc(e.visualStillLabel||'Положение тела')}"><p class="note">Статичное положение, а не движение.</p></details>`:`<details class="fold photos"><summary>Анимация упражнения</summary><div class="anim" title="Нажми, чтобы остановить"><img src="img/ex/${e.img}/0.webp" alt="Старт"><img class="b" src="img/ex/${e.img}/1.webp" alt="Финиш"></div><p class="note">Иллюстрация движения; модель оборудования в зале может отличаться.</p>${e.photo ? `<p class="note" style="margin:0 0 8px">${esc(e.photo)}</p>` : ''}</details>`)
    + (mus ? `<details class="fold photos"><summary>Мышцы</summary>${mus}</details>` : '');
}
function sheetTech(id) {
  const e = EX[id]; if(!e)return;
  const subs = e.subs.map(s => `<button class="chip" data-a="tech" data-ex="${s}">${esc(EX[s].name)}</button>`).join('');
  const fold = (t, body) => `<details class="fold"${t==='Техника'&&uxNew()?' open':''}><summary>${t}</summary>${body}</details>`;
  openSheet(`<h2>${esc(e.name)}</h2>
    ${setupHTML(e,false)}
    <button class="btn ghost ux-notes-open" data-a="note-ex" data-ex="${esc(id)}">Заметки и история ›</button>
    ${photosHTML(e)}
    <div class="cue">${keyHTML(e)}<b>${esc(e.cue)}</b><span class="muted small">Темп: ${esc(e.tempo)}</span></div>
    <p class="muted small" style="margin:0 0 6px">${esc(e.muscles)}</p>
    ${fold('Техника', `<ol class="tech">${e.tech.map(t => `<li>${esc(t)}</li>`).join('')}</ol>`)}
    ${fold('Дыхание', `<p>${esc(e.breath)}</p>`)}
    ${fold('Типичные ошибки', `<ul class="err">${e.errors.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`)}
    ${fold('Замены', `<div class="chips">${subs}</div>`)}`);
  diagHit('technique');
}

// ───── Прогресс (этап 4) ─────
let statEx = null;
// Метрика сессии: вес — расчётный максимум на 1 повтор (Эпли), гравитрон — помощь, свой вес — повторы, планка — секунды
function sessionValue(ex, it) {
  const e = EX[ex], ss = (it.sets || []).filter(x => !x.warm); if (!ss.length) return null;
  if (e.type === 'w') return Math.max(...ss.map(x => (x.kg || 0) * (1 + x.reps / 30)));
  if (e.type === 'assist') return Math.min(...ss.map(x => x.kg || 0));
  if (e.type === 'bw') return Math.max(...ss.map(x => x.reps || 0));
  return Math.max(...ss.map(x => x.sec || 0));
}
function chartSVG(pts, unit, lowerBetter) {
  const W = 320, H = 150, L = 34, R = 10, T = 12, B = 22;
  const vs = pts.map(p => p.v), mn = Math.min(...vs), mx = Math.max(...vs), pad = (mx - mn) * 0.15 || 1, lo = mn - pad, hi = mx + pad;
  const x = i => pts.length === 1 ? (L + W - R) / 2 : L + (W - L - R) * i / (pts.length - 1), y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const line = pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
  const best = pts.reduce((m, p, i) => (lowerBetter ? p.v < pts[m].v : p.v > pts[m].v) ? i : m, 0);
  const d = k => { const [, m, dd] = pts[k].date.split('-'); return dd + '.' + m; };
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="График прогресса">
    <line x1="${L}" y1="${T}" x2="${L}" y2="${H - B}" stroke="var(--line)"/><line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" stroke="var(--line)"/>
    <text x="${L - 4}" y="${T + 4}" text-anchor="end" font-size="12" fill="var(--muted)">${fmt(Math.round(hi * 10) / 10)}</text>
    <text x="${L - 4}" y="${H - B}" text-anchor="end" font-size="12" fill="var(--muted)">${fmt(Math.round(lo * 10) / 10)}</text>
    <text x="${L}" y="${H - 6}" font-size="12" fill="var(--muted)">${d(0)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end" font-size="12" fill="var(--muted)">${d(pts.length - 1)}</text>
    <path d="${line}" fill="none" stroke="var(--acc)" stroke-width="2.5" stroke-linejoin="round"/>
    ${pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${i === best ? 5 : 3}" fill="${i === best ? 'var(--acc)' : 'var(--bg)'}" stroke="var(--acc)" stroke-width="2"/>`).join('')}</svg>`;
}
const weekStart = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
function barsSVG(items, fmtv) {   // items: [{l, v, hi}]
  const W = 320, H = 130, L = 6, R = 6, T = 16, B = 20, mx = Math.max(1, ...items.map(i => i.v)), n = items.length, bw = (W - L - R) / n;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img">${items.map((it, i) => { const h = (H - T - B) * it.v / mx, x = L + i * bw;
    return `<rect x="${(x + bw * 0.15).toFixed(1)}" y="${(H - B - h).toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${Math.max(h, it.v ? 2 : 0).toFixed(1)}" rx="3" fill="${it.hi ? 'var(--acc)' : 'var(--card2)'}" stroke="var(--acc)" stroke-width="${it.hi ? 0 : 1}"/>
    ${it.v ? `<text x="${(x + bw / 2).toFixed(1)}" y="${(H - B - h - 4).toFixed(1)}" text-anchor="middle" font-size="12" fill="var(--muted)">${fmtv(it.v)}</text>` : ''}
    <text x="${(x + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="12" fill="var(--muted)">${it.l}</text>`; }).join('')}</svg>`;
}
function hbars(rows) {   // rows: [[name, value, max]]
  return rows.map(([n, v, mx]) => `<div class="hb"><span>${esc(n)}</span><i><u style="width:${mx ? Math.round(100 * v / mx) : 0}%"></u></i><b>${v}</b></div>`).join('');
}
function analyticsHTML() {
  const done = D.workouts.filter(w => w.done).sort((a, b) => a.date < b.date ? -1 : 1); if (!done.length) return '';
  const now = new Date(), ws = weekStart(now), ton = w => tonnage(w);
  const month = dk(now).slice(0, 7), inMonth = done.filter(w => w.date.startsWith(month)).length;
  const totalT = done.reduce((a, w) => a + ton(w), 0);
  // серия недель подряд хотя бы с 1 тренировкой
  const weeks = new Set(done.map(w => dk(weekStart(pk(w.date))))); let streak = 0, c = new Date(ws);
  if (!weeks.has(dk(c))) c = addDays(c, -7);
  while (weeks.has(dk(c))) { streak++; c = addDays(c, -7); }
  let h = `<div class="tiles"><div><b class="num">${done.length}</b><span>тренировок всего</span></div><div><b class="num">${inMonth}</b><span>в этом месяце</span></div><div><b class="num">${streak}</b><span>недель подряд</span></div><div><b class="num">${fmt(Math.round(totalT / 100) / 10)}</b><span>тонн всего</span></div></div>`;
  let ch = '';
  // тоннаж последних тренировок
  const last = done.slice(-10);
  ch += `<details class="card spoil" data-k="a-ton"${spoilOpen('a-ton')}><summary>Тоннаж тренировок, кг</summary>${barsSVG(last.map((w, i) => ({ l: w.date.slice(8) + '.' + w.date.slice(5, 7), v: ton(w), hi: i === last.length - 1 })), v => v >= 1000 ? (Math.round(v / 100) / 10) + 'т' : v)}<p class="muted small" style="margin:6px 0 0">Вес × повторы по всем подходам. Растёт — работаешь больше.</p></details>`;
  // тренировок по неделям (8)
  const wk = []; for (let i = 7; i >= 0; i--) { const s0 = addDays(ws, -7 * i), k = dk(s0); wk.push({ l: k.slice(8) + '.' + k.slice(5, 7), v: done.filter(w => dk(weekStart(pk(w.date))) === k).length, hi: i === 0 }); }
  ch += `<details class="card spoil" data-k="a-wk"${spoilOpen('a-wk')}><summary>Тренировок по неделям</summary>${barsSVG(wk, v => v)}<p class="muted small" style="margin:6px 0 0">Подпись — понедельник недели.</p></details>`;
  // подходов по группам за 4 недели
  const from = dk(addDays(ws, -21)), cnt = {};
  for (const w of done) if (w.date >= from) for (const it of w.items) { const g = EX[it.ex] && EX[it.ex].group; if (g) cnt[g] = (cnt[g] || 0) + workSets(it).length; }
  const rows = Object.keys(GROUPS).map(g => [GROUPS[g], cnt[g] || 0]), mx = Math.max(1, ...rows.map(r => r[1]));
  ch += `<details class="card spoil" data-k="a-grp"${spoilOpen('a-grp')}><summary>Подходов по мышцам, 4 недели</summary>${hbars(rows.map(r => [r[0], r[1], mx]))}<p class="muted small" style="margin:6px 0 0">Помогает заметить перекос: что качаешь меньше всего.</p></details>`;
  // самые частые упражнения
  const freq = {}; for (const w of done) for (const it of w.items) if (!it.extra && workSets(it).length) freq[it.ex] = (freq[it.ex] || 0) + 1;
  h += groupSpoil('a-charts', 'Графики', [feelHTML(), ch]);
  return h;
}
function vStats() {
  const n = D.workouts.filter(w => w.done).length;
  const exs = Object.keys(EX).filter(id => exHistory(id).length);
  let h = `<div class="top"><div><h1>Прогресс</h1><div class="muted">графики, рекорды, путь к подтягиванию</div></div></div>
    ${statsExtraHTML()}${analyticsHTML()}${statsExtra2HTML()}`;
  if (!exs.length) return h + `<div class="card empty"><div class="num">0</div><p class="note">Графики появятся, когда будет что рисовать — после первых тренировок.</p></div>`;
  if (!exs.includes(statEx)) statEx = exs[0];
  const e = EX[statEx], pts = exHistory(statEx).map(x => ({ date: x.date, v: sessionValue(statEx, x.it) })).filter(p => p.v != null);
  const unit = e.type === 'w' ? 'кг (расчётный максимум на 1 повтор)' : e.type === 'assist' ? 'кг помощи (меньше — лучше)' : e.type === 'bw' ? 'повторов (лучший подход)' : 'секунд (лучший подход)';
  const first = pts[0].v, last = pts[pts.length - 1].v, diff = Math.round((last - first) * 10) / 10;
  h += `<details class="card spoil" data-k="a-ex"${spoilOpen('a-ex')}><summary>Прогресс по упражнению</summary><h2 style="margin:6px 0 8px;font-size:16px">${esc(e.name)}</h2>
    <select class="inp" data-a="stat-ex-sel" style="margin-bottom:10px">${exs.map(id => `<option value="${id}"${id === statEx ? ' selected' : ''}>${esc(EX[id].name)}</option>`).join('')}</select>
    ${chartSVG(pts, unit, e.type === 'assist')}
    <p class="muted small" style="margin:8px 0 0">${unit}. Тренировок: ${pts.length}${pts.length > 1 ? ` · с начала ${diff > 0 ? '+' : ''}${fmt(diff)}` : ''}</p></details>`;
  return h;
}

// ───── Ещё ─────
// Всё редкое: вес тела, дни недели, сброс программы, бэкап.
function vMore() {
  const s = D.settings, P = D.program;
  const opts = Object.keys(P.days).map(id => [id, P.days[id].name]).concat([['walk', 'Бег / ходьба'], ['rest', 'Отдых']]);
  return `<div class="top"><h1>Ещё</h1></div>
    <details class="card spoil" data-k="weight"${spoilOpen('weight')}><summary>Вес тела<span class="sum-r">${s.weight != null ? fmt(s.weight) + ' кг' : 'не указан'}</span></summary>
      <p class="muted small" style="margin:0 0 10px">Нужен, чтобы считать, какую часть своего веса ты уже поднимаешь сам в гравитроне. Когда помощь станет меньше 30% веса тела, добавлю негативные подтягивания — это путь к первому подтягиванию.</p>
      <div class="stepper"><input class="inp" id="s-weight" inputmode="decimal" value="${s.weight != null ? fmt(s.weight) : ''}" placeholder="кг">
        <button class="btn" style="width:auto" data-a="savesettings">Сохранить</button></div></details>
    <div class="sec">Приложение</div>
    <details class="card spoil" data-k="sched"${spoilOpen('sched')}><summary>Расписание и программа</summary><ul class="sched">${[1, 2, 3, 4, 5, 6, 0].map(i =>
      `<li><b>${WD[i]}</b><select class="inp" data-a="sched" data-wd="${i}">${opts.map(([v, t]) => `<option value="${v}"${P.week[i] === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></li>`).join('')}</ul><button class="btn ghost danger" data-a="progpick" style="margin-top:10px">Выбрать другую программу</button></details>
    <details class="card spoil" data-k="theme"${spoilOpen('theme')}><summary>Оформление<span class="sum-r">${uxNew()?'Новый':'Классический'}</span></summary>
      <p class="note">Интерфейс — только оформление. Программа, веса и история общие.</p>
      <div class="layout-choice"><button class="chip${!uxNew()?' on':''}" data-a="ux-layout" data-v="classic" aria-pressed="${!uxNew()}">Классический</button><button class="chip${uxNew()?' on':''}" data-a="ux-layout" data-v="new" aria-pressed="${uxNew()}">Новый интерфейс</button></div>
      <p class="note">Цвет</p><div class="chips">${Object.keys(THEMES).map(k => `<button class="chip${(D.settings.theme || 'lime') === k ? ' on' : ''}" data-a="theme" data-v="${k}">${THEMES[k][0]}</button>`).join('')}</div></details>
    ${soundCard()}

    ${diagnosticsCard()}
    <div class="sec">Данные и подключения</div>
    ${moreExtrasHTML()}
    ${UPDATE_REPO ? '<button class="btn" data-a="chkupd" style="margin-top:12px">Проверить обновление</button>' : ''}
    <p class="muted small" style="text-align:center;margin-top:16px">Тренер ${APP_VERSION} · фото упражнений — free-exercise-db (public domain)</p>`;
}

// Звук конца отдыха и таймера планки: 10 на выбор, ▶ — послушать
function soundCard() {
  const cur = soundId(), vol = [1, 2, 3].includes(D.settings.soundVol) ? D.settings.soundVol : 2;
  return `<details class="card spoil" data-k="sound"${spoilOpen('sound')}><summary>Звук отдыха</summary>
    <p class="muted small" style="margin:0 0 10px">Играет, когда закончился отдых между подходами и когда отсчитал таймер планки.</p>
    <div class="chips" style="margin-bottom:10px">${[['Тихо', 1], ['Средне', 2], ['Громко', 3]].map(([t, v]) => `<button class="chip${vol === v ? ' on' : ''}" data-a="snd-vol" data-v="${v}">${t}</button>`).join('')}</div>
    <ul class="snd">${SOUNDS.map(s => `<li class="${s.id === cur ? 'on' : ''}"><button class="snd-pick" data-a="snd-pick" data-id="${s.id}"><i></i>${esc(s.name)}</button><button class="ibtn" data-a="snd-play" data-id="${s.id}" aria-label="Послушать">▶</button></li>`).join('')}</ul>
    <label class="snd-pips"><input type="checkbox" data-a="snd-pips" ${D.settings.pips !== false ? 'checked' : ''}> Тихий писк за 3, 2, 1 секунды до конца отдыха</label></details>`;
}

// Обновление через GitHub Releases: берём последний релиз, сравниваем версию, предлагаем скачать APK
const verNum = v => String(v).replace(/^v/i, '').split('.').map(x => parseInt(x, 10) || 0);
const isNewer = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function checkUpdate() {
  if (!UPDATE_REPO) return;
  if (!navigator.onLine) return toast('Нет сети');
  toast('Проверяю…');
  try {
    const r = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (r.status === 404) return toast('Релизов пока нет');
    if (!r.ok) throw new Error(r.status);
    const rel = await r.json(), apk = (rel.assets || []).find(a => /\.apk$/i.test(a.name));
    if (!isNewer(rel.tag_name, APP_VERSION)) return toast('Установлена последняя версия ' + APP_VERSION);
    if (!apk) return toast('Версия ' + rel.tag_name + ' есть, но без APK');
    openSheet(`<h2>Вышла версия ${esc(String(rel.tag_name).replace(/^v/i, ''))}</h2>
      <p class="muted" style="margin:0 0 14px">${esc((rel.body || 'Обновление приложения.').slice(0, 400))}</p>
      <div id="upd-box">      <button class="btn main" data-a="getupd" data-url="${esc(apk.browser_download_url)}">Скачать и установить</button>
      <p class="muted small" style="margin-top:10px">Файл скачается прямо здесь, потом откроется установка — нажми «Обновить». Данные сохранятся, приложение удалять не надо.</p></div>`);
  } catch (e) { toast('Не получилось проверить — попробуй позже'); }
}
let updFile = null;
const updBox = h => { const b = $('#upd-box'); if (b) b.innerHTML = h; };
async function updateApp(url) {
  const U = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Updater;
  if (!U) { const b = window.Capacitor && Capacitor.Plugins.Browser; if (b) b.open({ url }); else window.open(url, '_blank'); return; }
  updBox(`<div class="bar upd-bar"><i id="upd-i" style="width:3%"></i></div><p class="muted small" id="upd-t" style="margin:8px 0 0">Скачиваю…</p>`);
  let h; try { h = await U.addListener('progress', e => { const i = $('#upd-i'), t = $('#upd-t'); if (i) i.style.width = Math.max(3, e.pct) + '%'; if (t) t.textContent = e.pct >= 0 ? `Скачиваю… ${e.pct}% (${String(e.mb).replace('.', ',')} МБ)` : `Скачиваю… ${String(e.mb).replace('.', ',')} МБ`; }); } catch (e) {}
  try { const r = await U.download({ url }); updFile = r.path; }
  catch (e) { if (h) h.remove(); return updBox(`<p class="muted" style="margin:0 0 10px">Не скачалось: ${esc(String(e && e.message || e))}</p><button class="btn main" data-a="getupd" data-url="${esc(url)}">Повторить</button>`); }
  if (h) h.remove();
  installUpdate();
}
async function installUpdate() {
  const U = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Updater;
  updBox(`<p class="muted" style="margin:0 0 10px">Скачано. Открываю установку — нажми «Обновить».</p><button class="btn main" data-a="instupd">Установить</button>`);
  try { await U.install({ path: updFile }); }
  catch (e) { if (String(e && e.message || e) === 'perm') updBox(`<p class="muted" style="margin:0 0 10px">Разреши Тренеру устанавливать приложения: включи переключатель в открывшихся настройках, вернись сюда и нажми «Установить».</p><button class="btn main" data-a="instupd">Установить</button>`); else toast('Не открылась установка'); }
}
let updChecked = false;   // раз за запуск тихо проверяем и подсказываем, если есть новая версия
async function autoCheckUpdate() {
  if (!UPDATE_REPO || updChecked || !navigator.onLine) return; updChecked = true;
  try {
    const r = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return; const rel = await r.json();
    if (isNewer(rel.tag_name, APP_VERSION) && (rel.assets || []).some(a => /\.apk$/i.test(a.name))) toast('Вышла новая версия — «Ещё» → «Проверить обновление»');
  } catch (e) {}
}
setTimeout(autoCheckUpdate, 4000);

// ───── Нижний лист ─────
// Кнопка «Назад» на Android закрывает лист: при открытии кладём запись в историю.
// Окно, открытое без нажатия (приветствие), в историю не кладём — Chrome такую запись пропускает.
let sheetOpen = false, sheetPushed = false;
function openSheet(html) {
  $('#sheet').innerHTML = `<div class="sheet-bg" data-a="sheetbg"><div class="sheet" role="dialog"><button class="sheet-x" data-a="sheetclose" aria-label="Закрыть">✕</button><div class="grip"></div>${html}</div></div>`;
  $('#sheet .sheet').scrollTop = 0;
  if (!sheetOpen && navigator.userActivation && navigator.userActivation.isActive) { history.pushState({ sheet: 1 }, ''); sheetPushed = true; }
  sheetOpen = true;
}
function hideSheet() { const wasNote=!!noteEdit; noteEdit=null;sheetOpen=false; $('#sheet').innerHTML='';edit=null;if(wasNote&&D.active&&tab==='workout')render(); }
function closeSheet() { if (sheetPushed) { sheetPushed = false; history.back(); } hideSheet(); }
addEventListener('popstate', () => { if (sheetPushed) { sheetPushed = false; hideSheet(); } });

let toastT = 0;
function toast(t) {
  let el = $('.toast'); if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = t; clearTimeout(toastT); toastT = setTimeout(() => el.remove(), 2600);
}

// ───── Первый запуск ─────
let pickP = 'full3';
const presetList = (sel, act) => PRESETS.map(p => `<li class="tap${p.id === sel ? ' sel' : ''}" data-a="${act}" data-p="${p.id}"><div class="n"><b>${esc(p.name)}</b><span>${esc(p.desc)}</span></div><div class="w">${p.id === sel ? '✓' : ''}</div></li>`).join('');
function sheetWelcome() {
  openSheet(`<h2>Привет!</h2>
    <p class="muted" style="margin:0 0 14px">Впиши вес тела и выбери программу. Потом её можно поменять и подправить под себя.</p>
    <div class="field"><input class="inp" id="s-weight" inputmode="decimal" placeholder="Вес тела, кг"></div>
    <ul class="exl ex-pick" id="wl-list">${presetList(pickP, 'wl-pick')}</ul>
    <button class="btn main" data-a="welcome" style="margin-top:12px">Готово</button>`);
}
// Смена программы из «Ещё»: история тренировок остаётся, меняется только план
function sheetPrograms() {
  openSheet(`<h2>Выбрать программу</h2>
    <p class="muted" style="margin:0 0 14px">Текущий план заменится выбранным. История тренировок и записанные веса останутся. Дни недели и упражнения потом можно изменить.</p>
    <ul class="exl ex-pick">${presetList(null, 'prog-set')}</ul>`);
}

// ───── Клики ─────
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
async function saveProgram() { await saveKV('program'); }

// ───── Заметки: отдельный лист, явное сохранение и хронология ─────
let noteEdit=null;
const noteDrafts=new Map();
function noteDateLabel(date){const [y,m,d]=String(date).split('-');return [d,m,y].join('.')}
function noteScopeLabel(n){return n.scope==='set'?'подход '+n.ordinal:'упражнение'}
function noteHistoryHTML(ex) {
  const records=noteHistory(ex);
  return records.length?records.map(n=>`<button class="note-history-row" data-a="note-history" data-ex="${esc(ex)}" data-id="${esc(n.id)}"><span><b>${esc(noteDateLabel(n.date))} · ${esc(noteScopeLabel(n))}</b><span>${esc(n.text)}</span></span><i aria-hidden="true">✎</i></button>`).join(''):'<p class="muted small">Сохранённых заметок пока нет.</p>';
}
function noteSheet(target, active=false, setIndex=null) {
  if(!target||!EX[target.ex])return;
  noteEdit={...target,active,setIndex};
  const text=noteDrafts.has(target.id)?noteDrafts.get(target.id):noteText(target.id,target.ex);
  const saved=normalizeNoteRecords(D.noteRecords).some(n=>n.id===target.id)||hasSavedNote(target.id,target.ex);
  openSheet(`<h2>Заметки</h2><div class="note-title">${esc(EX[target.ex].name)}</div>
    ${active?`<div class="note-scope"><button class="chip${target.scope==='exercise'?' on':''}" data-a="note-scope" data-v="exercise">Упражнение</button><button class="chip${target.scope==='set'?' on':''}" data-a="note-scope" data-v="set">Подход ${(setIndex??D.active.items[D.active.cur].sets.length)+1}</button></div>`:''}
    <p class="muted small">${esc(noteDateLabel(target.date))} · ${esc(noteScopeLabel(target))}</p>
    <label class="sr-only" for="ux-note-text">Текст заметки</label><textarea class="inp ux-note-input" id="ux-note-text" rows="4" maxlength="${NOTE_MAX}" placeholder="Например, положение сиденья или техника…">${esc(text)}</textarea>
    <button class="btn main ux-note-save" data-a="note-save">Сохранить заметку</button>
    <div class="note-status" id="ux-note-status" role="status">${noteDrafts.has(target.id)?'Не сохранено':saved?'✓ Сохранено на устройстве':'Введи заметку и сохрани'}</div>
    <div class="note-history-head"><h3>История упражнения</h3><button class="btn ghost small-btn" data-a="note-new" data-ex="${esc(target.ex)}">Новая</button></div><div id="ux-note-history" class="note-history">${noteHistoryHTML(target.ex)}</div>`);
}
function openActiveNotes(j=null,preferred=j) {
  const w=D.active;if(!w)return;const i=w.cur, it=w.items[i];
  if(j!=null&&(!Number.isInteger(j)||j<0||j>it.sets.length))return;
  const a=noteAnchor(w,i,j);if(!a)return;
  noteSheet({...a,workoutId:w.id,itemIndex:i,setIndex:j},true,preferred);
}
function openExerciseNotes(ex,standalone=false) {
  if(!Object.prototype.hasOwnProperty.call(EX,ex))return;
  if(!standalone&&tab==='workout'&&D.active?.items[D.active.cur]?.ex===ex)return openActiveNotes(null);
  const a={id:'n:'+noteRef(),ex,scope:'exercise',date:noteDate()};
  noteSheet(a,false,null);
}
function openHistoricalNote(id,ex) {
  const n=noteHistory(ex).find(x=>x.id===id);if(n)noteSheet(n,false,null);
}
async function saveNoteFromUI() {
  const target=noteEdit,field=$('#ux-note-text'),status=$('#ux-note-status'),btn=$('[data-a="note-save"]');
  if(!target||!field||!status||!btn||btn.disabled)return;
  if(!field.value.trim()&&!hasSavedNote(target.id,target.ex)){status.textContent='Введите текст заметки';status.classList.add('error');return;}
  btn.disabled=true;field.disabled=true;status.textContent='Сохраняю…';status.classList.remove('ok','error');
  try{
    const n=await persistNote(target,field.value);
    noteDrafts.delete(target.id);diagHit('note');
    if(noteEdit?.id===target.id){
      status.textContent='✓ Сохранено на устройстве';status.classList.add('ok');field.value=n.text;
      const list=$('#ux-note-history');if(list)list.innerHTML=noteHistoryHTML(target.ex);
    }else toast('Заметка сохранена');
  }catch(e){diagHit('error');if(noteEdit?.id===target.id){status.textContent='Не сохранено. Повтори попытку.';status.classList.add('error')}}
  finally{btn.disabled=false;field.disabled=false}
}
document.addEventListener('input',ev=>{
  if(ev.target.id!=='ux-note-text'||!noteEdit)return;
  if(noteDrafts.size>30&&!noteDrafts.has(noteEdit.id))noteDrafts.delete(noteDrafts.keys().next().value);
  noteDrafts.set(noteEdit.id,ev.target.value);
  const s=$('#ux-note-status');if(s){s.textContent='Не сохранено';s.classList.remove('ok','error')}
});

// ───── Диагностика, только на устройстве ─────
function diagnosticsCard(){
  const o=diagRead(),snap=diagSnapshot(),max=Math.max(1,...Object.values(snap.counts));
  const rows=Object.entries(DIAG_LABELS).map(([k,label])=>`<div class="diag-row"><div><b>${esc(label)}</b><span class="num">${snap.counts[k]}</span></div><i><em style="width:${Math.round(snap.counts[k]/max*100)}%"></em></i></div>`).join('');
  return `<details class="card spoil" data-k="diag64"${spoilOpen('diag64')}><summary>Диагностика<span class="sum-r">${o.enabled?'Включена':'Пауза'}</span></summary>
    <div class="diag-head"><div><b>Локальный журнал</b><span class="muted small">Только на устройстве</span></div><button role="switch" aria-checked="${o.enabled}" aria-label="Локальный журнал" class="diag-switch${o.enabled?' on':''}" data-a="diag-toggle"${o.unavailable?' disabled':''}><i></i></button></div>
    <p class="note">Последние 30 дней. Только счётчики выполненных действий и ошибок: без весов, повторов, названий упражнений, заметок, фото и медицинских данных. Ничего не отправляется автоматически.</p>
    ${rows}<button class="btn main diag-btn" data-a="diag-preview">Посмотреть экспорт</button><button class="btn ghost diag-btn" data-a="diag-reset">Сбросить журнал</button>
    ${o.unavailable?'<p class="warnbox">Локальное хранилище недоступно.</p>':''}</details>`;
}
let diagPreviewSnapshot=null;
function sheetDiagnosticPreview(){
  diagPreviewSnapshot=diagSnapshot();
  openSheet(`<h2>Экспорт диагностики</h2><p class="note">Вот весь файл. Только общие счётчики, без истории тренировок, идентификаторов и текстов.</p><pre class="diag-json">${esc(JSON.stringify(diagPreviewSnapshot,null,2))}</pre><button class="btn main" data-a="diag-export">Экспортировать JSON</button>`);
}
async function exportDiagnostics(){
  const text=JSON.stringify(diagPreviewSnapshot||diagSnapshot(),null,2),name='Trener_diagnostic_30d.json',cap=window.Capacitor?.Plugins;
  try{
    if(cap?.Filesystem&&cap?.Share){const f=await cap.Filesystem.writeFile({path:name,data:text,directory:'CACHE',encoding:'utf8'});await cap.Share.share({title:'Диагностика Тренера',files:[f.uri],dialogTitle:'Сохранить диагностику'});}
    else {const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)}
    toast('Экспорт готов');
  }catch(e){toast('Экспорт не выполнен')}
}

document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-a]'); if (!el) return;
  const a = el.dataset.a, ds = el.dataset;
  if (a === 'sheetbg') { if (ev.target === el) closeSheet(); return; }
  if (a === 'sched') return;
  switch (a) {
    case 'tab': tab = ds.k; progEdit = false; if (ds.k === 'today') selDay = null; render(); scrollTo(0, 0); if(['today','prog'].includes(tab))diagHit('week'); break;
    case 'progedit': progEdit = !progEdit; render(); break;
    case 'tech': sheetTech(ds.ex); break;
    case 'start': sheetCheck(ds.d); break;
    case 'resume': tab = 'workout'; render(); restLoop(); scrollTo(0, 0); checkIdle(); break;
    case 'day': selDay = ds.k || null; render(); diagHit('week'); break;
    case 'wk': selDay = dk(addDays(selDay ? pk(selDay) : new Date(), +ds.v)); render(); diagHit('week'); break;
    case 'wdel': {
      if (!confirm('Удалить эту тренировку из истории? Вернуть будет нельзя.')) return;
      D.workouts = D.workouts.filter(x => x.id !== ds.id); await dbDel('workouts', ds.id); render(); toast('Тренировка удалена'); break;
    }
    case 'summary': { const w = D.workouts.find(x => x.id === ds.id); if (w) sheetSummary(w); break; }
    case 'weigh': {
      const v = num($('#wg').value), key = dk(new Date());
      if (!v || v < 35 || v > 250) { toast('Впиши вес в кг'); return; }
      D.settings.weight = Math.round(v * 10) / 10; D.settings.weighed = key; await saveKV('settings');
      closeSheet(); render(); toast(`${fmt(D.settings.weight)} кг — записал`); break;
    }
    case 'weighopen': sheetWeigh(); break;
    case 'weighskip': D.settings.weighSkip = dk(new Date()); await saveKV('settings'); closeSheet(); break;
    case 'edit': sheetEdit(ds.d, +ds.i); break;
    case 'ed-n': { const f = $('#f-' + ds.f); f.value = Math.max(1, Math.min(8, (num(f.value) || 0) + +ds.v)); break; }
    case 'ed-rest': edit.rest = +ds.v; document.querySelectorAll('[data-a="ed-rest"]').forEach(c => c.classList.toggle('on', c === el)); break;
    case 'ed-swap': {
      const x = D.program.days[edit.dayId].items[edit.i], ne = EX[ds.ex];
      x.ex = ds.ex; delete x.step; delete x.pull;
      if (ne.type === 'time' && EX[edit.ex].type !== 'time') { x.lo = 30; x.hi = 45; }
      if (ne.type !== 'time' && EX[edit.ex].type === 'time') { x.lo = 10; x.hi = 15; }
      await saveProgram(); sheetEdit(edit.dayId, edit.i); render(); toast('Заменил на «' + ne.name + '»'); break;
    }
    case 'ed-save': {
      const x = D.program.days[ds.d].items[+ds.i];
      const sets = num($('#f-sets').value), lo = num($('#f-lo').value), hi = num($('#f-hi').value);
      if (!sets || !lo || !hi || lo > hi) { toast('Проверь подходы и диапазон'); return; }
      Object.assign(x, { sets: Math.round(sets), lo: Math.round(lo), hi: Math.round(hi), rest: edit.rest });
      const st = $('#f-step'); if (st) { const v = num(st.value); if (v && v !== EX[x.ex].step) x.step = v; else delete x.step; }
      await saveProgram(); closeSheet(); render();
      const min = dayMinutes(D.program.days[ds.d]);
      toast(min > MAX_MIN ? `Сохранил, но день выходит ≈ ${min} мин — больше ${MAX_MIN}` : 'Сохранил');
      break;
    }
    case 'ed-move': {
      const arr = D.program.days[ds.d].items, i = +ds.i, j = i + +ds.v;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]]; await saveProgram(); closeSheet(); render(); break;
    }
    case 'ed-del': {
      if (!confirm('Убрать упражнение из этого дня?')) return;
      D.program.days[ds.d].items.splice(+ds.i, 1); await saveProgram(); closeSheet(); render(); break;
    }
    case 'add': sheetAdd(ds.d); break;
    case 'add-ex': {
      const e = EX[ds.ex], day = D.program.days[ds.d];
      day.items.push(e.type === 'time' ? { ex: ds.ex, sets: 2, lo: 30, hi: 45, rest: 45 } : { ex: ds.ex, sets: 3, lo: e.base ? 8 : 10, hi: e.base ? 12 : 15, rest: e.base ? REST_BASE : REST_ISO });
      await saveProgram(); closeSheet(); render();
      const min = dayMinutes(day);
      toast(min > MAX_MIN ? `Добавил. День ≈ ${min} мин — больше ${MAX_MIN}` : 'Добавил'); break;
    }
    case 'progpick': sheetPrograms(); break;
    case 'wl-pick': { pickP = ds.p; const l = $('#wl-list'); if (l) l.innerHTML = presetList(pickP, 'wl-pick'); break; }
    case 'prog-set': {
      if (!confirm('Заменить текущую программу на «' + PRESETS.find(x => x.id === ds.p).name + '»? Твои правки программы пропадут, история тренировок останется.')) return;
      if (D.active && !confirm('Сейчас идёт тренировка — она продолжится по старому плану. Продолжить?')) return;
      D.program = buildPreset(ds.p); await saveProgram(); closeSheet(); tab = 'prog'; render(); toast('Программа заменена'); break;
    }

    case 'welcome': case 'savesettings': {
      const w = num($('#s-weight').value);
      if (!w || w < 35 || w > 250) { toast('Впиши вес тела в кг'); return; }
      D.settings.weight = w;
      if (!D.settings.start) D.settings.start = dk(monday(new Date()));
      await saveKV('settings');
      if (a === 'welcome') { D.program = buildPreset(pickP); await saveProgram(); closeSheet(); }
      render(); toast('Сохранил'); break;
    }
    case 'export': {
      const data = await dbExport(), t = new Date(), name = `Тренер_${dk(t)}_${pad(t.getHours())}-${pad(t.getMinutes())}.json`;
      const cap = window.Capacitor && Capacitor.Plugins;
      try {
        if (cap && cap.Filesystem && cap.Share) {   // APK: файл в кэш и системное «Поделиться» (Диск, Telegram…)
          const f = await cap.Filesystem.writeFile({ path: name, data: JSON.stringify(data), directory: 'CACHE', encoding: 'utf8' });
          await cap.Share.share({ title: 'Бэкап Тренера', files: [f.uri], dialogTitle: 'Сохранить бэкап' });
        } else {
          const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
          const l = document.createElement('a'); l.href = url; l.download = name; l.click();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
        }
      } catch (e) { if (!/cancel/i.test(String(e && e.message || e))) toast('Не получилось сохранить бэкап'); }
      break;
    }
    case 'chkupd': checkUpdate(); break;
    case 'getupd': updateApp(ds.url); break;
    case 'instupd': installUpdate(); break;
    case 'theme': D.settings.theme = ds.v; await saveKV('settings'); render(); break;
    case 'ux-layout': {
      if(!['classic','new'].includes(ds.v)||(uxNew()?'new':'classic')===ds.v)break;
      const old=D.settings.uiLayout;D.settings.uiLayout=ds.v;
      try{await saveKV('settings');render();diagHit('layout')}
      catch(e){D.settings.uiLayout=old;diagHit('error');toast('Не удалось сохранить оформление')}
      break;
    }
    case 'note-ex': openExerciseNotes(ds.ex); break;
    case 'note-active': openActiveNotes(ds.i==null?null:+ds.i); break;
    case 'note-scope': if(noteEdit?.active)openActiveNotes(ds.v==='exercise'?null:noteEdit.setIndex??D.active.items[D.active.cur].sets.length,noteEdit.setIndex);break;
    case 'note-history': openHistoricalNote(ds.id,ds.ex); break;
    case 'note-new': openExerciseNotes(ds.ex,true); break;
    case 'note-save': await saveNoteFromUI(); break;
    case 'diag-toggle': {const o=diagRead();if(o.unavailable){toast('Локальное хранилище недоступно');break;}o.enabled=!o.enabled;if(diagWrite(o)){render();toast(o.enabled?'Журнал включён':'Журнал на паузе')}else toast('Не удалось сохранить настройку');break;}
    case 'diag-preview': sheetDiagnosticPreview(); break;
    case 'diag-export': await exportDiagnostics(); break;
    case 'diag-reset': {if(!confirm('Сбросить только локальные счётчики диагностики? Журнал тренировок и заметки останутся.'))break;const o=diagRead();if(diagWrite({enabled:o.enabled,days:{}})){render();toast('Локальный журнал очищен')}else toast('Не удалось очистить журнал');break;}
    case 'stat-ex': statEx = ds.ex; render(); break;
    case 'snd-play': playSound(ds.id); break;
    case 'snd-pick': D.settings.sound = ds.id; await saveKV('settings'); playSound(ds.id); render(); break;
    case 'snd-vol': D.settings.soundVol = +ds.v; await saveKV('settings'); playSound(soundId()); render(); break;
    case 'import': $('#importfile').click(); break;
  }
});
document.addEventListener('change', async ev => {
  const el = ev.target;
  if (el.dataset.a === 'wk-dl' || el.dataset.a === 'wk-cb') {
    const now = new Date(), base = (selDay && dk(monday(pk(selDay))) >= dk(monday(now))) ? pk(selDay) : now, mk = dk(monday(base)), S = D.settings, on = el.checked;
    if (el.dataset.a === 'wk-dl') {
      if (on) { if (S.dlOff) delete S.dlOff[mk]; S.dlAnchor = mk; if (S.cbWeek === mk) delete S.cbWeek; }   // включил: цикл 6 недель начинается с этой недели
      else { S.dlOff = { ...(S.dlOff || {}), [mk]: 1 }; S.dlAnchor = mk; }                                  // выключил: следующие 6 недель считаем от этой
    } else if (on) S.cbWeek = dk(monday(now)); else delete S.cbWeek;
    spoil.add('wk-mode'); await saveKV('settings'); render(); return;
  }
  if (el.dataset.a === 'snd-pips') { D.settings.pips = el.checked; await saveKV('settings'); }
  if (el.dataset.a === 'stat-ex-sel') { statEx = el.value; render(); }
  if (el.dataset.a === 'sched') { D.program.week[el.dataset.wd] = el.value; await saveProgram(); render(); }
  if (el.id === 'importfile' && el.files[0]) {
    try {
      const o = JSON.parse(await el.files[0].text());
      if (!confirm('Заменить все данные на этом телефоне данными из файла?')) return;
      await dbImport(o); render(); toast('Данные восстановлены');
    } catch (e) { toast(e.message || 'Не получилось прочитать файл'); }
  }
});

addEventListener('error',()=>diagHit('error'));
addEventListener('unhandledrejection',()=>diagHit('error'));

// ───── Запуск ─────
(async () => {
  try { await dbLoad(); diagRead(); }
  catch (e) { $('#app').innerHTML = `<div class="card">Не открылась база данных: ${esc(e.message)}</div>`; return; }
  render();
  if (D.settings.weight == null) sheetWelcome(); else maybeWeigh();
  // Приложение могли оставить открытым с вечера: при возврате на экран и в полночь перерисовываем день
  let shown = dk(new Date());
  const refreshDay = () => { const k = dk(new Date()); if (k !== shown) { shown = k; if (!sheetOpen) render(); } };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshDay(); maybeWeigh(); } });
  setInterval(refreshDay, 60000);
  if (D.active) restLoop();
  // Свайп по полосе недели — соседняя неделя
  let tx = null;
  document.addEventListener('touchstart', e => { tx = e.target.closest('#week') ? e.touches[0].clientX : null; }, { passive: true });
  document.addEventListener('touchend', e => {
    if (tx == null) return; const dx = e.changedTouches[0].clientX - tx; tx = null;
    if (Math.abs(dx) > 50) { selDay = dk(addDays(selDay ? pk(selDay) : new Date(), dx < 0 ? 7 : -7)); render(); }
  }, { passive: true });
})();
