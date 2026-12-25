import { LessonFormatError } from '../../src/format';

/** The code of the format error that running this ends in, or `undefined` if it ends well. Any other error is thrown on. */
export function errorCode(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    if (error instanceof LessonFormatError) return error.code;
    throw error;
  }
  return undefined;
}
