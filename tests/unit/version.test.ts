import { describe, expect, it } from 'vitest';
import { FORMAT, FORMAT_VERSION } from '../../src/format/version';

describe('lesson format version', () => {
  it('names the format', () => {
    expect(FORMAT).toBe('openpresent');
  });

  it('is a positive integer', () => {
    expect(Number.isInteger(FORMAT_VERSION)).toBe(true);
    expect(FORMAT_VERSION).toBeGreaterThanOrEqual(1);
  });
});
