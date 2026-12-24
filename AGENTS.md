# PQD Remodels CRM

## Working in this repository

- Keep the existing multipage HTML, vanilla JavaScript, shared CSS and Supabase architecture. Check the page's actual script and stylesheet order before changing shared behavior. Reuse existing helpers, native controls and FullCalendar.
- Read the current working tree and preserve unrelated edits. Protect real customer records. Use isolated sample data for interaction, upload, failure and deletion tests. Keep credentials and personal details out of fixtures and screenshots.
- Keep UI work separate from changes to authorization, storage, database structure, procedure inheritance and business rules. Get explicit approval for changes to those systems and for publishing.

## Visual hierarchy

- Preserve the PQD logo, Inter, navy primary actions and light surfaces. Start with the shared palette in ui-consistency.css and the type, spacing and component properties in controls.css. Prefer a scoped rule for a specialized control.
- Use the shared page, section, record and subsection sizes of 24, 20, 19 and 16px on desktop and 21, 18, 18 and 15px on mobile. Use weight 600 for headings. Task titles use 15px at weight 500. Use 13px metadata and 12px compact labels. Keep body copy legible at 14–15px. Compact navigation and calendar labels can differ.
- Follow the spacing scale of 4, 8, 12, 16, 20, 24, 32 and 40px. Use 16px mobile and 20px desktop card padding as defaults. Common fields and buttons use a 10px radius, record cards about 16px and lead dialogs 18px. Typical desktop fields are 44px high and buttons 42px. Target 48px mobile fields and at least 44px mobile touch areas. Use a label to expand the hit area around a small checkbox.
- Keep project identity consistent through project-colors.js, project initials and the assigned background, including messages, reminders, calendar and history. Use a single light surface with restrained dividers and a clear progress bar. Do not reassign colors by activity type. Show status and responsibility in words as well as color.
- Lead with record name, phase, current step, progress, next task and owner. Preserve full business names and descriptions. Let long titles wrap and editable names grow. Keep a path to full text when compact previews have to truncate.

## Layout and navigation

- At desktop sizes respect the persisted sidebar setting. The content limits in ui-consistency.css are 1240px for Home, 1320px for directories and Calendar, 1280px for job details and Messages, 1120px for Settings and 1000px for procedure editors. Allow three columns only with enough room for readable cards. Preserve the two-column job layout.
- For mouse or trackpad windows 769–900px wide, keep Search and Quick actions in the header and use the top-left drawer instead of a floating dock. On phones and touch tablets up to 900px wide retain Home, Leads, Projects, Messages and Calendar with text labels. Preserve the short landscape layout, Search, Quick actions, tap to expand and scroll collapse and restoration. Float Search and Quick actions above the five tabs. Keep the space around the controls transparent, including when collapsed. On mobile Home, use bold section headings, 11px assignment context and an 8px gap between project rows. Keep desktop keyboard search and existing back behavior.
- Account for safe areas, the dock, focused fields and the visible viewport. Keep the end of the page reachable. Keep navigation hidden where the editor, dialog or conversation takes focus. Keep the current section accurate, including Settings and My Account.
- On phones keep directions, phase and the current task easy to reach. Use the expandable job overview for secondary details. Keep reminder time, title and Start meeting together. Keep the mobile agenda and the four calendar views available across resizing.

## Interaction and data safety

- Use semantic buttons and links, associated labels, keyboard focus indicators and accessible names for icon controls. Target WCAG 2.2 AA, including 4.5:1 for normal text against its actual background. Respect reduced motion. Use at least 16px text in editable phone fields and allow browser zoom.
- Follow lead-dialog.js for initial focus, Tab containment, Escape, dirty dismissal, pending attachments and focus return. Give field-specific guidance, block duplicate submissions and preserve entered data on failure. Keep delete actions separate from ordinary actions and identify the record and consequences before confirmation.
- Show loading, empty, filtered-empty, saving, confirmed, failed and retry states where applicable. Explain stale results. Keep actionable business errors visible. Avoid raw service details. Distinguish device drafts and local captures from confirmed meeting saves and uploaded files. Preserve draft recovery, upload retry and revision checks.
- Keep routine checkoffs outside administrative editing. Group Home assignments by project and keep completion distinct from opening a project. Preserve Recent activity, Undo, subscriptions, history and all five phases with their existing default and project-specific assignments.
- Keep assignment and phase controls under Edit. Show the editing scope and project name when appropriate. Editing company defaults leaves existing project checklists intact. Preserve Save and Cancel in the desktop sticky toolbar and mobile footer, unsaved-change protection, conflict handling, drag and drop and alternate task movement buttons.

## Presentation and record identity

