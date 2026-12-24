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
        noEventsContent: 'No meetings in this date range.',
        eventTimeFormat: {hour:'numeric',minute:'2-digit',hour12:true,meridiem:'short'},
        slotLabelFormat: {hour:'numeric',minute:'2-digit',hour12:true,meridiem:'short'},
        initialDate: /^\d{4}-\d{2}-\d{2}$/.test(memory?.date) && Number.isFinite(Date.parse(memory.date)) ? memory.date : undefined,
        datesSet({view}) {
            if (!memory) return;
            const d = view.calendar.getDate();
            memory.date = [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
            memory.view = view.type;
        },
        eventsSet() { window.crmNavigation?.restore(); },
        headerToolbar: {
            left: 'prev,next today',
            center: 'title',
            right: 'dayGridMonth,timeGridWeek,timeGridDay,listMonth'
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
        height: 'auto',
        eventDidMount({event, el}) {
            const description = [event.title, event.start && crmDisplay.timestamp(event.start,false)].filter(Boolean).join(' · ');
            el.title = description;
            const link = el.matches('a') ? el : el.querySelector('a');
            link?.setAttribute('aria-label',description);
        },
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
                const retry = document.createElement('button');
                retry.className = 'btn btn-outline';
                retry.textContent = 'Retry';
                retry.onclick = () => { retry.disabled = true; calendar.refetchEvents(); };
                notice.replaceChildren('Couldn’t load meetings. ',retry);
            }
        }
    });
    calendar.render();
    // The sidebar and rotation can change the available width independently.
    if (window.ResizeObserver) {
        let previous = 0, frame;
        new ResizeObserver(([entry]) => {
            const width = Math.round(entry.contentRect.width);
            if (!width || width === previous) return;
            previous = width;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => calendar.updateSize());
        }).observe(calendarEl);
    }
    document.addEventListener('workspace:meeting-scheduled', () => calendar.refetchEvents());
});
