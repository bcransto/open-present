import { describe, expect, it, vi } from 'vitest';
import { openInNewTab } from '../../../src/ui/new-tab';

/** What a tab is asked for, and what is not. The real tab, cut off from the app, is in the render tests. */

describe('opening a web address in a new tab', () => {
  it('asks for no tab at all for what is not a web address, whoever handed it over', () => {
    const open = vi.fn();
    for (const address of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,hello', 'example.com', '']) {
      expect(openInNewTab(address, open)).toBe(false);
    }
    expect(open).not.toHaveBeenCalled();
  });

  it('says the tab did not open when the browser gives none', () => {
    const open = vi.fn(() => null);
    expect(openInNewTab('https://example.com/', open)).toBe(false);
    // An empty tab is what was asked for: the address is not handed to the browser until the tab is cut off.
    expect(open).toHaveBeenCalledWith('about:blank', '_blank');
  });
});
