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
        globalThis.projectColors?.load();
        await fetchClients();

    }


});

const tbody = document.getElementById('clients-body');

async function fetchClients() {
    const { data, error } = await supabaseClient
        .from('clients')
        .select('id,name,project_name,client_name,location,price,status,project_steps,production_steps,completion_steps,warranty_steps,created_at').eq('awaiting_consultation',false)
        .order('created_at', { ascending: false });
        
    if (!error && data) {
        clients = data;
        const page = window.crmNavigation?.state.page;
        if (Number.isInteger(page)) currentClientPage = Math.max(1, Math.min(page, Math.ceil(data.length / itemsPerPage)));
        renderClients();
        window.crmNavigation?.restore();
    } else {
        console.error("Error fetching clients:", error);
        const empty = document.getElementById('clients-empty');
        empty.hidden = false;
        empty.textContent = 'Projects could not be loaded. Please refresh to try again.';
    }
}

function renderClients() {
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
            <td class="col-checkbox"><input type="checkbox" aria-label="Select project"></td>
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
            </td>
            <td class="col-actions"><button type="button" class="client-delete delete-btn" data-id="${client.id}" aria-label="Delete project"><i class="fa-regular fa-trash-can" aria-hidden="true"></i></button></td>
        `;
        
        // Add click listener to row cells except checkbox and actions
        tr.querySelectorAll('td:not(.col-checkbox):not(.col-actions)').forEach(td => {
            td.addEventListener('click', (event) => {
                if (event.target.closest('a')) return;
                window.location.href = `project.html?id=${client.id}`;
            });
        });
        
        tbody.appendChild(tr);
    });

    // Add event listeners to delete buttons
    document.querySelectorAll('.delete-btn').forEach(btn => {
        btn.addEventListener('click', async function(e) {
            e.stopPropagation(); // prevent row click
            const id = this.getAttribute('data-id');
            const project = clients.find(item => item.id === id);
            if (!window.confirm(`Delete ${project?.project_name || project?.name || 'this project'}?\n\nThis permanently deletes the project and its history. This cannot be undone. Choose Cancel to keep it.`)) return;
            this.disabled = true;
            const { error } = await supabaseClient.from('clients').delete().eq('id', id);
            if (!error) {
                clients = clients.filter(c => c.id !== id);
                renderClients();
            } else {
                this.disabled = false;
                console.error("Delete error:", error);
                alert("Failed to delete project.");
            }
        });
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
        html += `<button class="page-prev" ${currentPage === 1 ? 'disabled' : ''}><i class="fa-solid fa-chevron-left"></i></button>`;
        
        for (let i = 1; i <= totalPages; i++) {
            if (i === 1 || i === totalPages || (i >= currentPage - 1 && i <= currentPage + 1)) {
                html += `<button class="page-num ${i === currentPage ? 'active' : ''}" data-page="${i}">${i}</button>`;
            } else if (i === currentPage - 2 || i === currentPage + 2) {
                html += `<span>...</span>`;
            }
        }
        
        html += `<button class="page-next" ${currentPage === totalPages ? 'disabled' : ''}><i class="fa-solid fa-chevron-right"></i></button>`;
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
            <span class="show-dropdown">Show ${perPage} <i class="fa-solid fa-chevron-up"></i></span>
        `;
    }
}

// Load projects after the authenticated session is available.
