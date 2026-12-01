(() => {
  const $ = id => document.getElementById(id);
  const esc = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let sales, projects, phase, index, meetingDone, events;
  function reset(stage = 2) {
    sales = createLeadProcedure();
    projects = structuredClone(window.CRM_PRECONSTRUCTION_DEFAULTS.steps);
    phase = 'sales'; index = stage; meetingDone = stage === 2;
    sales.forEach((s,i) => s.tasks.forEach(t => t.completed = i < stage));
    events = meetingDone ? ['Consultation completed · Notes and measurements saved', 'Files added · 3 consultation items', 'Lead created · Alex Morgan'] : ['Lead created · Alex Morgan', 'Consultation scheduled · Nov 18 at 11:00 AM'];
    $('notice').textContent = '';
    $('meeting-notes').hidden = true;
    showJob(); render();
  }
  function showJob() {
    $('listing').hidden = true; $('job-content').hidden = false;
    document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === (phase === 'sales' ? 'leads' : 'projects')));
  }
  function render() {
    const steps = phase === 'sales' ? sales : projects, step = steps[index];
    const done = step.tasks.filter(t => t.completed).length;
    $('breadcrumb').textContent = (phase === 'sales' ? 'Leads' : 'Projects') + ' / Job details';
    $('phase').textContent = phase === 'sales' ? 'Lead · Sales' : 'Project · Pre-construction';
    $('lead-count').textContent = phase === 'sales' ? 1 : 0;
    $('project-count').textContent = phase === 'sales' ? 0 : 1;
    $('sales-phase').classList.toggle('active', phase === 'sales');
    $('project-phase').classList.toggle('active', phase === 'project');
    $('sales-status').textContent = phase === 'sales' ? ['Intake & scheduling', 'Onsite consultation', 'Review & handoff'][index] : 'Completed · View previous steps';
    $('project-status').textContent = phase === 'project' ? 'In progress' : 'Starts after handoff';
    document.querySelectorAll('[data-stage]').forEach(b => b.classList.toggle('active', phase === 'sales' && +b.dataset.stage === index));
    $('procedure-label').textContent = phase === 'sales' ? 'Sales procedure' : 'Project procedure';
    $('count').textContent = done + '/' + step.tasks.length + ' complete';
    $('step-progress').textContent = 'Step ' + (index + 1) + ' of ' + steps.length;
    $('step-name').textContent = (index + 1) + '. ' + step.title;
    $('tasks').innerHTML = step.tasks.map((t,i) => '<details class="task"><summary><input type="checkbox" data-task="' + i + '" aria-label="Complete ' + esc(t.title) + '" ' + (t.completed ? 'checked' : '') + '><span>' + esc(t.title) + '</span></summary><div class="task-body"><p>' + esc(t.description) + '</p>' + (t.template ? '<p>' + esc(t.template).replace(/\n/g,'<br>') + '</p>' : '') + '<div class="tools"><details><summary>Assign task</summary><select data-assign="' + i + '" aria-label="Assignee"><option>Unassigned</option><option>Alex · Sales</option><option>Sam · Coordinator</option></select></details><details><summary>Notes</summary><textarea data-note="' + i + '" aria-label="Notes for ' + esc(t.title) + '" placeholder="Notes for this job only">' + esc(t.note) + '</textarea></details></div></div></details>').join('');
    $('tasks').querySelectorAll('[data-task]').forEach(input => {
      input.onclick = e => e.stopPropagation();
      input.onchange = () => { step.tasks[+input.dataset.task].completed = input.checked; render(); };
    });
    $('tasks').querySelectorAll('[data-note]').forEach(input => input.oninput = () => step.tasks[+input.dataset.note].note = input.value);
    $('tasks').querySelectorAll('[data-assign]').forEach(input => {
      input.value = step.tasks[+input.dataset.assign].assignee || 'Unassigned';
      input.onchange = () => step.tasks[+input.dataset.assign].assignee = input.value;
    });
    const ready = done === step.tasks.length && !(phase === 'sales' && index > 0 && !meetingDone);
    $('next').disabled = !ready;
    $('next').textContent = phase === 'sales' && index === 2 ? 'Start project procedure →' : index === steps.length - 1 ? 'Complete procedure' : 'Next step →';
    $('next-help').textContent = phase === 'sales' && index === 2 ? 'Finish the handoff tasks, then continue here. All notes, files, and meeting details stay with this job.' : phase === 'sales' && index === 1 && !meetingDone ? 'Finish the consultation and check off its tasks to continue. Completing the meeting keeps this job in Leads.' : 'Complete this step’s tasks to continue.';
    const previous = phase === 'project' ? [...sales,...projects.slice(0,index)] : sales.slice(0,index);
    $('previous').hidden = previous.length === 0;
    $('previous-list').innerHTML = previous.map(s => '<details><summary>✓ ' + esc(s.title) + '</summary>' + s.tasks.map(t => '<p>✓ ' + esc(t.title) + (t.note ? '<br>' + esc(t.note) : '') + '</p>').join('') + '</details>').join('');
    $('meeting-badge').textContent = meetingDone ? 'Completed' : 'Scheduled';
    $('meeting-copy').textContent = meetingDone ? 'Scope, measurements, and next steps recorded.' : 'Finish the consultation to continue the sales procedure.';
    $('meeting-action').textContent = meetingDone ? 'View meeting notes' : 'Start meeting';
    $('finish-meeting').hidden = meetingDone;
    $('history').innerHTML = events.map(e => '<p>' + esc(e) + '</p>').join('');
    showJob();
  }
  $('next').onclick = () => {
    if ($('next').disabled) return;
    if (phase === 'sales' && index === 2) {
      phase = 'project'; index = 0;
      events.unshift('Project procedure started · Sales handoff completed');
      $('notice').textContent = 'Handoff complete. This same job is now in Projects. Its contact information, notes, files, and completed consultation are all still here.';
    } else {
      const steps = phase === 'sales' ? sales : projects;
      if (index < steps.length - 1) index++;
      else { $('notice').textContent = 'All project procedure tasks are complete. Preview only — no live records changed.'; return; }
    }
    render();
  };
  $('meeting-action').onclick = () => $('meeting-notes').hidden = !$('meeting-notes').hidden;
  $('finish-meeting').onclick = () => {
    meetingDone = true; $('meeting-notes').hidden = true;
    events.unshift('Consultation completed · Notes and measurements saved');
    $('notice').textContent = 'Meeting completed. This job stays in Leads until the sales handoff is finished.';
    render();
  };
  document.querySelectorAll('[data-stage]').forEach(b => b.onclick = () => reset(+b.dataset.stage));
  $('reset').onclick = () => reset();
  document.querySelectorAll('[data-file]').forEach(b => b.onclick = () => { $('file-title').textContent = b.dataset.file; $('file-dialog').showModal(); });
  $('close-file').onclick = () => $('file-dialog').close();
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => {
    const view = b.dataset.view;
    document.querySelectorAll('[data-view]').forEach(n => n.classList.toggle('active', n === b));
    $('job-content').hidden = true; $('listing').hidden = false;
    const hasJob = view === 'workspace' || view === 'calendar' || view === (phase === 'sales' ? 'leads' : 'projects');
    const title = {workspace:'Your workspace',leads:'Leads',projects:'Projects',calendar:'Calendar'}[view];
    $('listing').innerHTML = '<h2>' + title + '</h2><p>' + (hasJob ? view === 'calendar' ? 'Nov 18 · 11:00 AM – 12:00 PM · Onsite consultation' : 'Maple kitchen renovation · ' + (phase === 'sales' ? 'Sales & consultation' : 'Project procedure') : view === 'leads' ? 'No leads in this preview. Maple kitchen renovation has moved to Projects.' : 'No projects yet. Finish the sales handoff to move this job here.') + '</p><button id="open-job">' + (hasJob ? 'Open job →' : 'Back to job →') + '</button>';
    $('open-job').onclick = showJob;
  });
  reset();
})();
