const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
class Element {
    constructor(tag = 'div') { this.style = {}; this.tag = tag; this.children = []; this.listeners = {}; this.dataset = {}; this.disabled = false; this.hidden = false; this.value = ''; this.textContent = ''; this.classList = { add() {}, remove() {} }; }
    append(...items) { items.forEach(item => { item.parentNode = this; this.children.push(item); }); }
    insertBefore(item, before) { item.remove(); item.parentNode = this; this.children.splice(this.children.indexOf(before), 0, item); }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this); this.parentNode = null; }
    cloneNode() { const copy = new Element(this.tag); copy.className = this.className; return copy; }
    getBoundingClientRect() { return { top: 0, left: 0, width: 500, height: 80 }; }
    animate() {}
    replaceChildren(...items) { this.children = []; this.append(...items); }
    setAttribute() {}
    addEventListener(event, fn) { this.listeners[event] = fn; }
    querySelectorAll(selector) { const tags = selector.split(',').map(s => s.trim()); return this.children.flatMap(c => [...(tags.includes(c.tag) || tags.some(t => t.startsWith('.') && c.className?.split(' ').includes(t.slice(1))) ? [c] : []), ...c.querySelectorAll(selector)]); }
    querySelector(selector) { return this.querySelectorAll(selector)[0]; }
    get lastElementChild() { return this.children.at(-1); }
    closest(selector) { return selector === '.' + this.className ? this : null; }
    setPointerCapture() {}
    focus() {}
    reportValidity() { return true; }
    after(item) { this.nextElementSibling = item; }
    showModal() { this.open = true; }
    close() { this.open = false; }
}
const seed = [{ id: 's1', title: 'Planning', tasks: [{ id: 't1', title: 'Confirm scope', description: 'Confirm the requested scope.', template: 'Hello [[FirstName]],\nPlease confirm.' }] }];
async function setup(file, { failure = false, conflict = false, projectSteps = seed, defaults = seed, projectId = null, taskId = null, leadDefaults = false, completionDefaults = false, completionMode = false, search = '', defaultsRow, job } = {}) {
    const elements = {}, calls = [];
    const el = id => elements[id] ||= new Element();
    let init;
    const events = {}; let hit = null;
    const document = { body: new Element(), getElementById: el, createElement: tag => new Element(tag), elementFromPoint: () => hit, addEventListener: (name, fn) => { events[name] = fn; if (name === 'app:init') init = fn; } };
    document.body.dataset = {procedure:completionDefaults?'completion':leadDefaults?'lead':'project'};
    const row = defaultsRow ?? { steps: defaults, revision: 1, lead_steps: defaults, lead_revision: 1, completion_steps:defaults, completion_revision:1 };
    const form = el('workflow-form'); form.append(el('workflow-save'), el('workflow-add'), el('workflow-steps'));
    const record = structuredClone(job || {id:'project1',project_steps: projectSteps,...(completionMode ? {status:'Project Completion',completion_steps:projectSteps} : {})});
    const client = { from(table) {
        const call = { table, filters: [] }; calls.push(call);
        const query = {
            select(fields) { call.fields = fields; return query; }, update(value) { call.update = value; return query; },
            eq(...args) { call.filters.push(args); return query; }, is(...args) { call.filters.push(args); return query; },
            order() { return Promise.resolve({data:[{id:'alex-id',email:'alex@pqdremodels.com'},{id:'sam-id',first_name:'Sam',last_name:'Kuksa'}]}); },
            async single() {
                if (failure) return { error: { message: 'Offline' } };
                if (call.update && conflict) return { error: { code: 'PGRST116' } };
                if (table === 'project_defaults') {
                    if (call.update) Object.assign(row, structuredClone(call.update));
                    const selected = call.fields.split(',').map(field => field.trim());
                    if (selected.some(field => !(field in row))) return { error: { code: '42703' } };
                    return { data: Object.fromEntries(selected.map(field => [field, structuredClone(row[field])])) };
                }
                if (call.update) {
                    Object.assign(record,structuredClone(call.update));
                    if (record.checklist_revision) record.checklist_revision++;
                }
                return { data: structuredClone(record) };
            }
        }; return query;
    } };
    const context = { document, supabaseClient: client, requireAuth: async () => ({ getDisplayName: () => 'Tester', getAvatarUrl: () => '' }),
        URLSearchParams, window: { location: { search: taskId ? '?task=' + taskId : (projectId ? '?project=' + projectId : search) }, addEventListener() {}, confirm: () => true, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, matchMedia: () => ({ matches: false }) }, crypto: require('node:crypto').webcrypto, console: { error() {} } };
    vm.createContext(context);
    vm.runInContext(fs.readFileSync('project-progress.js','utf8'), context);
    vm.runInContext(fs.readFileSync('lead-dialog.js','utf8'),context);
    vm.runInContext(fs.readFileSync('task-assignment.js','utf8'), context);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
    if (init) await init(); else context.window.loadProjectChecklist(structuredClone(record));
    const click = async element => { await element.listeners.click({ preventDefault() {}, stopPropagation() {} }); await new Promise(resolve => setImmediate(resolve)); };
    const submit = async () => { await form.listeners.submit({ preventDefault() {} }); };
    return { el, calls, click, submit, events, record, body: document.body, hit: value => { hit = value; } };
}
test('Settings opens five independent procedures in order and preserves existing defaults', async () => {
    const settings = fs.readFileSync(path.join(__dirname, '..', 'settings.html'), 'utf8');
    const list = settings.match(/<ol class="settings-procedures">([\s\S]*?)<\/ol>/)[1];
    const links = [...list.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)];
    assert.deepEqual(links.map(link => link[2]), ['Lead', 'Pre-Construction', 'Production', 'Project Completion', 'Warranty']);
    const row = { lead_steps: structuredClone(seed), lead_revision: 4, steps: structuredClone(seed), revision: 8 };
    const original = structuredClone(row);
    const prefixes = ['lead_', '', 'production_', 'completion_', 'warranty_'];
    for (const [index, [, href, name]] of links.entries()) {
        const url = new URL(href, 'http://localhost');
        const options = { search: url.search, leadDefaults: url.pathname === '/lead-defaults.html', defaultsRow: row };
        const prefix = prefixes[index];
        if (index >= 2) {
            row[prefix + 'steps'] = [];
            row[prefix + 'revision'] = 1;
        }
        const { el, calls, click, submit } = await setup('project-defaults.js', options);
        assert.equal(el('procedure-page-title').textContent, name + ' Procedure');
        assert.equal(calls[0].fields, prefix + 'steps,' + prefix + 'revision');
        if (index < 2) continue;
        assert.equal(el('workflow-count').textContent, '0 steps · 0 tasks');
        await click(el('workflow-edit'));
        await click(el('workflow-add'));
        const input = el('workflow-steps').querySelector('.workflow-step-name');
        input.value = name + ' checklist';
        input.listeners.input();
        await submit();
        const save = calls.at(-1);
        assert.deepEqual(Object.keys(save.update), [prefix + 'steps', prefix + 'revision']);
        assert.deepEqual(save.filters, [['id', true], [prefix + 'revision', 1]]);
        assert.equal(row[prefix + 'revision'], 2);
        const reopened = await setup('project-defaults.js', options);
        assert.equal(reopened.el('workflow-steps').querySelector('.workflow-step-name').textContent, input.value);
    }
    for (const [key, value] of Object.entries(original)) assert.deepEqual(row[key], value);
});

