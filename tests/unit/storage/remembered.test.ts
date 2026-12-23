import { describe, expect, it } from 'vitest';
import { DEFAULT_INK_STYLES } from '../../../src/model';
import { BOTH_PANELS } from '../../../src/panels';
import { withSetting } from '../../../src/settings';
import { ERASER_SIZE, NEW_TEXT_BOX_WIDTH } from '../../../src/settings/core';
import {
  inkStylesAsLeft,
  panelsAsLeft,
  rememberInkStyles,
  rememberPanels,
  rememberRevealer,
  changeSettings,
  rememberSettings,
  rememberSettingsChangedAt,
  rememberSettingsPlace,
  revealerWasOn,
  settingsChangedAt,
  settingsPlaceAsLeft,
  settingsPlaceChangedBy,
  settingsChangedBy,
  settingsAsLeft,
  settingsHeld,
  settingsUnkept,
} from '../../../src/storage/remembered';
import type { KeptOnThisMac } from '../../../src/storage/remembered';
import type { Matched } from '../../../src/settings/place';

/** A stand-in for the browser's local storage, which shows what is in it. */
function storage(held: Record<string, string> = {}): KeptOnThisMac & { held: Record<string, string> } {
  return {
    held,
    getItem: (key) => held[key] ?? null,
    setItem: (key, value) => {
      held[key] = value;
    },
    removeItem: (key) => {
      delete held[key];
    },
  };
}

/** What the browser does when a page may not use its storage at all: even reaching for it throws. */
const refused = (): KeptOnThisMac => {
  throw new Error('The operation is insecure.');
};

describe('whether the revealer is on, as remembered on this Mac', () => {
  it('is off when nothing has been remembered', () => {
    expect(revealerWasOn(() => storage())).toBe(false);
  });

  it('is on once it has been turned on, and off again once it has been turned off', () => {
    const kept = storage();
    rememberRevealer(true, () => kept);
    expect(revealerWasOn(() => kept)).toBe(true);
    expect(kept.held).toEqual({ 'openpresent.revealer': 'on' });

    rememberRevealer(false, () => kept);
    expect(revealerWasOn(() => kept)).toBe(false);
    // Off leaves nothing behind.
    expect(kept.held).toEqual({});
  });

  it('leaves whatever else is kept there alone', () => {
    const kept = storage({ 'openpresent.window': 'w1' });
    rememberRevealer(true, () => kept);
    rememberRevealer(false, () => kept);
    expect(kept.held).toEqual({ 'openpresent.window': 'w1' });
  });

  it('is off for anything remembered that is not what this app writes', () => {
    for (const value of ['', 'ON', 'true', '1', 'off', '{"on":true}', ' on']) {
      expect(revealerWasOn(() => storage({ 'openpresent.revealer': value })), JSON.stringify(value)).toBe(false);
    }
  });

  it('is off, and says nothing, when the browser will not let its storage be used', () => {
    expect(revealerWasOn(refused)).toBe(false);
    expect(() => rememberRevealer(true, refused)).not.toThrow();
    expect(() => rememberRevealer(false, refused)).not.toThrow();
  });

  it('is off, and says nothing, when the storage is there and reading or writing it fails', () => {
    const broken: KeptOnThisMac = {
      getItem: () => {
        throw new Error('The storage could not be read.');
      },
      setItem: () => {
        throw new Error('The quota has been exceeded.');
      },
      removeItem: () => {
        throw new Error('The storage could not be written.');
      },
    };
    expect(revealerWasOn(() => broken)).toBe(false);
    expect(() => rememberRevealer(true, () => broken)).not.toThrow();
    expect(() => rememberRevealer(false, () => broken)).not.toThrow();
  });
});

