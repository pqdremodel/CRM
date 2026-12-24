const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

class Element {
    children = [];
    events = {};
    dataset = {};
    style = {setProperty() {}};
    classList = {toggle() {}, contains() {return false;}};
    append(...nodes) { for(const node of nodes) { node.parent=this; this.children.push(node); } }
    replaceChildren(...nodes) { this.children=[]; this.append(...nodes); }
    remove() { this.parent.children=this.parent.children.filter(child=>child!==this); }
    setAttribute(k,v) { this[k]=v; }
    removeAttribute(k) { delete this[k]; }
    click() { this.events.click(); }
    addEventListener(k,fn) { this.events[k]=fn; }
    querySelector(selector) { return this.children.find(el => '.'+el.className===selector); }
    getBoundingClientRect() { return {top:720, width:370, height:66}; }
}

function mount(path, {width=390, referrer='', storage=new Map()}={}) {
    const gestures={};
    const elements={}, nodes=key=>elements[key]??=new Element();
    const nav=nodes('main-navigation'), menu=nodes('links');
    nodes('mobile-drawer').querySelector=()=>menu;
    const sessionStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
    const location=new URL(path,'https://example.test/');
    const history={length:2,back(){this.backCalled=true;}};
    location.assign=url=>{history.destination=url;};
    const ctx={URL,URLSearchParams,location,history,sessionStorage,innerHeight:800,scrollY:0,
        addEventListener(){},requestAnimationFrame:fn=>fn(),
        scrollTo({top}){ctx.scrollY=top;},
        matchMedia:query=>({matches:query.startsWith('(min') ? width>=901 : width<=768,addEventListener(){}}),
        document:{referrer,body:new Element(),documentElement:new Element(),getElementById:nodes,
            createElement:()=>new Element(),addEventListener(type,fn){gestures[type]=fn;},
            querySelector:()=>null,
            querySelectorAll:selector=>selector==='.nav-destination' ? [...nav.children,...menu.children] : []}};
    ctx.window=ctx;
    vm.runInNewContext(fs.readFileSync('navigation.js','utf8'),ctx);
    return {ctx,nav,menu,gestures,api:ctx.crmNavigation,back:()=>nodes('global-back-btn').events.click()};
}

test('shared destinations keep a sales job in Leads and route direct links to the right parent',()=>{
    const job=mount('project.html?id=test');
    assert.deepEqual(job.nav.children.slice(0,6).map(a=>a.dataset.section),['home','leads','projects','contacts','messages','calendar']);
    job.api.job(true);
    for(const host of [job.nav,job.menu]) assert.equal(host.children.find(a=>a['aria-current']).dataset.section,'leads');
    job.back();
    assert.equal(job.ctx.history.destination,'leads.html');
    const editor=mount('project-defaults.html?project=test');
    editor.back();
    assert.equal(editor.ctx.history.destination,'project.html?id=test');
    const calendar=mount('calendar.html',{referrer:'https://example.test/index.html'});
    calendar.back();
    assert.equal(calendar.ctx.history.backCalled,true);
});

test('unread badge shares an accessible total, caps the label and clears at zero',()=>{
    const {api,nav,menu}=mount('messages.html');
    for(const count of [2,130,0]){
        api.showUnread(count);
        for (const host of [nav,menu]) {
            const link=host.children.find(a=>a.dataset.section==='messages');
            assert.equal(link['aria-label'],count ? 'Messages, '+count+' unread' : undefined);
            assert.equal(link.querySelector('.nav-count')?.textContent,count ? count>99?'99+':String(count) : undefined);
        }
    }
});

test('returning to Leads waits for both lists and keeps sessions separate',()=>{
    const storage=new Map();
    const first=mount('leads.html',{storage});
    first.api.account('a');
    first.api.restore('leads');
    first.api.restore('consultations');
    first.api.state.page=3;
    first.ctx.scrollY=420;
    first.api.save();
    const second=mount('leads.html',{storage});
    second.api.account('a');
    second.api.restore('consultations');
    assert.equal(second.ctx.scrollY,0);
    second.api.restore('leads');
    assert.equal(second.ctx.scrollY,420);
    assert.equal(second.api.state.page,3);
    const other=mount('leads.html',{storage});
    other.api.account('b');
    assert.equal(other.api.state.page,undefined);
    second.api.clear();
    assert.equal(storage.size,0);
});

