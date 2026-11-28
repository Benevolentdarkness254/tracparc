# Packet S10: Complaints (customer raise + ops queue + ticket detail)
Exemplars: client/app/(app)/parcels/index.tsx (list), client/app/(app)/parcels/[code].tsx (detail read), client/app/(app)/parcels/register.tsx (form write), client/src/features/parcels/useParcel.ts + __tests__/parcel-detail.test.tsx.

## Files to create (exact paths)
- client/src/features/complaints/useComplaints.ts — useMyComplaints (['my-complaints'] → endpoints.getMyComplaints), useComplaintQueue(status?) (['complaint-queue',status] → endpoints.getComplaints(status)), useComplaint(id) (['complaint',id] → endpoints.getMyComplaint(id)).
- client/app/(app)/complaints/new.tsx — FormFields parcel_code, issue_type (select from lost/delayed/damaged/wrong_recipient/other via chips), description; endpoints.raiseComplaint; success shows returned ticket; testIDs complaint-new-*, complaint-submit, complaint-ticket.
- client/app/(app)/complaints/index.tsx — FlashList of my complaints (ticket, parcel_code, issue_type, StatusChip status, created_at), tap → /complaints/[id]; FAB/new → /complaints/new; testIDs complaints-list, complaint-row-{id}, complaints-empty, complaints-new.
- client/app/(app)/complaints/[id].tsx — ticket detail: DataRows (status, issue_type, description, response, resolution, assigned_to_name), ops-only action buttons assign/respond/close calling endpoints.patchComplaint; useAuthStore role to gate (parcel_ops_manager | depot_handler); testIDs complaint-detail, complaint-action-{action}, complaint-status.
- client/src/features/complaints/__tests__/complaints.test.tsx — RNTL + jest.mock endpoints (NO MSW), 3 tests: list renders, raise success shows ticket, detail gates actions by role.

## Contract (api.md §5)
raiseComplaint({parcel_code, issue_type, description?}) → 201 {id,ticket:'C-0001',parcel_code,issue_type,status:'open',created_at}. getMyComplaints→Complaint[]. getComplaints(status?)→Complaint[] (ops all / depot assigned-only). patchComplaint(id,{action:'assign'|'respond'|'close', assigned_to?, response?, resolution?}) → {id,ticket,status}. Workflow open→assigned→responded→closed forward-only; assign ops-only; bad transition 400. Complaint{id,ticket,parcel_code,issue_type,description,status,response?,resolution?,raised_by_name?,assigned_to?,assigned_to_name?,created_at,updated_at,closed_at?}.

## UI
Tokens only, useTheme() colors. StatusChip maps status (use 'registered' for open, 'with_vehicle' for assigned, 'in_transit' for responded, 'delivered' for closed — or render a plain pill with syncColors if cleaner). testIDs + a11y labels on all interactive elements.

## Acceptance
tsc clean; jest complaints green; testIDs listed above; ops-only actions hidden for other roles.

## Out of scope
No navigation changes; no loss-report (separate packet).