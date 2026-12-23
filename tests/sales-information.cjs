const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
class El {
 constructor(tag){this.dataset={};this.tag=tag;this.children=[];this.listeners={};this.value='';}
 append(...items){this.children.push(...items);}
 replaceChildren(){this.children=[];}
 setAttribute(){}
 addEventListener(e,fn){this.listeners[e]=fn;}
 querySelectorAll(selector){return this.children.flatMap(el=>[...(selector.split(',').includes(el.tag)?[el]:[]),...el.querySelectorAll(selector)]);}
}
function setup(failure=false,note="Original",revision){
 const host=new El('section'),linkedNotes=new El('section'),calls=[],events={};
 const steps=[{id:'intake',tasks:[{id:'schedule',completed:true}]},{id:'info',kind:'shared',tasks:[{id:'contact',title:'Record Client Information',completed:false,project_notes:note,assigned_to:'person'}]}];
 const win={addTaskAssignment:(card,task,save,inherited)=>{win.assignment={save,inherited};},confirm:()=>true,addEventListener:(e,fn)=>events[e]=fn,dispatchEvent:e=>events[e.type]?.(e)};
 const context={window:win,location:{search:''},URLSearchParams,CustomEvent:class{constructor(type,props){this.type=type;Object.assign(this,props);}},Option:class extends El{constructor(text,value){super('option');this.textContent=text;this.value=value;}},
 document:{createElement:tag=>new El(tag),getElementById:id=>id==='visit-job-notes'?linkedNotes:null},supabaseClient:{from(){const q={update(value){calls.push({value,filters:[]});return q;},eq(...filter){calls.at(-1).filters.push(filter);return q;},select(){return q;},async single(){return failure?{error:{code:'PGRST116'}}:{data:{...calls.at(-1).value,...(revision == null ? {} : {checklist_revision:revision+calls.length})}};}};return q;}}};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync('project-progress.js','utf8'),context);
 vm.runInContext(fs.readFileSync('sales-information.js','utf8'),context);
 win.mountSalesInformation({id:'job',sales_steps:steps,checklist_revision:revision},host);
 return {host,linkedNotes,calls,steps,win};
}
test('shared status saves only job snapshot and preserves stage progress and notes',async()=>{
 const s=setup(),select=s.host.querySelectorAll('select')[0];select.value='in_progress';await select.listeners.change();
 const call=s.calls[0];assert.equal(call.value.sales_steps[1].tasks[0].information_status,'in_progress');
 assert.equal(call.value.sales_steps[1].tasks[0].completed,false);assert.equal(call.value.sales_steps[1].tasks[0].project_notes,'Original');
 assert.equal(call.value.sales_steps[0].tasks[0].completed,true);assert.ok(call.filters.some(f=>f[0]==='sales_steps'));
 const complete=s.host.querySelectorAll('select')[0];complete.value='complete';await complete.listeners.change();assert.equal(s.calls[1].value.sales_steps[1].tasks[0].completed,true);
});
test('failed shared note saves retain draft for retry',async()=>{
 const s=setup(true),input=s.host.querySelectorAll('textarea')[0];input.value='New job notes';input.listeners.input();
 await s.host.querySelectorAll('button').find(b=>b.textContent==='Save notes').listeners.click();
 assert.equal(s.host.querySelectorAll('textarea')[0].value,'New job notes');
 assert.equal(s.steps[1].tasks[0].project_notes,'Original');
});

test('completion button toggles without expanding the item',async()=>{
 const s=setup(),button=s.host.querySelectorAll('button')[0];let stopped=false,prevented=false;
 await button.listeners.click({preventDefault(){prevented=true;},stopPropagation(){stopped=true;}});
 assert.ok(stopped && prevented);assert.equal(s.calls[0].value.sales_steps[1].tasks[0].completed,true);
 await s.host.querySelectorAll('button')[0].listeners.click({preventDefault(){},stopPropagation(){}});
 assert.equal(s.calls[1].value.sales_steps[1].tasks[0].completed,false);
});
test('meeting save flushes unsaved checklist notes',async()=>{
 const s=setup(),input=s.host.querySelectorAll('textarea')[0];input.value='Measured kitchen';input.listeners.input();
 assert.equal(await s.host.savePendingNotes(),true);
 assert.equal(s.calls[0].value.sales_steps[1].tasks[0].project_notes,'Measured kitchen');
});

