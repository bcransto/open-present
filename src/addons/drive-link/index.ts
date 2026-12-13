/**
 * The add-on that opens a lesson from a Google Drive link.
 *
 * A link such as `…/open-present/?drive_id=1GCgo7T3Y4fpYgWqi_HihLJEIhg4-NVhq`
 * names a lesson in the teacher's Drive. It is a stopgap while the school
 * decides on the Drive app: the lesson is to be opened from the Google Drive
 * folder on this Mac, so that Save writes it back there and Drive syncs it.
 *
 * So far it only reads the link and says which file it names.
 */

import type { Addon } from '..';
import { askedFor } from './link';

const driveLink: Addon = ({ session }) => {
  const asked = askedFor(location.search);
  if (asked.kind === 'file') {
    session.showNotice(`This link is for the Google Drive file ${asked.id}. Opening it from Drive is not built yet.`);
  } else if (asked.kind === 'not-an-id') {
    session.showNotice(`This link’s drive_id, “${asked.given}”, is not a Google Drive file’s ID.`);
  }
  return () => {};
};

export default driveLink;
