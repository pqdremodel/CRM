// Use the same debounced saves as before, but serialize writes and only
// acknowledge the most recent edit after the server returns the affected row.
function recordAutosave(field, label, persist) {
    const feedback = document.createElement('div');
    feedback.className = 'save-feedback';
    feedback.setAttribute('role','status');
    field.after(feedback);
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn btn-outline';
    retry.textContent = 'Retry';
    let pending = false, saving = false, timer, active = feedback;
    function show(text) {
        active.replaceChildren(text);
        active.style.opacity = '1';
    }
    async function save() {
        if (saving || !pending) return;
        pending = false;
        saving = true;
        show('Saving…');
        try {
            const { data, error } = await persist();
            if (error || !data) throw error || new Error('No record returned');
            if (!pending) show('Saved to ' + label);
        } catch (error) {
            if (!pending) {
                pending = true;
                show(error?.code === '42501' ? 'You do not have permission to save.' : 'Changes not saved. Check your connection or access.');
                active.append(retry);
                return;
            }
        } finally {
            saving = false;
        }
        if (pending) schedule();
    }
    function schedule() {
        clearTimeout(timer);
        timer = setTimeout(save,1000);
    }
    retry.onclick = save;
    window.addEventListener('beforeunload',event => {
        if (pending || saving) { event.preventDefault(); event.returnValue = ''; }
    });
    return event => {
        active.replaceChildren();
        active = event?.target === field ? feedback : document.getElementById('save-indicator');
        show('Unsaved changes');
        pending = true;
        schedule();
    };
}

function recordUnavailable(heading, label) {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn btn-outline';
    retry.textContent = 'Retry';
    retry.onclick = () => location.reload();
    heading.textContent = label + ' unavailable. Check your connection or access.';
    heading.after(retry);
    document.querySelectorAll('main input, main textarea, main button').forEach(el => {
        if (el !== retry) el.disabled = true;
    });
    document.querySelectorAll('#project-task-message,#project-address-display').forEach(el => el.textContent = '');
}
