import '../testHarness';
// D19: the invitee asks for a code sent to the INVITATION's phone, then
// accepts with it. Holding the token alone is not enough.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import StaffAcceptScreen from '../../../../app/(auth)/staff-accept';
import { renderWithProviders } from '../../../test/render';
import {
  mockAccept,
  mockInvitationOtp,
  mockRouteParams,
  press,
  resetOnboardingMocks,
} from '../testHarness';

beforeEach(resetOnboardingMocks);

it('sends the code to the invitation phone, then accepts', async () => {
  mockRouteParams.current = { token: 'tok-123' };
  const view = await renderWithProviders(<StaffAcceptScreen />);

  await press(view, 'staff-accept-send');
  await waitFor(() => expect(mockInvitationOtp).toHaveBeenCalledWith('tok-123'));
  await waitFor(() =>
    expect(view.getByTestId('staff-accept-hint')).toHaveTextContent(/Test Umoja Shuttle/),
  );

  fireEvent.changeText(view.getByTestId('staff-accept-code-input'), '654321');
  await waitFor(() =>
    expect(view.getByTestId('staff-accept-code-input').props.value).toBe('654321'),
  );
  await press(view, 'staff-accept-submit');
  await waitFor(() => expect(mockAccept).toHaveBeenCalledWith('tok-123', '654321'));
});