test('Project Completion opens the original procedure and saves edits to its own revision', async () => {
    const completion = JSON.parse(fs.readFileSync(path.join(__dirname, '../procedures/project-completion.json'), 'utf8'));
    const defaultsRow = {
        completion_steps: structuredClone(completion), completion_revision: 2,
        project_completion_steps: [], project_completion_revision: 1
    };
    const options = { search: '?procedure=project-completion', defaultsRow };
    const { el, calls, click, submit } = await setup('project-defaults.js', options);
    assert.equal(el('workflow-count').textContent, '4 steps · 13 tasks');
    assert.equal(el('workflow-steps').querySelectorAll('.workflow-template').filter(t => !t.hidden).length, 4);
    await click(el('workflow-edit'));
    const name = el('workflow-steps').querySelector('.workflow-step-name');
    name.value = 'Revised preparation';
    name.listeners.input();
    await submit();
    assert.deepEqual(calls.at(-1).filters, [['id', true], ['completion_revision', 2]]);
    assert.equal(defaultsRow.completion_revision, 3);
    assert.deepEqual(defaultsRow.project_completion_steps, []);
    assert.equal(defaultsRow.project_completion_revision, 1);
    completion[0].title = name.value;
    assert.deepEqual(defaultsRow.completion_steps, completion);
    const reopened = await setup('project-defaults.js', options);
    assert.equal(reopened.el('workflow-steps').querySelector('.workflow-step-name').textContent, name.value);
});

test('a workspace with only project_completion fields keeps reading and saving those fields', async () => {
    const defaultsRow = { project_completion_steps: structuredClone(seed), project_completion_revision: 5 };
    const { el, click, submit, calls } = await setup('project-defaults.js', { search: '?procedure=project-completion', defaultsRow });
    assert.equal(el('workflow-count').textContent, '1 step · 1 task');
    await click(el('workflow-edit'));
    await submit();
    assert.deepEqual(calls.at(-1).filters, [['id', true], ['project_completion_revision', 5]]);
    assert.equal(defaultsRow.project_completion_revision, 6);
    assert.equal(defaultsRow.completion_steps, undefined);
});

test('an unknown template cannot open or overwrite Pre-Construction', async () => {
    const { calls, el } = await setup('project-defaults.js', { search: '?procedure=unknown' });
    assert.equal(calls.length, 0);
    assert.match(el('workflow-message').textContent, /Unknown procedure/);
});

