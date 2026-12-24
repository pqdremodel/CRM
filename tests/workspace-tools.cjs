const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function searchWith(database) {
    const ctx = vm.createContext({supabaseClient:database});
    for (const script of ['presentation.js','project-progress.js','workspace-search.js']) {
        vm.runInContext(fs.readFileSync(script,'utf8'),ctx);
    }
    return vm.runInContext('workspaceSearch',ctx);
}
function directory() {
    return {
        projects: [{id:'oak & pine',client_id:'client',project_name:'Deck',
            address:JSON.stringify({street:'124 Evergreen',city:'Vancouver'})}],
        clients: [{id:'client',name:'Renée Smith',phone:'(360) 555-0199'}],
        leads: [{name:'Old lead',address:'17 Lake Way',id:'lead'}],
        tasks: [], meetings: [{id:'visit',title:'Initial walkthrough',project_id:'oak & pine',start_time:'2031-01-01'}]
    };
}

test('search opens contact details for names and phone numbers, and the right project or legacy lead for addresses',()=>{
    const search = searchWith();
    const data = directory();
    const url = 'project.html?id=oak%20%26%20pine';
    assert.equal(search.find(data,'RENEE').Clients[0].href,'contacts.html?id=client');
    assert.equal(search.find(data,'360555').Clients[0].href,'contacts.html?id=client');
    assert.equal(search.find(data,'Evergreen Vancouver').Projects[0].href,url);
    assert.equal(search.find(data,'Lake').Leads[0].href,'lead-details.html?id=lead');
    assert.equal(search.find(data,'walkthrough').Meetings[0].href,'meeting.html?id=visit');
    data.projects[0].awaiting_consultation = true;
    assert.equal(search.find(data,'Deck').Leads[0].href,url);
});

test('all five project procedures link to their own tasks without changing progress',()=>{
    const search = searchWith();
    const data = directory();
    const project = {id:data.projects[0].id};
    const phases = ['sales','project','production','completion','warranty'];
    for (const phase of phases) {
        project[phase+'_steps'] = [{title:'Review', tasks:[{
            title:phase,description:'Check records',id:phase+' + 1',completed:true
        }]}];
    }
    data.tasks.push(project);
    const before = JSON.stringify(data);
    const results = search.find(data,'check').Tasks;
    assert.equal(results.length,5);
    phases.forEach((phase,i) => assert.equal(results[i].href,
        'project.html?id=oak%20%26%20pine&task='+phase+'%20%2B%201#project-task-list'));
    assert.equal(JSON.stringify(data),before);
});

test('message queries restrict participants, escape wildcards and drop unrelated records',async()=>{
    const calls = [];
    const search = searchWith({from(table){
        assert.equal(table,'messages');
        return {
            select(){return this;}, order(){return this;},
            or(value){calls.push(value);return this;},
            ilike(key,pattern){calls.push([key,pattern]);return this;},
            range(){return {data:[
                {sender_id:'me',receiver_id:'val'},
                {sender_id:'val',receiver_id:'me'},
                {sender_id:'other',receiver_id:'val'}
            ]};}
        };
    }});
    const signal = new AbortController().signal;
    assert.equal((await search.messages(null,'test',signal)).length,0);
    assert.equal((await search.messages('me','10%_off',signal)).length,2);
    assert.deepEqual(calls,['sender_id.eq.me,receiver_id.eq.me',['content','%10\\%\\_off%']]);
});

test('project choices load beyond the first page and partial failures keep other results',async()=>{
    const search = searchWith({from(table){
        return {
            select(){return this;}, order(){return this;}, is(){return this;},
            range(start){
                if (table==='events') return {error:new Error('unavailable')};
                if (table!=='clients') return {data:[]};
                return {data:start ? [{id:'final',project_name:'Birch'}] :
                    Array.from({length:200},(_,i)=>({id:'p'+i,project_name:'Kitchen '+i}))};
            }
        };
    }});
    const data = await search.directory();
    assert.equal(data.projects.length,201);
    assert.equal(data.errors[0],'meetings');
    assert.equal(search.find(data,'birch').Projects[0].href,'project.html?id=final');
});

