function historyDestination(entry) {
    if (entry.meeting_id) return `meeting.html?id=${encodeURIComponent(entry.meeting_id)}`;
    if (entry.task_id && entry.project_id) return `project.html?id=${encodeURIComponent(entry.project_id)}&task=${encodeURIComponent(entry.task_id)}#project-task-list`;
    if (entry.kind === 'message_sent' && entry.actor_id === null && entry.project_id && entry.detail?.startsWith('[DEMO]')) return `messages.html?demo=${encodeURIComponent(entry.project_id)}`;
    if (entry.kind === 'file_uploaded' && !entry.message_id && entry.project_id) return `project.html?id=${encodeURIComponent(entry.project_id)}#project-files-title`;
    if (entry.message_id) return `messages.html?message=${encodeURIComponent(entry.message_id)}`;
    return null;
}
function openHistoryRecord(entry) {
    const dialog=document.createElement('dialog'); dialog.className='history-record-dialog';
    const title=document.createElement('h2'); title.textContent=entry.kind==='message_sent'?'Message details':'Activity details';
    const name=document.createElement('p'); name.textContent=`${entry.actor_name || 'Team member'} · ${entry.item_name}`;
    const content=document.createElement('p'); content.textContent=entry.detail || 'No additional details were recorded.';
    const note=document.createElement('p'); note.className='history-record-note';
    note.textContent=entry.actor_id===null && entry.kind==='message_sent'?'Demo message — this is a sample history record, not a sent conversation.':'The original item is unavailable or this older entry has no direct link.';
    const close=document.createElement('button'); close.type='button'; close.textContent='Close';close.className='btn btn-outline';
    close.addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>dialog.remove());
    dialog.append(title,name,content,note,close); document.body.append(dialog);dialog.showModal();
}
function historyAction(entry,text) {
    const href=historyDestination(entry); const action=document.createElement(href?'a':'button');
    action.className='history-item-link';action.textContent=text;
    if(href) action.href=href;
    else { action.type='button';action.addEventListener('click',()=>openHistoryRecord(entry)); }
    return action;
}
