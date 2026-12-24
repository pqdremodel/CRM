const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
let leads = [];
let currentLeadPage = 1;
const itemsPerPage = 10;

// Auth Setup
let currentUser = null;
document.addEventListener('app:init', async () => {
    currentUser = await requireAuth();
    if (currentUser) {
        document.getElementById('profile-email').textContent = currentUser.getDisplayName();
        document.getElementById('profile-avatar').src = currentUser.getAvatarUrl();
        try {
            await startDirectory(() => [
                directoryRows('leads','*', q => q.is('workspace_job_id',null).is('converted_project_id',null)),
                directoryRows('clients','id,project_name,client_name,location,address,price,sales_steps,phase_assignments,awaiting_consultation,created_at', q => q.eq('awaiting_consultation',true))
            ], ([legacy, jobs], firstPage) => {
                leads = legacy;
                currentLeadPage = firstPage ? 1 : window.crmNavigation?.state.page || 1;
                renderLeads();
                renderConsultations(jobs, !legacy.length);
            });
        }
        finally { window.crmNavigation?.restore('leads'); window.crmNavigation?.restore('consultations'); }
    }


});

const tbody = document.getElementById('leads-body');

function renderLeads() {
    currentLeadPage = Math.max(1, Math.min(currentLeadPage, Math.ceil(leads.length / itemsPerPage)));
    if (window.crmNavigation) window.crmNavigation.state.page = currentLeadPage;
    tbody.innerHTML = '';
    const table=tbody.closest('table'); if(table)table.hidden=leads.length===0;
    
    const startIndex = (currentLeadPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const paginatedLeads = leads.slice(startIndex, endIndex);
    
    paginatedLeads.forEach((lead) => {
        const tr = document.createElement('tr');
        
        const stageIndex=Array.isArray(lead.lead_steps)?lead.lead_steps.findIndex(step=>!step.advanced || step.tasks.some(task=>!task.completed)):0;
        const stageLabel=document.createElement('span');
        stageLabel.textContent=lead.converted_project_id?'Transferred to project':(lead.lead_steps?.[Math.max(0,stageIndex)]?.title || 'Intake');
        const procedureLabel=stageLabel.innerHTML;
        let statusClass = 'status-ongoing';
        if (lead.status === 'New') statusClass = 'status-ongoing';
        else if (lead.status === 'Contacted') statusClass = 'status-ongoing';
        else if (lead.status === 'Qualified') statusClass = 'status-complete';
        else if (lead.status === 'Lost') statusClass = 'status-lost'; // assuming custom css or fallback
        
        tr.innerHTML = `
            <td>
                <div class="client-name" style="cursor: pointer;">
                    <div class="client-icon">
                        <img src="https://ui-avatars.com/api/?name=${encodeURIComponent(lead.name)}&background=random&size=18&font-size=0.4" width="18" height="18" alt="">
                    </div>
                    <a href="lead-details.html?id=${encodeURIComponent(lead.id)}">${escapeHTML(lead.name)}</a>
                </div>
            </td>
            <td style="cursor: pointer;">${escapeHTML(lead.service_type)}</td>
            <td style="cursor: pointer;">${escapeHTML(lead.phone)}</td>
            <td style="cursor: pointer;">${escapeHTML(lead.email)}</td>
            <td style="cursor: pointer;"><span class="status-badge ${statusClass}">${escapeHTML(lead.status)}</span><small style="display:block;margin-top:6px;color:#526e7d">${procedureLabel}</small></td>
            <td class="col-actions"></td>
        `;
        
        // Add click listener to navigate to lead details page
        tr.querySelectorAll('td:not(.col-checkbox):not(.col-actions)').forEach(td => {
            td.addEventListener('click', event => {
                if (event.target.closest('a')) return;
                window.location.href = `lead-details.html?id=${escapeHTML(lead.id)}`;
            });
        });
        
        recordActions(tr.querySelector('.col-actions'),'leads',lead);
        tbody.appendChild(tr);
    });

    renderPagination(leads.length, currentLeadPage, itemsPerPage);
}

function renderPagination(totalItems, currentPage, perPage) {
    const paginationContainer = document.querySelector('.pagination');
    if (!paginationContainer) return;
    
    const totalPages = Math.ceil(totalItems / perPage);
    
    if (totalItems === 0 || totalPages <= 1) {
        paginationContainer.style.display = 'none';
        return;
    }
    
    paginationContainer.style.display = 'flex';
    
    const controls = paginationContainer.querySelector('.page-controls');
    const info = paginationContainer.querySelector('.entries-info');
    
    if (controls) {
        let html = '';
        html += `<button class="page-prev" aria-label="Previous page" ${currentPage === 1 ? 'disabled' : ''}><i class="fa-solid fa-chevron-left"></i></button>`;
        
        for (let i = 1; i <= totalPages; i++) {
            if (i === 1 || i === totalPages || (i >= currentPage - 1 && i <= currentPage + 1)) {
                html += `<button class="page-num ${i === currentPage ? 'active' : ''}" data-page="${i}">${i}</button>`;
            } else if (i === currentPage - 2 || i === currentPage + 2) {
                html += `<span>...</span>`;
            }
        }
        
        html += `<button class="page-next" aria-label="Next page" ${currentPage === totalPages ? 'disabled' : ''}><i class="fa-solid fa-chevron-right"></i></button>`;
        controls.innerHTML = html;
        
        controls.querySelectorAll('.page-num').forEach(btn => {
            btn.addEventListener('click', (e) => {
                currentLeadPage = parseInt(e.target.dataset.page);
                renderLeads();
            });
        });
        
        const prevBtn = controls.querySelector('.page-prev');
        if (prevBtn) prevBtn.addEventListener('click', () => {
            if (currentLeadPage > 1) {
                currentLeadPage--;
                renderLeads();
            }
        });
        
        const nextBtn = controls.querySelector('.page-next');
        if (nextBtn) nextBtn.addEventListener('click', () => {
            if (currentLeadPage < totalPages) {
                currentLeadPage++;
                renderLeads();
            }
        });
    }
    
    if (info) {
        const start = (currentPage - 1) * perPage + 1;
        const end = Math.min(currentPage * perPage, totalItems);
        info.innerHTML = `
            Showing ${start}-${end} of ${totalItems} entries 
        `;
    }
}
