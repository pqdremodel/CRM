const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const entry = {id:'checkoff', project_id:'job', actor_id:'me', task_id:'t', kind:'task_completed', item_name:'Inspect'};
function sample(status = 'Ongoing', field = 'project_steps') {
    return {id:'job', status, awaiting_consultation:status === 'Lead', checklist_revision:5,
        [field]:[{title:'Review', tasks:[
            {id:'t', title:'Inspect', completed:true, assigned_to:'me', project_notes:'Keep'},
            {id:'other', completed:true}
        ]}]};
}
function setup(rows = [entry], conflict = false) {
    const writes = [];
    const elements = {};
    const element = () => ({
        children:[], append(...items){this.children.push(...items);},
        replaceChildren(){this.children = [];}, setAttribute(){}
    });
    const context = vm.createContext({
        document:{createElement:element, getElementById(id){return elements[id] ||= element();}},
        historyAction:element,
        supabaseClient:{from(table) {
            const filters = {};
            return {
                select(){return this;}, order(){return this;},
                eq(key,value){filters[key] = value; return this;},
                is(key,value){return this.eq(key,value);},
                neq(){return this;},
                range(start,end) {
                    assert.equal(table, 'crm_activity');
                    const filtered = rows.filter(row => Object.entries(filters).every(([key,value]) =>
                        (row[key] ?? null) === value));
                    return {data:filtered.slice(start,end+1)};
                },
                update(changes){
                    assert.equal(table,'clients');
                    writes.push({changes,filters});
                    return this;
                },
                single(){
                    return conflict ? {error:{code:'PGRST116'}} : {data:{...writes.at(-1).changes, checklist_revision:6}};
                }
            };
        }}
    });
    for (const file of ['presentation.js','project-progress.js','workspace-activity.js']) {
        vm.runInContext(fs.readFileSync(file, 'utf8'),context);
    }
    return {context, writes, elements};
}

test('Undo reverses one saved checkoff in each procedure and keeps notes, ownership and sibling tasks', async () => {
    for (const [status,field] of [['Lead','sales_steps'],['Ongoing','project_steps'],['Production','production_steps'],
        ['Project Completion','completion_steps'],['Warranty','warranty_steps']]) {
        const job = sample(status,field);
        if (status === 'Lead') job.sales_steps.unshift({kind:'shared', tasks:[{id:'address'}]});
        const {context,writes} = setup([{...entry, actor_id:'other',id:'theirs'}, {...entry,kind:'message_sent',id:'message'},entry]);
        assert.equal(await context.reopenActivityTask(entry,[job],'me'),true);
        assert.deepEqual(writes[0].filters,{id:'job',checklist_revision:5});
        assert.deepEqual(Object.keys(writes[0].changes),[field]);
        assert.equal(job.checklist_revision,6);
        const [task,sibling] = job[field].at(-1).tasks;
        assert.equal(task.completed,false);
        assert.equal(task.project_notes,'Keep');
        assert.equal(task.assigned_to,'me');
        assert.equal(sibling.completed,true);
        assert.equal(await context.reopenActivityTask(entry,[job],'me'),false);
        assert.equal(writes.length,1);
    }
});

test('Undo ignores teammates, missing or ambiguous tasks and past steps or phases', async () => {
    const {context,writes} = setup();
    for (const change of [{actor_id:'other'}, {kind:'meeting_completed'}, {task_id:null}, {retracted_at:'earlier'}]) {
        assert.equal(await context.reopenActivityTask({...entry,...change},[sample()],'me'),false);
    }
    for (const change of [{status:'Closed'}, {status:'Production'}, {warranty_steps:sample().project_steps},
        {project_steps:[{advanced:true,tasks:[{id:'t',completed:true}]}]}]) {
        assert.equal(await context.reopenActivityTask(entry,[{...sample(),...change}],'me'),false);
    }
    assert.equal(writes.length,0);
});

test('a newer completion, retracted checkoff or changed revision cannot overwrite the checklist',async () => {
    const job = sample();
    for (const rows of [[], [{...entry,id:'new'},entry]]) {
        const {context,writes} = setup(rows);
        assert.equal(await context.reopenActivityTask(entry,[job],'me'),false);
        assert.equal(writes.length,0);
    }
    const {context} = setup([entry],true);
    await assert.rejects(context.reopenActivityTask(entry,[job],'me'),{code:'PGRST116'});
    assert.deepEqual(job,sample());
});

test('only the latest personal completion has an Undo action, including when Show all is needed',async () => {
    const other = {...entry,actor_id:'other'};
    const {context,elements} = setup([other,other,other,entry,{...entry,id:'old',task_id:'other'}]);
    let clicked;
    await context.loadWorkspaceActivity({userId:'me',projects:[sample()],undo:row=>clicked=row});
    const undo = elements['recent-activity-undo'];
    assert.equal(undo.hidden,true);
    assert.equal(undo.onclick,null);
    elements['recent-activity-toggle'].onclick();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(undo.hidden,false);
    assert.equal(undo.disabled,false);
    assert.match(undo.title,/Undo completion of Inspect/);
    assert.match(elements['recent-activity-status'].textContent,/Inspect/);
    undo.onclick();
    assert.equal(clicked.id,'checkoff');
    elements['recent-activity-toggle'].onclick();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(undo.hidden,true);
    assert.equal(undo.onclick,null);
});
