/**
 * The Epson projector's pens, joined to the page.
 *
 * Chrome can read the projector's USB reports directly (WebHID), once the
 * teacher has picked the projector from Chrome's list. Each report says where
 * a pen is on the projected picture. That is placed in the window, and what a
 * mouse would have sent from there is sent to the page: see `pen-pointer.ts`.
 *
 * Two things are needed from Chrome, and it asks the teacher for each once:
 * the projector itself, and where the Mac's displays are, so that the
 * projector's picture can be found on the desktop.
 *
 * Chrome's parts are looked up on `navigator` and `window` each time they are
 * wanted, and are described here only as far as they are used. So nothing
 * happens in a browser without them, and a test can put stand-ins there.
 */

import { EPSON, readPenReport } from './epson';
import type { PenNumber } from './epson';
import { LONG_PRESS, PenButton } from './pen-button';
import type { ButtonDid } from './pen-button';
import { PenPointer } from './pen-pointer';
import type { Sent, SentWith, Surface } from './pen-pointer';
import { guessCorner, placeInWindow } from './place';
import type { DesktopPoint, DisplayBox } from './place';

// ---- Chrome's parts, as far as they are used ----

interface HidCollection {
  usagePage?: number;
  usage?: number;
}
interface HidReportEvent {
  reportId: number;
  data: DataView;
}
interface HidDevice {
  vendorId: number;
  opened: boolean;
  collections: HidCollection[];
  open(): Promise<void>;
  addEventListener(type: 'inputreport', listener: (event: HidReportEvent) => void): void;
}
interface Hid {
  getDevices(): Promise<HidDevice[]>;
  requestDevice(options: { filters: Array<{ vendorId: number }> }): Promise<HidDevice[]>;
  addEventListener(type: 'connect' | 'disconnect', listener: (event: { device: HidDevice }) => void): void;
}
interface Display extends DisplayBox {
  label: string;
}
interface Displays {
  screens: Display[];
  currentScreen: Display;
}

const hid = (): Hid | undefined => (navigator as Navigator & { hid?: Hid }).hid;
const displays = (): Promise<Displays> | undefined =>
  (window as Window & { getScreenDetails?: () => Promise<Displays> }).getScreenDetails?.();

/** True if a device says it is a pen: the projector's touch screen and its other parts do not. */
const isPen = (device: HidDevice): boolean =>
  device.vendorId === EPSON && device.collections.some((part) => part.usagePage === 0x0d && part.usage === 0x02);

/** The pens' pointers are numbered from here, well clear of the mouse and of fingers. */
const FIRST_POINTER_ID = 9001;
/** A pen has no pressure worth the name, so it draws as a mouse does. This is `NO_PRESSURE` in the model. */
const PRESSURE = 0.5;

/** What came of asking Chrome for the projector. */
export type Connected = 'both' | 'one' | 'none' | 'no-displays';

/** What the app does for the pens, beyond taking their presses as a mouse's. */
export interface PensDo {
  /** Told which pen it is just before that pen presses anything. */
  press(pen: PenNumber): void;
  /**
   * Told true when a pen starts to be swept over the page with its button
   * held, and false once the button is let go. Between the two the pen rubs
   * out.
   */
  erasing(on: boolean): void;
  /** Told when a pen's button was clicked, or held with the pen kept still. */
  button(did: ButtonDid): void;
}

export class EpsonPens {
  readonly #does: PensDo;
  readonly #pointer: PenPointer<Element>;
  readonly #button = new PenButton();
  #erasing = false;
  #longPress: ReturnType<typeof setTimeout> | null = null;
  readonly #opened = new Set<HidDevice>();
  #displays: Displays | null = null;
  /** Where the window's corner was last known to be exactly, and where the window was then. */
  #corner: { at: DesktopPoint; screenX: number; screenY: number } | null = null;
  /** The keys held, which a mouse's events would carry and the pens' must too. */
  #keys = { shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
  #listening = false;

  constructor(does: PensDo) {
    this.#does = does;
    this.#pointer = new PenPointer<Element>(this.#surface(), (pen) => this.#does.press(pen));
  }

  /** True if this browser can read the pens at all. Only Chrome can. */
  static get possible(): boolean {
    return hid() !== undefined;
  }