describe('what the pen and the highlighter draw with, as remembered on this Mac', () => {
  it('is what each starts with when nothing has been remembered', () => {
    expect(inkStylesAsLeft(() => storage())).toEqual(DEFAULT_INK_STYLES);
  });

  it('is what was remembered, each holder with its own, and the highlighter’s apart from the pen’s', () => {
    const kept = storage();
    const styles = {
      pen: { ...DEFAULT_INK_STYLES.pen, 'epson-2': { color: '#c0392b', width: 6 } },
      highlighter: { ...DEFAULT_INK_STYLES.highlighter, hand: { color: '#ff6fb580', width: 28 } },
    };
    rememberInkStyles(styles, () => kept);
    expect(inkStylesAsLeft(() => kept)).toEqual(styles);
    expect(Object.keys(kept.held).sort()).toEqual(['openpresent.highlighters', 'openpresent.pens']);
    // The pen's are kept where they always were, as they always were.
    expect(JSON.parse(kept.held['openpresent.pens']!)).toEqual(styles.pen);
  });

  it('starts as new for a holder whose kept style is not one the tool has, as an older version might have left, and keeps the rest', () => {
    const kept = storage({
      'openpresent.pens': JSON.stringify({
        hand: { color: '#6b3fa0', width: 3 },
        'epson-1': { color: '#c0392b', width: 2 },
        'epson-2': { color: '#C0392B', width: 3 },
        'epson-3': { color: '#1e7b34', width: 14 },
        // The highlighter was a colour of the pen once. It is not now.
        'epson-4': { color: '#ffd60a80', width: 14 },
      }),
      'openpresent.highlighters': JSON.stringify({ hand: { color: '#1e7b34', width: 14 }, 'epson-1': { color: '#5fd35f80', width: 14 } }),
    });
    expect(inkStylesAsLeft(() => kept)).toEqual({
      pen: { ...DEFAULT_INK_STYLES.pen, 'epson-3': { color: '#1e7b34', width: 14 } },
      highlighter: { ...DEFAULT_INK_STYLES.highlighter, 'epson-1': { color: '#5fd35f80', width: 14 } },
    });
  });

  it('starts as new for a holder whose kept style cannot be read, and keeps the rest', () => {
    const kept = storage({
      'openpresent.pens': JSON.stringify({ hand: { color: '#0b6e8f', width: 1.5 }, 'epson-1': { color: 7, width: 3 }, 'epson-2': { color: '#000', width: -1 } }),
    });
    expect(inkStylesAsLeft(() => kept).pen).toEqual({ hand: { color: '#0b6e8f', width: 1.5 } });
    for (const key of ['openpresent.pens', 'openpresent.highlighters']) {
      expect(inkStylesAsLeft(() => storage({ [key]: 'not json' }))).toEqual(DEFAULT_INK_STYLES);
      expect(inkStylesAsLeft(() => storage({ [key]: 'null' }))).toEqual(DEFAULT_INK_STYLES);
    }
  });

  it('does without the browser’s storage where a page may not use it', () => {
    expect(inkStylesAsLeft(refused)).toEqual(DEFAULT_INK_STYLES);
    expect(() => rememberInkStyles(DEFAULT_INK_STYLES, refused)).not.toThrow();
  });
});

describe('which side panels show, as remembered on this Mac', () => {
  it('is both when nothing has been remembered', () => {
    expect(panelsAsLeft(() => storage())).toEqual(BOTH_PANELS);
  });

  it('is what was remembered, each side by itself', () => {
    const kept = storage();
    rememberPanels({ left: false, right: true }, () => kept);
    expect(panelsAsLeft(() => kept)).toEqual({ left: false, right: true });
    expect(kept.held).toEqual({ 'openpresent.panels': '["left"]' });

    rememberPanels({ left: false, right: false }, () => kept);
    expect(panelsAsLeft(() => kept)).toEqual({ left: false, right: false });

    rememberPanels({ left: true, right: false }, () => kept);
    expect(panelsAsLeft(() => kept)).toEqual({ left: true, right: false });
  });

  it('leaves nothing behind once both show again, and leaves whatever else is kept there alone', () => {
    const kept = storage({ 'openpresent.revealer': 'on' });
    rememberPanels({ left: false, right: false }, () => kept);
    rememberPanels(BOTH_PANELS, () => kept);
    expect(kept.held).toEqual({ 'openpresent.revealer': 'on' });
  });

  it('shows a panel unless what was remembered says plainly that it is hidden', () => {
    for (const value of ['', 'not json', 'null', '"left"', '{"left":false}', '[7, "LEFT", "middle"]']) {
      expect(panelsAsLeft(() => storage({ 'openpresent.panels': value })), value).toEqual(BOTH_PANELS);
    }
    expect(panelsAsLeft(() => storage({ 'openpresent.panels': '["right", 7, "right"]' }))).toEqual({ left: true, right: false });
  });

  it('does without the browser’s storage where a page may not use it', () => {
    expect(panelsAsLeft(refused)).toEqual(BOTH_PANELS);
    expect(() => rememberPanels({ left: false, right: false }, refused)).not.toThrow();
    expect(() => rememberPanels(BOTH_PANELS, refused)).not.toThrow();
  });
});

