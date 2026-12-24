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
                directoryRows('clients','id,project_name,client_name,contact:crm_contacts!client_id(name),location,address,price,sales_steps,phase_assignments,awaiting_consultation,created_at', q => q.eq('awaiting_consultation',true))
            ], ([legacy, jobs], firstPage, filtered, partial) => {
                leads = legacy;
                currentLeadPage = firstPage ? 1 : window.crmNavigation?.state.page || 1;
                renderLeads();
                renderConsultations(jobs, !legacy.length && !filtered && !partial);
            });
        }
        finally { window.crmNavigation?.restore('leads'); window.crmNavigation?.restore('consultations'); }
    }


});

const legacyList = document.getElementById('leads-body');

function renderLeads() {
    currentLeadPage = Math.max(1, Math.min(currentLeadPage, Math.ceil(leads.length / itemsPerPage)));
    if (window.crmNavigation) window.crmNavigation.state.page = currentLeadPage;
    legacyList.replaceChildren();
    const start = (currentLeadPage - 1) * itemsPerPage;
    for (const lead of leads.slice(start, start + itemsPerPage)) {
        const card = leadCard(lead.name, 'lead-details.html?id=' + encodeURIComponent(lead.id));
        card.classList.add('contact-lead');
        const heading = card.querySelector('.lead-card-heading');
        const badge = heading.querySelector('.lead-card-avatar');
        badge.textContent = crmDisplay.initials(lead.name) || '–';
        recordActions(heading, 'leads', lead);
        const facts = document.createElement('div');
        facts.className = 'lead-card-facts';
        const status = document.createElement('span');
        status.className = 'lead-card-status';
        status.textContent = lead.status || 'No status';
        facts.append(leadFact('Project type', lead.service_type), leadFact('Phone', crmDisplay.phone(lead.phone)),
            leadFact('Email', lead.email, 'lead-email'));
        const step = leadFact('Current step', legacyStepTitle(lead), 'lead-card-progress');
        step.append(status);
        card.append(facts, step);
        card.addEventListener('click', event => {
            if (!event.target.closest('a,button,details') && !window.getSelection().toString()) {
                card.querySelector('a').click();
            }
        });
        legacyList.append(card);
    }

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
