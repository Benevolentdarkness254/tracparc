import '../testHarness';
// D18: step 1 requests a code with purpose 'signup' for the SACCO the
// visitor picked, and carries the phone/name to the verification screen.
import React from 'react';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import SignupScreen from '../../../../app/(auth)/signup';
import { renderWithProviders } from '../../../test/render';
import {
  mockPush,
  mockRequestOtp,
  mockRouteParams,
  press,
  resetOnboardingMocks,
} from '../testHarness';

beforeEach(resetOnboardingMocks);

it('requests a signup-purpose code for the chosen SACCO', async () => {
  mockRouteParams.current = { sacco_id: '1' };
  const view = await renderWithProviders(<SignupScreen />);
  await waitFor(() => expect(view.getByTestId('signup-sacco')).toHaveTextContent(/Test Umoja Shuttle/));

  fireEvent.changeText(view.getByTestId('signup-name-input'), 'Grace Wanjiru');
  fireEvent.changeText(view.getByTestId('signup-phone-input'), '0700000004');
  // The press must see both fields: assert they committed first, or the
  // handler still closes over the empty state and refuses locally.
  await waitFor(() => expect(view.getByTestId('signup-name-input').props.value).toBe('Grace Wanjiru'));
  await waitFor(() => expect(view.getByTestId('signup-phone-input').props.value).toBe('0700000004'));
  await press(view, 'signup-submit');

  await waitFor(() => expect(mockRequestOtp).toHaveBeenCalledWith('+254700000004', 'signup'));
  // expo-router's push takes { pathname, params } (or a string); accept both.
  expect(JSON.stringify(mockPush.mock.calls[0][0])).toContain('/signup-verify');
  expect(JSON.stringify(mockPush.mock.calls[0][0])).toContain('+254700000004');
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});