document.addEventListener('app:init', async () => {
    const currentUser = await requireAuth();
    if (!currentUser) return;
    if (currentUser) {
        document.getElementById('profile-email').textContent = currentUser.getDisplayName();
        document.getElementById('profile-avatar').src = currentUser.getAvatarUrl();
    }


    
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
            if(client.awaiting_consultation && client.client_id) {
                supabaseClient.from('client_contacts').select('email,phone').eq('id',client.client_id).single().then(({data:contact,error})=>{
                    if(error || !contact)return;
                    const info=document.createElement('div');info.className='job-client-contact';
                    for(const [value,prefix,label] of [[contact.email,'mailto:','Email client'],[contact.phone,'tel:','Call client']]){
                        if(!value)continue;
                        const link=document.createElement('a');link.href=prefix+value;link.textContent=value;link.setAttribute('aria-label',label+': '+value);info.append(link);
                    }
                    document.getElementById('project-client-display').after(info);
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
            document.getElementById('project-client-display').textContent = client.client_name || client.name;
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
            if (priceDisplay) priceDisplay.textContent = client.price || 'Not set';
            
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

            document.title = `${client.project_name || client.name} - CRM Dashboard`;
        } else {
            console.error("Error fetching client details:", error);
            document.getElementById('client-name-display').textContent = "Project Not Found";
        }

        // Auto-save logic with debounce
        let saveTimeout = null;
        const saveIndicator = document.getElementById('save-indicator');

        async function saveChanges() {
            if (!saveIndicator) return;
            saveIndicator.textContent = "Saving...";
            saveIndicator.style.opacity = "1";

            const updatedAddress = JSON.stringify({
                street: document.getElementById('client-address-street') ? document.getElementById('client-address-street').value : '',
                unit: document.getElementById('client-address-unit')?.value.trim() || '',
                city: document.getElementById('client-address-city') ? document.getElementById('client-address-city').value : '',
                state: document.getElementById('client-address-state') ? document.getElementById('client-address-state').value : '',
                zip: document.getElementById('client-address-zip') ? document.getElementById('client-address-zip').value : ''
            });
            const updatedNotes = document.getElementById('client-notes').value;

            const { error: updateError } = await supabaseClient
                .from('clients')
                .update({ address: updatedAddress, location: Object.values(JSON.parse(updatedAddress)).filter(Boolean).join(', '), notes: updatedNotes })
                .eq('id', clientId);
                
            if (!updateError) {
                saveIndicator.textContent = "Saved";
                setTimeout(() => {
                    saveIndicator.style.opacity = "0";
                }, 2000);
            } else {
                console.error("Error updating client:", updateError);
                saveIndicator.textContent = "Error saving";
            }
        }

        function handleInput() {
            if (!saveIndicator) return;
            saveIndicator.textContent = "Unsaved changes...";
            saveIndicator.style.opacity = "1";
            
            if (saveTimeout) clearTimeout(saveTimeout);
            saveTimeout = setTimeout(saveChanges, 1000); // 1s debounce
        }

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
                                
                                const div = document.createElement('div');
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
