/* Confirm deletion before changing the saved draft. */
window.addNoteDelete = function(card, fields, onDelete) {
    const button=document.createElement('button');button.type='button';button.className='note-delete';button.textContent='Delete note';
    button.addEventListener('click',()=>{
        if(!window.confirm('Delete this note? This will remove its contents when you save.'))return;
        onDelete();card.hidden=true;
    });
    card.append(button);
};
/* Independent labeled notes are stored in the meeting workspace and device draft. */
window.mountMeetingNotes = function(host, saved, onChange) {
    const notes=Array.isArray(saved)?saved.map(note=>({...note})):[];
    const node=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el;};
    const list=node('div'),add=node('button','+ Add note');
    add.type='button';add.className='btn btn-outline';host.append(list,add);
    function append(note, focus=false) {
        const card=node('section');card.className='linked-job-note';
        const label=node('label','Label'),title=node('input');title.type='text';title.value=note.label || '';title.placeholder='e.g. Client preferences';
        const bodyLabel=node('label','Note'),body=node('textarea');body.rows=3;body.value=note.text || '';body.placeholder='Write your note…';
        title.addEventListener('input',()=>{note.label=title.value;onChange();});
        body.addEventListener('input',()=>{note.text=body.value;onChange();});
        label.append(title);bodyLabel.append(body);card.append(label,bodyLabel);list.append(card);
        window.addNoteDelete(card,[label,bodyLabel],()=>{note.deleted=true;onChange();});
        if(focus)title.focus();
    }
    notes.forEach(note=>append(note));
    add.addEventListener('click',()=>{const note={id:crypto.randomUUID(),label:'',text:''};notes.push(note);append(note,true);onChange();});
    return {snapshot:()=>notes.filter(note=>!note.deleted).map(note=>({...note}))};
};
