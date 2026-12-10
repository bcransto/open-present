# Epson interactive pens through WebHID: findings and handoff

Written 2026-12-10, after probing an Epson BrightLink 1485Fi from Chrome on macOS with
[`epson-hid.html`](epson-hid.html). Run the probe with `npm run dev` and open
`http://localhost:5173/probes/epson-hid.html` in Chrome. Click **Connect Epson…** and pick every
entry for the projector.

## The goal (decided)

**One pen at a time, and the app knows which pen it is.** Strokes keep coming from the pointer
events the app already handles in `src/tools/workbench.ts`. WebHID is used only to tell which
physical Epson pen is down, so each pen can draw in its own colour and width. Two pens writing at
the same time is **out of scope**. See "Rejected option" at the end.

## The device

- USB vendor `0x04B8` (Epson), product `0x0327`. macOS calls it "EPSON EPSON 1485Fi/1485FT".
- Epson's DriverKit driver (`com.epson.driverkit.EPUserHIDEventDriver`) is installed and claims
  the device. It already turns the pens into macOS pointer input. **That driver does not stop
  Chrome from opening the device:** `open()` succeeded on every interface, and input reports
  arrived.
- `navigator.hid.requestDevice({ filters: [{ vendorId: 0x04b8 }] })` returns **three
  `HIDDevice`s**, one for each USB HID interface:

| HIDDevice | Top-level collections | Input reports |
|---|---|---|
| A | Digitizer **Pen** (0x0D/0x02); vendor 0xFF00/0x03 | **#1** pen, 7 bytes; #16 vendor, 7 bytes |
| B | Digitizer **Pen** (0x0D/0x02); vendor 0xFF00/0x03; vendor 0xFF00/0x02 | **#2** pen, 7 bytes; #17 vendor; #3 vendor, 63 bytes |
| C | Digitizer **TouchScreen** (0x0D/0x04), 6 fingers; vendor 0xFF00/0x03 | #1 touch, 31 bytes; #18 vendor, 39 bytes |

Note that device A and device C **both use report ID 1**. Key a report by its device as well as
its ID, never by the ID alone.

### Pen report layout (#1 and #2 are identical)

`event.data` excludes the report ID byte. Values are little-endian.

| Byte | Contents |
|---|---|
| 0 | bit0 TipSwitch, bit1 BarrelSwitch, bit2 Invert, bit3 Eraser, bit4 InRange; bits 5–7 padding |
| 1–2 | X, uint16, 0..32767 across the whole projected image |
| 3–4 | Y, uint16, 0..32767 |
| 5–6 | TipPressure, uint16, 0..32767 |

What was seen:

- **Each physical pen is its own interface.** One pen always arrives on report #1 (device A) and
  the other on report #2 (device B). **This is how the pens are told apart.** It has not yet been
  checked which pen (colour or label) is which report. Find out on the hardware.
- **Hover:** `InRange` goes to 1 before the tip touches. Tip down gives `0x11`, hover gives
  `0x10`, and leaving gives `0x00`, once, at the last position.
- **Pressure is binary:** 0 when up, 32767 when down. There is no real pressure, so don't use it.
- BarrelSwitch, Invert and Eraser never changed. These pens may have no button or eraser end.
- While the tip is held still, the projector repeats the same report, about 8 times. That is
  harmless.
- No reports arrived from touch (device C) or from any vendor collection. Either nobody touched
  the screen, or the finger-touch unit isn't fitted. Leave touch alone.

## Display setup, and two complaints (from the user, 2026-12-10)

The projector is used as an **extended display**: not mirrored, and not set as the main display.
In the first session the pen felt **slow** and its **position was off**. Neither has been
measured yet, and it is not yet known whether the fault is in the probe's own drawing or in the
pointer the Epson driver gives macOS. Both are plausible:

- The probe stretched the pen's 0..32767 range over its **canvas**, not over the projector's
  display, so its coloured strokes could not have lined up with the pen. It also built strings and
  ran a generic decoder for every report.
