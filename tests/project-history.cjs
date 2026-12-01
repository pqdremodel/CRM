const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const context={document:{addEventListener(){}}};
vm.createContext(context);vm.runInContext(fs.readFileSync('project-history.js','utf8'),context);
test('history explains task completion, reopening, uploads, and recipients',()=>{
 for(const [kind,verb] of Object.entries({task_completed:'completed',task_reopened:'reopened',message_sent:'sent a message to',file_uploaded:'uploaded'})){
 assert.equal(context.activityLabel({actor_name:'Sam',kind,item_name:'Example'}),`Sam ${verb} Example`);
 }
});

vm.runInContext(fs.readFileSync('history-links.js','utf8'),context);
test('history uses stable IDs and leaves unlinked demo records without a conversation URL',()=>{
 assert.equal(context.historyDestination({task_id:'t 1',project_id:'p1'}),'project.html?id=p1&task=t%201#project-task-list');
 assert.equal(context.historyDestination({message_id:'m1'}),'messages.html?message=m1');
 assert.equal(context.historyDestination({kind:'message_sent',actor_id:null}),null);
});
