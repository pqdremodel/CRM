document.addEventListener('app:init', async () => {
    const currentUser = await requireAuth();
    if (!currentUser) return;
    if (currentUser) {
        document.getElementById('profile-email').textContent = currentUser.getDisplayName();
        document.getElementById('profile-avatar').src = currentUser.getAvatarUrl();
    }


    
    const toggle = document.querySelector('.overview-toggle');
    toggle.addEventListener('click', () => {
        const expanded = toggle.getAttribute('aria-expanded') !== 'true';
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.textContent = expanded ? 'Hide project details' : 'Project details';
    });

    // Get client UUID from URL query parameter
    const urlParams = new URLSearchParams(window.location.search);
    const clientId = urlParams.get('id');

    if (clientId) {
        globalThis.projectColors?.load();
        globalThis.projectColors?.paint(document.body, clientId);
        // Fetch client from Supabase
        const { data: client, error } = await supabaseClient
            .from('clients')
            .select('*')
            .eq('id', clientId)
            .single();

        if (client && !error) {
            window.crmNavigation?.job(client.awaiting_consultation);
            window.loadProjectChecklist(client);
            document.getElementById('lead-source-display').textContent = client.lead_source || 'Not set';
            if (client.lead_source === 'Referral' && client.referred_by_client_id) {
                supabaseClient.from('client_contacts').select('name').eq('id',client.referred_by_client_id).single().then(({data:referrer})=>{
                    if(referrer) document.getElementById('lead-source-display').textContent = 'Referral — ' + referrer.name;
                });
            }
            if(client.awaiting_consultation) {
                document.querySelectorAll('.home-floating-nav a').forEach(link=>{
                    const active=link.getAttribute('href')==='leads.html';link.classList.toggle('is-active',active);
                    if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
                });
            }
            // Update the DOM with client data
            document.getElementById('client-name-display').textContent = client.project_name || client.name;
            const refreshContact = () => showProjectContact(client);
            refreshContact();
            window.addEventListener('pageshow', event => { if (event.persisted) refreshContact(); });
            document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshContact(); });
            document.getElementById('client-type-display').textContent = client.type || 'Not specified';
            
            const statusDisplay = document.getElementById('client-status-display');
            if (statusDisplay) {
                const overview = projectOverview(client);
                statusDisplay.textContent = overview.complete ? client.status : overview.phase.name;
                if (overview.complete) {
                    statusDisplay.className = 'tag tag-match'; // Change style for complete
                }
            }

            const locationDisplay = document.getElementById('client-location-display');
            if (locationDisplay) locationDisplay.textContent = client.location;
            
            const priceDisplay = document.getElementById('client-price-display');
            if (priceDisplay) priceDisplay.textContent = crmDisplay.money(client.price,true);
            
            // Populate Address and Notes
            try {
                const addrObj = JSON.parse(client.address || "{}");
                const streetEl = document.getElementById('client-address-street');
                if (streetEl) streetEl.value = addrObj.street || client.address || '';
                
                const unitEl = document.getElementById('client-address-unit');
                if (unitEl) unitEl.value = addrObj.unit || '';
                const cityEl = document.getElementById('client-address-city');
                if (cityEl) cityEl.value = addrObj.city || '';
                
                const stateEl = document.getElementById('client-address-state');
                if (stateEl) stateEl.value = addrObj.state || '';
                
                const zipEl = document.getElementById('client-address-zip');
                if (zipEl) zipEl.value = addrObj.zip || '';
            } catch(e) {
                const streetEl = document.getElementById('client-address-street');
                if (streetEl) streetEl.value = client.address || '';
            }
            
            const notesInput = document.getElementById('client-notes');
            if (notesInput) notesInput.value = client.notes || '';

            document.title = `${client.project_name || client.name || 'Project Details'} · PQD Remodels`;
        } else {
            console.error("Error fetching client details:", error);
            recordUnavailable(document.getElementById('client-name-display'),'Project');
            return;
        }

        const handleInput = recordAutosave(document.getElementById('client-notes'), 'project', () => {
            const updatedAddress = JSON.stringify({
                street: document.getElementById('client-address-street') ? document.getElementById('client-address-street').value : '',
                unit: document.getElementById('client-address-unit')?.value.trim() || '',
                city: document.getElementById('client-address-city') ? document.getElementById('client-address-city').value : '',
                state: document.getElementById('client-address-state') ? document.getElementById('client-address-state').value : '',
                zip: document.getElementById('client-address-zip') ? document.getElementById('client-address-zip').value : ''
            });
            const updatedNotes = document.getElementById('client-notes').value;

            return supabaseClient
                .from('clients')
                .update({ address: updatedAddress, location: Object.values(JSON.parse(updatedAddress)).filter(Boolean).join(', '), notes: updatedNotes })
                .eq('id', clientId).select('id').single();
        });

        const addrStreetEl = document.getElementById('client-address-street');
        const addrUnitEl = document.getElementById('client-address-unit');
        const addrCityEl = document.getElementById('client-address-city');
        const addrStateEl = document.getElementById('client-address-state');
        const addrZipEl = document.getElementById('client-address-zip');
        const notesEl = document.getElementById('client-notes');
        
        const addressFields = document.getElementById('project-address-fields');
        const addressDisplay = document.getElementById('project-address-display');
        const editAddress = document.getElementById('edit-project-address');
        function updateAddressDisplay() {
            const street = [addrStreetEl?.value.trim(), addrUnitEl?.value.trim()].filter(Boolean).join(', ');
            const region = [addrStateEl?.value.trim(), addrZipEl?.value.trim()].filter(Boolean).join(' ');
            const locality = [addrCityEl?.value.trim(), region].filter(Boolean).join(', ');
            const primary = document.createElement('strong'); primary.textContent = street || locality || 'No address added';
            addressDisplay.replaceChildren(primary);
            if (street && locality) {
                const secondary = document.createElement('span'); secondary.textContent = locality; addressDisplay.append(secondary);
            }
        }
        updateAddressDisplay();
        editAddress.addEventListener('click', () => {
            const editing = addressFields.hidden;
            addressFields.hidden = !editing;
            addressDisplay.hidden = editing;
            editAddress.textContent = editing ? 'Done' : 'Edit address';
            editAddress.setAttribute('aria-expanded', String(editing));
            if (editing) addrStreetEl.focus();
            else updateAddressDisplay();
        });

        const btnOpenMap = document.getElementById('btn-open-map');
        if (btnOpenMap) {
            btnOpenMap.addEventListener('click', () => {
                const street = addrStreetEl ? addrStreetEl.value.trim() : '';
                const city = addrCityEl ? addrCityEl.value.trim() : '';
                const state = addrStateEl ? addrStateEl.value.trim() : '';
                const zip = addrZipEl ? addrZipEl.value.trim() : '';
                
                const fullAddress = [street, addrUnitEl?.value.trim(), city, state, zip].filter(Boolean).join(', ');
                if (fullAddress) {
                    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`;
                    window.open(url, '_blank');
                } else {
                    alert("Please enter an address first.");
                }
            });
        }
        
        let autocompleteTimeout = null;
        if (addrStreetEl) {
            addrStreetEl.addEventListener('input', (e) => {
                handleInput();
                
                const val = e.target.value;
                const suggestionsBox = document.getElementById('address-suggestions');
                if (val.length < 3) {
                    suggestionsBox.style.display = 'none';
                    return;
                }
                
                if (autocompleteTimeout) clearTimeout(autocompleteTimeout);
                autocompleteTimeout = setTimeout(async () => {
                    try {
                        const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(val)}&limit=15&bbox=-124.8,42.0,-116.4,49.0`);
                        const data = await res.json();

                        // Filter specifically for Washington and Oregon
                        const validStates = ['Washington', 'Oregon', 'WA', 'OR'];
                        const filteredFeatures = (data.features || []).filter(feat => {
                            return feat.properties.state && validStates.includes(feat.properties.state);
                        }).slice(0, 5);

                        if (filteredFeatures.length > 0) {
                            suggestionsBox.innerHTML = '';
                            filteredFeatures.forEach(feat => {
                                const props = feat.properties;
                                const street = props.street ? `${props.housenumber ? props.housenumber + ' ' : ''}${props.street}` : props.name;
                                const city = props.city || props.town || props.village || '';
                                const state = props.state || '';
                                const zip = props.postcode || '';
                                
                                const fullStr = [street, city, state, zip].filter(Boolean).join(', ');
                                
                                const div = document.createElement('button');
                                div.type = 'button'; div.className = 'address-choice';
                                div.style.padding = '10px 12px';
                                div.style.cursor = 'pointer';
                                div.style.borderBottom = '1px solid #eee';
                                div.textContent = fullStr;
                                
                                div.addEventListener('mouseover', () => div.style.background = '#f5f5f5');
                                div.addEventListener('mouseout', () => div.style.background = 'white');
                                
                                div.addEventListener('click', () => {
                                    addrStreetEl.value = street || '';
                                    if (addrCityEl) addrCityEl.value = city;
                                    if (addrStateEl) addrStateEl.value = state;
                                    if (addrZipEl) addrZipEl.value = zip;
                                    suggestionsBox.style.display = 'none';
                                    handleInput(); // Trigger save
                                });
                                
                                suggestionsBox.appendChild(div);
                            });
                            suggestionsBox.style.display = 'block';
                        } else {
                            suggestionsBox.style.display = 'none';
                        }
                    } catch (err) {
                        console.error('Autocomplete error:', err);
                    }
                }, 300); // 300ms debounce
            });
            
            // Hide on click outside
            document.addEventListener('click', (e) => {
                if (e.target !== addrStreetEl && !document.getElementById('address-suggestions').contains(e.target)) {
                    document.getElementById('address-suggestions').style.display = 'none';
                }
            });
        }
        
        if (addrUnitEl) addrUnitEl.addEventListener('input', handleInput);
        if (addrCityEl) addrCityEl.addEventListener('input', handleInput);
        if (addrStateEl) addrStateEl.addEventListener('input', handleInput);
        if (addrZipEl) addrZipEl.addEventListener('input', handleInput);
        if (notesEl) notesEl.addEventListener('input', handleInput);
    }
});


async function showProjectContact(project) {
    const name = document.getElementById('project-client-display');
    const links = document.getElementById('overview-contact');
    name.textContent = project.client_name || 'Client not linked';
    if (!project.client_id) {
        links.textContent = 'No linked contact information.';
        return;
    }
    const record = document.createElement('a');
    record.href = 'contacts.html?id=' + encodeURIComponent(project.client_id);
    record.textContent = project.client_name || 'View client';
    name.replaceChildren(record);
    links.textContent = 'Loading contact…';
    try {
        const {data, error} = await supabaseClient.from('client_contacts')
            .select('name,phone,email').eq('id',project.client_id).single();
        if (error || !data) throw error;
        record.textContent = data.name || record.textContent;
        links.replaceChildren(crmDisplay.contactLink('phone',data.phone), crmDisplay.contactLink('email',data.email));
    } catch {
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Retry';
        retry.onclick = () => showProjectContact(project);
        links.replaceChildren('Contact unavailable. ',retry);
    }
}