test('template edits add, remove and save while keeping step order fixed', async () => {
    const { el, calls, click, submit } = await setup('project-defaults.js');
    await click(el('workflow-edit'));
    await click(el('workflow-add'));
    let input = el('workflow-steps').children[1].querySelector('.workflow-step-name'); input.value = 'Closeout'; input.listeners.input();
    assert.equal(el('workflow-steps').children[1].children[0].querySelectorAll('button').length, 1);
    await submit();
    const saved = calls.at(-1);
    assert.equal(saved.update.steps[1].title, 'Closeout');
    assert.equal(saved.update.steps[0].tasks[0].title, 'Confirm scope');
    assert.equal(saved.update.steps[0].tasks[0].description, seed[0].tasks[0].description);
    assert.equal(saved.update.steps[0].tasks[0].template, seed[0].tasks[0].template);
    assert.equal(saved.update.revision, 2);
    assert.equal(saved.filters.find(([key]) => key === 'revision')[1], 1);
    await click(el('workflow-edit'));
    await click(el('workflow-steps').children[1].children[0].querySelectorAll('button')[0]);
    await submit();
    assert.equal(calls.at(-1).update.steps.length, 1);
});
test('template conflict preserves unsaved edits and reports error', async () => {
    const { el, submit, click } = await setup('project-defaults.js', { conflict: true });
    await click(el('workflow-edit'));
    const input = el('workflow-steps').querySelector('.workflow-step-name'); input.value = 'My edit'; input.listeners.input();
    await submit();
    assert.match(el('workflow-message').textContent, /Another teammate/);
    assert.equal(el('workflow-dirty').textContent, 'Unsaved changes');
    assert.equal(el('workflow-save').disabled, false);
});
test('load failures never enable a blank template for saving', async () => {
    const { el, calls } = await setup('project-defaults.js', { failure: true });
    assert.match(el('workflow-message').textContent, /could not be loaded/);
    assert.equal(calls.some(call => call.update), false);
});
test('project completion writes an independent snapshot and guards stale data', async () => {
    const { el, calls } = await setup('project-checklist.js');
    const checkbox = el('project-task-list').querySelector('input'); checkbox.checked = true; checkbox.listeners.change();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls[0].update.project_steps[0].tasks[0].completed, true);
    assert.equal(seed[0].tasks[0].completed, undefined);
    assert.equal(calls[0].filters.find(([key]) => key === 'project_steps')[1], JSON.stringify(seed));
    assert.equal(el('project-task-count').textContent, '1/1 complete');
});
test('failed completion restores checkbox and shows retry guidance', async () => {
    const { el } = await setup('project-checklist.js', { failure: true });
    const checkbox = el('project-task-list').querySelector('input'); checkbox.checked = true; checkbox.listeners.change();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(el('project-task-list').querySelector('input').checked, false);
    assert.match(el('project-task-message').textContent, /Unable to save/);
});
test('older projects can explicitly adopt defaults; empty snapshots stay empty', async () => {
    const { el, click, calls } = await setup('project-checklist.js', { projectSteps: null });
    assert.equal(el('apply-project-defaults').hidden, false);
    await click(el('apply-project-defaults'));
    assert.equal(calls[1].filters.find(([key]) => key === 'project_steps')[1], null);
    assert.equal(el('apply-project-defaults').hidden, true);
    const empty = await setup('project-checklist.js', { projectSteps: [] });
    assert.equal(empty.el('apply-project-defaults').hidden, true);
    assert.equal(empty.calls.length, 0);
});

test('defaults are read-only until edit is selected and cancel discards adjustments', async () => {
    const { el, calls, click, submit } = await setup('project-defaults.js');
    assert.equal(el('workflow-steps').querySelectorAll('input').length, 0);
    assert.equal(el('workflow-steps').querySelectorAll('textarea').length, 0);
    assert.equal(el('workflow-save').hidden, true);
    await submit();
    assert.equal(calls.some(call => call.update), false);
    await click(el('workflow-edit'));
    const title = el('workflow-steps').querySelector('.workflow-step-name');
    title.value = 'Unsaved rename'; title.listeners.input();
    await click(el('workflow-cancel'));
    assert.equal(el('workflow-steps').querySelectorAll('textarea').length, 0);
    await click(el('workflow-edit'));
    assert.equal(el('workflow-steps').querySelector('.workflow-step-name').value, 'Planning');
    await submit();
    assert.equal(el('workflow-save').hidden, true);
    assert.equal(el('workflow-steps').querySelectorAll('input').length, 0);
});

test('dragging tasks supports same-step ordering, cross-step and empty-step moves without losing details', async () => {
    const defaults = [
        { id: 's1', title: 'First', tasks: [seed[0].tasks[0], { id: 't2', title: 'Second task' }, { id: 't3', title: 'Third task' }] },
        { id: 's2', title: 'Empty step', tasks: [] }
    ];
    const { el, click, calls, submit, events, hit, body } = await setup('project-defaults.js', { defaults });
    await click(el('workflow-edit'));
    const move = (stepIndex, taskIndex, targetStep, beforeTask) => {
        hit(null);
        const handles = el('workflow-steps').children[stepIndex].querySelectorAll('button').filter(b => b.className === 'workflow-drag-handle');
        handles[taskIndex].listeners.pointerdown({ button: 0, pointerId: 1, clientX: 100, clientY: 200 });
        events.pointermove({ pointerId: 1, clientX: 120, clientY: 200, preventDefault() {} });
        assert.equal(el('workflow-steps').dataset.dragging, 'true');
        assert.equal(body.children.length, 1);
        assert.equal(el('workflow-steps').querySelectorAll('.workflow-drag-placeholder').length, 1);
        const zone = el('workflow-steps').querySelectorAll('div').find(b => b.dataset.stepId === targetStep && b.dataset.beforeTaskId === beforeTask);
        hit(zone);
        events.pointermove({ pointerId: 1, clientX: 130, clientY: 220, preventDefault() {} });
        assert.equal(zone.parentNode.children[zone.parentNode.children.indexOf(zone) - 1].className, 'workflow-drag-placeholder');
        events.pointerup({ pointerId: 1, clientX: 120, clientY: 200 });
        assert.equal(el('workflow-steps').dataset.dragging, 'false');
    };
    move(0, 0, 's1', ''); // Move first task to end.
    move(0, 2, 's1', 't2'); // Move it back before the first task.
    move(0, 1, 's1', 't2'); // Self-drop is a no-op.
    move(0, 0, 's2', ''); // Move full task into an empty step.
    await submit();
    const saved = calls.at(-1).update.steps;
    assert.equal(saved[0].tasks.map(t => t.id).join(','), 't2,t3');
    assert.equal(saved[1].tasks[0].id, 't1');
    assert.equal(saved[1].tasks[0].description, seed[0].tasks[0].description);
    assert.equal(saved[1].tasks[0].template, seed[0].tasks[0].template);
    assert.equal(saved.map(s => s.id).join(','), 's1,s2');
});

