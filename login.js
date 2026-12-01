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

    // Check if already logged in
    try {
        const { data } = await supabaseClient.auth.getSession();
        if (data.session) {
            window.Turbo ? window.Turbo.visit('clients.html') : window.location.href = 'clients.html';
            return;
        }
    } catch(e) {}

    const loginForm = document.getElementById('login-form');
    const signupBtn = document.getElementById('signup-btn');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const errorMsg = document.getElementById('error-message');
    const successMsg = document.getElementById('success-message');

    if (window.crmLocal) {
        document.querySelector('label[for="email"]').textContent = 'Username';
        emailInput.type = 'text'; emailInput.placeholder = 'ADMIN'; emailInput.autocomplete = 'username';
        passwordInput.autocomplete = 'current-password';
        signupBtn.hidden = true;
        signupBtn.style.display = 'none';
    }

    // Handle Login
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        errorMsg.style.display = 'none';
        successMsg.style.display = 'none';
        
        const email = emailInput.value;
        const password = passwordInput.value;

        const { data, error } = await supabaseClient.auth.signInWithPassword({
            email,
            password
        });

        if (error) {
            errorMsg.textContent = error.message;
            errorMsg.style.display = 'block';
        } else {
            window.Turbo ? window.Turbo.visit('clients.html') : window.location.href = 'clients.html';
        }
    });

    // Handle Signup
    signupBtn.addEventListener('click', async () => {
        errorMsg.style.display = 'none';
        successMsg.style.display = 'none';
        
        const email = emailInput.value;
        const password = passwordInput.value;
        
        if (!email || !password) {
            errorMsg.textContent = 'Please enter an email and password to sign up.';
            errorMsg.style.display = 'block';
            return;
        }

        const { data, error } = await supabaseClient.auth.signUp({
            email,
            password
        });

        if (error) {
            errorMsg.textContent = error.message;
            errorMsg.style.display = 'block';
        } else {
            successMsg.textContent = 'Account created successfully! You can now sign in.';
            successMsg.style.display = 'block';
        }
    });
});
