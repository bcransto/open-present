import type { LessonObject } from '../format';
import { CROP_HANDLES, cropDragged, cropHandleAt, edit, findObject, mirroredAcross, pointInPicture, wholeGroups, wholePictureOf } from '../model';
import { CropFrame } from '../view/crop-frame';
import type { PageView } from '../view/page-view';
import { DRAG_THRESHOLD } from './follow';
import type { Drawing, Gesture, PagePointer, Workspace } from './types';

/**
 * Cropping a picture on the page, which a double-click on it with the Select
 * tool starts. It is made over several presses, as a polygon is drawn corner
 * by corner, so it is a `Drawing` and is followed as one: Return finishes it,
 * Esc drops it with the picture as it was, and Esc while a handle is held
 * drops that drag alone.
 *
 * It ends one more way, which a polygon does not: it is kept by whatever else
 * is done. A press anywhere but on the picture keeps it, and so does anything
 * that finishes a text box being typed in, such as turning the page, saving
 * or going to Teach. The window is told of it for that: see
 * `Workspace.beginCropping`.
 *
 * Nothing reaches the lesson until it is kept. Then the whole of it, however
 * many handles were dragged, is one step that can be undone, or none if the
 * part that shows is the one that did.
 *
 * Where the whole picture is, what a drag of a handle shows, and what is
 * saved are the model's to say: see `model/crop`.
 *
 * @param over for the cropping to call when it is ended by anything but Return or Esc, before it changes the lesson
 * @returns `null` if there is nothing to crop: it is no picture, or its file is not there to be seen
 */
export function cropPicture(workspace: Workspace, view: PageView, chosen: LessonObject, over: () => void): Drawing | null {
  // A number typed for the picture and not yet applied is applied as its field loses the keyboard. So before the picture is looked up.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  const page = workspace.page;
  const picture = findObject(page, chosen.id);
  const whole = picture && wholePictureOf(picture);
  const file = view.objects.pictureDrawnFor(chosen.id);
  if (!whole || !file) return null;

  let shows = whole.shows;
  const frame = new CropFrame(view.surface, whole, file, mirroredAcross(picture));

  const close = (): void => {
    window.removeEventListener('pointerdown', onPressElsewhere, true);
    window.removeEventListener('focusin', onFocusElsewhere, true);
    frame.destroy();
    workspace.endCropping();
  };
  /** Saves the crop. The picture alone is left selected, as it is while it is cropped, for whatever is done to it next. */
  const keep = (): void => {
    // First, so that a handle still held lets go and leaves the part that shows as it was before that drag.
    over();
    close();
    const command = edit.cropPicture(page, picture, shows, view.measureText, workspace.locks);
    if (command) workspace.run(command);
  };
  /** Selects what a click on the picture would: the picture, and its group if it is in one. */
  const selectAsClicked = (): void => workspace.select(wholeGroups(workspace.page, [picture.id], workspace.locks));

  // A press on the page area comes to `press`. One on a panel or a button is heard here, before what it is on hears it.
  const onPressElsewhere = (event: PointerEvent): void => {
    if (event.button === 0 && !(event.target instanceof Node && view.viewport.contains(event.target))) keep();
  };
  // The keyboard can go elsewhere with no press, by Tab. What it would then type or press is not for the crop.
  const onFocusElsewhere = (event: FocusEvent): void => {
    if (event.target !== frame.element) keep();
  };
  window.addEventListener('pointerdown', onPressElsewhere, true);
  window.addEventListener('focusin', onFocusElsewhere, true);
  workspace.beginCropping({ commit: keep }, picture.id);

  return {
    press(pointer: PagePointer): Gesture | void {
      const handle = CROP_HANDLES.find((name) => name === pointer.handle);
      if (handle) {
        const before = shows;
        // As with a resize: the handle stays as far from the pointer as it was when pressed.
        const [pressedX, pressedY] = pointInPicture(whole, pointer.point);
        const [heldX, heldY] = cropHandleAt(before, handle);
        let dragged = false;
        const dragTo = (event: PointerEvent): void => {
          if (!dragged && Math.hypot(event.clientX - pointer.clientX, event.clientY - pointer.clientY) < DRAG_THRESHOLD) return;
          dragged = true;
          const [x, y] = pointInPicture(whole, view.pagePoint(event.clientX, event.clientY));
          shows = cropDragged(whole, before, handle, [heldX + x - pressedX, heldY + y - pressedY]);
          frame.show(shows);
        };
        return {
          move: dragTo,
          up: dragTo,
          cancel() {
            shows = before;
            frame.show(shows);
          },
        };
      }
      // A press on the rest of the picture, what is cropped away included, is most likely a handle missed.
      const [x, y] = pointInPicture(whole, pointer.point);
      if (x >= 0 && y >= 0 && x <= whole.width && y <= whole.height) return;
      keep();
      selectAsClicked();
    },
    finish() {
      keep();
      selectAsClicked();
    },
    cancel(why) {
      close();
      if (why === 'let-go') selectAsClicked();
    },
  };
}
