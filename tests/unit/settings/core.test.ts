import { describe, expect, it } from 'vitest';
import { DEFAULT_TEXT_BOX_SHARE, TEXT_BOX_SHARES } from '../../../src/model';
import { settingsRefused } from '../../../src/settings';
import { CORE_SETTINGS, NEW_TEXT_BOX_WIDTH } from '../../../src/settings/core';

describe('the app’s own settings', () => {
  it('can be used, each with a name of its own and a default among its choices', () => {
    expect(settingsRefused(CORE_SETTINGS)).toBeNull();
  });

  it('have no name an add-on could have, as an add-on’s begin with its own', () => {
    for (const setting of CORE_SETTINGS) expect(setting.name).toMatch(/^text\./);
  });

  it('give a new text box the shares of its page the model has, and half to begin with, as it is given today', () => {
    expect(NEW_TEXT_BOX_WIDTH.name).toBe('text.newBoxWidth');
    expect(NEW_TEXT_BOX_WIDTH.choices).toEqual(TEXT_BOX_SHARES.map(({ value, name }) => ({ value, label: name })));
    expect(NEW_TEXT_BOX_WIDTH.default).toBe(DEFAULT_TEXT_BOX_SHARE);
  });
});
