import { describe, expect, it } from 'vitest';
import type { LessonObject } from '../../../src/format';
import { edit } from '../../../src/model';
import { CORE_SETTINGS } from '../../../src/settings/core';
import { Session } from '../../../src/ui/session.svelte';
import { Settings } from '../../../src/ui/settings.svelte';
import { measureText } from '../../helpers/editing';
import { tapsLessonFile } from '../../helpers/taps';

/**
 * What a tap does in the window that is teaching, beyond what the model's
 * rule says of it: the page turns, a tab is asked for, and the class starts
 * afresh when it should. The pointer and the real tab are in the render tests.
 */

/** A window with the taps lesson open (`tests/helpers/taps.ts`), and a stand-in for the browser's tabs. */
async function teaching(tabOpens = true): Promise<{ window: Session; opened: string[] }> {
  const opened: string[] = [];
  const window = new Session({
    measureText,
    settings: new Settings(CORE_SETTINGS, () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} })),
    openTab(address) {
      opened.push(address);
      return tabOpens;
    },
  });
  window.open(await tapsLessonFile());
  window.setMode('teach');
  return { window, opened };
}

/** The ids of the objects on the page in view that were moved in class. */
const moved = (window: Session): string[] => window.page.objects.filter((object) => object.movedInClass !== undefined).map((object) => object.id);
/** The objects of the page in view, where a paste lands. */
const onPage = (window: Session): readonly LessonObject[] => window.page.objects;

describe('a tap that goes to a page, in the window', () => {
  it('turns to the page, and back to where the teacher was', async () => {
    const { window } = await teaching();
    window.tap('o4');
    expect(window.pageIndex).toBe(1);
    window.tap('o12');
    expect(window.pageIndex).toBe(0);
  });

  it('says a jump with nowhere to go cannot be tapped, and does nothing if it is', async () => {
    const { window } = await teaching();
    // To a page that is gone, and to the first page from the first.
    expect([window.canTap('o10'), window.canTap('o9'), window.canTap('o4')]).toEqual([false, false, true]);
    window.tap('o10');
    expect(window.pageIndex).toBe(0);
    // Back, before any tap has jumped: the teacher turns to page 2 by the button.
    window.next();
    expect(window.canTap('o12')).toBe(false);
    window.tap('o12');
    expect(window.pageIndex).toBe(1);
  });

  it('goes back to the page the jump was made from, whatever the page buttons did since', async () => {
    const { window } = await teaching();
    window.tap('o5');
    window.previous();
    window.next();
    window.tap('o12');
    expect(window.pageIndex).toBe(0);
  });

  it('has nowhere to go back to once teaching starts again, or the lesson is reset, or another is opened', async () => {
    const afresh: Array<(window: Session) => void | Promise<void>> = [
      (window) => {
        window.setMode('prep');
        window.setMode('teach');
      },
      (window) => window.resetLesson(),
      async (window) => window.open(await tapsLessonFile(), { mode: 'teach' }),
    ];
    for (const start of afresh) {
      const { window } = await teaching();
      window.tap('o4');
      expect(window.canTap('o12')).toBe(true);
      await start(window);
      window.next();
      expect([window.pageIndex, window.canTap('o12')]).toEqual([1, false]);
    }
  });

  it('does nothing while the lesson is prepared', async () => {
    const { window, opened } = await teaching();
    window.setMode('prep');
    expect(window.canTap('o4')).toBe(false);
    window.tap('o4');
    window.tap('o7');
    expect([window.pageIndex, opened]).toEqual([0, []]);
  });
});

describe('a reset for the next class, in the window', () => {
  /** A window teaching the taps lesson with the revealer on, where `o2` has been tapped and shows `o3`. */
  async function shown(): Promise<Session> {
    const { window } = await teaching();
    window.toggleRevealer();
    window.tap('o2');
    expect(window.hiddenNow.has('o3')).toBe(false);
    return window;
  }

  it('Reset Page undoes what taps showed and hid on the page, though nothing in the lesson is to be put back', async () => {
    const window = await shown();
    expect(window.canResetPage).toBe(true);
    window.resetPage();
    expect(window.hiddenNow.has('o3')).toBe(true);
    // Nothing in the lesson changed: there is no step to undo, and nothing more to reset.
    expect([window.canUndo, window.canResetPage, window.canResetLesson]).toEqual([false, false, false]);
  });

  it('Reset Page leaves another page as it is, and where Back goes', async () => {
    const window = await shown();
    window.tap('o4');
    expect(window.pageIndex).toBe(1);
    expect(window.canResetPage).toBe(false);
    window.resetPage();
    expect(window.canTap('o12')).toBe(true);
    window.tap('o12');
    expect(window.hiddenNow.has('o3')).toBe(false);
  });

  it('Reset Lesson undoes what taps showed and hid on every page, from whichever page it is asked', async () => {
    const window = await shown();
    window.tap('o4');
    expect(window.canResetLesson).toBe(true);
    window.resetLesson();
    expect(window.canUndo).toBe(false);
    window.previous();
    expect(window.hiddenNow.has('o3')).toBe(true);
    expect(window.canResetLesson).toBe(false);
  });

  it('puts the revealer’s cover back over the whole page', async () => {
    for (const reset of [(window: Session) => window.resetPage(), (window: Session) => window.resetLesson()]) {
      const { window } = await teaching();
      window.toggleRevealer();
      window.pullCover(300);
      expect([window.cover, window.canResetPage, window.canResetLesson]).toEqual([300, true, true]);
      reset(window);
      expect([window.cover, window.canResetPage, window.canResetLesson]).toEqual([0, false, false]);
    }
  });

  it('is still one step to undo for what it takes out of the lesson, which Undo puts back; what taps did stays undone', async () => {
    const window = await shown();
    window.run(edit.moveInClass(window.page, ['o5'], 10, 10, measureText)!);
    window.resetLesson();
    expect(window.hiddenNow.has('o3')).toBe(true);
    expect(moved(window)).toEqual([]);
    window.undo();
    expect(moved(window)).toEqual(['o5']);
    expect(window.hiddenNow.has('o3')).toBe(true);
  });
});

