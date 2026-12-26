import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { writeLessonFile } from '../../src/format';
import { revealerLesson } from '../helpers/revealer';
import { fakeDisk } from './helpers/disk';
import { classInk, counter, expectTool, openLessonFile, placeOf, prep, sheet, stroke, teach, toolButton, viewport } from './helpers/page';

/**
 * An Epson projector's pens reach the app as USB reports that Chrome reads,
 * and no test can plug a projector in. So Chrome's part is replaced with a
 * stand-in that the test feeds reports to: two pens already picked, and one
 * display that the projector shows. Everything from the report onwards is the
 * app's real code: reading the bytes, placing the pen in the window, and
 * sending the page what a mouse would have.
 *
 * The stand-in display is laid out so that a pen's own numbers are pixels of
 * the window, which lets a test say where a pen is as it would a mouse.
 *
 * The pens are an add-on, which is off until it is turned on. The stand-in
 * has it turned on already, as a Mac it was turned on at before would.
 *
 * A test can have the window open with the add-on off, the projector
 * unplugged, or Chrome not allowed to see the displays, by calling
 * `openedWith` after this.
 *
 * Call before the page is loaded.
 */
async function fakeProjector(page: Page): Promise<void> {
  await page.addInitScript(() => {
    /**
     * Everything the app is listening for on Chrome's parts, by what it is listened for on and its kind. Each part
     * takes listeners and lets go of them as Chrome's own do: by being asked to, or when the signal given with one
     * is aborted.
     */
    type Listener = (event: never) => void;
    const listening = new Map<string, Set<Listener>>();
    const heardBy = (name: string): Set<Listener> => listening.get(name) ?? listening.set(name, new Set()).get(name)!;
    const listenedTo = (on: string) => ({
      addEventListener(type: string, listener: Listener, options?: { signal?: AbortSignal }) {
        if (options?.signal?.aborted) return;
        heardBy(`${on} ${type}`).add(listener);
        options?.signal?.addEventListener('abort', () => heardBy(`${on} ${type}`).delete(listener));
      },
      removeEventListener: (type: string, listener: Listener) => void heardBy(`${on} ${type}`).delete(listener),
    });
    const tell = (name: string, event: unknown): void => {
      for (const listener of [...heardBy(name)]) (listener as (event: unknown) => void)(event);
    };
    // What is listened for on the window and the document, by the app and the add-on alike, is counted too, and the
    // channels open between windows: the add-on's share of them is what goes when it is turned off.
    const onPage = new Map<EventTarget, Set<string>>([
      [window, new Set()],
      [document, new Set()],
    ]);
    const numbered = new WeakMap<object, number>();
    let listenersSeen = 0;
    const keyOf = (type: string, listener: object, options: unknown): string => {
      if (!numbered.has(listener)) numbered.set(listener, (listenersSeen += 1));
      const capture = typeof options === 'boolean' ? options : !!(options as { capture?: boolean } | undefined)?.capture;
      return `${type} ${capture} ${numbered.get(listener)}`;
    };
    const { addEventListener, removeEventListener } = EventTarget.prototype;
    EventTarget.prototype.addEventListener = function (type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
      const counted = onPage.get(this);
      const signal = typeof options === 'object' ? options.signal : undefined;
      if (counted && listener && !signal?.aborted) {
        const key = keyOf(type, listener, options);
        counted.add(key);
        signal?.addEventListener('abort', () => counted.delete(key));
      }
      addEventListener.call(this, type, listener, options);
    };
    EventTarget.prototype.removeEventListener = function (type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) {
      if (listener) onPage.get(this)?.delete(keyOf(type, listener, options));
      removeEventListener.call(this, type, listener, options);
    };
    let channels = 0;
    window.BroadcastChannel = class extends BroadcastChannel {
      #open = true;
      constructor(name: string) {
        super(name);
        channels += 1;
      }
      override close(): void {
        if (this.#open) channels -= 1;
        this.#open = false;
        super.close();
      }
    };

    const pen = (reportId: number) => ({
      vendorId: 0x04b8,
      opened: false,
      // A pen, as the projector describes one.
      collections: [{ usagePage: 0x0d, usage: 0x02 }],
      async open() {
        this.opened = true;
      },
      ...listenedTo(`pen ${reportId}`),
    });
    const devices = [pen(1), pen(2)];

    // Where the window's corner is on the desktop, found as the app finds it, so the two agree.
    let corner: { x: number; y: number } | null = null;
    const mouse = (event: PointerEvent): void => {
      if (event.isTrusted) corner = { x: event.screenX - event.clientX, y: event.screenY - event.clientY };
    };
    window.addEventListener('pointermove', mouse, true);
    window.addEventListener('pointerdown', mouse, true);
    const guess = () => ({
      x: window.screenX + (window.outerWidth - window.innerWidth) / 2,
      y: window.screenY + window.outerHeight - window.innerHeight,
    });
    /** The zoom the page is made out to be at: see `zoom` below. */
    let zoomed = 1;
    // The display starts at the window's corner and is as many pixels each way as a pen counts to.
    const display = {
      label: 'EPSON PJ',
      get left() {
        return zoomed === 1 ? (corner ?? guess()).x : window.screenX;
      },
      get top() {
        return zoomed === 1 ? (corner ?? guess()).y : window.screenY;
      },
      width: 32767,
      height: 32767,
      // As many of its own pixels to one of the desktop's as the window counts to one of the page's, at 100%.
      get devicePixelRatio() {
        return window.devicePixelRatio / zoomed;
      },
    };

    // The Mac's own display, beside the projector, for a test that asks for one.
    const own = { label: 'Built-in Display', left: -5000, top: 0, width: 1470, height: 956, devicePixelRatio: 2, isPrimary: true, isInternal: true };
    const unnamed = localStorage.getItem('projector.unnamed') !== null;
    if (unnamed) display.label = '';

    // How the window is to open, which lasts through a reload.
    if (sessionStorage.getItem('projector.addonOff') === null) localStorage.setItem('openpresent.addons', '["epson-pens"]');
    else if (sessionStorage.getItem('projector.addonOff') === '1') {
      // Off only as the window first opens: what the test then turns on stays on through a reload.
      localStorage.removeItem('openpresent.addons');
      sessionStorage.setItem('projector.addonOff', 'was');
    }
    const unplugged = sessionStorage.getItem('projector.unplugged') !== null;
    const allowed = sessionStorage.getItem('projector.displaysRefused') === null;
    const state = { placed: false, plugged: !unplugged };
    Object.defineProperty(navigator, 'hid', {
      value: { getDevices: async () => (state.plugged ? devices : []), requestDevice: async () => devices, ...listenedTo('usb') },
    });
    const query = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = (wanted) =>
      (wanted.name as string) === 'window-management'
        ? Promise.resolve({ state: allowed ? 'granted' : 'prompt', ...listenedTo('allowed') } as unknown as PermissionStatus)
        : query(wanted);
    Object.assign(window, {
      getScreenDetails: async () => {
        if (!allowed) throw new DOMException('Permission denied.', 'NotAllowedError');
        state.placed = true;
        return {
          ...listenedTo('displays'),
          screens: [
            ...(unnamed ? [own] : []),
            display,
            // A third display that nothing tells from the projector but its place.
            ...(localStorage.getItem('projector.twin') !== null ? [{ ...display, left: 50000 }] : []),
          ],
          get currentScreen() {
            return sessionStorage.getItem('projector.onOwnDisplay') === null ? display : own;
          },
        };
      },
      __projector: {
        ready: () => state.placed && heardBy('pen 1 inputreport').size > 0 && heardBy('pen 2 inputreport').size > 0,
        /** True if the app has opened either pen. */
        opened: () => devices.some((device) => device.opened),
        /** True once the app is listening for a projector being plugged in. */
        listening: () => heardBy('usb connect').size > 0,
        /** How many listeners the app has on each of Chrome's parts, for each kind it has any for. */
        listeners: () => Object.fromEntries([...listening].filter(([, heard]) => heard.size > 0).map(([name, heard]) => [name, heard.size])),
        /** How many listeners there are on the window and on the document, the app's own among them, and how many channels are open. */
        onPage: () => ({ window: onPage.get(window)!.size, document: onPage.get(document)!.size, channels }),
        /** Plugs the projector in, as Chrome tells of it: one device at a time. */
        plug() {
          state.plugged = true;
          for (const device of devices) tell('usb connect', { device });
        },
        /**
         * Makes the window out to be zoomed, in every way real Chrome was read to report one: the display counts
         * fewer of its pixels to the window's, the page is fewer of its own pixels across and down, and a real
         * mouse says it is that much further across the desktop than across the page. The page is not redrawn
         * larger, so a pen's numbers are then the desktop's pixels, from the window's corner, and no longer the page's.
         *
         * @param panel how wide a panel of Chrome's is made out to be at the left of the page, in the desktop's pixels
         */
        zoom(by: number, panel = 0) {
          zoomed = by;
          const { innerWidth, innerHeight } = window;
          Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => (innerWidth - panel) / by });
          Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => innerHeight / by });
          Object.defineProperty(MouseEvent.prototype, 'screenX', { configurable: true, get(this: MouseEvent) { return window.screenX + panel + this.clientX * by; } });
          Object.defineProperty(MouseEvent.prototype, 'screenY', { configurable: true, get(this: MouseEvent) { return window.screenY + this.clientY * by; } });
        },
        /** One report from a pen, at a point of the window. */
        report(reportId: number, x: number, y: number, switches: number) {
          const data = new DataView(new ArrayBuffer(7));
          data.setUint8(0, switches);
          data.setUint16(1, Math.round(x), true);
          data.setUint16(3, Math.round(y), true);
          data.setUint16(5, switches & 1 ? 32767 : 0, true);
          tell(`pen ${reportId} inputreport`, { reportId, data });
        },
      },
    });
  });
}

