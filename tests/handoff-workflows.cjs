const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
class Element {
    after(item) { this.parentNode?.append(item); }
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
}
const seed = [{ id: 's1', title: 'Planning', tasks: [{ id: 't1', title: 'Confirm scope', description: 'Confirm the requested scope.', template: 'Hello [[FirstName]],\nPlease confirm.' }] }];
async function setup(file, { failure = false, conflict = false, projectSteps = seed, defaults = seed, projectId = null, taskId = null, leadDefaults = false, salesSteps = null, awaiting = false, rpcError = null } = {}) {
    const elements = {}, calls = [], assignments = [];
    const el = id => elements[id] ||= new Element();
    let init;
    const events = {}; let hit = null;
    const document = { body: new Element(), getElementById: el, createElement: tag => new Element(tag), elementFromPoint: () => hit, addEventListener: (name, fn) => { events[name] = fn; if (name === 'app:init') init = fn; } };
    document.body.dataset = {procedure:leadDefaults?'lead':'project'};
    const form = el('workflow-form'); form.append(el('workflow-save'), el('workflow-add'), el('workflow-steps'));
    let reloads=0;
    const client = { async rpc(name,args) {calls.push({rpc:name,args}); return {error:rpcError};}, from(table) {
        const call = { table, filters: [] }; calls.push(call);
        const query = {
            select() { return query; }, update(value) { call.update = value; return query; },
            eq(...args) { call.filters.push(args); return query; }, is(...args) { call.filters.push(args); return query; },
            async single() {
                if (failure) return { error: { message: 'Offline' } };
                if (call.update && conflict) return { error: { code: 'PGRST116' } };
                return { data: table === 'project_defaults' ? { steps: structuredClone(defaults), revision: call.update?.revision || 1 } : { sales_steps: structuredClone(call.update?.sales_steps ?? salesSteps), project_steps: structuredClone(call.update?.project_steps ?? projectSteps) } };
            }
        }; return query;
    } };
    const context = { document, supabaseClient: client, requireAuth: async () => ({ getDisplayName: () => 'Tester', getAvatarUrl: () => '' }),
        URLSearchParams, window: { addTaskAssignment: (card, task, save) => assignments.push({task,save}), location: { reload(){reloads++;}, search: taskId ? '?task=' + taskId : (projectId ? '?project=' + projectId : '') }, addEventListener() {}, confirm: () => true, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, matchMedia: () => ({ matches: false }) }, crypto: require('node:crypto').webcrypto, console: { error() {} } };
    vm.createContext(context);
    vm.runInContext(fs.readFileSync('project-progress.js','utf8'), context);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
    if (init) await init(); else context.window.loadProjectChecklist({ id: 'project1', project_steps: projectSteps,sales_steps:salesSteps,awaiting_consultation:awaiting });
    const click = async element => { await element.listeners.click({ preventDefault() {}, stopPropagation() {} }); await new Promise(resolve => setImmediate(resolve)); };
    const submit = async () => { await form.listeners.submit({ preventDefault() {} }); };
    return { reloads:()=>reloads, el, calls, assignments, click, submit, events, body: document.body, hit: value => { hit = value; } };
}

test('sales completion saves only sales snapshot with conflict guard',async()=>{
 const s=await setup('project-checklist.js',{salesSteps:seed,awaiting:true});
 const check=s.el('project-task-list').querySelector('input');check.checked=true;check.listeners.change();await new Promise(r=>setImmediate(r));
 const update=s.calls.find(c=>c.update);assert.ok(update.update.sales_steps);assert.equal(update.update.project_steps,undefined);assert.ok(update.filters.some(f=>f[0]==='sales_steps'));
 assert.equal(s.el('edit-project-procedure').href,'project-defaults.html?project=project1&phase=sales');
});
test('handoff requires completed tasks and uses server gate before reloading',async()=>{
 const s=await setup('project-checklist.js',{salesSteps:seed,awaiting:true});
 assert.equal(s.el('project-task-list').querySelectorAll('button').some(b=>b.textContent==='Start Pre-Construction →'),false);
 const ready=structuredClone(seed);ready[0].tasks[0].completed=true;
 const r=await setup('project-checklist.js',{salesSteps:ready,awaiting:true,rpcError:{message:'Finish the consultation before handoff'}});
 await r.click(r.el('project-task-list').querySelectorAll('button').find(b=>b.textContent==='Start Pre-Construction →'));
 assert.equal(r.reloads(),0);assert.match(r.el('project-task-message').textContent,/Finish the consultation/);
 const ok=await setup('project-checklist.js',{salesSteps:ready,awaiting:true});
 await ok.click(ok.el('project-task-list').querySelectorAll('button').find(b=>b.textContent==='Start Pre-Construction →'));
 assert.equal(ok.reloads(),1);assert.equal(ok.calls.find(c=>c.rpc).args.start_project,true);
});
test('sales task notes never alter the project template or project snapshot',async()=>{
 const s=await setup('project-checklist.js',{salesSteps:seed,awaiting:true});
 const input=s.el('project-task-list').querySelector('textarea');input.value='Bring samples';input.listeners.input();
 await s.click(s.el('project-task-list').querySelectorAll('button').find(b=>b.textContent==='Save notes'));
 assert.equal(s.calls.find(c=>c.update).update.sales_steps[0].tasks[0].project_notes,'Bring samples');
 assert.equal(seed[0].tasks[0].project_notes,undefined);
});
