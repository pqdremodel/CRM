const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const context={document:{addEventListener(){}}};
vm.createContext(context);
vm.runInContext(fs.readFileSync('project-progress.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('dashboard.js','utf8'),context);
vm.runInContext(fs.readFileSync('personal-up-next.js','utf8'),context);
test('personal queue shows all ready tasks per job in saved order',()=>{
 const projects=[{id:'p1',status:'Ongoing',project_steps:[{advanced:false,tasks:[
  {id:'mine1',assigned_to:'me'}, {id:'mine2',assigned_to:'me'},
  {id:'other',assigned_to:'other'},{id:'none'},{id:'done',assigned_to:'me',completed:true}
 ]},{tasks:[{id:'future',assigned_to:'me'}]}]},
 {id:'p2',status:'Complete',project_steps:[{tasks:[{assigned_to:'me'}]}]}];
 const items=context.assignedReadyTasks(projects,'me');
 assert.deepEqual(Array.from(items,x=>x.task.id),['mine1','mine2']);
 assert.equal(context.assignedReadyTasks(projects,'unknown').length,0);
 projects[0].project_steps[0].tasks[0].completed=true;
 assert.deepEqual(Array.from(context.assignedReadyTasks(projects,'me'),x=>x.task.id),['mine2']);
 const another={id:'p3',project_steps:[{tasks:[{id:'another',assigned_to:'me'},{id:'later',assigned_to:'me'}]}]};
 assert.deepEqual(Array.from(context.assignedReadyTasks([...projects,another],'me'),x=>x.task.id),['mine2','another','later']);
 projects[0].project_steps[0].advanced=true;
 projects[0].project_steps[0].tasks.forEach(t=>t.completed=true);
 assert.deepEqual(Array.from(context.assignedReadyTasks(projects,'me'),x=>x.task.id),['future']);
});
function taskView(save, onSaved) {
    const element = tag => ({
        tag, children: [], attributes: {}, listeners: {},
        setAttribute(key, value) { this.attributes[key] = value; },
        addEventListener(event, handler) { this.listeners[event] = handler; },
        append(...nodes) { for (const node of nodes) { node.parent = this; this.children.push(node); } },
        replaceChildren(...nodes) { this.children = []; this.append(...nodes); },
        replaceWith(node) { node.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this), 1, node); },
        remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); },
        querySelectorAll(tag) {
            return this.children.flatMap(child => child.tag === tag ? [child] : child.querySelectorAll(tag));
        }
    });
    const container = element('div');
    const refresh = element('button');
    const calls = [];
    const page = vm.createContext({
        document: {
            addEventListener() {}, createElement: element,
            getElementById: id => id === 'up-next-tasks' ? container : id === 'up-next-refresh' ? refresh : element('div')
        },
        supabaseClient: { from(table) {
            const call = {table, filters: []};
            calls.push(call);
            return {
                update(changes) { call.changes = changes; return this; },
                eq(key, value) { call.filters.push([key, value]); return this; },
                select(columns) { call.columns = columns; return this; },
                single() { return save(call); }
            };
        } },
        window: { addEventListener() {} }
    });
    for (const file of ['project-progress.js', 'dashboard.js', 'personal-up-next.js']) {
        vm.runInContext(fs.readFileSync(file, 'utf8'), page);
    }
    const queue = page.startPersonalUpNext({id:'me', email:'alex@pqdremodels.com'}, onSaved);
    return {queue, container, refresh, calls, page};
}
test('Assigned to you groups by project ID with ordered links and refreshes the task counts', () => {
    const {queue, container} = taskView();
    const tasks = [
        {id:'scope & cost', title:'Review scope'},
        {id:'other', title:'Call supplier', assigned_to:'other'},
        {id:'visit', title:'Schedule visit'},
        {id:'done', title:'Measure', completed:true}
    ];
    const projects = [
        {id:'a/b', project_name:'Kitchen', project_steps:[
            {title:'Planning', tasks}, {title:'Later', tasks:[{id:'future', title:'Install'}]}
        ]},
        {id:'second', project_name:'Kitchen', project_steps:[{title:'Review', tasks:[{id:'plans', title:'Check plans'}]}]}
    ];
    queue.setProjects(projects);
    assert.equal(container.children.length, 2);
    const [first, second] = container.children;
    const [heading, step, list] = first.children;
    assert.equal(heading.children[0].textContent, 'Kitchen');
    assert.equal(heading.children[0].href, 'project.html?id=a%2Fb');
    assert.equal(heading.children[1].textContent, '2 tasks');
    assert.equal(step.textContent, 'Pre-Construction · Step 1 · Planning');
    assert.equal(list.tag, 'ul');
    const links = list.children.map(row => row.children[1]);
    assert.deepEqual(links.map(link => link.textContent), ['Review scope', 'Schedule visit']);
    assert.deepEqual(links.map(link => link.href), [
        'project.html?id=a%2Fb&task=scope%20%26%20cost#project-task-list',
        'project.html?id=a%2Fb&task=visit#project-task-list'
    ]);
    assert.equal(second.children[0].children[1].textContent, '1 task');
    tasks[0].completed = tasks[2].completed = true;
    queue.setProjects(projects);
    assert.equal(container.children.length, 1);
    assert.equal(container.children[0].children[0].children[0].href, 'project.html?id=second');
    queue.setProjects([]);
    assert.equal(container.children[0].className, 'up-next-empty');
});
test('dashboard checks only the selected task, keeps hidden steps and saves the latest revision', async () => {
    const job = {id:'k', project_name:'Kitchen', checklist_revision:4, awaiting_consultation:true,
        sales_steps:[
            {kind:'shared', tasks:[{id:'info', project_notes:'Keep'}]},
            {title:'Intake', assigned_to:'me', tasks:[
                {id:'other', assigned_to:'someone'}, {id:'call', title:'Call', project_notes:'Keep this too'},
                {id:'visit', title:'Visit'}
            ]},
            {tasks:[{id:'future', assigned_to:'me'}]}
        ]};
    const saved = [];
    const {container, queue, refresh, calls} = taskView(
        call => ({data:{...call.changes, checklist_revision:job.checklist_revision + 1}}),
        () => saved.push(context.projectOverview(job).done)
    );
    queue.setProjects([job]);
    const [call, visit] = container.querySelectorAll('input');
    assert.equal(call.type, 'checkbox');
    assert.equal(call.attributes['aria-label'], 'Mark Call complete for Kitchen');
    call.checked = true;
    const saving = call.listeners.change();
    assert.ok(refresh.disabled && visit.disabled);
    assert.equal(container.querySelectorAll('p')[0].attributes['data-saving'], 'true');
    assert.equal(job.sales_steps[1].tasks[1].completed, undefined);
    await saving;
    assert.equal(calls[0].table, 'clients');
    assert.deepEqual(calls[0].filters, [['id','k'],['checklist_revision',4]]);
    assert.equal(calls[0].columns, 'sales_steps,checklist_revision');
    assert.deepEqual(Object.keys(calls[0].changes), ['sales_steps']);
    assert.equal(job.sales_steps[0].tasks[0].project_notes, 'Keep');
    assert.equal(job.sales_steps[1].tasks[0].completed, undefined);
    assert.equal(job.sales_steps[1].tasks[1].project_notes, 'Keep this too');
    assert.equal(job.sales_steps[1].tasks[1].completed, true);
    assert.equal(container.querySelectorAll('input').length, 1);
    assert.equal(container.querySelectorAll('span')[0].textContent, '1 task');
    const next = container.querySelectorAll('input')[0];
    next.checked = true;
    await next.listeners.change();
    assert.deepEqual(calls[1].filters[1], ['checklist_revision',5]);
    assert.deepEqual(saved, [1,2]);
    assert.equal(job.sales_steps[1].advanced, undefined);
    assert.equal(container.children[0].className, 'up-next-empty');
    assert.equal(refresh.disabled, false);
});
test('dashboard restores failed checks and can retry without reverting other checklist fields', async () => {
    const job = {id:'j', status:'Project Completion', checklist_revision:7,
        completion_steps:[{tasks:[{title:'Final walkthrough', assigned_to:'me', completed:false}]}]};
    let attempts = 0;
    const {queue,container,refresh} = taskView(call => {
        attempts++;
        if (attempts === 1) throw new Error('offline');
        if (attempts === 2) return {error:{code:'PGRST116'}};
        return {data:{...call.changes, checklist_revision:8}};
    });
    queue.setProjects([job]);
    const box = container.querySelectorAll('input')[0];
    for (const expected of [/connection/, /Refresh/]) {
        box.checked = true;
        await box.listeners.change();
        assert.equal(box.checked, false);
        assert.equal(box.disabled, false);
        assert.equal(refresh.disabled, false);
        assert.equal(container.querySelectorAll('p')[0].attributes['data-saving'], 'false');
        assert.match(container.querySelectorAll('p')[0].textContent, expected);
        assert.equal(job.completion_steps[0].tasks[0].completed, false);
    }
    box.checked = true;
    await box.listeners.change();
    assert.equal(job.completion_steps[0].tasks[0].not_applicable, false);
    assert.equal(job.completion_steps[0].tasks[0].completed, true);
    assert.equal(job.status, 'Project Completion');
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
 assert.deepEqual(Array.from(context.assignedReadyTasks(jobs,'me'),x=>x.task.id),['sales-mine','sales-later']);
 jobs[0].awaiting_consultation=false;
 assert.deepEqual(Array.from(context.assignedReadyTasks(jobs,'me'),x=>x.task.id),['not-started']);
});

