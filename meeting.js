(async () => {
    const $ = id => document.getElementById(id);
    const user = await requireAuth();
    if (!user) return;
    const id = new URLSearchParams(location.search).get('id');
    let event, original, draftKey, started, dirty = false, saving = false;
    let individualNotes;
    let db, stream, recorder, recording = false, mediaBusy = false;
    const urls = [];
    const fields = ['visit-notes-input','visit-measurements-input','visit-followup-input'];
    const checks = ['check-scope','check-measurements','check-next'];
    const status = text => { $('save-status').textContent = text; };
    function snapshot(completed = original?.completed_at || null) {
        return { individual_notes: individualNotes?.snapshot() || [], notes: $(fields[0]).value, measurements: $(fields[1]).value, followup: $(fields[2]).value,
            checks: checks.map(key => $(key).checked), started_at: started, completed_at: completed, updated_by: user.id };
    }
    function saveDraft() {
        dirty = true;
        try { localStorage.setItem(draftKey, JSON.stringify(snapshot())); status('Saved on this device · Save notes to sync.'); }
        catch (_) { status('Device draft could not be saved. Use Save notes before leaving.'); }
    }
    async function save(finish) {
        if (saving) return;
        if (finish && (recording || mediaBusy)) { status('Stop recording and wait for files to save before finishing.'); return; }
        saving = true;
        let returnToWorkspace = false;
        $('save-meeting').disabled = $('finish-meeting').disabled = true;
        status('Saving to meeting…');
        try {
            const info=$('sales-information');
            if (info?.savePendingNotes && !await info.savePendingNotes()) {
                status('Project information notes could not be saved. Open Project info to review and retry.');
                return;
            }
            const next = snapshot(finish ? original?.completed_at || new Date().toISOString() : original?.completed_at || null);
            let query = supabaseClient.from('events').update({meeting_workspace: next}).eq('id',id);
            query = original == null ? query.is('meeting_workspace',null) : query.eq('meeting_workspace',JSON.stringify(original));
            const {data,error} = await query.select('id');
            if (error) { status('Notes not saved to meeting. Check your connection and meeting access, then retry.'); return; }
            if (!data?.length) { status('This meeting changed elsewhere. Copy your edits before reloading to review.'); return; }
            original = next;
            // Do not mark edits typed during the request as saved.
            dirty = JSON.stringify(snapshot()) !== JSON.stringify(next);
            if (!dirty) { try { localStorage.removeItem(draftKey); } catch (_) {} }
            status(dirty ? 'Earlier notes saved. New edits still need saving.' : finish && event.project_id ? 'Meeting completed — added to the project dashboard and history.' : 'Notes saved to meeting.');
            $('meeting-state').textContent = next.completed_at ? 'Meeting finished' : 'In progress';
            $('finish-meeting').textContent = next.completed_at ? 'Save & finish' : 'Finish meeting';
            returnToWorkspace = finish && !dirty && !recording && !mediaBusy;
        } catch (error) { status('Could not save meeting notes. Check your connection and try again.'); }
        finally { saving = false; $('save-meeting').disabled = $('finish-meeting').disabled = false; }
        if (returnToWorkspace) {
            closeCamera();
            location.assign('index.html');
        }
    }
    function database() {
        return new Promise((resolve,reject) => {
            const request = indexedDB.open('pqd-meeting-media',1);
            request.onupgradeneeded = () => request.result.createObjectStore('files',{keyPath:'id'}).createIndex('meeting','meeting');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }
    function addPreview(file) {
        const url=URL.createObjectURL(file.blob); urls.push(url);
        const figure=document.createElement('figure');
        let preview;
        if (/^(image|video)\//.test(file.type)) {
            preview=document.createElement(file.type.startsWith('video/')?'video':'img');preview.src=url;
            if(preview.tagName==='VIDEO') { preview.controls=true; preview.preload='metadata'; } else preview.alt=file.name;
        } else {
            preview=document.createElement('div');preview.className='document-preview';
            preview.textContent=(file.name.split('.').pop()||'Document').toUpperCase();
        }
        const caption=document.createElement('figcaption');caption.textContent=file.name;
        const labelWrap=document.createElement('label');labelWrap.textContent='Label (optional)';
        const label=document.createElement('input');label.type='text';label.placeholder='e.g. Kitchen wall or floor plan';label.value=file.label||'';labelWrap.append(label);
        const categoryWrap=document.createElement('label');categoryWrap.textContent='Organize under';
        const category=document.createElement('select');
        for(const [value,text] of [['','Unlabeled'],['plans','Files & plans'],['scope','Scope photos & videos']]) category.add(new Option(text,value));
        category.value=file.category||'';categoryWrap.append(category);
        const feedback=document.createElement('small');feedback.setAttribute('role','status');
        const gallery=()=>$(category.value==='plans'?'plans-gallery':category.value==='scope'?'media-gallery':'unlabeled-gallery');
        const saveLabel=async()=>{
            const updated={...file,label:label.value.trim(),category:category.value};
            feedback.textContent='Saving label…';
            try {
                await new Promise((resolve,reject)=>{const tx=db.transaction('files','readwrite');tx.objectStore('files').put(updated);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
                Object.assign(file,updated);gallery().append(figure);feedback.textContent='Available on this device only';
            }catch(_){feedback.textContent='Could not save label. Try changing it again.';}
        };
        label.disabled=category.disabled=!file.id||!db;
        label.addEventListener('change',saveLabel);category.addEventListener('change',saveLabel);
        const download=document.createElement('a');download.href=url;download.download=file.name;download.textContent='Download';
        figure.append(preview,caption,labelWrap,categoryWrap,feedback,download);gallery().append(figure);
    }
    async function storeFiles(files, category = '') {
        const message=$('media-status');
        mediaBusy=true;message.textContent='Saving on this device…';
        let count=0;
        try {
            if(!db) throw new Error('Device storage is unavailable. Keep the original file or download the capture below.');
            for(const blob of files) {
                const file={id:crypto.randomUUID(),meeting:user.id+':'+id,blob,name:blob.name||'Meeting capture',type:blob.type,category};
                await new Promise((resolve,reject)=>{const tx=db.transaction('files','readwrite');tx.objectStore('files').add(file);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Storage full'));});
                addPreview(file);count++;
            }
            message.textContent=count+' file'+(count===1?'':'s')+' saved on this device only.';
        } catch(error) {
            message.textContent='Could not save all files: '+error.message+' Download a copy now.';
            for(const blob of Array.from(files).slice(count)) addPreview({blob,name:blob.name||'Unsaved capture',type:blob.type,category});
        } finally {mediaBusy=false;}
    }
    function closeCamera() {
        if(recording) { $('camera-status').textContent='Stop recording before closing the camera.';return; }
        stream?.getTracks().forEach(track=>track.stop());stream=null;$('camera-preview').srcObject=null;$('live-camera').hidden=true;$('camera-dialog').close();
    }
    try {
        if(!id) throw new Error('Open a meeting from its reminder.');
        const result=await supabaseClient.from('events').select('*').eq('id',id).single();
        if(result.error) throw result.error;event=result.data;original=event.meeting_workspace || null;
        draftKey='pqd-meeting-draft:'+user.id+':'+id;
        let draft;try {draft=JSON.parse(localStorage.getItem(draftKey));} catch(_) {}
        const value=draft || original || {};
        individualNotes=window.mountMeetingNotes($('individual-notes'),value.individual_notes || [],saveDraft);
        started=value.started_at || new Date().toISOString();
        $(fields[0]).value=value.notes||'';$(fields[1]).value=value.measurements||'';$(fields[2]).value=value.followup||'';
        checks.forEach((key,i)=>$(key).checked=!!value.checks?.[i]);
        $('meeting-title').textContent=event.title||'Meeting';
        document.title = $('meeting-title').textContent + ' · PQD Remodels';
        $('meeting-when').textContent=crmDisplay.range(event.start_time,meetingEndTime(event),false);
        $('meeting-state').textContent=original?.completed_at?'Meeting finished':'In progress';
        const jobUrl=event.project_id?'project.html?id='+encodeURIComponent(event.project_id):event.lead_id?'lead-details.html?id='+encodeURIComponent(event.lead_id):'calendar.html';
        $('meeting-job').href=jobUrl;
        $('meeting-job').textContent=event.project_id?'Open project details':event.lead_id?'Open lead details':'Open Calendar';
        if(event.project_id) {
            globalThis.projectColors?.load();
            globalThis.projectColors?.paint(document.body, event.project_id);
            supabaseClient.from('clients').select('id,sales_steps,phase_assignments,checklist_revision').eq('id',event.project_id).single().then(({data,error})=>{
                if(data && !error)window.mountSalesInformation?.(data,$('sales-information'));
            });
        }
        if(event.project_id || event.lead_id) {
            const {data,error}=await supabaseClient.from(event.project_id?'clients':'leads').select(event.project_id?'address,location':'address').eq('id',event.project_id||event.lead_id).single();
            if(error) throw error;
            const address=meetingAddress(data);
            if(address){$('meeting-address').textContent=address+' ↗';$('meeting-address').href=meetingMapsUrl(address);}
            else $('meeting-address').textContent='Address not added';
        }
        $('meeting-content').hidden=false;$('meeting-status').hidden=true;
        if(draft){dirty=true;status('Recovered your device draft. Save notes to sync.');}else status(original?'Saved meeting notes loaded.':'Drafts save on this device as you type.');
        [...fields,...checks].forEach(key=>$(key).addEventListener('input',saveDraft));
        fields.slice(0,2).forEach(key=>{
            const input=$(key),card=input.parentElement;
            window.addNoteDelete(card,Array.from(card.children),()=>{input.value='';saveDraft();});
        });
        document.querySelectorAll('[data-note]').forEach(button=>button.addEventListener('click',()=>{$(fields[0]).value+=($(fields[0]).value?'\n\n':'')+button.dataset.note+':\n';$(fields[0]).focus();saveDraft();}));
        $('save-meeting').addEventListener('click',()=>save(false));$('finish-meeting').addEventListener('click',()=>save(true));
        document.querySelectorAll('.capture-button').forEach(label=>label.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();label.querySelector('input').click();}}));
        $('add-attachment').addEventListener('click',()=>{$('camera-dialog').showModal();});
        $('visit-files').addEventListener('change',async()=>{await storeFiles(Array.from($('visit-files').files));$('visit-files').value='';$('camera-status').textContent=$('media-status').textContent;if(!recording)closeCamera();});
        try {
            db=await database();
            const files=await new Promise((resolve,reject)=>{const request=db.transaction('files').objectStore('files').index('meeting').getAll(user.id+':'+id);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
            files.forEach(addPreview);
        }catch(_){$('media-status').textContent='Device storage is unavailable. Captures will need to be downloaded.';}
        $('open-camera').addEventListener('click',async()=>{
            if(stream)return;
            $('open-camera').disabled=true;
            $('camera-status').textContent='Allow camera and microphone access to capture photos and videos.';
            try {
                if(!navigator.mediaDevices?.getUserMedia) throw new Error('Live camera requires HTTPS or localhost. Choose a saved file from your device instead.');
                stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:true});
                if(!$('camera-dialog').open){stream.getTracks().forEach(t=>t.stop());stream=null;return;}
                $('live-camera').hidden=false;$('camera-preview').srcObject=stream;$('camera-status').textContent='Camera ready. Recording starts only when you press Start recording.';
            }catch(error){$('camera-status').textContent='Camera unavailable: '+error.message;}finally{$('open-camera').disabled=false;}
        });
        $('camera-photo').addEventListener('click',async()=>{
            const video=$('camera-preview');if(!stream||!video.videoWidth)return;
            const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;canvas.getContext('2d').drawImage(video,0,0);
            const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.9));
            if(blob){await storeFiles([new File([blob],'Photo-'+Date.now()+'.jpg',{type:'image/jpeg'})]);$('camera-status').textContent=$('media-status').textContent;}
        });
        $('camera-record').addEventListener('click',()=>{
            if(recording){recorder.stop();return;}
            if(!stream)return;
            if(!window.MediaRecorder){$('camera-status').textContent='Recording is not supported here. Choose a saved video from your device instead.';return;}
            try {
                const chunks=[];recorder=new MediaRecorder(stream);
                recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
                recorder.onstop=async()=>{
                    recording=false;$('camera-record').textContent='Start recording';
                    const type=recorder.mimeType||chunks[0]?.type||'video/webm';
                    await storeFiles([new File(chunks,'Walkthrough-'+Date.now()+(type.includes('mp4')?'.mp4':'.webm'),{type})]);
                    $('camera-status').textContent=$('media-status').textContent;
                };
                recorder.onerror=()=>{$('camera-status').textContent='Recording failed. Stop and try again.';};
                recorder.start(1000);recording=true;$('camera-record').textContent='Stop recording';$('camera-status').textContent='Recording video and audio…';
            }catch(error){$('camera-status').textContent='Could not record: '+error.message;}
        });
        $('camera-close').addEventListener('click',closeCamera);
        $('camera-dialog').addEventListener('cancel',e=>{e.preventDefault();closeCamera();});
        const timer=setInterval(()=>{$('meeting-duration').textContent=original?.completed_at?'Visit saved':Math.max(0,Math.floor((Date.now()-Date.parse(started))/60000))+' min in meeting';},1000);
        window.addEventListener('beforeunload',e=>{if(dirty||saving||recording||mediaBusy||$('sales-information')?.hasPendingNotes?.()){e.preventDefault();e.returnValue='';}});
        window.addEventListener('pagehide',()=>{clearInterval(timer);if(recording)recorder.stop();stream?.getTracks().forEach(t=>t.stop());urls.forEach(url=>URL.revokeObjectURL(url));});
    } catch (error) {
        const notice = $('meeting-status');
        notice.hidden = false;
        notice.textContent = id ? 'Could not open the meeting. Check your connection and access. ' : 'Open a meeting from its reminder or the calendar.';
        if (id) {
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.className = 'btn btn-outline';
            retry.textContent = 'Retry';
            retry.onclick = () => location.reload();
            notice.append(retry);
        }
    }
})();
