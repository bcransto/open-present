import { isKnownObject } from '../format';
import type { LessonObject, Page } from '../format';
import { canMoveInClass, isClassInk } from './in-class';

/**
 * Groups. A group is nothing but an id that its members share: each member
 * is an ordinary object on the page, in its own layer and its own place in
 * it. So everything here is worked out from the page as it stands.
 *
 * A group is of objects on one page. An object that is the only one on its
 * page with its group is in no group that anyone could see: nothing is
 * selected or moved along with it. Whatever takes members away, off the page
 * or into another group, leaves none like that behind: see `leftAlone`.
 */

/**
 * True if the object can be put in a group. A stroke of class ink cannot: it
 * is never picked up one stroke at a time. Nor can a kind of object from a
 * newer build, which is not drawn, and should not be moved or deleted along
 * with the rest by someone who cannot see it.
 */
export function canBeGrouped(object: LessonObject): boolean {
  return isKnownObject(object) && !isClassInk(object);
}

/** The groups these objects are in, by id. */
function groupsOf(page: Page, ids: readonly string[]): Set<string> {
  const named = new Set(ids);
  return new Set(page.objects.flatMap((object) => (named.has(object.id) && object.group !== undefined ? [object.group] : [])));
}

/**
 * Every member of every group that one of these objects is in, in the order
 * they sit on the page: the objects themselves if they are in a group, and
 * whatever is grouped with them. This is what ungrouping them ungroups.
 */
export function groupedWith(page: Page, ids: readonly string[]): LessonObject[] {
  const groups = groupsOf(page, ids);
  return page.objects.filter((object) => object.group !== undefined && groups.has(object.group));
}

/**
 * What grouping these objects makes one group of, in the order they sit on
 * the page: the ones that can be grouped, and the whole of any group one of
 * them is in, so that grouping things already in groups makes one group and
 * leaves nothing behind in an old one. Empty when there is nothing to do:
 * fewer than two objects, or objects that are one group already.
 */
export function toBeGrouped(page: Page, ids: readonly string[]): LessonObject[] {
  const named = new Set(ids);
  const groups = groupsOf(page, ids);
  const members = page.objects.filter(
    (object) => canBeGrouped(object) && (named.has(object.id) || (object.group !== undefined && groups.has(object.group))),
  );
  const [first] = members;
  if (!first || members.length < 2) return [];
  const already = first.group !== undefined && members.every((member) => member.group === first.group);
  return already ? [] : members;
}

/**
 * The objects that taking these away would leave as the only one on the page
 * with its group: away off the page, or out of the groups they are in and
 * into a new one. A group of one is no group, so whatever removes objects,
 * or groups them afresh, takes the group off each of these in the same step.
 */
export function leftAlone(page: Page, removedIds: readonly string[]): LessonObject[] {
  const removed = new Set(removedIds);
  const left = new Map<string, LessonObject[]>();
  for (const object of page.objects) {
    if (object.group === undefined || removed.has(object.id)) continue;
    left.set(object.group, [...(left.get(object.group) ?? []), object]);
  }
  return [...groupsOf(page, removedIds)].flatMap((group) => {
    const members = left.get(group) ?? [];
    return members.length === 1 ? members : [];
  });
}

/**
 * What a drag of one object moves while teaching, in the order they sit on
 * the page: the object, and whatever is grouped with it that a drag in class
 * picks up. So a locked member stays where it is, as it does while preparing,
 * and so does ink, which is not moved in class. Empty if the object is not
 * moved in class itself: a drag on it goes to whatever is underneath.
 */
export function movedTogetherInClass(page: Page, object: LessonObject): LessonObject[] {
  if (!canMoveInClass(object)) return [];
  return page.objects.filter(
    (each) => (each === object || (object.group !== undefined && each.group === object.group)) && canMoveInClass(each),
  );
}
