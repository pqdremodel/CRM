// Auth Setup
let currentUser = null;
document.addEventListener('app:init', async () => {
    currentUser = await requireAuth();
    if (currentUser) {
        document.getElementById('profile-email').textContent = currentUser.getDisplayName();
        document.getElementById('profile-avatar').src = currentUser.getAvatarUrl();
    }



    const colorsReady = globalThis.projectColors?.load();
    // Initialize FullCalendar
    var calendarEl = document.getElementById('calendar');
    const memory = window.crmNavigation?.state;
    const views = ['listMonth','dayGridMonth','timeGridWeek','timeGridDay'];
    const isMobile = window.innerWidth < 768;
    var calendar = new FullCalendar.Calendar(calendarEl, {
        initialView: views.includes(memory?.view) ? memory.view : isMobile ? 'listMonth' : 'dayGridMonth',
        initialDate: /^\d{4}-\d{2}-\d{2}$/.test(memory?.date) && Number.isFinite(Date.parse(memory.date)) ? memory.date : undefined,
        datesSet({view}) {
            if (!memory) return;
            const d = view.calendar.getDate();
            memory.date = [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
            memory.view = view.type;
        },
        eventsSet() { window.crmNavigation?.restore(); },
        headerToolbar: {
            left: 'prev,next',
            center: 'title',
            right: isMobile ? 'today dayGridMonth,timeGridWeek,timeGridDay,listMonth' : 'dayGridMonth,timeGridWeek,timeGridDay'
        },
        buttonText: {
            today: 'today',
            month: 'month',
            week: 'week',
            day: 'day',
            list: 'list'
        },
        views: {
            listMonth: { buttonText: 'list' }
        },
        themeSystem: 'standard',
        events: async function(info, successCallback, failureCallback) {
            try {
                const { data, error } = await supabaseClient
                    .from('events')
                    .select('*')
                    .gte('start_time', info.startStr)
                    .lte('start_time', info.endStr);

                if (error) throw error;
                
                await colorsReady;
                const events = data.map(evt => ({
                    id: evt.id,
                    title: [projectColors.badge(evt.project_id), evt.title].filter(Boolean).join(' · '),
                    start: evt.start_time,
                    end: meetingEndTime(evt).toISOString(),
                    color: projectColors.color(evt.project_id),
                    textColor: '#fff',
                    url: `meeting.html?id=${encodeURIComponent(evt.id)}`
                }));
                
                document.getElementById('calendar-load-error')?.remove();
                successCallback(events);
            } catch (error) {
                console.error("Error fetching events:", error);
                failureCallback(error);
                let notice = document.getElementById('calendar-load-error');
                if (!notice) {
                    notice = document.createElement('p');
                    notice.id = 'calendar-load-error';
                    notice.setAttribute('role', 'alert');
                    document.getElementById('calendar').before(notice);
                }
                notice.textContent = 'Calendar events could not be loaded. Please refresh to try again.';
            }
        }
    });
    calendar.render();
    document.addEventListener('workspace:meeting-scheduled', () => calendar.refetchEvents());
});
