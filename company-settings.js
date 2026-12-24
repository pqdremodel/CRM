// Keep bookmarks from the combined settings page working.
function redirectAccountBookmark() {
    if (['#profile-title', '#notifications-title', '#account-title', '#settings-form'].includes(location.hash)) {
        location.replace('account.html' + location.hash);
    }
}
redirectAccountBookmark();
window.addEventListener('hashchange', redirectAccountBookmark);
document.addEventListener('app:init', async () => {
    const user = await requireAuth();
    if (!user) return;
    document.getElementById('settings-loading').remove();
    document.getElementById('profile-email').textContent = user.getDisplayName();
    crmDisplay.setAvatar(document.getElementById('profile-avatar'), user.getDisplayName(), user.profile?.avatar_url);
    document.querySelector('.company-settings').hidden = false;
    window.crmNavigation?.restore();
});
