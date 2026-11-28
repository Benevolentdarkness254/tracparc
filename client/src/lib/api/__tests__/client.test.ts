// Regression: a 401 from an auth endpoint (e.g. invalid OTP code) must surface
// immediately, NOT trigger the single-flight refresh + retry. Previously the
// response interceptor refreshed the session and re-POSTed verify with the same
// (already-invalid) code, producing a confusing delayed "invalid code" and
// burning a valid refresh token.
import axios, { AxiosError, AxiosHeaders } from 'axios';
import { api } from '../client';

// The refresh flow uses plain axios.post; spy on it so we can assert it is
// never called when an auth endpoint 401s.
const postSpy = jest.spyOn(axios, 'post');

function makeAuthError(url: string): AxiosError {
  const error = new AxiosError('Request failed with status code 401');
  error.config = {
    url,
    baseURL: 'http://localhost:8081',
    headers: new AxiosHeaders(),
  };
  error.response = {
    status: 401,
    statusText: 'Unauthorized',
    headers: {},
    config: error.config,
    data: { error: 'invalid code' },
  };
  return error;
}

beforeEach(() => {
  postSpy.mockReset();
  postSpy.mockResolvedValue({ data: {} });
});

afterAll(() => {
  postSpy.mockRestore();
});

it.each([
  '/v1/auth/otp/verify',
  '/v1/auth/otp',
])('does not refresh or retry a 401 from %s', async (url) => {
  // Drive the interceptor's onRejected via a request through a failing adapter.
  const seen: string[] = [];
  api.defaults.adapter = async (config) => {
    seen.push(config.url ?? '');
    throw makeAuthError(config.url ?? '');
  };

  await expect(api.post(url, {})).rejects.toMatchObject({
    response: { status: 401, data: { error: 'invalid code' } },
  });

  // One request only — no refresh POST, no replay of the original.
  expect(postSpy).not.toHaveBeenCalled();
  expect(seen).toEqual([url]);
});
