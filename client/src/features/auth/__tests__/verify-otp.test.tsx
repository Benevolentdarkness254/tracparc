// Auth flow test — OTP verification. Verifies a 6-digit code is submitted with
// the routed phone; verifyOtp() is responsible for storing tokens + hydrating
// identity (the root gate then redirects).
import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import VerifyOtpScreen from '../../../../app/(auth)/verify-otp';
import { renderWithProviders } from '../../../test/render';
import { verifyOtp } from '../../../lib/api/auth';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ phone: '+254700000001' }),
  useRouter: () => ({ back: mockBack }),
}));
jest.mock('../../../lib/api/auth', () => ({
  requestOtp: jest.fn(),
  verifyOtp: jest.fn(),
}));

const mockedVerify = verifyOtp as jest.Mock;

beforeEach(() => {
  mockedVerify.mockReset();
  mockBack.mockReset();
  mockedVerify.mockResolvedValue({ access_token: 'a', refresh_token: 'r' });
});

it('submits the 6-digit code with the routed phone', async () => {
  const view = await renderWithProviders(<VerifyOtpScreen />);
  await fireEvent.changeText(view.getByTestId('verify-code-input'), '123456');
  await fireEvent.press(view.getByTestId('verify-submit'));
  await waitFor(() =>
    expect(mockedVerify).toHaveBeenCalledWith('+254700000001', '123456'),
  );
});

it('strips non-digits and caps the code at 6 characters', async () => {
  const view = await renderWithProviders(<VerifyOtpScreen />);
  await fireEvent.changeText(view.getByTestId('verify-code-input'), '12ab345678');
  expect(view.getByTestId('verify-code-input').props.value).toBe('123456');
});

it('blocks an incomplete code before calling the API', async () => {
  const view = await renderWithProviders(<VerifyOtpScreen />);
  await fireEvent.changeText(view.getByTestId('verify-code-input'), '12');
  await fireEvent.press(view.getByTestId('verify-submit'));
  expect(mockedVerify).not.toHaveBeenCalled();
});
