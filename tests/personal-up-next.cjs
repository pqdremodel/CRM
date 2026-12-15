const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const context={document:{addEventListener(){}}};
vm.createContext(context);
vm.runInContext(fs.readFileSync('project-progress.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('dashboard.js','utf8'),context);
vm.runInContext(fs.readFileSync('personal-up-next.js','utf8'),context);
test('personal queue shows one assigned task per job in saved order',()=>{
 const projects=[{id:'p1',status:'Ongoing',project_steps:[{advanced:false,tasks:[
  {id:'mine1',assigned_to:'me'}, {id:'mine2',assigned_to:'me'},
  {id:'other',assigned_to:'other'},{id:'none'},{id:'done',assigned_to:'me',completed:true}
 ]},{tasks:[{id:'future',assigned_to:'me'}]}]},
 {id:'p2',status:'Complete',project_steps:[{tasks:[{assigned_to:'me'}]}]}];
 const items=context.assignedReadyTasks(projects,'me');
 assert.deepEqual(Array.from(items,x=>x.task.id),['mine1']);
 assert.equal(context.assignedReadyTasks(projects,'unknown').length,0);
 projects[0].project_steps[0].tasks[0].completed=true;
 assert.deepEqual(Array.from(context.assignedReadyTasks(projects,'me'),x=>x.task.id),['mine2']);
 const another={id:'p3',project_steps:[{tasks:[{id:'another',assigned_to:'me'},{id:'later',assigned_to:'me'}]}]};
 assert.deepEqual(Array.from(context.assignedReadyTasks([...projects,another],'me'),x=>x.task.id),['mine2','another']);
 projects[0].project_steps[0].advanced=true;
 projects[0].project_steps[0].tasks.forEach(t=>t.completed=true);
 assert.deepEqual(Array.from(context.assignedReadyTasks(projects,'me'),x=>x.task.id),['future']);
});
test('unread conversations exclude other recipients and read messages, grouping latest per sender',()=>{
 const groups=context.unreadConversations([
  {id:'old',sender_id:'a',receiver_id:'me',is_read:false,created_at:'2026-11-10'},
  {id:'new',sender_id:'a',receiver_id:'me',is_read:false,created_at:'2026-11-11'},
  {id:'read',sender_id:'b',receiver_id:'me',is_read:true,created_at:'2026-11-11'},
  {id:'private',sender_id:'c',receiver_id:'someone-else',is_read:false,created_at:'2026-11-11'}
 ],'me');
 assert.equal(groups.length,1);assert.equal(groups[0].count,2);assert.equal(groups[0].latest.id,'new');
});
test('lead jobs queue assigned sales tasks instead of future project tasks',()=>{
 const jobs=[{id:'lead-job',awaiting_consultation:true,status:'Ongoing',
 sales_steps:[{tasks:[{id:'sales-mine',assigned_to:'me'},{id:'sales-later',assigned_to:'me'}]}],
 project_steps:[{tasks:[{id:'not-started',assigned_to:'me'}]}]}];
 assert.deepEqual(Array.from(context.assignedReadyTasks(jobs,'me'),x=>x.task.id),['sales-mine']);
 jobs[0].awaiting_consultation=false;
 assert.deepEqual(Array.from(context.assignedReadyTasks(jobs,'me'),x=>x.task.id),['not-started']);
});