- macOS drivers often lay an absolute digitizer over the **main** display. If Epson's driver does
  that, the OS pointer itself is wrong on an extended display, and "never draw from the HID
  coordinates" (below) would have to be reversed.

**Result, 2026-12-10, on the extended display** (built-in display main at 0,0; "EPSON PJ"
1920×1080 at 1470,0, not main):

- **macOS gives no pointer from the pens at all.** The cursor does not move on either display,
  and the page receives no `pointerdown`, `mousedown`, touch or click from a pen tap. An earlier
  note here said the OS pointer was on target; that was wrong, and the grey dots seen then came
  from the mouse.
- **The HID reports do arrive, and are right.** Both pens' tip-downs show in the log, and with the
  pen's range laid over the projector's display the coloured strokes track the pen.
- With "log reports" unticked the drawing is fast. The slowness seen first was the probe's own
  per-report logging, and the offset was its stretching the range over the canvas.

**What this changes.** In this setup the HID coordinates are the *only* input the pens give, so
the design below, which takes positions from pointer events and says "never draw from the HID
coordinates", **does not work here and must be reversed**: the app has to make strokes from the
HID reports. The parts of the design that still hold are the decoder, the connection, and a style
for each pen. What is new:

- **Mapping.** Pen 0..1 → the projector's display (`getScreenDetails()`, which needs the
  window-management permission) → the viewport (subtract its place on the desktop) → the page.
  The probe's `place()` does this. The viewport's place is exact when learned from any mouse
  event (`screenX − clientX`), and a guess from `window.screenX/outerHeight` before one arrives.
- **No pointer events to match or suppress.** The matching window, and unknowns 1 and 2 below,
  no longer apply in this setup. Two pens at once also becomes cheap, since nothing from the OS
  has to be suppressed; it is still out of scope until the user asks.
- **Everything a pointer does must be done from HID:** hitting the toolbar and presets, not only
  drawing. That is the large part of the work, and it is not designed yet.
- When the projector is mirrored or is the main display, the driver may well give a pointer as
  the first session assumed. That has not been rechecked, and is not the setup that matters.

The probe now measures both. Press **Screens…** (Chrome asks once for window management), pick
the projector's display in the list, untick "log reports", and draw on the canvas:

- coloured strokes are the HID position laid over the chosen display; grey dots are the OS pointer;
- the status line shows `OS − HID dx, dy px` while the tip is down. Hold the pen still to read it;
- `⏱` log lines give the gap between the HID tip-down and the OS `pointerdown`, and which came
  first.

## Not yet known: check on the hardware first

1. **What the OS gives Chrome when an Epson pen draws.** Find the `pointerType` (`mouse` or
   `pen`), the `pressure`, and the `pointerId`. The probe logs pointer events on its canvas
   ("log pointer events"), but none were captured in the first session. Draw inside the canvas
   on the projected screen. If the type is `mouse`, the pen tool's `NO_PRESSURE` path applies, and
   that is fine.
2. **The lag between a HID tip-down and the OS `pointerdown`.** Both come from the same projector
   report, so they should be milliseconds apart. Measure the order and the gap before choosing the
   matching window below. The probe can be extended to log `performance.now()` for both.
3. **Which report ID is which physical pen.**

## Suggested design

### 1. A pure decoder, unit-tested

Put a module such as `src/input/epson.ts` (no DOM types needed) that turns
`(reportId, DataView)` into `{ pen: 'a' | 'b', tip: boolean, inRange: boolean, x: number, y: number }`
with x and y normalised to 0..1. Hard-code the layout above rather than porting the probe's
generic descriptor parser. The device is known, and the layout is 7 fixed bytes. Unit-test it with
these bytes from the real log:

- `11 78 49 78 4c ff 7f` → tip down, in range, X=18808, Y=19576
- `10 e6 32 f1 75 00 00` → hovering, X=13030, Y=30193
- `00 04 05 ba 7f 00 00` → out of range

Unit tests run in plain Node (`vitest`, `tests/unit/**`), so keep the decoder free of `navigator`.

