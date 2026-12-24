# Epson interactive pens through WebHID: findings and handoff

Written 2026-12-10, after probing an Epson BrightLink 1485Fi from Chrome on macOS with
[`epson-hid.html`](epson-hid.html). Run the probe with `npm run dev` and open
`http://localhost:5173/probes/epson-hid.html` in Chrome. Click **Connect Epson…** and pick every
entry for the projector.

## The goal (decided)

The pens **draw and work the toolbar**, one pen at a time, and **each pen keeps its own colour and
width**. This is for the projector as an **extended display**, not mirrored and not the main
display. In that setup the Mac gives no pointer for the pens, so everything comes from WebHID.

## The device

- USB vendor `0x04B8` (Epson), product `0x0327`. macOS calls it "EPSON EPSON 1485Fi/1485FT".
- Epson's DriverKit driver (`com.epson.driverkit.EPUserHIDEventDriver`, version 4.21) is
  installed and claims the device. **That driver does not stop Chrome from opening the device:**
  `open()` succeeded on every interface, and input reports arrived.
- **The app works as built only on a Mac with that driver installed and enabled** (found
  2026-12-11, on two Macs with the same projector). Apple's own driver reads each of the three
  USB interfaces, and Epson's driver sits on top of each, where the Mac would otherwise make a
  pointer from the pen. With the projector as an extended display Epson's driver makes none, so
  only Chrome hears the pens. On a Mac that has never had Epson's software, the Mac's own pen
  handling takes that place: a cursor follows the pen, in the wrong place, and the page gets that
  cursor's presses as well as the ones the app makes. Nothing is done about that. To check a
  Mac, run `systemextensionsctl list` and look for the Epson line, marked `[activated enabled]`.
- The driver comes with Epson's Easy Interactive Driver, version 4. The app of that name does
  not have to be running, and was not when the pens were first got working. With it running the
  pens work the same (the user tried this on the projector, 2026-12-11), so its login item can be
  left alone. The driver has no process until the projector's USB cable is plugged in.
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
- **BarrelSwitch is the button on the pen's side** (found by the user, 2026-12-10; nobody had
  pressed it in the first session). The projector only reports it while the pen is within two or
  three inches of the screen, so it cannot be used from across the room.
- **With the button pressed the projector says the tip is down too**, at full pressure, whether
  the pen touches the screen or not. From a log of the real thing:
  - Hovering, button pressed and let go: `10 … 10`, one `12`, then `13 … ff 7f` for as long as it
    is held (150 ms in that click), then `10`. So a hover with the button held cannot be told
    from a touch with it held, by the tip or by the pressure.
  - Touching, then the button pressed and let go: `11 …`, `13 …`, then one `10` (a lift that did
    not happen) and `11` again 20 ms later.
  - In that 150 ms click the hovering pen moved about 3 pixels across and 8 down. Pressing the
    button jogs the pen.
- Invert and Eraser never changed. These pens seem to have no eraser end.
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
  coordinates", as the first plan had it, would have to be reversed.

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

**What this changed.** The first plan took positions from the Mac's pointer events and used the
HID reports only to tell the pens apart. In this setup the HID reports are the *only* input the
pens give, so the app makes strokes and clicks from them. What that needs:

- **Mapping.** Pen 0..1 → the projector's display (`getScreenDetails()`, which needs the
  window-management permission) → the viewport (subtract its place on the desktop) → the page.
  The probe's `place()` does this. The viewport's place is exact when learned from any mouse
  event (`screenX − clientX`), and a guess from `window.screenX/outerHeight` before one arrives.
- **No pointer events to match or suppress.** The first plan's questions about the Mac's
  pointer (its type, and how long after the tip it arrives) no longer apply in this setup.
- **Everything a pointer does must be done from HID:** hitting the toolbar and presets, not only
  drawing. See "What was built".
- When the projector is mirrored or is the main display, the driver may well give a pointer as
  the first session assumed. That has not been rechecked, and is not the setup that matters.

The probe now measures both. Press **Screens…** (Chrome asks once for window management), pick
the projector's display in the list, untick "log reports", and draw on the canvas:

