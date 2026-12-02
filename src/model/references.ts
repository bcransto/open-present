import type { Page } from '../format';

/**
 * The links one object holds to others, by id. Today there is one kind of
 * link: a tap action lists the objects it shows or hides. Whatever has to keep
 * links whole when objects come and go does it through here, so that a new
 * kind of link is added in this one place.
 */

/**
 * These pages with the given ids taken out of every link, so nothing is left
 * pointing at an object that is gone. An object that held such a link is a
 * fresh copy, and so is its page. Everything else is the same as it was.
 */
export function withoutReferences(pages: readonly Page[], ids: ReadonlySet<string>): Page[] {
  return pages.map((page) => {
    let touched = false;
    const objects = page.objects.map((object) => {
      const action = object.onTap;
      if (!action || !action.toggle.some((id) => ids.has(id))) return object;
      touched = true;
      return { ...object, onTap: { ...action, toggle: action.toggle.filter((id) => !ids.has(id)) } };
    });
    return touched ? { ...page, objects } : page;
  });
}
