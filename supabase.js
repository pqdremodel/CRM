// Load Supabase from CDN
const SUPABASE_URL = 'https://xgnhxdrjcuhnvrmpsxef.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhnbmh4ZHJqY3VobnZybXBzeGVmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA4ODQ3NDksImV4cCI6MjEwNjQ2MDc0OX0.1yxQCg1cuqZqIbYcwJkMYTIqbnADGnG62W6yL307_Rs';

let supabaseClient = null;

try {
    if (window.crmLocal) {
        supabaseClient = window.crmLocal;
    } else if (typeof supabase !== 'undefined') {
        supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        // Keep legacy pages working while using the imported live workspace for projects.
        const from = supabaseClient.from.bind(supabaseClient);
        const workspaceTables = { clients: 'crm_projects', client_contacts: 'crm_contacts', project_defaults: 'crm_procedure_defaults' };
        supabaseClient.from = table => from(workspaceTables[table] || table);
    } else {
        console.error("Supabase CDN not loaded properly.");
    }
} catch (e) {
    console.error("Failed to initialize Supabase client. Your API key might be invalid:", e);
    // Force a redirect or show an alert if initialization fails
    alert("Supabase Error: The provided API key is invalid. Please check your Supabase Anon Key.");
}

// Auth check function for protected pages
async function requireAuth({ waitForProfile = false } = {}) {
    try {
        if (window.crmLocal) {
            const user = await window.crmLocal.user();
            window.crmNavigation?.account(user?.id);
            return user;
        }
        if (!supabaseClient) {
            window.Turbo ? window.Turbo.visit('login.html') : window.location.href = 'login.html';
            return null;
        }
        
        const { data, error } = await supabaseClient.auth.getSession();
        
        if (error || !data.session) {
            // Not logged in, redirect to login page
            window.Turbo ? window.Turbo.visit('login.html') : window.location.href = 'login.html';
            return null;
        }
        const user = data.session.user;
        window.crmNavigation?.account(user.id);
        user.profile = {};
        // Identity is already available from the session. Profile decoration must
        // not hold up project, lead, calendar or message requests.
        const profileReady = (async () => {
            try {
                const { data: profile, error } = await supabaseClient
                    .from('profiles').select('*').eq('id', user.id).single();
                if (!error && profile) user.profile = profile;
                return user.profile;
            } catch (error) {
                console.warn('Profile could not be loaded:', error);
                return user.profile;
            }
        })();

        // Helper to get name
        user.getDisplayName = function() {
            if (this.profile && this.profile.first_name) {
                return `${this.profile.first_name} ${this.profile.last_name || ''}`.trim();
            } else if (this.profile && this.profile.full_name) {
                return this.profile.full_name;
            }
            return this.email;
        };
        
        user.getAvatarUrl = function() {
            return this.profile?.avatar_url || crmDisplay.avatar(this.getDisplayName());
        };
        const drawerAvatar = document.getElementById('profile-avatar');
        if (drawerAvatar) drawerAvatar.onerror = () => {
            drawerAvatar.onerror = null;
            drawerAvatar.src = crmDisplay.avatar(user.getDisplayName());
        };

        if (waitForProfile) await profileReady;
        else profileReady.then(() => {
            const name = document.getElementById('profile-email');
            const avatar = document.getElementById('profile-avatar');
            const account = document.getElementById('account-name');
            if (name) name.textContent = user.getDisplayName();
            if (avatar) crmDisplay.setAvatar(avatar, user.getDisplayName(), user.profile?.avatar_url);
            if (account) account.textContent = user.getDisplayName();
        });
        if (!window.notificationsSetup) {
            window.notificationsSetup = true;
            // Let the primary page query start before notification requests.
            setTimeout(() => setupGlobalNotifications(user), 1200);
        }
        return user;
    } catch (err) {
        console.error("Auth error:", err);
        window.Turbo ? window.Turbo.visit('login.html') : window.location.href = 'login.html';
        return null;
    }
}

function setupGlobalNotifications(currentUser) {
    // Add toast container to DOM if it doesn't exist
    if (!document.getElementById('toast-container')) {
        const container = document.createElement('div');
        container.id = 'toast-container';
        document.body.appendChild(container);
    }

    supabaseClient
        .channel('global-notifications')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, async (payload) => {
            const msg = payload.new;
            
            // Only notify if we are the receiver
            if (msg.receiver_id === currentUser.id) {
                // Fetch sender info
                const { data: sender } = await supabaseClient
                    .from('profiles')
                    .select('full_name, email')
                    .eq('id', msg.sender_id)
                    .single();
                    
                const senderName = sender?.full_name || sender?.email || 'A team member';
                
                // Show Toast Notification
                showToast(senderName, msg.content);
                
                // Update global unread badge
                updateGlobalUnreadCount(currentUser.id);
            }
        })
        .on('postgres_changes', {event:'UPDATE', schema:'public', table:'messages', filter:'receiver_id=eq.' + currentUser.id},
            () => updateGlobalUnreadCount(currentUser.id))
        .subscribe();
        
    const refresh = () => {
        if (!document.hidden) updateGlobalUnreadCount(currentUser.id);
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    refresh();
}

let countRequest = 0;
async function updateGlobalUnreadCount(userId) {
    if (!window.crmNavigation) return;
    const request = ++countRequest;
    try {
        const {count, error} = await supabaseClient.from('messages')
            .select('id', {count:'exact', head:true})
            .eq('receiver_id', userId).eq('is_read', false);
        if (!error && request === countRequest) window.crmNavigation.showUnread(count);
    } catch (error) {
        console.warn('Unread count unavailable', error);
    }
}

function showToast(title, message) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    
    const toast = document.createElement('div');
    toast.className = 'toast';
    
    toast.innerHTML = `
        <div class="toast-icon">
            <i class="fa-regular fa-message"></i>
        </div>
        <div class="toast-content">
            <div class="toast-title">${title} sent a message</div>
            <p class="toast-desc">${message}</p>
        </div>
    `;
    
    // Clicking the toast navigates to messages
    toast.style.cursor = 'pointer';
    toast.addEventListener('click', () => {
        window.Turbo ? window.Turbo.visit('messages.html') : window.location.href = 'messages.html';
    });
    
    container.appendChild(toast);
    
    // Animate in
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            toast.classList.add('show');
        });
    });
    
    // Remove after 5 seconds
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 400); // Wait for transition
    }, 5000);
}