test('nested focus states keep the dock hidden until all are closed',()=>{
    const {api,nav}=mount('project-defaults.html');
    api.focus('procedure',true);
    api.focus('typing',true);
    api.focus('typing',false);
    assert.equal(nav.hidden,true);
    api.focus('procedure',false);
    assert.equal(nav.hidden,false);
});

test('reselecting a section scrolls first, then allows the parent link on detail screens',()=>{
    const {ctx,nav}=mount('project.html?id=one');
    const link=nav.children.find(a=>a['aria-current']);
    const event={target:{closest:()=>link},preventDefault(){this.prevented=true;}};
    ctx.scrollY=420;
    nav.events.click(event);
    assert.equal(event.prevented,true);
    assert.equal(ctx.scrollY,0);
    event.prevented=false;
    nav.events.click(event);
    assert.equal(event.prevented,false);
});

test('every workspace page mounts the navigation before init and removes the obsolete chat sheet',()=>{
    for(const file of fs.readdirSync('.').filter(name=>name.endsWith('.html'))){
        const html=fs.readFileSync(file,'utf8');
        assert.doesNotMatch(html,/new-chat-modal|home-compose/,file);
        const standalone=['login.html','reset-password.html','meeting.html'].includes(file);
        assert.equal((html.match(/id="main-navigation"/g)||[]).length,standalone?0:1,file);
        if (!standalone) {
            assert.match(html,/src="navigation.js\?/,file);
            assert.ok(html.indexOf('src="navigation.js')<html.indexOf("dispatchEvent(new Event('app:init')"),file);
        }
    }
});

test('Home keeps Calendar in navigation and omits duplicate header shortcuts',()=>{
    const header=fs.readFileSync('index.html','utf8').match(/<header class="home-header[^]*?<\/header>/)[0];
    assert.doesNotMatch(header,/calendar\.html|leads\.html\?create/);
    assert.match(header,/home-account-link/);
    assert.ok(mount('index.html').nav.children.some(a=>a.href==='calendar.html'));
});

test('only a completed rightward edge swipe triggers the mobile Back action',()=>{
    const {ctx,gestures,api}=mount('project.html?id=one');
    function swipe(x,dx,dy,options={}) {
        const target={closest:()=>options.control};
        const start={touches:[{clientX:x,clientY:180}],target};
        const end={clientX:x+dx,clientY:180+dy};
        gestures.touchstart(start);
        gestures.touchmove({touches:[end]});
        if(options.cancel) gestures.touchcancel();
        gestures.touchend({touches:[],changedTouches:[end]});
    }
    swipe(80,120,0);
    swipe(8,30,0);
    swipe(8,100,85);
    swipe(8,120,0,{cancel:true});
    swipe(8,120,0,{control:true});
    api.focus('procedure',true);
    swipe(8,120,0);
    api.focus('procedure',false);
    ctx.document.querySelector=()=>({});
    swipe(8,120,0);
    assert.equal(ctx.history.destination,undefined);
    ctx.document.querySelector=()=>null;
    swipe(8,120,0);
    assert.equal(ctx.history.destination,'clients.html');
});

test('company settings and personal accounts have distinct active links in both menus', () => {
    for (const section of ['settings','account']) {
        const {nav,menu} = mount(section + '.html');
        for (const host of [nav,menu]) {
            const active = host.children.filter(a => a['aria-current'] === 'page');
            assert.deepEqual(active.map(a => a.href), [section + '.html']);
        }
    }
    const settings = fs.readFileSync('settings.html','utf8');
    const account = fs.readFileSync('account.html','utf8');
    assert.doesNotMatch(settings, /id="settings-form"|id="settings-logout-btn"/);
    assert.doesNotMatch(account, /class="settings-procedures"|id="local-backup-card"/);
    assert.match(account, /href="reset-password.html"/);
});

test('client details return to Clients and preserve the project route',()=>{
    const detail=mount('contacts.html?id=client');
    for(const host of [detail.nav,detail.menu]) {
        assert.equal(host.children.find(link=>link['aria-current']).href,'contacts.html');
        assert.equal(host.children.find(link=>link.dataset.section==='projects').href,'clients.html');
    }
    detail.back();
    assert.equal(detail.ctx.history.destination,'contacts.html');
});
