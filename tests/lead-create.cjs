const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
async function setup({failContactsOnce = false} = {}){
 const els={},events={},calls=[];let route;
 function element(id){return els[id] ||= {id,value:'',disabled:false,hidden:false,style:{},children:[],listeners:{},classList:{add(){},remove(){}},addEventListener(e,fn){this.listeners[e]=fn;},replaceChildren(...c){this.children=c;},append(c){this.children.push(c);},focus(){},reset(){},reportValidity(){return true;},querySelector(){return element('submit');},querySelectorAll(){return [];}};}
 const document={getElementById:element,createElement:element,addEventListener:(e,fn)=>events[e]=fn};
 const location={search:'?create=1',pathname:'/leads.html',assign:url=>route=url};
 const ctx={URLSearchParams,document,window:{},location,history:{replaceState(){}},requireAuth:async()=>({id:'user'}),Option:function(text,value){return {text,value};},Intl,Date,Number,Object,Array,String,
 supabaseClient:{from(){return {select(){return this;},order:async()=>{
     if (failContactsOnce) {
         failContactsOnce = false;
         throw new Error('Offline');
     }
     return {data:[{id:'contact',name:'Existing Client'}]};
 }};},rpc:async(name,args)=>{calls.push({name,args});return {data:[{id:'job',awaiting_consultation:true}]};}},uploadProjectAttachment:async()=>{},};
 vm.createContext(ctx);
 for(const file of ['presentation.js','workspace-search.js']) vm.runInContext(fs.readFileSync(file,'utf8'),ctx);
 vm.runInContext(fs.readFileSync('project-time.js','utf8'),ctx);vm.runInContext(fs.readFileSync('lead-create.js','utf8'),ctx);
 await events['app:init']();await new Promise(r=>setImmediate(r));
 const submit=()=>element('add-client-form').listeners.submit({preventDefault(){},target:element('add-client-form')});
 for(const [id,value] of Object.entries({'client-name':'Sample Client','client-choice':'new','project-address-street':'100 Example Lane','project-address-city':'Sample City','project-address-state':'WA','project-address-zip':'98660','project-price':'25000','project-notes':'Requested kitchen refresh','project-type':'Kitchen','lead-source':'Referral'}))element(id).value=value;
 return {element,calls,submit,route:()=>route};
}
test('shared lead form submits full details through existing RPC and returns to Leads',async()=>{
 const s=await setup();await s.submit();assert.equal(s.calls.length,1);
 const {name,args}=s.calls[0];assert.equal(name,'crm_create_project');assert.equal(args.project.new_client.name,'Sample Client');assert.equal(args.project.project_name,'');assert.equal(args.project.lead_source,'Referral');assert.equal(args.project.notes,'Requested kitchen refresh');assert.equal(args.project.price,'$25,000');assert.equal(JSON.parse(args.project.address).street,'100 Example Lane');assert.equal(s.route(),'leads.html');
});
test('existing client selection reuses contact without creating another client',async()=>{
 const s=await setup();s.element('client-choice').value='contact';await s.submit();assert.equal(s.calls[0].args.project.client_id,'contact');assert.equal(s.calls[0].args.project.new_client,undefined);
});
test('incomplete consultation schedule blocks saving',async()=>{
 const s=await setup();s.element('project-meeting-date').value='2026-12-10';await s.submit();assert.equal(s.calls.length,0);assert.match(s.element('project-form-error').textContent,/both a date and time/);
});

test('source remains optional',async()=>{const s=await setup();s.element('lead-source').value='';await s.submit();assert.equal(s.calls[0].args.project.lead_source,null);});

test('referral reveals previous clients and saves selected referrer',async()=>{
 const s=await setup();s.element('lead-source').listeners.change();
 assert.equal(s.element('referring-client-field').hidden,false);
 assert.equal(s.element('referring-client').disabled,false);
 assert.equal(s.element('referring-client').children[1].value,'contact');
 s.element('referring-client').value='contact';await s.submit();
 assert.equal(s.calls[0].args.project.referred_by_client_id,'contact');
});
test('switching away from referral hides and clears the previous client',async()=>{
 const s=await setup();s.element('referring-client').value='contact';s.element('lead-source').value='Natural Lead';s.element('lead-source').listeners.change();
 assert.equal(s.element('referring-client-field').hidden,true);
 assert.equal(s.element('referring-client').value,'');await s.submit();
 assert.equal(s.calls[0].args.project.referred_by_client_id,null);
});

test('failed client lookup can retry without discarding the lead or submitting twice', async () => {
    const s = await setup({failContactsOnce:true});
    const notice = s.element('project-form-error');
    assert.equal(notice.hidden, false);
    assert.equal(s.element('submit').disabled, true);
    await s.submit();
    assert.equal(s.calls.length, 0);
    notice.children[0].onclick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(notice.hidden, true);
    assert.equal(s.element('submit').disabled, false);
    await s.submit();
    assert.equal(s.calls.length, 1);
    assert.equal(s.calls[0].args.project.new_client.name, 'Sample Client');
});
