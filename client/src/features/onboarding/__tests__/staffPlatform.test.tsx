import '../testHarness';
// D17/D19: TracPrac's tech admin is platform staff — it picks any SACCO and
// may grant the SACCO-level admin role there.
import React from 'react';
import { waitFor } from '@testing-library/react-native';
import StaffOnboardingScreen from '../../../../app/(app)/admin/staff';
import { renderWithProviders } from '../../../test/render';
import { press, resetOnboardingMocks, signedIn } from '../testHarness';

beforeEach(resetOnboardingMocks);

it('gives a tech admin a SACCO picker and the ops-manager role', async () => {
  signedIn('platform', 'tech_admin');
  const view = await renderWithProviders(<StaffOnboardingScreen />);
  await waitFor(() => expect(view.getByTestId('staff-onboarding-sacco')).toBeTruthy());

  await press(view, 'staff-onboarding-sacco-trigger');
  await waitFor(() => expect(view.getByTestId('staff-onboarding-sacco-option-2')).toBeTruthy());
  await press(view, 'staff-invite-role-trigger');
  await waitFor(() =>
    expect(view.getByTestId('staff-invite-role-option-parcel_ops_manager')).toBeTruthy(),
  );
});