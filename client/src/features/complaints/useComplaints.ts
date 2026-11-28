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
export function useComplaint(id: number) {
  return useQuery({
    queryKey: ['complaint', id],
    queryFn: () => endpoints.getMyComplaint(id),
    enabled: Boolean(id),
  });
}
