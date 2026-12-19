import { describe, expect, it } from 'vitest';
import { UsageError } from '../../../cli/engine.ts';
import { STEP_NAMES } from '../../../src/headless/steps';
import { misfit } from '../../../mcp/shape.ts';
import { readStepKinds } from '../../../mcp/step-shapes.ts';
import { offeredSteps } from '../../../mcp/steps.ts';

/**
 * The steps the MCP server takes, read from `Step` in src/headless/steps.ts.
 * The server's own tests send them through its tools: these hold that every
 * kind of step is read, and what a step of the wrong shape is told.
 */

const kinds = readStepKinds();
const offered = offeredSteps(kinds);

const refusalOf = (steps: unknown[]): string => {
  try {
    offered.check(steps);
  } catch (error) {
    expect(error).toBeInstanceOf(UsageError);
    return (error as Error).message;
  }
  throw new Error('The steps were not refused.');
};

describe('the steps the MCP server takes', () => {
  it('are every kind of step the app runs, in its order, each with what it does', () => {
    expect(kinds.map((kind) => kind.name)).toEqual(STEP_NAMES);
    for (const kind of kinds) expect(kind.about, kind.name).not.toBe('');
    expect(offered.names).toEqual(STEP_NAMES.filter((name) => !['addPicture', 'saveToLibrary', 'placeFromLibrary'].includes(name)));
  });

  it('take each field as Step types it, and nothing it does not have', () => {
    expect(offered.check([{ do: 'addText', at: [72, 60], words: 'Joules', style: { bold: true, color: '#c0392b' } }])).toHaveLength(1);
    expect(offered.check([{ do: 'drawStroke', ink: 'class', points: [[1, 2], [3, 4, 0.5]] }])).toHaveLength(1);
    expect(offered.check([{ do: 'addPolygon', sides: 6, box: { x: 0, y: 0, width: 50, height: 50 } }])).toHaveLength(1);
    expect(offered.check([{ do: 'restyleShapes', ids: ['o1'], style: { fill: null } }])).toHaveLength(1);
    expect(refusalOf([{ do: 'addText', at: [72], words: 'x' }])).toBe('Step 1 (addText) could not be done. at must be [x: number, y: number], not [72].');
    expect(refusalOf([{ do: 'drawStroke', points: [[1, 2, 3, 4]] }])).toContain('points[0] must be [x: number, y: number] | [x: number, y: number, pressure: number]');
    expect(refusalOf([{ do: 'restyleShapes', ids: ['o1'], style: { fill: 5 } }])).toBe('Step 1 (restyleShapes) could not be done. style.fill must be null | string, not 5.');
    expect(refusalOf([{ do: 'undo', page: 1 }])).toBe('Step 1 (undo) could not be done. There is no "page": the fields are "do".');
    expect(refusalOf([{ do: 'addPolygon', sides: 6 }])).toContain('Step 1 (addPolygon) could not be done. It must be { page?: number; points:');
  });

  it('say what is wrong with a value in words that name where it is', () => {
    const shape = { type: 'object' as const, properties: { pages: { type: 'array' as const, items: { type: 'integer' as const, minimum: 1 }, maxItems: 2 } }, required: ['pages'], additionalProperties: false as const };
    expect(misfit(shape, { pages: [1, 2] }, '')).toBeNull();
    expect(misfit(shape, {}, '')).toBe('"pages" is needed.');
    expect(misfit(shape, { pages: [1, 0] }, '')).toBe('pages[1] must be whole number (1 or more), not 0.');
    expect(misfit(shape, { pages: [1, 1.5] }, '')).toBe('pages[1] must be whole number (1 or more), not 1.5.');
    expect(misfit(shape, { pages: [1, 2, 3] }, '')).toBe('pages can have at most 2 in it, not 3.');
    expect(misfit(shape, { pages: [1], more: true }, '')).toBe('There is no "more": the fields are "pages".');
    expect(misfit(shape, 'pages', '')).toBe('It must be { pages: (whole number (1 or more))[] (at most 2) }, not "pages".');
  });

  it('put a list of one thing or another in brackets, so that it is not read as one thing or a list of another', () => {
    expect(offered.reference).toContain('points: ([x: number, y: number] | [x: number, y: number, pressure: number])[]');
    const either = (items: object) => misfit({ type: 'array', items } as never, 5, 'them');
    expect(either({ anyOf: [{ type: 'object', properties: {}, additionalProperties: false }, { type: 'null' }] })).toBe('them must be ({} | null)[], not 5.');
    expect(either({ enum: ['a', 'b'] })).toBe('them must be ("a" | "b")[], not 5.');
    expect(either({ type: 'string' })).toBe('them must be string[], not 5.');
    expect(either({ type: 'array', prefixItems: [{ type: 'number' }], minItems: 1 })).toBe('them must be [1: number][], not 5.');
  });
});