test('procedure shows one step and requires explicit advancement after completing all tasks', async () => {
    const projectSteps = [
        { id: 's1', title: 'First', tasks: [{ id: 'a', title: 'One' }, { id: 'b', title: 'Two' }] },
        { id: 's2', title: 'Second', tasks: [{ id: 'c', title: 'Three' }] }
    ];
    const { el, click, calls } = await setup('project-checklist.js', { projectSteps });
    const list = el('project-task-list');
    const next = () => list.querySelectorAll('button').find(b => b.textContent === 'Next step →');
    assert.equal(list.querySelectorAll('h4').length, 1);
    assert.equal(list.querySelectorAll('input').length, 2);
    assert.equal(next(), undefined);
    for (let index = 0; index < 2; index++) {
        const checkbox = list.querySelectorAll('input')[index];
        checkbox.checked = true; checkbox.listeners.change();
        await new Promise(resolve => setImmediate(resolve));
        if (index === 0) assert.equal(next(), undefined);
    }
    assert.equal(list.querySelector('h4').textContent, '1. First');
    assert.ok(next());
    await click(next());
    assert.equal(list.querySelector('h4').textContent, '2. Second');
    assert.equal(list.querySelectorAll('input').length, 1);
    assert.equal(calls.at(-1).update.project_steps[0].advanced, true);
    const reload = await setup('project-checklist.js', { projectSteps: calls.at(-1).update.project_steps });
    assert.equal(reload.el('project-task-list').querySelector('h4').textContent, '2. Second');
    const last = list.querySelector('input'); last.checked = true; last.listeners.change();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(next(), undefined);
    assert.ok(list.querySelectorAll('p').some(p => p.textContent.includes('Pre-Construction complete')));
});
test('empty steps can advance and failed advancement keeps the current step', async () => {
    const projectSteps = [{ id: 's1', title: 'Empty', tasks: [] }, { id: 's2', title: 'Next', tasks: [] }];
    const { el, click } = await setup('project-checklist.js', { projectSteps, failure: true });
    await click(el('project-task-list').querySelector('button'));
    assert.equal(el('project-task-list').querySelector('h4').textContent, '1. Empty');
    assert.match(el('project-task-message').textContent, /Unable to save/);
});

test('job procedure editor saves only its project and preserves completion and advancement', async () => {
    const projectSteps = [{ id: 's1', title: 'Job plan', advanced: true, tasks: [{ id: 't1', title: 'Measured', completed: true, description: 'Job notes', template: 'Job email' }] }];
    const { el, calls, submit } = await setup('project-defaults.js', { projectId: 'job-123', projectSteps });
    assert.equal(el('workflow-save').hidden, false);
    assert.equal(el('procedure-back').href, 'project.html?id=job-123');
    const title = el('workflow-steps').querySelector('.workflow-step-name'); title.value = 'Custom job plan'; title.listeners.input();
    await submit();
    const saved = calls.at(-1);
    assert.equal(saved.table, 'clients');
    assert.deepEqual(saved.filters.find(([key]) => key === 'id'), ['id', 'job-123']);
    assert.equal(saved.filters.find(([key]) => key === 'project_steps')[1], JSON.stringify(projectSteps));
    assert.equal(saved.update.project_steps[0].title, 'Custom job plan');
    assert.equal(saved.update.project_steps[0].advanced, true);
    assert.equal(saved.update.project_steps[0].tasks[0].completed, true);
    assert.equal(saved.update.project_steps[0].tasks[0].template, 'Job email');
    assert.equal(calls.some(call => call.table === 'project_defaults'), false);
});
test('job procedure cancellation and stale saves never overwrite stored progress', async () => {
    const { el, click, calls, submit } = await setup('project-defaults.js', { projectId: 'job-123', conflict: true });
    const title = el('workflow-steps').querySelector('.workflow-step-name'); title.value = 'My edit'; title.listeners.input();
    await submit();
    assert.match(el('workflow-message').textContent, /changed the procedure/);
    assert.equal(el('workflow-steps').querySelector('.workflow-step-name').value, 'My edit');
    await click(el('workflow-cancel'));
    await click(el('workflow-edit'));
    assert.equal(el('workflow-steps').querySelector('.workflow-step-name').value, 'Planning');
    assert.equal(calls.filter(call => call.update).length, 1);
    assert.equal(calls.some(call => call.table === 'project_defaults'), false);
});

