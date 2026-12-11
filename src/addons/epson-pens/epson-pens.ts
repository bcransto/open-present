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
import type { Sent, SentWith, Surface } from './pen-pointer';
import { PenRules } from './pen-rules';
import type { PensDo } from './pen-rules';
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
  addEventListener?(type: 'screenschange' | 'currentscreenchange', listener: () => void): void;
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

/**
 * How long, in milliseconds, after a pen was last heard of near the screen
 * the real mouse is still not listened to. A pen in range reports about a
 * hundred times a second.
 */
const PEN_AT_THE_SCREEN = 150;
/** Everything a mouse sends that the app or Chrome acts on. */
const FROM_A_MOUSE = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'mousedown',
  'mousemove',
  'mouseup',
  'click',
  'dblclick',
  'auxclick',
  'contextmenu',
] as const;
/**
 * What a mouse sends when it is let go. These are always let through: a drag
 * the mouse began before a pen came near must be able to end, or the page
 * would wait for its end for good and take no press from a pen meanwhile.
 * With no press before them they do nothing.
 */
const LETTING_GO: readonly string[] = ['pointerup', 'pointercancel', 'mouseup'];

/** What came of asking Chrome for the projector. */
export type Connected = 'both' | 'one' | 'none' | 'no-displays';

/** What the app does for the pens, and is told about them. */
export interface PensNeed extends PensDo {
  /**
   * Told when the pens are there but cannot be placed, because Chrome has not
   * been allowed to say where the displays are. Only asking from a real click
   * can put that right, so the teacher has to be told.
   */
  unplaced(): void;
}

export class EpsonPens {
  readonly #does: PensNeed;
  readonly #rules: PenRules<Element>;
  /** The clock the rules asked to be woken by, and the time it is set for. */
  #alarm: { timer: ReturnType<typeof setTimeout>; at: number } | null = null;
  readonly #opened = new Set<HidDevice>();
  #displays: Displays | null = null;
  /** True once the teacher has been told the pens cannot be placed, until they can be or are unplugged. */
  #toldUnplaced = false;
  #watchingPermission = false;
  /** Where the window's corner was last known to be exactly, and where the window was then. */
  #corner: { at: DesktopPoint; screenX: number; screenY: number } | null = null;
  /** The keys held, which a mouse's events would carry and the pens' must too. */
  #keys = { shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
  /** When each pen was last heard of near the screen. */
  readonly #near = new Map<PenNumber, number>();
  /** Ends everything listened for on the window. */
  readonly #stopping = new AbortController();

  constructor(does: PensNeed) {
    this.#does = does;
    // Only the page is rubbed out: a sweep that began over a button or a menu does nothing.
    this.#rules = new PenRules<Element>(this.#surface(), does, (from) => from?.closest('.op-viewport') != null);
    this.#listen();
  }

