import { normalizeKePhone, isValidKePhone } from '../phone';

describe('normalizeKePhone', () => {
  it('keeps valid E.164 input unchanged', () => {
    expect(normalizeKePhone('+254700000001')).toBe('+254700000001');
    expect(normalizeKePhone('+254712345678')).toBe('+254712345678');
  });

  it('converts local 07... form to E.164', () => {
    expect(normalizeKePhone('0700000001')).toBe('+254700000001');
    expect(normalizeKePhone('0712345678')).toBe('+254712345678');
  });

  it('accepts 254... without a plus and strips spaces/dashes', () => {
    expect(normalizeKePhone('254700000001')).toBe('+254700000001');
    expect(normalizeKePhone('254-700-000-001')).toBe('+254700000001');
    expect(normalizeKePhone('0700 000 001')).toBe('+254700000001');
  });

  it('accepts a bare 9-digit local number', () => {
    expect(normalizeKePhone('700000001')).toBe('+254700000001');
  });

  it('rejects invalid input', () => {
    expect(normalizeKePhone('123')).toBeNull();
    expect(normalizeKePhone('+254123')).toBeNull();
    expect(normalizeKePhone('0800000000')).toBeNull(); // must start 7 or 1
    expect(normalizeKePhone('')).toBeNull();
    expect(normalizeKePhone('+256700000001')).toBeNull(); // wrong country
  });

  it('isValidKePhone mirrors normalization', () => {
    expect(isValidKePhone('0700000001')).toBe(true);
    expect(isValidKePhone('123')).toBe(false);
  });
});
