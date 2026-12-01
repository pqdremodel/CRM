const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const context={};vm.createContext(context);vm.runInContext(fs.readFileSync('project-time.js','utf8'),context);
test('time accepts half-hour choices and manually entered minutes',()=>{
 for(const [input,result] of [['12:00 AM','00:00'],['12:30 PM','12:30'],['9 pm','21:00'],['2:15 PM','14:15'],['14:07','14:07']])assert.equal(context.parseProjectTime(input),result);
 for(const input of ['25:00','13 PM','12:90','text',''])assert.equal(context.parseProjectTime(input),null);
});

test('time fills minutes first, including consecutive input events',()=>{
 let value='';
 for(const [key,expected] of [['1','0:01'],['3','0:13'],['0','1:30']]) {
  value=context.formatProjectTimeInput(value+key);assert.equal(value,expected);
 }
 for(const [input,result] of [['130','1:30'],['1030','10:30'],['930 PM','9:30 PM'],['10:30 AM','10:30 AM'],['1:30 PM','1:30 PM']])assert.equal(context.formatProjectTimeInput(input),result);
});
