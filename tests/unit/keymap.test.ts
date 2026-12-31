import { describe, expect, it } from 'vitest';
import { KEYMAP, actionFor, isKeptFromBrowser, clipboardActionFor, describeShortcut, isClipboardAction, isHeldAction, keyFor, keysFor, withKey } from '../../src/keymap';
import type { KeyContext, KeyPress, Shortcut, ShortcutAction } from '../../src/keymap';

/** The places on a US keyboard of the signs that have shortcuts. Plus is typed on the key that types =. */
const SIGNS: Record<string, string> = { '+': 'Equal', '=': 'Equal', '-': 'Minus' };

/** The name of the place on the keyboard that types a letter, a digit or one of those signs, as a browser gives it: `KeyR`. Any other key's is its own name. */
const codeOf = (key: string): string => (/^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^[0-9]$/.test(key) ? `Digit${key}` : (SIGNS[key] ?? key));

/** A key going down for the first time, with these modifiers held. */
function press(key: string, modifiers: Partial<KeyPress> = {}): KeyPress {
  return { key, code: codeOf(key), metaKey: false, shiftKey: false, ctrlKey: false, altKey: false, repeat: false, ...modifiers };
}

/** The same key again, because it is held down. */
const held = (key: string, modifiers: Partial<KeyPress> = {}): KeyPress => press(key, { ...modifiers, repeat: true });

/** Preparing, with nothing selected and nothing being typed. */
const PREP: KeyContext = { typing: false, editing: false, inField: false, teaching: false, selected: false, overPage: false, onControl: false };
/** Preparing, with something selected. */
const SELECTED: KeyContext = { ...PREP, selected: true };
/** Typing in a text box, which is selected as it is typed in. */
const TYPING: KeyContext = { ...SELECTED, typing: true, editing: true };
/** Typing in a field of a panel, with no text box open. */
const IN_FIELD: KeyContext = { ...PREP, typing: true, inField: true };
const TEACH: KeyContext = { ...PREP, teaching: true };

/** The four arrow keys. */
const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] as const;

/** The keys that must not be bound twice in the same circumstances: the same keys, the same need for a selection, the same mode, and both a text box's or neither. */
const bindingOf = (shortcut: Shortcut): string =>
  `${shortcut.option ? 'option+' : ''}${shortcut.cmd ? 'cmd+' : ''}${shortcut.shift ? 'shift+' : ''}${shortcut.key.toLowerCase()}${shortcut.selected === undefined ? '' : ` selected:${shortcut.selected}`}${shortcut.teaching === undefined ? '' : ` teaching:${shortcut.teaching}`}${shortcut.inBox ? ' inBox' : ''}`;