describe('the settings, as kept on this Mac', () => {
  it('are none when nothing has been kept', () => {
    expect(settingsAsLeft(() => storage())).toEqual({});
  });

  it('are what was kept, as it was, names and values nobody defines now among them, and whatever else is kept there is left alone', () => {
    const kept = storage({ 'openpresent.revealer': 'on' });
    const settings = { 'text.newBoxWidth': 0.75, 'an-addon.thing': 'kept for when it is on', 'from.a.newer.version': [1, 2] };
    rememberSettings(settings, () => kept);
    expect(settingsAsLeft(() => kept)).toEqual(settings);
    expect(Object.keys(kept.held).sort()).toEqual(['openpresent.revealer', 'openpresent.settings']);
  });

  it('leave nothing behind once none is kept', () => {
    const kept = storage({ 'openpresent.revealer': 'on' });
    rememberSettings({ 'text.newBoxWidth': 0.75 }, () => kept);
    rememberSettings({}, () => kept);
    expect(kept.held).toEqual({ 'openpresent.revealer': 'on' });
  });

  it('are none when what was kept cannot be read as settings, so that a damaged store never stops the app opening', () => {
    for (const held of ['', 'not json', 'null', '7', '"text"', '[0.75]', '{"text.newBoxWidth":']) {
      expect(settingsAsLeft(() => storage({ 'openpresent.settings': held })), held).toEqual({});
    }
  });

  it('take the eraser’s size from where it was kept before it was a setting, by the setting’s rule, while they hold none of their own', () => {
    expect(settingsAsLeft(() => storage({ 'openpresent.eraser': '24' }))).toEqual({ 'eraser.size': 24 });
    expect(settingsAsLeft(() => storage({ 'openpresent.eraser': '4', 'openpresent.settings': '{"text.newBoxWidth":1}' }))).toEqual({
      'text.newBoxWidth': 1,
      'eraser.size': 4,
    });
    // A size kept since, Medium among them, which is kept as none, is the setting's own.
    expect(settingsAsLeft(() => storage({ 'openpresent.eraser': '24', 'openpresent.settings': '{"eraser.size":4}' }))).toEqual({ 'eraser.size': 4 });
  });

  it('take nothing from where the eraser’s size was kept before for Medium, which is its default, or for what is no size it has', () => {
    for (const held of ['10', '7', '"24"', 'big', 'null', '']) {
      expect(settingsAsLeft(() => storage({ 'openpresent.eraser': held })), held).toEqual({});
      expect(settingsAsLeft(() => storage({ 'openpresent.eraser': held, 'openpresent.settings': '{"text.newBoxWidth":1}' })), held).toEqual({
        'text.newBoxWidth': 1,
      });
    }
  });

  it('keep nothing for the eraser at Medium once a Mac whose size was kept the old way keeps its settings', () => {
    const kept = storage({ 'openpresent.eraser': '10' });
    rememberSettings({ ...settingsAsLeft(() => kept), 'text.newBoxWidth': 1 }, () => kept);
    expect(kept.held).toEqual({ 'openpresent.settings': '{"text.newBoxWidth":1}' });
  });

  it('take away the eraser’s size kept before it was a setting once they are kept, so that it is not read again over one put back to its default', () => {
    const kept = storage({ 'openpresent.eraser': '24' });
    rememberSettings({ 'eraser.size': 24 }, () => kept);
    rememberSettings({}, () => kept);
    expect(kept.held).toEqual({});
    expect(settingsAsLeft(() => kept)).toEqual({});
  });

  it('do without the browser’s storage where a page may not use it', () => {
    expect(settingsAsLeft(refused)).toEqual({});
    expect(() => rememberSettings({ 'text.newBoxWidth': 0.75 }, refused)).not.toThrow();
    expect(() => rememberSettings({}, refused)).not.toThrow();
  });
});

