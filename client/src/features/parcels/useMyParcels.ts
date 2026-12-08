// Caches code→id so custody events can be queued offline for parcels the user
// did not register (e.g. a depot handler scanning a QR code).
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';
import { rememberParcel } from '../../lib/custody/capture';

export function useMyParcels(enabled = true) {
  return useQuery({
    queryKey: ['my-parcels'],
    enabled,
    queryFn: async () => {
      const parcels = await endpoints.getMyParcels();
      for (const p of parcels) rememberParcel(p.id, p.code);
      return parcels;
    },
  });
}
