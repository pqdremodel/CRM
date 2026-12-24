const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

const ctx=vm.createContext({document:{addEventListener(){},createElement:tag=>({tag})}});
for (const file of ['presentation','project-progress','workspace-search','contacts']) {
    vm.runInContext(fs.readFileSync(file+'.js','utf8'),ctx);
}
const {clientRecords,crmDisplay,workspaceSearch,projectOverview}=vm.runInContext('({clientRecords,crmDisplay,workspaceSearch,projectOverview})',ctx);
test('client grouping uses linked IDs and CRM lifecycle rules, independent of names and addresses',()=>{
    const jobs=['Ongoing','Completed','Closed','Cancelled','Project Completion','Warranty','Ongoing'].map((status,i)=>({
        id:i,client_id:'a',status,awaiting_consultation:i===6,address:'Work site '+i,client_name:'Example'
    }));
    jobs.push({id:7,client_id:'b',client_name:'Example',status:'Ongoing'});
    const groups=clientRecords.group(jobs);
    assert.deepEqual(Array.from(groups.get('a').ongoing,j=>j.id),[0,4,5]);
    assert.deepEqual(Array.from(groups.get('a').previous,j=>j.id),[1,2,3]);
    assert.equal(groups.get('a').leads[0].id,6);
    assert.equal(groups.get('b').ongoing.length,1);
});
test('contact search uses home address and phone, and keeps multiple projects under one client',()=>{
    const person={id:'a',name:'Renée Sample',phone:'(360) 555-0100',home_address:'10 Example Way',email:'sample@example.invalid'};
    for(const term of ['renee','example way','3605550','sample@']) assert.ok(clientRecords.matches(person,term));
    const data={projects:[1,2].map(id=>({id,client_id:'a',address:'Jobsite Road'})),clients:[person],tasks:[],leads:[],meetings:[]};
    const hits=workspaceSearch.find(data,'Example Way');
    assert.equal(hits.Clients.length,1);
    assert.equal(hits.Clients[0].href,'contacts.html?id=a');
    assert.equal(workspaceSearch.find(data,'Jobsite Road').Clients.length,0);
    assert.equal(crmDisplay.contactLink('phone',person.phone).href,'tel:'+person.phone);
    assert.equal(crmDisplay.contactLink('email',person.email).href,'mailto:'+person.email);
    assert.equal(crmDisplay.contactLink('email',null).tag,'span');
});
test('initialization copies owners while project-level history and exceptions remain independent',()=>{
    for(const phase of vm.runInContext('procedurePhases',ctx)){
        const step={assigned_to:'s',assigned_name:'Step owner',tasks:[{id:'task',assigned_to:'t',assigned_name:'Task owner'}]};
        const job={phase_assignments:{},[phase.field]:[structuredClone(step)]};
        const [copy]=job[phase.field];
        step.tasks[0].assigned_to='new';
        assert.equal(projectOverview(job,phase).owner.assigned_to,'t');
        delete copy.tasks[0].assigned_to;
        assert.equal(projectOverview(job,phase).owner.assigned_to,'s');
        delete copy.assigned_to;
        assert.equal(projectOverview(job,phase).owner.assigned_name,phase.owner||null);
    }
});

test('shared phones or emails flag possible duplicates without merging names or IDs',()=>{
    const people=[
        {id:1,name:'Sample',phone:'+1 (360) 555-0101'},
        {id:2,name:'Other',phone:'3605550101',email:'a@example.invalid'},
        {id:3,name:'Sample',email:'A@example.invalid'},
        {id:4,name:'Sample'}
    ];
    assert.deepEqual([...clientRecords.duplicateIds(people)].sort(),[1,2,3]);
    assert.equal(people.length,4);
});

test('all three directories use the same five accessible action icons in order',()=>{
    for (const file of ['contacts.html','clients.html','leads.html']) {
        const html=fs.readFileSync(file,'utf8');
        const toolbar=html.split('class="top-bar clients-toolbar">')[1].split('</header>')[0];
        const buttons=[...toolbar.matchAll(/<button [^>]*aria-label="([^"]+)"[^>]*>/g)];
        assert.deepEqual(buttons.map(m=>m[1].split(' ')[0]),['Search','Refresh','Filter','Sort','Add']);
        for (const [,panel] of toolbar.matchAll(/aria-controls="([^"]+)"/g)) {
            assert.equal(html.split('id="'+panel+'"').length,2);
        }
    }
});

test('directory search matches across project, client, address and current step',()=>{
    vm.runInContext(fs.readFileSync('directory.js','utf8'),ctx);
    const row={name:'West Kitchen',client:'Renée Example',record:{address:{street:'12 Elm Street'}},
        phase:'Pre-Construction',step:'Review budget'};
    for(const term of ['WEST','renee kitchen','elm 12','budget','  ']) assert.ok(ctx.directoryMatches(row,term));
    assert.equal(ctx.directoryMatches(row,'kitchen garage'),false);
});