test('return to previous step saves position, preserves completion, and allows forward navigation again', async () => {
    const projectSteps = [
        { id: 's1', title: 'First', advanced: true, tasks: [{ id: 'a', title: 'Done', completed: true }] },
        { id: 's2', title: 'Second', tasks: [{ id: 'b', title: 'Pending' }] }
    ];
    const { el, click, calls } = await setup('project-checklist.js', { projectSteps });
    const list = el('project-task-list');
    await click(list.querySelectorAll('button').find(b => b.textContent === '← Return to previous step'));
    assert.equal(list.querySelector('h4').textContent, '1. First');
    assert.equal(list.querySelector('input').checked, true);
    assert.equal(list.querySelectorAll('button').some(b => b.textContent === '← Return to previous step'), false);
    const saved = calls.at(-1).update.project_steps;
    assert.equal(saved[0].tasks[0].completed, true);
    assert.equal(saved[1].tasks[0].completed, undefined);
    const reload = await setup('project-checklist.js', { projectSteps: saved });
    assert.equal(reload.el('project-task-list').querySelector('h4').textContent, '1. First');
    await click(list.querySelectorAll('button').find(b => b.textContent === 'Next step →'));
    assert.equal(list.querySelector('h4').textContent, '2. Second');
});

async function openOwners(page, template=false) {
    const {el,click} = page;
    const dialog = el('project-edit-menu');
    await click(el(template ? 'workflow-assign' : 'project-edit-toggle'));
    if (!template) await click(dialog.querySelectorAll('.procedure-option')[2]);
    assert.equal(dialog.open,true);
    assert.equal(dialog.querySelectorAll('input').length,0);
    const controls = () => dialog.querySelectorAll('.owner-choice');
    const names = () => controls().map(button => button.children[0].textContent);
    const choose = async (index,name) => {
        await click(controls()[index]);
        const options = dialog.querySelectorAll('.owner-option');
        assert.ok(options.every(option=>!/^Assigned to |^Inherit |^Use default/.test(option.textContent)));
        const pick = options.filter(option=>option.textContent===name);
        assert.equal(pick.length,1);
        await click(pick[0]);
    };
    return {dialog,choose,names,save:()=>click(dialog.querySelector('.assignment-save')),
        undo:()=>click(dialog.querySelector('.assignment-undo')),cancel:()=>click(dialog.querySelector('.procedure-close'))};
}

test('task changes survive project checkoffs and an explicit Unassigned choice', async () => {
    const page = await setup('project-checklist.js');
    const {el,calls,record} = page;
    let owners = await openOwners(page);
    await owners.choose(2,'Alex');
    await owners.save();
    assert.equal(record.project_steps[0].tasks[0].assigned_to,'alex-id');
    const checkbox=el('project-task-list').querySelector('input');
    checkbox.checked=true;checkbox.listeners.change();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls.at(-1).update.project_steps[0].tasks[0].assigned_to,'alex-id');
    assert.equal(calls.at(-1).update.project_steps[0].tasks[0].completed,true);
    owners = await openOwners(page);
    await owners.choose(2,'Unassigned');
    await owners.save();
    assert.equal(record.project_steps[0].tasks[0].unassigned,true);
    assert.equal(seed[0].tasks[0].assigned_to,undefined);
});
test('conflicting assignment save preserves the draft and the saved record',async()=>{
    const page = await setup('project-checklist.js',{conflict:true});
    const owners = await openOwners(page);
    await owners.choose(0,'Sam Kuksa');
    await owners.save();
    assert.equal(owners.dialog.open,true);
    assert.deepEqual(owners.names(),Array(3).fill('Sam Kuksa'));
    assert.equal(page.record.phase_assignments,undefined);
    assert.match(owners.dialog.querySelector('.procedure-feedback').textContent,/changed elsewhere/);
    await owners.cancel();
    assert.deepEqual((await openOwners(page)).names(),Array(3).fill('Alex'));
});

test('history links preview completed earlier tasks without changing saved step', async () => {
    const steps=[{id:'s1',title:'Earlier',advanced:true,tasks:[{id:'old',title:'Finished',completed:true}]},{id:'s2',title:'Current',tasks:[{id:'now',title:'Current task'}]}];
    const {el,calls,click} = await setup('project-checklist.js',{projectSteps:steps,taskId:'old'});
    assert.equal(el('project-task-list').querySelector('h4').textContent,'1. Earlier');
    assert.equal(el('project-task-list').querySelector('input').disabled,true);
    assert.equal(calls.length,0);
    const back=el('project-task-list').querySelectorAll('button').find(b=>b.textContent==='Back to current step');
    await click(back);
    assert.equal(el('project-task-list').querySelector('h4').textContent,'2. Current');
    assert.equal(calls.length,0);
    assert.equal(steps[0].advanced,true);
});

test('lead defaults save their own fields without changing project defaults', async () => {
    const {el,calls,click,submit}=await setup('project-defaults.js',{leadDefaults:true});
    await click(el('workflow-edit'));
    await submit();
    const saved=calls.find(call=>call.update);
    assert.ok(saved.update.lead_steps);
    assert.equal(saved.update.steps,undefined);
    assert.equal(saved.update.lead_revision,2);
    assert.ok(saved.filters.some(([field,value])=>field==='lead_revision' && value===1));
});

