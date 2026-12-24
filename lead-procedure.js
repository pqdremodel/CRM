/* Each lead gets its own copy; no completion state is shared between jobs. */
function createLeadProcedure() {
    const stages = [
    [
        "intake",
        "INTAKE & SCHEDULE CONSULTATION",
        [
            [
                "client-information",
                "Record Client Information",
                "Collect the client's full name, phone number, email address, jobsite address, and preferred communication method. Enter all information into the CRM or lead tracking system."
            ],
            [
                "project-details",
                "Record Project Details",
                "Gather a general overview of the project, including the requested scope, areas being remodeled, desired timeline, budget expectations (if discussed), and any special requests. Record important notes and save any plans, drawings, or inspiration photos provided by the client."
            ],
            [
                "schedule",
                "Schedule Consultation",
                "Coordinate an onsite consultation with the client and assigned salesperson. Offer specific dates and times, accounting for availability and travel. Whenever possible, schedule Oregon/Portland consultations between 11:00 AM and 1:00 PM. Confirm appointment details, update the calendar and CRM, and notify the assigned salesperson."
            ]
        ]
    ],
    [
        "onsite",
        "CONDUCT ONSITE CONSULTATION",
        [
            [
                "scope",
                "Review Project Scope",
                "Walk through the project with the client to discuss their goals, functional needs, design preferences, materials, finishes, and specific requests. Clarify what is included or excluded and discuss potential upgrades, alternatives, or phased options when appropriate."
            ],
            [
                "feasibility",
                "Evaluate Feasibility & Requirements",
                "Inspect existing conditions and identify potential construction challenges, including structural, electrical, plumbing, HVAC, or access concerns. Identify possible permit, engineering, architectural, or HOA requirements. Document anything that could affect pricing, scheduling, or require further investigation."
            ],
            [
                "documentation",
                "Take Measurements & Document Conditions",
                "Take relevant measurements and capture photos and walkthrough videos of the proposed work areas. Document existing conditions, utility locations, material transitions, potential issues, and important client requests. Verify critical dimensions and ensure documentation is sufficient for estimating and planning."
            ],
            [
                "expectations",
                "Discuss Budget, Timeline & Expectations",
                "Discuss the client's budget, desired timeline, project priorities, finish expectations, and scheduling constraints. Clarify any special requests and help align the proposed scope with the client's expectations. Avoid committing to final pricing or timelines before estimating is complete."
            ]
        ]
    ],
    [
        "handoff",
        "REVIEW DETAILS & HANDOFF",
        [
            [
                "organize",
                "Review & Organize Project Information",
                "Review and organize all consultation notes, measurements, photos, videos, plans, and client requests. Upload documentation to the appropriate company system and prepare a project summary covering the scope, budget, timeline, existing conditions, and potential permit requirements. Identify outstanding questions, missing information, and necessary follow-up tasks."
            ],
            [
                "introduce-pcc",
                "Introduce Pre-Construction Coordinator",
                "Send an introduction email connecting the client with the Pre-Construction Coordinator (PCC). Explain that the project is moving into estimating and introduce the PCC as the primary contact for estimate preparation, material selections, and scope clarification. Reassure the client that the sales team remains available for support."
            ],
            [
                "confirm-handoff",
                "Confirm Handoff",
                "Confirm all project information and documentation have been transferred to the PCC. Update the CRM to reflect the transition. The PCC becomes the primary project coordinator, while the salesperson remains available for clarification and support as needed."
            ]
        ]
    ]
];
    const procedure = stages.map(([key,title,tasks])=>({
        id:'lead-'+key, phase:'lead', title, advanced:false,
        tasks:tasks.map(([id,title,description])=>({id:'lead-'+key+'-'+id,title,description,template:'',completed:false}))
    }));
    const shared = [];
    procedure.forEach((step,index)=>{
        step.title=['Intake','Consultation','Handoff'][index];
        if(index===1)step.kind='consultation';
        step.tasks=step.tasks.filter(task=>{
            if(index===1 || ['lead-intake-client-information','lead-intake-project-details'].includes(task.id)){
                if(task.id==='lead-intake-client-information')task.description += ' Verify the client’s first name, last name, email address, and phone number whenever these details become available.';
                shared.push(task);return false;
            }
            return true;
        });
    });
    const details=shared.find(t=>t.id==='lead-intake-project-details');
    const scope=shared.find(t=>t.id==='lead-onsite-scope');
    details.title='Project Details & Scope';
    details.description += '\n\n' + scope.description;
    shared.splice(shared.indexOf(scope),1);
    return [...procedure,{id:'sales-job-information',kind:'shared',title:'Job information',tasks:shared}];
}

