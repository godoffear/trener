// Run with: node dev/test_workout_rating_flow.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../js/workout.js'), 'utf8');
const make = (ss = false, sets = 2, ex = 'bench') => ({ ex, ss, plan: { sets, lo: 8, hi: 12, rest: 60 }, sets: [], disc: [] });
function harness(items) {
  const sheets = [], saves = [], listeners = {};
  const fields = { '#s-kg': { value: '20' }, '#s-reps': { value: '10' } };
  const ctx = vm.createContext({
    console, Date, Math, clearInterval() {}, clearTimeout() {}, setInterval() {}, setTimeout() {},
    document: { hidden: false, addEventListener(type, cb) { listeners[type] = cb; }, querySelector(selector) { return selector === '#sheet .rate-in[data-feel]' ? fields.rating : null; } }, navigator: {},
    EX: { bench: { id: 'bench', type: 'w', equip: 'machine' }, side_plank: { id: 'side_plank', type: 'time' } },
    D: { active: { cur: 0, items, start: Date.now(), restUntil: 0 } },
    saveKV() { saves.push(JSON.stringify(ctx.D.active)); }, render() {}, openSheet(html) { sheets.push(html); },
    alarm() {}, toast() {}, $: selector => fields[selector] || null, num: Number, closeSheet() {}, ensureAudio() {}, playPip() {}, modeOf() { return 'total'; }, hasGrav() { return false; },
  });
  vm.runInContext(source, ctx);
  const get = code => vm.runInContext(code, ctx);
  get("tab = 'workout'; sheetOpen = false");
  const click = async (action, i = 0) => listeners.click({ target: { dataset: { a: action, i: String(i) }, closest() { return this; } } });
  return { get, sheets, saves, fields, click };
}
{
  const { get, sheets, saves } = harness([make(false, 1), make(false, 1)]);
  get('entry = {kg: 20, reps: 10}; logSet(true)');
  get('logSet(true)');
  assert.equal(get('D.active.items[0].sets.length'), 1, 'cannot log another set while rating is pending');
  assert.equal(get('D.active.cur'), 0, 'logging must not advance before rating');
  assert.equal(get('D.active.items[0].sets[0].feel'), undefined);
  assert.ok(get('D.active.restUntil > Date.now()'), 'rest begins as soon as the set is saved');
  assert.ok(saves.length && saves[0].includes('"restUntil":'), 'unrated set and rest are persisted');
  get('D.active.items[0].sets[0].feel = 2; afterRating(D.active, 0)');
  assert.equal(get('D.active.cur'), 1, 'rating advances to the next exercise after final set');
  assert.equal(sheets.length, 0, 'not yet time to offer finish');
  get('entry = {kg:20,reps:10}; logSet(true)');
  assert.ok(get('D.active.restUntil > Date.now()'), 'rest begins even after the last set');
  assert.equal(sheets.length, 0, 'do not offer finish before last rating');
  get('D.active.items[1].sets[0].feel = 1; afterRating(D.active, 1)');
  assert.match(sheets[0], /Завершить тренировку/);
  assert.doesNotMatch(sheets[0], /fin-cd|завершится сама/);
  assert.ok(get('D.active'), 'prompt does not auto-finish the workout');
}
{
  const { get } = harness([make(false, 2), make(true, 2), make(false, 1)]);
  get('entry = {kg:20,reps:10}; logSet(true); D.active.items[0].sets[0].feel=2; afterRating(D.active,0)');
  assert.equal(get('D.active.cur'), 1, 'main set switches to superset partner only after rating');
  get('entry = {kg:20,reps:10}; logSet(true); D.active.items[1].sets[0].feel=2; afterRating(D.active,1)');
  assert.equal(get('D.active.cur'), 0, 'superset partner returns to main for the next pair');
  get('entry = {kg:20,reps:10}; logSet(true); D.active.items[0].sets[1].feel=2; afterRating(D.active,0)');
  assert.equal(get('D.active.cur'), 1);
  get('entry = {kg:20,reps:10}; logSet(true); D.active.items[1].sets[1].feel=2; afterRating(D.active,1)');
  assert.equal(get('D.active.cur'), 2, 'after the final superset pair advance to the next exercise');
}
{
  const { get } = harness([make(false, 1, 'side_plank'), make(false, 1)]);
  get('entry = {sec:40}; logSet(true)');
  assert.equal(get('D.active.items[0].sets.length'), 0, 'first side of bilateral exercise is not a set');
  assert.equal(get('D.active.restUntil'), 0);
  get('entry = {sec:35}; logSet(true)');
  assert.equal(get('D.active.items[0].sets.length'), 1);
  assert.equal(get('D.active.cur'), 0);
  assert.ok(get('D.active.restUntil > Date.now()'), 'rest begins only after both sides');
  get('D.active.items[0].sets[0].feel=3; afterRating(D.active,0)');
  assert.equal(get('D.active.cur'), 1);
}
{
  const { get, sheets } = harness([make(false, 1), make(true, 1)]);
  get('entry={kg:20,reps:10};logSet(true);D.active.items[0].sets[0].feel=2;afterRating(D.active,0)');
  assert.equal(get('D.active.cur'), 1);
  get('entry={kg:20,reps:10};logSet(true)');
  assert.equal(sheets.length, 0, 'last superset set cannot finish without rating');
  get('D.active.items[1].sets[0].feel=2;afterRating(D.active,1)');
  assert.equal(sheets.length, 1, 'last superset rating offers finish');
}
{
  const extra = make(false, 0);
  extra.extra = true;
  const { get, sheets } = harness([make(false, 1), extra]);
  get('entry={kg:20,reps:10};logSet(true);D.active.items[0].sets[0].feel=2;afterRating(D.active,0)');
  assert.equal(sheets.length, 1, 'planned work offers finish even with zero-set optional extra');
  get('D.active.cur=1; entry={kg:20,reps:10};logSet(true)');
  assert.equal(sheets.length, 1, 'optional extra cannot reprompt before rating');
  get('D.active.items[1].sets[0].feel=2;afterRating(D.active,1)');
  assert.equal(sheets.length, 2, 'extra set offers finish again only after its rating');
}
(async () => {
  const { get, click, fields, saves } = harness([make(false, 1), make(false, 1)]);
  get('entry={kg:20,reps:10};logSet(true)');
  fields.rating = { dataset: { feel: '3' } };
  await click('wo-set-save');
  assert.equal(get('D.active.items[0].sets[0].feel'), 3, 'editor saves rating of pending set');
  assert.equal(get('D.active.cur'), 1, 'editor rating unlocks next exercise');
  assert.ok(saves.at(-1).includes('"feel":3'), 'editor rating persists');
  get('D.active.cur=0');
  fields.rating = { dataset: { feel: '1' } };
  await click('wo-set-save');
  assert.equal(get('D.active.items[0].sets[0].feel'), 1, 'editor can update saved rating');
  const h = harness([make(false, 1), make(false, 1)]);
  h.get('entry={kg:20,reps:10};logSet(true)');
  assert.equal(h.get('!!unratedSet(D.active)'), true);
  await h.click('wo-set-del');
  assert.equal(h.get('D.active.items[0].sets.length'), 0, 'pending set deleted');
  assert.equal(h.get('!!unratedSet(D.active)'), false, 'deletion removes rating gate');
  h.get('entry={kg:20,reps:9};logSet(true)');
  assert.equal(h.get('D.active.items[0].sets.length'), 1, 'can re-record after deletion');
  console.log('editor rating and pending deletion OK');
})().catch(err => { console.error(err); process.exitCode = 1; });
console.log('workout rating gate, rest, superset, bilateral timer and final prompt OK');