test('task notes save only the project snapshot and preserve template text', async () => {
    const { el, calls, click } = await setup('project-checklist.js');
    const list=el('project-task-list');
    const input=list.querySelector('textarea');
    input.value='Confirm access through side gate.';input.listeners.input();
    await click(list.querySelectorAll('button').find(button=>button.textContent==='Save notes'));
    const write=calls.find(call=>call.update);
    assert.equal(write.table,'clients');
    assert.equal(write.update.project_steps[0].tasks[0].project_notes,input.value);
    assert.equal(write.update.project_steps[0].tasks[0].description,seed[0].tasks[0].description);
    assert.equal(seed[0].tasks[0].project_notes,undefined);
});
test('failed task note saves keep the draft available for retry', async () => {
    const { el, click } = await setup('project-checklist.js',{conflict:true});
    const input=el('project-task-list').querySelector('textarea');input.value='Keep my draft';input.listeners.input();
    await click(el('project-task-list').querySelectorAll('button').find(button=>button.textContent==='Save notes'));
    assert.equal(el('project-task-list').querySelector('textarea').value,'Keep my draft');
    assert.match(el('project-task-message').textContent,/changed elsewhere/);
});

test('Edit opens three separate destinations and closes on Escape',async()=>{
    const {el,click} = await setup('project-checklist.js');
    const dialog = el('project-edit-menu');
    await click(el('project-edit-toggle'));
    assert.equal(dialog.open,true);
    assert.deepEqual(dialog.querySelectorAll('strong').map(n=>n.textContent),['Active phase','Steps & tasks','Assignments']);
    assert.equal(dialog.querySelectorAll('.owner-choice').length,0);
    assert.equal(dialog.querySelectorAll('select').length,0);
    assert.equal(el('project-task-list').querySelectorAll('.assignment-tool').length,0);
    dialog.listeners.keydown({key:'Escape',preventDefault(){}});
    assert.equal(dialog.open,false);
});

test('project assignments cover every phase without switching the active phase or rewriting unrelated checklists',async()=>{
    const fields={sales:'sales_steps',project:'project_steps',production:'production_steps',completion:'completion_steps',warranty:'warranty_steps'};
    const job={id:'one',status:'Project Completion',checklist_revision:7,phase_assignments:{project:{assigned_to:'alex-id'}}};
    for(const key of Object.values(fields)) job[key]=structuredClone(seed);
    job.completion_steps[0].tasks[0].completed=true;
    job.completion_steps[0].tasks[0].project_notes='Keep';
    job.completion_steps[0].phase_default={assigned_to:'val',assigned_name:'Val'};
    const {el,calls,record,...rest}=await setup('project-checklist.js',{job});
    assert.equal(el('edit-project-procedure').href,'project-defaults.html?project=one&phase=completion');
    const owners=await openOwners({el,...rest});
    const phase=owners.dialog.querySelector('select');
    assert.equal(phase.value,'completion');
    for(const k of Object.keys(fields)){
        phase.value=k;phase.listeners.change();
        await owners.choose(0,'Sam Kuksa');
        await owners.choose(1,'Alex');
        await owners.choose(2,'Unassigned');
        assert.deepEqual(owners.names(),['Sam Kuksa','Alex','Unassigned']);
    }
    await owners.save();
    assert.equal(record.status,job.status);
    assert.equal(record.completion_steps[0].tasks[0].completed,true);
    assert.equal(record.completion_steps[0].tasks[0].project_notes,'Keep');
    assert.deepEqual(record.completion_steps[0].phase_default,job.completion_steps[0].phase_default);
    for(const [key,field] of Object.entries(fields)){
        assert.equal(record.phase_assignments[key].assigned_to,'sam-id');
        assert.equal(record[field][0].assigned_to,'alex-id');
        assert.equal(record[field][0].tasks[0].unassigned,true);
    }
    assert.equal(calls.filter(c=>c.update).length,1);
    assert.deepEqual(calls.at(-1).filters,[['id','one'],['checklist_revision',7]]);
    assert.equal(calls.at(-1).update.status,undefined);
    assert.equal(el('project-task-list').querySelector('.task-assignee').textContent,'Unassigned');
});

