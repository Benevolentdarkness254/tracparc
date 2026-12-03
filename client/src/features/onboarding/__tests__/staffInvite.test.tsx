import '../testHarness';
// D19: an invitation shows its single-use token exactly once, at creation.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import StaffOnboardingScreen from '../../../../app/(app)/admin/staff';
import { renderWithProviders } from '../../../test/render';
import {
  mockCreateInvitation,
  press,
  resetOnboardingMocks,
  signedIn,
} from '../testHarness';

beforeEach(resetOnboardingMocks);

it('shows the token once, after creating an invitation', async () => {
  signedIn('tenant', 'parcel_ops_manager');
  const view = await renderWithProviders(<StaffOnboardingScreen />);
  await waitFor(() => expect(view.getByTestId('staff-invite-card')).toBeTruthy());

  fireEvent.changeText(view.getByTestId('staff-invite-name-input'), 'Joseph Kimani');
  fireEvent.changeText(view.getByTestId('staff-invite-phone-input'), '0700000002');
  await waitFor(() =>
    expect(view.getByTestId('staff-invite-name-input').props.value).toBe('Joseph Kimani'),
  );
  await waitFor(() =>
    expect(view.getByTestId('staff-invite-phone-input').props.value).toBe('0700000002'),
  );
  await waitFor(() => expect(view.getByTestId('staff-invite-role-trigger')).toBeTruthy());
  await press(view, 'staff-invite-role-trigger');
  await waitFor(() => expect(view.getByTestId('staff-invite-role-option-observer')).toBeTruthy());
  await press(view, 'staff-invite-role-option-observer');
  await waitFor(() =>
    expect(view.getByTestId('staff-invite-role-trigger')).toHaveTextContent(/Observer/i),
  );
  await press(view, 'staff-invite-submit');

  await waitFor(() => expect(mockCreateInvitation).toHaveBeenCalled());
  expect(mockCreateInvitation.mock.calls[0][0]).toEqual(
    expect.objectContaining({ phone: '+254700000002', role: 'observer' }),
  );
  await waitFor(() => expect(view.getByTestId('staff-invite-token')).toHaveTextContent(/tok-123/));
});