import { describe, expect, it } from 'vitest';
import { readSettingsFile, settingsFile, settingsFileSizeRefused } from '../../../src/settings/file';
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

const file = (settings: unknown, more: Record<string, unknown> = {}): string =>
  JSON.stringify({ openpresent: 'settings', version: 1, settings, ...more });

describe('a settings file', () => {
  it('says what it is and holds what is kept on this Mac, as it is kept', () => {
    const kept = { 'test.size': 24, 'an-addon.thing': 'on' };
    expect(JSON.parse(settingsFile(kept))).toEqual({ openpresent: 'settings', version: 1, settings: kept });
  });

  it('is written to be read by a person, and ends with a new line', () => {
    expect(settingsFile({ 'test.size': 24 })).toBe('{\n  "openpresent": "settings",\n  "version": 1,\n  "settings": {\n    "test.size": 24\n  }\n}\n');
  });

  it('read back gives what was written', () => {
    const kept = { 'test.size': 24, 'test.side': 'right' };
    expect(readSettingsFile(settingsFile(kept), [size, side])).toEqual({ kept, notTaken: [], unknown: [] });
  });
});

describe('importing a settings file', () => {
  it('is refused, with nothing taken, for a file that is not one', () => {
    for (const text of ['', 'not json', '[]', 'null', '7', JSON.stringify({ version: 1, settings: {} }), JSON.stringify({ openpresent: 'lesson', version: 1, settings: {} })]) {
      expect(readSettingsFile(text, [size, side]), text).toEqual({ refused: 'This is not an OpenPresent settings file.' });
    }
  });

  it('is refused for a settings file whose settings are not a list of names and values', () => {
    for (const settings of [undefined, null, 7, 'test.size', [24]]) {
      expect(readSettingsFile(file(settings), [size, side]), String(settings)).toEqual({ refused: 'This settings file is damaged: it has no settings in it to read.' });
    }
  });

  it('is refused for a settings file of another version, which this one does not know how to read', () => {
    for (const version of [0, 2, '1', null]) {
      expect(readSettingsFile(file({}, { version }), [size, side]), String(version)).toEqual({
        refused: 'This settings file is of a kind this version of OpenPresent cannot read.',
      });
    }
  });

  it('takes each setting the file gives a value it may have, and leaves out each that is its default', () => {
    expect(readSettingsFile(file({ 'test.size': 4, 'test.side': 'left' }), [size, side])).toEqual({ kept: { 'test.size': 4 }, notTaken: [], unknown: [] });
  });

  it('leaves every setting the file does not give at its default, as the file is all of the settings of the Mac it came from', () => {
    expect(readSettingsFile(file({}), [size, side])).toEqual({ kept: {}, notTaken: [], unknown: [] });
  });

  it('does not take a value a setting may not have, and names that setting, which is left at its default', () => {
    expect(readSettingsFile(file({ 'test.size': 7, 'test.side': 'right' }), [size, side])).toEqual({
      kept: { 'test.side': 'right' },
      notTaken: [size],
      unknown: [],
    });
  });

  it('keeps as they are the names no setting here has, such as an add-on’s that is off, and names them', () => {
    expect(readSettingsFile(file({ 'an-addon.thing': 'anything', 'test.size': 24 }), [size, side])).toEqual({
      kept: { 'an-addon.thing': 'anything', 'test.size': 24 },
      notTaken: [],
      unknown: ['an-addon.thing'],
    });
  });

  it('takes a name only as one of the file’s own, and never one every object answers to', () => {
    const named: Setting<string> = { ...side, name: 'toString' };
    expect(readSettingsFile(file({}), [named])).toEqual({ kept: {}, notTaken: [], unknown: [] });
  });
});

describe('the size of a file to import', () => {
  it('is up to a mebibyte, far more than a settings file ever is', () => {
    expect(settingsFileSizeRefused(0)).toBeNull();
    expect(settingsFileSizeRefused(1024 * 1024)).toBeNull();
  });

  it('is refused past that, for its size, so that a large file chosen by mistake is never read', () => {
    expect(settingsFileSizeRefused(1024 * 1024 + 1)).toBe('This file is too large to be a settings file, which is never more than a mebibyte.');
  });
});


describe('the time a settings file says its settings were changed', () => {
  const at = Date.parse('2026-12-23T10:02:00.000Z');

  it('is written, when it is given, as a time a person can read, beside the settings', () => {
    expect(JSON.parse(settingsFile({ 'test.size': 24 }, at))).toEqual({ openpresent: 'settings', version: 1, changed: '2026-12-23T10:02:00.000Z', settings: { 'test.size': 24 } });
  });

  it('is not written when it is not given, as by Export, so that the file is as it was', () => {
    expect(settingsFile({ 'test.size': 24 })).toBe('{\n  "openpresent": "settings",\n  "version": 1,\n  "settings": {\n    "test.size": 24\n  }\n}\n');
  });

  it('is read back as it was written', () => {
    expect(readSettingsFile(settingsFile({ 'test.size': 24 }, at), [size, side])).toEqual({ kept: { 'test.size': 24 }, notTaken: [], unknown: [], changed: at });
  });

  it('is not known for a file that says none, as one exported, which is read as ever', () => {
    const read = readSettingsFile(file({ 'test.size': 24 }), [size, side]);
    expect(read).toEqual({ kept: { 'test.size': 24 }, notTaken: [], unknown: [] });
    expect('changed' in read).toBe(false);
  });

  it('is not known for a file that says something that is no time, and the file is read all the same', () => {
    for (const changed of ['soon', '', 7, null, '2026-13-45T99:00:00Z', { at: 1 }]) {
      const read = readSettingsFile(file({ 'test.size': 24 }, { changed }), [size, side]);
      expect(read, String(changed)).toEqual({ kept: { 'test.size': 24 }, notTaken: [], unknown: [] });
      expect('changed' in read, String(changed)).toBe(false);
    }
  });
});