test('each shared navigation page loads the action and search dependencies exactly once',()=>{
    for (const file of fs.readdirSync('.').filter(f=>f.endsWith('.html'))) {
        const html = fs.readFileSync(file,'utf8');
        if (!html.includes('id="main-navigation"')) continue;
        const tools = html.indexOf('src="workspace-tools.js?');
        assert.ok(tools > 0,file);
        for (const name of ['navigation','project-progress','project-uploads','workspace-search']) {
            const marker = 'src="'+name+'.js?';
            assert.equal(html.split(marker).length,2,file+' '+name);
            assert.ok(html.indexOf(marker)<tools,file);
        }
    }
});

test('the mobile dock reveals on tap or upward travel and leaves the side rail available',()=>{
    const classes = new Set(), listeners = {};
    const element = () => ({
        classList:{
            add:name=>classes.add(name),
            toggle:(name,on)=>on ? classes.add(name) : classes.delete(name),
            contains:name=>classes.has(name)
        },
        append(){}, replaceChildren(){}, setAttribute(name,value){this[name]=value;},
        addEventListener(name,handler){this[name]=handler;},
        querySelector:()=>null
    });
    const nav=element(), bar={matches:true,addEventListener(){}};
    let reveal,tools;
    nav.before=el=>reveal=el;
    nav.after=el=>tools=el;
    const context={
        URLSearchParams,location:{pathname:'/index.html',search:''},scrollY:0,innerHeight:720,
        crmNavigation:{icon:()=>element()},workspaceSearch:{},
        document:{
            body:element(),documentElement:{scrollHeight:2000},createElement:element,
            getElementById:id=>id==='main-navigation'?nav:null,
            querySelector:s=>s.startsWith('.home-overview') ? {...element(),offsetHeight:140} : null,
            addEventListener(){}
        },
        matchMedia:q=>q.includes('max-width')?bar:{matches:false,addEventListener(){}},
        addEventListener:(key,fn)=>listeners[key]=fn,
        requestAnimationFrame:fn=>fn(),MutationObserver:class { observe(){} }
    };
    context.window=context;
    vm.runInNewContext(fs.readFileSync('workspace-tools.js','utf8'),context);
    function check(y,collapsed) {
        context.scrollY=y;
        listeners.scroll();
        assert.equal(!!nav.inert,collapsed);
        assert.equal(!!tools.inert,collapsed);
        assert.equal(reveal.inert,!collapsed);
    }
    check(100,true);
    check(98,true);
    reveal.click({detail:1});
    check(101,false);
    check(165,true);
    check(150,false);
    check(220,true);
    bar.matches=false;
    check(220,false);
});

test('desktop search and quick actions belong to the header even with the sidebar closed',()=>{
    const handlers={};
    const element=()=>({
        children:[], value:'', classList:{add(){},contains(){return false;},toggle(){}},
        setAttribute(key,value){this[key]=value;},
        addEventListener(name,fn){this['on'+name]=fn;},
        append(...children){this.children.push(...children);},
        replaceChildren(...children){this.children=children;},
        getBoundingClientRect(){return {top:32};},
        focus(){this.focused=true;this.onfocus?.();}
    });
    let tools;
    const nav=element(),brand={after(group){tools=group;}};
    nav.before=()=>{};
    const context={
        clearTimeout,URLSearchParams,location:{pathname:'/index.html',search:''},navigator:{platform:'MacIntel'},
        scrollY:0,innerHeight:800,crmNavigation:{icon:element},workspaceSearch:{},
        matchMedia:q=>({matches:q.startsWith('(min-width'),addEventListener(){}}),
        document:{
            body:element(),documentElement:{scrollHeight:1400},
            getElementById:id=>id==='main-navigation'?nav:null,
            querySelector:selector=>selector==='.crm-header-brand'?brand:
                selector.startsWith('.home-overview')?{offsetHeight:124}:null,
            createElement:element,addEventListener(name,fn){handlers[name]=fn;}
        },
        addEventListener(){}, MutationObserver:class {observe(){}}
    };
    context.window=context;
    vm.runInNewContext(fs.readFileSync('workspace-tools.js','utf8'),context);
    const [field,actions]=tools.children;
    assert.equal(actions['aria-label'],'Quick actions');
    const input=field.children.find(el=>el.type==='search');
    assert.equal(input['aria-label'],'Search CRM');
    handlers.keydown({key:'k',metaKey:true,target:{closest:()=>null},preventDefault(){}});
    assert.ok(input.focused);
    assert.equal(field.children.at(-1).hidden,false);
});
