async function loadDemoConversations() {
    const [activity, projects] = await Promise.all([
        supabaseClient.from('crm_activity').select('id,project_id,actor_name,detail,created_at')
            .eq('kind','message_sent').is('actor_id',null).order('created_at',{ascending:true}),
        supabaseClient.from('clients').select('id,project_name')
    ]);
    if (activity.error || projects.error) throw activity.error || projects.error;
    const projectMap = new Map((projects.data || []).filter(p=>p.project_name?.startsWith('DEMO — ')).map(p=>[p.id,p]));
    const conversations = new Map();
    for (const event of activity.data || []) {
        if (!projectMap.has(event.project_id) || !event.detail?.startsWith('[DEMO]')) continue;
        if (!conversations.has(event.project_id)) conversations.set(event.project_id,{
            id:event.project_id, name:event.actor_name, project:projectMap.get(event.project_id).project_name, messages:[]
        });
        conversations.get(event.project_id).messages.push(event);
    }
    return [...conversations.values()];
}
function demoReadIds(userId) {
    try { return new Set(JSON.parse(localStorage.getItem('pqd-demo-read:'+userId) || '[]')); }
    catch { return new Set(); }
}
function unreadDemoMessages(conversation,userId) {
    const read = demoReadIds(userId);
    return conversation.messages.filter(message=>!read.has(String(message.id)));
}
function markDemoRead(conversation,userId) {
    const read = demoReadIds(userId);
    conversation.messages.forEach(message=>read.add(String(message.id)));
    try { localStorage.setItem('pqd-demo-read:'+userId,JSON.stringify([...read])); } catch {}
}
