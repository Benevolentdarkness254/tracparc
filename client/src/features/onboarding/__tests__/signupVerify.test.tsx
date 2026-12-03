import '../testHarness';
// D18: step 2 spends the code and routes a new customer to set a password
// while the token's verification is still fresh.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import SignupVerifyScreen from '../../../../app/(auth)/signup-verify';
import { renderWithProviders } from '../../../test/render';
import {
  mockReplace,
  mockRouteParams,
  mockSignup,
  press,
  resetOnboardingMocks,
} from '../testHarness';

beforeEach(resetOnboardingMocks);

it('spends the code and routes a new account to set a password', async () => {
  mockRouteParams.current = { phone: '+254700000004', name: 'Grace Wanjiru', sacco_id: '1' };
  const view = await renderWithProviders(<SignupVerifyScreen />);

  fireEvent.changeText(view.getByTestId('signup-verify-code-input'), '123456');
  // The press must see the typed code: assert the field committed first, or
  // the submit handler still closes over the empty state.
  await waitFor(() =>
    expect(view.getByTestId('signup-verify-code-input').props.value).toBe('123456'),
  );
  await press(view, 'signup-verify-submit');

  await waitFor(() =>
    expect(mockSignup).toHaveBeenCalledWith(
      expect.objectContaining({
        phone: '+254700000004',
        code: '123456',
        name: 'Grace Wanjiru',
        sacco_id: 1,
        consent_version: expect.any(String),
      }),
    ),
  );
  expect(mockReplace).toHaveBeenCalledWith('/set-password');
});