test('Notes section mirrors labeled checklist drafts and saved notes',async()=>{
 const s=setup();
 assert.equal(s.linkedNotes.querySelectorAll('label')[0].textContent,'Record Client Information');
 assert.equal(s.linkedNotes.querySelectorAll('textarea')[0].value,'Original');
 const input=s.host.querySelectorAll('textarea')[0];input.value='Updated contact details';input.listeners.input();
 assert.equal(s.linkedNotes.querySelectorAll('textarea')[0].value,'Updated contact details');
 assert.equal(s.linkedNotes.querySelectorAll('small')[0].textContent,'Not yet saved');
 await s.host.savePendingNotes();
 assert.equal(s.linkedNotes.querySelectorAll('small')[0].textContent,'');
 input.value='';input.listeners.input();assert.equal(s.linkedNotes.hidden,true);
});

test('editing linked notes updates the checklist and saves the same job note',async()=>{
 const s=setup(),input=s.linkedNotes.querySelectorAll('textarea')[0];
 input.value='Edited from Notes';input.listeners.input();
 assert.equal(s.host.querySelectorAll('textarea')[0].value,'Edited from Notes');
 assert.equal(s.host.hasPendingNotes(),true);
 await s.host.savePendingNotes();
 assert.equal(s.calls[0].value.sales_steps[1].tasks[0].project_notes,'Edited from Notes');
 assert.equal(s.host.hasPendingNotes(),false);
});
test('deleting linked note requires confirmation and preserves its task',async()=>{
 const s=setup();
 s.win.confirm=()=>false;s.linkedNotes.querySelectorAll('button')[0].listeners.click();
 assert.equal(s.host.querySelectorAll('textarea')[0].value,'Original');
 s.win.confirm=()=>true;s.linkedNotes.querySelectorAll('button')[0].listeners.click();
 assert.equal(s.host.querySelectorAll('textarea')[0].value,'');
 await s.host.savePendingNotes();
 assert.equal(s.calls[0].value.sales_steps[1].tasks[0].project_notes,'');
 assert.equal(s.calls[0].value.sales_steps[1].tasks[0].title,'Record Client Information');
 assert.equal(s.linkedNotes.hidden,true);
});

test('checklist suggestions stay hidden from Notes until actual text is entered',async()=>{
 const demo='Demo consultation: verify measurements onsite, photograph existing conditions, and confirm selections with the client.';
 for(const text of [demo,'Scope:\n'+demo]){
 const s=setup(false,text);
 assert.equal(s.linkedNotes.hidden,true);assert.equal(s.linkedNotes.querySelectorAll('textarea').length,0);
 const checklist=s.host.querySelectorAll('textarea')[0];assert.equal(checklist.value,'');assert.ok(checklist.placeholder.includes('Verify measurements'));
 checklist.value='Actual site notes';checklist.listeners.input();
 assert.equal(s.linkedNotes.hidden,false);assert.equal(s.linkedNotes.querySelectorAll('textarea')[0].value,'Actual site notes');
 await s.host.savePendingNotes();
 assert.equal(s.calls[0].value.sales_steps[1].tasks[0].project_notes,'Actual site notes');
 }
});

test('shared assignments inherit the Lead owner and advance the job revision for the next edit',async()=>{
 const {win,calls,host}=setup(false,'Keep this note',7);
 assert.equal(win.assignment.inherited.assigned_to,'val@pqdremodels.com');
 await win.assignment.save(undefined,null);
 const task=calls[0].value.sales_steps[1].tasks[0];
 assert.equal(task.assigned_to,undefined);
 assert.equal(task.project_notes,'Keep this note');
 assert.deepEqual(calls[0].filters,[['id','job'],['checklist_revision',7]]);
 const select=host.querySelectorAll('select')[0];
 select.value='in_progress';
 await select.listeners.change();
 assert.deepEqual(calls[1].filters,[['id','job'],['checklist_revision',8]]);
 assert.equal(calls[1].value.sales_steps[1].tasks[0].information_status,'in_progress');
});
