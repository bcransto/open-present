/**
 * An open lesson and the commands that change it. Nothing here uses the DOM,
 * so the same code can run outside the browser.
 */
export { CommandError } from './command';
export type { Command } from './command';
export { History } from './history';
export { LessonDocument } from './document';
export type { DocumentOptions, IdPrefix } from './document';
export { allIds, idsOnPage, requirePage } from './lookup';
export { LETTER, blankLesson, blankPage } from './blank';
export type { Orientation } from './blank';
export { lessonFromPdf, titleFromFileName } from './from-pdf';
export {
  addClassInk,
  addObject,
  addPage,
  batch,
  clearClassInk,
  removeClassInk,
  removeObjects,
  removePage,
  setTitle,
  updateObject,
} from './commands';
export type { ObjectPatch } from './commands';
