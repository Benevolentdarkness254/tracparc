// Parcel reads; a pure read that never touches the outbox — custody capture is
// a write concern. The code→id cache lives in useMyParcels.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

export function parcelKey(code: string) {
  return ['parcel', code] as const;
}

export function useParcel(code: string, enabled = true) {
  return useQuery({
    queryKey: parcelKey(code),
    queryFn: () => endpoints.getParcel(code),
    enabled: Boolean(code) && enabled,
    // Status is derived from custody events, so refetch on focus to stay honest
    // after the user returns from a capture.
    refetchOnWindowFocus: true,
  });
}

// Customer door: answers for a parcel the caller sent OR received, and 404s
// anything else, so a customer never sees the staff projection.
export function useOwnedParcel(code: string, enabled = true) {
  return useQuery({
    queryKey: ['my-parcel', code],
    queryFn: () => endpoints.getMyParcel(code),
    enabled: Boolean(code) && enabled,
    refetchOnWindowFocus: true,
  });
}