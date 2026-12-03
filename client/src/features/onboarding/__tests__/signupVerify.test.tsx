import {
  mockGetMyCredentials,
  mockReplace,
  mockRouteParams,
  mockSignup,
  press,
  resetOnboardingMocks,
} from '../testHarness';
// D18: step 2 spends the code and routes a new customer to set a password.
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import SignupVerifyScreen from '../../../../app/(auth)/signup-verify';
import { renderWithProviders } from '../../../test/render';

beforeEach(resetOnboardingMocks);

it('spends the code and routes a new account to set a password', async () => {
  mockRouteParams.current = { phone: '+254700000004', name: 'Grace Wanjiru', sacco_id: '1' };
  const view = await renderWithProviders(<SignupVerifyScreen />);

  fireEvent.changeText(view.getByTestId('signup-verify-code-input'), '123456');
  // The press must see the typed code: assert the field committed first.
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

// Signup is idempotent per phone: a returning customer keeps the account and
// may already have a password. Routing them to the first-password screen
// dead-ends on "current password is required", so they go home instead.
it('routes a returning account home when it already has a password', async () => {
  mockGetMyCredentials.mockResolvedValue({
    password_set: true,
    reauth_due: false,
    phone: '+254700000004',
  });
  mockRouteParams.current = { phone: '+254700000004', name: 'Grace Wanjiru', sacco_id: '1' };
  const view = await renderWithProviders(<SignupVerifyScreen />);

  fireEvent.changeText(view.getByTestId('signup-verify-code-input'), '123456');
  await waitFor(() =>
    expect(view.getByTestId('signup-verify-code-input').props.value).toBe('123456'),
  );
  await press(view, 'signup-verify-submit');

  await waitFor(() => expect(mockSignup).toHaveBeenCalled());
  expect(mockReplace).toHaveBeenCalledWith('/');
});