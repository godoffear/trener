// Run with: node dev/test_side_plank.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
let saves = 0;
const ctx = vm.createContext({
  console, Date, Math, clearInterval() {}, clearTimeout() {}, setInterval() {}, setTimeout() {},
  document: { hidden: false, addEventListener() {} }, navigator: {},
  EX: { side_plank: { id: 'side_plank', type: 'time' }, plank: { id: 'plank', type: 'time' } },
  D: { active: { cur: 0, items: [{ ex: 'side_plank', sets: [], plan: { sets: 3, lo: 30, rest: 60 } }], restUntil: 0 } },
  saveKV() { saves++; }, render() {}, alarm() {}, toast() {},
  $() { return null; }, playPip() {},
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/workout.js'), 'utf8'), ctx);
const get = expr => vm.runInContext(expr, ctx);
get('entry = {sec: 40}; tab = "workout"');
get('logSet(true)');
assert.equal(get('curItem().sets.length'), 0, 'first side must not count as a set');
assert.equal(get('curItem().pendingSide'), 40, 'first side must persist');
assert.equal(get('D.active.restUntil'), 0, 'rest starts after both sides');
assert.ok(saves, 'first side must be saved');
get('entry.sec = 35; logSet(true)');
assert.equal(get('curItem().sets.length'), 1);
assert.equal(get('curItem().sets[0].sec'), 35, 'represent completed time per side by slower side');
assert.deepEqual(Array.from(get('curItem().sets[0].sides')), [40, 35]);
assert.equal(get('curItem().pendingSide'), undefined);
assert.ok(get('D.active.restUntil > Date.now()'), 'rest starts after both sides');
get('D.active.items.push({ex:"plank", sets:[], plan:{sets:1,lo:30,rest:60}}); D.active.cur=1; entry={sec:30}; logSet(true)');
assert.equal(get('curItem().sets.length'), 0, 'unrated bilateral set blocks a new timed set');
get('D.active.items[0].sets[0].feel=2; logSet(true)');
assert.equal(get('curItem().sets.length'), 1, 'ordinary timed exercises stay one-phase once rated');
console.log('side plank two phases + rest + other timed exercises OK');