describe('a tap that opens a web link, in the window', () => {
  it('asks for a tab at the address, and nothing else changes', async () => {
    const { window, opened } = await teaching();
    window.tap('o7');
    expect(opened).toEqual(['https://example.com/']);
    expect([window.pageIndex, window.notice, window.canUndo]).toEqual([0, null, false]);
  });

  it('tells the teacher if the browser stopped the tab', async () => {
    const { window } = await teaching(false);
    window.tap('o7');
    expect(window.notice).toBe('The browser stopped the web link from opening. Allow pop-ups for OpenPresent in the browser, then try again.');
  });

  it('is opened while preparing only by the Open button, for the one selected object', async () => {
    const { window, opened } = await teaching();
    window.setMode('prep');
    window.select(['o7']);
    expect(opened).toEqual([]);
    window.openLink();
    expect(opened).toEqual(['https://example.com/']);
    window.select(['o4']);
    window.openLink();
    expect(opened).toHaveLength(1);
  });
});

describe('the action of the selected object, set in the window', () => {
  it('takes an address as typed, adds https:// to a bare one, and says why another is refused', async () => {
    const { window } = await teaching();
    window.setMode('prep');
    window.select(['o1']);
    expect(window.setLink('example.com/lab')).toBeNull();
    expect(window.onlySelected?.link).toBe('https://example.com/lab');
    expect(window.setLink('javascript:alert(1)')).toBe('Only a web address can be opened: one that starts with https:// or http://.');
    expect(window.onlySelected?.link).toBe('https://example.com/lab');
  });

  it('replaces one kind of action by another in one step, which Undo takes back whole', async () => {
    const { window } = await teaching();
    window.setMode('prep');
    window.select(['o2']);
    window.setJump({ to: 'next' });
    expect(window.onlySelected).toMatchObject({ jump: { to: 'next' } });
    expect(window.onlySelected).not.toHaveProperty('onTap');
    window.undo();
    expect(window.onlySelected).toMatchObject({ onTap: { toggle: ['o3'] } });
    expect(window.onlySelected).not.toHaveProperty('jump');
    window.redo();
    window.clearTapAction();
    expect(window.onlySelected).not.toHaveProperty('jump');
    window.undo();
    expect(window.onlySelected).toMatchObject({ jump: { to: 'next' } });
  });
});

describe('a jump to a chosen page, copied', () => {
  it('is kept by a paste into the lesson it was copied from, and lost by a paste into another', async () => {
    const { window } = await teaching();
    window.setMode('prep');
    window.select(['o4', 'o5']);
    const copied = window.copySelection()!;
    window.paste(copied);
    const pasted = onPage(window).slice(-2);
    expect(pasted.map((object) => object.jump)).toEqual([{ to: 'page', page: 'p2' }, { to: 'next' }]);

    // The same text, pasted into a lesson opened since: a page of that id there is some other page.
    window.open(await tapsLessonFile());
    window.paste(copied);
    expect(
      onPage(window)
        .slice(-2)
        .map((object) => object.jump),
    ).toEqual([undefined, { to: 'next' }]);
  });

  it('goes nowhere, pasted after its page was deleted, whatever pages are added since', async () => {
    const { window } = await teaching();
    window.setMode('prep');
    window.select(['o4']);
    const copied = window.copySelection()!;
    window.next();
    window.deletePage();
    window.addBlankPage('portrait');
    // The new page is not the one that went. Nor is it `p9`, which a jump in this lesson names though no page has it.
    expect(window.lesson.pages.map((page) => page.id)).toEqual(['p1', 'p10']);
    window.previous();
    window.paste(copied);
    const pasted = onPage(window).at(-1)!;
    expect(pasted.jump).toEqual({ to: 'page', page: 'p2' });
    window.setMode('teach');
    expect(window.canTap(pasted.id)).toBe(false);
  });
});
