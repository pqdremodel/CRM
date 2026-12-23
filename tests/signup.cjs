const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function setup({ hash = '', session = null, signupError = null, resendError = null, loginError = null } = {}) {
    const elements = {}, requests = [];
    const element = id => elements[id] ??= {
        style: {}, hidden: id === 'resend-verification', value: '', textContent: '',
        addEventListener(type, fn) { this[type] = fn; },
        reportValidity() { return true; }
    };
    const auth = {
        getSession: async () => ({ data: { session } }),
        signUp: async payload => { requests.push(payload); return { data: { session: null }, error: signupError }; },
        resend: async payload => { requests.push(payload); return { error: resendError }; },
        signInWithPassword: async () => ({error: loginError})
    };
    const location = { hash, search:'', href:'http://localhost:8080/login.html' + hash };
    let init;
    vm.runInNewContext(fs.readFileSync('login.js','utf8'), {
        window: { location, history:{replaceState(_state,_title,url){ location.href=url; }} },
        URLSearchParams, supabaseClient: {auth},
        document: { getElementById:element, addEventListener(type,fn){ if (type === 'app:init') init=fn; } }
    });
    await init();
    element('email').value = ' example@example.test ';
    element('password').value = 'test-only';
    return { element, requests, location };
}

test('signup and resend use the same approved CRM destination even on a local browser', async () => {
    const {element,requests} = await setup();
    await element('signup-btn').click();
    assert.equal(requests[0].email,'example@example.test');
    assert.equal(requests[0].options.emailRedirectTo,'https://crm-pqd2.vercel.app/login.html');
    assert.match(element('success-message').textContent,/check your email/i);
    assert.equal(element('resend-verification').hidden,false);
    await element('resend-verification').click();
    assert.equal(requests[1].type,'signup');
    assert.equal(requests[1].options.emailRedirectTo,requests[0].options.emailRedirectTo);
    assert.equal('password' in requests[1],false);
});

test('expired verification offers a fresh link and clears the URL', async () => {
    const {element,location,requests} = await setup({hash:'#error=access_denied&error_code=otp_expired'});
    assert.match(element('error-message').textContent,/expired/i);
    assert.equal(location.href,'login.html');
    assert.equal(element('resend-verification').hidden,false);
    assert.equal(requests.length,0);
});

test('verification with an established session proceeds to the CRM', async () => {
    const {location} = await setup({hash:'#type=signup',session:{user:{id:'user'}}});
    assert.equal(location.href,'clients.html');
});

test('unconfirmed sign-in offers resend and reports delivery errors',async()=>{
    const {element} = await setup({loginError:{code:'email_not_confirmed',message:'Email not confirmed'},resendError:{message:'Rate limit reached'}});
    await element('login-form').submit({preventDefault(){}});
    assert.equal(element('resend-verification').hidden,false);
    await element('resend-verification').click();
    assert.equal(element('error-message').textContent,'Rate limit reached');
    assert.equal(element('resend-verification').disabled,false);
    assert.equal(element('success-message').style.display,'none');
});

test('the form never claims a confirmation email was sent after a signup error',async()=>{
    const {element} = await setup({signupError:{message:'Unable to send email'}});
    await element('signup-btn').click();
    assert.equal(element('error-message').textContent,'Unable to send email');
    assert.equal(element('success-message').style.display,'none');
    assert.equal(element('signup-btn').disabled,false);
});

test('rapid clicks send only one confirmation request', async () => {
    const {element,requests}=await setup();
    await Promise.all([element('signup-btn').click(),element('signup-btn').click()]);
    assert.equal(requests.length,1);
});
