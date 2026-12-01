-- Update the sales/lead defaults only; existing lead snapshots are unchanged.
begin;
do $update$
begin
 update public.crm_procedure_defaults set lead_steps=$sales$[
  {
    "id": "lead-intake",
    "phase": "lead",
    "title": "INTAKE & SCHEDULE CONSULTATION",
    "tasks": [
      {
        "id": "lead-intake-client-information",
        "title": "Record Client Information",
        "description": "Collect the client's full name, phone number, email address, jobsite address, and preferred communication method. Enter all information into the CRM or lead tracking system.",
        "template": ""
      },
      {
        "id": "lead-intake-project-details",
        "title": "Record Project Details",
        "description": "Gather a general overview of the project, including the requested scope, areas being remodeled, desired timeline, budget expectations (if discussed), and any special requests. Record important notes and save any plans, drawings, or inspiration photos provided by the client.",
        "template": ""
      },
      {
        "id": "lead-intake-schedule",
        "title": "Schedule Consultation",
        "description": "Coordinate an onsite consultation with the client and assigned salesperson. Offer specific dates and times, accounting for availability and travel. Whenever possible, schedule Oregon/Portland consultations between 11:00 AM and 1:00 PM. Confirm appointment details, update the calendar and CRM, and notify the assigned salesperson.",
        "template": ""
      }
    ]
  },
  {
    "id": "lead-onsite",
    "phase": "lead",
    "title": "CONDUCT ONSITE CONSULTATION",
    "tasks": [
      {
        "id": "lead-onsite-scope",
        "title": "Review Project Scope",
        "description": "Walk through the project with the client to discuss their goals, functional needs, design preferences, materials, finishes, and specific requests. Clarify what is included or excluded and discuss potential upgrades, alternatives, or phased options when appropriate.",
        "template": ""
      },
      {
        "id": "lead-onsite-feasibility",
        "title": "Evaluate Feasibility & Requirements",
        "description": "Inspect existing conditions and identify potential construction challenges, including structural, electrical, plumbing, HVAC, or access concerns. Identify possible permit, engineering, architectural, or HOA requirements. Document anything that could affect pricing, scheduling, or require further investigation.",
        "template": ""
      },
      {
        "id": "lead-onsite-documentation",
        "title": "Take Measurements & Document Conditions",
        "description": "Take relevant measurements and capture photos and walkthrough videos of the proposed work areas. Document existing conditions, utility locations, material transitions, potential issues, and important client requests. Verify critical dimensions and ensure documentation is sufficient for estimating and planning.",
        "template": ""
      },
      {
        "id": "lead-onsite-expectations",
        "title": "Discuss Budget, Timeline & Expectations",
        "description": "Discuss the client's budget, desired timeline, project priorities, finish expectations, and scheduling constraints. Clarify any special requests and help align the proposed scope with the client's expectations. Avoid committing to final pricing or timelines before estimating is complete.",
        "template": ""
      }
    ]
  },
  {
    "id": "lead-handoff",
    "phase": "lead",
    "title": "REVIEW DETAILS & HANDOFF",
    "tasks": [
      {
        "id": "lead-handoff-organize",
        "title": "Review & Organize Project Information",
        "description": "Review and organize all consultation notes, measurements, photos, videos, plans, and client requests. Upload documentation to the appropriate company system and prepare a project summary covering the scope, budget, timeline, existing conditions, and potential permit requirements. Identify outstanding questions, missing information, and necessary follow-up tasks.",
        "template": ""
      },
      {
        "id": "lead-handoff-introduce-pcc",
        "title": "Introduce Pre-Construction Coordinator",
        "description": "Send an introduction email connecting the client with the Pre-Construction Coordinator (PCC). Explain that the project is moving into estimating and introduce the PCC as the primary contact for estimate preparation, material selections, and scope clarification. Reassure the client that the sales team remains available for support.",
        "template": ""
      },
      {
        "id": "lead-handoff-confirm-handoff",
        "title": "Confirm Handoff",
        "description": "Confirm all project information and documentation have been transferred to the PCC. Update the CRM to reflect the transition. The PCC becomes the primary project coordinator, while the salesperson remains available for clarification and support as needed.",
        "template": ""
      }
    ]
  }
]$sales$::jsonb,
 lead_revision=lead_revision+1 where id=true;
 if not found then raise exception 'Default procedure record is missing'; end if;
end $update$;
commit;
select jsonb_array_length(lead_steps) as steps,
 (select sum(jsonb_array_length(s->'tasks')) from jsonb_array_elements(lead_steps) s) as tasks,
 lead_revision from public.crm_procedure_defaults where id=true;
