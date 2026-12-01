/* Files are uploaded once; metadata retries never recreate a project or duplicate a file. */
async function uploadProjectAttachment(projectId, entry, userId) {
    if (!entry.path) {
        const extension=entry.file.name.includes('.') ? entry.file.name.split('.').pop().replace(/[^a-z0-9]/gi,'').slice(0,12) : '';
        entry.id=crypto.randomUUID();
        entry.path=userId+'/projects/'+projectId+'/'+entry.id+(extension?'.'+extension:'');
    }
    if (!entry.uploaded) {
        const {error}=await supabaseClient.storage.from('message_attachments').upload(entry.path,entry.file);
        if(error&&!/already exists|duplicate/i.test(error.message))throw error;
        entry.uploaded=true;
    }
    for(let attempt=0;attempt<3;attempt++){
        const {data,error}=await supabaseClient.from('clients').select('attachments').eq('id',projectId).single();
        if(error)throw error;
        const previous=data.attachments||[];
        if(previous.some(file=>file.id===entry.id))return;
        const attachment={id:entry.id,path:entry.path,name:entry.file.name,type:entry.file.type,size:entry.file.size,created_at:new Date().toISOString()};
        const result=await supabaseClient.from('clients').update({attachments:[...previous,attachment]}).eq('id',projectId).eq('attachments',JSON.stringify(previous)).select('id');
        if(result.error)throw result.error;
        if(result.data?.length)return;
    }
    throw new Error('The project files changed while saving. Retry the upload.');
}
