/* Each lead gets its own copy; no completion state is shared between jobs. */
function createLeadProcedure() {
    const stages = [
    [
        "intake",
        "INTAKE & SCHEDULE CONSULTATION",
        [
            [
                "client-information",
                "Record Client Information",
                "Collect the client's full name, phone number, email address, jobsite address, and preferred communication method. Enter all information into the CRM or lead tracking system."
            ],
            [
                "project-details",
                "Record Project Details",
                "Gather a general overview of the project, including the requested scope, areas being remodeled, desired timeline, budget expectations (if discussed), and any special requests. Record important notes and save any plans, drawings, or inspiration photos provided by the client."
            ],
            [
                "schedule",
                "Schedule Consultation",
                "Coordinate an onsite consultation with the client and assigned salesperson. Offer specific dates and times, accounting for availability and travel. Whenever possible, schedule Oregon/Portland consultations between 11:00 AM and 1:00 PM. Confirm appointment details, update the calendar and CRM, and notify the assigned salesperson."
            ]
        ]
    ],
    [
        "onsite",
        "CONDUCT ONSITE CONSULTATION",
        [
            [
                "scope",
                "Review Project Scope",
                "Walk through the project with the client to discuss their goals, functional needs, design preferences, materials, finishes, and specific requests. Clarify what is included or excluded and discuss potential upgrades, alternatives, or phased options when appropriate."
            ],
            [
                "feasibility",
                "Evaluate Feasibility & Requirements",
                "Inspect existing conditions and identify potential construction challenges, including structural, electrical, plumbing, HVAC, or access concerns. Identify possible permit, engineering, architectural, or HOA requirements. Document anything that could affect pricing, scheduling, or require further investigation."
            ],
            [
                "documentation",
                "Take Measurements & Document Conditions",
                "Take relevant measurements and capture photos and walkthrough videos of the proposed work areas. Document existing conditions, utility locations, material transitions, potential issues, and important client requests. Verify critical dimensions and ensure documentation is sufficient for estimating and planning."
            ],
            [
                "expectations",
                "Discuss Budget, Timeline & Expectations",
                "Discuss the client's budget, desired timeline, project priorities, finish expectations, and scheduling constraints. Clarify any special requests and help align the proposed scope with the client's expectations. Avoid committing to final pricing or timelines before estimating is complete."
            ]
        ]
    ],
    [
        "handoff",
        "REVIEW DETAILS & HANDOFF",
        [
            [
                "organize",
                "Review & Organize Project Information",
                "Review and organize all consultation notes, measurements, photos, videos, plans, and client requests. Upload documentation to the appropriate company system and prepare a project summary covering the scope, budget, timeline, existing conditions, and potential permit requirements. Identify outstanding questions, missing information, and necessary follow-up tasks."
            ],
            [
                "introduce-pcc",
                "Introduce Pre-Construction Coordinator",
                "Send an introduction email connecting the client with the Pre-Construction Coordinator (PCC). Explain that the project is moving into estimating and introduce the PCC as the primary contact for estimate preparation, material selections, and scope clarification. Reassure the client that the sales team remains available for support."
            ],
            [
                "confirm-handoff",
                "Confirm Handoff",
                "Confirm all project information and documentation have been transferred to the PCC. Update the CRM to reflect the transition. The PCC becomes the primary project coordinator, while the salesperson remains available for clarification and support as needed."
            ]
        ]
    ]
];
    return stages.map(([key,title,tasks])=>({
        id:'lead-'+key, phase:'lead', title, advanced:false,
        tasks:tasks.map(([id,title,description])=>({id:'lead-'+key+'-'+id,title,description,template:'',completed:false}))
    }));
}