function leadProcedureReady(steps) {
    if(!Array.isArray(steps))return false;
    const stages=steps.filter(step=>step.kind!=='shared');
    return stages.length>0 && stages.every((step,index)=>
        Array.isArray(step.tasks) && (step.tasks.length>0 || step.kind==='consultation') &&
        step.tasks.every(task=>task.completed===true) &&
        (index===stages.length-1 || step.advanced===true));

}
window.loadLeadProcedure = function(lead) {
    const host=document.getElementById('lead-procedure');
    const status=document.getElementById('lead-procedure-status');
    const count=document.getElementById('lead-procedure-count');
    let saved=lead.lead_steps;
    let steps=JSON.parse(JSON.stringify(saved || createLeadProcedure()));
    let busy=false;
    const open=new Set();
    const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
    function render() {
        host.replaceChildren();
        if(saved===undefined) {status.textContent='The lead procedure needs a database update before it can be saved.';return;}
        const tasks=steps.flatMap(step=>step.tasks);
        count.textContent=tasks.filter(task=>task.completed).length+'/'+tasks.length+' complete';
        if(lead.converted_project_id) {
            status.textContent='Consultation completed and transferred to a project.';
            const link=node('a','Open project ›','btn btn-primary');
            link.href='project.html?id='+encodeURIComponent(lead.converted_project_id);host.append(link);return;
        }
        const index=Math.max(0,steps.findIndex(step=>!step.advanced || step.tasks.some(task=>!task.completed)));
        const step=steps[index];
        const section=node('section',undefined,'project-procedure-step');
        const header=node('header',undefined,'project-procedure-header');
        header.append(node('p','Step '+(index+1)+' of '+steps.length,'project-step-progress'),node('h4',(index+1)+'. '+step.title));
        section.append(header);
        for(const task of step.tasks) {
            const detail=node('details',undefined,'workflow-task-block project-procedure-task');detail.open=open.has(task.id);
            detail.addEventListener('toggle',()=>detail.open?open.add(task.id):open.delete(task.id));
            const summary=node('summary',undefined,'workflow-task-summary');
            const check=node('input');check.type='checkbox';check.checked=!!task.completed;check.disabled=busy;
            check.setAttribute('aria-label','Complete '+task.title);
            check.addEventListener('click',event=>event.stopPropagation());
            check.addEventListener('change',async()=>{
                const next=JSON.parse(JSON.stringify(steps));next[index].tasks.find(t=>t.id===task.id).completed=check.checked;
                await persist(next);
            });
            summary.append(check,node('span',task.title,'workflow-task-title'),node('span','+','workflow-task-arrow'));
            detail.append(summary,node('p',task.description,'project-procedure-task-body'));
            if(task.template) detail.append(node('pre',task.template,'project-procedure-task-body'));
            section.append(detail);
        }
        host.append(section);
        const actions=node('div',undefined,'project-step-navigation');
        if(index>0) {
            const previous=node('button','← Return to previous step','btn btn-outline');previous.type='button';
            previous.disabled=busy;previous.addEventListener('click',()=>{
                const next=JSON.parse(JSON.stringify(steps));next.slice(index-1).forEach(s=>s.advanced=false);persist(next);
            });actions.append(previous);
        }
        if(step.tasks.some(task=>task.id.endsWith('-schedule') || /schedule.*consultation/i.test(task.title))) {
            const schedule=node('a','Schedule meeting','btn btn-outline');schedule.href='#lead-schedule';actions.append(schedule);
        }
        if(step.tasks.every(task=>task.completed)) {
            const next=node('button',index===steps.length-1?'Transfer to project →':'Next step →','btn btn-primary');next.type='button';next.disabled=busy;
            next.addEventListener('click',()=>{
                if(index===steps.length-1) openTransfer();
                else {const updated=JSON.parse(JSON.stringify(steps));updated[index].advanced=true;persist(updated);}
            });actions.append(next);
        }
        host.append(actions);
    }
    async function persist(next) {
        if(busy)return;
        busy=true;render();status.textContent='Saving lead procedure…';
        try {
            let query=supabaseClient.from('leads').update({lead_steps:next}).eq('id',lead.id).is('converted_project_id',null);
            query=saved===null?query.is('lead_steps',null):query.eq('lead_steps',JSON.stringify(saved));
            const {data,error}=await query.select('lead_steps').single();
            if(error || !data)throw new Error(error?.code==='PGRST116'?'This lead changed elsewhere. Reload before editing.':'Unable to save the lead procedure. Please try again.');
            saved=data.lead_steps;steps=JSON.parse(JSON.stringify(saved));status.textContent='Saved';
        } catch(error) {status.textContent=error.message;}
        finally {busy=false;render();}
    }
    async function openTransfer() {
        if(busy || !leadProcedureReady(steps))return;
        const dialog=node('dialog',undefined,'lead-transfer-dialog');
        const form=node('form');const title=node('h2','Transfer to project');
        const note=node('p','Create the project with the current default procedure. Contact details, address, and saved consultation notes will carry over.');
        const label=node('label','Project name');const name=node('input');name.required=true;
        name.value=[lead.service_type,lead.name].filter(Boolean).join(' — ');label.append(name);
        const clientLabel=node('label','Client');const clients=node('select');clients.append(new Option('Create a client from this lead','new'));clientLabel.append(clients);
        const message=node('p');message.setAttribute('role','status');
        const actions=node('div',undefined,'project-step-navigation');
        const cancel=node('button','Cancel','btn btn-outline');cancel.type='button';cancel.addEventListener('click',()=>dialog.close());
        const submit=node('button','Create project','btn btn-primary');submit.type='submit';
        actions.append(cancel,submit);form.append(title,note,label,clientLabel,message,actions);dialog.append(form);
        dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
        const {data:contacts,error:contactsError}=await supabaseClient.from('client_contacts').select('id,name,email').order('name');
        if(contactsError) {message.textContent='Client list unavailable. Close and try again.';submit.disabled=true;return;}
        for(const contact of contacts || []) {
            clients.append(new Option(contact.name+(contact.email?' · '+contact.email:''),contact.id));
            if(lead.email && contact.email?.toLowerCase()===lead.email.toLowerCase())clients.value=contact.id;
        }
        form.addEventListener('submit',async event=>{
            event.preventDefault();if(busy || !form.reportValidity() || !name.value.trim())return;
            busy=true;submit.disabled=true;cancel.disabled=true;message.textContent='Creating project…';
            try {
                const {data,error}=await supabaseClient.rpc('crm_convert_lead',{
                    lead_id:lead.id,project_name:name.value.trim(),existing_client:clients.value==='new'?null:clients.value
                });
                if(error || !data)throw new Error(error?.message || 'The project could not be created.');
                lead.converted_project_id=data;dialog.close();status.textContent='Transferred to project.';render();
                window.location.href='project.html?id='+encodeURIComponent(data);
            } catch(error) {message.textContent=error.message;}
            finally {busy=false;submit.disabled=false;cancel.disabled=false;}
        });
    }
    status.textContent='Complete the tasks in each stage to continue.';
    render();
};
