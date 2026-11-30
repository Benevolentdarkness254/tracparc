// Staff parcel lists — the depot counter queue and the crew's on-board load.
//
// Both lists cache each parcel's numeric id (code→id) so custody capture can
// address a parcel offline: the crew reads a code off a label, the depot
// handler types one in, and the outbox needs the id before it can queue an
// event. The server decides what each role may see — the client never widens a
// list (ANCHOR §8: a crew member works their vehicle, a depot handler works
// the counter).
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
