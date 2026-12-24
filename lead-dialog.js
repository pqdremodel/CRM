// The browser handles background inertness and dialog focus. Track actual field
// values so reverting an edit does not trigger a discard prompt.
function leadDialog(dialog, trigger, cancel, busy, extraDirty = () => false, discardMessage = 'Discard unsaved lead changes and any pending files?') {
    const fields = [...dialog.querySelectorAll('input:not([type=file]),select,textarea')];
    let baseline, origin;
    const dirty = () => dialog.open && (extraDirty() || fields.some((el,i) => el.value !== baseline[i]));
    function requestClose(event) {
        event.preventDefault();
        if (busy() || (dirty() && !window.confirm(discardMessage))) return;
        fields.forEach((el,i) => el.value = baseline[i]);
        cancel();
    }
    dialog.addEventListener('cancel',requestClose);
    dialog.addEventListener('click',event => {
        if (event.target === dialog || event.target.closest('[data-dismiss-lead]')) requestClose(event);
    });
    dialog.addEventListener('keydown',event => {
        if (event.key === 'Escape' && !event.isComposing) {
            requestClose(event);
            return;
        }
        if (event.key !== 'Tab') return;
        const items = [...dialog.querySelectorAll('button,input,textarea,select,a[href]')]
            .filter(el => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length);
        const first = items[0], last = items.at(-1);
        if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
        }
    });
    window.addEventListener('beforeunload',event => {
        if (dirty() || (dialog.open && busy())) { event.preventDefault(); event.returnValue = ''; }
    });
    function fit() {
        const view = window.visualViewport;
        if (!dialog.open || !view || view.scale !== 1) return;
        dialog.style.setProperty('--visible-height', view.height + 'px');
        dialog.style.setProperty('--visible-top', view.offsetTop + 'px');
    }
    window.visualViewport?.addEventListener('resize',fit);
    window.visualViewport?.addEventListener('scroll',fit);
    return {
        open() {
            baseline = fields.map(el => el.value);
            origin = trigger;
            dialog.showModal();
            fit();
        },
        close() {
            dialog.close();
            (origin?.isConnected && origin.getClientRects().length ? origin : trigger).focus();
        }
    };
}
