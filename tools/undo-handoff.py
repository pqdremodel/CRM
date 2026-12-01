"""Restore pre-handoff screens without discarding later edits. Run SQL rollback first."""
from pathlib import Path
import json,hashlib
root=Path(__file__).resolve().parent.parent
saved=root/'backups/unified-handoff-before'
manifest=json.loads((saved/'installed-hashes.json').read_text())
for name,expected in manifest.items():
    if hashlib.sha256((root/name).read_bytes()).hexdigest()!=expected:
        raise SystemExit(f'{name} changed since installation. Stopping to preserve newer work; merge this file before undoing.')
for name in manifest:
    original=saved/name
    if original.exists(): (root/name).write_bytes(original.read_bytes())
# Hide duplicate workspace cards, not the underlying records or their attachments.
for name in ['script.js','dashboard.js','consultation-stage.js']:
    p=root/name
    text=p.read_text().replace(".from('clients').select(",".from('clients').select(")
    text=text.replace(".eq('awaiting_consultation',false)",".eq('awaiting_consultation',false).eq('handoff_imported',false)")
    text=text.replace(".eq('awaiting_consultation',true)",".eq('awaiting_consultation',true).eq('handoff_imported',false)")
    p.write_text(text)
p=root/'lead-details.js'
s=p.read_text().replace('window.loadLeadProcedure(lead);', '''window.loadLeadProcedure(lead);
            if(lead.workspace_job_id){const saved=document.createElement('a');saved.className='btn btn-outline';saved.href='project.html?id='+encodeURIComponent(lead.workspace_job_id);saved.textContent='View saved meetings, files & project progress';document.getElementById('lead-name-display').after(saved);}''')
p.write_text(s)
print('Previous screens restored. All imported work remains accessible through the original lead.')