### 2. A connection that lives with the session

- `navigator.hid` exists only in Chrome, and only in a secure context. Both
  `https://bcransto.github.io` and `localhost` qualify. Where it is missing, do nothing quietly.
- On start-up, `navigator.hid.getDevices()` brings back pens granted before, with no prompt. Open
  each one whose vendor ID is `0x04B8` and that has a Pen collection
  (`collections.some(c => c.usagePage === 0x0d && c.usage === 0x02)`). Skip the touchscreen
  interface.
- The first time, `requestDevice` needs a **user gesture**. It needs a visible control, such as
  "Connect Epson pens…" (in the File menu, or beside the pen presets). Chrome shows the projector
  three times. Tell the user to pick all of them, or at least both pen interfaces. Chrome remembers
  the grant for the origin.
- Listen to `navigator.hid` `connect` and `disconnect`, so unplugging and replugging the projector
  works.
- Keep the latest state of each pen: `{ tip, inRange, at: performance.now() }`.

### 3. Tag the stroke with a pen

When the pen tool's `pointerDown` runs (`src/tools/pen.ts`), ask the connection which Epson pen,
if any, has its tip down, or went down within a short window around now. Measure the window
first; somewhere around 50–100 ms is the likely range.

- If exactly one pen matches, draw with **that pen's style**.
- If none matches (trackpad, mouse, or no Epson connected), draw with today's `session.pen`.
- If the tip-down comes in just *after* the `pointerdown`, the style can be chosen on the first
  `move` instead. Do this only if step 2 of "Not yet known" shows that ordering.

Positions keep coming from the pointer events. **Never draw from the HID coordinates.** That
avoids every screen-to-page mapping problem.

### 4. A style for each pen

Today there is one `PenStyle` in `Session` (`#pen`, `get pen()`, `setPen()` around
`src/ui/session.svelte.ts:448`). The presets in `src/ui/PenPresets.svelte` edit it, and tools read
it through `Workspace.pen` (`src/tools/types.ts:84`).

Proposal: keep the existing style for mouse and trackpad, and add one style for each Epson pen.
**The presets edit the style of whichever pen drew last** (or the pen in hover range), so a
teacher picks up pen B, taps red, and pen B is red from then on. Show which pen the presets are
editing, with a small "Pen A / Pen B" label. Remember each pen's style between visits the way
other settings are kept (see `src/storage/remembered.ts`).

**This UX is a proposal. Confirm it with the user before building it.** A simpler first cut is two
fixed colours, one for each pen, with no UI.

### 5. Tests

- Unit: the decoder, and the matching of tip-down to `pointerdown` (feed it timestamps).
- Render tests (Playwright) cannot reach a real HID device. Put the connection behind a small
  interface, so a fake can report "pen B tip down" and a test can check that the stroke takes
  pen B's colour.
- The README describes behaviour in detail, and the repo keeps it current. Add a short section on
  connecting the Epson pens.

## Gotchas

- `requestDevice` throws without a user gesture, and cannot be called from a keyboard shortcut
  handler that isn't a gesture. A button click works.
- `getDevices()` returns only devices granted to this exact origin. Pens granted on localhost must
  be granted again at github.io.
- Report ID 1 is used by both the pen interface (A) and the touch interface (C). See the table.
- An HID `inputreport` event arrives for every frame, at about 100 per second while a pen is near.
  Keep the handler to a few field reads. No allocation, no Svelte state updates on every report.
- Opening the devices does not stop the OS pointer events. They still drive the app as they do
  now, which is the point of this design.

## Rejected option: two pens at once

Drawing straight from the HID coordinates would let two pens write at the same time. It needs:

- mapping 0..32767 to the projector's display, then to client and page coordinates
  (`window.screenX`/`screenY`, browser chrome offsets, which display the window is on);
- suppressing the OS mouse events the pens also generate, without breaking the trackpad;
- a second live stroke in the pen tool.

The user chose one pen at a time. Revisit this only if asked.
