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
 * Chrome gives every report to every tab that has opened the projector. Only
 * one may answer: a tab that is showing, in a window on the projector, with
 * the pen over it, and of two such windows the one in front. See
 * `projector.ts` and `pen-turns.ts`.
 *
 * Chrome's parts are looked up on `navigator` and `window` each time they are
 * wanted, and are described here only as far as they are used. So nothing
 * happens in a browser without them, and a test can put stand-ins there.
 */

import { EPSON, readPenReport } from './epson';
import type { PenNumber } from './epson';
import type { Sent, SentWith, Surface } from './pen-pointer';
import { PenRules } from './pen-rules';
import type { PenPlaced, PensDo } from './pen-rules';
import { PenTurns, isSaid } from './pen-turns';
import { cornerOf, measureCorner, placeInWindow, zoomOf } from './place';
import type { Magnified, Measured } from './place';
import { chooseProjector, findProjector, readChosen } from './projector';
import type { ChosenDisplays, Display } from './projector';

// ---- Chrome's parts, as far as they are used ----

/** Given with every listener, so that all of them go together when the pens are stopped. */
interface Until {
  signal: AbortSignal;
}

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
  addEventListener(type: 'inputreport', listener: (event: HidReportEvent) => void, until: Until): void;
}
interface Hid {
  getDevices(): Promise<HidDevice[]>;
  requestDevice(options: { filters: Array<{ vendorId: number }> }): Promise<HidDevice[]>;
  addEventListener(type: 'connect' | 'disconnect', listener: (event: { device: HidDevice }) => void, until: Until): void;
}
/** One of the Mac's displays, with how many of its own pixels it counts to one of the desktop's. */
interface DisplayOnDesktop extends Display {
  devicePixelRatio: number;
}
interface Displays {
  screens: DisplayOnDesktop[];
  currentScreen: DisplayOnDesktop;
  addEventListener?(type: 'screenschange' | 'currentscreenchange', listener: () => void, until: Until): void;
}

const hid = (): Hid | undefined => (navigator as Navigator & { hid?: Hid }).hid;
const displays = (): Promise<Displays> | undefined =>
  (window as Window & { getScreenDetails?: () => Promise<Displays> }).getScreenDetails?.();

/** True if a device says it is a pen: the projector's touch screen and its other parts do not. */
const isPen = (device: HidDevice): boolean =>
  device.vendorId === EPSON && device.collections.some((part) => part.usagePage === 0x0d && part.usage === 0x02);

/** Where the display the teacher chose as the projector is remembered, for every window on this Mac. */
const CHOSEN_KEY = 'openpresent.epson-pens.display';
/** What the windows of the app say to each other about the pens goes by this name. */
const CHANNEL = 'openpresent.epson-pens';

function chosenBefore(): ChosenDisplays {
  try {
    return readChosen(localStorage.getItem(CHOSEN_KEY));
  } catch {
    // Without the browser's storage nothing is remembered, and the projector is known only by its name.
    return {};
  }
}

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
export type Connected = 'both' | 'one' | 'none' | 'no-displays' | 'which-display' | 'alike-displays';

/** What the app does for the pens, and is told about them. */
interface PensNeed extends PensDo {
  /**
   * Told when the pens are there but cannot be placed, because Chrome has not
   * been allowed to say where the displays are. Only asking from a real click
   * can put that right, so the teacher has to be told.
   */
  unplaced(): void;
  /** Told when a pen is used and none of the displays is known to be the projector, the first time. */
  whichDisplay(): void;
  /** True for an element of the page area, where the lesson's page is shown and drawn on. */
  onPage(element: Element): boolean;
  /** Closes every open menu that a press on this element is outside of. */
  closeMenusOutside(target: Element | null): void;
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
  /** The displays the teacher has said are the projector. */
  #chosen = chosenBefore();
  /** True once the teacher has been told that no display is known to be the projector. */
  #toldWhichDisplay = false;
  /** What the app's other windows are told about the pens, and what they say. */
  readonly #channel = new BroadcastChannel(CHANNEL);
  readonly #turns = new PenTurns(crypto.randomUUID(), document.hasFocus() ? Date.now() : 0, (said) => this.#channel.postMessage(said));
  /** How far the page's corner is in from the window's, as a real mouse last said. */
  #measured: Measured | null = null;
  /** The keys held, which a mouse's events would carry and the pens' must too. */
  #keys = { shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
  /** When each pen was last heard of near the screen. */
  readonly #near = new Map<PenNumber, number>();
  /** Ends everything listened for: on the window, the projector, the displays and what Chrome allows. */
  readonly #stopping = new AbortController();

