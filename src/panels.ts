/**
 * The two panels beside the page while preparing: on the left the layers, or
 * the library when that is open, and on the right the controls. Each can be
 * hidden to give the page its room. Which of them show belongs to the window
 * and to this Mac, and to no lesson.
 */

export type PanelSide = 'left' | 'right';

/** Whether each side's panel shows. */
export type PanelsShown = Readonly<Record<PanelSide, boolean>>;

/** Both panels showing, which is how a window starts until one has been hidden. */
export const BOTH_PANELS: PanelsShown = { left: true, right: true };

/** One side's panel hidden if it shows, or shown if it is hidden, and the other as it was. */
export function withPanelToggled(shown: PanelsShown, side: PanelSide): PanelsShown {
  return { ...shown, [side]: !shown[side] };
}

/**
 * What the one key for both leaves: both hidden while either shows, so that
 * one press always gives the page all the room, and both shown once neither does.
 */
export function withBothPanelsToggled(shown: PanelsShown): PanelsShown {
  const either = shown.left || shown.right;
  return { left: !either, right: !either };
}