- coloured strokes are the HID position laid over the chosen display; grey dots are the OS pointer;
- the status line shows `OS − HID dx, dy px` while the tip is down. Hold the pen still to read it;
- `⏱` log lines give the gap between the HID tip-down and the OS `pointerdown`, and which came
  first.

## What was built

The app reads the pens through WebHID and sends the page what a mouse would have, so drawing,
dragging and the buttons all work unchanged. The README's "An Epson projector's pens" says what a
teacher sees. The code is an add-on, in `src/addons/epson-pens/`, and the rest of the app does
not know of it:

- The add-on is off until **File > Turn On Epson Pens** is chosen, which is remembered on the
  Mac (`src/addons/index.ts`). Until then none of this is fetched, and the projector is not
  opened.
- `index.ts` is where the add-on is started, and holds everything the pens do to the app: whose
  colour is drawn in, which use of the side button does what, and the item in the File menu.

- `epson.ts` reads the 7-byte report: which pen, tip, side button, in range, and where from 0
  to 1.
- `pen-button.ts` tells the side button's uses apart by time and by how far the pen goes, since
  the tip says nothing while the button is held: let go soon is a click, held half a second is a
  long press, and gone more than 30 pixels is a drag (rub out, touching or not).
- `pen-uses.ts` has what a click, two clicks and a long press do, which since 2026-12-24 are
  settings, apart for Teach and for Prep, added to the Settings screen through `Host.addSettings`
  while the add-on is on. The defaults are what the button did before: preparing, a click undoes
  and a long press swaps Pen and Select. Teaching, a click is the pen's next colour, two clicks
  swap Pen and Select, and a long press undoes. `index.ts` carries the chosen action out.
- `pen-clicks.ts` tells one click from two, wherever two clicks are set to do something: a click
  waits 400 milliseconds (`DOUBLE_CLICK`) for a second by the same pen. Where they are set to
  nothing, a click is not given to it and acts at once.
- `place.ts` puts that in the window: onto the projector's display, then less the page's corner,
  then from the desktop's pixels into the page's. See "Placing, zoom and fullscreen" below.
- `projector.ts` says which display is the projector: the one named Epson, or else the one the
  teacher had the window on when connecting. It is never guessed. Until 2026-12-15 a window with no
  display named Epson took its own for the projector, and was drawn on wherever it was.
- `pen-turns.ts` settles which window answers. Chrome gives every report to every tab that has
  opened the projector, hidden ones too (issue 26). Only a showing tab, in a window on the
  projector, with the pen over it, takes a pen. Windows that overlap tell each other over a
  `BroadcastChannel`, and the one that came to the front last has it.
- `pen-rules.ts` decides which of the two files around it is given each report. One pen at a
  time: while one is pressed or has its button held, the other is ignored whole, and must lift
  before it is listened to if it touched meanwhile. A button pressed part way through a stroke
  drops the stroke and nothing more (until 2026-12-24 it was Esc, which also put the pen down
  for Select). After any use of the button the pen rests until its tip has been up for 80 milliseconds
  (`LIFTED`), which is longer than the lift the projector makes up when the button is let go
  with the tip on the wall (timed at 22 to 26), and swallows a button that bounces. A hold of
  the button always ends: let go, out of range, unplugged, or silent for two seconds (`SILENT`).
  So, since 2026-12-24, does a stroke: a tip pressed whose reports stop is let go where it had
  reached after the same two seconds, and at once when another app or window comes to the front,
  with what was drawn kept and nothing clicked. After another app, the pen must lift before it
  starts another. After silence it need not: a tip heard of again still down starts a new stroke
  where it is, since a pen held still may be what went silent. Heard of again with its button
  held, it is made to lift after all, and the button does nothing: it was pressed part way through
  the stroke, as far as anyone can tell. A button's hold given up for
  silence still makes the pen lift, or the hold taken up again would be a second long press.
- `pen-pointer.ts` decides what to send: press, moves, release, click, double click. A double
  click is two taps by the same pen on the same thing, neither having gone more than 10 pixels
  (`TAP_REACH`). One pen at a
  time. A small wobble at the start of a press on anything but the page counts as holding still.
