/**
 * The hundredths of a point that a lesson's places and sizes are saved on.
 * This file asks nothing of the rest of the model, so any part of it can ask here.
 */

/** A number to a hundredth: of a point for a place or a length, of a degree for an angle. */
export const toHundredths = (value: number): number => Math.round(value * 100) / 100;

/**
 * A place or a length as it is saved: to a hundredth of a point, and never
 * minus nothing, which a number just under nothing rounds to. Whatever writes
 * a place or a size into a lesson asks here.
 */
export const saved = (value: number): number => toHundredths(value) + 0;
