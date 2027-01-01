const assert = require('node:assert/strict');
global.SHEETS = {DAILY:'DailyAttempts'};
let attempts = [], bank = [], focus = [];
global.readTable_ = () => attempts;
global.getSpreadsheet_ = () => ({getSheetByName:()=>null});
global.focus_ = () => focus;
global.topic_ = q => q.includes('0') ? 'focus' : 'other';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../Code.gs'), 'utf8');
const context = vm.createContext({Math, Map});
vm.runInContext(source, context, {filename: 'Code.gs'});
context.readTable_ = global.readTable_;
context.getSpreadsheet_ = global.getSpreadsheet_;
context.focus_ = global.focus_;
context.topic_ = global.topic_;
const pick = date => JSON.parse(JSON.stringify(context.dailyQuestionsForDate_(date)));
function reset(n) {
  attempts = [];
  focus = [];
  bank = Array.from({length:n}, (_,i)=>['Question '+i, 'Answer '+i, '', 'Wrong A','Wrong B','Wrong C']);
  context.SECURE_DAILY_BANK = bank;
}
function add(date, questions) { attempts.push({date, questionsJson:JSON.stringify(questions)}); }
for(const size of [5,7,10,12,101]) {
  reset(size);
  const seen = new Set();
  let previous = [];
  for(let day=1;day<=28;day++) {
    const date='2027-02-'+String(day).padStart(2,'0');
    const result=pick(date);
    assert.equal(result.length,5);
    assert.equal(new Set(result.map(q=>q.q)).size,5);
    assert.ok(result.every(q=>q.o.length===4 && q.o.includes(q.c)));
    const unseen=bank.filter(r=>!seen.has(r[0])).length;
    assert.equal(result.filter(q=>!seen.has(q.q)).length,Math.min(5,unseen));
    if(size>=10) assert.ok(result.every(q=>!previous.includes(q.q)));
    result.forEach(q=>seen.add(q.q));
    add(date,result);
    assert.deepEqual(pick(date),result);
    previous=result.map(q=>q.q);
  }
}
reset(12);
focus=['focus'];
const first=pick('2027-01-31');add('2027-01-31',first);
assert.ok(pick('2027-02-01').every(q=>!first.some(p=>p.q===q.q)));
reset(10);
const old=bank.slice(0,5).map(r=>({q:r[0]}));
add('2026-12-31',old);add('2027-01-02',bank.slice(5).map(r=>({q:r[0]})));
assert.ok(pick('2027-01-01').every(q=>!old.some(p=>p.q===q.q)));
reset(6);
context.SECURE_DAILY_BANK.push(['  QUESTION   0  ','Duplicate answer','','A','B','C']);
assert.equal(new Set(pick('2027-01-01').map(q=>q.q.trim().toLowerCase().replace(/\s+/g,' '))).size,5);
reset(4);assert.throws(()=>pick('2027-01-01'),/five unique/);
console.log('PASS: 140 simulated daily sets; full-bank exhaustion, least-recent reuse, unique sets, shared same-day sets, month/year rollover, focus, future records, duplicate rows and small-bank validation.');