/** Opens the window again with the add-on off, the projector unplugged, or Chrome not allowed to see the displays. */
async function openedWith(page: Page, how: 'projector.addonOff' | 'projector.unplugged' | 'projector.displaysRefused'): Promise<void> {
  await page.evaluate((key) => sessionStorage.setItem(key, '1'), how);
  await page.reload();
  await expect(sheet(page)).toBeVisible();
}

/**
 * `held` is with the button on the pen's side pressed. The projector then
 * says the tip is down as well, whether the pen is touching the screen or
 * not. `pressing` is the one report it sends first, with the button alone.
 */
type PenState = 'down' | 'near' | 'gone' | 'pressing' | 'held';
const SWITCHES: Record<PenState, number> = { down: 0x11, near: 0x10, gone: 0x00, pressing: 0x12, held: 0x13 };

/** Puts a pen at a point of the window, in pixels from its top-left corner. */
async function pen(page: Page, which: 1 | 2, state: PenState, x: number, y: number): Promise<void> {
  await page.evaluate(
    ([reportId, at, down, switches]) => {
      (window as unknown as { __projector: { report(id: number, x: number, y: number, s: number): void } }).__projector.report(reportId, at, down, switches);
    },
    [which, x, y, SWITCHES[state]] as const,
  );
}

/** Presses the button of a pen held near a point of the window, as the projector reports it, and leaves it held. */
async function pressButton(page: Page, which: 1 | 2, x: number, y: number): Promise<void> {
  await pen(page, which, 'near', x, y);
  await pen(page, which, 'pressing', x, y);
  await pen(page, which, 'held', x, y);
}

/** Lets go of a pen's button and takes the pen away from the screen, so that whatever it does next is a fresh start. */
async function letGo(page: Page, which: 1 | 2, x: number, y: number): Promise<void> {
  await pen(page, which, 'near', x, y);
  await pen(page, which, 'gone', x, y);
}

/** Taps a pen on the middle of something on the page. */
async function penTap(page: Page, which: 1 | 2, on: ReturnType<Page['locator']>): Promise<void> {
  const box = (await on.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await pen(page, which, 'near', x, y);
  await pen(page, which, 'down', x, y);
  await pen(page, which, 'gone', x, y);
}

/** Draws with a pen through points given in pixels from the sheet's top-left corner. */
async function penStroke(page: Page, which: 1 | 2, ...points: Array<[number, number]>): Promise<void> {
  const box = (await sheet(page).boundingBox())!;
  for (const [x, y] of points) await pen(page, which, 'down', box.x + x, box.y + y);
  const [x, y] = points.at(-1)!;
  await pen(page, which, 'gone', box.x + x, box.y + y);
}

const ink = (page: Page) => page.locator('.op-ink');
const colourOf = (page: Page, nth: number): Promise<string> =>
  ink(page).nth(nth).locator('path').evaluate((path) => getComputedStyle(path).fill);
const classColourOf = (page: Page, nth: number): Promise<string> => classInk(page).nth(nth).evaluate((path) => getComputedStyle(path).fill);
const preset = (page: Page, name: string) => page.getByRole('group', { name: 'Pen color' }).getByRole('button', { name });
const BLACK = 'rgb(28, 37, 48)';
const RED = 'rgb(192, 57, 43)';
const BLUE = 'rgb(11, 110, 143)';

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await fakeProjector(page);
  await page.goto('./');
  await expect(sheet(page)).toBeVisible();
  await page.waitForFunction(() => (window as unknown as { __projector: { ready(): boolean } }).__projector.ready());
});

