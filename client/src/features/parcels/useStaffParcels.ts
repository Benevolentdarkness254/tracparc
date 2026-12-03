// Staff parcel lists; both cache code→id so the outbox can queue a capture
// offline. The server decides what each role sees; the client never widens it.
import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../lib/api/endpoints';
import { rememberParcel } from '../../lib/custody/capture';

export function useVehicleParcels(enabled = true) {
  return useQuery({
    queryKey: ['vehicle-parcels'],
    queryFn: async () => {
      const result = await endpoints.getVehicleParcels();
      for (const p of result.parcels) rememberParcel(p.id, p.code);
      return result;
    },
    enabled,
  });
}

export function useDepotParcels(enabled = true) {
  return useQuery({
    queryKey: ['depot-parcels'],
    queryFn: async () => {
      const parcels = await endpoints.getDepotParcels();
      for (const p of parcels) rememberParcel(p.id, p.code);
      return parcels;
    },
    enabled,
  });
}
