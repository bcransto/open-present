import { FORMAT, FORMAT_VERSION } from '../format';
import type { Lesson, Page } from '../format';
import { resetPage } from './edit';
import { asPagesStart, hiddenOn, isClassInk } from './in-class';
import type { ClassSoFar } from './in-class';

/**
 * What is printed of a lesson: which pages, and each as what. A printed
 * lesson is a sheet of paper for each page, and on a Mac the same thing saved
 * as a PDF. This is the one home of what goes on those sheets. How a sheet
 * is drawn is the page drawer's (`view/sheet.ts`), as it is on screen.
 *
 * Nothing here is in the lesson's file, and printing changes nothing in it.
 */

/** What the teacher chooses before printing. */
export interface PrintChoices {
  /** Every page of the lesson, or the page in view alone. */
  pages: 'all' | 'this';
  /**
   * `prepared`: each page as the lesson starts, with nothing of any class on
   * it. `now`: as it stands, with what was drawn and moved in class, and with
   * what taps have shown and hidden in the class that is being taught.
   */
  as: 'prepared' | 'now';
  /** Whether class ink is printed. A choice within `now`: a page as prepared has none. */
  classInk: boolean;
  /**
   * Whether what is hidden is printed all the same, as for an answer key.
   * As prepared, that is every object that starts hidden. As it stands now,
   * it is every object that is not showing now: one that starts hidden and
   * that no tap has shown yet, and one that a tap has hidden.
   */
  showHidden: boolean;
}

/** What is printed unless the teacher chooses otherwise: the whole lesson as it starts, as a class would first see it. */
export const PRINTED_AS_USUAL: PrintChoices = { pages: 'all', as: 'prepared', classInk: true, showHidden: false };

/** Where the window is when it prints, which some of the choices are about. */
export interface PrintedFrom {
  /** The page in view, counting from 0. */
  pageIndex: number;
  /**
   * What taps have shown and hidden in the class being taught. A window that
   * is not teaching has none (`AS_CLASS_STARTS`): that is kept only while
   * teaching, so a lesson printed as it stands now from Prep has its ink and
   * its moves, which are in its file, and everything showing as it starts.
   */
  class: ClassSoFar;
}

/** One sheet of paper: a page to draw on it, and what of the page is left out. */
export interface PrintedSheet {
  /** The page as it is to be drawn, as it would be while teaching: each object as far from its place as it has been moved in class, if this page keeps that. */
  page: Page;
  /** Ids of the objects on it that are not drawn. */
  hidden: ReadonlySet<string>;
  /**
   * The size of the paper, in points: the page's own, so that each sheet is
   * its page's shape, edge to edge, whatever the other pages are. Nothing is
   * added round the page and nothing on it is scaled.
   */
  paper: readonly [width: number, height: number];
}

/**
 * A page as it was prepared, with nothing of a class on it: the page as
 * `resetPage` would leave it, worked out apart from the lesson, which is not
 * touched. It is the reset itself that is run, on a lesson of this one page,
 * so that how a page starts is said once, by the reset. The very page if a
 * class has left nothing on it.
 */
function pageAsPrepared(page: Page): Page {
  const reset = resetPage(page);
  if (!reset) return page;
  const apart: Lesson = { format: FORMAT, formatVersion: FORMAT_VERSION, title: '', pages: [page] };
  reset.do(apart);
  return apart.pages[0]!;
}

/** A page without its class ink, and with everything else of a class. The very page if it has none. */
function withoutClassInk(page: Page): Page {
  const objects = page.objects.filter((object) => !isClassInk(object));
  return objects.length === page.objects.length ? page : { ...page, objects };
}

/**
 * The sheets a lesson is printed as, first page first.
 *
 * A page as prepared is the page as a reset would leave it, by the reset's
 * own rules: `pageAsPrepared` for what is in the lesson, and `asPagesStart`
 * for what taps have done. How a page starts is said there and not again here.
 */
export function sheetsToPrint(lesson: Lesson, choices: PrintChoices, from: PrintedFrom): PrintedSheet[] {
  const pages = choices.pages === 'all' ? lesson.pages : lesson.pages.slice(from.pageIndex, from.pageIndex + 1);
  return pages.map((page) => {
    const prepared = choices.as === 'prepared';
    const printed = prepared ? pageAsPrepared(page) : choices.classInk ? page : withoutClassInk(page);
    const shown = prepared ? asPagesStart(from.class, [page]).shown : from.class.shown;
    return { page: printed, hidden: choices.showHidden ? new Set<string>() : hiddenOn(printed, shown), paper: page.size };
  });
}