test.describe("an Epson projector's pens", () => {
  test('draw where they are put, with no mouse involved', async ({ page }) => {
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [200, 150], [300, 220]);

    await expect(ink(page)).toHaveCount(1);
    const place = await placeOf(page, ink(page).locator('path'));
    expect(place.left).toBeGreaterThan(92);
    expect(place.left).toBeLessThan(102);
    expect(place.right).toBeGreaterThan(298);
    expect(place.right).toBeLessThan(308);
    expect(place.top).toBeGreaterThan(142);
    expect(place.bottom).toBeLessThan(228);
  });

  test('draw the same as the mouse does once the mouse has said where the window is', async ({ page }) => {
    await page.keyboard.press('b');
    await stroke(page, [100, 300], [300, 300]);
    await penStroke(page, 1, [100, 200], [300, 200]);

    await expect(ink(page)).toHaveCount(2);
    const byMouse = await placeOf(page, ink(page).nth(0).locator('path'));
    const byPen = await placeOf(page, ink(page).nth(1).locator('path'));
    expect(Math.abs(byPen.left - byMouse.left)).toBeLessThan(1);
    expect(Math.abs(byPen.right - byMouse.right)).toBeLessThan(1);
    expect(Math.round(byMouse.top - byPen.top)).toBe(100);
  });

  /** Where in the page a pen's press lands, the pen being at a place on the desktop. */
  const landedIn =
    (page: Page) =>
    async (x: number, y: number): Promise<[number, number]> => {
      const press = page.evaluate(
        () =>
          new Promise<[number, number]>((resolve) => {
            const pressed = (event: PointerEvent): void => {
              if (event.pointerType !== 'pen') return;
              window.removeEventListener('pointerdown', pressed, true);
              resolve([event.clientX, event.clientY]);
            };
            window.addEventListener('pointerdown', pressed, true);
          }),
      );
      await pen(page, 1, 'down', x, y);
      await pen(page, 1, 'gone', x, y);
      return press;
    };

  test('land under the pen when the page is zoomed to 125%, before the mouse has said where the window is and after', async ({ page }) => {
    await page.evaluate(() => (window as unknown as { __projector: { zoom(by: number): void } }).__projector.zoom(1.25));
    const landed = landedIn(page);
    // One of the page's pixels is one and a quarter of the desktop's, so 500 across the desktop is 400 across the page.
    expect(await landed(500, 400)).toEqual([400, 320]);
    await page.mouse.move(300, 200);
    await page.mouse.move(310, 210);
    expect(await landed(500, 400)).toEqual([400, 320]);
    expect(await landed(100, 100)).toEqual([80, 80]);
  });

  test('draw under the pen while preparing with the page zoomed in the app and scrolled', async ({ page }) => {
    // The app's own zoom of the page, which is not the browser's: the page is half as big again, and moved.
    const zoom = page.getByRole('group', { name: 'Zoom' });
    await zoom.getByRole('button', { name: 'Zoom in' }).click();
    await zoom.getByRole('button', { name: 'Zoom in' }).click();
    await expect(zoom.locator('.percent')).toHaveText('150%');
    await viewport(page).evaluate((area) => area.scrollBy(60, 90));
    await page.keyboard.press('b');
    await penStroke(page, 1, [400, 500], [500, 450], [600, 520]);

    await expect(ink(page)).toHaveCount(1);
    const place = await placeOf(page, ink(page).locator('path'));
    expect(place.left).toBeGreaterThan(392);
    expect(place.left).toBeLessThan(402);
    expect(place.right).toBeGreaterThan(598);
    expect(place.right).toBeLessThan(608);
    expect(place.top).toBeGreaterThan(442);
    expect(place.bottom).toBeLessThan(528);
  });

  test('are out by half of a panel Chrome has beside the page, until a real mouse over the page says where the page is', async ({ page }) => {
    // A panel 100 of the desktop's pixels wide at the left of the page, at 125%.
    await page.evaluate(() => (window as unknown as { __projector: { zoom(by: number, panel: number): void } }).__projector.zoom(1.25, 100));
    const landed = landedIn(page);
    // From the window's edges alone the panel is taken to be half on each side: 40 of the page's pixels out.
    expect(await landed(500, 400)).toEqual([360, 320]);
    await page.mouse.move(300, 200);
    await page.mouse.move(310, 210);
    expect(await landed(500, 400)).toEqual([320, 320]);
  });

  test('pick a tool by tapping its button', async ({ page }) => {
    await penTap(page, 1, toolButton(page, 'Pen'));
    await expectTool(page, 'Pen');
    await penTap(page, 2, toolButton(page, 'Eraser'));
    await expectTool(page, 'Eraser');
  });

  test('each keep a colour of their own, and so does the mouse', async ({ page }) => {
    await page.keyboard.press('b');
    // Pen 2 taps red. Pen 1 taps blue. The mouse is left as it was.
    await penTap(page, 2, preset(page, 'Red'));
    await expect(preset(page, 'Red')).toHaveAttribute('aria-pressed', 'true');
    await penTap(page, 1, preset(page, 'Blue'));
    await expect(preset(page, 'Blue')).toHaveAttribute('aria-pressed', 'true');

    await penStroke(page, 2, [100, 100], [300, 100]);
    await penStroke(page, 1, [100, 200], [300, 200]);
    await stroke(page, [100, 300], [300, 300]);
    await expect(ink(page)).toHaveCount(3);
    expect(await colourOf(page, 0)).toBe(RED);
    expect(await colourOf(page, 1)).toBe(BLUE);
    expect(await colourOf(page, 2)).toBe(BLACK);
    // The presets show the colour of whoever pressed last, which was the mouse.
    await expect(preset(page, 'Black')).toHaveAttribute('aria-pressed', 'true');

    // And each is still its own after the window is opened again.
    await page.reload();
    await expect(sheet(page)).toBeVisible();
    await page.waitForFunction(() => (window as unknown as { __projector: { ready(): boolean } }).__projector.ready());
    await page.keyboard.press('b');
    await penStroke(page, 2, [100, 100], [300, 100]);
    expect(await colourOf(page, 0)).toBe(RED);
  });

  test('open a menu, and close it by tapping its button again or anywhere else', async ({ page }) => {
    const opener = page.getByRole('button', { name: 'File' });
    const menu = page.getByRole('menu', { name: 'File' });
    await penTap(page, 1, opener);
    await expect(menu).toBeVisible();
    await penTap(page, 1, opener);
    await expect(menu).toBeHidden();

    await penTap(page, 1, opener);
    await expect(menu).toBeVisible();
    await penTap(page, 1, viewport(page));
    await expect(menu).toBeHidden();
  });

  test('do not answer to the second pen while the first is down', async ({ page }) => {
    await page.keyboard.press('b');
    const box = (await sheet(page).boundingBox())!;
    await pen(page, 1, 'down', box.x + 100, box.y + 100);
    await pen(page, 2, 'down', box.x + 100, box.y + 300);
    await pen(page, 2, 'gone', box.x + 300, box.y + 300);
    await pen(page, 1, 'down', box.x + 300, box.y + 100);
    await pen(page, 1, 'gone', box.x + 300, box.y + 100);
    await expect(ink(page)).toHaveCount(1);
  });

  test('rub out with the button held, touching the screen or not, and draw again once it is let go', async ({ page }) => {
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(1);

    const box = (await sheet(page).boundingBox())!;
    await pressButton(page, 1, box.x + 200, box.y + 140);
    for (const y of [160, 180, 200, 220, 240, 260]) await pen(page, 1, 'held', box.x + 200, box.y + y);
    await pen(page, 1, 'near', box.x + 200, box.y + 260);
    // The stroke is rubbed through, and left in two parts.
    await expect(ink(page)).toHaveCount(2);
    // The pen is the pen again, and the button was not taken for a click, which would have put the ink back.
    await expectTool(page, 'Pen');

    // The tip was on the wall all along, and the projector says so now. That draws nothing.
    await pen(page, 1, 'down', box.x + 200, box.y + 260);
    await pen(page, 1, 'down', box.x + 300, box.y + 260);
    await expect(ink(page)).toHaveCount(2);

    // Lifted and put down again, it draws.
    await pen(page, 1, 'gone', box.x + 300, box.y + 260);
    await penStroke(page, 1, [100, 300], [300, 300]);
    await expect(ink(page)).toHaveCount(3);
  });

  test('undo at a click of the button, and draw nothing for the touch the projector makes up', async ({ page }) => {
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(1);
    const box = (await sheet(page).boundingBox())!;
    await pressButton(page, 1, box.x + 200, box.y + 300);
    // Pressing the button jogs the pen.
    await pen(page, 1, 'held', box.x + 203, box.y + 308);
    await pen(page, 1, 'near', box.x + 203, box.y + 308);
    await expect(ink(page)).toHaveCount(0);

    // With the tip still on the wall after the click, there is no dot where it is.
    await pen(page, 1, 'down', box.x + 203, box.y + 308);
    await pen(page, 1, 'near', box.x + 203, box.y + 308);
    await expect(ink(page)).toHaveCount(0);
  });

  test('swap the pen and the arrow when the button is held, without waiting for it to be let go', async ({ page }) => {
    await expectTool(page, 'Select');
    await pressButton(page, 1, 400, 300);
    await expectTool(page, 'Pen');
    await pen(page, 1, 'near', 400, 300);
    await expectTool(page, 'Pen');

    await pressButton(page, 2, 400, 300);
    await expectTool(page, 'Select');
    await pen(page, 2, 'near', 400, 300);
  });

  test('while teaching, take the next colour at a click of the button, each pen its own, and come round to the first again', async ({ page }) => {
    await teach(page);
    await page.keyboard.press('b');
    await pressButton(page, 1, 400, 300);
    await letGo(page, 1, 400, 300);
    // The click waits to see that no second follows, and then the presets show the pen's new colour.
    await expect(preset(page, 'Red')).toHaveAttribute('aria-pressed', 'true');
    await penStroke(page, 1, [100, 100], [300, 100]);
    await penStroke(page, 2, [100, 200], [300, 200]);
    await expect(classInk(page)).toHaveCount(2);
    expect(await classColourOf(page, 0)).toBe(RED);
    expect(await classColourOf(page, 1)).toBe(BLACK);
    // Nothing was undone, and the tool is as it was.
    await expectTool(page, 'Pen');

    // Three more clicks, each left to be a single one, come round to black.
    for (const name of ['Blue', 'Green', 'Black']) {
      await pressButton(page, 1, 400, 300);
      await letGo(page, 1, 400, 300);
      await expect(preset(page, name)).toHaveAttribute('aria-pressed', 'true');
    }
  });

  test('while teaching with the highlighter in hand, a click of the button gives that pen the highlighter’s next colour, and leaves its pen’s colour alone', async ({ page }) => {
    await teach(page);
    await page.keyboard.press('l');
    const highlighter = (name: string) => page.getByRole('group', { name: 'Highlighter color' }).getByRole('button', { name });
    await pressButton(page, 1, 400, 300);
    await letGo(page, 1, 400, 300);
    await expect(highlighter('Green')).toHaveAttribute('aria-pressed', 'true');
    await expectTool(page, 'Highlighter');
    await penStroke(page, 1, [100, 100], [300, 100]);
    await penStroke(page, 2, [100, 200], [300, 200]);
    // Each pen highlights in its own: the first in green, and the second still in yellow.
    expect(await classColourOf(page, 0)).toBe('rgba(95, 211, 95, 0.5)');
    expect(await classColourOf(page, 1)).toBe('rgba(255, 214, 10, 0.5)');
    // Three more clicks come round to yellow.
    for (const name of ['Pink', 'Blue', 'Yellow']) {
      await pressButton(page, 1, 400, 300);
      await letGo(page, 1, 400, 300);
      await expect(highlighter(name)).toHaveAttribute('aria-pressed', 'true');
    }
    // The first pen's own colour, with the Pen tool, is as it was.
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 300], [300, 300]);
    expect(await classColourOf(page, 2)).toBe(BLACK);
  });

  test('while teaching, swap the pen and the arrow at two clicks of the button, and change no colour', async ({ page }) => {
    await teach(page);
    await expectTool(page, 'Select');
    await pressButton(page, 1, 400, 300);
    await letGo(page, 1, 400, 300);
    await pressButton(page, 1, 400, 300);
    await letGo(page, 1, 400, 300);
    await expectTool(page, 'Pen');
    // Long enough for a single click to have been taken, had one been.
    // Fixed wait (nothing): past the app’s own clock for a single click, in real time. A click taken later than this is passed over.
    await page.waitForTimeout(600);
    await expect(preset(page, 'Black')).toHaveAttribute('aria-pressed', 'true');
    await penStroke(page, 1, [100, 100], [300, 100]);
    expect(await classColourOf(page, 0)).toBe(BLACK);

    await pressButton(page, 1, 400, 300);
    await letGo(page, 1, 400, 300);
    await pressButton(page, 1, 400, 300);
    await letGo(page, 1, 400, 300);
    await expectTool(page, 'Select');
  });

  test('while teaching, two clicks swap the highlighter for the arrow, and the arrow for the highlighter again, since it was the last to draw', async ({ page }) => {
    await teach(page);
    const twoClicks = async (): Promise<void> => {
      await pressButton(page, 1, 400, 300);
      await letGo(page, 1, 400, 300);
      await pressButton(page, 1, 400, 300);
      await letGo(page, 1, 400, 300);
    };
    await page.keyboard.press('l');
    await expectTool(page, 'Highlighter');
    await twoClicks();
    await expectTool(page, 'Select');
    await twoClicks();
    await expectTool(page, 'Highlighter');

    // From any other tool it is the highlighter too, until the pen is taken up.
    await page.keyboard.press('e');
    await twoClicks();
    await expectTool(page, 'Highlighter');
    await page.keyboard.press('b');
    await page.keyboard.press('v');
    await twoClicks();
    await expectTool(page, 'Pen');
  });

  test('while teaching, undo when the button is held, without waiting for it to be let go, and keep the tool', async ({ page }) => {
    await teach(page);
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(classInk(page)).toHaveCount(1);
    await pressButton(page, 1, 400, 300);
    await expect(classInk(page)).toHaveCount(0);
    await letGo(page, 1, 400, 300);
    await expectTool(page, 'Pen');
  });

  test('while teaching, rub out with the button held as when preparing', async ({ page }) => {
    await teach(page);
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(classInk(page)).toHaveCount(1);
    const box = (await sheet(page).boundingBox())!;
    await pressButton(page, 1, box.x + 200, box.y + 140);
    await pen(page, 1, 'held', box.x + 200, box.y + 200);
    await pen(page, 1, 'held', box.x + 200, box.y + 260);
    await letGo(page, 1, box.x + 200, box.y + 260);
    await expect(classInk(page)).toHaveCount(2);
    await expectTool(page, 'Pen');
  });

  test('press nothing with the touch the projector makes up when the button is clicked over a button', async ({ page }) => {
    const box = (await toolButton(page, 'Eraser').boundingBox())!;
    await pressButton(page, 1, box.x + box.width / 2, box.y + box.height / 2);
    await pen(page, 1, 'near', box.x + box.width / 2, box.y + box.height / 2);
    await expectTool(page, 'Select');
  });

  test('drop a stroke when the button is pressed part way through it, and stay the pen', async ({ page }) => {
    await page.keyboard.press('b');
    const box = (await sheet(page).boundingBox())!;
    await pen(page, 1, 'down', box.x + 100, box.y + 100);
    await pen(page, 1, 'down', box.x + 200, box.y + 100);
    await expect(page.locator('.op-ink-drawing')).toHaveCount(1);
    await pen(page, 1, 'held', box.x + 300, box.y + 100);
    await pen(page, 1, 'held', box.x + 400, box.y + 100);
    await letGo(page, 1, box.x + 400, box.y + 100);
    await expect(page.locator('.op-ink-drawing')).toHaveCount(0);
    await expect(ink(page)).toHaveCount(0);
    // Esc would have put the pen down for the arrow. This drops the stroke and nothing more.
    await expectTool(page, 'Pen');
    // Put down again, the pen draws.
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(1);
  });

  test('keep a stroke the pen went silent in the middle of, ended where it had reached, and go on with another when it is heard of again', async ({ page }) => {
    await page.keyboard.press('b');
    const box = (await sheet(page).boundingBox())!;
    await pen(page, 1, 'down', box.x + 100, box.y + 100);
    await pen(page, 1, 'down', box.x + 200, box.y + 100);
    await expect(page.locator('.op-ink-drawing')).toHaveCount(1);
    // Nothing more is heard from the pen, as when someone stands in the projector's way. Two seconds on, the stroke is ended.
    await expect(page.locator('.op-ink-drawing')).toHaveCount(0, { timeout: 4000 });
    await expect(ink(page)).toHaveCount(1);
    const place = await placeOf(page, ink(page).locator('path'));
    expect(place.left).toBeLessThan(102);
    expect(place.right).toBeGreaterThan(198);
    expect(place.right).toBeLessThan(208);

    // Heard of again with its tip still down, as a pen held still against the wall would be, it draws on from where
    // it is: a second stroke, with nothing lost of what is drawn after the pause.
    await pen(page, 1, 'down', box.x + 300, box.y + 100);
    await pen(page, 1, 'down', box.x + 400, box.y + 100);
    await pen(page, 1, 'gone', box.x + 400, box.y + 100);
    await expect(ink(page)).toHaveCount(2);
    const after = await placeOf(page, ink(page).nth(1).locator('path'));
    expect(after.left).toBeGreaterThan(292);
    expect(after.right).toBeLessThan(408);
    // And nothing was undone or put down: the pen is still the pen.
    await expectTool(page, 'Pen');
  });

  test('keep a stroke under way when another app comes to the front, and go on drawing while it is there', async ({ page }) => {
    await page.keyboard.press('b');
    const box = (await sheet(page).boundingBox())!;
    await pen(page, 1, 'down', box.x + 100, box.y + 100);
    await pen(page, 1, 'down', box.x + 200, box.y + 100);
    await expect(page.locator('.op-ink-drawing')).toHaveCount(1);
    // The window stops being the one in front, as Chrome tells the page of it, and is still what the projector shows.
    await page.evaluate(() => void window.dispatchEvent(new Event('blur')));
    await expect(page.locator('.op-ink-drawing')).toHaveCount(0);
    await expect(ink(page)).toHaveCount(1);
    const place = await placeOf(page, ink(page).locator('path'));
    expect(place.right).toBeGreaterThan(198);
    expect(place.right).toBeLessThan(208);

    // The pen was on the wall all along, and goes on with nothing until it has lifted.
    await pen(page, 1, 'down', box.x + 300, box.y + 100);
    await expect(ink(page)).toHaveCount(1);
    await pen(page, 1, 'gone', box.x + 300, box.y + 100);
    // With the other app still in front, the pens work as ever: a stroke, and a click of the button.
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(2);
    await pressButton(page, 1, 400, 300);
    await letGo(page, 1, 400, 300);
    await expect(ink(page)).toHaveCount(1);
  });

  test('do not answer to the second pen’s button while the first is drawing', async ({ page }) => {
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 100], [300, 100]);
    await expect(ink(page)).toHaveCount(1);

    const box = (await sheet(page).boundingBox())!;
    await pen(page, 1, 'down', box.x + 100, box.y + 200);
    await pen(page, 1, 'down', box.x + 200, box.y + 200);
    // A click of the other pen's button would undo the first stroke, and drop this one.
    await pressButton(page, 2, box.x + 400, box.y + 400);
    await letGo(page, 2, box.x + 400, box.y + 400);
    await pen(page, 1, 'down', box.x + 300, box.y + 200);
    await pen(page, 1, 'gone', box.x + 300, box.y + 200);
    await expect(ink(page)).toHaveCount(2);
    await expectTool(page, 'Pen');
  });

  test('do not take two quick strokes for a double tap', async ({ page }) => {
    // With the arrow, a double tap on the page would be a double click, which opens a text box for typing.
    const box = (await sheet(page).boundingBox())!;
    const heard = page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let count = 0;
          window.addEventListener('dblclick', () => (count += 1), true);
          // Fixed wait (nothing): for a double click to be heard, had one been going to be. One later than this is passed over.
          setTimeout(() => resolve(count), 400);
        }),
    );
    for (let stroke = 0; stroke < 2; stroke += 1) {
      await pen(page, 1, 'down', box.x + 100, box.y + 100);
      await pen(page, 1, 'down', box.x + 180, box.y + 100);
      await pen(page, 1, 'down', box.x + 100, box.y + 100);
      await pen(page, 1, 'gone', box.x + 100, box.y + 100);
    }
    expect(await heard).toBe(0);
  });
});