test('switching phases copies a missing checklist once and preserves existing work',async()=>{
    const job = {id:'one',status:'Ongoing',checklist_revision:1,phase_assignments:{},project_steps:seed,
        production_steps:null, completion_steps:[{title:'Review',tasks:[{title:'Photos',completed:true}]}]};
    const production = [{title:'Build',tasks:[{id:'start',title:'Site setup'}]}];
    async function change(target) {
        const {el,click,record,calls} = await setup('project-checklist.js',
            {job, defaultsRow:{production_steps:production}});
        await click(el('project-edit-toggle'));
        const panel = el('project-edit-menu');
        await click(panel.querySelector('.procedure-option'));
        panel.querySelector('select').value=target;
        await click(panel.querySelector('.btn-primary'));
        return {record,calls};
    }
    const first = await change('production');
    assert.equal(first.record.status,'Production');
    assert.deepEqual(first.record.production_steps,production);
    assert.deepEqual(first.record.project_steps,seed);
    const resumed = await change('completion');
    assert.equal(resumed.record.status,'Project Completion');
    assert.deepEqual(resumed.record.completion_steps,job.completion_steps);
    assert.equal(resumed.calls.some(c=>c.table==='project_defaults'),false);
});
test('Project Completion puts the phase return below the first step and the previous step there later', async () => {
    const steps = [...seed, {id:'s2', title:'Wrap up', tasks:[{id:'t2', title:'Photos'}]}];
    const first = await setup('project-checklist.js', {completionMode:true, projectSteps:steps});
    const list = first.el('project-task-list');
    const navigation = list.querySelector('.project-step-navigation');
    assert.ok(list.children.indexOf(navigation) > list.children.indexOf(list.querySelector('.project-procedure-step')));
    assert.equal(navigation.querySelector('button').textContent,'Return to Ongoing Project');
    const later = await setup('project-checklist.js', {completionMode:true, projectSteps:[
        {...steps[0],advanced:true,tasks:[{...steps[0].tasks[0],completed:true}]},steps[1]
    ]});
    const laterList = later.el('project-task-list');
    assert.equal(laterList.querySelector('.project-step-navigation').querySelector('button').textContent,'← Return to previous step');
    assert.equal(laterList.querySelectorAll('button').some(b => b.textContent === 'Return to Ongoing Project'), false);
});
test('ongoing projects can enter and return from completion without changing tasks',async()=>{
 const steps=[{id:'s',tasks:[{id:'t',title:'Done',completed:true}]}];
 const first=await setup('project-checklist.js',{projectSteps:steps});
 const clickByText = async (page,text) => page.click(page.el('project-task-list').querySelectorAll('button').find(b=>b.textContent===text));
 await clickByText(first,'Move to Project Completion →');
 assert.equal(first.record.status,'Project Completion');
 assert.deepEqual(first.record.project_steps,steps);
 assert.deepEqual(first.record.completion_steps,seed);
 const second=await setup('project-checklist.js',{job:first.record});
 await clickByText(second,'Return to Ongoing Project');
 assert.equal(second.record.status,'Ongoing');
 assert.deepEqual(second.record.project_steps,steps);
 assert.deepEqual(second.record.completion_steps,seed);
 const returned=await setup('project-checklist.js',{job:second.record});
 assert.equal(returned.el('project-task-list').querySelector('h3').textContent,'ONGOING PROJECT');
});

test('completion tasks save an independent snapshot and allow not applicable',async()=>{
 const {el,click,calls}=await setup('project-checklist.js',{completionMode:true});
 assert.ok(el('edit-project-procedure').href.includes('phase=completion'));
 await click(el('project-task-list').querySelectorAll('button').find(b=>b.textContent==='Mark not applicable'));
 assert.equal(calls.at(-1).update.completion_steps[0].tasks[0].not_applicable,true);
 assert.equal(calls.at(-1).update.project_steps,undefined);
});
test('completion default editor updates only completion fields',async()=>{
 const {el,click,submit,calls}=await setup('project-defaults.js',{completionDefaults:true});
 await click(el('workflow-edit'));await submit();
 const update=calls.find(c=>c.update)?.update;
 assert.ok(update.completion_steps);assert.equal(update.completion_revision,2);assert.equal(update.steps,undefined);assert.equal(update.lead_steps,undefined);
});

test('all five Settings templates cascade, undo, cancel and save assignments separately from structure',async()=>{
    for (const [prefix,options] of [
        ['lead_',{leadDefaults:true}],['',{}],['production_',{search:'?procedure=production'}],
        ['completion_',{search:'?procedure=project-completion'}],['warranty_',{search:'?procedure=warranty'}]
    ]) {
        const key=prefix+'steps';
        const defaultsRow={[key]:[...structuredClone(seed),{id:'s2',title:'Review',tasks:[{id:'t2',title:'Call'},{id:'t3',title:'Email'}]}],[prefix+'revision']:3};
        const page=await setup('project-defaults.js',{...options,defaultsRow});
        let owners=await openOwners(page,true);
        await owners.choose(0,'Alex');
        assert.deepEqual(owners.names(),Array(6).fill('Alex'));
        await owners.choose(5,'Unassigned');
        assert.deepEqual(owners.names(),['Alex','Alex','Alex','Alex','Alex','Unassigned']);
        await owners.choose(3,'Sam Kuksa');
        assert.deepEqual(owners.names(),['Alex','Alex','Alex','Sam Kuksa','Sam Kuksa','Sam Kuksa']);
        await owners.choose(0,'Alex');
        assert.deepEqual(owners.names(),Array(6).fill('Alex'));
        await owners.undo();
        await owners.choose(4,'Unassigned');
        assert.equal(page.calls.some(c=>c.update),false);
        await owners.save();
        assert.equal(defaultsRow[key][0].phase_default.assigned_to,'alex-id');
        assert.equal(defaultsRow[key][1].assigned_to,'sam-id');
        assert.equal(defaultsRow[key][1].tasks[0].unassigned,true);
        assert.equal(defaultsRow[key][1].tasks[1].assigned_to,undefined);
        assert.equal(defaultsRow[prefix+'revision'],4);
        assert.equal(page.calls.at(-1).table,'project_defaults');
        owners=await openOwners(page,true);
        assert.deepEqual(owners.names(),['Alex','Alex','Alex','Sam Kuksa','Unassigned','Sam Kuksa']);
        await owners.choose(0,'Unassigned');
        await owners.cancel();
        await page.click(page.el('workflow-edit'));
        assert.equal(page.el('workflow-assign').hidden,true);
        assert.equal(page.el('workflow-steps').querySelectorAll('.owner-choice').length,0);
        await page.submit();
        assert.equal(defaultsRow[key][0].phase_default.assigned_to,'alex-id');
        assert.equal(defaultsRow[key][1].assigned_to,'sam-id');
    }
});

