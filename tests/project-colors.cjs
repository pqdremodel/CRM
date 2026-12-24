const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function directory(nodes = [], supabaseClient) {
    const context = vm.createContext({supabaseClient, console, document:{
        querySelectorAll(selector) {
            const key = selector === '[data-color-project]' ? 'colorProject' : 'projectLabel';
            return nodes.filter(node => key in node.dataset);
        }
    }});
    vm.runInContext(fs.readFileSync('project-colors.js','utf8'),context);
    return context.projectColors;
}
function element() {
    return {dataset:{},style:{setProperty(k,v){this[k]=v;}, removeProperty(k){delete this[k];}}};
}
const projects = Array.from({length:31}, (_,i) => ({
    id:'project-'+i, project_name:'Kitchen', created_at:'2026-01-01', status:'Production'
}));

test('same phase and name, different colors across all jobs, independent of display order', () => {
    const first = directory(), second = directory();
    first.buildDirectory(projects);
    second.buildDirectory([{id:'new',created_at:'2026-12-01'}, ...projects.slice().reverse().map(row =>
        ({...row,project_name:'Renamed', status:'Warranty'}))]);
    const colors = projects.map(p => first.color(p.id));
    assert.equal(new Set(colors).size,projects.length);
    assert.equal(new Set(projects.map(p => first.badge(p.id))).size,projects.length);
    assert.deepEqual(colors,projects.map(p => second.color(p.id)));
    assert.ok(!colors.includes(first.color(null)));
});

test('shared initials get unique badges across views, including demos and late arrivals', () => {
    const card = element(), task = element();
    const colors = directory([card]);
    colors.paint(card, 'b');
    colors.buildDirectory([
        {id:'b', project_name:'Cedar Heights'},
        {id:'a', project_name:'DEMO — Cedar House'},
        {id:'c', project_name:'Birch'}
    ]);
    colors.paint(task,'b');
    assert.equal(colors.badge('a'), 'CH');
    assert.equal(colors.badge('b'), 'CH2');
    assert.equal(colors.badge('c'), 'BI');
    assert.equal(card.style['--project-badge'], '"CH2"');
    assert.equal(card.style['--project-fill'], task.style['--project-fill']);
    assert.equal(card.style['--project-badge'], task.style['--project-badge']);
    colors.paint(card, null);
    assert.equal(card.style['--project-badge'], undefined);
    assert.equal(card.style['--project-fill'], undefined);
});

test('reminders and labels loaded early match later project cards, with neutral unlinked items', () => {
    const reminder = element(), title = element(), card = element();
    const colors = directory([reminder,title,card]);
    colors.paint(reminder,projects[0].id);
    colors.label(title,projects[0].id);
    colors.buildDirectory(projects);
    colors.paint(card,projects[0].id);
    assert.equal(title.textContent,'Kitchen');
    assert.equal(card.style['--project-color'],reminder.style['--project-color']);
    assert.notEqual(card.style['--project-color'],colors.color(null));
    colors.paint(card,null);
    assert.equal(card.style['--project-color'],undefined);
    assert.equal(colors.color(null),colors.color('unknown'));
});

test('calendar and message directory pages share a single paginated lookup', async () => {
    const calls=[];
    const jobs = Array.from({length:505},(_,n)=>({id:String(n)}));
    const colors=directory([], {from(){return {
        select(){return this;},order(){return this;},
        range(a,b){calls.push(a);return {data:jobs.slice(a,b+1)};}
    };}});
    await Promise.all([colors.load(),colors.load()]);
    assert.deepEqual(calls,[0,500]);
    assert.notEqual(colors.color('504'),colors.color(null));
});

test('calendar events match their project, including multiple meetings and an unlinked event', async () => {
    let init, options, rendered;
    const jobs = projects.slice(0,2);
    const events = [jobs[0].id, jobs[1].id, jobs[0].id, null].map((project_id, id) =>
        ({project_id, id, title:'Visit', start_time:'2026-07-02T09:00:00Z'}));
    const page = vm.createContext({
        document:{
            addEventListener(type,fn){if(type === 'app:init') init=fn;},
            getElementById(id){return id==='calendar-load-error' ? null : {};},
            querySelectorAll(){return [];}
        },
        window:{innerWidth:390},
        requireAuth:async()=>({getDisplayName(){},getAvatarUrl(){}}),
        FullCalendar:{Calendar:class {constructor(el,config){options=config;} render(){}}},
        supabaseClient:{from(){return {
            select(){return this;},order(){return this;},range(){return {data:jobs};},
            gte(){return this;},lte(){return {data:events};}
        };}},console
    });
    for(const file of ['presentation.js','project-colors.js','meeting-up-next.js','calendar.js']) vm.runInContext(fs.readFileSync(file,'utf8'),page);
    await init();
    await options.events({},entries=>rendered=entries,assert.fail);
    const colors=directory();
    colors.buildDirectory(jobs);
    assert.deepEqual(Array.from(rendered,entry=>entry.color),events.map(event=>colors.color(event.project_id)));
    assert.deepEqual(Array.from(rendered,entry=>entry.title),['KI · Visit','KI2 · Visit','KI · Visit','Visit']);
    assert.equal(new Set(rendered.map(event=>event.color)).size,3);
});
