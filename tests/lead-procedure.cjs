const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const context={window:{}};
vm.createContext(context);vm.runInContext(fs.readFileSync('lead-procedure.js','utf8'),context);
test('leads get three ordered stages and independent progress',()=>{
 const first=context.createLeadProcedure(),second=context.createLeadProcedure();
 assert.deepEqual(Array.from(first,s=>s.title),['Intake','Consultation','Handoff','Job information']);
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

test('shared checklist preserves original tasks and descriptions',()=>{
 const sql=fs.readFileSync('supabase/migrations/202611120008_sales_defaults.sql','utf8');
 const stored=JSON.parse(sql.split('$sales$')[1]);
 const actual=context.createLeadProcedure();
 assert.equal(stored.reduce((sum,step)=>sum+step.tasks.length,0),10);
 const originals=stored.flatMap(s=>s.tasks),tasks=JSON.parse(JSON.stringify(actual.flatMap(s=>s.tasks)));
 assert.equal(tasks.length,9);
 for(const task of originals){const moved=tasks.find(t=>t.id===(task.id==='lead-onsite-scope'?'lead-intake-project-details':task.id));assert.ok(moved.description.includes(task.description));}
 assert.equal(actual[3].tasks.length,5);
 assert.equal(actual[1].tasks.length,0);
});
test('unfinished shared information does not block handoff',()=>{
 const steps=context.createLeadProcedure();
 steps.slice(0,3).forEach(s=>{s.advanced=true;s.tasks.forEach(t=>t.completed=true);});
 assert.equal(context.leadProcedureReady(steps),true);
 assert.equal(steps[3].tasks.some(t=>t.completed),false);
});
