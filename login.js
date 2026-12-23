// Read the callback flags before the auth client consumes the URL fragment.
const signupCallback = (() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    return {
        failed: [query, fragment].some(params => params.has('error') || params.has('error_code')),
        signup: fragment.get('type') === 'signup'
    };
})();

document.addEventListener('app:init', async () => {
    const passwordField = document.getElementById('password');
    const visibilityButton = document.getElementById('toggle-password');
    visibilityButton.addEventListener('click', () => {
        const show = passwordField.type === 'password';
        passwordField.type = show ? 'text' : 'password';
        visibilityButton.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        visibilityButton.querySelector('span').textContent = show ? 'Hide' : 'Show';
        visibilityButton.querySelector('i').className = show ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye';
    });
    if (!supabaseClient) {
        document.getElementById('error-message').textContent = 'Invalid Supabase API Key. Please update supabase.js with the correct Anon Key.';
        document.getElementById('error-message').style.display = 'block';
        return;
    }

    // Only this exact HTTPS address is approved for signup verification.
    const emailRedirectTo = 'https://crm-pqd2.vercel.app/login.html';
    const resend = document.getElementById('resend-verification');
    const errorMsg = document.getElementById('error-message');
    const successMsg = document.getElementById('success-message');

    function showMessage(message, error = false, canResend = false) {
        errorMsg.style.display = successMsg.style.display = 'none';
        resend.hidden = !canResend || !!window.crmLocal;
        if (!message) return;
        const target = error ? errorMsg : successMsg;
        target.textContent = message;
        target.style.display = 'block';
    }

    // Check if already logged in
    try {
        const { data } = await supabaseClient.auth.getSession();
        if (signupCallback.failed || signupCallback.signup) window.history.replaceState(null, '', 'login.html');
        if (signupCallback.failed) {
            showMessage('This link is invalid or has expired. Try signing in first. If your email is still unconfirmed, enter it and request a new link.', true, true);
        } else if (data.session) {
            window.Turbo ? window.Turbo.visit('clients.html') : window.location.href = 'clients.html';
            return;
        }
    } catch(e) {}

    const loginForm = document.getElementById('login-form');
    const signupBtn = document.getElementById('signup-btn');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    if (window.crmLocal) {
        document.querySelector('label[for="email"]').textContent = 'Username';
        emailInput.type = 'text'; emailInput.placeholder = 'ADMIN'; emailInput.autocomplete = 'username';
        passwordInput.autocomplete = 'current-password';
        signupBtn.hidden = true;
        signupBtn.style.display = 'none';
    }

    loginForm.addEventListener('submit', async event => {
        event.preventDefault();
        showMessage('');
        try {
            const { error } = await supabaseClient.auth.signInWithPassword({
                email: emailInput.value.trim(), password: passwordInput.value
            });
            if (error) {
                showMessage(error.message, true, error.code === 'email_not_confirmed');
            } else {
                window.Turbo ? window.Turbo.visit('clients.html') : window.location.href = 'clients.html';
            }
        } catch {
            showMessage('Unable to sign in. Check your connection and try again.', true);
        }
    });

    async function requestVerification(isResend) {
        if (window.crmLocal || signupBtn.disabled || resend.disabled) return;
        if (!(isResend ? emailInput : loginForm).reportValidity()) return;
        const email = emailInput.value.trim();
        signupBtn.disabled = resend.disabled = true;
        showMessage('', false, isResend);
        try {
            const options = {emailRedirectTo};
            const { data, error } = isResend
                ? await supabaseClient.auth.resend({type: 'signup', email, options})
                : await supabaseClient.auth.signUp({email, password: passwordInput.value, options});
            if (error) {
                showMessage(error.message, true, isResend);
            } else if (data?.session) {
                window.location.href = 'clients.html';
            } else {
                showMessage('Check your email and open the latest verification link. If you already verified your email, sign in below.', false, true);
            }
        } catch {
            showMessage('Unable to request verification. Check your connection and try again.', true, isResend);
        } finally {
            signupBtn.disabled = resend.disabled = false;
        }
    }
    signupBtn.addEventListener('click', () => requestVerification(false));
    resend.addEventListener('click', () => requestVerification(true));
}, { once: true });