  constructor(does: PensNeed) {
    this.#does = does;
    // Only the page is rubbed out: a sweep that began over a button or a menu does nothing.
    this.#rules = new PenRules<Element>(this.#surface(), does, (from) => from != null && does.onPage(from));
    this.#listen();
  }

  /**
   * Stops for good: nothing more is taken from the pens, and nothing is
   * listened for anywhere, so that pens turned off and on again are listened
   * to once. Whatever a pen was in the middle of is given up. Chrome keeps
   * the projector open, which does no harm.
   */
  stop(): void {
    if (this.#stopping.signal.aborted) return;
    this.#lose();
    this.#leave();
    this.#stopping.abort();
    this.#channel.close();
    this.#near.clear();
  }

  /**
   * Takes up a projector the teacher has picked before, with nothing asked,
   * and any that is plugged in from now on. Call once, when the window opens.
   */
  async start(): Promise<void> {
    const usb = hid();
    if (!usb) return;
    const until = { signal: this.#stopping.signal };
    usb.addEventListener('connect', (event) => void this.#plugged([event.device]), until);
    usb.addEventListener(
      'disconnect',
      (event) => {
        if (!this.#opened.delete(event.device)) return;
        this.#lose();
        if (this.#opened.size === 0) this.#toldUnplaced = false;
      },
      until,
    );
    try {
      await this.#plugged(await usb.getDevices());
    } catch {
      // Without the pens the app still works, by mouse.
    }
  }

  /**
   * Asks Chrome for the projector, and then for where the displays are.
   * Chrome only allows this from a real click.
   *
   * @returns what came of it, or `null` if the pens were stopped meanwhile, as Chrome's list can stay open for as long as the teacher likes
   */
  async connect(): Promise<Connected | null> {
    const stopped = this.#stopping.signal;
    const usb = hid();
    if (!usb) return 'none';
    let picked: HidDevice[] = [];
    try {
      picked = await usb.requestDevice({ filters: [{ vendorId: EPSON }] });
    } catch {
      // Chrome's list was closed, or it would not show one.
    }
    if (stopped.aborted) return null;
    for (const device of picked) await this.#open(device);
    if (this.#opened.size === 0) return stopped.aborted ? null : 'none';
    const ready = await this.#ready(true);
    if (stopped.aborted) return null;
    if (!ready) return 'no-displays';
    const unknown = this.#chooseDisplay();
    if (unknown) return unknown;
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
    device.addEventListener('inputreport', (event) => this.#report(event), { signal: this.#stopping.signal });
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
    if (this.#opened.size === 0 || this.#stopping.signal.aborted) return false;
    if (!this.#displays && (asked || (await this.#mayAskForDisplays()))) await this.#findDisplays();
    if (this.#displays) {
      this.#toldUnplaced = false;
      return true;
    }
    if (!asked && !this.#toldUnplaced && !this.#stopping.signal.aborted) {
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
        status.addEventListener('change', () => void this.#ready(false), { signal: this.#stopping.signal });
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
    const until = { signal: this.#stopping.signal };
    found.addEventListener?.('screenschange', () => this.#lose(), until);
    found.addEventListener?.('currentscreenchange', () => this.#lose(), until);
  }

  /**
   * Makes sure it is known which display is the projector, as the teacher
   * asks for the pens. If none says so by its name, it is the one this window
   * is on, whichever was chosen before.
   *
   * @returns null once it is known, or why it is not
   */
  #chooseDisplay(): 'which-display' | 'alike-displays' | null {
    const all = this.#displays;
    if (!all) return 'which-display';
    if (findProjector(all.screens, {})) return null;
    const chosen = chooseProjector(all.currentScreen, all.screens, this.#chosen);
    if (chosen === 'alike') return 'alike-displays';
    // From the laptop's own display nothing is chosen, and what was chosen before still holds.
    if (chosen === 'own') return findProjector(all.screens, this.#chosen) ? null : 'which-display';
    this.#chosen = chosen;
    try {
      localStorage.setItem(CHOSEN_KEY, JSON.stringify(chosen));
    } catch {
      // It is known until this window closes.
    }
    return null;
  }

  /**
   * The display the projector shows, if the window is on it. The pens mean
   * nothing to a window on another display.
   */
  #projector(): DisplayOnDesktop | null {
    const all = this.#displays;
    if (!all) return null;
    const projector = findProjector(all.screens, this.#chosen);
    if (!projector) {
      if (!this.#toldWhichDisplay) {
        this.#toldWhichDisplay = true;
        this.#does.whichDisplay();
      }
      return null;
    }
    const here = all.currentScreen;
    return projector.left === here.left && projector.top === here.top ? projector : null;
  }

  /**
   * How much larger the page is shown than at 100%, read afresh each time:
   * the teacher may zoom or pinch between one report and the next.
   *
   * @param display the display the window is on
   */
  #magnified(display: DisplayOnDesktop): Magnified {
    const pinched = window.visualViewport;
    return {
      zoom: zoomOf(window.devicePixelRatio, display.devicePixelRatio),
      pinch: pinched?.scale ?? 1,
      pinchedLeft: pinched?.offsetLeft ?? 0,
      pinchedTop: pinched?.offsetTop ?? 0,
    };
  }

  #report(event: HidReportEvent): void {
    if (this.#stopping.signal.aborted) return;
    const report = readPenReport(event.reportId, event.data);
    if (!report) return;
    // A tab behind another hears the pens as well, and is not what the teacher is writing on.
    const projector = document.visibilityState === 'visible' ? this.#projector() : null;
    if (!projector) {
      this.#near.clear();
      this.#lose();
      this.#leave();
      // Placed or not, a pen that is touching now must lift before it is listened to here.
      this.#rules.elsewhere({ ...report, clientX: 0, clientY: 0 }, performance.now());
      return;
    }
    const now = performance.now();
    if (report.inRange) this.#near.set(report.pen, now);
    else this.#near.delete(report.pen);
    // The window is looked at afresh for every report, so one that has gone fullscreen or been zoomed is placed at once.
    const magnified = this.#magnified(projector);
    const [clientX, clientY] = placeInWindow(report.x, report.y, projector, cornerOf(window, magnified.zoom, this.#measured), magnified);
    const pen: PenPlaced = { pen: report.pen, tip: report.tip, barrel: report.barrel, inRange: report.inRange, clientX, clientY };
    const busy = (): boolean => this.#rules.busy === pen.pen;
    // What was begun in the window may be carried out of it, as with a mouse.
    const over = busy() || (clientX >= 0 && clientY >= 0 && clientX < window.innerWidth && clientY < window.innerHeight);
    if (over) this.#turns.over(pen.pen, busy(), now);
    if (over && this.#turns.ours(pen.pen, now)) {
      this.#rules.take(pen, now);
      this.#turns.over(pen.pen, busy(), now);
    } else {
      if (busy()) this.#lose();
      this.#rules.elsewhere(pen, now);
    }
    if (!over || !pen.inRange) this.#turns.gone(pen.pen);
    this.#setAlarm();
  }

  /** Tells the app's other windows that no pen is over this one. */
  #leave(): void {
    this.#turns.gone(1);
    this.#turns.gone(2);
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
      // A real mouse says exactly where the page's corner is on the desktop, wherever it came from. What an event
      // that does not say leaves standing is what the last one said.
      const display = this.#displays?.currentScreen;
      if (display) this.#measured = measureCorner(event, window, this.#magnified(display)) ?? this.#measured;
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
    window.addEventListener('focus', () => this.#turns.cameToFront(Date.now()), { signal });
    // Another tab is in front of this one now, and what a pen was in the middle of here is over.
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.visibilityState === 'visible') return;
        this.#near.clear();
        this.#lose();
        this.#leave();
      },
      { signal },
    );
    // The projector may be chosen in another window.
    window.addEventListener(
      'storage',
      (event) => {
        if (event.key === CHOSEN_KEY || event.key === null) this.#chosen = chosenBefore();
      },
      { signal },
    );
    this.#channel.addEventListener(
      'message',
      (event: MessageEvent<unknown>) => {
        if (!isSaid(event.data)) return;
        const now = performance.now();
        this.#turns.heard(event.data, now);
        // Two windows may both have begun before either heard the other. One of them gives it up.
        const busy = this.#rules.busy;
        if (busy !== null && !this.#turns.ours(busy, now)) this.#lose();
      },
      { signal },
    );
    // Another app, or another window, has come to the front. The pens go on working, as this window may still be what
    // the projector shows. But the Mac's attention has moved, and a stroke under way is ended where it had reached
    // and kept, with the pen to lift before it starts another.
    window.addEventListener(
      'blur',
      () => {
        // A key let go while another window is in front is never heard of.
        this.#keys = { shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
        this.#rules.cutShort();
        this.#setAlarm();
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
      steadies: (target) => !this.#does.onPage(target),
      // A menu closes when something else is pressed. Chrome does that only for a real mouse.
      pressing: (target) => this.#does.closeMenusOutside(target),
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