describe('a setting changed in one window', () => {
  it('is made to what is kept on this Mac now, so that two windows open at once keep each other’s changes', () => {
    const kept = storage();
    // Each window read what was kept when it opened, before either changed anything.
    const first = settingsAsLeft(() => kept);
    const second = settingsAsLeft(() => kept);
    const large = changeSettings((settings) => withSetting(settings, ERASER_SIZE, 24)!, { kept: first, unkept: new Set() }, () => kept);
    expect(large).toEqual({ kept: { 'eraser.size': 24 }, unkept: new Set() });
    const wide = changeSettings((settings) => withSetting(settings, NEW_TEXT_BOX_WIDTH, 1)!, { kept: second, unkept: new Set() }, () => kept);
    expect(wide).toEqual({ kept: { 'eraser.size': 24, 'text.newBoxWidth': 1 }, unkept: new Set() });
    expect(settingsAsLeft(() => kept)).toEqual({ 'eraser.size': 24, 'text.newBoxWidth': 1 });
  });

  it('takes away from what is kept only the setting put back, and leaves another window’s', () => {
    const kept = storage({ 'openpresent.settings': '{"eraser.size":24,"text.newBoxWidth":1}' });
    const back = changeSettings((settings) => withSetting(settings, ERASER_SIZE, 10)!, { kept: { 'eraser.size': 24 }, unkept: new Set() }, () => kept);
    expect(back).toEqual({ kept: { 'text.newBoxWidth': 1 }, unkept: new Set() });
  });

  it('is made to what the window has, and said not to be kept, where the browser’s storage cannot be used', () => {
    expect(changeSettings((settings) => withSetting(settings, ERASER_SIZE, 24)!, { kept: { 'text.newBoxWidth': 1 }, unkept: new Set() }, refused)).toEqual({
      kept: { 'text.newBoxWidth': 1, 'eraser.size': 24 },
      unkept: new Set(['text.newBoxWidth', 'eraser.size']),
    });
  });

  it('put back to its default where the browser’s storage cannot be used is no longer said not to be kept, as a window opened now would have the same', () => {
    const large = changeSettings((settings) => withSetting(settings, ERASER_SIZE, 24)!, { kept: {}, unkept: new Set() }, refused);
    expect(changeSettings((settings) => withSetting(settings, ERASER_SIZE, 10)!, large, refused)).toEqual({ kept: {}, unkept: new Set() });
  });

  it('is said not to be kept when the browser’s storage will not take it, as when it is full', () => {
    const full: KeptOnThisMac = {
      ...storage({ 'openpresent.settings': '{"text.newBoxWidth":1}' }),
      setItem: () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      },
    };
    expect(changeSettings((settings) => withSetting(settings, ERASER_SIZE, 24)!, { kept: {}, unkept: new Set() }, () => full)).toEqual({
      kept: { 'text.newBoxWidth': 1, 'eraser.size': 24 },
      unkept: new Set(['eraser.size']),
    });
  });

  it('is made, when what the window has could not be kept, to what is kept with what the window has laid over it, so that a change does not lose the one before it', () => {
    const held = storage({ 'openpresent.settings': '{"text.newBoxWidth":0.25}' });
    const full: KeptOnThisMac = {
      ...held,
      setItem: () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      },
    };
    const large = changeSettings((settings) => withSetting(settings, ERASER_SIZE, 24)!, { kept: { 'text.newBoxWidth': 0.25 }, unkept: new Set() }, () => full);
    const wide = changeSettings((settings) => withSetting(settings, NEW_TEXT_BOX_WIDTH, 1)!, large, () => full);
    expect(wide).toEqual({ kept: { 'text.newBoxWidth': 1, 'eraser.size': 24 }, unkept: new Set(['eraser.size', 'text.newBoxWidth']) });
    // Once the storage has room, the next change keeps all that the window held.
    const small = changeSettings((settings) => withSetting(settings, ERASER_SIZE, 4)!, wide, () => held);
    expect(small).toEqual({ kept: { 'text.newBoxWidth': 1, 'eraser.size': 4 }, unkept: new Set() });
    expect(settingsAsLeft(() => held)).toEqual({ 'text.newBoxWidth': 1, 'eraser.size': 4 });
  });

  it('put back to its default, when it could not be kept, is held so, over a value for it kept on this Mac', () => {
    const full: KeptOnThisMac = {
      ...storage({ 'openpresent.settings': '{"eraser.size":24}' }),
      setItem: () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      },
      removeItem: () => {
        throw new DOMException('The storage may not be used.', 'SecurityError');
      },
    };
    const back = changeSettings((settings) => withSetting(settings, ERASER_SIZE, 10)!, { kept: { 'eraser.size': 24 }, unkept: new Set() }, () => full);
    expect(back).toEqual({ kept: {}, unkept: new Set(['eraser.size']) });
    const wide = changeSettings((settings) => withSetting(settings, NEW_TEXT_BOX_WIDTH, 1)!, back, () => full);
    expect(wide).toEqual({ kept: { 'text.newBoxWidth': 1 }, unkept: new Set(['eraser.size', 'text.newBoxWidth']) });
  });
});

