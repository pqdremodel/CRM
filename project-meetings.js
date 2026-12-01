document.addEventListener('app:init', async () => {
    const list=document.getElementById('project-meetings-list');
    const button=document.getElementById('project-meetings-refresh');
    const id=new URLSearchParams(location.search).get('id');
    if(!id || !await requireAuth())return;
    async function load(){
        button.disabled=true;list.textContent='Loading completed meetings…';
        try{
            const rows=[];
            for(let offset=0;;offset+=100){
                const {data,error}=await supabaseClient.from('events').select('id,title,start_time,meeting_workspace').eq('project_id',id).order('start_time',{ascending:false}).order('id',{ascending:false}).range(offset,offset+99);
                if(error)throw error;rows.push(...data);if(data.length<100)break;
            }
            const completed=rows.filter(row=>row.meeting_workspace?.completed_at).sort((a,b)=>Date.parse(b.meeting_workspace.completed_at)-Date.parse(a.meeting_workspace.completed_at));
            list.replaceChildren();
            if(!completed.length){list.textContent='Completed meetings and their notes will appear here.';return;}
            for(const meeting of completed){
                const link=document.createElement('a');link.className='completed-meeting';link.href='meeting.html?id='+encodeURIComponent(meeting.id);
                const title=document.createElement('strong');title.textContent=meeting.title||'Meeting';
                const date=document.createElement('span');date.textContent='Completed '+new Date(meeting.meeting_workspace.completed_at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
                const preview=document.createElement('p');preview.textContent=meeting.meeting_workspace.notes?.trim()||'Open meeting notes, measurements, and follow-up.';
                const action=document.createElement('span');action.textContent='View meeting →';link.append(title,date,preview,action);list.append(link);
            }
        }catch(error){list.textContent='Completed meetings couldn’t be loaded. Select Refresh to try again.';console.error(error);}
        finally{button.disabled=false;}
    }
    button.addEventListener('click',load);await load();
});