test('phase owners see only their open work, including existing jobs without owner fields', () => {
    const checklist = id => [{tasks:[{id},{id:'finished',completed:true}]},{tasks:[{id:'later'}]}];
    const jobs = [
        {awaiting_consultation:true, sales_steps:[{kind:'shared',tasks:[{id:'info'}]}, ...checklist('lead')], project_steps:checklist('future')},
        {status:'Ongoing',project_steps:checklist('pre')},
        {status:'Production',production_steps:checklist('build'),project_steps:checklist('past')},
        {status:'Project Completion',completion_steps:checklist('close')},
        {status:'Warranty',warranty_steps:checklist('service')},
        {status:'Completed',project_steps:checklist('closed')}
    ];
    const queue = email => Array.from(context.assignedReadyTasks(jobs,'uid',email), row => row.task.id);
    assert.deepEqual(queue('VAL@pqdremodels.com'), ['lead']);
    assert.deepEqual(queue('alex@pqdremodels.com'), ['pre']);
    assert.deepEqual(queue('vadim@pqdremodels.com'), ['build','close']);
    assert.deepEqual(queue(undefined), []);
    jobs[4].phase_assignments = {warranty:{assigned_to:'uid', assigned_name:'Chris'}};
    assert.deepEqual(queue('chris@example.com'), ['service']);
});

