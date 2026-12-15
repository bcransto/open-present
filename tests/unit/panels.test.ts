import { describe, expect, it } from 'vitest';
import { BOTH_PANELS, withBothPanelsToggled, withPanelToggled } from '../../src/panels';

describe('the two side panels', () => {
  it('both show to begin with', () => {
    expect(BOTH_PANELS).toEqual({ left: true, right: true });
  });

  it('are hidden and shown one at a time, each leaving the other as it was', () => {
    expect(withPanelToggled(BOTH_PANELS, 'left')).toEqual({ left: false, right: true });
    expect(withPanelToggled({ left: false, right: true }, 'right')).toEqual({ left: false, right: false });
    expect(withPanelToggled({ left: false, right: false }, 'left')).toEqual({ left: true, right: false });
  });

  it('are both hidden by the one key while either shows, and both shown by it once neither does', () => {
    expect(withBothPanelsToggled(BOTH_PANELS)).toEqual({ left: false, right: false });
    expect(withBothPanelsToggled({ left: false, right: true })).toEqual({ left: false, right: false });
    expect(withBothPanelsToggled({ left: true, right: false })).toEqual({ left: false, right: false });
    expect(withBothPanelsToggled({ left: false, right: false })).toEqual(BOTH_PANELS);
  });
});
