import { describe, expect, it } from 'vitest';
import { misfit } from '../../../mcp/shape.ts';
import type { Shape } from '../../../mcp/shape.ts';

describe('the fields of what is sent', () => {
  // `in` finds what every object is made from, `constructor` and `toString` among it, as if each had it.
  const named: Shape = { type: 'object', properties: { toString: { type: 'string' as const } }, required: ['toString'], additionalProperties: false };

  it('are its own, and never what every object answers to', () => {
    expect(misfit(named, {}, '')).toBe('"toString" is needed.');
    expect(misfit(named, { toString: 'x' }, '')).toBeNull();
    expect(misfit(named, { toString: 'x', constructor: 1 }, '')).toBe('There is no "constructor": the fields are "toString".');
    expect(misfit(named, JSON.parse('{"toString": "x", "__proto__": {}}'), '')).toBe('There is no "__proto__": the fields are "toString".');
  });
});