describe('what a window holds that this Mac’s storage did not take, when another window changes the settings', () => {
  it('is held over what the other window kept, which the window takes for every other setting', () => {
    expect(settingsHeld({ 'text.newBoxWidth': 0.25, 'eraser.size': 4 }, { kept: { 'eraser.size': 24 }, unkept: new Set(['eraser.size']) })).toEqual({
      kept: { 'text.newBoxWidth': 0.25, 'eraser.size': 24 },
      unkept: new Set(['eraser.size']),
    });
  });

  it('is held at its default, where it was put back to it, over a value the other window kept', () => {
    expect(settingsHeld({ 'eraser.size': 4 }, { kept: {}, unkept: new Set(['eraser.size']) })).toEqual({ kept: {}, unkept: new Set(['eraser.size']) });
  });

  it('is no longer the window’s alone once the other window kept the same', () => {
    expect(settingsHeld({ 'eraser.size': 24 }, { kept: { 'eraser.size': 24 }, unkept: new Set(['eraser.size']) })).toEqual({
      kept: { 'eraser.size': 24 },
      unkept: new Set(),
    });
  });
});

describe('the settings a file read in made this window’s', () => {
  it('are held as this window’s alone where they differ from what this Mac keeps', () => {
    expect(settingsUnkept({ 'eraser.size': 24, 'text.newBoxWidth': 1 }, { 'eraser.size': 24, 'addon.other': 'x' })).toEqual(
      new Set(['text.newBoxWidth', 'addon.other']),
    );
  });
});

describe('the settings kept whole', () => {
  it('say whether the browser’s storage took them', () => {
    expect(rememberSettings({ 'eraser.size': 24 }, () => storage())).toBe(true);
    expect(rememberSettings({ 'eraser.size': 24 }, refused)).toBe(false);
  });
});

describe('when the settings were last changed, as kept on this Mac', () => {
  it('is not known while nothing says, as on a Mac whose settings were kept before the time was', () => {
    expect(settingsChangedAt(() => storage())).toBeNull();
    expect(settingsChangedAt(() => storage({ 'openpresent.settings': '{"eraser.size":24}' }))).toBeNull();
  });

  it('is the time kept, in milliseconds since 1970, beside the settings and apart from them', () => {
    const kept = storage({ 'openpresent.settings': '{"eraser.size":24}' });
    expect(rememberSettingsChangedAt(Date.parse('2026-12-23T10:02:00Z'), () => kept)).toBe(true);
    expect(settingsChangedAt(() => kept)).toBe(Date.parse('2026-12-23T10:02:00Z'));
    expect(kept.held).toEqual({ 'openpresent.settings': '{"eraser.size":24}', 'openpresent.settingsChanged': '1798020120000' });
  });

  it('is not known when what is kept is not a time, so that a damaged store never makes a set of settings seem newer than it is', () => {
    for (const held of ['', 'soon', '-5', '1.5e400', 'null', '{}', 'NaN']) {
      expect(settingsChangedAt(() => storage({ 'openpresent.settingsChanged': held })), held).toBeNull();
    }
  });

  it('is not known, and not kept, where the browser’s storage cannot be used', () => {
    expect(settingsChangedAt(refused)).toBeNull();
    expect(rememberSettingsChangedAt(1, refused)).toBe(false);
  });

  it('is kept as not known, with nothing left of the time before, for settings taken from a place that did not know', () => {
    const kept = storage({ 'openpresent.settingsChanged': '5' });
    expect(rememberSettingsChangedAt(null, () => kept)).toBe(true);
    expect(kept.held).toEqual({});
  });
});

