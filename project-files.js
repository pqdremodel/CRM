document.addEventListener('app:init', async () => {
    const list=document.getElementById('project-files-list');
    const status=document.getElementById('project-files-status');
    const refresh=document.getElementById('project-files-refresh');
    const projectId=new URLSearchParams(location.search).get('id');
    const user=await requireAuth();
    if(!list||!projectId||!user)return;
    const urls=[];
    const clearUrls=()=>{urls.splice(0).forEach(url=>URL.revokeObjectURL(url));};
    window.addEventListener('pagehide',clearUrls);
    function card(file){
        const item=document.createElement('article');item.className='project-file';
        if(file.type?.startsWith('image/')||file.type?.startsWith('video/')){
            const preview=document.createElement(file.type.startsWith('image/')?'img':'video');
            preview.src=file.url;
            if(preview.tagName==='IMG'){preview.alt=file.name;preview.loading='lazy';}
            else {preview.controls=true;preview.preload='metadata';}
            item.append(preview);
        }
        const link=document.createElement('a');link.textContent=file.name||'Open attachment';link.href=file.url;link.target='_blank';link.rel='noopener noreferrer';item.append(link);
        const source=document.createElement('p');source.textContent=file.source;item.append(source);
        if(file.meeting){const meeting=document.createElement('a');meeting.href='meeting.html?id='+encodeURIComponent(file.meeting);meeting.textContent='Open meeting';const line=document.createElement('p');line.append(meeting);item.append(line);}
        list.append(item);
    }
    async function pages(table,columns,filter){
        const rows=[];
        for(let offset=0;;offset+=500){
            let query=supabaseClient.from(table).select(columns).eq('project_id',projectId);
            if(filter)query=filter(query);
            const {data,error}=await query.order('id',{ascending:true}).range(offset,offset+499);
            if(error)throw error;rows.push(...data);if(data.length<500)return rows;
        }
    }
    async function localFiles(meetings){
        const db=await new Promise((resolve,reject)=>{
            const request=indexedDB.open('pqd-meeting-media',1);
            request.onupgradeneeded=()=>request.result.createObjectStore('files',{keyPath:'id'}).createIndex('meeting','meeting');
            request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
        });
        try{
            return (await Promise.all(meetings.map(meeting=>new Promise((resolve,reject)=>{
                const request=db.transaction('files','readonly').objectStore('files').index('meeting').getAll(user.id+':'+meeting.id);
                request.onsuccess=()=>resolve(request.result.map(file=>({...file,event:meeting})));request.onerror=()=>reject(request.error);
            })))).flat();
        }finally{db.close();}
    }
    async function load(){
        refresh.disabled=true;status.textContent='Loading files…';list.replaceChildren();clearUrls();
        const warnings=[];
        try{
            const results=await Promise.allSettled([
                pages('messages','id,attachment_url,attachment_name,created_at',query=>query.not('attachment_url','is',null)),
                pages('events','id,title,start_time'),
                supabaseClient.from('clients').select('attachments').eq('id',projectId).single()
            ]);
            if(results[2].status==='fulfilled'&&!results[2].value.error){
                for(const file of results[2].value.data?.attachments||[]){
                    if(!file.path)continue;
                    const url=supabaseClient.storage.from('message_attachments').getPublicUrl(file.path).data.publicUrl;
                    card({name:file.name,type:file.type,url,source:'Saved to project · '+crmDisplay.date(file.created_at)});
                }
            }else warnings.push('Project uploads could not be loaded.');
            if(results[0].status==='fulfilled'){
                for(const message of results[0].value){
                    let url;try{url=new URL(message.attachment_url);if(!['http:','https:'].includes(url.protocol))continue;}catch(_){continue;}
                    const extension=(message.attachment_name||'').split('.').pop().toLowerCase();
                    const type={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',mp4:'video/mp4',webm:'video/webm'}[extension];
                    card({name:message.attachment_name||'Message attachment',type,url:url.href,source:'Message attachment · '+crmDisplay.date(message.created_at)});
                }
            }else warnings.push('Message attachments could not be loaded.');
            if(results[1].status==='fulfilled'){
                try{
                    for(const file of await localFiles(results[1].value)){
                        const url=URL.createObjectURL(file.blob);urls.push(url);
                        const category={plans:'Files & plans',scope:'Scope photos & videos'}[file.category]||'Meeting capture';
                        card({name:file.label||file.name,type:file.type,url,meeting:file.event.id,source:category+' · '+file.event.title+' · Available on this device only'});
                    }
                }catch(_){warnings.push('Meeting captures on this device could not be loaded.');}
            }else warnings.push('Meeting files could not be loaded.');
            status.textContent=[list.children.length?'Project uploads, accessible message attachments, and meeting captures on this device.':warnings.length?'':'No files available for this project. Use Upload file in Quick actions to add one.',...warnings].filter(Boolean).join(' ');
        }finally{refresh.disabled=false;}
    }
    refresh.addEventListener('click',load);await load();
});
