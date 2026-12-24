/**
 * What is on the screen, for what has to tell the page from the rest of the app without being part of either,
 * as an add-on that points and presses for the teacher does. An add-on is given these by name (`addons/index.ts`),
 * so that how the page area is marked and how a menu is made are known here, in the app, and not there.
 */

/** True for an element of the page area, where the lesson's page is shown and drawn on: `view/page-view.ts` marks it. */
export function onPage(element: Element): boolean {
  return element.closest('.op-viewport') !== null;
}

/**
 * Closes every open menu that a press on this element is outside of. Chrome does that by itself for a real
 * mouse and for nothing else, so whatever presses in a mouse's place calls this as it presses. A press on the
 * button that opens a menu leaves that menu to the button. The menus are popovers: `Menu.svelte`.
 *
 * @param target what is pressed, or `null` for a press on nothing
 */
export function closeMenusOutside(target: Element | null): void {
  for (const menu of document.querySelectorAll<HTMLElement>('[popover]:popover-open')) {
    const opener = menu.id === '' ? null : target?.closest(`[popovertarget="${CSS.escape(menu.id)}"]`);
    if (!(target && menu.contains(target)) && !opener) menu.hidePopover();
  }
}