- `epson-pens.ts` is the part that talks to Chrome: the devices, the displays, and the events.
  Every way a pen arrives, at the start, from the File menu, or plugged in later, ends in one
  step that finds the displays, and says so in a notice if Chrome will not give them. It also
  keeps the real mouse from the page while a pen has been heard of near the screen in the last
  150 milliseconds (`PEN_AT_THE_SCREEN`). That is for a Mac that makes a pointer of its own from
  the pens, so that the page is not pressed twice. A real mouse being let go is always let
  through, so that a drag it began before the pen came near can end. It has been tried only against a stand-in: on
  the Mac without Epson's driver, where this was seen, it has not been tried at all.

Each pen has its own colour and width in the session (`penHolder`, `pens`), remembered by
`src/storage/remembered.ts`. The session takes any name for who is drawing, and knows only the
hand by itself: the pens are `epson-1` and `epson-2` because the add-on calls them that.

## Placing, zoom and fullscreen (2026-12-24)

Chrome counts in two kinds of pixel. A display's `left`, `top`, `width` and `height`,
`window.screenX`, `screenY`, `outerWidth` and `outerHeight`, and a mouse event's `screenX` and
`screenY`, are all in the desktop's, which the browser's zoom does not change. `clientX`,
`clientY`, `innerWidth` and `innerHeight` are in the page's: one of those is the zoom times one of
the desktop's, and times `visualViewport.scale` more when the page is pinched. The zoom is
`window.devicePixelRatio` over the display's own `devicePixelRatio`, which Chrome gives with the
displays. Until this date the app took the two kinds for one, which is right only at 100%.

Read from Chrome 159 on a Mac, in a window at 120, 90 of 1000 by 700, display 1920 by 1080 with a
ratio of 2, the mouse at 150, 130 of the page:

| Zoom | `innerWidth` × `innerHeight` | `devicePixelRatio` | The event's `screenX`, `screenY` |
|---|---|---|---|
| 90% | 1111 × 619 | 1.8 | 255, 350 |
| 100% | 1000 × 557 | 2 | 270, 363 |
| 125% | 800 × 445 | 2.5 | 307.5, 395.5 |

In each the bars above the page come to 143: `outerHeight − innerHeight × zoom`. A kiosk window
gave 87 by the same sum, and a page pinched to twice its size fitted the rule too. These are the
numbers in `tests/unit/addons/epson-pens/place.test.ts`. The mouse there was Chrome's own, worked
from a script, not a hand's.

The page's corner is worked out from the window for every report: the bars are taken to be all
above the page. A real pointer event gives the corner exactly, and is believed only while the
bars' total is what it was then, so going fullscreen and coming back need no mouse. A click made
from the keyboard is a mouse event that says it is at 0, 0 of the desktop and of the page (seen
in the same Chrome), so only presses, moves and releases of a pointer are believed.

**Fullscreen was not measured.** Chrome would not go fullscreen under the script on that Mac, by
the page's own request or the window's. So fullscreen rests on the rule, and wants trying.

## Still to try on the projector

00. **Everything changed on 2026-12-24** (phase 3, stage 6), none of it yet tried on a projector:
   - The button's settings: File > Settings…, the six rows named `Epson pen button`. Change one
     for Teach and one for Prep and see each do what it says, by either pen. Set Teach's two
     clicks to Nothing and see a click take its colour at once.
   - The button pressed part way through a stroke: the stroke goes, and the tool stays the pen.
   - A stroke cut short: draw, and without lifting, have someone block the pen from the projector
     for three seconds. The stroke should stay, ended where it was. Draw again while clicking
     another app on the Mac's own display: the stroke stays, and the pens go on working.
   - **Whether a pen held still on the wall goes on reporting.** Press the pen to the wall part
     way through a stroke, hold it as still as a hand can for three seconds, and go on. The line
     should be whole, or at worst two strokes that meet. If it is two (Undo takes back only the
     second part), a still pen goes silent: say so, as two seconds (`SILENT`) may then be too
     short for a tip.
   - Zoom: at 100%, then Chrome's 90% and 125%, a stroke under the pen in each, straight after
     changing the zoom and without touching the mouse.
   - Fullscreen: go fullscreen from the keyboard and draw without touching the mouse. Then move
     the mouse over the page and draw again. Leave fullscreen from the keyboard and do the same
     two: draw, move the mouse, draw. All four strokes should be under the pen. If one drawn
     before the mouse moved is out and the next is right, or the other way about, say which: it
     is not known whether Chrome sends a mouse move of its own, from where the mouse was, as it
     goes fullscreen, which would be believed for where the page is.
   - With Chrome's side panel open beside the page, the pens are out until the mouse is moved
     over the page, and right after: see that it is so, and no worse.
   - Turn the pens off and on again in File, and see one stroke for one stroke.