test('removing the first step keeps phase ownership and step names wrap only in read mode', async () => {
    const defaultsRow = {steps:[{...seed[0],phase_default:{assigned_to:'sam-id',assigned_name:'Sam'}},
        {id:'s2',title:'Planning part two',tasks:[]}],revision:1};
    const {el,click,submit} = await setup('project-defaults.js',{defaultsRow});
    const list = el('workflow-steps');
    await click(el('workflow-edit'));
    const trash = list.querySelector('.remove-step');
    assert.equal(trash.textContent,'');
    assert.equal(trash.parentNode.parentNode.tag,'header');
    assert.equal(trash.title,'Remove step 1');
    await click(trash);
    const name = list.querySelector('.workflow-step-name');
    assert.equal(name.tag,'input');
    name.value='Planning '.repeat(18).trim();
    name.listeners.input();
    await submit();
    assert.equal(defaultsRow.steps[0].phase_default.assigned_to,'sam-id');
    assert.equal(list.querySelector('.workflow-step-name').tag,'p');
    assert.equal(list.querySelector('.workflow-step-name').textContent,name.value);
});

test('editing a project checklist leaves the phase owner, exceptions and completion intact',async()=>{
    const job={id:'p1',project_steps:structuredClone(seed),checklist_revision:7,phase_assignments:{project:{assigned_to:'alex-id'}}};
    job.project_steps[0].phase_default={assigned_to:'sam-id',assigned_name:'Sam'};
    Object.assign(job.project_steps[0].tasks[0],{completed:true,unassigned:true});
    const {el,submit,calls,record}=await setup('project-defaults.js',{projectId:job.id,job});
    assert.equal(el('workflow-assign').hidden,true);
    assert.equal(el('workflow-steps').querySelectorAll('select').length,0);
    await submit();
    assert.deepEqual(record.project_steps,job.project_steps);
    assert.equal(calls.at(-1).update.phase_assignments,undefined);
    assert.equal(calls.some(c=>c.table==='project_defaults'),false);
});

test('project and dashboard owner resolution apply exceptions before copied phase defaults', () => {
    const context = vm.createContext({});
    vm.runInContext(fs.readFileSync('project-progress.js','utf8'),context);
    const project = {project_steps:structuredClone(seed),phase_assignments:{}};
    const step = project.project_steps[0], task = step.tasks[0];
    const owner = () => context.projectOverview(project).owner.assigned_to;
    step.phase_default = {assigned_to:'copied'};
    assert.equal(owner(),'copied');
    project.phase_assignments.project = {assigned_to:'project'};
    assert.equal(owner(),'project');
    step.assigned_to = 'step';
    assert.equal(owner(),'step');
    task.assigned_to = 'task';
    assert.equal(owner(),'task');
    context.clearAssignmentOverrides([step],true);
    assert.equal(owner(),'project');
    delete project.phase_assignments.project;
    assert.equal(owner(),'copied');
});

test('a stale Settings assignment stays editable without changing company defaults', async () => {
    const defaultsRow={steps:structuredClone(seed),revision:4};
    const page=await setup('project-defaults.js',{defaultsRow,conflict:true});
    const owners=await openOwners(page,true);
    await owners.choose(0,'Sam Kuksa');
    await owners.save();
    assert.equal(owners.dialog.open,true);
    assert.match(owners.dialog.querySelector('.procedure-feedback').textContent,/teammate changed/);
    assert.deepEqual(owners.names(),Array(3).fill('Sam Kuksa'));
    assert.deepEqual(defaultsRow,{steps:seed,revision:4});
    await owners.undo();
    assert.deepEqual(owners.names(),Array(3).fill('Alex'));
});

test('a project can assign a future phase without starting it or importing default exceptions', async () => {
    const job={id:'one',status:'Ongoing',checklist_revision:7,phase_assignments:{},project_steps:seed,production_steps:null};
    const production_steps=[{title:'Build',assigned_to:'prior',tasks:[{title:'Set up site',unassigned:true}]}];
    const page=await setup('project-checklist.js',{job,defaultsRow:{production_steps}});
    const owners=await openOwners(page);
    const phase=owners.dialog.querySelector('select');
    phase.value='production';
    phase.listeners.change();
    await owners.choose(0,'Sam Kuksa');
    await owners.save();
    assert.equal(page.record.production_steps,null);
    assert.equal(page.record.status,'Ongoing');
    assert.equal(page.record.phase_assignments.production.assigned_to,'sam-id');
    await page.click(page.el('project-edit-toggle'));
    await page.click(owners.dialog.querySelector('.procedure-option'));
    owners.dialog.querySelector('select').value='production';
    await page.click(owners.dialog.querySelector('.btn-primary'));
    assert.equal(page.record.status,'Production');
    assert.deepEqual(page.record.production_steps,[{title:'Build',tasks:[{title:'Set up site'}]}]);
    assert.equal(production_steps[0].assigned_to,'prior');
});
