import '../testHarness';
// D18: the public SACCO directory routes a visitor to signup, refuses a
// SACCO that closed public signup, and lets a signed-in customer JOIN.
import React from 'react';
import { waitFor } from '@testing-library/react-native';
import SaccosScreen from '../../../../app/(auth)/saccos';
import { renderWithProviders } from '../../../test/render';
import {
  mockJoin,
  mockPush,
  press,
  resetOnboardingMocks,
  visitor,
} from '../testHarness';

beforeEach(resetOnboardingMocks);

describe('SACCO directory', () => {
  it('sends a visitor to signup with the SACCO they picked', async () => {
    visitor();
    const view = await renderWithProviders(<SaccosScreen />);
    await waitFor(() => expect(view.getByTestId('sacco-test-umoja-shuttle')).toBeTruthy());

    await press(view, 'sacco-test-umoja-shuttle');
    expect(String(mockPush.mock.calls[0][0])).toContain('/signup?sacco_id=1');
  });

  it('does not offer a SACCO that closed public signup', async () => {
    const view = await renderWithProviders(<SaccosScreen />);
    await waitFor(() => expect(view.getByTestId('sacco-closed-sacco')).toBeTruthy());

    await press(view, 'sacco-closed-sacco');
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('joins a signed-in customer instead of sending them through signup', async () => {
    const view = await renderWithProviders(<SaccosScreen />);
    await waitFor(() => expect(view.getByTestId('sacco-test-umoja-shuttle')).toBeTruthy());

    await press(view, 'sacco-test-umoja-shuttle');
    // react-query v5 passes a second (context) argument to the mutation fn.
    await waitFor(() => expect(mockJoin).toHaveBeenCalled());
    expect(mockJoin.mock.calls[0][0]).toBe(1);
    expect(mockPush).not.toHaveBeenCalled();
    await waitFor(() => expect(view.getByTestId('saccos-snackbar')).toHaveTextContent(/joined/i));
  });
});