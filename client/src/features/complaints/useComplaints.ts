// Complaints — TanStack Query server state. Read keys mirror the packet contract
// (S10). Raising/patching a ticket is a direct API write from the screen (like
// parcel registration): the server allocates the C-0001 ticket id, so there is
// no local id to queue in the outbox and no custody event to capture here.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

// Customer view: only tickets raised by the signed-in user.
export function useMyComplaints() {
  return useQuery({
    queryKey: ['my-complaints'],
    queryFn: () => endpoints.getMyComplaints(),
  });
}

// Ops queue: all tickets (ops) or assigned-only (depot). Optional status filter.
export function useComplaintQueue(status?: string) {
  return useQuery({
    queryKey: ['complaint-queue', status],
    queryFn: () => endpoints.getComplaints(status),
  });
}

// Single ticket detail. Read through the "my" endpoint so a customer cannot
// pull someone else's ticket; ops screens may use the queue result instead.
export function useComplaint(id: number, enabled = true) {
  return useQuery({
    queryKey: ['complaint', id],
    queryFn: () => endpoints.getMyComplaint(id),
    enabled: enabled && Boolean(id),
  });
}

// Staff-side single ticket read. The customer endpoint only serves the
// raiser, so ops managers and depot handlers read through the ops endpoint —
// which scopes visibility server-side (depot handlers see only their own
// tickets).
export function useStaffComplaint(id: number, enabled = true) {
  return useQuery({
    queryKey: ['staff-complaint', id],
    queryFn: () => endpoints.getComplaint(id),
    enabled: enabled && Boolean(id),
  });
}

// Depot handlers a ticket can be delegated to. Ops-only on the server, so the
// hook stays disabled for anyone else.
export function useComplaintAssignees(enabled = true) {
  return useQuery({
    queryKey: ['complaint-assignees'],
    queryFn: () => endpoints.getComplaintAssignees(),
    enabled,
  });
}
