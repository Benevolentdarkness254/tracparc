// My parcels — the customer/ops landing list. Caches each parcel's numeric id
// (code→id) so later custody events can be queued offline for parcels the user
// did not register themselves (e.g. depot handler scanning a QR code).
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';
import { rememberParcel } from '../../lib/custody/capture';

export function useMyParcels() {
  return useQuery({
    queryKey: ['my-parcels'],
    queryFn: async () => {
      const parcels = await endpoints.getMyParcels();
      for (const p of parcels) rememberParcel(p.id, p.code);
      return parcels;
    },
  });
}