describe('the keymap', () => {
  it('picks tools with Pixelmator Pro’s keys', () => {
    expect(actionFor(press('v'), PREP)).toBe('tool.select');
    expect(actionFor(press('V'), PREP)).toBe('tool.select');
    expect(actionFor(press('t'), PREP)).toBe('tool.text');
    expect(actionFor(press('u'), PREP)).toBe('tool.shape');
    expect(actionFor(press('u'), TYPING)).toBeNull();
    expect(actionFor(press('b'), PREP)).toBe('tool.pen');
    expect(actionFor(press('l'), PREP)).toBe('tool.highlighter');
    expect(actionFor(press('l'), TEACH)).toBe('tool.highlighter');
    expect(actionFor(press('l'), TYPING)).toBeNull();
    expect(actionFor(press('e'), PREP)).toBe('tool.eraser');
    expect(actionFor(press('h'), PREP)).toBe('tool.hand');
  });

  it('clears class ink with C, and not while typing', () => {
    expect(actionFor(press('c'), PREP)).toBe('ink.clear');
    expect(actionFor(press('c'), TYPING)).toBeNull();
    // Cmd+C is Copy, which is not acted on as a key press.
    expect(actionFor(press('c', { metaKey: true }), PREP)).toBeNull();
  });

  it('turns the revealer on and off with Option and R, while teaching only', () => {
    // On a Mac, Option makes the key type a registered-trademark sign. On Linux it types an r.
    for (const key of ['®', 'r']) {
      const optionR = press(key, { altKey: true, code: 'KeyR' });
      expect(actionFor(optionR, TEACH), key).toBe('revealer.toggle');
      expect(actionFor(optionR, PREP), key).toBeNull();
      expect(actionFor(optionR, SELECTED), key).toBeNull();
      expect(actionFor(optionR, { ...TEACH, typing: true }), key).toBeNull();
    }
    expect(actionFor(press('r'), TEACH)).toBeNull();
    expect(actionFor(press('r', { metaKey: true }), TEACH)).toBeNull();
    expect(keyFor('revealer.toggle')).toBe('⌥R');
  });

  it('hides or shows both side panels with the backslash key, while preparing only, and not while typing', () => {
    expect(actionFor(press('\\'), PREP)).toBe('panels.toggle');
    expect(actionFor(press('\\'), SELECTED)).toBe('panels.toggle');
    expect(actionFor(press('\\'), TYPING)).toBeNull();
    expect(actionFor(press('\\'), TEACH)).toBeNull();
    // With Command it is left alone: on many Macs that is a password manager's key.
    expect(actionFor(press('\\', { metaKey: true }), PREP)).toBeNull();
    expect(actionFor(press('|', { shiftKey: true, code: 'Backslash' }), PREP)).toBeNull();
    expect(keyFor('panels.toggle')).toBe('\\');
  });

  it('holds the page to be moved with Space, with Shift or without, while preparing and with the pointer over the page area', () => {
    const OVER: KeyContext = { ...PREP, overPage: true };
    expect(actionFor(press(' '), OVER)).toBe('page.hold');
    expect(actionFor(press(' ', { shiftKey: true }), OVER)).toBe('page.hold');
    expect(actionFor(press(' '), { ...OVER, selected: true })).toBe('page.hold');
    // Anywhere else Space is left alone, to scroll a panel or press a button.
    expect(actionFor(press(' '), PREP)).toBeNull();
    expect(actionFor(press(' '), { ...TEACH, overPage: true })).toBeNull();
    // While text is typed it is a space.
    expect(actionFor(press(' '), { ...OVER, typing: true })).toBeNull();
    // It is how a control that the keyboard was taken to is pressed, wherever the pointer rests.
    expect(actionFor(press(' '), { ...OVER, onControl: true })).toBeNull();
    for (const with_ of ['metaKey', 'ctrlKey', 'altKey'] as const) expect(actionFor(press(' ', { [with_]: true }), OVER), with_).toBeNull();
    // A key that was already down when the pointer came over the page is not taken late.
    expect(actionFor(held(' '), OVER)).toBeNull();
    expect(keysFor('page.hold')).toEqual(['Space', '⇧Space']);
  });

  it('says which actions last for as long as their key is held, which is that one alone', () => {
    expect([...new Set(KEYMAP.map((shortcut) => shortcut.action))].filter(isHeldAction)).toEqual(['page.hold']);
  });

  it('leaves a control that the keyboard was taken to its own keys only where they press it: every other single key still does its action there', () => {
    expect(actionFor(press('v'), { ...PREP, onControl: true })).toBe('tool.select');
  });

  it('leaves the keys for copy, cut and paste to the browser, which raises a clipboard event for each', () => {
    for (const context of [PREP, SELECTED, TYPING, TEACH]) {
      for (const key of ['c', 'x', 'v']) expect(actionFor(press(key, { metaKey: true }), context), key).toBeNull();
    }
    // They are in the keymap all the same, under the keys the browser gives them, so that they are listed with the rest.
    expect(KEYMAP.filter((shortcut) => isClipboardAction(shortcut.action)).map((shortcut) => [shortcut.action, describeShortcut(shortcut)])).toEqual([
      ['clipboard.copy', '⌘C'],
      ['clipboard.cut', '⌘X'],
      ['clipboard.paste', '⌘V'],
    ]);
  });

  it('copies and cuts what is selected when the browser says to, while preparing', () => {
    expect(clipboardActionFor('copy', SELECTED)).toBe('clipboard.copy');
    expect(clipboardActionFor('cut', SELECTED)).toBe('clipboard.cut');
    // With nothing selected there is nothing to copy, and the clipboard is left as it is.
    for (const context of [PREP, TEACH, { ...TEACH, selected: true }]) {
      expect(clipboardActionFor('copy', context)).toBeNull();
      expect(clipboardActionFor('cut', context)).toBeNull();
    }
  });

  it('pastes when the browser says to, while preparing, whatever is selected, and never while teaching', () => {
    expect(clipboardActionFor('paste', PREP)).toBe('clipboard.paste');
    expect(clipboardActionFor('paste', SELECTED)).toBe('clipboard.paste');
    expect(clipboardActionFor('paste', TEACH)).toBeNull();
  });

  it('leaves copy, cut and paste to a text box that is being typed in, for its words', () => {
    expect(clipboardActionFor('copy', TYPING)).toBeNull();
    expect(clipboardActionFor('cut', TYPING)).toBeNull();
    expect(clipboardActionFor('paste', TYPING)).toBeNull();
    expect(clipboardActionFor('paste', { ...PREP, typing: true })).toBeNull();
  });

  it('groups what is selected with Cmd+G and ungroups it with Shift+Cmd+G, while preparing, and not while typing', () => {
    expect(actionFor(press('g', { metaKey: true }), SELECTED)).toBe('selection.group');
    expect(actionFor(press('g', { metaKey: true, shiftKey: true }), SELECTED)).toBe('selection.ungroup');
    // Chrome gives the letter as a capital while Shift is held.
    expect(actionFor(press('G', { metaKey: true, shiftKey: true }), SELECTED)).toBe('selection.ungroup');
    for (const shiftKey of [false, true]) {
      expect(actionFor(press('g', { metaKey: true, shiftKey }), PREP)).toBeNull();
      expect(actionFor(press('g', { metaKey: true, shiftKey }), TYPING)).toBeNull();
      expect(actionFor(press('g', { metaKey: true, shiftKey }), { ...TEACH, selected: true })).toBeNull();
    }
    expect(actionFor(press('g'), SELECTED)).toBeNull();
  });

  it('duplicates what is selected with Cmd+D while preparing, and not while typing', () => {
    expect(actionFor(press('d', { metaKey: true }), SELECTED)).toBe('selection.duplicate');
    expect(actionFor(press('d', { metaKey: true }), PREP)).toBeNull();
    expect(actionFor(press('d', { metaKey: true }), TYPING)).toBeNull();
    expect(actionFor(press('d', { metaKey: true }), { ...TEACH, selected: true })).toBeNull();
    expect(actionFor(press('d'), SELECTED)).toBeNull();
  });

  it('undoes with Cmd+Z and redoes with Shift+Cmd+Z', () => {
    expect(actionFor(press('z', { metaKey: true }), PREP)).toBe('edit.undo');
    expect(actionFor(press('Z', { metaKey: true, shiftKey: true }), PREP)).toBe('edit.redo');
    expect(actionFor(press('z'), PREP)).toBeNull();
  });

  it('selects everything on the page with Cmd+A, except while typing, when it selects the text', () => {
    expect(actionFor(press('a', { metaKey: true }), PREP)).toBe('selection.all');
    expect(actionFor(press('a', { metaKey: true }), TYPING)).toBeNull();
    expect(actionFor(press('a'), PREP)).toBeNull();
  });

  it('deletes the selection with Delete or Backspace', () => {
    expect(actionFor(press('Delete'), PREP)).toBe('selection.delete');
    expect(actionFor(press('Backspace'), PREP)).toBe('selection.delete');
  });

  it('opens with Cmd+O, saves with Cmd+S and saves as with Shift+Cmd+S', () => {
    expect(actionFor(press('o', { metaKey: true }), PREP)).toBe('file.open');
    expect(actionFor(press('s', { metaKey: true }), PREP)).toBe('file.save');
    expect(actionFor(press('S', { metaKey: true, shiftKey: true }), PREP)).toBe('file.saveAs');
    expect(actionFor(press('s'), PREP)).toBeNull();
  });

  it('prints with Cmd+P, while preparing, while teaching and while a text box is being typed in, so that the key never reaches the browser’s own Print', () => {
    expect(actionFor(press('p', { metaKey: true }), PREP)).toBe('file.print');
    expect(actionFor(press('p', { metaKey: true }), TEACH)).toBe('file.print');
    expect(actionFor(press('p', { metaKey: true }), TYPING)).toBe('file.print');
    expect(actionFor(press('p'), PREP)).toBeNull();
    expect(keyFor('file.print')).toBe('⌘P');
  });

  it('keeps Cmd+P from the browser while a screen is open over the window, where the key does nothing, and keeps no other key', () => {
    expect(isKeptFromBrowser(press('p', { metaKey: true }))).toBe(true);
    expect(isKeptFromBrowser(press('P', { metaKey: true }))).toBe(true);
    for (const other of [press('p'), press('p', { metaKey: true, shiftKey: true }), press('p', { metaKey: true, altKey: true }), press('s', { metaKey: true }), press('o', { metaKey: true }), press('Escape')]) {
      expect(isKeptFromBrowser(other), JSON.stringify(other)).toBe(false);
    }
  });

  it('still saves and opens while a text box is being typed in', () => {
    expect(actionFor(press('s', { metaKey: true }), TYPING)).toBe('file.save');
    expect(actionFor(press('s', { metaKey: true, shiftKey: true }), TYPING)).toBe('file.saveAs');
    expect(actionFor(press('o', { metaKey: true }), TYPING)).toBe('file.open');
  });

  it('while a text box is being typed in, keeps Esc and drops the other single keys', () => {
    expect(actionFor(press('Escape'), TYPING)).toBe('escape');
    for (const key of ['v', 't', 'Backspace', 'Delete', 'PageUp', 'PageDown']) {
      expect(actionFor(press(key), TYPING), key).toBeNull();
    }
  });

  it('has Command with B, I and U for bold, italic and underline, and with a comma and a full stop for below and above the line, while a text box is open', () => {
    const MARKS = [['b', 'text.bold'], ['i', 'text.italic'], ['u', 'text.underline'], [',', 'text.subscript'], ['.', 'text.superscript']] as const;
    // In the box, or with nothing, as for the box's Undo. In a field the keys are the field's.
    for (const [key, action] of MARKS) {
      for (const context of [TYPING, { ...TYPING, selected: false }]) expect(actionFor(press(key, { metaKey: true }), context), key).toBe(action);
      expect(actionFor(press(key, { metaKey: true }), { ...TYPING, inField: true }), key).toBeNull();
      expect(actionFor(press(key, { metaKey: true }), IN_FIELD), key).toBeNull();
    }
    // With something selected and no box open, the first three are for the whole of the boxes selected. The other two are for letters.
    for (const [key, action] of MARKS) expect(actionFor(press(key, { metaKey: true }), SELECTED), key).toBe(key === ',' || key === '.' ? null : action);
    // With nothing selected, and while teaching, they do nothing. Without Command the letters are the tools' keys still.
    for (const [key] of MARKS) for (const context of [PREP, TEACH]) expect(actionFor(press(key, { metaKey: true }), context), key).toBeNull();
    expect(actionFor(press('b'), PREP)).toBe('tool.pen');
    expect(actionFor(press('u'), PREP)).toBe('tool.shape');
  });

  it('while a text box is open, makes Undo and Redo the box’s own, wherever the keyboard is but in a field', () => {
    // In the box, or with nothing: a click on a bar leaves the keyboard with nothing, and the box open.
    for (const context of [TYPING, { ...TYPING, selected: false }]) {
      expect(actionFor(press('z', { metaKey: true }), context)).toBe('text.undo');
      expect(actionFor(press('Z', { metaKey: true, shiftKey: true }), context)).toBe('text.redo');
    }
    // In a field, they are the field's, for what was typed in it. They are left to the browser, box or no box.
    for (const context of [{ ...TYPING, inField: true }, IN_FIELD]) {
      expect(actionFor(press('z', { metaKey: true }), context)).toBeNull();
      expect(actionFor(press('z', { metaKey: true, shiftKey: true }), context)).toBeNull();
    }
    // With no box open they are the lesson's, and never both at once.
    for (const context of [PREP, SELECTED, TEACH]) {
      expect(actionFor(press('z', { metaKey: true }), context)).toBe('edit.undo');
      expect(actionFor(press('z', { metaKey: true, shiftKey: true }), context)).toBe('edit.redo');
    }
    // Never with Control or Option, and held down they are one press.
    expect(actionFor(press('z', { metaKey: true, ctrlKey: true }), TYPING)).toBeNull();
    expect(actionFor(press('z', { metaKey: true, altKey: true }), TYPING)).toBeNull();
    expect(actionFor(held('z', { metaKey: true }), TYPING)).toBeNull();
  });

  it('leaves the arrows to the text box being typed in, held or not, with Shift or not, so they move the caret', () => {
    for (const key of ARROWS) {
      for (const shiftKey of [false, true]) {
        expect(actionFor(press(key, { shiftKey }), TYPING), key).toBeNull();
        expect(actionFor(held(key, { shiftKey }), TYPING), key).toBeNull();
        expect(actionFor(press(key, { shiftKey }), { ...TYPING, selected: false }), key).toBeNull();
      }
    }
  });

  it('turns pages with Page Up and Page Down, whatever is selected, in either mode', () => {
    for (const context of [PREP, SELECTED, TEACH]) {
      expect(actionFor(press('PageUp'), context)).toBe('page.previous');
      expect(actionFor(press('PageDown'), context)).toBe('page.next');
    }
  });

  it('turns pages with the arrows while preparing with nothing selected: Left and Up back, Right and Down on', () => {
    expect(actionFor(press('ArrowLeft'), PREP)).toBe('page.previous');
    expect(actionFor(press('ArrowUp'), PREP)).toBe('page.previous');
    expect(actionFor(press('ArrowRight'), PREP)).toBe('page.next');
    expect(actionFor(press('ArrowDown'), PREP)).toBe('page.next');
    // Shift and an arrow is a larger nudge. With nothing to nudge, it is nothing.
    for (const key of ARROWS) expect(actionFor(press(key, { shiftKey: true }), PREP), key).toBeNull();
  });

  it('turns pages with the arrows while teaching, as nothing is selected there', () => {
    // Even if the window still thinks something is selected from preparing.
    for (const context of [TEACH, { ...TEACH, selected: true }]) {
      expect(actionFor(press('ArrowLeft'), context)).toBe('page.previous');
      expect(actionFor(press('ArrowUp'), context)).toBe('page.previous');
      expect(actionFor(press('ArrowRight'), context)).toBe('page.next');
      expect(actionFor(press('ArrowDown'), context)).toBe('page.next');
      for (const key of ARROWS) expect(actionFor(press(key, { shiftKey: true }), context), key).toBeNull();
    }
  });

  it('nudges what is selected with the arrows while preparing, and further with Shift', () => {
    expect(actionFor(press('ArrowLeft'), SELECTED)).toBe('nudge.left');
    expect(actionFor(press('ArrowRight'), SELECTED)).toBe('nudge.right');
    expect(actionFor(press('ArrowUp'), SELECTED)).toBe('nudge.up');
    expect(actionFor(press('ArrowDown'), SELECTED)).toBe('nudge.down');
    expect(actionFor(press('ArrowLeft', { shiftKey: true }), SELECTED)).toBe('nudge.farLeft');
    expect(actionFor(press('ArrowRight', { shiftKey: true }), SELECTED)).toBe('nudge.farRight');
    expect(actionFor(press('ArrowUp', { shiftKey: true }), SELECTED)).toBe('nudge.farUp');
    expect(actionFor(press('ArrowDown', { shiftKey: true }), SELECTED)).toBe('nudge.farDown');
    // Command and an arrow is the system's, and is left alone.
    for (const key of ARROWS) expect(actionFor(press(key, { metaKey: true }), SELECTED), key).toBeNull();
  });

  it('keeps nudging while an arrow is held down, and turns no more pages', () => {
    expect(actionFor(held('ArrowLeft'), SELECTED)).toBe('nudge.left');
    expect(actionFor(held('ArrowDown', { shiftKey: true }), SELECTED)).toBe('nudge.farDown');
    for (const context of [PREP, TEACH]) {
      for (const key of ARROWS) expect(actionFor(held(key), context), key).toBeNull();
      expect(actionFor(held('PageDown'), context)).toBeNull();
    }
  });

  it('does nothing again for any other key held down', () => {
    // Copy, cut and paste are not acted on as key presses at all.
    for (const shortcut of KEYMAP.filter((each) => !each.repeats && !isClipboardAction(each.action))) {
      // A shortcut that is a text box's needs one open. Every other fires with none.
      const context = { ...(shortcut.inBox ? TYPING : shortcut.teaching ? TEACH : shortcut.selected ? SELECTED : PREP), overPage: shortcut.overPage ?? false };
      const modifiers = { metaKey: shortcut.cmd ?? false, shiftKey: shortcut.shift ?? false, altKey: shortcut.option ?? false };
      expect(actionFor(press(shortcut.key, modifiers), context), shortcut.key).toBe(shortcut.action);
      expect(actionFor(held(shortcut.key, modifiers), context), shortcut.key).toBeNull();
    }
    // Only the nudges repeat.
    expect([...new Set(KEYMAP.filter((each) => each.repeats).map((each) => each.action))].sort()).toEqual(
      ['nudge.down', 'nudge.farDown', 'nudge.farLeft', 'nudge.farRight', 'nudge.farUp', 'nudge.left', 'nudge.right', 'nudge.up'],
    );
  });

  it('does nothing for the key of any other shortcut pressed with Option, in any mode', () => {
    // Option used to rule a key press out before the keymap was looked at. Now that one shortcut needs it, each of the rest has to say no for itself.
    const contexts = [PREP, SELECTED, TEACH, TYPING, { ...TEACH, typing: true }];
    for (const shortcut of KEYMAP.filter((each) => !each.option)) {
      for (const context of contexts) {
        for (const shiftKey of [false, true]) {
          for (const metaKey of [false, true]) {
            for (const repeat of [false, true]) {
              const pressed = press(shortcut.key, { altKey: true, shiftKey, metaKey, repeat });
              // The one thing Option and a key may do is what a shortcut that needs Option says.
              const withOption = KEYMAP.some((each) => each.option && each.key.toLowerCase() === shortcut.key.toLowerCase());
              if (!withOption) expect(actionFor(pressed, context), `Option and ${describeShortcut(shortcut)}`).toBeNull();
            }
          }
        }
      }
    }
    // Among them, the ones a slip of the hand would cost most.
    expect(actionFor(press('c', { altKey: true }), PREP)).toBeNull();
    expect(actionFor(press('Backspace', { altKey: true }), SELECTED)).toBeNull();
    expect(actionFor(press('Delete', { altKey: true }), SELECTED)).toBeNull();
    for (const key of ARROWS) {
      expect(actionFor(press(key, { altKey: true }), SELECTED), key).toBeNull();
      expect(actionFor(press(key, { altKey: true }), TEACH), key).toBeNull();
    }
    expect(actionFor(press('z', { altKey: true, metaKey: true }), PREP)).toBeNull();
    expect(actionFor(press('s', { altKey: true, metaKey: true }), PREP)).toBeNull();
  });

  it('ignores keys that are not bound', () => {
    expect(actionFor(press('q'), PREP)).toBeNull();
    expect(actionFor(press('Home'), SELECTED)).toBeNull();
  });

  it('never binds Cmd+Q or Cmd+W, which belong to macOS and Chrome', () => {
    const taken = KEYMAP.filter((shortcut) => shortcut.cmd && ['q', 'w'].includes(shortcut.key.toLowerCase()));
    expect(taken).toEqual([]);
  });

  it('never binds the same keys to two actions at once', () => {
    const seen = new Set<string>();
    for (const shortcut of KEYMAP) {
      const keys = bindingOf(shortcut);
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
    expect(describeShortcut({ action: 'nudge.farUp', key: 'ArrowUp', shift: true })).toBe('⇧↑');
    expect(describeShortcut({ action: 'page.next', key: 'PageDown' })).toBe('Page Down');
    expect(describeShortcut({ action: 'escape', key: 'Escape' })).toBe('Esc');
    expect(describeShortcut({ action: 'selection.delete', key: 'Backspace' })).toBe('Backspace');
    // Option comes first, as in the Mac's own menus.
    expect(describeShortcut({ action: 'tool.pen', key: 'r', option: true })).toBe('⌥R');
    expect(describeShortcut({ action: 'file.saveAs', key: 's', option: true, cmd: true, shift: true })).toBe('⌥⇧⌘S');
  });

  it('gives the key for each tool, as set in the keymap', () => {
    expect(keyFor('tool.select')).toBe('V');
    expect(keyFor('tool.text')).toBe('T');
    expect(keyFor('tool.shape')).toBe('U');
    expect(keyFor('tool.pen')).toBe('B');
    expect(keyFor('tool.highlighter')).toBe('L');
    expect(keyFor('tool.eraser')).toBe('E');
    expect(keyFor('tool.hand')).toBe('H');
  });

  it('lists every key for an action that has more than one', () => {
    expect(keysFor('page.next')).toEqual(['→', '↓', 'Page Down']);
    expect(keysFor('nudge.farLeft')).toEqual(['⇧←']);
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
      'file.print': true,
      'tool.select': true,
      'tool.text': true,
      'tool.shape': true,
      'tool.pen': true,
      'tool.highlighter': true,
      'tool.eraser': true,
      'tool.hand': true,
      'ink.clear': true,
      'revealer.toggle': true,
      'panels.toggle': true,
      'zoom.in': true,
      'zoom.out': true,
      'zoom.fit': true,
      escape: true,
      'selection.all': true,
      'selection.delete': true,
      'selection.duplicate': true,
      'selection.group': true,
      'selection.ungroup': true,
      'clipboard.copy': true,
      'clipboard.cut': true,
      'clipboard.paste': true,
      'edit.undo': true,
      'edit.redo': true,
      'text.undo': true,
      'text.redo': true,
      'text.bold': true,
      'text.italic': true,
      'text.underline': true,
      'text.subscript': true,
      'text.superscript': true,
      'page.previous': true,
      'page.next': true,
      'nudge.left': true,
      'nudge.right': true,
      'nudge.up': true,
      'nudge.down': true,
      'nudge.farLeft': true,
      'nudge.farRight': true,
      'nudge.farUp': true,
      'nudge.farDown': true,
      'page.hold': true,
    };
    for (const action of Object.keys(actions) as ShortcutAction[]) {
      expect(keyFor(action), action).not.toBe('');
    }
    // And nothing in the keymap points at an action that does not exist.
    for (const shortcut of KEYMAP) expect(Object.keys(actions)).toContain(shortcut.action);
  });

  it('keeps single keys clear of each other, but for the arrows, which do one thing with a selection and another without', () => {
    const singles = KEYMAP.filter((shortcut) => !shortcut.cmd && !shortcut.shift).map(bindingOf);
    expect(new Set(singles).size).toBe(singles.length);
    // A Command shortcut that needs a selection, such as Duplicate, shares its keys with nothing.
    const twice = KEYMAP.filter((shortcut) => shortcut.selected !== undefined && !shortcut.cmd).map((shortcut) => describeShortcut(shortcut));
    expect([...new Set(twice)].sort()).toEqual(['←', '↑', '→', '↓', '⇧←', '⇧↑', '⇧→', '⇧↓'].sort());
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
    expect(actionFor(press('v'), PREP, keymap)).toBe('page.next');
    expect(actionFor(press('V'), PREP, keymap)).toBe('page.next');
  });

  it('tells Cmd+Z from Shift+Cmd+Z', () => {
    expect(actionFor(press('z', { metaKey: true }), PREP, keymap)).toBe('page.previous');
    expect(actionFor(press('Z', { metaKey: true, shiftKey: true }), PREP, keymap)).toBe('page.next');
  });

  it('does not fire a single-key shortcut when a modifier is held', () => {
    expect(actionFor(press('v', { metaKey: true }), PREP, keymap)).toBeNull();
    expect(actionFor(press('v', { shiftKey: true }), PREP, keymap)).toBeNull();
    expect(actionFor(press('v', { ctrlKey: true }), PREP, keymap)).toBeNull();
    expect(actionFor(press('v', { altKey: true }), PREP, keymap)).toBeNull();
  });

  it('does not fire a Command shortcut without Command', () => {
    expect(actionFor(press('z'), PREP, keymap)).toBeNull();
  });

  it('turns single-key shortcuts off while typing, and keeps Command ones on', () => {
    expect(actionFor(press('v'), TYPING, keymap)).toBeNull();
    expect(actionFor(press('z', { metaKey: true }), TYPING, keymap)).toBe('page.previous');
    expect(actionFor(press('ArrowRight'), TYPING)).toBeNull();
  });

  it('lets a shortcut say for itself whether it works while typing', () => {
    const stated = [
      { action: 'escape', key: 'Escape', whileTyping: true },
      { action: 'edit.undo', key: 'z', cmd: true, whileTyping: false },
    ] satisfies Shortcut[];
    expect(actionFor(press('Escape'), TYPING, stated)).toBe('escape');
    expect(actionFor(press('z', { metaKey: true }), TYPING, stated)).toBeNull();
    expect(actionFor(press('z', { metaKey: true }), PREP, stated)).toBe('edit.undo');
  });

  it('lets a shortcut need something selected, or nothing, and counts nothing as selected while teaching', () => {
    const either = [
      { action: 'page.next', key: 'n', selected: true },
      { action: 'page.previous', key: 'n', selected: false },
      { action: 'tool.pen', key: 'b' },
    ] satisfies Shortcut[];
    expect(actionFor(press('n'), SELECTED, either)).toBe('page.next');
    expect(actionFor(press('n'), PREP, either)).toBe('page.previous');
    expect(actionFor(press('n'), { ...TEACH, selected: true }, either)).toBe('page.previous');
    for (const context of [PREP, SELECTED, TEACH]) expect(actionFor(press('b'), context, either)).toBe('tool.pen');
  });

  it('lets a shortcut be for preparing only, or for teaching only', () => {
    const byMode = [
      { action: 'tool.text', key: 'n', teaching: false },
      { action: 'page.next', key: 'n', teaching: true },
      { action: 'tool.pen', key: 'b' },
    ] satisfies Shortcut[];
    expect(actionFor(press('n'), PREP, byMode)).toBe('tool.text');
    expect(actionFor(press('n'), SELECTED, byMode)).toBe('tool.text');
    expect(actionFor(press('n'), TEACH, byMode)).toBe('page.next');
    for (const context of [PREP, TEACH]) expect(actionFor(press('b'), context, byMode)).toBe('tool.pen');
  });

  describe('the keys that zoom the page', () => {
    const zoomKeys = { metaKey: true, altKey: true };

    it('are Command and Option with plus, minus and nought, told by where the key is, whatever Option makes it type', () => {
      // On a Mac, Option types these signs on the keys for =, - and 0.
      expect(actionFor(press('≠', { ...zoomKeys, code: 'Equal' }), PREP)).toBe('zoom.in');
      expect(actionFor(press('–', { ...zoomKeys, code: 'Minus' }), PREP)).toBe('zoom.out');
      expect(actionFor(press('º', { ...zoomKeys, code: 'Digit0' }), PREP)).toBe('zoom.fit');
      // And where it leaves them as they are.
      expect(actionFor(press('=', zoomKeys), SELECTED)).toBe('zoom.in');
      expect(actionFor(press('-', zoomKeys), SELECTED)).toBe('zoom.out');
      expect(actionFor(press('0', zoomKeys), SELECTED)).toBe('zoom.fit');
    });

    it('take plus with Shift held or without, as it is on the key that types =', () => {
      expect(actionFor(press('±', { ...zoomKeys, shiftKey: true, code: 'Equal' }), PREP)).toBe('zoom.in');
      expect(actionFor(press('—', { ...zoomKeys, shiftKey: true, code: 'Minus' }), PREP)).toBeNull();
    });

    it('are the same on the numeric keypad, where Option changes nothing', () => {
      expect(actionFor(press('+', { ...zoomKeys, code: 'NumpadAdd' }), PREP)).toBe('zoom.in');
      expect(actionFor(press('-', { ...zoomKeys, code: 'NumpadSubtract' }), PREP)).toBe('zoom.out');
      expect(actionFor(press('0', { ...zoomKeys, code: 'Numpad0' }), PREP)).toBe('zoom.fit');
      // And nothing there without Command and Option both, or while teaching.
      expect(actionFor(press('+', { metaKey: true, code: 'NumpadAdd' }), PREP)).toBeNull();
      expect(actionFor(press('0', { ...zoomKeys, code: 'Numpad0' }), TEACH)).toBeNull();
      // Some other key that types one of them is not it.
      expect(actionFor(press('+', { ...zoomKeys, code: 'BracketRight' }), PREP)).toBeNull();
    });

    it('leave Command alone with those keys to the browser, for its own zoom', () => {
      for (const key of ['=', '+', '-', '0']) {
        expect(actionFor(press(key, { metaKey: true }), PREP), key).toBeNull();
        expect(actionFor(press(key, { metaKey: true, shiftKey: true }), PREP), key).toBeNull();
        expect(actionFor(press(key, { altKey: true }), PREP), key).toBeNull();
      }
    });

    it('do nothing while teaching, where the page is always fitted', () => {
      for (const key of ['=', '-', '0']) expect(actionFor(press(key, zoomKeys), TEACH), key).toBeNull();
    });

    it('are shown as the Mac writes them', () => {
      expect(keysFor('zoom.in')).toEqual(['⌥⌘+', '⌥⇧⌘+']);
      expect(keyFor('zoom.out')).toBe('⌥⌘−');
      expect(keyFor('zoom.fit')).toBe('⌥⌘0');
    });
  });

  describe('with a shortcut that needs Option', () => {
    const withOption = [
      { action: 'page.next', key: 'r', option: true },
      { action: 'tool.pen', key: 'r' },
      { action: 'page.previous', key: 'PageUp', option: true },
    ] satisfies Shortcut[];

    it('goes by the key that was pressed, not by what Option makes it type', () => {
      // On a Mac, Option and R types a registered-trademark sign.
      expect(actionFor(press('®', { altKey: true, code: 'KeyR' }), PREP, withOption)).toBe('page.next');
      // On Linux it is still an r.
      expect(actionFor(press('r', { altKey: true }), PREP, withOption)).toBe('page.next');
      // Some other key that Option makes type an r is not it.
      expect(actionFor(press('r', { altKey: true, code: 'KeyP' }), PREP, withOption)).toBeNull();
    });

    it('goes by its name for a key that types nothing, which Option leaves as it is', () => {
      expect(actionFor(press('PageUp', { altKey: true }), PREP, withOption)).toBe('page.previous');
      expect(actionFor(press('PageUp'), PREP, withOption)).toBeNull();
    });

    it('tells the key with Option from the key alone', () => {
      expect(actionFor(press('r'), PREP, withOption)).toBe('tool.pen');
      expect(actionFor(press('®', { altKey: true, code: 'KeyR' }), PREP, [{ action: 'tool.pen', key: 'r' }])).toBeNull();
    });

    it('does not fire with another modifier held as well', () => {
      const option = { altKey: true, code: 'KeyR' };
      expect(actionFor(press('‰', { ...option, shiftKey: true }), PREP, withOption)).toBeNull();
      expect(actionFor(press('®', { ...option, metaKey: true }), PREP, withOption)).toBeNull();
      expect(actionFor(press('®', { ...option, ctrlKey: true }), PREP, withOption)).toBeNull();
    });

    it('is off while typing, where the key types its sign, unless it says otherwise', () => {
      expect(actionFor(press('®', { altKey: true, code: 'KeyR' }), TYPING, withOption)).toBeNull();
      const stated = [{ action: 'page.next', key: 'r', option: true, whileTyping: true }] satisfies Shortcut[];
      expect(actionFor(press('®', { altKey: true, code: 'KeyR' }), TYPING, stated)).toBe('page.next');
    });
  });

  it('asks the same of a shortcut the browser raises as of one that is a key press', () => {
    const stated = [
      { action: 'clipboard.copy', key: 'c', cmd: true, selected: true },
      { action: 'clipboard.paste', key: 'v', cmd: true, teaching: true },
    ] satisfies Shortcut[];
    // A Command shortcut works while typing unless it says otherwise, whichever way it arrives.
    expect(clipboardActionFor('copy', TYPING, stated)).toBe('clipboard.copy');
    expect(clipboardActionFor('copy', PREP, stated)).toBeNull();
    expect(clipboardActionFor('paste', TEACH, stated)).toBe('clipboard.paste');
    expect(clipboardActionFor('paste', PREP, stated)).toBeNull();
    // An event the keymap has no shortcut for is nobody's.
    expect(clipboardActionFor('cut', SELECTED, stated)).toBeNull();
  });

  it('hears a key held down again only for a shortcut that repeats', () => {
    const repeating = [
      { action: 'page.next', key: 'n', repeats: true },
      { action: 'page.previous', key: 'p' },
    ] satisfies Shortcut[];
    expect(actionFor(press('n'), PREP, repeating)).toBe('page.next');
    expect(actionFor(held('n'), PREP, repeating)).toBe('page.next');
    expect(actionFor(press('p'), PREP, repeating)).toBe('page.previous');
    expect(actionFor(held('p'), PREP, repeating)).toBeNull();
  });
});
