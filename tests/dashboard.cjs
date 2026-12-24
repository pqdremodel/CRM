const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const context = { document: { addEventListener() {} } };
vm.createContext(context);
vm.runInContext(fs.readFileSync('project-progress.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('dashboard.js', 'utf8'), context);
const overview = context.projectOverview;
test('dashboard uses saved completion and explicit step advancement', () => {
    const project = { status: 'Ongoing', project_steps: [
        { title: 'Review', tasks: [{ completed: true }, { completed: true }] },
        { title: 'Confirm', tasks: [{ completed: false }] }
    ] };
    const first = overview(project);
    assert.equal(first.done, 2); assert.equal(first.percent, 67);
    assert.equal(first.index, 0); assert.equal(first.nextTask, undefined);
    project.project_steps[0].advanced = true;
    assert.equal(overview(project).index, 1);
    assert.equal(overview(project).nextTask.completed, false);
});
test('missing procedures and completed projects do not invent tasks', () => {
    const blank = overview({});
    assert.equal(blank.tasks.length, 0); assert.equal(blank.percent, 0);
    assert.equal(blank.step, undefined);
    assert.equal(overview({ status: 'Complete' }).complete, true);
});

test('active projects shows the entire team across phases independently of the personal queue', async () => {
    const jobs = Array.from({length:6}, (_, i) => ({
        id:i, status:'Ongoing', project_steps:[{title:'Design',tasks:[{title:'Review scope'}]}]
    }));
    jobs.push({id:7,awaiting_consultation:true,sales_steps:[{title:'Intake',tasks:[{title:'Schedule visit'}]}]},
        {id:8,status:'Project Completion',completion_steps:[{title:'Walkthrough',tasks:[{title:'Visit site'}]}]},
        {id:9,status:'Complete'});
    let init;
    const elements = {};
    const element = () => ({
        style:{setProperty(k,v){this[k]=v;}},dataset:{},children:[],append(...items){this.children.push(...items);},
        replaceChildren(){this.children=[];},setAttribute(key,value){this[key]=value;},addEventListener(){}
    });
    const query = {select(){return this;},order(){return this;},range(){return {data:jobs};}};
    const messages = {...query,eq(){return this;},range(){return {data:[]};}};
    const page = vm.createContext({
        document:{querySelectorAll(){return [];},addEventListener(event,fn){if(event==='app:init')init=fn;},createElement:element,
            getElementById(id){return elements[id] ||= element();}},
        window:{addEventListener(){}}, requireAuth:async()=>({id:'alex',email:'alex@pqdremodels.com',getDisplayName:()=> 'Alex'}),
        loadWorkspaceActivity(){},startMeetingReminders:()=>({refresh(){}}),
        loadDemoConversations:async()=>[],supabaseClient:{from:table=>table==='messages' ? messages : query},console
    });
    for (const file of ['presentation.js','project-progress.js','project-colors.js','personal-up-next.js','dashboard.js']) vm.runInContext(fs.readFileSync(file,'utf8'),page);
    await init();
    assert.equal(elements['load-status'],undefined);
    assert.equal(elements['load-error'].hidden,true);
    assert.match(elements['refresh-time'].textContent,/Updated/);
    const cards = elements['project-list'].children;
    assert.equal(cards.length,8);
    assert.equal(new Set(cards.map(card => card.style['--project-color'])).size,8);
    for (const [i, task] of elements['up-next-tasks'].children.entries()) {
        assert.equal(task.style['--project-color'], cards[i].style['--project-color']);
    }
    assert.equal(cards[0].children[0].children[1]['aria-hidden'],'true');
    assert.equal(elements['up-next-tasks'].children.length,6);
    assert.equal(cards[6].children.at(-1).textContent,'Val · Schedule visit');
    assert.equal(cards[7].children[1].textContent,'Phase 4 of 5 · Project Completion');
    assert.equal(cards[7].children.at(-1).textContent,'Vadim · Visit site');
});
test('finished project procedure enters ongoing phase without invented tasks',()=>{
 const project={project_steps:[{advanced:true,tasks:[{completed:true}]},{tasks:[{completed:true}]}]};
 assert.equal(overview(project).ongoingProject,true);
 assert.equal(overview(project).complete,false);
 assert.equal(overview(project).nextTask,undefined);
 project.project_steps[1].tasks[0].completed=false;assert.equal(overview(project).ongoingProject,false);
 project.project_steps[1].tasks[0].completed=true;project.awaiting_consultation=true;assert.equal(overview(project).ongoingProject,false);
});
test('completion phase remains active rather than marking the entire project completed',()=>{
 const result=overview({status:'Project Completion',project_steps:[{tasks:[{completed:true}]}]});
 assert.equal(result.phaseLabel,'PROJECT COMPLETION');assert.equal(result.complete,false);
});
test('completion progress uses completion tasks without replacing original procedure',()=>{
 const project={status:'Project Completion',project_steps:[{tasks:[{completed:true}]}],completion_steps:[{title:'Prepare',tasks:[{title:'Gift',completed:false}]}]};
 const result=overview(project);assert.equal(result.percent,0);assert.equal(result.nextTask.title,'Gift');assert.equal(result.ongoingProject,false);
});