  /**
   * Takes up a projector the teacher has picked before, with nothing asked.
   * Call once, when the window opens.
   */
  async start(): Promise<void> {
    const usb = hid();
    if (!usb) return;
    usb.addEventListener('connect', (event) => void this.#open(event.device));
    usb.addEventListener('disconnect', (event) => {
      if (this.#opened.delete(event.device)) this.#lose();
    });
    try {
      for (const device of await usb.getDevices()) await this.#open(device);
      // Chrome only says where the displays are without asking if it has been allowed to before.
      if (this.#opened.size > 0 && (await this.#mayAskForDisplays())) await this.#findDisplays();
    } catch {
      // Without the pens the app still works, by mouse.
    }
  }

  /**
   * Asks Chrome for the projector, and then for where the displays are.
   * Chrome only allows this from a real click.
   */
  async connect(): Promise<Connected> {
    const usb = hid();
    if (!usb) return 'none';
    let picked: HidDevice[] = [];
    try {
      picked = await usb.requestDevice({ filters: [{ vendorId: EPSON }] });
    } catch {
      // Chrome's list was closed, or it would not show one.
    }
    for (const device of picked) await this.#open(device);
    if (this.#opened.size === 0) return 'none';
    if (!(await this.#findDisplays())) return 'no-displays';
    return this.#opened.size >= 2 ? 'both' : 'one';
  }

  async #open(device: HidDevice): Promise<void> {
    if (!isPen(device) || this.#opened.has(device)) return;
    try {
      if (!device.opened) await device.open();
    } catch {
      return;
    }
    this.#opened.add(device);
    this.#listen();
    device.addEventListener('inputreport', (event) => this.#report(event));
  }

  async #mayAskForDisplays(): Promise<boolean> {
    try {
      const status = await navigator.permissions.query({ name: 'window-management' as PermissionName });
      return status.state === 'granted';
    } catch {
      return false;
    }
  }

  async #findDisplays(): Promise<boolean> {
    try {
      this.#displays = (await displays()) ?? null;
    } catch {
      this.#displays = null;
    }
    return this.#displays !== null;
  }

  /**
   * The display the projector shows, if the window is on it. The pens mean
   * nothing to a window on another display.
   */
  #projector(): Display | null {
    const all = this.#displays;
    if (!all) return null;
    const here = all.currentScreen;
    const projector = all.screens.find((screen) => /epson/i.test(screen.label)) ?? here;
    return projector.left === here.left && projector.top === here.top ? projector : null;
  }

  /** Where the window's own top-left corner is on the desktop. */
  #windowCorner(): DesktopPoint {
    const known = this.#corner;
    if (!known) return guessCorner(window);
    // If the window has been moved since, with no mouse over it to say so, it is taken to have moved whole.
    return { x: known.at.x + window.screenX - known.screenX, y: known.at.y + window.screenY - known.screenY };
  }

  #report(event: HidReportEvent): void {
    const report = readPenReport(event.reportId, event.data);
    if (!report) return;
    const projector = this.#projector();
    if (!projector) {
      this.#lose();
      return;
    }
    const now = performance.now();
    const [clientX, clientY] = placeInWindow(report.x, report.y, projector, this.#windowCorner());
    const placed = { pen: report.pen, inRange: report.inRange, clientX, clientY };

    // A button pressed part way through a stroke is let be, and the stroke goes on.
    if (this.#pointer.pressed && !this.#erasing && report.tip) {
      this.#pointer.take({ ...placed, tip: true }, now);
      return;
    }

    const did = this.#button.take({ ...placed, barrel: report.barrel }, now);
    if (did === 'drag') this.#erase(report.pen, now);
    if (this.#erasing) {
      // The pen rubs out for as long as its button is held, touching the screen or not.
      this.#pointer.take({ ...placed, tip: this.#button.dragging }, now);
      if (!this.#pointer.pressed) this.#erased();
    } else if (!this.#button.held) {
      this.#pointer.take({ ...placed, tip: report.tip }, now);
    } else {
      // With its button held the projector says the tip is down, touching or not, so it is not believed.
      this.#pointer.take({ ...placed, tip: false }, now);
    }
    if (did === 'click' || did === 'long') this.#does.button(did);
    this.#watchButton();
  }

  /**
   * Starts rubbing out, from where the pen was when its button was pressed.
   * Only the page is rubbed out: a sweep that began over a button or a menu
   * does nothing.
   */
  #erase(pen: PenNumber, now: number): void {
    const from = this.#button.from;
    if (!from || !document.elementFromPoint(from.clientX, from.clientY)?.closest('.op-viewport')) return;
    this.#erasing = true;
    this.#does.erasing(true);
    this.#pointer.take({ pen, tip: true, inRange: true, ...from }, now);
  }

  /**
   * A pen held still sends nothing, so a button held with it is asked about
   * by the clock, and a long press is known the moment it becomes one.
   */
  #watchButton(): void {
    if (!this.#button.held) {
      if (this.#longPress !== null) clearTimeout(this.#longPress);
      this.#longPress = null;
      return;
    }
    if (this.#longPress !== null) return;
    this.#longPress = setTimeout(() => {
      this.#longPress = null;
      const did = this.#button.due(performance.now());
      if (did) this.#does.button(did);
    }, LONG_PRESS);
  }

  #erased(): void {
    this.#erasing = false;
    this.#does.erasing(false);
  }

  /** Gives up whatever the pens were in the middle of. */
  #lose(): void {
    this.#pointer.lose();
    this.#button.lose();
    this.#watchButton();
    if (this.#erasing) this.#erased();
  }

  /** Watches the real mouse and keyboard, for what only they can say. */
  #listen(): void {
    if (this.#listening) return;
    this.#listening = true;
    // Any real mouse event says exactly where the window's corner is on the desktop.
    const mouse = (event: PointerEvent): void => {
      if (!event.isTrusted) return;
      this.#corner = {
        at: { x: event.screenX - event.clientX, y: event.screenY - event.clientY },
        screenX: window.screenX,
        screenY: window.screenY,
      };
    };
    window.addEventListener('pointermove', mouse, true);
    window.addEventListener('pointerdown', mouse, true);
    const keys = (event: KeyboardEvent): void => {
      this.#keys = { shiftKey: event.shiftKey, altKey: event.altKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey };
    };
    window.addEventListener('keydown', keys, true);
    window.addEventListener('keyup', keys, true);
    // A key let go while another window is in front is never heard of.
    window.addEventListener('blur', () => {
      this.#keys = { shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
    });
  }

