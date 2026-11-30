import { describe, expect, it } from 'vitest';
import { KEYMAP, actionFor } from '../../src/keymap';
import type { KeyPress, Shortcut } from '../../src/keymap';

function press(key: string, modifiers: Partial<KeyPress> = {}): KeyPress {
  return { key, metaKey: false, shiftKey: false, ctrlKey: false, altKey: false, ...modifiers };
}

describe('the keymap', () => {
  it('turns pages with the arrow keys and Page Up and Page Down', () => {
    expect(actionFor(press('ArrowLeft'), false)).toBe('page.previous');
    expect(actionFor(press('PageUp'), false)).toBe('page.previous');
    expect(actionFor(press('ArrowRight'), false)).toBe('page.next');
    expect(actionFor(press('PageDown'), false)).toBe('page.next');
  });

  it('ignores keys that are not bound', () => {
    expect(actionFor(press('ArrowUp'), false)).toBeNull();
    expect(actionFor(press('q'), false)).toBeNull();
  });

  it('never binds Cmd+Q or Cmd+W, which belong to macOS and Chrome', () => {
    const taken = KEYMAP.filter((shortcut) => shortcut.cmd && ['q', 'w'].includes(shortcut.key.toLowerCase()));
    expect(taken).toEqual([]);
  });

  it('never binds the same keys to two actions', () => {
    const seen = new Set<string>();
    for (const shortcut of KEYMAP) {
      const keys = `${shortcut.cmd ? 'cmd+' : ''}${shortcut.shift ? 'shift+' : ''}${shortcut.key.toLowerCase()}`;
      expect(seen.has(keys), `${keys} is bound twice`).toBe(false);
      seen.add(keys);
    }
  });
});

describe('actionFor', () => {
  // A stand-in keymap, so these rules are tested before the real one has such shortcuts.
  const keymap = [
    { action: 'page.next', key: 'v' },
    { action: 'page.previous', key: 'z', cmd: true },
    { action: 'page.next', key: 'z', cmd: true, shift: true },
  ] satisfies Shortcut[];

  it('matches a letter in either case', () => {
    expect(actionFor(press('v'), false, keymap)).toBe('page.next');
    expect(actionFor(press('V'), false, keymap)).toBe('page.next');
  });

  it('tells Cmd+Z from Shift+Cmd+Z', () => {
    expect(actionFor(press('z', { metaKey: true }), false, keymap)).toBe('page.previous');
    expect(actionFor(press('Z', { metaKey: true, shiftKey: true }), false, keymap)).toBe('page.next');
  });

  it('does not fire a single-key shortcut when a modifier is held', () => {
    expect(actionFor(press('v', { metaKey: true }), false, keymap)).toBeNull();
    expect(actionFor(press('v', { shiftKey: true }), false, keymap)).toBeNull();
    expect(actionFor(press('v', { ctrlKey: true }), false, keymap)).toBeNull();
    expect(actionFor(press('v', { altKey: true }), false, keymap)).toBeNull();
  });

  it('does not fire a Command shortcut without Command', () => {
    expect(actionFor(press('z'), false, keymap)).toBeNull();
  });

  it('turns single-key shortcuts off while typing, and keeps Command ones on', () => {
    expect(actionFor(press('v'), true, keymap)).toBeNull();
    expect(actionFor(press('z', { metaKey: true }), true, keymap)).toBe('page.previous');
    expect(actionFor(press('ArrowRight'), true)).toBeNull();
  });
});
