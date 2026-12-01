/* Assignments are stored with the project's own task snapshot, never its defaults. */
(() => {
    let peoplePromise;
    function people() {
        if (!peoplePromise) peoplePromise = supabaseClient.from('profiles')
            .select('id,first_name,last_name,email').order('email',{ascending:true})
            .then(({data,error}) => { if(error) throw error; return data || []; })
            .catch(error => { peoplePromise = null; throw error; });
        return peoplePromise;
    }
    window.addTaskAssignment = (card, task, save) => {
        const disclosure = document.createElement('details'); disclosure.className='task-tool';
        const toggle = document.createElement('summary'); toggle.textContent=task.assigned_to ? 'Change assignee' : 'Assign task';
        disclosure.append(toggle);
        const container = document.createElement('div'); container.className='task-assignment';
        const label = document.createElement('label'); label.textContent='Assigned to (optional)';
        const select = document.createElement('select');
        select.setAttribute('aria-label',`Assign ${task.title}`);
        select.disabled=true;
        const status=document.createElement('span'); status.className='task-assignment-status'; status.setAttribute('role','status');
        label.append(select); container.append(label,status); disclosure.append(container); card.append(disclosure);
        let loaded=false;
        async function load() {
            if(loaded || !disclosure.open) return;
            loaded=true; status.textContent='Loading team…';
            try {
                const profiles=await people();
                const unassigned=document.createElement('option'); unassigned.value=''; unassigned.textContent='Unassigned';
                select.replaceChildren(unassigned);
                for(const profile of profiles) {
                    const option=document.createElement('option'); option.value=profile.id;
                    option.textContent=[profile.first_name,profile.last_name].filter(Boolean).join(' ') || profile.email || 'Team member';
                    select.append(option);
                }
                if(task.assigned_to && !profiles.some(profile=>profile.id===task.assigned_to)) {
                    const unavailable=document.createElement('option'); unavailable.value=task.assigned_to;
                    unavailable.textContent=task.assigned_name || 'Unavailable user'; select.append(unavailable);
                }
                select.value=task.assigned_to || ''; select.disabled=false; status.textContent='';
            } catch(error) { loaded=false; status.textContent='Team unavailable. Close and reopen Assign task to retry.'; }
        }
        disclosure.addEventListener('toggle',load);
        select.addEventListener('change',async()=>{
            select.disabled=true;
            await save(select.value || null,select.value ? select.selectedOptions[0].textContent : null);
        });
        load();
    };
})();
