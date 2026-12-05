import { describe, expect, it } from 'vitest';
import { DEFAULT_PORT, resolvePort } from '../server-config';

describe('resolvePort', () => {
  it('defaults to the local development port when unset', () => {
    expect(resolvePort(undefined)).toBe(DEFAULT_PORT);
  });

  it('honors a deployment-provided port', () => {
    expect(resolvePort('8080')).toBe(8080);
    expect(resolvePort(' 4321 ')).toBe(4321);
  });

  it('rejects malformed and out-of-range values', () => {
    for (const value of ['abc', '8080xyz', '0', '-1', '65536', '1.5']) {
      expect(() => resolvePort(value)).toThrow(/PORT must be an integer/);
    }
  });
});