  /** The page, as the pens' pointer needs it. */
  #surface(): Surface<Element> {
    return {
      under: (clientX, clientY) => document.elementFromPoint(clientX, clientY),
      shared: (a, b) => {
        for (let element: Element | null = a; element; element = element.parentElement) {
          if (element.contains(b)) return element;
        }
        return null;
      },
      // The page is drawn on, and what is drawn should start where the pen does. Everything else is tapped or dragged.
      steadies: (target) => target.closest('.op-viewport') === null,
      pressing: (target) => {
        // A menu closes when something else is pressed. Chrome does that only for a real mouse.
        for (const menu of document.querySelectorAll<HTMLElement>('[popover]:popover-open')) {
          const opener = menu.id === '' ? null : target?.closest(`[popovertarget="${CSS.escape(menu.id)}"]`);
          if (!(target && menu.contains(target)) && !opener) menu.hidePopover();
        }
      },
      send: (type, target, how) => this.#send(type, target, how),
    };
  }

  #send(type: Sent, target: Element | null, how: SentWith): void {
    const to: EventTarget = target ?? document;
    const common: MouseEventInit = {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: how.clientX,
      clientY: how.clientY,
      button: type === 'pointermove' ? -1 : 0,
      buttons: how.pressed ? 1 : 0,
      ...this.#keys,
    };
    const pointer: PointerEventInit = {
      ...common,
      pointerId: FIRST_POINTER_ID + how.pen - 1,
      pointerType: 'pen',
      isPrimary: true,
      pressure: how.pressed ? PRESSURE : 0,
    };
    if (type === 'dblclick') {
      to.dispatchEvent(new MouseEvent(type, { ...common, detail: 2 }));
      return;
    }
    if (type === 'click') {
      // A button that is greyed out is not clicked.
      if (target?.closest(':disabled')) return;
      to.dispatchEvent(new PointerEvent(type, { ...pointer, detail: 1 }));
      return;
    }
    const taken = to.dispatchEvent(new PointerEvent(type, pointer));
    if (type !== 'pointerdown' || !taken) return;
    // A mouse's press also sends `mousedown`, which some buttons stop so that
    // the text being typed keeps its place. Unless one does, a press takes
    // the keyboard away from a box being typed in, as a mouse's would.
    const kept = !to.dispatchEvent(new MouseEvent('mousedown', { ...common, detail: 1 }));
    const typing = document.activeElement;
    if (!kept && typing instanceof HTMLElement && typing !== document.body && !(target && typing.contains(target))) typing.blur();
  }
}
