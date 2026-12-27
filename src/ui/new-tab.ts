import { isWebAddress } from '../format';

/**
 * Opens a web address in a new tab, brought to the front, and says whether
 * the browser let it: a browser may stop a page from opening a tab, and then
 * the teacher has to be told, since nothing else would show for the tap.
 *
 * The page that opens is somebody else's, so it is given no hold on this
 * window and is not told where it was opened from. The browser's own way of
 * asking for that (`noopener`) makes it answer the same whether the tab
 * opened or not. So an empty tab is opened first, which does say; it is cut
 * off from this window; and only then is it sent to the address, by a link
 * that names no referrer.
 *
 * Anything that is not a web address is refused, whoever asked: the lesson
 * file and the Action panel both check by the same rule, and this is the
 * last place it could matter.
 *
 * @param open what opens a tab: the browser's own, unless a test stands in for it
 */
export function openInNewTab(address: string, open: typeof window.open = (...how) => window.open(...how)): boolean {
  if (!isWebAddress(address)) return false;
  const tab = open('about:blank', '_blank');
  if (!tab) return false;
  tab.opener = null;
  const link = tab.document.createElement('a');
  link.href = address;
  link.rel = 'noopener noreferrer';
  tab.document.body.append(link);
  link.click();
  return true;
}
