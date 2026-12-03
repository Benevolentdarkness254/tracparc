// Auth flow test — the "sign in with a code instead" path. Verifies phone
// validation and that a valid phone requests an OTP then navigates to the
// verify step with the phone as a param. (Everyday sign-in is password-first,
// so the code path is the link, not the primary submit.)
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import LoginScreen from '../../../../app/(auth)/login';
import { renderWithProviders } from '../../../test/render';
import { requestOtp } from '../../../lib/api/auth';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));
jest.mock('../../../lib/api/auth', () => ({
  requestOtp: jest.fn(),
  verifyOtp: jest.fn(),
}));

const mockedRequest = requestOtp as jest.Mock;

beforeEach(() => {
  mockedRequest.mockReset();
  mockPush.mockReset();
  mockedRequest.mockResolvedValue(undefined);
});

it('requests an OTP and routes to verify with the phone', async () => {
  const view = await renderWithProviders(<LoginScreen />);
  await fireEvent.changeText(view.getByTestId('login-phone-input'), '+254700000001');
  await fireEvent.press(view.getByTestId('login-otp-instead'));
  await waitFor(() => expect(mockedRequest).toHaveBeenCalledWith('+254700000001'));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/verify-otp',
    params: { phone: '+254700000001' },
  });
});

it('normalises a local 07... number to E.164 before calling the API', async () => {
  const view = await renderWithProviders(<LoginScreen />);
  await fireEvent.changeText(view.getByTestId('login-phone-input'), '0700000001');
  await fireEvent.press(view.getByTestId('login-otp-instead'));
  await waitFor(() => expect(mockedRequest).toHaveBeenCalledWith('+254700000001'));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/verify-otp',
    params: { phone: '+254700000001' },
  });
});

it('normalises 254... (no plus) and spaced local numbers', async () => {
  const view = await renderWithProviders(<LoginScreen />);
  await fireEvent.changeText(view.getByTestId('login-phone-input'), '254 700 000 001');
  await fireEvent.press(view.getByTestId('login-otp-instead'));
  await waitFor(() => expect(mockedRequest).toHaveBeenCalledWith('+254700000001'));
});

it('rejects a malformed phone before calling the API', async () => {
  const view = await renderWithProviders(<LoginScreen />);
  await fireEvent.changeText(view.getByTestId('login-phone-input'), '123');
  await fireEvent.press(view.getByTestId('login-otp-instead'));
  expect(mockedRequest).not.toHaveBeenCalled();
  expect(view.getByTestId('login-phone-error')).toBeTruthy();
});
