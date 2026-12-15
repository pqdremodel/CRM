(() => {
    const links=[...document.querySelectorAll('[data-meeting-section]')];
    const panels=[...document.querySelectorAll('.meeting-panel')];
    function activate(id,updateHash=false) {
        const panel=panels.find(panel=>panel.id===id && !panel.hidden);
        if(!panel)return false;
        panels.forEach(item=>item.dataset.active=String(item===panel));
        links.forEach(link=>{
            const active=link.dataset.meetingSection===id;
            if(active)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');
        });
        if(updateHash)history.replaceState(null,'','#'+id);
        return true;
    }
    links.forEach(link=>link.addEventListener('click',event=>{
        event.preventDefault();
        activate(link.dataset.meetingSection,true);
    }));
    function revealInformation() {
        const info=document.getElementById('sales-information');
        const link=links.find(link=>link.dataset.meetingSection==='sales-information');
        if(info && link){link.hidden=info.hidden;if(location.hash==='#sales-information' && !info.hidden)activate('sales-information');}
    }
    const info=document.getElementById('sales-information');
    if(info)new MutationObserver(revealInformation).observe(info,{attributes:true,attributeFilter:['hidden']});
    function fromHash(){
        const id=location.hash.slice(1);
        // Preserve older links to media categories and meeting subsections.
        const target=['visit-plans','visit-media'].includes(id)?'visit-attachments':id==='visit-measurements'?'visit-notes':id;
        if(!activate(target))activate('visit-notes');
    }
    window.addEventListener('hashchange',fromHash);
    revealInformation();fromHash();
})();
