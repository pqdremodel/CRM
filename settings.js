let currentUser = null;

document.addEventListener('app:init', async () => {
    // Logout handling
    const logoutBtn = document.getElementById('settings-logout-btn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async () => {
            await supabaseClient.auth.signOut();
            window.crmNavigation?.clear();
            window.Turbo ? window.Turbo.visit('login.html') : window.location.href = 'login.html';
        });
    }


    currentUser = await requireAuth({ waitForProfile: true });
    if (!currentUser) return;
    const profile = currentUser.profile || {};
    const loading = document.getElementById('settings-loading');
    document.getElementById('profile-email').textContent = currentUser.getDisplayName();
    crmDisplay.setAvatar(document.getElementById('profile-avatar'), currentUser.getDisplayName(), profile.avatar_url);
    if (!Object.keys(profile).length) {
        loading.textContent = 'Couldn’t load your profile. Reload the page to retry.';
        document.getElementById('settings-form').hidden = true;
    } else {
        loading.remove();
    }
    const parts = (profile.full_name || '').trim().split(/\s+/);
    const hasParts = profile.first_name || profile.last_name;
    document.getElementById('settings-email').value = currentUser.email;
    document.getElementById('settings-first-name').value = hasParts ? profile.first_name || '' : parts[0];
    document.getElementById('settings-last-name').value = hasParts ? profile.last_name || '' : parts.slice(1).join(' ');
    crmDisplay.setAvatar(avatarPreview, currentUser.getDisplayName(), profile.avatar_url);
    document.getElementById('settings-save-btn').disabled = false;
    document.querySelector('.settings-panels').hidden = false;
    window.crmNavigation?.restore();

    if (window.crmLocal) {
        document.getElementById('password-card').hidden = true;
        document.getElementById('push-status-text').textContent = 'Not available in the local workspace';
        document.getElementById('enable-push-btn').disabled = true;
        document.getElementById('settings-logout-btn').textContent = 'Leave local workspace';
        document.getElementById('settings-avatar-input').disabled = true;
        return;
    }
    // Check Notification Status
    if (!('Notification' in window)) {
        document.getElementById('push-status-text').textContent = 'Notifications are unavailable in this browser.';
    } else if (Notification.permission === 'granted') {
        document.getElementById('push-status-text').textContent = 'Enabled';
        document.getElementById('enable-push-btn').textContent = 'Enabled';
        document.getElementById('enable-push-btn').disabled = true;
    } else {
        document.getElementById('enable-push-btn').disabled = false;
    }
});

// Avatar Upload Preview
const avatarContainer = document.getElementById('avatar-container');
const avatarInput = document.getElementById('settings-avatar-input');
const avatarPreview = document.getElementById('settings-avatar-preview');
let selectedAvatarFile = null;

avatarContainer.addEventListener('click', () => {
    avatarInput.click();
});

avatarInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
        selectedAvatarFile = file;
        const reader = new FileReader();
        reader.onload = (e) => {
            crmDisplay.setAvatar(avatarPreview,currentUser.getDisplayName(),e.target.result);
        };
        reader.readAsDataURL(file);
    }
});

// Save Settings
const settingsForm = document.getElementById('settings-form');
settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('settings-save-btn');
    const firstName = document.getElementById('settings-first-name').value.trim();
    const lastName = document.getElementById('settings-last-name').value.trim();
    
    if (btn.disabled) return;
    const status = document.getElementById('settings-status');
    if (!firstName) {
        status.textContent = 'Enter a first name.';
        document.getElementById('settings-first-name').focus();
        return;
    }
    status.textContent = '';
    
    const originalText = btn.textContent;
    btn.textContent = 'Saving...';
    btn.disabled = true;
    
    try {
        let avatarUrl = currentUser.profile?.avatar_url;
        
    // Handle avatar upload if a new file was selected
        if (selectedAvatarFile) {
            const fileExt = selectedAvatarFile.name.split('.').pop();
            const fileName = `${currentUser.id}_${Date.now()}.${fileExt}`;
            
            const { error: uploadError } = await supabaseClient.storage
                .from('avatars')
                .upload(fileName, selectedAvatarFile, { upsert: true });
                
            if (uploadError) {
                console.error("Storage Error:", uploadError);
                throw new Error("Storage Error: " + uploadError.message);
            }
            
            const { data: { publicUrl } } = supabaseClient.storage
                .from('avatars')
                .getPublicUrl(fileName);
                
            avatarUrl = publicUrl;
        }
    
        // Update profile in DB
        const { error } = await supabaseClient
            .from('profiles')
            .update({ 
                first_name: firstName,
                last_name: lastName,
                full_name: `${firstName} ${lastName}`.trim(),
                avatar_url: avatarUrl
            })
            .eq('id', currentUser.id).select('id').single();
            
        if (error) {
            console.error("DB Error:", error);
            throw new Error("Database Error: " + error.message);
        }
        
        status.textContent = 'Profile saved.';
        
        // Update local session
        if (!currentUser.profile) currentUser.profile = {};
        currentUser.profile.first_name = firstName;
        currentUser.profile.last_name = lastName;
        currentUser.profile.full_name = `${firstName} ${lastName}`.trim();
        currentUser.profile.avatar_url = avatarUrl;
        
        // Update global UI
        crmDisplay.setAvatar(document.getElementById('profile-avatar'), currentUser.getDisplayName(), avatarUrl);
        document.getElementById('profile-email').textContent = currentUser.getDisplayName();
        crmDisplay.setAvatar(avatarPreview,currentUser.getDisplayName(),avatarUrl);
        selectedAvatarFile = null;
        
    } catch (error) {
        console.error("Error updating profile:", error);
        status.textContent = 'Couldn’t save your profile. Check your connection and retry.';
    } finally {
        btn.textContent = originalText;
        btn.disabled = false;
    }
});

// Push Notifications Enable
document.getElementById('enable-push-btn').addEventListener('click', async () => {
    if (typeof requestNotificationPermission === 'function') {
        const granted = await requestNotificationPermission();
        if (granted) {
            document.getElementById('push-status-text').textContent = 'Enabled';
            document.getElementById('enable-push-btn').textContent = 'Enabled';
            document.getElementById('enable-push-btn').disabled = true;
            
            // Subscribes user if granted
            if (typeof subscribeUserToPush === 'function') {
                await subscribeUserToPush();
                alert('Push notifications configured for this device!');
            }
        } else {
            alert('Notification permission was denied. You may need to enable it in your browser settings.');
        }
    } else {
        alert('Push notifications script not loaded.');
    }
});
