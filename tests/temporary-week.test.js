const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync(require('node:path').join(__dirname, '../js/app.js'), 'utf8');
const context = { document: { addEventListener() {} } };
vm.createContext(context);
vm.runInContext(`const D={program:{week:{0:'rest',1:'A',2:'B',3:'walk',4:'C',5:'D',6:'E'},days:{A:{},B:{},C:{},D:{},E:{}}}};\n` + code.slice(0, code.indexOf('// Подходы упражнения')), context);
const plan = date => vm.runInContext(`planOf(new Date(${JSON.stringify(date + 'T12:00:00')}))`, context);
for (const [date, expected] of [['2026-12-13','rest'],['2026-12-14','rest'],['2026-12-15','A'],['2026-12-16','B'],['2026-12-17','C'],['2026-12-18','D'],['2026-12-19','E'],['2026-12-20','rest'],['2026-12-21','A'],['2026-12-23','walk']]) assert.equal(plan(date), expected, date);
// Даже если воскресенье в программе пользователя не отдых: исключение действует только 20-го.
vm.runInContext("D.program.week[0] = 'A'", context);
assert.equal(plan('2026-12-13'), 'A');
assert.equal(plan('2026-12-20'), 'rest');
assert.equal(plan('2026-12-27'), 'A');
console.log('Temporary week and surrounding weeks OK');
