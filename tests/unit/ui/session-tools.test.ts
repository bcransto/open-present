import { describe, expect, it } from 'vitest';
import { CORE_SETTINGS } from '../../../src/settings/core';
import { TOOLS_IN, toolAfterMaking } from '../../../src/tools/types';
import { Session } from '../../../src/ui/session.svelte';
import { Settings } from '../../../src/ui/settings.svelte';
import { measureText } from '../../helpers/editing';

/** Which tool is in hand, and what is selected, once a tool has made something. The presses and keys are in the render tests. */

function session(): Session {
  return new Session({ measureText, settings: new Settings(CORE_SETTINGS, () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} })) });
}

describe('the tool in hand once something has been made', () => {
  it('is the one it was made with', () => {
    for (const tool of TOOLS_IN.prep) expect(toolAfterMaking(tool)).toBe(tool);
  });

  it('stays, with what was made selected, while preparing', () => {
    const window = session();
    window.setTool('shape');
    window.made('o1');
    window.made('o2');
    expect([window.tool, window.selection]).toEqual(['shape', ['o2']]);
  });

  it('stays, with nothing selected, while teaching', () => {
    const window = session();
    window.setMode('teach');
    window.setTool('shape');
    window.made('o1');
    expect([window.tool, window.selection]).toEqual(['shape', []]);
  });
});

describe('Esc', () => {
  it('finishes a text box being typed in and leaves the tool in hand, whichever it was begun with', () => {
    for (const tool of ['text', 'select'] as const) {
      const window = session();
      window.setTool(tool);
      window.beginEditing({ restyle: () => {}, format: () => {}, link: () => {}, color: () => {}, resume: () => {}, undo: () => {}, redo: () => {}, commit: () => window.endEditing() }, null, window.textStyle);
      window.escape();
      expect([window.isEditing, window.tool]).toEqual([false, tool]);
    }
  });

  it('puts the tool down for Select and keeps what is selected, and then lets go of it', () => {
    const window = session();
    window.setTool('shape');
    window.made('o1');
    window.escape();
    expect([window.tool, window.selection]).toEqual(['select', ['o1']]);
    window.escape();
    expect([window.tool, window.selection]).toEqual(['select', []]);
  });
});