test.describe("the button on an Epson pen's side, as the teacher sets it", () => {
  const settings = (page: Page) => page.getByRole('dialog', { name: 'Settings' });
  const openSettings = async (page: Page): Promise<void> => {
    await page.getByRole('button', { name: 'File' }).click();
    await page.getByRole('menuitem', { name: 'Settings…' }).click();
    await expect(settings(page)).toBeVisible();
  };
  const setFor = (page: Page, use: string) => settings(page).getByRole('combobox', { name: `Epson pen button, ${use}` });
  /** Chooses what uses of the button do, on the Settings screen, each by its words there. */
  const setButton = async (page: Page, chosen: Record<string, string>): Promise<void> => {
    await openSettings(page);
    for (const [use, action] of Object.entries(chosen)) await setFor(page, use).selectOption(action);
    await settings(page).getByRole('button', { name: 'Done' }).click();
  };
  const click = async (page: Page, which: 1 | 2): Promise<void> => {
    await pressButton(page, which, 400, 300);
    await letGo(page, which, 400, 300);
  };
  const turn = async (page: Page, to: 'On' | 'Off'): Promise<void> => {
    await page.getByRole('button', { name: 'File' }).click();
    await page.getByRole('menuitem', { name: `Turn ${to} Epson Pens` }).click();
  };

  test('is set on the Settings screen for as long as the pens are on, and what was chosen is kept while they are off', async ({ page }) => {
    await openSettings(page);
    const all = settings(page).getByRole('combobox', { name: /^Epson pen button, / });
    await expect(all).toHaveCount(6);
    // Each is as the button was before it could be set.
    for (const [use, action] of [
      ['Teach: click', 'That pen’s next color'],
      ['Teach: two clicks', 'Swap drawing tool and Select'],
      ['Teach: held for half a second', 'Undo'],
      ['Prep: click', 'Undo'],
      ['Prep: two clicks', 'Nothing'],
      ['Prep: held for half a second', 'Swap drawing tool and Select'],
    ] as const) {
      await expect(setFor(page, use).locator('option:checked')).toHaveText(action);
    }
    // The revealer is there to choose only where there is one.
    await expect(setFor(page, 'Teach: click').locator('option')).toHaveText([
      'Nothing',
      'Undo',
      'Redo',
      'That pen’s next color',
      'Swap drawing tool and Select',
      'Next page',
      'Previous page',
      'Revealer on or off',
    ]);
    await expect(setFor(page, 'Prep: click').locator('option', { hasText: 'Revealer' })).toHaveCount(0);
    await setFor(page, 'Teach: click').selectOption('Next page');
    await settings(page).getByRole('button', { name: 'Done' }).click();

    await turn(page, 'Off');
    await openSettings(page);
    await expect(all).toHaveCount(0);
    await settings(page).getByRole('button', { name: 'Done' }).click();

    await turn(page, 'On');
    await page.waitForFunction(() => (window as unknown as { __projector: { ready(): boolean } }).__projector.ready());
    await openSettings(page);
    await expect(all).toHaveCount(6);
    await expect(setFor(page, 'Teach: click').locator('option:checked')).toHaveText('Next page');
  });

  test('shows the whole of each setting’s name and of what is chosen for it, long as they are, in a narrow window too', async ({ page }) => {
    for (const width of [1280, 480]) {
      await page.setViewportSize({ width, height: 800 });
      await openSettings(page);
      await setFor(page, 'Teach: two clicks').selectOption('Swap drawing tool and Select');
      const rows = await settings(page)
        .getByRole('combobox', { name: /^Epson pen button, / })
        .evaluateAll((lists) =>
          lists.map((list) => {
            const select = list as HTMLSelectElement;
            const label = document.querySelector<HTMLElement>(`label[for="${select.id}"]`)!;
            const shown = select.getBoundingClientRect();
            // How wide the list would be with room for the longest of its choices.
            const before = select.style.width;
            select.style.width = 'max-content';
            const needed = select.getBoundingClientRect().width;
            select.style.width = before;
            const named = label.getBoundingClientRect();
            return {
              name: label.textContent,
              listShort: Math.max(0, Math.round(needed - shown.width)),
              nameCut: label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1,
              nameUnderList: named.right > shown.left + 1,
              outside: shown.right > select.closest('dialog')!.getBoundingClientRect().right,
            };
          }),
        );
      expect(rows).toHaveLength(6);
      expect(rows.filter((row) => row.listShort > 0 || row.nameCut || row.nameUnderList || row.outside)).toEqual([]);
      await settings(page).getByRole('button', { name: 'Done' }).click();
    }
  });

  test('redoes at a long press while preparing, once that is chosen, and leaves the tool alone', async ({ page }) => {
    await setButton(page, { 'Prep: held for half a second': 'Redo' });
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await click(page, 1);
    await expect(ink(page)).toHaveCount(0);
    // Held still, with nothing more heard from the pen: the clock makes it a long press.
    await pressButton(page, 1, 400, 300);
    await expect(ink(page)).toHaveCount(1);
    await letGo(page, 1, 400, 300);
    await expectTool(page, 'Pen');
  });

  test('acts at each click, with no wait for a second, where two clicks are set to do nothing', async ({ page }) => {
    await teach(page);
    await page.keyboard.press('b');
    await setButton(page, { 'Teach: two clicks': 'Nothing' });
    // Two clicks as quick as a double click. Waited for, they would be one double click, which does nothing.
    await click(page, 1);
    await click(page, 1);
    await expect(preset(page, 'Blue')).toHaveAttribute('aria-pressed', 'true');
    await expectTool(page, 'Pen');
  });

  test('turns the pages while teaching, once that is chosen, one pen’s button as the other’s', async ({ page }) => {
    await openLessonFile(page, 'Two pages', writeLessonFile({ lesson: revealerLesson(), assets: new Map() }));
    await teach(page);
    await setButton(page, { 'Teach: click': 'Next page', 'Teach: two clicks': 'Nothing', 'Teach: held for half a second': 'Previous page' });
    await expect(counter(page)).toHaveText('1 / 2');
    await click(page, 1);
    await expect(counter(page)).toHaveText('2 / 2');
    // There is no page after the last, and the button does nothing there.
    await click(page, 2);
    await expect(counter(page)).toHaveText('2 / 2');
    await pressButton(page, 2, 400, 300);
    await expect(counter(page)).toHaveText('1 / 2');
    await letGo(page, 2, 400, 300);
  });

  test('turns the revealer on and off while teaching, once that is chosen, and still swaps the tools at two clicks', async ({ page }) => {
    await teach(page);
    await setButton(page, { 'Teach: click': 'Revealer on or off' });
    const cover = page.locator('.op-cover');
    await click(page, 1);
    // The click waited to be known for single, as two clicks still do something.
    await expect(cover).toHaveCount(1);
    await click(page, 1);
    await expect(cover).toHaveCount(0);
    await expectTool(page, 'Select');
    await click(page, 1);
    await click(page, 1);
    await expectTool(page, 'Pen');
    await expect(cover).toHaveCount(0);
  });

  test('drops a click that was waiting for a second when the mode is changed, as it was meant by the other mode’s settings', async ({ page }) => {
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await teach(page);
    // Teaching, a click waits four tenths of a second to be known for single. Before that is up, it is Prep.
    // The page's clock is stopped for it, so that the mode is changed within that time however busy the machine is.
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 1000);
    await click(page, 1);
    await prep(page);
    await page.clock.fastForward(700);
    // Neither mode's click was done: the pen's colour is as it was, and nothing was undone.
    await expect(preset(page, 'Black')).toHaveAttribute('aria-pressed', 'true');
    await expect(ink(page)).toHaveCount(1);
    await page.clock.resume();
    // And the next click is Prep's, at once.
    await click(page, 1);
    await expect(ink(page)).toHaveCount(0);
  });

  test('does nothing at a use set to nothing', async ({ page }) => {
    await setButton(page, { 'Prep: click': 'Nothing', 'Prep: held for half a second': 'Nothing' });
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await click(page, 1);
    await pressButton(page, 1, 400, 300);
    // Fixed wait (app clock): the button is held for longer than the app’s half second, in real time.
    await page.waitForTimeout(700);
    await letGo(page, 1, 400, 300);
    await expect(ink(page)).toHaveCount(1);
    await expectTool(page, 'Pen');
  });
});

