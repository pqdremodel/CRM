document.addEventListener('app:init', async () => {
    // Auth Check
    const currentUser = await requireAuth();
    if (!currentUser) return;
    if (currentUser) {
        document.getElementById('profile-email').textContent = currentUser.getDisplayName();
        document.getElementById('profile-avatar').src = currentUser.getAvatarUrl();
    }



    const projectChoice = document.getElementById('message-project');
    const projectStatus = document.getElementById('message-project-status');
    const highlightSelection = () => projectColors.paint(projectChoice, projectChoice.value);
    projectChoice.addEventListener('change', highlightSelection);
    projectColors.load().then(data => {
        if (!data) { projectStatus.textContent = 'Projects unavailable. Messages will be general.'; return; }
        const title = project => project.project_name || project.name || 'Untitled project';
        data.sort((a,b) => title(a).localeCompare(title(b)));
        data.forEach(project => projectChoice.append(new Option(title(project), project.id)));
        if (activeUser?.isDemo) projectChoice.value = activeUser.id;
        highlightSelection();
        projectStatus.textContent = 'Optional · adds messages and attachments to project history';
    });

    const contactList = document.getElementById('contact-list');
    const chatHistory = document.getElementById('chat-history');
    let activeUser = null;
    const messageParams = new URLSearchParams(window.location.search);
    const requestedMessage = messageParams.get('message');
    let requestedUser = messageParams.get('user');
    let messageTargetFound = false;
    const requestedDemo = messageParams.get('demo');
    const mobile = matchMedia('(max-width: 768px)');
    const mobileBackBtn = document.getElementById('mobile-back-btn');
    const messageInput = document.getElementById('message-input');
    const emptyChat = chatHistory.firstElementChild.cloneNode(true);
    const drafts = new Map();
    let restoring = false;
    let inboxY = 0;
    let inboxContact;
    let threadVersion = 0;

    function rememberDraft() {
        if (activeUser && !activeUser.isDemo) {
            drafts.set(activeUser.id, {text:messageInput.value, project:projectChoice.value});
        }
    }
    function openThread(item, type, id) {
        rememberDraft();
        threadVersion++;
        resetReceipts();
        const draft = type === 'user' && drafts.get(id);
        messageInput.value = draft?.text || '';
        messageInput.style.height = 'auto';
        projectChoice.value = draft?.project || '';
        highlightSelection();
        if (mobile.matches && !activeUser) {
            inboxY = window.scrollY;
            window.crmNavigation?.save();
            if (!restoring) history.pushState({thread:type, id}, '', 'messages.html?' + type + '=' + encodeURIComponent(id));
        }
        inboxContact = item;
        for (const contact of contactList.children) contact.classList.toggle('active',contact === item);
        document.querySelector('.chat-layout').classList.add('chat-active');
        document.body.classList.add('mobile-chat-active');
        window.crmNavigation?.focus('thread', mobile.matches);
        if (mobile.matches) {
            window.scrollTo({top:0,behavior:'instant'});
            mobileBackBtn.focus({preventScroll:true});
        }
    }
    function showInbox() {
        rememberDraft();
        threadVersion++;
        resetReceipts();
        activeUser = null;
        messageInput.value = '';
        projectChoice.value = '';
        highlightSelection();
        setDemoComposer(false);
        document.querySelector('.chat-layout').classList.remove('chat-active');
        document.body.classList.remove('mobile-chat-active');
        window.crmNavigation?.focus('thread',false);
        chatHistory.replaceChildren(emptyChat.cloneNode(true));
        document.getElementById('active-chat-name').textContent = 'Select a conversation';
        document.getElementById('active-chat-status').textContent = '';
        document.getElementById('active-chat-avatar').removeAttribute('src');
        const currentContact = contactList.querySelector('.active');
        currentContact?.classList.remove('active');
        (currentContact || inboxContact)?.focus({preventScroll:true});
        window.scrollTo({top:inboxY,behavior:'instant'});
    }
    mobileBackBtn.addEventListener('click', () => {
        if (history.state?.thread) history.back();
        else {
            history.replaceState(null,'','messages.html');
            showInbox();
        }
    });
    function restoreThread(item) {
        restoring = true;
        try { item.click(); } finally { restoring = false; }
    }
    window.addEventListener('popstate', event => {
        const state = event.state;
        const contact = state?.thread && [...contactList.children].find(item =>
            item.dataset.thread === state.thread && item.dataset.id === state.id);
        if (contact) restoreThread(contact);
        else showInbox();
    });

    // Only acknowledge rendered rows inside a visible conversation. A failed
    // write leaves the count intact for the next visibility change or visit.
    const visible = new Set();
    const pending = new Set();
    let receiptFrame;
    const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
            const row = entry.target;
            if (entry.isIntersecting && entry.intersectionRect.height > 0 && chatHistory.contains(row)) visible.add(row);
            else visible.delete(row);
        }
        scheduleReceipts();
    }); // The viewport also clips rows outside the chat scroll area.
    function resetReceipts() {
        observer.disconnect();
        visible.clear();
    }
    function scheduleReceipts() {
        cancelAnimationFrame(receiptFrame);
        if (!document.hidden && visible.size) receiptFrame = requestAnimationFrame(acknowledge);
    }
    document.addEventListener('visibilitychange',scheduleReceipts);
    async function acknowledge() {
        if (!activeUser || activeUser.isDemo || document.hidden || !chatHistory.clientHeight) return;
        const sender = activeUser.id;
        const rows = [...visible].filter(row => !pending.has(row) && chatHistory.contains(row));
        if (!rows.length) return;
        rows.forEach(row => pending.add(row));
        try {
            const {error, data} = await supabaseClient.from('messages').update({is_read:true})
                .eq('receiver_id',currentUser.id).eq('sender_id',sender).eq('is_read',false)
                .in('id',rows.map(row => row.dataset.messageId)).select('id');
            if (error) throw error;
            rows.forEach(row => { observer.unobserve(row); visible.delete(row); });
            const contact = [...contactList.children].find(item => item.dataset.thread === 'user' && item.dataset.id === sender);
            const badge = contact?.querySelector('.unread-badge');
            if (badge && data) {
                const remaining = Number(badge.textContent) - data.length;
                if (remaining > 0) badge.textContent = remaining;
                else badge.remove();
            }
            window.updateGlobalUnreadCount?.(currentUser.id);
        } catch (error) { console.warn('Message receipts unavailable',error); }
        finally { rows.forEach(row => pending.delete(row)); }
    }

    let demoConversations = [];
    try { demoConversations = await loadDemoConversations(); }
    catch (error) { console.error('Demo conversations unavailable:', error); }
    function renderDemoContacts() {
        for (const demo of demoConversations) {
            const item=document.createElement('button'); item.type='button'; item.className='contact-item demo-contact';
            item.dataset.thread = 'demo'; item.dataset.id = demo.id;
            if (activeUser?.isDemo && activeUser.id === demo.id) item.classList.add('active');
            projectColors.paint(item, demo.id);
            const info=document.createElement('div'); info.className='contact-info';
            const name=document.createElement('h4'); name.textContent=demo.name;
            const project=document.createElement('p'); project.textContent=demo.project;
            const preview=document.createElement('p'); preview.textContent=demo.messages.at(-1).detail.replace(/^\[DEMO\]\s*/, '');
            info.append(name,project,preview); item.append(info); contactList.append(item);
            const unread=unreadDemoMessages(demo,currentUser.id);
            if(unread.length) { const badge=document.createElement('span'); badge.className='unread-badge'; badge.textContent=unread.length; item.append(badge); }
            item.addEventListener('click',()=>{
                openThread(item,'demo',demo.id);
                activeUser={id:demo.id,isDemo:true};
                markDemoRead(demo,currentUser.id); item.querySelector('.unread-badge')?.remove();
                document.getElementById('active-chat-name').textContent=demo.name;
                document.getElementById('active-chat-avatar').src='assets/pqd-logo.png';
                document.getElementById('active-chat-status').textContent=demo.project+' · Demo conversation';
                setDemoComposer(true); projectChoice.value=demo.id; highlightSelection(); chatHistory.replaceChildren();
                const notice=document.createElement('p'); notice.className='message-link-notice'; notice.textContent='Sample conversation · preview only'; chatHistory.append(notice);
                const opening=document.createElement('div'); opening.className='message-row sent';
                const bubble=document.createElement('div'); bubble.className='message-bubble'; bubble.textContent='Hi! Here is the latest update for '+demo.project.replace('DEMO — ','')+'. Please let us know if you have any questions or changes.';
                projectColors.paint(opening, demo.id);
                opening.append(bubble);chatHistory.append(opening);
                for(const event of demo.messages) appendMessageToUI({id:'demo-'+event.id,sender_id:'demo',project_id:demo.id,content:event.detail.replace(/^\[DEMO\]\s*/,''),created_at:event.created_at});
            });
            if (!requestedChatOpened && requestedDemo===demo.id) {requestedChatOpened=true;restoreThread(item);}
        }
    }
    function setDemoComposer(isDemo) {
        for(const id of ['message-input','send-btn','attach-btn','emoji-btn','message-project']) { const control=document.getElementById(id); if(control) control.disabled=isDemo; }
        document.getElementById('message-input').placeholder=isDemo?'Demo conversation — preview only':'Type a message...';
        document.getElementById('picker-container').style.display='none';
    }
    if (requestedMessage) {
        const {data: target, error} = await supabaseClient.from('messages').select('id,sender_id,receiver_id').eq('id',requestedMessage).maybeSingle();
        if (!error && target && [target.sender_id,target.receiver_id].includes(currentUser.id)) {
            requestedUser = target.sender_id === currentUser.id ? target.receiver_id : target.sender_id;
            messageTargetFound = true;
        } else {
            const notice=document.createElement('p');notice.className='message-link-notice';notice.setAttribute('role','status');
            notice.textContent='This message is unavailable or belongs to a private conversation you cannot access.';
            document.querySelector('.chat-layout').prepend(notice);
        }
    }
    let requestedChatOpened = false;

    function retryNotice(container, text, retry) {
        const note = document.createElement('p');
        note.setAttribute('role','alert');
        note.textContent = text + ' ';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-outline';
        button.textContent = 'Retry';
        button.onclick = async () => {
            button.disabled = true;
            try { await retry(); } finally { button.disabled = false; }
        };
        note.append(button);
        container.replaceChildren(note);
    }
    async function loadRealUsers() {
        // Fetch real users from Supabase profiles table
        const { data: profiles, error } = await supabaseClient
            .from('profiles')
            .select('*')
            .neq('id', currentUser.id);

        if (error) {
            console.error("Error fetching profiles:", error);
            retryNotice(contactList, 'Couldn’t load conversations.', loadRealUsers);
            return;
        }

        // Fetch unread counts per sender
        const { data: unreadData } = await supabaseClient
            .from('messages')
            .select('sender_id')
            .eq('receiver_id', currentUser.id)
            .eq('is_read', false);

        const unreadCounts = {};
        if (unreadData) {
            unreadData.forEach(msg => {
                unreadCounts[msg.sender_id] = (unreadCounts[msg.sender_id] || 0) + 1;
            });
        }

        // Fetch last message for each profile
        const { data: allMessages } = await supabaseClient
            .from('messages')
            .select('*')
            .or(`sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`)
            .order('created_at', { ascending: false });

        const lastMessages = {};
        if (allMessages) {
            allMessages.forEach(msg => {
                const otherId = msg.sender_id === currentUser.id ? msg.receiver_id : msg.sender_id;
                if (!lastMessages[otherId]) {
                    lastMessages[otherId] = msg;
                }
            });
        }

        // Format time helper
        const formatTime = (dateString) => {
            if (!dateString) return '';
            const date = new Date(dateString);
            return date.toLocaleTimeString([], {hour: 'numeric', minute:'2-digit'}).toLowerCase();
        };

        // Merge unread count into profiles
        const profilesWithUnread = profiles.map(p => ({
            ...p,
            unreadCount: unreadCounts[p.id] || 0,
            lastProjectId: lastMessages[p.id]?.project_id,
            lastMessageText: lastMessages[p.id] ? lastMessages[p.id].content : 'Say hello...',
            lastMessageTime: lastMessages[p.id] ? formatTime(lastMessages[p.id].created_at) : '',
            lastMessageRawTime: lastMessages[p.id] ? new Date(lastMessages[p.id].created_at).getTime() : 0
        })).sort((a, b) => b.lastMessageRawTime - a.lastMessageRawTime);

        renderContacts(profilesWithUnread || []);
    }

    function renderContacts(users) {
        const scroll = contactList.scrollTop;
        contactList.innerHTML = '';

        if (users.length === 0 && demoConversations.length === 0) {
            contactList.innerHTML = '<div class="inbox-empty"><span class="empty-state-icon"><i class="fa-regular fa-comments" aria-hidden="true"></i></span><h3>No conversations yet</h3><p>Your team will appear here when they join.</p></div>';
            return;
        }

        renderDemoContacts();
        users.forEach((user) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.dataset.thread = 'user'; item.dataset.id = user.id;
            item.className = 'contact-item';
            if (activeUser?.id === user.id && !activeUser.isDemo) item.classList.add('active');
            projectColors.paint(item, user.lastProjectId);

            const displayName = [user.first_name,user.last_name].filter(Boolean).join(' ').trim() ||
                user.full_name?.trim() || user.email || 'Team member';

            const badgeHtml = user.unreadCount > 0
                ? `<span class="unread-badge">${user.unreadCount}</span>`
                : '';

            item.innerHTML = `
                <div class="contact-avatar">
                    <img src="https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=f3e8f6&color=8a5094" alt="">
                </div>
                <div class="contact-info">
                    <div class="contact-top">
                        <h4></h4>
                        <span class="time">${user.lastMessageTime}</span>
                    </div>
                    <div class="contact-bottom">
                        <p></p>
                        ${badgeHtml}
                    </div>
                </div>
            `;

            item.querySelector('h4').textContent = displayName;
            item.querySelector('.contact-bottom p').textContent = user.lastMessageText;
            item.addEventListener('click', () => {
                openThread(item, 'user', user.id);
                setActiveChat(user, displayName);
            });

            contactList.appendChild(item);
            if (!requestedChatOpened && requestedUser === user.id) {
                requestedChatOpened = true;
                restoreThread(item);
            }
        });
        contactList.scrollTop = scroll;
    }

    async function setActiveChat(user, displayName) {
        activeUser = user;
        setDemoComposer(false);
        document.getElementById('active-chat-name').textContent = displayName;
        document.getElementById('active-chat-avatar').src = `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=f3e8f6&color=8a5094`;
        document.getElementById('active-chat-status').textContent = '';

        chatHistory.innerHTML = `
            <div style="display:flex; justify-content:center; align-items:center; height:100%; color:var(--text-muted);">
                Loading messages...
            </div>
        `;

        await loadMessages(user.id);
    }

    async function loadMessages(otherUserId) {
        const version = threadVersion;
        // Fetch messages between currentUser and otherUserId
        const { data: messages, error } = await supabaseClient
            .from('messages')
            .select('*')
            .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},receiver_id.eq.${currentUser.id})`)
            .order('created_at', { ascending: true });

        if (version !== threadVersion) return;
        if (error) {
            console.error("Error loading messages:", error);
            retryNotice(chatHistory, 'Couldn’t load messages.', () => loadMessages(otherUserId));
            return;
        }

        chatHistory.innerHTML = '';

        if (messages.length === 0) {
            chatHistory.innerHTML = `
                <div style="display:flex; justify-content:center; align-items:center; height:100%; color:var(--text-muted);">
                    Start your conversation with ${document.getElementById('active-chat-name').textContent}...
                </div>
            `;
            return;
        }

        messages.forEach(msg => appendMessageToUI(msg));
        const targetRow = messageTargetFound ? [...chatHistory.querySelectorAll('.message-row')].find(row => row.dataset.messageId === requestedMessage) : null;
        if (targetRow) { targetRow.classList.add('history-message-target'); targetRow.scrollIntoView({block:'center'}); }
        else chatHistory.scrollTop = chatHistory.scrollHeight;
    }

    function appendMessageToUI(msg) {
        // Remove empty state message if it exists
        const emptyState = chatHistory.querySelector('div[style*="height:100%"]');
        if (emptyState) emptyState.remove();

        const isSent = msg.sender_id === currentUser.id;
        const row = document.createElement('div');
        row.className = `message-row ${isSent ? 'sent' : 'received'}`;
        row.dataset.messageId = String(msg.id);
        projectColors.paint(row, msg.project_id);

        const timeStr = new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        let attachmentHtml = '';
        if (msg.attachment_url) {
            const fileName = (msg.attachment_name || '').toLowerCase();
            const isImage = fileName.match(/\.(jpeg|jpg|gif|png|webp|svg)$/) != null;
            const isVideo = fileName.match(/\.(mp4|webm|ogg|mov)$/) != null;

            if (isImage) {
                attachmentHtml = `
                    <div class="message-attachment" style="margin-top: 8px; border-radius: 8px; overflow: hidden; background: rgba(0,0,0,0.02); padding: 4px;">
                        <a href="${msg.attachment_url}" target="_blank">
                            <img src="${msg.attachment_url}" alt="${msg.attachment_name}" style="max-width: 100%; max-height: 250px; display: block; border-radius: 6px; object-fit: contain;">
                        </a>
                    </div>
                `;
            } else if (isVideo) {
                attachmentHtml = `
                    <div class="message-attachment" style="margin-top: 8px; border-radius: 8px; overflow: hidden; background: rgba(0,0,0,0.02); padding: 4px;">
                        <video controls style="max-width: 100%; max-height: 250px; display: block; border-radius: 6px; background: #000;">
                            <source src="${msg.attachment_url}">
                            Your browser does not support the video tag.
                        </video>
                    </div>
                `;
            } else {
                attachmentHtml = `
                    <div class="message-attachment" style="margin-top: 8px; padding: 12px; background: rgba(0,0,0,0.05); border-radius: 8px; display: flex; align-items: center; gap: 12px;">
                        <i class="fa-solid fa-file" style="font-size: 24px; color: var(--primary-color);"></i>
                        <div style="flex: 1; overflow: hidden;">
                            <div style="font-weight: 500; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--text-main);">${msg.attachment_name || 'Attachment'}</div>
                        </div>
                        <a href="${msg.attachment_url}" target="_blank" style="color: var(--primary-color); text-decoration: none; padding: 8px; border-radius: 50%; background: white;"><i class="fa-solid fa-download"></i></a>
                    </div>
                `;
            }
        }

        if (isSent) {
            row.innerHTML = `
                <div class="message-bubble">
                    <p></p>
                    ${attachmentHtml}
                    <span class="message-time">${timeStr}</span>
                </div>
            `;
        } else {
            const activeName = document.getElementById('active-chat-name').textContent;
            row.innerHTML = `
                <img src="https://ui-avatars.com/api/?name=${encodeURIComponent(activeName)}&background=f3e8f6&color=8a5094" class="message-avatar">
                <div class="message-bubble">
                    <p></p>
                    ${attachmentHtml}
                    <span class="message-time">${timeStr}</span>
                </div>
            `;
        }
        row.querySelector('.message-bubble p').textContent = msg.content || '';
        if (msg.project_id) {
            const label = document.createElement('strong');
            label.className = 'message-project-label';
            projectColors.label(label, msg.project_id);
            row.querySelector('.message-bubble').prepend(label);
        }
        chatHistory.appendChild(row);
        if (msg.receiver_id === currentUser.id && msg.is_read === false) observer.observe(row);
        chatHistory.scrollTop = chatHistory.scrollHeight;
    }

    // Call the function to load users
    loadRealUsers().then(() => window.crmNavigation?.restore());
    const sendBtn = document.getElementById('send-btn');

    async function sendMessage() {
        if (!activeUser || activeUser.isDemo) {
            alert('Please select a team member to message first.');
            return;
        }

        const text = messageInput.value.trim();
        if (!text) return;

        const recipient = activeUser.id;
        const project = projectChoice.value;

        // Clear input immediately for better UX
        messageInput.value = '';
        messageInput.style.height = 'auto';

        // Save to database
        const { data, error } = await supabaseClient
            .from('messages')
            .insert([
                {
                    sender_id: currentUser.id,
                    receiver_id: recipient,
                    project_id: project || null,
                    content: text
                }
            ]);

        if (error) {
            console.error("Error sending message:", error);
            alert("Couldn’t send this message. Check your connection and try again.");
            if (activeUser?.id === recipient && !messageInput.value) {
                messageInput.value = text;
                projectChoice.value = project;
                highlightSelection();
            } else if (activeUser?.id !== recipient && !drafts.get(recipient)?.text) {
                drafts.set(recipient, {text, project});
            }
        }
    }

    // File Upload Logic
    const attachBtn = document.getElementById('attach-btn');
    const fileUploadInput = document.getElementById('file-upload-input');

    attachBtn.addEventListener('click', () => {
        if (!activeUser || activeUser.isDemo) {
            alert('Please select a team member to message first.');
            return;
        }
        fileUploadInput.click();
    });

    fileUploadInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file || !activeUser || activeUser.isDemo) return;

        // The user can navigate to a different thread while storage is uploading.
        const recipient = activeUser.id;
        const project = projectChoice.value || null;

        // Show loading state on button
        const originalHtml = attachBtn.innerHTML;
        attachBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        attachBtn.disabled = true;

        try {
            // Create a unique file path
            const fileExt = file.name.split('.').pop();
            const fileName = `${Math.random().toString(36).substring(2, 15)}_${Date.now()}.${fileExt}`;
            const filePath = `${currentUser.id}/${fileName}`;

            // Upload to Supabase Storage
            const { data: uploadData, error: uploadError } = await supabaseClient.storage
                .from('message_attachments')
                .upload(filePath, file);

            if (uploadError) throw uploadError;

            // Get public URL
            const { data: { publicUrl } } = supabaseClient.storage
                .from('message_attachments')
                .getPublicUrl(filePath);

            // Send message with attachment
            const { error: msgError } = await supabaseClient
                .from('messages')
                .insert([
                    {
                        sender_id: currentUser.id,
                        receiver_id: recipient,
                        project_id: project,
                        content: "Sent an attachment",
                        attachment_url: publicUrl,
                        attachment_name: file.name
                    }
                ]);

            if (msgError) throw msgError;

        } catch (err) {
            console.error("File upload error:", err);
            alert("Couldn’t send the file. Check your connection and choose the file again.");
        } finally {
            // Reset button
            attachBtn.innerHTML = originalHtml;
            attachBtn.disabled = false;
            fileUploadInput.value = ''; // clear input
        }
    });

    // Set up Realtime listener for incoming messages
    supabaseClient
        .channel('public:messages')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => {
            const newMsg = payload.new;
            // Only append if it belongs to the active chat
            if (activeUser && (
                (newMsg.sender_id === currentUser.id && newMsg.receiver_id === activeUser.id) ||
                (newMsg.sender_id === activeUser.id && newMsg.receiver_id === currentUser.id)
            )) {
                appendMessageToUI(newMsg);

                if (newMsg.receiver_id === currentUser.id && document.hidden) loadRealUsers();
            } else if (newMsg.receiver_id === currentUser.id) {
                // Not the active chat, refresh contact list to show badge
                loadRealUsers();
            }
        })
        .subscribe();

    sendBtn.addEventListener('click', sendMessage);

    // Auto-expand textarea
    messageInput.addEventListener('input', function() {
        this.style.height = 'auto';
        this.style.height = (this.scrollHeight) + 'px';
    });

    messageInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });

    // Emoji & GIF Picker Logic
    const pickerContainer = document.getElementById('picker-container');
    const emojiBtn = document.getElementById('emoji-btn');
    const tabEmoji = document.getElementById('tab-emoji');
    const tabGif = document.getElementById('tab-gif');
    const emojiView = document.getElementById('emoji-view');
    const gifView = document.getElementById('gif-view');
    const gifSearch = document.getElementById('gif-search');
    const gifResults = document.getElementById('gif-results');

    if (emojiBtn && pickerContainer) {
        emojiBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            pickerContainer.style.display = pickerContainer.style.display === 'none' ? 'flex' : 'none';
            if (pickerContainer.style.display === 'flex' && gifResults.innerHTML === '') {
                loadGifs('trending');
            }
        });

        // Close picker when clicking outside
        document.addEventListener('click', (e) => {
            if (!pickerContainer.contains(e.target) && e.target !== emojiBtn && !emojiBtn.contains(e.target)) {
                pickerContainer.style.display = 'none';
            }
        });

        // Tabs
        tabEmoji.addEventListener('click', () => {
            tabEmoji.style.borderBottomColor = 'var(--primary-color)';
            tabEmoji.style.color = 'var(--primary-color)';
            tabGif.style.borderBottomColor = 'transparent';
            tabGif.style.color = 'var(--text-muted)';
            emojiView.style.display = 'flex';
            gifView.style.display = 'none';
        });

        tabGif.addEventListener('click', () => {
            tabGif.style.borderBottomColor = 'var(--primary-color)';
            tabGif.style.color = 'var(--primary-color)';
            tabEmoji.style.borderBottomColor = 'transparent';
            tabEmoji.style.color = 'var(--text-muted)';
            gifView.style.display = 'flex';
            emojiView.style.display = 'none';
        });

        // Emoji click
        document.querySelector('emoji-picker').addEventListener('emoji-click', event => {
            messageInput.value += event.detail.unicode;
            messageInput.focus();
        });

        // GIF search
        let gifTimeout = null;
        gifSearch.addEventListener('input', (e) => {
            clearTimeout(gifTimeout);
            gifTimeout = setTimeout(() => {
                loadGifs(e.target.value.trim() || 'trending');
            }, 500);
        });

        const MOCK_GIFS = [
            "https://media.tenor.com/2RoqGkQ0h94AAAAC/thumbs-up.gif",
            "https://media.tenor.com/Z4cR2kO5Q00AAAAC/hello-wave.gif",
            "https://media.tenor.com/tZ2Xd8LqO4UAAAAC/congratulations-congrats.gif",
            "https://media.tenor.com/O1nK39YqHBEAAAAC/dog-typing.gif",
            "https://media.tenor.com/Y1cQ7mF1AIEAAAAC/mind-blown-explosion.gif",
            "https://media.tenor.com/rMhAWeG_R4AAAAAC/ok-okay.gif",
            "https://media.tenor.com/6ZielNo08pwAAAAC/laughing-ryan-gosling.gif",
            "https://media.tenor.com/5V3o5E1UaKcAAAAC/surprised-cat.gif",
            "https://media.tenor.com/1GqO8mXUvjUAAAAC/thank-you-thanks.gif",
            "https://media.tenor.com/8-1z8QeT6cEAAAAC/typing-cat.gif"
        ];

        async function loadGifs(query) {
            gifResults.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 20px;"><i class="fa-solid fa-spinner fa-spin"></i></div>';

            // Simulate network delay
            await new Promise(resolve => setTimeout(resolve, 300));

            gifResults.innerHTML = '';

            if (query && query !== 'trending' && query.length > 0) {
                // If they search, just show a subset or a funny message
                gifResults.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 20px; color: var(--text-muted); font-size: 13px;">Advanced GIF Search requires a premium API key. Here are some favorites!</div>';
            }

            MOCK_GIFS.forEach(url => {
                const img = document.createElement('img');
                img.src = url;
                img.style.width = '100%';
                img.style.height = '100px';
                img.style.objectFit = 'cover';
                img.style.borderRadius = '4px';
                img.style.cursor = 'pointer';
                img.onclick = () => sendGif(url);
                gifResults.appendChild(img);
            });
        }

        async function sendGif(url) {
            if (!activeUser || activeUser.isDemo) {
                alert('Please select a team member to message first.');
                return;
            }
            pickerContainer.style.display = 'none';

            const { error } = await supabaseClient
                .from('messages')
                .insert([
                    {
                        sender_id: currentUser.id,
                        receiver_id: activeUser.id,
                        project_id: projectChoice.value || null,
                        content: "", // No text for pure gif messages
                        attachment_url: url,
                        attachment_name: "gif.gif"
                    }
                ]);

            if (error) {
                console.error("Error sending GIF:", error);
                alert("Failed to send GIF.");
            }
        }
    }
});
