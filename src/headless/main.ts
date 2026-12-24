import { LessonFormatError, readLessonFile, writeLessonFile } from '../format';
import { COVER_STRIP, CommandError, LessonDocument, blankLesson, furthestCoverEdge, hiddenOn, itemFileName, takenAs, titleFromFileName } from '../model';
import type { StoredPicture } from '../model';
import { PAGE_GUTTER, fitPage } from '../view/fit';
import { PageView } from '../view/page-view';
import { PdfError, lessonFileFromPdf } from '../view/pdf';
import { PictureError, takeInPicture } from '../view/picture-file';
import { FITTED } from '../view/zoom';
import { describeLesson, runSteps, shownAfterTaps } from './steps';
import { PAGE_AREA_IN_THE_APP } from './api';
import type { Base64, Headless } from './api';

const toBytes = (text: Base64): Uint8Array => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
const toBase64 = (bytes: Uint8Array): Base64 => {
  let text = '';
  for (let start = 0; start < bytes.length; start += 0x8000) text += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return btoa(text);
};

const stage = document.getElementById('stage');
if (!stage) throw new Error('OpenPresent: #stage is missing from the headless page.');
const view = new PageView(stage);
let doc = new LessonDocument(blankLesson());
/** What steps have copied or cut. It outlives the lesson, as the Mac's clipboard does, for as long as this page is open. */
const clipboard: { text: string | null } = { text: null };

/** Puts the first page on the sheet, so there is somewhere to measure text from the start. */
function settle(): void {
  view.show(doc.lesson.pages[0]!, doc.assets);
}
settle();