test.describe("an Epson projector's pens, when all is not ready as the window opens", () => {
  test('work when the projector is plugged in afterwards, with no reload', async ({ page }) => {
    await openedWith(page, 'projector.unplugged');
    await page.waitForFunction(() => (window as unknown as { __projector: { listening(): boolean } }).__projector.listening());
    await page.evaluate(() => (window as unknown as { __projector: { plug(): void } }).__projector.plug());
    await page.waitForFunction(() => (window as unknown as { __projector: { ready(): boolean } }).__projector.ready());

    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(1);
  });

  test('say so when Chrome has not been allowed to see where the displays are', async ({ page }) => {
    await openedWith(page, 'projector.displaysRefused');
    await expect(page.getByText(/Chrome has not been allowed to see where the displays are/)).toBeVisible();
  });
});

test.describe("an Epson projector's pens, as an add-on", () => {
  const fileMenu = async (page: Page): Promise<ReturnType<Page['locator']>> => {
    await page.getByRole('button', { name: 'File' }).click();
    return page.getByRole('menu', { name: 'File' });
  };
  const opened = (page: Page): Promise<boolean> =>
    page.evaluate(() => (window as unknown as { __projector: { opened(): boolean } }).__projector.opened());

  test('are off until they are turned on, and nothing of the projector is touched', async ({ page }) => {
    await openedWith(page, 'projector.addonOff');
    const menu = await fileMenu(page);
    await expect(menu.getByRole('menuitem', { name: 'Turn On Epson Pens' })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Connect Epson Pens…' })).toHaveCount(0);
    expect(await opened(page)).toBe(false);
  });

  test('are turned on from the File menu, stay on when the window is opened again, and are turned off there', async ({ page }) => {
    await openedWith(page, 'projector.addonOff');
    await (await fileMenu(page)).getByRole('menuitem', { name: 'Turn On Epson Pens' }).click();
    await page.waitForFunction(() => (window as unknown as { __projector: { ready(): boolean } }).__projector.ready());
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(1);
    const menu = await fileMenu(page);
    await expect(menu.getByRole('menuitem', { name: 'Connect Epson Pens…' })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.reload();
    await expect(sheet(page)).toBeVisible();
    await page.waitForFunction(() => (window as unknown as { __projector: { ready(): boolean } }).__projector.ready());

    // Turned off, a pen does nothing, and the item to connect them is gone.
    await (await fileMenu(page)).getByRole('menuitem', { name: 'Turn Off Epson Pens' }).click();
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(0);
    await expect((await fileMenu(page)).getByRole('menuitem', { name: 'Connect Epson Pens…' })).toHaveCount(0);
    // Esc closes the menu, and puts the pen down as well.
    await page.keyboard.press('Escape');
    await page.keyboard.press('b');
    // The mouse draws as ever.
    await stroke(page, [100, 300], [300, 300]);
    await expect(ink(page)).toHaveCount(1);
  });

  test('listen for nothing once turned off, and for everything once and no more when turned on again', async ({ page }) => {
    const listeners = (): Promise<Record<string, number>> =>
      page.evaluate(() => (window as unknown as { __projector: { listeners(): Record<string, number> } }).__projector.listeners());
    const once = {
      'usb connect': 1,
      'usb disconnect': 1,
      'pen 1 inputreport': 1,
      'pen 2 inputreport': 1,
      'allowed change': 1,
      'displays screenschange': 1,
      'displays currentscreenchange': 1,
    };
    expect(await listeners()).toEqual(once);
    // On the window and the document the app listens too, so the add-on's share is what turning it off takes away:
    // the same each time, and all of it back, and no more, each time it is turned on.
    const onPage = (): Promise<{ window: number; document: number; channels: number }> =>
      page.evaluate(() => (window as unknown as { __projector: { onPage(): { window: number; document: number; channels: number } } }).__projector.onPage());
    const whileOn = await onPage();
    expect(whileOn.channels).toBe(1);
    let whileOff: Awaited<ReturnType<typeof onPage>> | null = null;
    for (let times = 0; times < 2; times += 1) {
      await (await fileMenu(page)).getByRole('menuitem', { name: 'Turn Off Epson Pens' }).click();
      expect(await listeners()).toEqual({});
      const off = await onPage();
      expect(off.channels).toBe(0);
      expect(off.window).toBeLessThan(whileOn.window);
      expect(off.document).toBeLessThan(whileOn.document);
      expect(off).toEqual(whileOff ?? off);
      whileOff = off;
      await (await fileMenu(page)).getByRole('menuitem', { name: 'Turn On Epson Pens' }).click();
      await page.waitForFunction(() => (window as unknown as { __projector: { ready(): boolean } }).__projector.ready());
      await expect.poll(listeners).toEqual(once);
      expect(await onPage()).toEqual(whileOn);
    }
    // And a pen's stroke is one stroke.
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(1);
  });

  test('turned off while Chrome’s list of devices is open say nothing, and take up nothing, when it is closed or a pen is picked, though they are on again by then', async ({ page }) => {
    // Not plugged in as the window opens, so no pen is taken up but by picking it.
    await openedWith(page, 'projector.unplugged');
    await page.evaluate(() => {
      const usb = (navigator as unknown as { hid: { requestDevice(): Promise<unknown[]> } }).hid;
      const pick = usb.requestDevice;
      // Chrome's list stays open until the test closes it.
      usb.requestDevice = () => new Promise((close) => Object.assign(window, { __list: async (picks: boolean) => close(picks ? await pick() : []) }));
    });
    for (const [picks, turnOn] of [[false, false], [false, true], [true, false]] as const) {
      await (await fileMenu(page)).getByRole('menuitem', { name: 'Connect Epson Pens…' }).click();
      await (await fileMenu(page)).getByRole('menuitem', { name: 'Turn Off Epson Pens' }).click();
      if (turnOn) await (await fileMenu(page)).getByRole('menuitem', { name: 'Turn On Epson Pens' }).click();
      await page.evaluate((pick) => (window as unknown as { __list(pick: boolean): Promise<void> }).__list(pick), picks);
      // Fixed wait (nothing): whatever is said or taken up when the list closes would be by now. What came later than this is passed over.
      await page.waitForTimeout(200);
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect(await opened(page)).toBe(false);
      if (!turnOn) await (await fileMenu(page)).getByRole('menuitem', { name: 'Turn On Epson Pens' }).click();
    }
  });

  test('leave nothing behind when turned off in the middle of a stroke, or of rubbing out', async ({ page }) => {
    const failed: string[] = [];
    page.on('pageerror', (error) => failed.push(error.message));
    await page.keyboard.press('b');
    const box = (await sheet(page).boundingBox())!;
    await pen(page, 1, 'down', box.x + 100, box.y + 100);
    await pen(page, 1, 'down', box.x + 200, box.y + 100);
    await expect(page.locator('.op-ink-drawing')).toHaveCount(1);
    // Long enough since the pen was heard of for the real mouse to be let through to the menu.
    // Fixed wait (app clock): the app lets the real mouse through only so long after a pen was heard of, in real time. Sooner than that, the click on the menu fails with the app not at fault.
    await page.waitForTimeout(200);
    await (await fileMenu(page)).getByRole('menuitem', { name: 'Turn Off Epson Pens' }).click();
    // The stroke is given up, and nothing comes of it later: the clock that would have ended it for silence is stopped.
    await expect(page.locator('.op-ink-drawing')).toHaveCount(0);
    // Fixed wait (nothing): past the app’s own clock that ends a stroke for silence, in real time. Ink that came later than this is passed over.
    await page.waitForTimeout(2300);
    await expect(ink(page)).toHaveCount(0);
    await expectTool(page, 'Pen');

    await (await fileMenu(page)).getByRole('menuitem', { name: 'Turn On Epson Pens' }).click();
    await page.waitForFunction(() => (window as unknown as { __projector: { ready(): boolean } }).__projector.ready());
    await pen(page, 1, 'gone', box.x + 200, box.y + 100);
    await pressButton(page, 1, box.x + 200, box.y + 140);
    await pen(page, 1, 'held', box.x + 200, box.y + 200);
    await expectTool(page, 'Eraser');
    // Fixed wait (app clock): the app lets the real mouse through only so long after a pen was heard of, in real time. Sooner than that, the click on the menu fails with the app not at fault.
    await page.waitForTimeout(200);
    await (await fileMenu(page)).getByRole('menuitem', { name: 'Turn Off Epson Pens' }).click();
    // The tool that was in hand before the button made it the eraser is in hand again.
    await expectTool(page, 'Pen');
    // Fixed wait (nothing): past the app’s own clock for a held button, in real time. A tool changed later than this is passed over.
    await page.waitForTimeout(700);
    await expectTool(page, 'Pen');
    expect(failed).toEqual([]);
  });

  test('keep the real mouse from the page while a pen is at the screen, as on a Mac that moves its own cursor with the pen', async ({ page }) => {
    await page.keyboard.press('b');
    const box = (await sheet(page).boundingBox())!;
    // The pen draws, and the Mac's cursor presses and drags along with it, somewhere else.
    await pen(page, 1, 'down', box.x + 100, box.y + 100);
    await page.mouse.move(box.x + 100, box.y + 300);
    await page.mouse.down();
    await pen(page, 1, 'down', box.x + 200, box.y + 100);
    await page.mouse.move(box.x + 200, box.y + 300);
    await pen(page, 1, 'down', box.x + 300, box.y + 100);
    await page.mouse.move(box.x + 300, box.y + 300);
    await pen(page, 1, 'near', box.x + 300, box.y + 100);
    await page.mouse.up();
    // One stroke, the pen's, where the pen was.
    await expect(ink(page)).toHaveCount(1);
    const place = await placeOf(page, ink(page).locator('path'));
    expect(place.bottom).toBeLessThan(120);

    // With the pen away, the mouse is a mouse again.
    await pen(page, 1, 'gone', box.x + 300, box.y + 100);
    await stroke(page, [100, 300], [300, 300]);
    await expect(ink(page)).toHaveCount(2);
  });

  test('let the real mouse end a drag it began before a pen came to the screen, and draw afterwards', async ({ page }) => {
    await page.keyboard.press('b');
    const box = (await sheet(page).boundingBox())!;
    // The mouse is part way through a stroke when a pen comes near, and is let go while it is there.
    await page.mouse.move(box.x + 100, box.y + 300);
    await page.mouse.down();
    await page.mouse.move(box.x + 200, box.y + 300);
    await pen(page, 1, 'near', box.x + 100, box.y + 100);
    await page.mouse.up();
    await expect(ink(page)).toHaveCount(1);

    // The page is not left waiting for the mouse, so the pen draws.
    await penStroke(page, 1, [100, 100], [200, 100], [300, 100]);
    await expect(ink(page)).toHaveCount(2);
  });
});

test.describe("an Epson projector's pens, with more than one lesson open", () => {
  const ready = (page: Page) => page.waitForFunction(() => (window as unknown as { __projector: { ready(): boolean } }).__projector.ready());
  /** Opens a second window of the app beside the first. Both hear every report a test gives them. */
  const another = async (page: Page): Promise<Page> => {
    const second = await page.context().newPage();
    await fakeDisk(second);
    await fakeProjector(second);
    await second.goto('./');
    await expect(sheet(second)).toBeVisible();
    await ready(second);
    return second;
  };
  /** Puts a tab behind another, or in front again, as Chrome tells the page of it. */
  const show = (page: Page, state: 'visible' | 'hidden') =>
    page.evaluate((now) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => now });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  const comesToFront = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event('focus')));
  const connect = async (page: Page): Promise<void> => {
    await page.getByRole('button', { name: 'File' }).click();
    await page.getByRole('menuitem', { name: 'Connect Epson Pens…' }).click();
  };

  test('leave a tab behind another alone, stroke and button', async ({ page }) => {
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(1);

    await show(page, 'hidden');
    await penStroke(page, 1, [100, 300], [300, 300]);
    await pressButton(page, 1, 400, 300);
    await letGo(page, 1, 400, 300);
    await expect(ink(page)).toHaveCount(1);

    await show(page, 'visible');
    await penStroke(page, 1, [100, 300], [300, 300]);
    await expect(ink(page)).toHaveCount(2);
  });

  test('drop the stroke under way when its tab goes behind another, and start none until the pen lifts', async ({ page }) => {
    await page.keyboard.press('b');
    const box = (await sheet(page).boundingBox())!;
    await pen(page, 1, 'down', box.x + 100, box.y + 200);
    await pen(page, 1, 'down', box.x + 200, box.y + 200);
    await show(page, 'hidden');
    await pen(page, 1, 'down', box.x + 250, box.y + 200);
    await show(page, 'visible');
    await penStroke(page, 1, [260, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(0);
    await penStroke(page, 1, [100, 300], [300, 300]);
    await expect(ink(page)).toHaveCount(1);
  });

  test('do nothing outside the window, and start nothing when drawn in from there', async ({ page }) => {
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(1);
    const { width, height } = page.viewportSize()!;
    await pressButton(page, 1, width + 50, height + 50);
    await letGo(page, 1, width + 50, height + 50);
    const box = (await sheet(page).boundingBox())!;
    await pen(page, 1, 'down', width + 50, box.y + 300);
    await penStroke(page, 1, [300, 300], [100, 300]);
    await expect(ink(page)).toHaveCount(1);
  });

  test('draw in the window that came to the front last, of two that overlap', async ({ page }) => {
    const second = await another(page);
    for (const one of [page, second]) await one.keyboard.press('b');
    const both = async (state: PenState, x: number, y: number): Promise<void> => {
      for (const one of [page, second]) await pen(one, 1, state, x, y);
    };
    const box = (await sheet(page).boundingBox())!;
    const strokeInBoth = async (y: number): Promise<void> => {
      await both('near', box.x + 100, box.y + y);
      // As long as a hand takes to bring a pen to the wall, for the two to hear of each other.
      // Fixed wait (guess): for the two windows to hear from each other which has the pen. Later than this, the test fails with the app not at fault.
      await page.waitForTimeout(50);
      for (const x of [100, 200, 300]) await both('down', box.x + x, box.y + y);
      await both('gone', box.x + 300, box.y + y);
    };
    await comesToFront(second);
    // Fixed wait (guess): `strokeInBoth` waits for the two windows to hear from each other which has the pen. Later than that, the test fails with the app not at fault.
    await strokeInBoth(200);
    await expect(ink(second)).toHaveCount(1);
    await expect(ink(page)).toHaveCount(0);

    await comesToFront(page);
    // Fixed wait (guess): `strokeInBoth` waits for the two windows to hear from each other which has the pen. Later than that, the test fails with the app not at fault.
    await strokeInBoth(300);
    await expect(ink(page)).toHaveCount(1);
    await expect(ink(second)).toHaveCount(1);
  });

  test('wait to be told which display is the projector when none says so, and never take the Mac’s own', async ({ page }) => {
    await page.evaluate(() => {
      localStorage.setItem('projector.unnamed', '1');
      sessionStorage.setItem('projector.onOwnDisplay', '1');
    });
    await page.reload();
    await expect(sheet(page)).toBeVisible();
    await ready(page);
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(page.getByText(/None of the displays says it is the projector/)).toBeVisible();
    await connect(page);
    await expect(page.getByText(/connected, but none of the displays says it is the projector/)).toBeVisible();
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(0);

    // Connected again on the projector, which another window then knows too.
    const second = await another(page);
    await connect(second);
    await expect(second.getByText('Both Epson pens are connected.')).toBeVisible();
    await second.keyboard.press('b');
    await penStroke(second, 1, [100, 200], [300, 200]);
    await expect(ink(second)).toHaveCount(1);
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(0);
    await page.evaluate(() => sessionStorage.removeItem('projector.onOwnDisplay'));
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(1);
  });

  test('say what to choose in the File menu only while that is in the menu: turned off, the words go', async ({ page }) => {
    await page.evaluate(() => {
      localStorage.setItem('projector.unnamed', '1');
      sessionStorage.setItem('projector.onOwnDisplay', '1');
    });
    await page.reload();
    await expect(sheet(page)).toBeVisible();
    await ready(page);
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(page.getByText(/None of the displays says it is the projector/)).toBeVisible();
    // A real mouse is let through to the menu only a moment after a pen was heard of.
    // Fixed wait (app clock): the app lets the real mouse through only so long after a pen was heard of, in real time. Sooner than that, the click on the menu fails with the app not at fault.
    await page.waitForTimeout(200);
    await page.getByRole('button', { name: 'File' }).click();
    await page.getByRole('menuitem', { name: 'Turn Off Epson Pens' }).click();
    await expect(page.getByText(/None of the displays says it is the projector/)).toHaveCount(0);
  });

  test('say so when the projector cannot be told from another display just like it', async ({ page }) => {
    await page.evaluate(() => {
      localStorage.setItem('projector.unnamed', '1');
      localStorage.setItem('projector.twin', '1');
    });
    await page.reload();
    await expect(sheet(page)).toBeVisible();
    await ready(page);
    await connect(page);
    await expect(page.getByText(/another display has the same name and size/)).toBeVisible();
    await page.keyboard.press('b');
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(0);
  });

  test('go at once to the window beneath when the one that had the pen is hidden', async ({ page }) => {
    const second = await another(page);
    await page.keyboard.press('b');
    const box = (await sheet(page).boundingBox())!;
    await comesToFront(second);
    for (const one of [page, second]) await pen(one, 1, 'near', box.x + 100, box.y + 200);
    // Long enough for the two to have heard each other: the second has the pen.
    // Fixed wait (guess): for the two windows to hear from each other which has the pen. Later than this, the test fails with the app not at fault.
    await page.waitForTimeout(50);
    await penStroke(page, 1, [100, 200], [300, 200]);
    await expect(ink(page)).toHaveCount(0);

    await pen(second, 1, 'near', box.x + 100, box.y + 300);
    // Fixed wait (guess): for the two windows to hear from each other which has the pen. Later than this, the test fails with the app not at fault.
    await page.waitForTimeout(50);
    // It is hidden, and hears nothing more from the pen.
    await show(second, 'hidden');
    // Fixed wait (guess): for the first window to hear that the second is hidden. Later than this, the test fails with the app not at fault.
    await page.waitForTimeout(50);
    await penStroke(page, 1, [100, 300], [300, 300]);
    await expect(ink(page)).toHaveCount(1);
  });

  test('drop the stroke under way as soon as another window turns out to have the pen', async ({ page }) => {
    await page.keyboard.press('b');
    const box = (await sheet(page).boundingBox())!;
    const drawing = page.locator('.op-ink-drawing');
    await pen(page, 1, 'down', box.x + 100, box.y + 200);
    await pen(page, 1, 'down', box.x + 200, box.y + 200);
    await expect(drawing).toHaveCount(1);
    // Another window had begun as well, and what it said arrives only now. No report follows it.
    await page.evaluate(() => {
      const other = new BroadcastChannel('openpresent.epson-pens');
      other.postMessage({ window: 'another', pen: 1, over: true, busy: true, front: Date.now() + 60_000 });
    });
    await expect(drawing).toHaveCount(0);
    await pen(page, 1, 'gone', box.x + 200, box.y + 200);
    await expect(ink(page)).toHaveCount(0);
  });

  test('finish a stroke, and rubbing out, carried out of the window and let go there', async ({ page }) => {
    await page.keyboard.press('b');
    const box = (await sheet(page).boundingBox())!;
    const outside = page.viewportSize()!.width + 50;
    await pen(page, 1, 'down', box.x + 100, box.y + 200);
    await pen(page, 1, 'down', box.x + 300, box.y + 200);
    await pen(page, 1, 'down', outside, box.y + 200);
    await pen(page, 1, 'near', outside, box.y + 200);
    await expect(ink(page)).toHaveCount(1);
    await pen(page, 1, 'gone', outside, box.y + 200);

    await pressButton(page, 1, box.x + 200, box.y + 100);
    await pen(page, 1, 'held', box.x + 200, box.y + 200);
    await pen(page, 1, 'held', box.x + 200, box.y + 300);
    await expectTool(page, 'Eraser');
    await pen(page, 1, 'held', outside, box.y + 300);
    await letGo(page, 1, outside, box.y + 300);
    // Rubbed through where the pen crossed it.
    await expect(ink(page)).toHaveCount(2);
    await expectTool(page, 'Pen');
    // Nothing is left under way: the pen draws again.
    await penStroke(page, 1, [100, 300], [300, 300]);
    await expect(ink(page)).toHaveCount(3);
  });
});
