const {test}=require('node:test'), assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync('presentation.js','utf8')+fs.readFileSync('meeting-up-next.js','utf8');
const now=Date.parse('2026-11-12T18:00:00Z');
const event=(id,minutes)=>({id,title:'Consultation',start_time:new Date(now+minutes*60000).toISOString()});
test('30 minute boundary, overdue priority, acknowledgment and rescheduling',()=>{
 const c={};vm.createContext(c);vm.runInContext(source,c);
 const due=event('due',30), later=event('later',31), overdue=event('overdue',-60);
 let ack={[c.meetingReminderKey(due)]:true};
 assert.deepEqual(Array.from(c.dueMeetingReminders([due,later,overdue],ack,now),e=>e.id),['overdue','due']);
 assert.equal(c.dueMeetingReminders([later],{},now+60000).length,1);
 const yesterday=event('yesterday',-1440);
 assert.equal(c.dueMeetingReminders([yesterday],{},now).length,1);
 assert.equal(c.dueMeetingReminders([yesterday],{[c.meetingReminderKey(yesterday)]:true},now).length,0);
 assert.notEqual(c.meetingReminderKey(due),c.meetingReminderKey(event('due',20)));
});
test('compact meeting layout clears only after all reminders are acknowledged and persists',async()=>{
 function node(tag,text,className){return {tag,text,className,children:[],hidden:false,append(...xs){this.children.push(...xs)},replaceChildren(...xs){this.children=xs},addEventListener(name,fn){this[name]=fn}};}
 const host=node(),columns=node(),stored=new Map();
 columns.classList={toggle(name,on){columns.compact=on}};
 const meetings=[event('one',10),event('two',20)];
 class Clock extends Date {constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const query={select(){return this},gte(){return this},lte(){return this},order(){return this},range(){return Promise.resolve({data:meetings,error:null})}};
 const c={Date:Clock,document:{getElementById:()=>host,querySelector:()=>columns,addEventListener(){}},window:{addEventListener(){}},localStorage:{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)},dashboardNode:node,supabaseClient:{from:()=>query},setInterval(){},clearInterval(){},console};
 vm.createContext(c);vm.runInContext(source,c);
 await c.startMeetingReminders({id:'me'}).refresh();assert.equal(columns.hidden,false);assert.equal(columns.compact,true);
 host.children.find(n=>n.tag==='article').children.find(n=>n.tag==='button').click();assert.equal(columns.hidden,false);assert.equal(columns.compact,true);
 host.children.filter(n=>n.tag==='article').find(n=>!n.className.includes('acknowledged')).children.find(n=>n.tag==='button').click();
 assert.equal(columns.hidden,false);assert.equal(columns.compact,false);assert.equal(host.children.length,2);assert.ok(host.children.every(n=>n.className.includes('is-acknowledged')));
 await c.startMeetingReminders({id:'me'}).refresh();assert.equal(columns.hidden,false);
 await c.startMeetingReminders({id:'other'}).refresh();assert.equal(columns.hidden,false);assert.equal(columns.compact,true);
});

test('meeting addresses include unit and full location, with encoded Google Maps query',()=>{
 const c={};vm.createContext(c);vm.runInContext(source,c);
 const address=c.meetingAddress({address:JSON.stringify({street:'123 Main St',unit:'Suite #2',city:'Portland',state:'OR',zip:'97201'})});
 assert.equal(address,'123 Main St, Suite #2, Portland, OR 97201');
 assert.equal(new URL(c.meetingMapsUrl(address)).searchParams.get('query'),address);
 assert.equal(c.meetingAddress({address:'123 Plain St'}),'123 Plain St');
 assert.equal(c.meetingAddress({address:'{}',location:'Saved location'}),'Saved location');
 assert.equal(c.meetingAddress({}),'');
});

test('completed meetings leave home only when all three departure checks are complete',()=>{
 const c={};vm.createContext(c);vm.runInContext(source,c);
 for(const checks of [undefined,[],[true,true],[true,false,true],[true,true,true]]) {
  const meeting={...event('visit',-10),meeting_workspace:{completed_at:new Date(now).toISOString(),checks}};
  assert.equal(c.dueMeetingReminders([meeting],{},now).length,checks?.length===3&&checks.every(Boolean)?0:1);
 }
 assert.equal(c.dueMeetingReminders([{...event('visit',-10),meeting_workspace:{checks:[true,true,true]}}],{},now).length,1);
});
test('meetings default to one hour and preserve an explicit valid end time',()=>{
 const c={};vm.createContext(c);vm.runInContext(source,c);
 const meeting=event('visit',0);
 assert.equal(c.meetingEndTime(meeting).getTime(),now+3600000);
 assert.equal(c.meetingEndTime({...meeting,end_time:new Date(now+5400000).toISOString()}).getTime(),now+5400000);
 assert.equal(c.meetingEndTime({...meeting,end_time:'invalid'}).getTime(),now+3600000);
});