0. **The side button's rules, as rewritten on 2026-12-11.** They are in `pen-rules.ts` and have
   not been tried on the projector. To try: hold the button and sweep over a stroke, click it to
   undo, hold it still half a second to swap Pen and Select. Click it with the tip resting on
   the wall, and see that no dot is left. Press it part way through a stroke, and see the stroke
   go (and, since 2026-12-24, the tool stay as it was). Use the second pen's button while the first is
   drawing, and see that nothing happens. Say if 30 pixels is the wrong distance for a sweep,
   half a second the wrong wait, or if a pen feels dead for a moment after its button is used:
   that would be `LIFTED`. Whether a pen held quite still keeps sending reports is not known.
   If it does not, a button held still for more than two seconds is given up as silent.
   **And the button while teaching, as changed on 2026-12-14** (issue 20), not tried on the
   projector either: click once for the pen's next colour, twice to swap Pen and Select, and
   hold still half a second to undo. Say if 400 milliseconds (`DOUBLE_CLICK`) is the wrong wait
   for a second click, or if two clicks with the pen resting on the wall are taken for one:
   after the first the pen rests until its tip has been up for `LIFTED`, so a pen that stays on
   the wall has its second click swallowed.
1. **Which physical pen is report 1 and which is report 2.** The app does not need to know, since
   each keeps whatever colour it is given, but the notes should say.
2. **Taps.** Whether `STEADY` (6 pixels) and the double-tap reach in `pen-pointer.ts` suit a hand
   against the wall. Too small and a tap on a layer row starts a drag; too large and short drags
   are swallowed.
3. **The window's corner before the mouse has moved.** It is guessed from the window's edges.
   Check a stroke lands under the pen straight after the window opens, in the `--app` window.
4. **Mirrored, or the projector as the main display.** The driver may give a pointer there, and
   then every press would arrive twice: once from the Mac and once from the app. Not tried.

5. **More than one lesson open, as changed on 2026-12-15** (issue 26). Two tabs in the window on the
   projector, and a window on the Mac's own display: a stroke and a click of the side button
   should reach only the tab that is showing on the projector. Note the name the projector's
   display has on that Mac, and whether the notice about which display it is comes up.

## Gotchas

- `requestDevice` throws without a user gesture, and cannot be called from a keyboard shortcut
  handler that isn't a gesture. A button click works.
- `getDevices()` returns only devices granted to this exact origin. Pens granted on localhost must
  be granted again at github.io.
- Report ID 1 is used by both the pen interface (A) and the touch interface (C). See the table.
- An HID `inputreport` event arrives for every frame, at about 100 per second while a pen is near.
  Keep the handler to a few field reads. No allocation, no Svelte state updates on every report.
- Where the Mac does give a pointer for the pens, opening the devices does not stop it, and every
  press arrives twice. A Mac without Epson's driver is one such place. See "The device". The app
  now keeps the second press from the page, but the Mac's cursor still presses whatever is under
  it outside the window.
- The projector finds a pen by sight. Someone standing between the pen and the projector's sensor
  puts the ink a little off the pen, which looks like a fault in the placing and is not.

## Not built: two pens at once

`Workbench` follows one gesture at a time and the ink layer shows one stroke being drawn, so the
pens take turns. Since the Mac sends nothing for the pens there is nothing to suppress, which
makes this cheaper than it first looked: a gesture for each pointer, and a preview for each
stroke. Revisit only if asked.
