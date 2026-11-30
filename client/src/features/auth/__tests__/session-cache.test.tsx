// A session ends when the tokens end — and the cached rows end with it.
//
// The query cache lives in a module (src/lib/queryClient.ts), so it outlives a
// sign-out unless something drains it. Without the drain, the next account to
// sign in on this device sees the previous one's rows — their name on the home
// screen, their parcels, their complaint tickets — until each query refetches.
// The profile query is keyed by the user id as well, so one stale key cannot
// serve another person's data.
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