const headless: Headless = {
  create() {
    doc = new LessonDocument(blankLesson());
    settle();
  },

  async createFromPdf(pdf, fileName) {
    try {
      doc = new LessonDocument(await lessonFileFromPdf(fileName, toBytes(pdf)));
      settle();
    } catch (error) {
      if (error instanceof PdfError) throw new Error(error.message);
      throw error;
    }
  },

  open(file) {
    try {
      const opened = readLessonFile(toBytes(file));
      doc = new LessonDocument(opened, { readOnly: opened.readOnly });
      settle();
      return { warnings: opened.warnings, readOnly: opened.readOnly };
    } catch (error) {
      // Only the message crosses to whatever is driving this page.
      if (error instanceof LessonFormatError) throw new Error(error.message);
      throw error;
    }
  },

  async run(steps, pictures = {}, library = null) {
    const stored = new Map<string, StoredPicture>();
    for (const [name, file] of Object.entries(pictures)) {
      try {
        stored.set(name, await takeInPicture(doc.assets, toBytes(file)));
      } catch (error) {
        if (error instanceof PictureError) throw new Error(`${name}: ${error.message}`);
        throw error;
      }
    }
    const given = library && new Map(Object.entries(library).map(([name, file]) => [name, toBytes(file)]));
    const folder = given && new Map(given);
    const results = runSteps({ doc, measureText: view.measureText, clipboard, pictures: stored, library: folder }, steps);
    // What the steps wrote is whatever is in the folder now that was not given.
    const saved: Record<string, Base64> = {};
    for (const [name, bytes] of folder ?? []) if (given?.get(name) !== bytes) saved[name] = toBase64(bytes);
    return { results, saved };
  },

  libraryFile(name, fileNames) {
    const fileName = itemFileName(name);
    return fileName === null ? null : takenAs(fileNames, fileName);
  },

  describe() {
    return describeLesson(doc.lesson, view.measureText);
  },

  save(fileName) {
    // The lesson's title follows the name of its file, as when the app saves it.
    doc.retitle(titleFromFileName(fileName));
    return toBase64(writeLessonFile({ lesson: doc.lesson, assets: doc.assets }));
  },

  async show({ page: number, mode, width, area, tapped = [], cover = null }) {
    const page = doc.lesson.pages[number - 1];
    if (!page) throw new Error(`There is no page ${number}. The lesson has ${doc.lesson.pages.length}.`);
    const teaching = mode === 'teach';
    if (!teaching && tapped.length > 0) throw new CommandError('A button can only be tapped while teaching.');
    if (!teaching && cover !== null) throw new CommandError('The revealer covers a page only while teaching.');
    // Whatever drives this page can hand it anything. Only a number is somewhere to draw a cover.
    if (cover !== null && !(typeof cover === 'number' && Number.isFinite(cover) && cover >= 0)) {
      throw new CommandError('The cover\u2019s edge is a number of points down the page, 0 or more.');
    }
    // As when teaching starts: whatever starts hidden is not there, until a tap shows it.
    const hidden = teaching ? hiddenOn(page, shownAfterTaps(doc.lesson, tapped)) : new Set<string>();
    const draw = (): void =>
      view.show(page, doc.assets, {
        tool: 'select',
        selection: [],
        editingId: null,
        teaching,
        hidden,
        highlightId: null,
        locks: 'kept',
        // The tool's pictures are of the page fitted, as it is taught from.
        zoom: FITTED,
        cover,
      });

    // The page area goes where the app has its own, so that the sheet is on the same pixels of the
    // screen as the app's is, and every slanted edge on it is smoothed as the app smooths it.
    const { left, top } = PAGE_AREA_IN_THE_APP[teaching ? 'teach' : 'prep'];
    stage.style.margin = `${top}px 0 0 ${left}px`;
    const isSize = (size: unknown): size is number => typeof size === 'number' && Number.isFinite(size) && size > 0;
    if (area !== undefined) {
      if (width !== undefined) throw new CommandError('Give how wide the sheet is or how big the page area is, not both.');
      if (!(Array.isArray(area) && area.length === 2 && area.every(isSize))) throw new CommandError('The page area is [width, height] in CSS pixels, both above 0.');
      // The view fits the page to the space it is given, as it does in the app. A page that fits whole is
      // put in the middle of that space, so it is given exactly the app's. A page that fits the width
      // starts at the top and runs on down, so it is given the depth to be drawn whole.
      const fitsWhole = fitPage(page.size, area).mode === 'page';
      stage.style.width = `${area[0]}px`;
      stage.style.height = `${fitsWhole ? area[1] : Math.ceil((area[0] * page.size[1]) / page.size[0]) + 200}px`;
      draw();
    } else {
      if (!isSize(width)) throw new CommandError('Say how wide to draw the sheet, or how big the page area is.');
      // The view fits the page to the space it is given. Give it the space that
      // makes the sheet the width asked for, tall enough that width alone decides.
      stage.style.height = `${Math.ceil((width * page.size[1]) / page.size[0]) + 2 * PAGE_GUTTER + 200}px`;
      stage.style.width = `${width + 2 * PAGE_GUTTER}px`;
      draw();
      // Anything else that takes up room, such as space kept for a scrollbar, is allowed for on a second go.
      const short = width - view.sheet.getBoundingClientRect().width;
      if (Math.abs(short) > 0.01) {
        stage.style.width = `${width + 2 * PAGE_GUTTER + short}px`;
        draw();
      }
    }
    if (cover !== null) {
      // The app always leaves a strip of the cover to take hold of, so many
      // screen pixels deep. How far that lets the cover go depends on how big
      // the page is drawn, which is only now known. A hundredth of a point is
      // allowed for an edge the app itself left at the very end.
      const furthest = furthestCoverEdge(page.size[1], COVER_STRIP / view.scale);
      if (cover > furthest + 0.01) {
        throw new CommandError(
          `The cover cannot be pulled ${cover} points down page ${number}: drawn this size it stops at ${Math.round(furthest * 100) / 100}, so that a strip of it is left to take hold of.`,
        );
      }
    }
    await view.ready();
    const sheet = view.sheet.getBoundingClientRect();
    return { width: sheet.width, height: sheet.height };
  },
};

declare global {
  interface Window {
    openpresent: Headless;
  }
}
window.openpresent = headless;
