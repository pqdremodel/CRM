const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const context={window:{}};
vm.createContext(context);vm.runInContext(fs.readFileSync('lead-procedure.js','utf8'),context);
test('leads get three ordered stages and independent progress',()=>{
 const first=context.createLeadProcedure(),second=context.createLeadProcedure();
 assert.deepEqual(Array.from(first,s=>s.title),['INTAKE & SCHEDULE CONSULTATION','CONDUCT ONSITE CONSULTATION','REVIEW DETAILS & HANDOFF']);
 first[0].tasks[0].completed=true;
 assert.equal(second[0].tasks[0].completed,false);
 assert.equal(context.leadProcedureReady(first),false);
});
test('handoff requires all tasks complete and explicit advancement through prior stages',()=>{
 const steps=context.createLeadProcedure();
 steps.forEach(s=>s.tasks.forEach(t=>t.completed=true));
 assert.equal(context.leadProcedureReady(steps),false);
 steps.slice(0,-1).forEach(s=>s.advanced=true);
 assert.equal(context.leadProcedureReady(steps),true);
 steps[2].tasks[0].completed=false;
 assert.equal(context.leadProcedureReady(steps),false);
 assert.equal(context.leadProcedureReady([]),false);
});

test('sales default migration preserves every task description from the app seed',()=>{
 const sql=fs.readFileSync('supabase/migrations/202611120008_sales_defaults.sql','utf8');
 const stored=JSON.parse(sql.split('$sales$')[1]);
 const actual=context.createLeadProcedure();
 assert.equal(stored.reduce((sum,step)=>sum+step.tasks.length,0),10);
 assert.deepEqual(stored.map(s=>s.tasks.map(t=>[t.title,t.description])),
   JSON.parse(JSON.stringify(actual.map(s=>s.tasks.map(t=>[t.title,t.description])))));
});
