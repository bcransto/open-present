/**
 * Something thrown, as text. Anything can be thrown, an error or not, so
 * what is said of one is made here and nowhere else.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { UsageError } from '../cli/engine.ts';

/** What went wrong, in a line. */
export const inALine = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** All that is known of what went wrong, for a log: where it was thrown from too, when it says. */
export const inFull = (error: unknown): string => (error instanceof Error ? (error.stack ?? error.message) : String(error));

/** Why a command ended, for whoever ran it: a refusal in its own words, and a fault in full. */
export const whyEnded = (error: unknown): string => (error instanceof UsageError ? error.message : inFull(error));
