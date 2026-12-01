function activityLabel(entry) {
    const actions = { meeting_completed: 'completed meeting', task_completed: 'completed', task_reopened: 'reopened', message_sent: 'sent a message to', file_uploaded: 'uploaded' };
    return `${entry.actor_name || 'Team member'} ${actions[entry.kind] || 'updated'} ${entry.item_name || 'an item'}`;
}
document.addEventListener('app:init', async () => {
    const panel = document.getElementById('activity-panel');
    if (!panel) return;
    const projectId = new URLSearchParams(location.search).get('id');
    if (!projectId) { panel.hidden = true; return; }
    const { data: auth } = await supabaseClient.auth.getSession();
    if (!auth?.session) return;
    const list = document.getElementById('activity-list');
    const status = document.getElementById('activity-status');
    const more = document.getElementById('activity-more');
    const refresh = document.getElementById('activity-refresh');
    const filter = document.getElementById('activity-filter');
    let offset = 0, busy = false, pendingRefresh = false;
    async function load(reset = false) {
        if (busy) { if (reset) pendingRefresh = true; return; }
        busy = true; more.disabled = true; refresh.disabled = true;
        status.textContent = 'Loading history…';
        const start = reset ? 0 : offset;
        try {
            let query = supabaseClient.from('crm_activity').select('*').is('retracted_at',null).neq('kind','task_reopened').eq('project_id',projectId).order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+19);
            if (filter.value) query = query.eq('kind',filter.value);
            const { data, error } = await query;
            if (error) throw error;
            if (reset) list.replaceChildren();
            for (const entry of data) {
                const row = document.createElement('li');
                row.className='activity-'+({meeting_completed:'meeting',message_sent:'message',file_uploaded:'file',task_completed:'procedure',task_reopened:'procedure'}[entry.kind]||'other');
                const marker = document.createElement('span'); marker.className='activity-marker'; marker.textContent=({ meeting_completed:'✓', task_completed:'✓', task_reopened:'↻', file_uploaded:'↑', message_sent:'↗' })[entry.kind] || '•'; marker.setAttribute('aria-hidden','true');
                const body = document.createElement('div');
                const label = historyAction(entry, activityLabel(entry) + ' ↗'); label.classList.add('activity-label');
                const meta = document.createElement('div'); meta.className='activity-meta';
                const time = document.createElement('time'); time.dateTime=entry.created_at; time.textContent=new Date(entry.created_at).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
                meta.append(time);
                body.append(label,meta);
                if (entry.detail) { const detail=document.createElement('p'); detail.className='activity-detail'; detail.textContent=entry.detail; body.append(detail); }
                row.append(marker,body);list.append(row);
            }
            offset=start+data.length; more.hidden=data.length<20;
            status.textContent=offset?'':'No activity recorded yet. New task updates, messages, and attachments will appear here.';
        } catch (error) {
            status.textContent='History couldn’t be loaded. Select Refresh to try again.';
            console.error('History load failed:',error);
        } finally {
            busy=false; more.disabled=false; refresh.disabled=false;
            if(pendingRefresh){pendingRefresh=false;load(true);}
        }
    }
    refresh.addEventListener('click',()=>load(true)); more.addEventListener('click',()=>load()); filter.addEventListener('change',()=>load(true));
    window.refreshProjectHistory = () => load(true);
    await load(true);
});
