(() => {
let currentUser = null;
// Modal Logic
const modal = document.getElementById('add-client-modal');
const btnAddClient = document.getElementById('btn-add-lead') || document.getElementById('btn-add-client');
const addClientForm = document.getElementById('add-client-form');
let createdUploadProject = null, projectUploadBusy = false;
let projectUploadQueue = [];
const uploadInput=document.getElementById('project-upload-input');
function renderProjectUploads(){
    const list=document.getElementById('project-upload-list');list.replaceChildren();
    projectUploadQueue.forEach((entry,index)=>{
        const row=document.createElement('li');const text=document.createElement('span');
        text.textContent=entry.file.name+' · '+(entry.file.size/1024/1024).toFixed(1)+' MB'+(entry.done?' · Uploaded':'');
        row.append(text);
        if(!entry.done){const remove=document.createElement('button');remove.type='button';remove.textContent='Remove';remove.disabled=projectUploadBusy;remove.addEventListener('click',()=>{projectUploadQueue.splice(index,1);renderProjectUploads();});row.append(remove);}
        list.append(row);
    });
}
uploadInput.addEventListener('change',()=>{
    projectUploadQueue.push(...Array.from(uploadInput.files).map(file=>({file})));uploadInput.value='';renderProjectUploads();
});
async function finishProjectUploads(btn){
    projectUploadBusy=true;btn.disabled=true;uploadInput.disabled=true;renderProjectUploads();
    try{
        for(const [index,entry] of projectUploadQueue.entries()){
            if(entry.done)continue;
            document.getElementById('project-upload-status').textContent=`Uploading ${index+1} of ${projectUploadQueue.length}: ${entry.file.name}`;
            await uploadProjectAttachment(createdUploadProject.id,entry,currentUser.id);entry.done=true;renderProjectUploads();
        }
        projectUploadBusy=false;const pending=createdUploadProject.awaiting_consultation;closeModal();if(pending)location.assign('leads.html');
    }catch(error){
        formError.textContent='Lead created. Some files could not be uploaded. Retry to finish uploading without creating another lead.';formError.hidden=false;
        document.getElementById('project-upload-status').textContent='Your selected files are kept here for retry.';
    }finally{projectUploadBusy=false;btn.disabled=false;uploadInput.disabled=false;btn.textContent=createdUploadProject?'Retry uploads':'Create lead';renderProjectUploads();}
}


let choicesVersion = 0;
const dialog = window.leadDialog?.(modal, btnAddClient, closeModal,
    () => projectUploadBusy || (contactsReady && addClientForm.querySelector('button[type=submit]').disabled),
    () => projectUploadQueue.some(entry => !entry.done));
function openModal() {
    modal.classList.add('active');
    window.crmNavigation?.focus('lead', true);
    loadClientChoices();
    clientChoice.value = 'new'; toggleNewClient();
    dialog?.open();
    document.getElementById('client-name').focus();
}

function closeModal() {
    if(projectUploadBusy)return;
    createdUploadProject=null;projectUploadQueue=[];renderProjectUploads();
    document.getElementById('project-upload-status').textContent='';
    addClientForm.querySelectorAll('input,select,textarea').forEach(field=>field.disabled=false);
    addClientForm.querySelector('button[type=submit]').textContent='Create lead';
    choicesVersion++;
    dialog?.close();
    modal.classList.remove('active');
    window.crmNavigation?.focus('lead', false);
    addClientForm.reset();
    toggleNewClient();
    toggleReferral();
    formError.hidden = true;
}

btnAddClient.addEventListener('click', openModal);
const clientChoice = document.getElementById('client-choice');
const newClientFields = document.getElementById('new-client-fields');
const formError = document.getElementById('project-form-error');
const leadSource = document.getElementById('lead-source');
const referringClient = document.getElementById('referring-client');
function toggleReferral() {
    const isReferral = leadSource.value === 'Referral';
    document.getElementById('referring-client-field').hidden = !isReferral;
    referringClient.disabled = !isReferral;
    if (!isReferral) referringClient.value = '';
}
leadSource.addEventListener('change', toggleReferral);
toggleReferral();
let contactsReady = false;
function toggleNewClient() {
    const creating = clientChoice.value === 'new';
    newClientFields.hidden = !creating;
    newClientFields.querySelectorAll('input').forEach(field => field.disabled = !creating);
    document.getElementById('client-name').required = creating;
}
clientChoice.addEventListener('change', toggleNewClient);
async function loadClientChoices() {
    const version = ++choicesVersion;
    contactsReady = false;
    clientChoice.disabled = true;
    formError.hidden = true;
    const submit = addClientForm.querySelector('button[type=submit]');
    submit.disabled = true;
    submit.textContent = 'Loading clients…';
    let data;
    try {
        const result = await supabaseClient.from('client_contacts').select('*').order('name', { ascending: true });
        if (result.error) throw result.error;
        data = result.data;
    } catch (error) {
        if (version !== choicesVersion) return;
        submit.textContent = 'Create lead';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'btn btn-outline';
        retry.textContent = 'Retry';
        retry.onclick = () => {
            document.getElementById('client-name').focus();
            loadClientChoices();
        };
        formError.textContent = 'Clients could not be loaded. Check your connection. ';
        formError.append(retry);
        formError.hidden = false;
        formError.scrollIntoView?.({block:'nearest'});
        return;
    }
    if (version !== choicesVersion) return;
    clientChoice.disabled = false;
    submit.disabled = false;
    submit.textContent = 'Create lead';
    clientChoice.replaceChildren(new Option('+ Create new client', 'new', true, true));
    const existingGroup = document.createElement('optgroup'); existingGroup.label = 'Existing clients'; clientChoice.append(existingGroup);
    data.forEach(contact => existingGroup.append(new Option(contact.name + (contact.email ? ` — ${contact.email}` : ''), contact.id)));
    referringClient.replaceChildren(new Option(data.length ? 'Select previous client' : 'No previous clients available', ''));
    data.forEach(contact => referringClient.append(new Option(contact.name + (contact.email ? ` — ${contact.email}` : ''), contact.id)));
    contactsReady = true;
    toggleReferral();
    toggleNewClient();
}

addClientForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if(projectUploadBusy)return;
    if(createdUploadProject){await finishProjectUploads(addClientForm.querySelector('button[type=submit]'));return;}
    if (!contactsReady || !addClientForm.reportValidity()) return;
    currentUser = currentUser || await requireAuth();
    if (!currentUser) return;
    const btn = e.target.querySelector('button[type="submit"]');
    if (btn.disabled) return;
    const originalText = btn.textContent;
    formError.hidden = true;
    const name = document.getElementById('project-name').value.trim();
    const address = Object.fromEntries(['street', 'unit', 'city', 'state', 'zip'].map(part => [part, document.getElementById(`project-address-${part}`).value.trim()]));
    const clientName = document.getElementById('client-name').value.trim();
    if (['street', 'city', 'state', 'zip'].some(part => !address[part]) || (clientChoice.value === 'new' && !clientName)) {
        formError.textContent = 'Enter an address and client name.';
        formError.hidden = false;
        return;
    }
    const meetingDate = document.getElementById('project-meeting-date').value;
    const rawTime = document.getElementById('project-meeting-time').value.trim();
    const meetingTime = parseProjectTime(rawTime);
    if (rawTime && meetingTime === null) {
        meetingTimeInput.focus();formError.textContent='Enter a valid time, such as 10:30 AM or 14:15.';formError.hidden=false;return;
    }
    if (!!meetingDate !== !!meetingTime) {
        document.getElementById(meetingDate?'project-meeting-time':'project-meeting-date').focus();formError.textContent='Choose both a date and time, or leave both blank to schedule later.';
        formError.hidden=false; return;
    }
    const meetingStart = meetingDate ? new Date(meetingDate+'T'+meetingTime) : null;
    if (meetingStart && !Number.isFinite(meetingStart.getTime())) {
        formError.textContent='Enter a valid consultation date and time.'; formError.hidden=false; return;
    }
    btn.textContent = 'Saving...'; btn.disabled = true;
    // A new client and its first project are committed together by the local adapter.
    const project = {
        name, project_name: name,
        notes: document.getElementById('project-notes').value.trim(),
        lead_source: leadSource.value || null,
        referred_by_client_id: leadSource.value === 'Referral' ? referringClient.value || null : null,
        ...(meetingStart ? { consultation_start: meetingStart.toISOString() } : {}),
        type: document.getElementById('project-type').value,
        location: [address.street, address.unit, address.city, `${address.state} ${address.zip}`].filter(Boolean).join(', '),
        address: JSON.stringify(address),
        price: document.getElementById('project-price').value === '' ? '' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(Number(document.getElementById('project-price').value)),
        status: 'Ongoing',
        ...(clientChoice.value === 'new' ? { new_client: {
            name: clientName,
            email: document.getElementById('client-email').value.trim(),
            phone: document.getElementById('client-phone').value.trim()
        } } : { client_id: clientChoice.value })
    };
    try {
        const { data, error } = window.crmLocal
            ? await supabaseClient.from('clients').insert([project]).select()
            : await supabaseClient.rpc('crm_create_project', { project });
        if (error || !data?.length) throw new Error(error?.message || 'The lead could not be saved.');
        if(projectUploadQueue.length){
            createdUploadProject=data[0];
            addClientForm.querySelectorAll('input,select,textarea').forEach(field=>field.disabled=true);
            await finishProjectUploads(btn);
        }else {closeModal();if(data[0].awaiting_consultation)location.assign('leads.html');}
    } catch (error) {
        formError.textContent = 'Could not save the lead. Check the details and connection, then try again.';
        formError.hidden = false;
        formError.scrollIntoView?.({block:'nearest'});
    } finally { btn.textContent = createdUploadProject ? 'Retry uploads' : originalText; btn.disabled = false; }
});



const meetingTimeInput = document.getElementById('project-meeting-time');
meetingTimeInput.addEventListener('input', (event) => {
    if (event.isComposing || event.inputType?.startsWith('delete')) return;
    const original = meetingTimeInput.value;
    const formatted = formatProjectTimeInput(original);
    if (formatted === original) return;
    const cursor = meetingTimeInput.selectionStart;
    meetingTimeInput.value = formatted;
    const nextCursor = cursor + (formatted.length - original.length);
    meetingTimeInput.setSelectionRange(nextCursor, nextCursor);
});

document.addEventListener('app:init', async () => {
    currentUser = await requireAuth();
    if(currentUser && new URLSearchParams(location.search).get('create') === '1') {
        openModal();
        history.replaceState(null, '', location.pathname);
    }
});
})();
