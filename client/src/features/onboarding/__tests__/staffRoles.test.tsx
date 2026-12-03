import '../testHarness';
// D19: an ops manager may grant only the roles below them, and only in
// their own SACCO (no SACCO picker for a tenant session).
import React from 'react';
import { waitFor } from '@testing-library/react-native';
import StaffOnboardingScreen from '../../../../app/(app)/admin/staff';
import { renderWithProviders } from '../../../test/render';
import { press, resetOnboardingMocks, signedIn } from '../testHarness';

beforeEach(resetOnboardingMocks);

it('offers an ops manager only the roles below them', async () => {
  signedIn('tenant', 'parcel_ops_manager');
  const view = await renderWithProviders(<StaffOnboardingScreen />);
  await waitFor(() => expect(view.getByTestId('staff-invite-role')).toBeTruthy());

  await press(view, 'staff-invite-role-trigger');
  await waitFor(() => expect(view.getByTestId('staff-invite-role-option-depot_handler')).toBeTruthy());
  expect(view.getByTestId('staff-invite-role-option-observer')).toBeTruthy();
  expect(view.queryByTestId('staff-invite-role-option-parcel_ops_manager')).toBeNull();
  // A tenant session has no SACCO picker: its target is fixed by the token.
  expect(view.queryByTestId('staff-onboarding-sacco')).toBeNull();
});