  /**
   * Stops for good: nothing more is taken from the pens, and nothing is
   * listened for on the window. Whatever a pen was in the middle of is given
   * up. Chrome keeps the projector open, which does no harm.
   */
  stop(): void {
    if (this.#stopping.signal.aborted) return;
    this.#lose();
    this.#stopping.abort();
    this.#near.clear();
  }

  /**
   * Takes up a projector the teacher has picked before, with nothing asked,
   * and any that is plugged in from now on. Call once, when the window opens.
   */
  async start(): Promise<void> {
    const usb = hid();
    if (!usb) return;
    usb.addEventListener('connect', (event) => void this.#plugged([event.device]));
    usb.addEventListener('disconnect', (event) => {
      if (!this.#opened.delete(event.device)) return;
      this.#lose();
      if (this.#opened.size === 0) this.#toldUnplaced = false;
    });
    try {
      await this.#plugged(await usb.getDevices());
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
    if (!(await this.#ready(true))) return 'no-displays';
    return this.#opened.size >= 2 ? 'both' : 'one';
  }

  /** Takes up pens that are there with nothing asked: at the start, and when the projector is plugged in. */
  async #plugged(devices: HidDevice[]): Promise<void> {
    for (const device of devices) await this.#open(device);
    await this.#ready(false);
  }

  async #open(device: HidDevice): Promise<void> {
    if (!isPen(device) || this.#opened.has(device)) return;
    try {
      if (!device.opened) await device.open();
    } catch {
      return;
    }
    this.#opened.add(device);
    device.addEventListener('inputreport', (event) => this.#report(event));
  }

  /**
   * Makes ready for the pens that are open, however they came to be: finds
   * where the displays are, if that is not known yet. Every way of taking up
   * a pen ends here.
   *
   * @param asked true if this follows a real click, when Chrome may ask the teacher to allow it
   * @returns true if the pens can be placed
   */
  async #ready(asked: boolean): Promise<boolean> {
    if (this.#opened.size === 0) return false;
    if (!this.#displays && (asked || (await this.#mayAskForDisplays()))) await this.#findDisplays();
    if (this.#displays) {
      this.#toldUnplaced = false;
      return true;
    }
    if (!asked && !this.#toldUnplaced) {
      this.#toldUnplaced = true;
      this.#does.unplaced();
    }
    return false;
  }

  async #mayAskForDisplays(): Promise<boolean> {
    try {
      const status = await navigator.permissions.query({ name: 'window-management' as PermissionName });
      // If it is allowed later, in Chrome's own settings, the pens are made ready then.
      if (!this.#watchingPermission && typeof status.addEventListener === 'function') {
        this.#watchingPermission = true;
        status.addEventListener('change', () => void this.#ready(false));
      }
      return status.state === 'granted';
    } catch {
      return false;
    }
  }

  /**
   * Asks Chrome where the displays are. What it gives is kept up to date by
   * Chrome itself as displays come and go and the window moves between them.
   */
  async #findDisplays(): Promise<void> {
    if (this.#displays) return;
    let found: Displays | null = null;
    try {
      found = (await displays()) ?? null;
    } catch {
      // Not allowed.
    }
    if (!found || this.#displays) return;
    this.#displays = found;
    // A pen in the middle of something when the displays change is not where it was taken to be.
    found.addEventListener?.('screenschange', () => this.#lose());
    found.addEventListener?.('currentscreenchange', () => this.#lose());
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
    if (this.#stopping.signal.aborted) return;
    const report = readPenReport(event.reportId, event.data);
    if (!report) return;
    const projector = this.#projector();
    if (!projector) {
      this.#near.clear();
      this.#lose();
      return;
    }
    const now = performance.now();
    if (report.inRange) this.#near.set(report.pen, now);
    else this.#near.delete(report.pen);
    const [clientX, clientY] = placeInWindow(report.x, report.y, projector, this.#windowCorner());
    this.#rules.take({ pen: report.pen, tip: report.tip, barrel: report.barrel, inRange: report.inRange, clientX, clientY }, now);
    this.#setAlarm();
  }

  /**
   * A pen held still may send nothing, so what the clock alone brings about,
   * a long press and a pen gone silent, is asked for by the clock.
   */
  #setAlarm(): void {
    const at = this.#rules.wakeAt;
    if (this.#alarm?.at === at) return;
    if (this.#alarm) clearTimeout(this.#alarm.timer);
    this.#alarm = null;
    if (at === null) return;
    const timer = setTimeout(() => {
      this.#alarm = null;
      this.#rules.wake(performance.now());
      this.#setAlarm();
    }, Math.max(0, at - performance.now()));
    this.#alarm = { timer, at };
  }

  /** Gives up whatever the pens were in the middle of. */
  #lose(): void {
    this.#rules.lose();
    this.#setAlarm();
  }

  /** True if a pen was near the screen a moment ago. */
  #penAtTheScreen(now: number): boolean {
    for (const at of this.#near.values()) if (now - at <= PEN_AT_THE_SCREEN) return true;
    return false;
  }

  /**
   * Watches the real mouse and keyboard, for what only they can say, and
   * keeps the real mouse out of the way while a pen is at the screen.
   *
   * On the Mac this was made for, the Mac makes no pointer of its own from
   * the pens, because Epson's driver is there. On a Mac without that driver
   * it does: a cursor follows the pen, in the wrong place, and presses when
   * the pen does. The page would then be pressed twice, once here and once
   * there. So while a pen is at the screen nothing from a real mouse reaches
   * the page. It is listened for first of all, on the window, so that no
   * part of the app hears of it. The cursor still moves, and still presses
   * whatever it is over outside this window: nothing here can stop that.
   *
   * A real mouse being let go is the one thing let through, so that a drag
   * it began before the pen came near is ended.
   */
  #listen(): void {
    const signal = this.#stopping.signal;
    const mouse = (event: MouseEvent): void => {
      if (!event.isTrusted) return;
      // Any real mouse event says exactly where the window's corner is on the desktop, wherever it came from.
      this.#corner = {
        at: { x: event.screenX - event.clientX, y: event.screenY - event.clientY },
        screenX: window.screenX,
        screenY: window.screenY,
      };
      // A finger on a touch screen is not a mouse, and is let through.
      if ((event as PointerEvent).pointerType === 'touch' || LETTING_GO.includes(event.type)) return;
      if (!this.#penAtTheScreen(performance.now())) return;
      event.stopImmediatePropagation();
      event.preventDefault();
    };
    for (const type of FROM_A_MOUSE) window.addEventListener(type, mouse, { capture: true, signal });
    const keys = (event: KeyboardEvent): void => {
      this.#keys = { shiftKey: event.shiftKey, altKey: event.altKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey };
    };
    window.addEventListener('keydown', keys, { capture: true, signal });
    window.addEventListener('keyup', keys, { capture: true, signal });
    // A key let go while another window is in front is never heard of.
    window.addEventListener(
      'blur',
      () => {
        this.#keys = { shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
      },
      { signal },
    );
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
