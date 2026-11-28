// Parcel reads — the read-heavy exemplar the other feature hooks clone.
//
// One query per parcel code. The code→id cache lives in useMyParcels (it needs
// the numeric id to queue custody events for parcels the user did not register),
// so this hook stays a pure read and never touches the outbox: custody capture
// is a write concern and belongs to the capture path, not the read path.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';

export function parcelKey(code: string) {
  return ['parcel', code] as const;
}

export function useParcel(code: string) {
  return useQuery({
    queryKey: parcelKey(code),
    queryFn: () => endpoints.getParcel(code),
    enabled: Boolean(code),
    // A parcel's status changes as custody events land; refetching on focus
    // keeps the detail screen honest after the user returns from a capture.
    refetchOnWindowFocus: true,
  });
}