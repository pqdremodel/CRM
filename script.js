const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
let clients = [];
let currentClientPage = 1;
const itemsPerPage = 10;

// Auth Setup
let currentUser = null;
document.addEventListener('app:init', async () => {
    currentUser = await requireAuth();
    if (currentUser) {
        document.getElementById('profile-email').textContent = currentUser.getDisplayName();
        document.getElementById('profile-avatar').src = currentUser.getAvatarUrl();
        await startDirectory(() => [
            directoryRows('clients','id,name,project_name,client_name,location,price,status,project_steps,production_steps,completion_steps,warranty_steps,phase_assignments,created_at',q => q.eq('awaiting_consultation',false))
        ], ([rows], firstPage, filtered) => {
            clients = rows;
            currentClientPage = firstPage ? 1 : window.crmNavigation?.state.page || 1;
            renderClients();
            document.getElementById('clients-empty').hidden = filtered || rows.length > 0;
        });
        window.crmNavigation?.restore();

    }


});

const tbody = document.getElementById('clients-body');

function renderClients() {
    currentClientPage = Math.max(1, Math.min(currentClientPage, Math.ceil(clients.length / itemsPerPage)));
    if (window.crmNavigation) window.crmNavigation.state.page = currentClientPage;
    tbody.innerHTML = '';
    document.getElementById('clients-empty').hidden = clients.length > 0;
    
    const startIndex = (currentClientPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const paginatedClients = clients.slice(startIndex, endIndex);
    
    paginatedClients.forEach((client) => {
        const tr = document.createElement('tr');
        globalThis.projectColors?.paint(tr, client.id);
        const overview = projectOverview(client);
        
        const statusClass = overview.complete ? 'status-complete' : 'status-ongoing';
        
        tr.innerHTML = `
            <td class="client-card-name">
                <div class="client-name" style="cursor: pointer;">
                    <div class="client-icon" aria-hidden="true"></div>
                    <a class="project-name-link" href="project.html?id=${encodeURIComponent(client.id)}">${escapeHTML(client.project_name || client.name)} <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></a>
                </div>
            </td>
            <td class="client-card-type" data-label="Client" style="cursor: pointer;">${escapeHTML(client.client_name || client.name)}</td>
            <td class="client-card-location" data-label="Address" style="cursor: pointer;">${escapeHTML(client.location)}</td>
            <td class="client-card-price" data-label="Project value" style="cursor: pointer;">${escapeHTML(client.price || 'Not set')}</td>
            <td class="client-card-status" style="cursor: pointer;"><span class="status-badge ${statusClass}">${escapeHTML(overview.complete ? client.status : overview.phase.name)}</span></td>
            <td class="client-card-progress">
                <div class="project-progress-heading"><span class="project-step-value"><small>${overview.ongoingProject ? 'STATUS' : overview.step ? `CURRENT STEP · ${overview.index + 1}` : 'PROCEDURE'}</small><span>${escapeHTML(overview.ongoingProject ? overview.phaseLabel : overview.step?.title || 'No procedure assigned')}</span></span><strong>${overview.tasks.length ? overview.percent + '%' : '—'}</strong></div>
                <div class="progress-track" role="progressbar" aria-label="Procedure completion" aria-valuenow="${overview.percent}" aria-valuemin="0" aria-valuemax="100"><span style="width:${overview.percent}%"></span></div>
                <div class="project-progress-count">${overview.done} of ${overview.tasks.length} tasks complete</div>
                ${overview.nextTask && !overview.complete ? `<p class="project-next-owner">${escapeHTML(assignmentLabel(overview.owner))} · ${escapeHTML(overview.nextTask.title)}</p>` : ''}
            </td>
            <td class="col-actions"></td>
        `;
        
        // Add click listener to row cells except checkbox and actions
        tr.querySelectorAll('td:not(.col-checkbox):not(.col-actions)').forEach(td => {
            td.addEventListener('click', (event) => {
                if (event.target.closest('a')) return;
                window.location.href = `project.html?id=${client.id}`;
            });
        });
        
        recordActions(tr.querySelector('.col-actions'),'clients',client);
        tbody.appendChild(tr);
    });

    renderPagination(clients.length, currentClientPage, itemsPerPage);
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
                currentClientPage = parseInt(e.target.dataset.page);
                renderClients();
            });
        });
        
        const prevBtn = controls.querySelector('.page-prev');
        if (prevBtn) prevBtn.addEventListener('click', () => {
            if (currentClientPage > 1) {
                currentClientPage--;
                renderClients();
            }
        });
        
        const nextBtn = controls.querySelector('.page-next');
        if (nextBtn) nextBtn.addEventListener('click', () => {
            if (currentClientPage < totalPages) {
                currentClientPage++;
                renderClients();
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

// Load projects after the authenticated session is available.