test('project, step and task exceptions apply in order and can be removed or replaced', () => {
    const job = {status:'Ongoing', project_steps:[
        {tasks:[{id:'a',assigned_to:'sam',assigned_name:'Sam',project_notes:'Keep me'},{id:'b',assigned_to:null}]},
        {tasks:[{id:'c',completed:true}]}
    ]};
    const other = structuredClone(job);
    const phase = context.projectPhase(job);
    function assign(...args) { Object.assign(job, context.assignmentChanges(job,phase,...args)); }
    function queue(id) { return Array.from(context.assignedReadyTasks([job],id,id+'@pqdremodels.com'), row => row.task.id); }
    assert.deepEqual(queue('alex'), ['b']);
    assign(null,null,'val@pqdremodels.com','Val',false);
    assert.deepEqual(queue('val'), ['b']);
    assert.deepEqual(queue('sam'), ['a']);
    assign(0,null,'chris','Chris',false);
    assert.deepEqual(queue('chris'), ['b']);
    assert.deepEqual(queue('val'), []);
    assign(0,1,null,null);
    assert.deepEqual(queue('chris'), []);
    assign(0,1,undefined);
    assert.deepEqual(queue('chris'), ['b']);
    assign(0,null,'chris','Chris',true);
    assert.deepEqual(queue('chris'), ['a','b']);
    assign(null,null,'vadim@pqdremodels.com','Vadim',true);
    assert.deepEqual(queue('vadim'), ['a','b']);
    assert.equal(job.project_steps[0].tasks[0].project_notes,'Keep me');
    assert.equal(job.project_steps[1].tasks[0].completed,true);
    assign(null,null,undefined);
    assert.deepEqual(queue('alex'), ['a','b']);
    assert.equal(other.project_steps[0].tasks[0].assigned_to,'sam');
    assert.equal(other.phase_assignments, undefined);
});

test('a cancelled animation never rolls back a saved checkoff, and reduced motion skips it', async () => {
    for (const reduced of [false, true]) {
        const job = {id:'job', checklist_revision:1, project_steps:[{tasks:[{id:'task',title:'Call'}]}]};
        let saved = 0, animations = 0;
        const {queue, container, refresh, page} = taskView(
            call => ({data:{...call.changes, checklist_revision:2}}), () => saved++
        );
        page.window.matchMedia = () => ({matches:!reduced});
        page.document.removeEventListener = () => {};
        queue.setProjects([job]);
        container.children[0].animate = () => {
            animations++;
            return {finished:Promise.reject(new Error('Animation cancelled'))};
        };
        const box = container.querySelectorAll('input')[0];
        box.checked = true;
        await box.listeners.change();
        assert.equal(animations, reduced ? 0 : 1);
        assert.equal(saved, 1);
        assert.equal(job.project_steps[0].tasks[0].completed, true);
        assert.equal(container.children[0].className, 'up-next-empty');
        assert.equal(refresh.disabled, false);
    }
});

test('unread cards keep projects separate for the same sender, including general messages', () => {
    const messages = ['A', 'B', null, 'A'].map((project_id,i) => ({
        id:i, sender_id:'alex', receiver_id:'me', is_read:false, created_at:String(i), project_id
    }));
    const groups = context.unreadConversations(messages,'me');
    assert.deepEqual(Array.from(groups, group => [group.latest.project_id,group.latest.id,group.count]),
        [['A',3,2],[null,2,1],['B',1,1]]);
});