- Load presentation.js before supabase.js and page scripts. Use crmDisplay helpers for display only. Keep original amounts, timestamps, phone values, editable fields and call targets unchanged.
- Format US dollar summaries with separators and omit unnecessary cents. Show nonzero cents and detailed precision, $0 for actual zero and Not set for missing estimates. Keep meaningful signs and unusual existing input.
- Use local 12-hour times, relative calendar days for recent activity and full dates for detailed records. Keep the year when ambiguity is possible. Parse date-only values as local dates. Include both dates on overnight ranges. Preserve exact scheduling and stored instants.
- Format recognized US numbers as (360) 555-0100. Preserve country prefixes, extensions, international numbers and incomplete entries.
- Use uploaded photos when available and fixed-size local initials for missing or failed photos. Use a neutral person symbol if only an email or no reliable name is available. Keep project initials separate from employee photos.
- Use chevrons for internal record links and disclosures, and external-link symbols for destinations such as Maps. Reuse the existing navigation symbols, pencil, refresh, trash, plus, ellipsis, drag handle, close, search, filter and sort icons. Keep text-only actions when the label suffices.
- Use one surface per record with light dividers for related content. Keep controls and separate records visually distinct. Use leadCard and leadFact for both generations of leads while retaining their own fields, links, filtering, pagination and actions. Only show selection controls that perform a real operation.
- Reserve space for loading content and identify what is loading. Distinguish a successful empty result from filters, partial results, unavailable information and failed requests. Offer a relevant permitted next step or retry. Keep existing useful results during refresh where practical.
- Use Lead, Client, Project, Project Details, Project Overview, Phase, Procedure, Step, Task, Assigned to and Meeting consistently. Preserve saved business text, meaningful consultation distinctions, database identifiers and routes.
- My Account (account.html) owns the signed-in employee’s profile, photo, device notifications, password recovery and sign-out. Settings (settings.html) owns the five company defaults and the workspace backup in local mode. Keep both in the sidebar and drawer. Preserve previous profile bookmarks, the existing authentication checks, role restrictions and server-side permission enforcement. Visible links never grant permission.
- Keep the complete stacked PQD Remodels logo on a white square for local favicon, Apple touch, manifest and notification assets. Preserve maskable padding, PQD CRM as the installed name, #203744 as the theme, and “Page or record name · PQD Remodels” for browser titles. Avoid contact details in titles.

## Assignments and client records

- In Settings, manage step and task owners in the five existing procedure editors. Use assignmentPeople for profile IDs and projectAssignment for resolution. A task override wins over its step, then the phase. Clearing a template choice restores inheritance. Preserve deliberate project opt-outs. Keep Val for Lead, Alex for Pre-Construction, Vadim for Production and Project Completion, and no fixed Warranty owner.
- The creation workflow copies the Lead and Pre-Construction templates. Later phases take their template when their checklist is first initialized. Editing defaults must never write back into an initialized project checklist. Preserve revisions, completion data, history, attribution, project-specific assignments and Save/Cancel behavior.
- Projects still use clients.html and the clients alias for crm_projects. The Clients directory is contacts.html. Client Details uses contacts.html?id=<contact ID>. Keep Clients beside Projects in the desktop sidebar and in the mobile drawer, separate from the five mobile tabs. Global search opens a single client result per ID.
- Use client_contacts (crm_contacts) as the source for current names, phone numbers, emails and optional residential addresses. Store first and last names together in name. Keep unchanged names intact when saving other fields. Preserve crm_projects.client_name as a historical snapshot. Join only by client_id. Never use referred_by_client_id, similar names or shared contact details to infer ownership. Present unlinked legacy leads separately with their own editor.
- Use awaiting_consultation for sales leads and projectOverview().complete for previous projects. Keep ongoing projects distinct from completed ones even if all current-phase tasks are checked. Do not infer a completion date from creation or last activity.
- home_address is optional and independent of project address and location. Only enable address editing if the column exists in the returned contact. Never infer or synchronize one address from another. The optional field requires the reviewed Supabase migration. Keep migration execution separate from UI work.
- Lead creation sends either an existing client_id or a new_client through crm_create_project. Show returning client details without changing the jobsite. Flag possible duplicates for employee review without merging them. Handoff keeps the project and contact IDs.
- Require authentication and rely on Supabase row-level security for reads and writes. Team read access does not confer permission to edit contacts or company templates. Preserve role restrictions, existing creation permissions and server-side conflict checks. No client deletion or automatic merging.

## Verification

- Run `node --test tests/*.cjs` and `node --check` on changed scripts. Test the rendered pages touched by shared changes. Use isolated sample records and verify both populated and failure cases. Never point automated mutation tests at production.
- For broad changes check all 16 page files, the five procedure defaults and project variants at 320×568, 375×667, 390×844, 430×932, 768×1024, 1024×768, 1440×900 and 1920×1080. Include long names, wrapping, dock clearance, sticky actions, keyboard navigation, dialog dismissal, reduced motion and contrast.
- Test affected workflows end to end, including refresh and filters, unsaved forms, completion and Undo, assignment and procedure scope, meeting drafts, attachments and calendar resizing. Report simulated browser results separately from physical Safari, assistive technology and live synchronization tests.