describe('a second place the settings are kept in, as remembered on this Mac', () => {
  const base = { where: 'file-1', revision: 'r1', kept: { 'eraser.size': 24 } };
  const matched: Matched = { kind: 'matched', way: 'gave', why: 'later', changed: 5, base, note: null, notTaken: [] };

  it('is not used until it is turned on, and is not once it is turned off, which leaves nothing behind', () => {
    const kept = storage({ 'openpresent.revealer': 'on' });
    expect(settingsPlaceAsLeft(() => kept)).toBeNull();
    expect(rememberSettingsPlace({ base: null, last: null }, () => kept)).toBe(true);
    expect(settingsPlaceAsLeft(() => kept)).toEqual({ base: null, last: null });
    expect(rememberSettingsPlace(null, () => kept)).toBe(true);
    expect(kept.held).toEqual({ 'openpresent.revealer': 'on' });
  });

  it('says what was last matched, and how the last matching went, and when', () => {
    const kept = storage();
    rememberSettingsPlace({ base, last: { at: 7, matched } }, () => kept);
    expect(settingsPlaceAsLeft(() => kept)).toEqual({ base, last: { at: 7, matched } });
  });

  it('is on, knowing nothing of what was matched or how it went, when what is kept of those cannot be read', () => {
    for (const held of ['{}', '{"base":7,"last":{"at":"x"}}', '{"where":"f","last":{"at":1,"matched":{}}}', '{"last":{"at":1,"matched":"no"}}', '{"last":{"at":1,"matched":{"kind":"matched"}}}']) {
      expect(settingsPlaceAsLeft(() => storage({ 'openpresent.settingsPlace': held })), held).toMatchObject({ last: null });
    }
    expect(settingsPlaceAsLeft(() => storage({ 'openpresent.settingsPlace': JSON.stringify({ base }) }))).toEqual({ base, last: null });
    expect(settingsPlaceAsLeft(() => storage({ 'openpresent.settingsPlace': '{"base":{"where":"f"}}' }))).toEqual({ base: null, last: null });
  });

  it('is not used when what is kept for it is not what is kept for one', () => {
    for (const held of ['', 'on', '[]', 'null', '7']) {
      expect(settingsPlaceAsLeft(() => storage({ 'openpresent.settingsPlace': held })), held).toBeNull();
    }
  });

  it('is not used where the browser’s storage cannot be used, and turning it on says it was not kept', () => {
    expect(settingsPlaceAsLeft(refused)).toBeNull();
    expect(rememberSettingsPlace({ base: null, last: null }, refused)).toBe(false);
  });

  it('is changed, for another window, by a change to where it is kept or the storage cleared', () => {
    expect(settingsPlaceChangedBy('openpresent.settingsPlace')).toBe(true);
    expect(settingsPlaceChangedBy(null)).toBe(true);
    expect(settingsPlaceChangedBy('openpresent.settings')).toBe(false);
  });
});

describe('a change to the browser’s storage that another window made', () => {
  it('is a change to the settings when it is to where they are kept, or clears the storage', () => {
    expect(settingsChangedBy('openpresent.settings')).toBe(true);
    expect(settingsChangedBy('openpresent.settingsChanged')).toBe(true);
    expect(settingsChangedBy(null)).toBe(true);
  });

  it('is a change to the settings when it takes away the eraser’s size kept before it was a setting, as when that size is put back to its default and nothing else is kept', () => {
    expect(settingsChangedBy('openpresent.eraser')).toBe(true);
  });

  it('is not one when it is to anything else kept there', () => {
    for (const key of ['openpresent.revealer', 'openpresent.pens', 'openpresent.settings.other', '']) {
      expect(settingsChangedBy(key), key).toBe(false);
    }
  });
});

