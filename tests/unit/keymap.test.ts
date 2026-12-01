import { describe, expect, it } from 'vitest';
import { KEYMAP, actionFor, describeShortcut, keyFor, keysFor, withKey } from '../../src/keymap';
import type { KeyPress, Shortcut, ShortcutAction } from '../../src/keymap';

function press(key: string, modifiers: Partial<KeyPress> = {}): KeyPress {
  return { key, metaKey: false, shiftKey: false, ctrlKey: false, altKey: false, ...modifiers };
}

describe('the keymap', () => {
  it('picks tools with Pixelmator Pro’s keys', () => {
    expect(actionFor(press('v'), false)).toBe('tool.select');
    expect(actionFor(press('V'), false)).toBe('tool.select');
    expect(actionFor(press('t'), false)).toBe('tool.text');
    expect(actionFor(press('u'), false)).toBe('tool.shape');
    expect(actionFor(press('u'), true)).toBeNull();
    expect(actionFor(press('b'), false)).toBe('tool.pen');
    expect(actionFor(press('e'), false)).toBe('tool.eraser');
    expect(actionFor(press('h'), false)).toBe('tool.hand');
  });

  it('clears class ink with C, and not while typing', () => {
    expect(actionFor(press('c'), false)).toBe('ink.clear');
    expect(actionFor(press('c'), true)).toBeNull();
    // Cmd+C is the system's Copy and is left alone.
    expect(actionFor(press('c', { metaKey: true }), false)).toBeNull();
  });

  it('undoes with Cmd+Z and redoes with Shift+Cmd+Z', () => {
    expect(actionFor(press('z', { metaKey: true }), false)).toBe('edit.undo');
    expect(actionFor(press('Z', { metaKey: true, shiftKey: true }), false)).toBe('edit.redo');
    expect(actionFor(press('z'), false)).toBeNull();
  });

  it('selects everything on the page with Cmd+A, except while typing, when it selects the text', () => {
    expect(actionFor(press('a', { metaKey: true }), false)).toBe('selection.all');
    expect(actionFor(press('a', { metaKey: true }), true)).toBeNull();
    expect(actionFor(press('a'), false)).toBeNull();
  });

  it('deletes the selection with Delete or Backspace', () => {
    expect(actionFor(press('Delete'), false)).toBe('selection.delete');
    expect(actionFor(press('Backspace'), false)).toBe('selection.delete');
  });

  it('opens with Cmd+O, saves with Cmd+S and saves as with Shift+Cmd+S', () => {
    expect(actionFor(press('o', { metaKey: true }), false)).toBe('file.open');
    expect(actionFor(press('s', { metaKey: true }), false)).toBe('file.save');
    expect(actionFor(press('S', { metaKey: true, shiftKey: true }), false)).toBe('file.saveAs');
    expect(actionFor(press('s'), false)).toBeNull();
  });

  it('still saves and opens while a text box is being typed in', () => {
    expect(actionFor(press('s', { metaKey: true }), true)).toBe('file.save');
    expect(actionFor(press('s', { metaKey: true, shiftKey: true }), true)).toBe('file.saveAs');
    expect(actionFor(press('o', { metaKey: true }), true)).toBe('file.open');
  });

  it('while a text box is being typed in, keeps Esc and drops the other single keys', () => {
    expect(actionFor(press('Escape'), true)).toBe('escape');
    for (const key of ['v', 't', 'Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown']) {
      expect(actionFor(press(key), true), key).toBeNull();
    }
    // Undo and redo are left to the text box, which undoes typing.
    expect(actionFor(press('z', { metaKey: true }), true)).toBeNull();
    expect(actionFor(press('z', { metaKey: true, shiftKey: true }), true)).toBeNull();
  });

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

describe('shortcuts as shown to a person', () => {
  it('writes them the way macOS does', () => {
    expect(describeShortcut({ action: 'file.saveAs', key: 's', cmd: true, shift: true })).toBe('⇧⌘S');
    expect(describeShortcut({ action: 'file.save', key: 's', cmd: true })).toBe('⌘S');
    expect(describeShortcut({ action: 'tool.select', key: 'v' })).toBe('V');
    expect(describeShortcut({ action: 'page.next', key: 'ArrowRight' })).toBe('→');
    expect(describeShortcut({ action: 'page.next', key: 'PageDown' })).toBe('Page Down');
    expect(describeShortcut({ action: 'escape', key: 'Escape' })).toBe('Esc');
    expect(describeShortcut({ action: 'selection.delete', key: 'Backspace' })).toBe('Backspace');
  });

  it('gives the key for each tool, as set in the keymap', () => {
    expect(keyFor('tool.select')).toBe('V');
    expect(keyFor('tool.text')).toBe('T');
    expect(keyFor('tool.shape')).toBe('U');
    expect(keyFor('tool.pen')).toBe('B');
    expect(keyFor('tool.eraser')).toBe('E');
    expect(keyFor('tool.hand')).toBe('H');
  });

  it('lists every key for an action that has more than one', () => {
    expect(keysFor('page.next')).toEqual(['→', 'Page Down']);
    expect(keysFor('selection.delete')).toEqual(['Delete', 'Backspace']);
    expect(keyFor('page.previous')).toBe('←');
  });

  it('follows the keymap, so changing a key there changes what is shown', () => {
    const remapped: Shortcut[] = [{ action: 'tool.pen', key: 'p' }];
    expect(keyFor('tool.pen', remapped)).toBe('P');
    expect(withKey('Pen', 'tool.pen', remapped)).toBe('Pen (P)');
    expect(withKey('Eraser', 'tool.eraser', remapped)).toBe('Eraser');
    expect(keyFor('tool.eraser', remapped)).toBe('');
  });

  it('has a key for every action there is', () => {
    const actions: Record<ShortcutAction, true> = {
      'file.open': true,
      'file.save': true,
      'file.saveAs': true,
      'tool.select': true,
      'tool.text': true,
      'tool.shape': true,
      'tool.pen': true,
      'tool.eraser': true,
      'tool.hand': true,
      'ink.clear': true,
      escape: true,
      'selection.all': true,
      'selection.delete': true,
      'edit.undo': true,
      'edit.redo': true,
      'page.previous': true,
      'page.next': true,
    };
    for (const action of Object.keys(actions) as ShortcutAction[]) {
      expect(keyFor(action), action).not.toBe('');
    }
    // And nothing in the keymap points at an action that does not exist.
    for (const shortcut of KEYMAP) expect(Object.keys(actions)).toContain(shortcut.action);
  });

  it('keeps single keys clear of each other and of the letters Cmd uses', () => {
    const singles = KEYMAP.filter((shortcut) => !shortcut.cmd).map((shortcut) => shortcut.key.toLowerCase());
    expect(new Set(singles).size).toBe(singles.length);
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

  it('lets a shortcut say for itself whether it works while typing', () => {
    const stated = [
      { action: 'escape', key: 'Escape', whileTyping: true },
      { action: 'edit.undo', key: 'z', cmd: true, whileTyping: false },
    ] satisfies Shortcut[];
    expect(actionFor(press('Escape'), true, stated)).toBe('escape');
    expect(actionFor(press('z', { metaKey: true }), true, stated)).toBeNull();
    expect(actionFor(press('z', { metaKey: true }), false, stated)).toBe('edit.undo');
  });
});
