import '../testHarness';
// D18: step 1 refuses a bad phone locally, before any request is made.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import SignupScreen from '../../../../app/(auth)/signup';
import { renderWithProviders } from '../../../test/render';
import { mockRequestOtp, mockRouteParams, press, resetOnboardingMocks } from '../testHarness';

beforeEach(resetOnboardingMocks);

it('refuses a bad phone before calling the server', async () => {
  mockRouteParams.current = { sacco_id: '1' };
  const view = await renderWithProviders(<SignupScreen />);

  fireEvent.changeText(view.getByTestId('signup-name-input'), 'Grace Wanjiru');
  fireEvent.changeText(view.getByTestId('signup-phone-input'), '123');
  await waitFor(() => expect(view.getByTestId('signup-name-input').props.value).toBe('Grace Wanjiru'));
  await waitFor(() => expect(view.getByTestId('signup-phone-input').props.value).toBe('123'));
  await press(view, 'signup-submit');

  await waitFor(() => expect(view.getByTestId('signup-snackbar')).toBeTruthy());
  expect(mockRequestOtp).not.toHaveBeenCalled();
});