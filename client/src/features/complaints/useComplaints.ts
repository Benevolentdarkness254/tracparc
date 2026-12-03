// Complaints reads. Raising/patching is a direct API write from the screen like
// registration: the server allocates the C-0001 id, so nothing queues in the
// outbox and no custody event is captured here.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

export function useMyComplaints() {
  return useQuery({
    queryKey: ['my-complaints'],
    queryFn: () => endpoints.getMyComplaints(),
  });
}

// All tickets for ops, assigned-only for depot; optional status filter.
export function useComplaintQueue(status?: string) {
  return useQuery({
    queryKey: ['complaint-queue', status],
    queryFn: () => endpoints.getComplaints(status),
  });
}

// Read through the "my" endpoint so a customer cannot pull someone else's ticket.
export function useComplaint(id: number, enabled = true) {
  return useQuery({
    queryKey: ['complaint', id],
    queryFn: () => endpoints.getMyComplaint(id),
    enabled: enabled && Boolean(id),
  });
}

// Staff read through the ops endpoint, which scopes visibility server-side
// (depot handlers see only their own tickets).
export function useStaffComplaint(id: number, enabled = true) {
  return useQuery({
    queryKey: ['staff-complaint', id],
    queryFn: () => endpoints.getComplaint(id),
    enabled: enabled && Boolean(id),
  });
}

// Ops-only on the server, so the hook stays disabled for anyone else.
export function useComplaintAssignees(enabled = true) {
  return useQuery({
    queryKey: ['complaint-assignees'],
    queryFn: () => endpoints.getComplaintAssignees(),
    enabled,
  });
}
