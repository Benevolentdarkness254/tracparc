// The query cache lives in a module, so it outlives a sign-out: without the
// drain the next account here sees the previous one's rows. The profile key
// still carries the user id.
import { queryClient } from '../../../lib/queryClient';
import { useAuthStore } from '../../../lib/auth/authStore';

describe('signing out', () => {
  it('drops the cached rows of the session that is ending', async () => {
    queryClient.setQueryData(['my-profile', '3'], { name: 'Grace Wanjiru' });
    queryClient.setQueryData(['my-parcels', '3'], [{ id: 1 }]);

    await useAuthStore.getState().clear();

    expect(queryClient.getQueryData(['my-profile', '3'])).toBeUndefined();
    expect(queryClient.getQueryData(['my-parcels', '3'])).toBeUndefined();
    expect(useAuthStore.getState().identity).toBeNull();
  });
});
