import { describe, expect, it } from 'vitest';
import { sameSettings, settingValue, settingsRefused, withSetting, withoutSetting } from '../../../src/settings';
import type { Setting } from '../../../src/settings';

const size: Setting<number> = {
  name: 'test.size',
  label: 'Size',
  choices: [
    { value: 4, label: 'Small' },
    { value: 10, label: 'Medium' },
    { value: 24, label: 'Large' },
  ],
  default: 10,
};

const side: Setting<string> = {
  name: 'test.side',
  label: 'Side',
  choices: [
    { value: 'left', label: 'Left' },
    { value: 'right', label: 'Right' },
  ],
  default: 'left',
};

describe('the value of a setting', () => {
  it('is its default while nothing is kept for it', () => {
    expect(settingValue(size, {})).toBe(10);
    expect(settingValue(side, { 'test.size': 24 })).toBe('left');
  });

  it('is what is kept for it, when that is one of its choices', () => {
    expect(settingValue(size, { 'test.size': 24 })).toBe(24);
    expect(settingValue(side, { 'test.side': 'right' })).toBe('right');
  });

  it('is its default for anything kept that is not one of its choices, as from another version or a damaged store', () => {
    for (const kept of [7, '24', null, true, [24], { value: 24 }, Number.NaN, '']) {
      expect(settingValue(size, { 'test.size': kept }), String(kept)).toBe(10);
    }
    expect(settingValue(side, { 'test.side': 'Right' })).toBe('left');
  });

  it('is its default for a name kept only on the objects every object has, such as constructor', () => {
    const named: Setting<string> = { ...side, name: 'constructor' };
    expect(settingValue(named, {})).toBe('left');
  });
});

describe('a setting changed', () => {
  it('is kept with what else was kept, which is left as it was', () => {
    const kept = { 'test.side': 'right', 'other.thing': 'anything' };
    expect(withSetting(kept, size, 24)).toEqual({ 'test.side': 'right', 'other.thing': 'anything', 'test.size': 24 });
    expect(kept).toEqual({ 'test.side': 'right', 'other.thing': 'anything' });
  });

  it('to its default is kept as nothing, so that it follows the default if a later version changes it', () => {
    expect(withSetting({ 'test.size': 24 }, size, 10)).toEqual({});
  });

  it('to a value that is not one of its choices is refused, and nothing is kept', () => {
    expect(withSetting({ 'test.size': 24 }, size, 7)).toBeNull();
    expect(withSetting({}, size, '10' as unknown as number)).toBeNull();
  });

  it('back to its default is kept as nothing, and what else was kept is left', () => {
    expect(withoutSetting({ 'test.size': 24, 'test.side': 'right' }, size)).toEqual({ 'test.side': 'right' });
    expect(withoutSetting({ 'test.side': 'right' }, size)).toEqual({ 'test.side': 'right' });
  });
});

describe('a list of settings', () => {
  it('is taken when each has a name of its own and a default among its choices', () => {
    expect(settingsRefused([size, side])).toBeNull();
  });

  it('is refused with a name twice', () => {
    expect(settingsRefused([size, { ...side, name: 'test.size' }])).toMatch(/test\.size.*twice/);
  });

  it('is refused with a setting whose default is not one of its choices', () => {
    expect(settingsRefused([{ ...size, default: 7 }])).toMatch(/test\.size.*default/);
  });

  it('is refused with a setting that has the same value twice among its choices, or none', () => {
    expect(settingsRefused([{ ...size, choices: [...size.choices, { value: 4, label: 'Tiny' }] }])).toMatch(/test\.size.*4.*twice/);
    expect(settingsRefused([{ ...size, choices: [] }])).toMatch(/test\.size/);
  });
});

describe('two sets of what is kept', () => {
  it('are the same when they hold the same values for the same names, in whatever order', () => {
    expect(sameSettings({}, {})).toBe(true);
    expect(sameSettings({ 'test.size': 24, 'test.side': 'right' }, { 'test.side': 'right', 'test.size': 24 })).toBe(true);
    expect(sameSettings({ 'from.newer': { b: [1, 2], a: 'x' } }, { 'from.newer': { a: 'x', b: [1, 2] } })).toBe(true);
  });

  it('differ by a value, a name one has and the other has not, or what a value nobody defines holds', () => {
    expect(sameSettings({ 'test.size': 24 }, { 'test.size': 4 })).toBe(false);
    expect(sameSettings({ 'test.size': 24 }, { 'test.size': '24' })).toBe(false);
    expect(sameSettings({ 'test.size': 24 }, {})).toBe(false);
    expect(sameSettings({ 'from.newer': [1, 2] }, { 'from.newer': [2, 1] })).toBe(false);
  });
});
