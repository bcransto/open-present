# OpenPresent

A lesson presenter for a teacher's Mac and classroom panel, in the browser. It opens a PDF as page
backgrounds, lets you add text boxes, shapes, polygons, pictures and show/hide buttons on top, draw ink over the page,
and saves everything in one `.op` lesson file.

It is a static web app for Chrome on macOS. There is no server and no account: lessons are files
on your own disk.

## Open it

```bash
open -na "Google Chrome" --args --app="https://bcransto.github.io/open-present/"
```

That opens OpenPresent in its own Chrome window, without tabs or an address bar. It also works in
an ordinary Chrome tab at <https://bcransto.github.io/open-present/>.

## How it works

**Prep and Teach.** The switch at the top right sets what the page is for.

- In **Prep** you build the lesson. Objects can be selected, moved and edited, and the pen draws
  permanent ink. Objects set to start hidden show faintly, so you can still work on them.
- In **Teach** you give it. The top bar goes dark, both side panels hide, and the page fills the
  window. The pen draws class ink and the Shape tool draws shapes and polygons, all on the class layer, a text
  box, shape, polygon or picture that is not locked can be dragged, and a tap on a button shows or hides what it is
  set to, goes to a page, or opens a web link. What the pen, the highlighter, the eraser and the Shape tool need, colours and widths, a size or the kind of shape, sits
  in the tool strip under the tools. A button that is not locked can be both: a
  press that moves is a drag, and one that does not is a tap.

**The window, in Prep.** Layers are on the left, the page is in the middle, the controls for the
active tool or the selected object are on the right, and the tools run down the right edge. The
Library button in the top bar puts the library where the layers are, and puts the layers back.

Either panel can be hidden, to give the page the room. Each has a small button at its edge, on the
side the page is: at the top right corner of the left panel, and the top left corner of the right
one. It hides its own panel and leaves the other as it is. A hidden panel leaves a narrow strip
down that side of the window, and a click anywhere on the strip shows the panel again. `\` hides
both panels while either shows, and shows both once neither does. The page is drawn at the size
its new room allows. Which panels show is remembered on this Mac, for the next window that starts,
and is no part of a lesson. The Library button shows the left panel if it was hidden, since it asks
to see what is in it. While teaching there are no panels, and Prep finds them as they were left.

**Pages.** A portrait page fits the width of the window and scrolls. A landscape page fits whole.
A page from a PDF takes its size from the PDF, which is kept inside the lesson and drawn from at
full sharpness.

In Prep, the Page menu acts on the page in view. It can be duplicated, deleted, or moved earlier
or later among the pages, reset for the next class, and a blank page can be given a size: Letter
either way up, a 16:9 widescreen, or a width and height typed in points. A copy of a page has
everything on it but what is on the class layer, with nothing moved in class, and its buttons show its own
answers. After any of these, the page you see is the one
you would expect: a new or copied page, the page you moved, or the page that took the place of one
you deleted. Undo brings a deleted page back and shows it.

**Zoom.** In Prep the page can be drawn bigger or smaller than fitted. The control at the bottom
right corner of the page area, in a strip of its own under the page so that it is never over any
part of the page, has a minus button, how big the page is drawn, a plus button, and
Fit. The size is a percent of the page fitted to its area, so 100% is fitted in any window, and the
buttons step through 25, 33, 50, 67, 75, 100, 125, 150, 200, 300, 400, 600 and 800: a quarter of
fitted to eight times. `⌥⌘+`, `⌥⌘−` and `⌥⌘0` are the same three buttons, on the main keys or on
the numeric keypad. Command alone with those
keys is left to the browser, which zooms the whole window with them. Two fingers pinching on the
trackpad zoom the page to any size between, about the pointer: whatever is under the pointer stays
under it. A pinch that ends at what reads 100% is the page fitted. The buttons and the keys zoom
about the middle of the page area.

A page that is zoomed scrolls both ways, with two fingers or the mouse's wheel, over the grey
round it: enough of it to reach anything left off the page, and half a page more. A drag with
Space held moves the page in any tool, as the Hand tool's drag does, and draws, picks up and
selects nothing. Space is taken for that only while the pointer is over the page area, and never
while a text box is being typed in, where it is a space, nor when the keyboard was taken to a
button by Tab, which Space then presses as usual. Everything done on the page is done under
the pointer at any size and wherever the page is scrolled to: a drag, a handle, a crop, a stroke.
What is measured in screen pixels stays so: a handle's size, and how near a drag is pulled into line.

The zoom is no part of a lesson and is remembered nowhere. Every lesson opens fitted. Turning the
page keeps the zoom, with the same part of the page in the middle. Teach always fits the page: going
to Teach fits it, and coming back to Prep finds it zoomed and scrolled as it was left. A pinch
while teaching does nothing, nor does one over a panel or the top bar, and none is ever left to
the browser, which would magnify the whole window.

**Off the page.** In Prep an object can be moved off the page, to wait in the grey round it until
it is wanted. It shows there whole, with the page's edge drawn as a line over whatever hangs across
it, and is picked up, resized, turned and typed in there as on the page. It goes no further than a
page's width clear of the page to either side, or a page's height clear above or below: a drag, the
arrow keys and a dragged handle all stop there, a place or a size typed in the Arrange controls is
taken that far and no further, and lining objects up or spacing them out leaves none beyond it. That far, it is still within what a zoomed page
scrolls over, so nothing is lost: zoom out to see it. It keeps its row in the Layers panel, Select
All takes it, and it comes back by a drag or by the buttons that center it on the page.

Nothing new begins off the page. A text box, a stroke of ink and a shape start where the press
lands on the page, and a press on the grey starts none, even on an object that hangs there. A
shape, once started, can be drawn out past the edge as far as an object may be. Ink and the
corners of a freeform polygon stay on the page.

In Teach nothing beyond the page's edge is seen or pressed: an object that hangs over the edge is
cut off there, and one that is wholly off the page is not there at all. A drag in Teach goes by one rule:
the spot that is held never leaves the page, and everything in what is dragged that starts with
its middle on the page keeps its middle on the page. The spot that is held is the point of the
page under the press as the drag begins. It is a point of the object that was pressed, so
wherever the drag leaves it, the object can be picked up again by that same spot. The spot, and
each middle that is on the page, is taken no nearer an edge than thirty points, the same on all
four sides, which is room for a finger. One that begins nearer an edge than that, as an object
prepared at the margin does, is taken no nearer than it began, and can come back. So about half
of an object can hang off the page, at a side or at a corner, and an object less than sixty
points across does not reach the edge at all.

The middle of an object is the middle of what a press takes of it: for a text box the middle of
its words, wherever in the box they are set, and for a polygon a point well inside it, which is
its middle for a plain one and is not for one with a hollow, such as an L, or with a wide head
and a thin stem. An object that is hidden, such as an answer in a group with its button, keeps
its middle on the page too, so it is on the page when a tap shows it.

What the rule does not promise: an object whose middle is off the page, prepared so, has only
the spot it is held by kept on the page, and in a group, if it is not the one pressed, it goes
where the rest go and can be carried right off the page, though no further than an object may be
from its page. Dragging the group back brings it back, as far as what holds the group may go:
something that began nearer an edge than thirty points, once it has been dragged further in,
comes back only to thirty points. A text box drawn in class that hugs its words and is turned is
laid out again where it is dropped, so the spot it was held by need not be a spot of it after.
A step of the command line tool has no press, so nothing but the middles on the page holds what
it moves: it can take an object prepared with its middle off the page out of sight. With no middle
on the page, the one nearest the page holds, and goes no further off. Nothing is
moved by the app of itself. The pictures the command line
tool and the MCP server draw of a page are of the page alone, cut at its edge, in Prep as in Teach.

**Text.** In Prep, with the Text tool, a click on the page starts a text box there: its left edge is
at the click, and its first line is level with it. The box is half as wide as the page, or as wide
as **Width of a new text box** in Settings says, and what is typed in it wraps at that width, so a
sentence runs down the page and not off the side of it. A click too near the page's right edge for a
box that wide gives one that stops at the edge. The box is outlined while it is typed in, at the
width it will have. The Text tool stays in hand, so several boxes can be typed one after another: a
click elsewhere on the page finishes the box and starts another there. `Esc` finishes it and leaves
it selected, with its handles to be dragged, and a second `Esc` goes back to Select with it still
selected. A click on the grey round the page finishes it too. Choosing another tool finishes it,
with that tool in hand: the box stays selected if the tool is Select, and with any other tool
nothing is selected. A box left empty is discarded. A click on a text box that is already there
types in that box, whether or not another is being typed in, and so does a double-click with the
Select tool. A box opened by a double-click is finished by `Esc` or a click outside it, which does
nothing else, and Select stays in hand.

While a box is being typed in, `⌘Z` and `⇧⌘Z` are the box's: they take back and put back what was
typed in it since it was opened, and nothing else in the lesson. They are the box's for as long as
it is open, with the keyboard in it or with nothing, as a click on a bar leaves it. Only in a field
of a panel, such as Size, are they the field's instead, for what was typed in the field, and do
nothing to the box. A run of typing is one step,
however long. A new step begins when the caret is moved, when deleting follows typing, with each
word or line deleted whole, and with each paste, cut or drop. Undo puts the caret or the selection back where it was before the step.
It goes back no further than the words the box was opened with. Once the box is finished, all
that was typed in it is one step of the lesson's own Undo.

To make a box wider or narrower, drag the handle at either side or type a width: see Resizing. For
a label that should be only as wide as its words, tick **Fit width to text** in the Arrange
controls. The box then hugs its words: it grows and shrinks as they are changed, and wraps only at
a line break or the page's right edge. One parked on the grey to the right of the page, with no
edge ahead of it, wraps at the page's own width, so it is out there as it would be at the page's
left edge. Unticked, it wraps at the width it then has. Size and how the lines are set are for
the whole box, not for words inside it.

**Bold, italic, underline, subscript and superscript** can be on some words of a box and not others.
While a box is being typed in, select words and press the button in the Text controls, or its keys:
`⌘B`, `⌘I`, `⌘U`, `⌘,` for subscript and `⌘.` for superscript. The mark goes on all the words
selected, or comes off them if every one had it. Pressed with nothing selected, it is for what is
typed next, and goes on being typed until it is pressed again or the caret is put somewhere else.
A letter is never both below the line and above it: choosing one takes off the other. Letters below
and above the line are smaller and do not move the lines of a box apart. A button is lit when the
words selected all have its mark, or when what is typed next will. New letters are as the letter
before them is, and at the very start of a box as its first letter is. Words pasted in are plain
words and take the marks at the caret, whatever they had where they were copied, and words typed or
pasted over a selection are as the first letter of it was. A mark put on selected words is a step
of the box's own Undo. The label of a shape takes no marks.

With text boxes selected and none open, **Bold**, **Italic** and **Underline** (or `⌘B`, `⌘I`, `⌘U`)
are for the whole of each box: the mark goes on every word, in place of whatever some words had of
it, or comes off every word if the first box selected had it throughout. Subscript and superscript
are for letters, so their buttons wait for a box to be open. With the Text tool in hand and no box,
Bold and Italic set what the next new box starts with.

**A color** can be on some words of a box too. While the box is being typed in, select words and
pick a color under **Color** in the Text controls: the words selected take it, and the keyboard
stays in the box with them still selected. Picked with nothing selected, it is the color of what
is typed next, until another is picked or the caret is put somewhere else. Letters typed after
colored words are their color, as letters typed after bold words are bold, and words typed or
pasted over a selection are the color of its first letter. **Another color** opens the browser's
own color window, and gives the keyboard back to the box once a color is chosen there. The swatch
that is lit is the color at the caret, or of the words selected if they are all one color; when
they are not, none is lit and **More than one color** is written under the swatches. A color put
on selected words is a step of the box's own Undo. A color picked in an open box is for its words
only: it does not become the color new boxes start with.

With a text box selected and not open, a color is for the whole box, as it always was, and it now
takes the place of any colors its words had: every word is the new color. That is also how to
clear the colors of words. To give one word back the color of its box, select it and pick that
color. A box whose words were all given one color, one at a time or together, is saved as a box of
that color.

A linked word that is given a color is drawn in that color and stays underlined, so it still
reads as a link, and a tap on it still opens it. A linked word with no color of its own is a
link's blue, whatever the color of its box. Coloring every word of an open box colors its linked
words with the rest. Coloring the whole box while it is not open leaves linked words blue, and
turns back to blue any that had a color. Colors on words are drawn wherever a page is: in Prep,
while teaching, in thumbnails, in print and in the pictures the command line tool and the MCP
server draw. The label of a shape is one color throughout.

**A web link** can be on some words of a box. While the box is being typed in, select the words
and type the address at **Web link on words** in the Text controls, then press Enter: the keyboard
goes back to the box with the words still selected. While the keyboard is in the field the words
stay marked on the page. The address is read as an object's link is: it must be a web address, a
bare one such as `example.com` is given `https://`, and anything else is refused with the reason
and left in the field to be put right. Linked words are underlined and drawn in blue, in Prep,
while teaching, in thumbnails, in print and in the pictures the command line tool and the MCP
server draw. With the caret inside a link, the field shows its address: typing another changes
the whole link, **Remove** takes the whole link off, and **Open** opens it in a new tab. With
words selected, Remove takes the link off those words alone. A caret at the very start or the
very end of a link is not in it, so the field is empty and waits for words to be selected.

A link grows by what is typed or pasted inside it, a new line too. What is typed at its very end
or its very start is not part of it, so a sentence can go on after a linked word. Words typed or
pasted over a selection are in a link only if everything they take the place of was in that one
link. Two links that touch and open different pages stay two. Putting a link on words, changing
it and taking it off are each a step of the box's own Undo.

While teaching, a tap on linked words opens their address in a new tab, as a tap on an object
that opens a web link does, and the pointer is a hand over them. It does that in place of what a
tap on the box would do: a box that shows and hides, goes to a page or opens a link of its own
still does so from a tap on its other words. Nothing else about the box changes: it can still be
dragged by its linked words, and a press that wanders is a drag and opens nothing. While
preparing, a tap on linked words only selects the box. A link on words is for a box that is open:
with a box selected and not open, the address under Action is the box's own.

A text box takes a press only where its words are. Its box is as wide as it was made, and the
empty part of it is passed through: a press there lands on whatever is under it, or on the page.
So short labels can stand side by side on a line, though their boxes overlap, and a button under
the empty half of a label can still be pressed. With the Select tool a box is picked up, dragged
and double-clicked by its words. With the Text tool a click on a box's words types in that box,
and a click on its empty part starts a new box there. While teaching, a tap or a drag takes a text
box by its words. A box dragged to select takes a text box only if it touches the words. "Where
its words are" is one rectangle: as wide as the longest line, where the box sets its lines, to the
left, the middle or the right, and as deep as the box. It is turned with a turned box, and a box
that hugs its words is all words. It is always inside the box, and never narrower than one line of
the box is deep, unless the box is: a single letter is held by about a square, so that it can be
hit with a finger or a pen, made wider the way the box sets its lines and never past its edge. The empty part is passed through even while the box is selected, so that once a
label has been typed and finished, with `Esc` or a click away from it, the next can be started
beside it. While a box is still being typed in it is otherwise: the whole width of it takes a
click, to put the caret anywhere in it, so a click beside the words moves the caret and starts no
new box. A selected box still shows its whole width, with its
outline and its handles where they were, and they work as before. One thing is new. A handle
reaches a little way into the box from its side, which is where the words begin or end, and over
a letter or two it would cover them, so that the box could not be dragged at all. So where the
words are narrower on screen than two handles, about 40 pixels, a press on them is the box's, and
the handle at that side is taken by the half of it that is outside the box.

Only picking up goes by the words. Everything else goes by the box, as before: lining up and
spacing out, the size in the Arrange controls, what a library item covers, what keeps a box on
its page, and where its handles are.

A box keeps its width when its page is given another size. So on a page made narrower, a box that
wraps at a width can reach past the page's right edge, as any box given a width can: it is not
made narrower to fit, and is put right by dragging its handle or typing a width. That is so of a
new text box too, now that it starts with a width. Only a box that hugs its words is wrapped again
at the new edge. Either way the box stays where it is, unless that is further off the new page than
an object may be, when it is brought back as far as that: see Off the page.

**Pictures.** In Prep there are three ways to put a picture on the page. The picture button
under the tools, which is named Add picture, opens the file chooser. A picture file dragged in from Finder and dropped on the
page lands with its middle where it was dropped. And `⌘V` pastes a picture that was copied in
another app, or a screenshot. Each is one step to undo, and leaves the picture selected, ready to
be dragged. One file is taken at a time: of several dropped together, the first.

A picture can be a PNG, a JPEG, a WebP, a GIF or an SVG. A file is judged by what is in it, not by
its name, and anything else is refused with a notice. The file goes into the lesson as it came,
once, however many times the picture is placed or copied. The one exception is a picture more than
3,840 pixels along its longer side, the width of a 4K panel: it is made that size on the way in and
kept as WebP. An SVG is never made smaller.

A new picture is its own size, a pixel of its file to a point of the page. If that would not fit
on the page with half an inch clear all round, it is brought down in proportion until it does (on
a page less than five inches on its shorter side, a tenth of that side is kept clear instead). It
is never made bigger. From the button or a paste it goes in the middle of the page, and steps ten
points down and to the right of a picture that is exactly there already, as a paste does. Dropped,
it goes where it was dropped, and is then moved by as little as keeps the whole of it on the page.

After that a picture is an object like a rectangle: it is selected, dragged, nudged, locked, hidden
at the start, put on any layer, lined up, copied, turned and deleted the same way, it can be a
button, and unless it is locked it can be dragged while teaching. It has no colours to set. It is
resized by its corners: see Resizing. It is flipped as a line is: see Turning and flipping. It is
cropped with a double-click: see Cropping.

An SVG is always drawn as a picture and never made part of the page, so nothing inside one can run
or fetch anything. A picture whose file is missing from the lesson, or cannot be drawn, shows as an
empty box of its size, crossed corner to corner, which can still be picked up, moved and deleted.
An SVG that says what its own proportions are keeps them when its box is pulled out of proportion:
it is drawn in the middle of the box, where a PNG or a JPEG would be stretched to fill it.

**Cropping a picture.** In Prep, with the Select tool, a double-click on a picture crops it. Eight
black handles appear, at the corners and the sides of the part that shows, in place of the white
ones it is resized by. The whole picture is seen meanwhile, with what is cropped away dimmed, where
it runs over the edge of the page too, as everything that hangs over the edge is seen in Prep. Dragging a handle crops that side, or brings back what was cropped off it. What still
shows stays just where it was on the page and as big as it was, however the picture is turned,
flipped, stretched or cropped already. `Return` keeps the crop, and so does a click anywhere but on
the picture. `Esc` drops it and leaves the picture as it was. However many handles were dragged it
is one step to undo, and a crop that changes nothing is none.

The picture's file is kept whole in the lesson, so a double-click later shows all of it again, to be
cropped another way or not at all. One cropped back to its edges is saved as if it had never been
cropped, where it was before, unless a crop had to bring it back within reach of the page, as below. A lesson
with a cropped picture is therefore no smaller, and whoever has the file can see what was cropped
away.

- **The handles.** One stops at the edge of the picture, and a point short of the side opposite, so
  two cannot be dragged past each other. It does not stop at the edge of the page, since what was
  cropped away can lie past it. A crop is not pulled into line with anything, and Shift and Option
  do nothing to it. A part that is on the page, or within reach of it, never moves, however thin it is. The one time a
  crop moves a picture is when the picture is off the page and the crop leaves what shows further
  off than an object may be: more than a page's width or height clear of the page. Then it is
  brought back as far as that. It stays where that put it, even when it is cropped back to its edges. A press
  that moves less than three pixels is no drag. On a small picture the handles are smaller. `Esc`
  while one is held puts that handle back and goes on cropping. A press on the picture that misses
  the handles does nothing, on what shows or on what is dimmed: it does not move the picture.
- **What else keeps a crop.** Anything else that is done: a press on a button or in a panel, turning
  the page, choosing a tool, going to Teach, saving, opening another lesson, moving the keyboard on
  with `Tab`, and any shortcut but Space held to move the page, which leaves the crop open, as a
pinch to zoom does. The crop is kept first, and then that does what it does to the
  picture as cropped. So `⌘Z` takes back the crop that was being made, the whole of it, and `⇧⌘Z`
  brings it again; `Delete` deletes the picture, and Undo gives it back cropped; an arrow key nudges
  it; and a copy of it is cropped. A handle still held then goes back to where that drag began. The
  Undo button does as `⌘Z` does, even if it was grey until the crop was kept. Redo has nothing to
  bring back once a crop has changed something, as after any change. Closing the window or loading
  it again is not among these: a crop that has not been kept is lost with it, as words still being
  typed in a text box are.
- **Which pictures.** One at a time, whatever else is selected. A picture in a group is cropped alone,
  and stays in it. After `Return`, `Esc` or a click on the page what is selected is what a click on the
  picture would select, its whole group. After anything else it is the picture alone, so that a
  button or `Delete` acts on what was being cropped and not on its group. A locked picture takes no
  double-click, unless Ignore Locks is on. One that starts hidden is shown plainly while it is
  cropped. One whose file is missing or cannot be drawn is not cropped, since there is nothing to see,
  and keeps any crop it has. Nothing is cropped in Teach. A picture moved in class keeps how far it was
  moved, and a picture found on the class layer of a file made elsewhere is cropped like any other.
- **Afterwards** a cropped picture is an object the size of what shows. It is picked up, moved, sized,
  turned, flipped, lined up and tapped by that, and drawn cropped in Teach, in the library's small
  pictures and by the command line tool. Every copy of it is cropped as it is: pasted, duplicated,
  dragged with Option, placed from the library, or on a duplicated page, and its whole file goes with
  it. Only a picture is cropped. The page of a PDF behind a page is not one, and is not cropped.
- **An SVG that keeps its own proportions** is cropped as it is drawn, with the room at its sides
  counted as part of it. Squashed with Shift after it is cropped, it is drawn in its own proportions
  in the middle of where the whole of it would be, as one that is not cropped is, so another part of it
  can show. Resized as usual, it shows the same part.

**One after another.** The Shape tool stays in hand after it has drawn something, in Prep and in
Teach, so the next can be drawn at once. In Prep what was just drawn is selected, and its handles
work: see Resizing. A drag that starts anywhere else draws another, even one that starts inside what
is selected, and a click with no drag draws nothing and lets go of the selection. The kind chosen
beside it is what the next drag draws, and leaves what is selected as it is. A colour or an outline
width chosen then is for what is selected and for the next. Fill is there if either has one: with a
line selected and a rectangle next, it is the rectangle's. To move something, go back to Select,
with `Esc`, `V` or its button: what was selected still is. Each thing drawn is one step to undo.

**Polygons.** The Shape tool draws a polygon in two ways, chosen beside the rectangle, the ellipse
and the line, in Prep and in Teach.

- **Polygon** draws one with equal sides, by a drag, as a rectangle is drawn. The number of sides,
  from 3 to 12, is set with the two buttons beside it, and starts at 5. The polygon is fitted to the
  box that is dragged, so it can be made wide or tall, as an ellipse is a circle made wide or tall.
  It stands on a side: a triangle or a pentagon has its point at the top, and four sides make a
  square and not a diamond. With Shift held its sides are all the same length, and it is as big as
  the further way the drag went. Shift can be pressed or let go at any time before the pointer
  lifts. A drag straight across or straight down draws nothing: there is no room for a polygon in it.
- **Freeform** draws one corner by corner. Each press puts down a corner, where the pointer is let
  go, so a corner can be dragged into place before that. A press on the first corner closes the
  polygon and finishes it, and a double-click there does no more than that. A
  double-click on the last corner finishes it too, since its second press is on a corner already
  put down, and so does `Return`. The corners put down so far are shown as the polygon they make, in its
  colours: that is exactly what finishing would save. A ring marks each corner, a dashed line runs
  from the last one to the pointer, and the ring that a press would finish on is filled in. With
  Shift held the side being drawn is held to a multiple of 45 degrees. Fewer than three corners
  draw nothing. `Esc` drops the whole polygon with nothing added, and leaves selected what was
  before it was begun. It is dropped too by choosing another
  tool or another kind to draw, turning the page, or going to Teach or back. `Esc` while a corner
  is held drops only that corner. A colour chosen part-way is for the next polygon: the one being
  drawn keeps the look it was begun in.

Either way a polygon is saved as its corners and nothing else, so the two sorts are the same kind
of object afterwards. The corners of one drawn corner by corner are kept on the page; one drawn
by a drag in Prep can run past the edge, as any shape can. It is one step to undo. In Prep it is
left selected, as a new shape is. In Teach it goes on the class layer. Either way the Shape tool
stays in hand, and the next press begins the next one.

After that a polygon is an object like a rectangle: it is selected, dragged, nudged, locked, hidden
at the start, put on any layer, lined up, grouped, copied, duplicated, dragged as a copy with
Option, turned and deleted the same way, it can be a button, and unless it is locked it can be
dragged while teaching. A click picks it up where it is drawn: on its outline or anywhere inside
it, even with no fill, and not on the empty parts of the box around it. A selection box goes by
that box, as it does for every object. The Shape controls set its fill, its outline and how wide
the outline is. It has no label, and it cannot be made into a rectangle or an ellipse, nor they
into it. One corner of a finished polygon cannot be dragged by itself to reshape it.

**Selecting.** In Prep, with the Select tool, a click selects one object, and a drag that starts on
an empty part of the page draws a box that selects whatever it touches: it need not hold an object
whole. What is selected shows as the box moves, and `Esc` drops the box and puts the selection back
as it was. Shift and a click adds an object or takes it out, and Shift and a box adds what the box
touches. A box goes by the rectangle around each object, so the space beside a slanting line or
inside a loop of ink counts as touching it. A text box is the one exception: a box has to touch its
words, and not the empty part of it: see Text. It passes over locked objects and class ink, as a click
does. Selecting changes nothing in the lesson, so there is nothing to undo.

**Resizing.** In Prep the one object that is selected shows handles, and dragging one resizes it,
whatever tool is in hand. A rectangle or an ellipse has eight, at its corners and sides, and can be
made no less than a point across or down. A polygon has the same eight, on the box around its
corners, and dragging one scales its corners with the box: its outline stays as wide as it was. A polygon whose
corners are all in one line has no size the other way to scale, so it has two handles only, at the ends of that line.
Only a polygon's corners are saved, each to a hundredth of a point, and nothing remembers the shape it was. So resizing
wears it a little: made bigger and back, or as small as half its size and back, each corner is within two hundredths of
a point of where it was. Made much smaller and back it is worse, by about as many times as it was made smaller: a
polygon 200 points across squeezed to one point across and back can have a corner most of a point out. Undo puts it
back exactly. Turning and flipping do not wear it at all. A line has one at each end, which can go anywhere. A text
box has one at each side: only its width is set, no less than ten points, its height follows its
words, and from then on it wraps at that width instead of hugging them. Ink has none. With Shift
held, a rectangle, an ellipse or a polygon dragged by a corner keeps its proportions, and a line keeps its
direction. A picture has four, at its corners, and none on its sides, which could only squash it.
It is the other way about with Shift: a picture keeps its proportions as it is dragged, and holding
Shift lets it be squashed or stretched. It can be made no less than a point across or down.
A handle can be dragged off the page, and stops where an object may be no further: a page's width
or height clear of the page. `Esc` puts the object back as it was. A size typed in
the Arrange controls does the same thing to the object as a dragged one, with the same least sizes.
A width or a height typed for a picture takes the other with it, so that it keeps its proportions.
With several objects selected there are no handles: they are not resized together. A locked object
has none either, unless Ignore Locks is on. Shift can be pressed or let go at any time before the
handle is let go: the page shows what letting go would leave. Round a small object the handles are
smaller, so that its middle can still be dragged or double-clicked. One less than about 12 pixels
across on screen is covered by them all the same, and is moved with the arrow keys.

A key that changes the page while something is being dragged, such as `⌫` or `⌘Z`, drops the drag
with nothing changed and then does what it does.

**Turning and flipping.** In Prep the one object that is selected also shows
a round handle off the middle of its top edge. Dragging it turns the object about its middle, to
any angle, or with Shift held to steps of 15 degrees. `Esc` puts it back. The handle goes round
with the object and stays where it is left. If it would be off the page it is on the other side of
the object instead, unless that side is off the page too. An angle can also be typed in the Arrange controls, in degrees clockwise: any
number is taken, so -30 is 330. An object that is off the page, and would be turned
or flipped further off than an object may be, is brought back as far as that: until the rectangle
it covers is a page's width or height clear of the page and no more, which is where a drag stops.
A turn or a flip moves nothing that is still within that. There is an allowance
for rounding and for nothing else, since places are put on the hundredths. An object that was
within half a hundredth of a point of the limit, or inside it, and that a turn or a flip leaves no
more than half a hundredth further past than it was, is left where it is: never more than a
hundredth past in all. Anything else past the limit is brought back. The allowance is measured from
the limit, so it does not gather: however many small turns are made at the edge, the object is
never more than that hundredth past. One that begins further off
the page than that is within reach again, to within the hundredth, after the first turn or flip. Two
flips of a picture resting against the limit put it back exactly when neither flip has to bring it
back, which is so of one within half a hundredth of the limit, as a drag leaves it. One that small
turns have left further past, up to the hundredth, can be carried over it by a flip and brought
back, and the second flip then ends a hundredth of a point from where the first began. Text boxes, rectangles, ellipses, lines, polygons, pictures and permanent ink can all
be turned.

A text box, a rectangle, an ellipse, a picture, a polygon and a stroke of ink each keep the angle they are turned to, and
their box is drawn turned with them. Turning a stroke of ink or a polygon changes nothing but that angle: its
points or corners stay exactly as they were, so no amount of turning can wear it.

A line keeps no angle. It is turned by moving its two ends about the point half-way between them,
and its angle is the way it runs from its start to its end. An angle typed for a line puts its ends
on that angle, so a line typed 0 or 90 is exactly level or upright. Its handle stands off the middle of
the line at right angles to it: above a line that runs from left to right. A selected line has no
box round it. It shows its two ends and a pale band along it.

A line, a stroke of ink, a polygon or a picture can also be flipped, left to right or top to bottom, with two buttons in
the Arrange controls. It is flipped as it is seen on the page, about its middle, and twice puts it
back exactly. A polygon is flipped by mirroring its corners, so nothing in the file says that it was. A picture's file is left as it is: the lesson says that the picture is a mirror image, and it is drawn as one, on the page, in a thumbnail and in the library. A picture in a group is flipped alone, picked by its row in the Layers panel, and where it is in the group does not change. A text box is not flipped, and a rectangle or an ellipse is its own mirror image, so
those are not offered it.

A turned object is picked up, boxed, dragged, copied, rubbed out and typed in where it is drawn.
Its resize handles are on its turned corners and sides, and the side opposite the one dragged
stays where it is, to within the hundredth of a point that a polygon's corners are saved to. A typed width or height keeps its turned top-left corner where it is, and X and
Y are that corner: for a polygon, the top-left corner of the box around its corners, as that box is drawn. Lining up and spacing out go by the upright rectangle around a turned object,
and that rectangle is what a drag keeps on the page. A turn itself is not stopped at the page's
edge: it keeps the object's middle where it is. One object is turned at a time, and nothing is
turned or flipped in Teach. Class ink is never turned.

**Lining up.** In Prep, the Arrange controls line up two or more selected objects by an edge or by
their centres, and space three or more out evenly. Two buttons beside those, **On page**, put what
is selected in the middle of the page, across it or down it. One object is centred by the rectangle
it covers as it is drawn, turned or not. Several, or a group, are moved as one block, by one
amount, so each stays where it was among the others: it is the space they cover together that is
centred. A locked object takes no part in any of these: the others are lined up, spaced out or
centred without it. Each is one step to undo.

A drag with the Select tool lines things up too. When what is dragged comes within six pixels on
screen of lining up with something that stays where it is, or with the page, it is pulled the rest
of the way, and a thin line shows what it is lined up with. It is lined up by its edges and its
middle, across the page and down it, with the edges and the middle of each other object and of the
page. Ink is the exception: nothing is lined up with a stroke of ink, since a page of handwriting
would pull a drag every way at once, though a stroke that is dragged is lined up with the rest. Several objects dragged together are one box, the rectangle they cover between them, and a
turned object is the rectangle it covers as it is drawn. Nothing is ever lined up with a thing that
is being dragged with it. A copy dragged with Option held is lined up with everything, the object
it is a copy of among them, but is never pulled back exactly onto that object, where no copy would
be made: the way it was dragged further is left as it was. Hold Command to drag with no pull and no lines: it can be pressed or
let go at any time before the pointer lifts. The pull is as far on screen however big the page is
drawn. It never takes an object further off the page than a drag may, which is decided across the page
and down it each by itself, so an object held at its limit one way is still lined up the
other. And it is for Prep alone:
nothing is pulled while teaching, and the arrow keys move by their own steps.

**Copy, cut, paste and duplicate.** In Prep, `⌘C` copies what is selected, `⌘X` cuts it, `⌘V`
pastes, and `⌘D` duplicates what is selected without touching the clipboard. What is copied goes on
the Mac's own clipboard, so it can be pasted on another page, or in another window that has a
different lesson open. The copies are new objects, and they come in selected, with the Select tool,
ready to be dragged. A paste or a duplicate is one step to undo, however many objects it adds.

- **Option and drag.** With the Select tool, dragging what is selected with Option held leaves it
  where it is and drags copies of it, which land where they are let go and are selected in its
  place. Option can be pressed or let go at any time before the pointer lifts: what counts is
  whether it is held then. Until then the page shows what letting go would leave, so with Option
  held the originals are seen staying put with the copies under the pointer. It is one step to
  undo, named Duplicate. A copy dragged this way lands exactly where it is dropped, even on top of
  another object, and stops where a move does, a page's width or height clear of the page. A locked object selected with the
  rest is copied too, as `⌘D` copies it, though a plain drag would leave it behind. Dragged back
  to exactly where it started, nothing is added. In Teach, Option makes no difference: a drag moves
  the object for the class.
- **Where a copy lands.** In the place its original was. If that would put it exactly on top of an
  object of its own kind, which is what happens on the page it was copied from, it lands ten points
  down and to the right instead, and ten more for as long as that is so. So a paste on another page
  is in the same place, a paste on the same page is beside the original, pasting again and again
  fans the copies out, and something cut and pasted back on its page goes back where it was. The
  copies stay together, on the page or off it as their originals were, and those that would be
  out of reach of a smaller page are brought back within reach of it.
- **What a copy keeps.** Everything about its original but four things. It has a new id. It is not
  locked, even if its original is, so that it can be put where it is wanted. It is where its
  original was prepared, not where that was dragged to in class. And it goes on top of its layer,
  with the copies in the order their originals were in. A copy of something on the class layer goes
  on Middle. Whether it starts hidden is kept.
- **Pictures.** A copied picture takes its file with it, so one pasted into another lesson is whole
  there. The file is still stored once in each lesson, however many copies show it.
- **Buttons.** A pasted button shows the answer that was pasted with it, not the original. If the
  answer was not copied with it, the copy shows nothing: a copy never reaches back to the page it
  came from.
- **What is left out.** A locked object can be copied, but not cut: a cut takes exactly what it
  removes, so a locked object stays on the page and is not copied either, unless Ignore Locks is on.
  Class ink is never copied. Nor is an object of a kind from a newer version of OpenPresent.
- **Typing.** While a text box is being typed in, or the caret is in a field of the controls, the
  same keys copy and paste words, as they do anywhere.
- **In Teach** none of these keys does anything.

Pasting needs no permission from Chrome, and nothing is ever asked. What was copied in OpenPresent
is pasted as objects. Failing that, a picture on the clipboard is added to the page: see Pictures.
Whatever else is on the clipboard is passed over: a paste then does nothing. Something copied in
a newer version of OpenPresent than the window it is pasted in is refused, with a notice.

**Groups.** In Prep, `⌘G` makes one group of the objects that are selected, and `⇧⌘G` ungroups
them. Both are also buttons in the Arrange controls, and each is one step to undo. A group needs
two or more objects. Grouping things that are already in groups makes one group of them all.
Ungrouping takes every member out.

- **On the page, a group is picked up whole.** A click on any member selects them all. Shift and a
  click adds the whole group to what is selected or takes it out, and a selection box that touches
  one member selects the group. So a drag, the arrow keys, Delete, copy, cut and duplicate act on
  all of it.
- **In the Layers panel, a row is one member.** The members stay ordinary objects, each with its
  own row, in its own layer and place: nothing is inside a group. A click on a row selects that one
  object, which can then be restyled, resized, dragged or deleted by itself, or sent to another
  layer, and it is still in its group. A double-click on a text box in a group types in it, and
  when the typing is finished the whole group is selected again.
- **A group of one is no group.** When deleting, cutting or rubbing out leaves one member, it
  stops being in a group, in the same step.
- **Copies.** A pasted, duplicated or Option-dragged group is a new group, apart from the one it
  was copied from. So is each group on a copied page. One member copied by itself is in no group.
- **Locked members.** A locked object can be in a group. A click on the group leaves it out, as a
  click leaves any locked object out, so it stays where it is while the rest are dragged, and is
  not deleted with them. Ignore Locks brings it in. Ungrouping takes it out with the rest.
- **In Teach** a drag of one member moves the group for the class. A locked member stays where it
  is, and so does ink, which is never moved while teaching. Reset Page puts it all back.
- **What a group is not.** Its members are not resized or turned together: a whole group shows no
  handles, as any several objects show none. Lining up and spacing out treat each member as an
  object of its own. A button shows and hides the objects it names, not their groups. Class ink is
  never in a group.

**The library.** The library keeps objects to use again, in any lesson: a button with its answer, a
number line, a set of labelled boxes. It is a folder on the Mac, such as `OpenPresent Library` in
Documents, with one file in it for each item. So it is in Finder and in the Mac's backups, and it
is yours: no items come with the app. It is used while preparing, and is not offered in Teach.

- **The folder.** Press **Library** in the top bar, then **Choose Folder…**, once. Chrome asks to be
  allowed to change what is in the folder. It is remembered on this Mac, for every window, and
  **Change…** at the foot of the panel chooses another. After Chrome has been restarted it has to be
  allowed again, as it does for a lesson's file: the panel says so, with a button that reads Allow and the folder's name, and
  Chrome's question has an answer that allows it every time. If the folder has been moved or
  deleted the panel says that, and another can be chosen. While the folder is first being read
  the panel says it is looking. So the panel is never just empty.
- **Where the panel is.** In the place of the layers, and the Library button puts the layers back.
  The two are not wanted at once, and each has the whole side of the window while it is there. So
  with the library open, objects are selected on the page, and not by their rows.
- **Saving.** Select what is to be kept and press **Save Selection…**. It is given a name, which
  starts as the name of the first thing in it, and that is its file's name: `Number line` is
  `Number line.op`. A character a file name cannot hold, such as `/` or `:`, becomes a dash. If an
  item already has the name, whatever its capitals, you are asked before it is replaced. The
  folder itself is asked whether the name is free, since the Mac's disk decides which names are
  one file. A folder of that name inside the library's folder is in the way, and is left alone.
  A name Chrome will not make a file of is refused with that reason. Saving changes nothing in
  the lesson.
- **What an item keeps.** What a copy keeps: see Copy, cut, paste and duplicate. A group is saved
  as a group, a button shows the answer saved with it, and a picture takes its file. Nothing in an
  item is locked, and class ink is never saved.
- **Placing.** A click on an item puts it on the page where a paste would: with its corner at the
  page's corner, and ten points down and to the right if a copy of it is exactly there already. A
  drag from the panel onto the page puts it where it is let go, with its middle under the pointer,
  and it is then moved by as little as keeps the whole of it on the page. An outline the size of
  what it holds follows the pointer on the way. Let go on the grey beside the page, it is placed
  and moved onto the page, as a picture file dropped there is. `Esc` drops the drag, and so does
  a turn of the page under it, and so does letting go anywhere else: over the panels or the top
  bar. A dropped drag places nothing, wherever the pointer is then let go. Either way it is a
  paste: new objects, selected and ready to be dragged, and one step
  to undo, named Paste. Both are there because the classroom panel and a pen drag as a mouse does,
  which makes the drag the quick way, and a click is what the keyboard can do.
- **Renaming and removing.** The pencil under an item renames it, which renames its file. A name
  another item has is refused. So is a change of capitals alone, which Finder can make. The bin
  removes it, after asking: the file is deleted, and does not go to the Trash.
- **Files from elsewhere.** Any lesson of one page that is put in the folder is an item, whoever
  made it: saved from the app, copied from another Mac, or made by the command line tool. The
  panel looks at the folder when it opens and whenever the window is come back to, so what was
  done in Finder shows on the way back. A lesson file there that is no item is shown greyed, with
  the reason: it has more than one page, nothing on its page, was saved by a newer version, or
  cannot be read. One that could not be read is tried again at every look, in case what was in
  the way has gone. A whole lesson put there is read from the disk once, to find that out, but
  its PDF and pictures are not unpacked. It is not hidden, so that a file seen in Finder is never missing from the panel
  without a word. Files that are not `.op` files, hidden files and folders inside the folder are
  passed over.
- **An item is a lesson.** Its file opens with File > Open like any other, to be changed and saved
  back. Its page is the size of what was saved, in whole points, with at least half a point to
  spare, and what was saved is at the page's corner.

**Scrolling under a drag.** While an object or a selection box is being dragged, in Prep or in
Teach, holding the pointer within 48 pixels of the top or bottom of the page area scrolls a
portrait page, or a zoomed one, down or up, and within 48 pixels of a side scrolls a zoomed one
across, faster the nearer the edge, so a drag can reach a part of the page that was out of
sight. Something picked up near the edge does not set the page off until it is dragged nearer still.
The pen, the highlighter, the eraser, the Shape tool and a resize handle do not scroll the page: a page moving under
a held pen stretches the handwriting. To write further down, scroll with two fingers or the Hand tool.

**Layers.** Each page has five, bottom to top: Background (the PDF page), Base, Middle, Upper, and
Class. New text, shapes, polygons and pictures go on Middle, and ink drawn in Prep goes on Upper. Drag a row in the
Layers panel to reorder it or move it to another layer.

A click on a row selects its object, whatever tool is in hand. Command and a click adds one row to
what is selected, or takes it out. Shift and a click selects every row from the one the selection was last chosen by, a row clicked
alone or with Command, to
the one clicked, both included, through whatever layers lie between, in place of what was selected:
click one row, scroll, and Shift-click another. Shift and a click on a third row runs from the same
first row again. When what is selected was not chosen by its rows, as after a click on the page, a
dragged box or Select All, the range runs from the selected row furthest from the one clicked, so
all of what was selected is kept, and a group clicked on the page stays whole. A locked object between the two is selected with the rest, as its own row selects
it. The class ink row is not among them: it is not selected at all.

The class layer holds what was made while teaching: class ink, and shapes and polygons drawn in Teach. It is
filled only in class, and nothing is moved onto it. In Prep it is a group at the top of the Layers
panel. A shape or a polygon on it has a row of its own and is an ordinary object: it can be selected, moved,
restyled, locked and deleted. All its class ink is one row, which says how many strokes there are
and has a Clear button. To keep something made in class, drag its row down into Upper, Middle or
Base: dragging the class ink row keeps every stroke, as permanent ink, in one step. Class ink is
drawn above everything else on the page, so a shape drawn in class is under the class ink even if
it was drawn after it.

**Locks.** A locked object stays where it is, while preparing and while teaching. In Prep a click
on it lands on whatever is underneath, so it cannot be dragged or deleted, Select All and a
selection box leave it out, it shows no handles, and its place and size cannot be typed. Its row in the Layers panel still selects it, so it
can be restyled, but the row cannot be dragged to another layer or another place in its own. The
padlock on the row locks and unlocks it. The Page menu locks or unlocks
everything on the page at once. **Ignore Locks**, beside the Prep and Teach switch, lets locked
objects be picked up and moved for a while without unlocking them, and goes off by itself on the
way into Teach. A click on a padlock, either of the Page menu's two items or Ignore Locks finishes
a text box that is being typed in, keeping what was typed, before it changes any lock: the typing
is one step to undo and the lock is another. In Teach a locked object is never dragged, and a finger's drag that starts on it
scrolls the page, but a locked button still works when tapped.

**Two kinds of ink.** Ink drawn in Prep is permanent ink, on Upper: each stroke is an object you
can select, move and delete. Ink drawn in Teach is class ink, on the class layer. It is never
picked up on the page, in either mode. It is saved with the lesson and stays until you clear it,
which leaves the lesson's own ink alone, and the eraser takes only class ink while teaching.

**The pen, the highlighter and the eraser.** The pen has four colours, black, red, blue and green,
and its widths. The highlighter is a tool of its own, with its own button and its own key, `L`: it
draws a wide, see-through line in yellow, green, pink or blue, in one of three widths, Narrow,
Medium and Wide. Its ink is of the same two kinds as the pen's. What each was last set to is
remembered on this Mac, the pen's apart from the highlighter's, so going from one to the other and
back changes neither. Their colours and widths are in the tool strip while teaching and in the
controls on the right while preparing.

The eraser rubs out only the ink it touches. A stroke rubbed through the middle is left as two
strokes, one either side, and one rubbed at its end is left shorter. It comes in three sizes,
Small, Medium and Large, chosen where the colours are or in Settings, and the size is a setting of this Mac's. A
ring follows it to show how far it reaches. Everything rubbed out between pressing and lifting is
one step: one Undo brings all of it back. While preparing, the strokes left either side are
objects like any other stroke, in the place the whole one had among the page's objects, and a
button that showed or hid the whole one shows or hides them all. To take all the class ink off a
page at once there is still Clear, and Reset Page. A new end is put on the hundredths of a point,
as every point of ink is, and stays where it is however often the eraser goes over the same place
again: the eraser leaves ink that it overlaps by less than 0.015 points, which is far less than
can be seen. That is exact for ink that is not turned. Each part left of a turned stroke is set
down within 0.0071 points of where it was drawn, half a hundredth each way, so the very same rub
made a second time can take a little more of it: only ink the eraser reaches as the part is then
drawn, a quarter of a point of line at the worst that has been found, and nothing the time after. The eraser is pressed on the page, or on the grey around it and swept on.

**What happened in class.** A lesson keeps each page as it was prepared, and beside that what
happened while teaching it: what is on the class layer, and how far things were dragged. Both are
saved, so a reload in the middle of a lesson loses nothing. A prepared object that is dragged keeps
its own place: it is shown where it was dragged to while teaching, and where it was prepared while
preparing. A shape drawn in class was never prepared anywhere, so dragging it just moves it.
**Reset Page** puts a page back to how it starts, for the next class. Everything
dragged goes back, and the class layer is emptied, as one step that can be undone. What was kept from it is left alone. What taps showed or hid on the page is as it starts again, and the revealer's cover, if it is on, is back over the whole page; neither of those is in the lesson, so they are no step to undo and do not make it Edited. It is the Reset button in the tool strip while teaching, and **Reset Page for the Next Class** in the Page menu while
preparing. Clear, which is beside it while the eraser is in hand, takes the class ink alone and puts nothing back.
**Reset Lesson for the Next Class…**, in the File menu while preparing and while teaching, does the same to every page of the lesson at once, and empties where **Back to where I was** goes: after it nothing of the class is left on any page.
It asks first, since it changes pages that are not in view, finishes a text box that is being typed in, keeping what was typed as a step of its own, and all it takes out of the lesson is one step: one Undo brings that back on every page. What taps showed or hid stays as it starts.
It cannot be chosen when no page has anything to put back, in the lesson or of what taps and the revealer have done, as Reset Page cannot on such a page, so it never
makes a lesson Edited by changing nothing. A copy of a page is of the page as it was prepared. While preparing, what was moved in class is drawn where it was prepared, so a page that carries
such moves looks one way in Prep and another in Teach. The Layers panel says so: a note at its top
says how many objects on the page were moved in class, with a Reset Page button, and each of their
rows has an arrow.

**Buttons.** Any text box, shape, polygon or picture can do one thing when it is tapped while
teaching: show or hide other objects, go to a page, or open a web link. Ink cannot. Select it in
Prep and choose which under Action, at **When tapped while teaching**. Choosing another kind
takes the place of the one it had, in one step that Undo takes back; **Do nothing** takes it off.
Nothing is drawn on the object to say it does something. While teaching, the pointer is a hand over
it, and in Prep its row in the Layers panel carries a small sign for the kind of thing it does.

- **Show or hide objects.** Tick its targets in the list. What a tap shows or hides lasts for the
  teaching session and is never saved: switching to Teach always starts from each object's own
  starting state.
- **Go to a page.** The first page, the previous, the next, the last, a page picked from the
  lesson's pages by its number, or **Back to where I was**. A picked page is kept by the page and
  not by its number, so the jump still lands on it after pages are moved, added or deleted. If
  that page is deleted the object does nothing when tapped, and Undo of the deletion brings the
  jump back. A copy pasted into the same lesson, or a duplicate, keeps a picked page. A copy
  pasted into another lesson, or saved to the library, loses it, since a page there is some other
  page; the other places to go are kept. A jump with nowhere to go, such as the next page from
  the last, does nothing.
- **Back to where I was** goes to the page the last tap jumped from, and tapped again to the one
  before that: a menu, a section and a part of it can be walked back out of. Only a jump made by a
  tap counts. Turning the page with a key or a button changes nothing, so Back still returns to
  where the jump was made from. With no jump made yet it does nothing. The trail is never saved,
  and starts empty each time teaching starts, when a lesson is opened, and at Reset Lesson.
- **Open a web link.** Type the address. It must be a web address, one that starts with
  `https://` or `http://`; a bare one such as `example.com` is given `https://`, and anything
  else is refused as it is typed, with the reason, and when a file that holds one is opened. A
  tap while teaching opens the address in a new tab, brought to the front, which is given no hold
  on OpenPresent's window. If the browser stops the tab, a notice says so: allow pop-ups for
  OpenPresent and tap again. While preparing, a tap only selects, and **Open** beside the address
  opens it. A link is never opened any other way.

**The revealer.** While teaching, the revealer lays a solid black cover over the page, to be pulled
down so that the page is shown from the top a part at a time. It is turned on and off with the
Revealer button under the tools, or `⌥R`. It is on or off for the whole app, not for a page or a
lesson, and that is remembered on this Mac: it is as it was left when the app is next opened,
whatever lesson is opened. While preparing there is no button, the key does nothing and nothing is
covered.

- **What it covers.** Everything from its edge to the bottom of the page, above every object and
  above the class ink. Nothing under it can be seen, tapped, dragged or written on.
- **Pulling it.** A press on the black takes hold of the cover, whatever tool is in hand, and a drag
  moves its edge as far as the pointer goes, down the page or back up it. A press on the part of the
  page that shows goes to the tool as usual, so that part can be written on and its buttons tapped.
  Ink drawn there is hidden again when the cover is dragged back up over it. `Esc` puts the cover
  back where it was when it was taken hold of. It is pulled from the top only.
- **How far.** A strip of the cover 48 pixels deep is always left at the bottom of the page, so
  that there is something to take hold of to pull it back up. Its edge is marked by a grey line,
  with a short bar under the middle of it.
- **When it covers the whole page again.** When the page is turned, when the revealer is turned on,
  and when teaching begins. How far it was pulled is kept nowhere: not for a page that is turned
  back to, and not when the app is closed.
- **Scrolling.** On the classroom panel, which sends two fingers as a trackpad does, two fingers on
  the cover scroll a portrait page as anywhere else, and one finger drags the cover. That is tested
  as a turn of the mouse's wheel, which is what the panel sends, and has not been tried on the
  panel itself. On a true touch screen it is not so: the cover takes every touch on it, so that
  one finger drags it, and two fingers on the cover do not scroll the page. Held near the top or bottom of the page area, the page
  scrolls under a cover that is being dragged, as it does under a dragged object. On a page taller than the window the strip that is left can be out
  of sight below, and is reached by scrolling.
- **Nothing reaches under it.** Whatever starts on the part that shows stops at the cover's edge.
  - **The pen and the highlighter.** While the pointer is under the cover the line does not stop:
    it is drawn along the cover's edge, level, as far across as the pointer goes, and comes away
    from the edge again when the pointer comes back up. So a stroke taken down under the cover,
    along and back up leaves a flat line at the edge between where it went under and where it
    came out. None of the ink is under the cover, for all the line's width. Where less of the page
    shows than half the line is wide, there is no room for it and the pen draws nothing.
  - **The eraser.** It is held clear of the cover in the same way, and slides along the edge while
    the pointer is under the cover, whatever its size and however little of the page shows. Ink
    that is wholly under the cover is never rubbed out. A stroke that straddles the edge is
    another matter, because the eraser takes the ink it touches and ink has width: a wide line
    whose middle is under the cover, with only its upper side showing, is touched by an eraser
    held at the edge and is cut right through, the hidden part of its width with the part that
    shows. A press on the grey beside the cover does nothing.
  - **Shapes.** A shape, a line or a polygon drawn in class ends at the edge, and so does one held
    with Shift: a square or a circle is no bigger than there is room for, and a line held to 45
    degrees stops at the edge without turning.
  - **Dragged objects.** An object dragged down stops going down when the pointer reaches the
    edge, so the place it is held by never goes under the cover, though the part of it below that
    place does.

  Across the page all of these go on as the pointer does.

**Settings.** **Settings…** in the File menu opens a screen of the choices that are about this Mac
and the teacher's hands rather than a lesson: how wide a new text box is and how big the eraser is,
and, where the Epson pens are turned on, what the button on a pen's side does.
None is saved in a lesson. Each is a list to choose from, and takes effect at once, and **Use
Default** beside it puts it back. They are kept on this Mac, and a change made in one window is
made in every other window of the app at once, which also keeps the changes the others made.
**Export** saves them as `OpenPresent Settings.json`, where Chrome saves what it downloads, and
**Import…** reads such a file, so that the work Mac and the home Mac can match. An import makes this
Mac's settings those in the file: a setting the file leaves out, or gives a value it cannot have,
goes back to its default, and the screen names any it gave a value it cannot have. What the file
holds for settings this Mac has nothing for now, such as an add-on's that is off, is kept as it is.
A file that is not a settings file, is damaged or is of another version is not imported, and nothing
changes, and the screen says which; so is a file over a mebibyte, which is not read, as it is too
large to be one. Where this Mac's storage will not take the settings, as when it is full, the screen
says that they hold in this window alone until it is closed: each change after is made to them, and
a change another window makes is taken for every setting but those, until this window's next change
is kept, or the other window chooses the same. The screen is worked by mouse or
keyboard, and while it is open every key is its own, so neither the app's shortcuts nor a polygon
being drawn beneath it take one: **Done** or `Esc` closes it, and a click outside it does not.
Where the Google Drive add-on is on, the settings can be kept in Google Drive too, so that they
outlast the browser being cleared and follow the teacher to any Mac, with no Export or Import: see
**Settings in Google Drive** below.

**What is kept on this Mac.** As it opens, the app asks the browser to keep what the app keeps on
this Mac, the settings, the lesson brought back when a window opens again, the library's folder and
all that is remembered, so that the browser does not clear it by itself, as it may when the Mac runs
short of space. Chrome and Safari answer without asking, by how the app has been used, and Firefox
may ask the teacher, once. The app opens without waiting for the answer, and once the browser has
agreed it is not asked again. The Settings screen says, once the browser has answered, whether it
has agreed. Clearing the browser's data by hand clears it all the same, so
**Export** on the Settings screen is the way to keep a copy of the settings.

**Add-ons.** An add-on is an extra for one setup or another, and the app is whole without it. Each
is a folder in `src/addons/`, and nothing outside that folder knows what is in it. An add-on may
use the app as its own buttons do, keep a lesson somewhere of its own that Save then saves it to
(`src/ui/elsewhere.ts`), offer to keep a lesson that is kept nowhere yet, which Save then uses in
place of asking for a file on this Mac, put items in the File menu and take them out again, and
add settings of its own to the Settings screen while it is on, and offer a place other than this
Mac to keep the settings in too, which the Settings screen then offers the teacher to turn on, and
that is all it is given. An add-on is off until it is turned on: in a browser where it could work,
the File menu has an item for it, such as **Turn On Epson Pens**, and that is remembered on this
Mac. Until then nothing of it is fetched or run, and in a browser where it could not work it is
not offered. Google Drive's add-on is of another kind, asked for by the page's address: opening a
lesson from Drive turns it on, which is remembered on this Mac, and until then the File menu has
nothing for it. Once on, the menu has **Turn Off Google Drive**. Turned off, it keeps no lesson: a
lesson from Drive that is in the window is then kept nowhere, so it is marked Edited and Save
asks where to save it, and a notice says so, and that its file in Drive is as it was last saved;
its link is taken out of the address, as is that of a lesson still being opened, so that loading the
page again does not turn the add-on back on; and it is its Drive file's again when the add-on is
next on. Turning the add-on off undoes no choice the teacher made: a Save As that was under way
then still moves the lesson to its file when the file is written. A lesson that an add-on keeps
says for itself where it is kept, in what the browser stores of it, and only the add-on that wrote
that reads it. A window opened for an add-on's lesson, as by a link, shows that lesson. If a window
that has gone left that very lesson with changes, a window newly opened for it takes it up, changes
and all: a teacher whose Mac restarted, and who opens the lesson from Drive again, finds their
unsaved work in it, and is told what it is, that Drive's copy may be newer, and that Save will ask
before replacing it. Only a window newly opened does so. A window that already had the lesson, and
is only reloaded, takes up nothing: it shows the lesson as it was saved. Nor does a tab that
already had the app open, and then has the lesson's link pasted into its address: it has been a
window of the app's before, and shows the lesson as Drive has it. Any other lesson that another
window left waits for a window opened plainly. Add-ons start once the window's autosaved lesson is
back, so that bringing it back does not undo what one of them did. To take one out for good, delete
its folder and its lines in `src/addons/index.ts`, its own tests in `tests/unit/addons/`, and the
render tests named for it, whose names begin with the first word of its name. `npm run
test:without-addons` does just that to a copy of the project, for each add-on in turn and then for
all of them at once, and runs the type check and the unit tests in the copy; it does not run the
render tests there. There are two add-ons so far: one for the pens of an Epson projector, which is
for one classroom's setup, and one for lessons kept in Google Drive.

**Lessons in Google Drive.** For a school that keeps its lessons in Google Drive. A lesson is
opened straight from Drive in the browser and Save sends it back to the same Drive file. Nothing
of it is kept on the Mac, and Google Drive for desktop is not needed. The add-on that does it is
turned on the first time a lesson is opened or begun from Drive in a browser, so anyone who never
does never meets it.

- **Opening.** In Google Drive, right-click a lesson and choose **Open with > OpenPresent**. That
  needs the OpenPresent app installed from the Google Workspace Marketplace for the account. Drive
  opens the app with the file named in the address. The address then shows the lesson as
  `…/open-present/?drive_id=1GCgo7T3Y4fpYgWqi_HihLJEIhg4-NVhq`, which can be reloaded or kept as
  a bookmark. A lesson in a shared drive, or one shared with the teacher, opens the same way.
- **Opening from inside the app.** Once the add-on is on, **File > Open from Google Drive…** shows
  Google's own window for choosing in Drive, with My Drive and the shared drives, and opens the
  lesson chosen there. **File > Open…** opens a file on this Mac, as ever.
- **Saving a new lesson.** Once the add-on is on, Save asks a lesson that is kept nowhere yet for
  its name, and then for a folder in Google's window, and makes the file in that folder. From then
  on Save sends the lesson to that file. Save pressed again while the file is still being made
  asks for no second name and makes no second file: it waits, and then saves into the file that
  was made. **File > Save to Google Drive…** does the same for any lesson, as a new file. **Save
  As…** keeps a lesson on this Mac, as ever. If the folder already has a lesson of the name, the
  teacher is asked, "This folder already has a lesson of that name. Make another?", and Cancel
  makes none, which a notice says. Looking for one is part of the save: the notice that the lesson is
  being saved shows from before it, and Save pressed meanwhile asks for no second name. The app sees only the files made or opened with it, so only those are counted. If
  Drive cannot say, or takes more than five seconds, the file is made without asking: two files of
  one name do no harm, and a lesson that could not be saved would. If Drive's answer to the making
  is lost, the app asks Drive whether the file is there, as it does for a lesson started in Drive,
  below.
- **Starting a new lesson in Drive.** In Google Drive, **New > More > OpenPresent** asks what the
  lesson is to be called, offering "Untitled Lesson", makes a file of that name in the folder the
  teacher is in, with one blank page, and opens the app on it. It is a Drive file from the first
  moment, so Save sends it there. The question of a second lesson of the name is asked here too, and
  a notice says that the lesson is being made from before Drive is asked whether there is one.
  How Drive is made to list the app is below, under what the add-on needs of Google.
  - It throws nothing away, just as the app's address with `?new` does not (**Starting a new
    lesson by an address**, below): it is the same beginning of a lesson. In a tab with changes
    that are not saved it asks what New Lesson asks. Cancel, at any of the questions, makes nothing
    in Drive and leaves the teacher with their last lesson.
  - It is done once. What Drive asked for is out of the address before anything else is done, so
    neither a reload nor Back makes a second file.
  - If the file cannot be made, the teacher is told why, no file is claimed by the window, and the
    new lesson is in it, kept nowhere, for Save to keep. That is so when the sign-in is not taken,
    when Drive is not reached or does not answer in its time, and when Drive will not let the app
    use the folder: Save then asks for the folder in Google's window, and choosing it there is what
    lets the app use it. If Google signs no one in, no new lesson is begun.
  - If Drive's answer is lost, the app asks Drive whether the file is there, by an ID Drive gave
    out for it beforehand, and makes no second one. If Drive does not answer that either, the
    teacher is told that it is not known, and to look in the folder before saving. What it cannot
    know is whether a file Drive says it does not have was still on its way: the teacher is told
    that it could not be made, and it may yet appear in the folder.
  - If the page is reloaded or closed while Drive is making the file, the file may be there all the
    same: a whole lesson with one blank page, which opens as any other. The app does not know of
    it, and does not make it again.
  - If the hour's sign-in has run out, the page goes to Google and back first, and the name is then
    asked. Turned off while the file is being made, the add-on keeps no lesson: once Drive has
    made it, a notice says that it is there and that the lesson in the window is not kept in it.
- **The rule of saving.** What is written where, and what the window then says, is one rule in one
  place, `src/saving/rule.ts`, for files on this Mac and for an add-on's places alike. It reaches
  no screen, no disk and no Drive: it is told what happened and answers with what is to be done,
  and the session, the File menu and the add-on only carry that out. Its contract is written at
  its head, and a test plays it through twenty thousand runs made at random and checks the
  contract after every step (`tests/unit/saving`). The runs are made from a seed that is new every
  time the tests run, so that they do not pass by the luck of one seed. A run that fails is cut
  down and printed with its seed; `SAVING_SEED=` that seed plays it again, and `SAVING_SEEDS=200`
  plays two hundred new seeds, for a long search. What a search finds becomes a named case, which
  is played every time. The app's own code is played in the same way, against the same contract:
  the session, the File menu, what reaches the disk and what decides when the lesson is stored in
  the browser and brings it back. What stands in is the browser's own windows and file handles,
  and the app's code that reads and writes the browser's storage (`src/storage/autosave.ts`),
  which is played by a plain stand-in that holds one lesson, and those left when a new one was begun
  (`tests/unit/ui/window-saving.test.ts`). Beginning a new lesson, by the address or in a new place,
  is one of the things that happen in the runs, and which lesson a reload brings back is checked.
  The Drive add-on's tests play the same window with the add-on's own keeping of a lesson in a
  Drive file, and its own beginning of one in Drive
  (`tests/unit/addons/drive-link/window-saving.test.ts`). There
  a file is a new handle each time it is come by, and a Drive file a new thing each time it is
  opened, so only the app's own code makes either one place. What it comes to for a teacher: a
  save is of the lesson that was in the window when it was pressed, and to the place it was
  pressed for. Writes to one place never overlap, whichever lessons they are of: Save pressed
  while a save is under way is made after it, once however many times it is pressed, and writes
  the lesson as it is by then. A save to another place does not wait, so a lesson can be saved on
  this Mac while a save to Drive is stuck. One place reached twice is one place: a file chosen
  again with Save As, opened again, or come back with as the window was reloaded, and a Drive file
  opened again. Every file on this Mac is come by in one way (`FilesOnThisMac`, in
  `src/storage/disk.ts`), and nothing that keeps a lesson in a file or writes to one takes a
  handle that has not been through it. A lesson takes a new place and its name only once the save
  there has worked, and it is kept where the teacher last chose: a Save As that finishes late does
  not undo one pressed after it, and a plain Save that finishes late does not take the lesson
  back. A save that fails leaves the lesson with the name it had, not saved, and kept where it
  was. A save marks as saved what it wrote and no more: words typed while it is under way are
  still marked Edited when it is done. Words in a text box that is being typed in are taken into
  the lesson when Save is pressed, and the box is closed then; a box begun after that is not
  closed by a save that waited. Save on a lesson that is kept nowhere, and is still being written
  to the first place chosen for it, goes into that place and asks nothing more. While the question
  of where to save it is still open, each Save asks for itself, so a window that never answers
  holds no later Save up. A write to a file on this Mac is given no time limit, since one that was
  given up could still land. If it has not ended after ten seconds the teacher is told it is
  taking long, and that Save As saves the lesson somewhere else meanwhile; that notice goes when
  the write ends. A notice that a save failed is not taken away to say so: it stays, and the write
  is said to be taking long once that notice has gone, if it has still not ended. If another lesson is in the window by the time a save's turn comes, that save is
  dropped: the new lesson is never written over the old one's file, nor called by its name. A Save
  that waits for the place the lesson was kept in is dropped once a Save As has worked, whether
  that Save As was pressed before the Save or after it: whatever the Save would have written that
  the new file lacks still shows as not saved. If that Save As fails or is closed, the Save is
  made. The notice of a save that failed says what
  happened and what the teacher can do. It goes when a save to that place works, when a save
  anywhere else that was pressed after it works, and when that lesson leaves the window. A Save
  window that could not be shown is told in the same way, in words that say which save was not
  made. A notice of where the lesson is kept, or of what Save will do with it, shows while what
  it says is so and goes exactly when it stops being so. Such a notice says one of five things:
  that the lesson is saved in a place, as "is saved in Google Drive"; that it is kept nowhere,
  so that Save will ask where; that it is not kept in a file that was made of it; that it is
  kept in a place and not saved there, so that Save will write it there, as of work another
  window left, or of a save that Google's sign-in stopped; or that it is saved in a place as it
  was, and has been changed since. "Is saved" goes when the lesson is changed, or its file is
  written with anything but the lesson as it stands. "Kept nowhere: Save will ask where" goes
  when the lesson is kept somewhere, and as soon as a save that will keep it has its place and
  is being written, since Save would then go there and ask nothing; said at such a time it is
  not shown, and if that save fails, that it failed is what is said. "Not saved there" goes
  when a save of the lesson there works. "Changed since" goes when nothing is unsaved any
  longer: when a save has all of it, or the changes are undone. "Is saved", "not
  saved there" and "changed since" each also go when a save that works, or the add-on, puts the
  lesson somewhere else, whenever that save was pressed. A change to the lesson takes none of them
  away while it is still so, and neither does a save that leaves it so; the teacher can dismiss any
  notice, and one that has gone is not said again by itself, though it come to be so again. The one
  exception is a write that is taking long: if other words took the place of that notice and then
  go or are dismissed while the write has still not ended, it is said again. What the app or an
  add-on puts in the notice bar is said through one door, `Session.showNotice`, which does not
  compile without what the words say of keeping, or that they say nothing of it; the only other
  words shown there are the rule's own, of a save that failed or is taking long. (The Settings
  screen and the library panel say things of their own, in their own places, which are not
  notices.) The sentences said with a claim are made in one place, one that a save is ended with
  among them (`WORDS` in `src/addons/drive-link/telling.ts`), each with its claim, and the add-on's
  tests play each of them in the world the rule is tested in, which judges it by what was pressed
  and written: only that playing can find a claim that is wrong for its sentence
  (`tests/unit/addons/drive-link/words.test.ts`). Whether a sentence that is said to say nothing of
  keeping does say nothing, the compiler cannot know. A test reads the app's code for that
  (`tests/unit/notices.test.ts`), and it is a net with holes, which its head lists: it knows a
  sentence of keeping only by a list of words, and it does not see words that come from an error's
  message or are worked out as the app runs. What an add-on says that is so only while it is on, as
  words that name its items in the File menu or say that it is opening a lesson, goes when the
  add-on is turned off. That a save failed is so still, and stays; where what the teacher is told
  to do about it is in the menu only while the add-on is on, or is a Save that goes to Drive only
  then, that part gives way to what can be done with it off, which is Save As. A save that fails
  once it is off is told so from the first. The random runs of the rule check after every step that
  no notice of this kind shows while untrue, and excuse none. If another lesson is in the window by
  the time a slow save fails, only what happened is said.
- **Signing in.** The app signs in to Google with the school account. It asks for the files the
  teacher has opened with OpenPresent, and no others. Signing in takes the whole page to Google and
  back, since a pop-up would be blocked when a link is opened. The sign-in is kept in the tab for
  the hour it lasts. If Drive has no such file for the account signed in, when a lesson is opened
  or when one is saved, **File > Sign In to Google Again** lets the teacher choose another
  account. A lesson with changes comes back with them, still its file's. If the browser cannot
  store the lesson first, the teacher is asked whether to lose the changes before the page goes.
- **Saving.** Save sends the lesson to its Drive file, leaving its name, its folder and who it is
  shared with as they are. If the file was changed in Drive after it was opened here, by a
  colleague or in another window, the teacher is asked before it is replaced. If the hour's
  sign-in has run out, the page goes to Google and back first, with the lesson's changes stored in
  the browser meanwhile, and is then saved. That save on the way back is the one time a lesson is
  saved without Save being pressed again, and it is for the page that comes back from that trip
  alone. The browser is given five seconds to store the changes, there and wherever else the
  add-on waits for the lesson to be stored. If it has not by then, the page does not go: the
  teacher is told that they need to sign in to Google again, that this browser cannot hold the
  lesson while they do, and that Save As keeps it on this Mac. A save could not be made on the way
  back without the lesson there. If the sign-in does not work, the teacher is told the lesson was
  not saved, nothing is left to save it later, and the lesson is still the Drive file's, with its
  changes, so that Save can be pressed again. **Save As** puts the lesson in a file on this Mac,
  and from then on it is kept there and not in Drive.
- **When Drive does not answer.** Drive is given half a minute to begin its answer to a request,
  and then half a minute for each next piece of the answer. It is a limit on silence, so a large
  lesson that is still coming is not cut off, and one that stops coming part way is given up. A
  request that sends a lesson is given the half minute and the time the lesson takes over a slow
  link, 400 kilobits a second, so a lesson of 2 megabytes has 70 seconds. A save that runs out of
  time is a save that failed: the teacher is told, and the lesson stays marked Edited and stored
  in the browser. Where Drive did not answer in that longer time, the notice says the
  connection may be too slow for the lesson, and names Save As to this Mac, since Save again would
  go the same way. Where the lesson was sent to its file and Drive did not say what came of it, or
  failed as it took it, the notice says that it may not have been saved, not that it could not be.
  A lesson that Drive does not answer for as it is opened is told as not opened. A save that seemed
  to fail may have reached Drive all the same, and so may one that was on its way as the window was
  reloaded. The next Save finds the file changed, and if the file holds exactly what this window
  sent, it asks nothing about it: only a change that is someone else's is asked about. What was
  sent is stored in the browser with the lesson before it goes, so the window that comes back after
  a reload still knows its own save.
- **A file in Drive's trash.** Drive still serves a file that is in its trash, and still takes a
  save over it. So the add-on asks Drive whether the file is there, each time it opens a lesson
  and before each save. A lesson whose file is in the trash is not saved into it: the teacher is
  told where the file is, the lesson stays marked Edited and stored in the browser, and they can
  restore the file in Drive and save again, or keep the lesson as a new file with **File > Save
  to Google Drive…**. A link to a file in the trash says so and opens nothing.
- **A lesson with changes in the window.** A lesson from Drive is not opened over changes that are
  not saved without asking, and is asked about once. If the teacher keeps them, the address goes
  back to the lesson that is in the window, so a reload asks nothing again, and if that lesson is
  kept nowhere yet the teacher is told that Save will keep it as a new file. The lesson from Drive
  waits, and **File > Open Linked Lesson** opens it when they are ready, as once the lesson in the
  window is saved on this Mac. The item is in the menu only while a lesson waits. It goes once a
  lesson from Drive is opened in the window, or the lesson in the window is itself saved to Drive,
  since the address then names that file.
- **Reloading.** A reload opens the lesson from Drive again. One with changes that were not saved
  comes back with them, still the Drive file's. The lesson says which file it is the lesson of, and
  at which saving of it, in what the browser stores of the lesson itself. Nothing else is taken as
  saying so, not the address and not anything else in the tab, so a new lesson, or one another
  window left, is never taken for a Drive file's and saved over it. A lesson from Drive that a
  closed window left with changes is its file's still in the window that takes it up. Drive is not
  asked, and the page does not go to Google, until the lesson is saved: however slow Drive is,
  Save sends the lesson to its own file and never offers to make another. The save then asks
  Drive whether the file has changed, or is gone, as any save does.
- **A link to a lesson not yet opened here.** Google lets the app see only the files the teacher
  has opened with it. A link to any other lesson, such as one a colleague sent, shows Google's
  window with that lesson in it, and choosing it there opens it. After that the link opens it
  directly.
- **What it will not do.** The top of My Drive itself may not be offered as a folder to save in.
  Opening and saving need the network.
- **The address.** The address names the lesson in the window for as long as it is kept in Drive.
  A new lesson, or one opened or saved some other way, takes the link off.
- **Settings in Google Drive.** Once the add-on is on, the Settings screen offers **Keep in Google
  Drive**, which turns it on for that Mac, and **Stop Keeping in Google Drive** turns it off again.
  Nothing is put in Drive until it is pressed. Then the settings are kept in a file the teacher can
  see, `OpenPresent Settings.json`, which the app makes at the top of My Drive and finds again from
  any Mac, in whatever folder of My Drive it is moved to and whatever it is renamed, with no window
  for choosing. Only the teacher's own is used: one a colleague shares with them, or one moved to a
  shared drive, which is then the drive's, is not, even by a Mac that matched with it before. All
  the settings go there, an add-on's too, as Export writes them; nothing else remembered on the Mac
  does. The copy on the Mac stays, and is what the app runs on.
  - **When.** They are matched only while the window is signed in to Google, which happens when a
    lesson is opened from Drive or saved to it: as it comes back signed in, as a signed-in window is
    reloaded, five seconds after the last of a run of changes in any window, and with **Match Now**.
    A change made in the five seconds before the window is closed reaches Drive only when this Mac
    next matches. The app never goes to Google just for the settings as it opens. **Sign In and
    Match Now**, which the screen has in place of **Match Now** while the window is not signed in,
    goes to Google and back, keeping the lesson as for any sign-in, and says how it went in a
    notice.
  - **Which wins.** Whichever set was changed last, as a whole. Each Mac remembers what it and Drive
    held when they were last matched, and Drive's revision of the file then: when only one side has
    changed since, that side's wins, and no clock is asked. Only when both have changed since, or
    the Mac has not matched with that file before, are the times of their last change compared,
    which the Mac keeps beside the settings and the file carries. A Mac that has never changed a
    setting, or whose settings were kept before the time was, then takes Drive's. When the two hold
    the same, nothing is written. Both are read by the one rule for that: a value a Mac keeps that a
    setting can no longer have, as from an older version, is that setting's default to it, and is
    compared and put in Drive as that, so such a Mac writes once and not at every matching. What a
    Mac keeps for an add-on that is off there goes to Drive untouched. The screen says when they were last matched and which way it went,
    with when the set that won was changed, and every other window of the Mac says the same. What Drive
    held before a Mac's set replaced it is in the file's version history in Drive.
  - **Clocks.** The times are each Mac's own clock. While a Mac's clock is more than five minutes
    off Google's, and both sides have changed and say when, or Drive has no settings file yet, nothing is taken or written, and the
    screen says by how much and to set the time in System Settings. A Mac's own counts as changed no
    later than now, and what Drive holds no later than Drive says the file was last saved, so a Mac
    whose clock ran fast cannot make its set win for ever. A Mac whose clock is off when it alone has changed, or cannot be
    checked against Google's, puts its settings in Drive saying nothing of when they were changed,
    so that no other Mac compares with that time. Where both sides change, a few minutes apart, on
    Macs whose clocks are off by less than five minutes, the set changed first may win.
  - **Two Macs at once.** Drive takes no condition on a save, so the file is looked at just before
    it is saved over and just after: when another Mac saved it in between, nothing is sent, or the
    matching begins again from what Drive holds then, so that both come to the set changed last.
    Only when two Macs save within the same moment, each looking before the other saves, can both be
    told their set is in Drive: then the one Drive saved last holds, whichever was changed later,
    and the other Mac takes it the next time it matches, as only Drive's has changed since, and says
    so. Two files made at the same moment by two Macs are both left in Drive: every Mac uses the one
    made first, which Drive is asked to give first, and the screen says there is another to put in
    the trash. When Drive says it could not look everywhere, nothing is matched that time.
  - **When it cannot be done.** The screen says so, and the app goes on with the Mac's settings as
    they were: the sign-in run out (**Sign In and Match Now** then matches), Drive not reached or
    saying no, in its words, the file in Drive's trash, deleted, moved to a shared drive or given to
    another (a change does not make a new one; **Match Now** does), a file that is damaged or of a
    newer version (it is left as it is, and nothing is taken from it), the Mac's clock off, or
    another Mac saving each time. Where the Mac's storage will not keep the settings, what Drive
    gives holds in that window, as for any change.
  - **Turned off.** The file is left in Drive as it is, for any other Mac that matches with it, and
    the screen says so: the app never deletes it. A matching under way as it is turned off, or as
    the add-on is, takes nothing from Drive and begins no saving there after; a saving already sent
    to Drive may still arrive. Clearing the browser's data turns it off too, even under a window
    left open, which then matches nothing until it is turned on again, and says so as it finds it
    off. Export and Import are as they were, and an exported file carries no time.

The sign-in is the "OpenPresent" client in the school's Google Cloud project (`google.ts`), and
only the school's accounts can use it. Google gives the app a file opened with Open with only when
that client is in the same project as the Drive app's own settings. Google's window for choosing
needs the Google Picker API turned on in that project, and an API key, also in `google.ts`, that
is restricted to the Picker API and to the websites `https://bcransto.github.io/*` and
`https://docs.google.com/*`. Google's window is fetched from Google when it is first shown.

For OpenPresent to be in Drive's New menu, the Drive app's settings must say that it makes files. In
the [Google Cloud console](https://console.cloud.google.com/), in the school's project:

1. Open **APIs & Services**, then **Google Drive API**, then the **Drive UI integration** tab.
2. Tick **Creating files**. A field called **New URL** appears.
3. Put `https://bcransto.github.io/open-present/` in **New URL**. Drive adds its own `?state=` to it.
4. Leave **Document name** blank if it is there: Google no longer uses it. Leave every other field as
   it is. They are what Open with uses, and that works.
5. Press **Submit**.

Google's guides do not say how soon the menu changes, only that a new icon can take a day. An app is
in the menu of those who have it installed, as it must be for Open with.

Starting a lesson from Drive's New menu is tried only against the fake Google of the tests, which
follows [Google's guide to it](https://developers.google.com/workspace/drive/api/guides/integrate-create):
the address holds a `state` with `action`, `folderId`, `folderResourceKey` and `userId`. These are
not known until it is tried on real Google. Whether the app, which may use only the files opened or
made with it (`drive.file`), may make a file in the folder Drive names: no guide says, and if it may
not, the teacher is told to choose the folder in Google's window. What Drive sends when the teacher
is in no folder: with no `folderId` the file is made at the top of My Drive. And whether a browser
may send the key of a folder that Drive gives a `folderResourceKey` for. It is sent back as
[Google's guide](https://developers.google.com/workspace/drive/api/guides/resource-keys) says to, with
the two requests that name the folder, and the guide does not speak of browsers.

To take the add-on out, delete
`src/addons/drive-link/`, and in `src/addons/index.ts` its entry in `ADDONS` and the line that
imports `./drive-link/listed`; and its tests, `tests/unit/addons/drive-link/` and
`tests/render/drive-*.spec.ts`.

What follows is about the Epson setup only.

**An Epson projector's pens.** With an Epson interactive projector as a second display beside the
Mac's own, the Mac gives no pointer for the projector's pens: the cursor does not move and nothing
is clicked. Chrome can read the pens from the projector itself, so the app does that and works as
if each pen were a mouse. This was found and tried on a BrightLink 1485Fi.

- **What the Mac needs.** Epson's driver for the pens, which comes with Epson's Easy Interactive
  Driver, has to be installed and allowed on the Mac. Epson's app need not be running, and does no
  harm if it is. The driver is what keeps the Mac from making a pointer of its own for the pens.
  On a Mac without it a cursor follows the pen, in the wrong place, and presses when the pen
  does. The app keeps that cursor from the page while a pen is at the screen, so the page is not
  pressed twice, but nothing can keep it from whatever it is over outside the app's window. So
  the driver is still needed. To check, run `systemextensionsctl list` in Terminal and look for
  the Epson line.
- **Turning them on.** Choose **File > Turn On Epson Pens**, once. It stays on for this Mac
  until **Turn Off Epson Pens** is chosen.
- **Connecting.** Then choose **File > Connect Epson Pens…**, with the mouse, in the window that is
  on the projector. Chrome lists the projector three times: pick every EPSON entry. Chrome then asks
  to see where the displays are, which is how the projected picture is found on the desktop. Both
  are asked once. After that the pens are taken up by themselves when the window opens, and when
  the projector is plugged in while it is open, the first time or again. If the pens are there
  and Chrome has not been allowed to see the displays, a notice says so, since only choosing the
  item again can put that right. The item is there only in a browser that can read the pens.
- **What a pen does.** Whatever a mouse does there: it draws with the pen tool, rubs out with the
  eraser, drags objects, the revealer's cover and rows of the layers list, taps buttons, and opens
  and closes the menus. Two taps together are a double click, if they are by the same pen, on the
  same thing, and neither went anywhere: two quick strokes are not one.
- **The button on a pen's side.** Two things it does are fixed, in both modes. Held while the pen
  is swept over the page, the pen rubs out instead, whatever tool is in hand, and is that tool
  again when the button is let go. The pen need not touch the screen for this. And pressed part
  way through a stroke or a drag, it drops what was being done and nothing more: the tool in hand
  stays in hand. The rest is the teacher's to choose: see **Setting the button**, next. The
  projector only sees the button while the pen is within a few inches of the screen, so none of
  this works from across the room. And while the button is pressed the projector reports a touch
  whether there is one or not, so the app cannot tell a pen that is touching from one that is
  near: a sweep is a pen that goes more than 30 pixels with the button held. Once the button has
  been used the pen does nothing more until its tip has lifted from the screen, so letting go of
  the button with the pen on the wall leaves no dot.
- **Setting the button.** What the button does at a click, at two clicks, and held for half a
  second with the pen kept still, is set on the Settings screen, apart for **Teach** and for
  **Prep**: six settings, each named `Epson pen button`, with its mode and its use. They are there
  for as long as the pens are turned on, and what was chosen is kept while they are off. Each can
  be: nothing, undo, redo, that pen's next color, swap drawing tool and Select, next page, previous
  page, and in Teach alone the revealer on or off. The third use is listed as "held for half a
  second". Nothing clears the page or resets the lesson, so that a button
  knocked by a thumb cannot. That pen's next color gives the pen whose button it was its next colour, in the
  order of the presets and round to the first again: the pen's colours, or the highlighter's while
  the highlighter is in hand. Swap drawing tool and Select swaps the Pen tool or the Highlighter for Select,
  or any other tool for whichever of those two was last in hand. Both pens go by the same
  settings, and each still keeps a colour of its own. Until they are changed they are as the
  button always was. In **Teach**: a click is that pen's next color, two clicks swap drawing tool
  and Select, and held for half a second it undoes. In **Prep**: a click undoes, two clicks are
  nothing, and held for half a second it swaps drawing tool and Select. Where two clicks are something, a single click takes effect four tenths of a
  second after it, which is how long a second click is waited for, and between the two clicks a
  pen that is touching the screen has to be lifted from it. Where two clicks are set to nothing
  there is no wait: each click acts at once, so two of them in Prep undo twice. These travel with
  the other settings, by Export and Import and to Google Drive where that is turned on.
- **A colour each.** Each of the two pens keeps its own colour and width, for the Pen tool and for
  the Highlighter apart, and so does the mouse. The eraser's size is one for them all.
  A preset changes only whoever tapped it, and the presets show those of whoever pressed last.
  These are remembered on this Mac.
- **One at a time.** While one pen is down in a window, or has its button held, that window does
  not listen to the other at all, tip or button. If it was touching meanwhile, it must lift and
  start again. Two windows side by side can each have a pen of their own.
- **What a pen cannot do.** Chrome keeps some things for a real mouse or keyboard: the windows for
  opening and saving a file, adding a picture and starting from a PDF, the colour picker's own
  window (its swatches work), and typing. A pen shows no tooltip. Those are done at the Mac.
- **Where the window is.** The pens are placed by where the window is on the projector's display,
  which is looked at afresh for each thing a pen says. So a window that is moved, or goes
  fullscreen and comes back, is placed at once, with no need to move the mouse over it first. The
  page's corner is worked out from the window's edges, taking Chrome's bars to be all above the
  page: that is right for an app window with only a title bar and for a window of Chrome's with
  its tabs and toolbar, as read from Chrome on a Mac, and by the same rule for fullscreen, which
  has not been tried anywhere yet. None of this has been tried at a projector. Where Chrome has
  something beside the page or under it, such as its side panel or its developer tools docked
  there, the pens are out by up to that panel's size, half of it for one at the side and all of it
  for one underneath, until a real mouse is pressed or moved over the page: that says exactly
  where the page is, and holds until Chrome's bars change.
- **Zoom.** The pens are placed for whatever zoom the browser is at, 90% or 125% as well as 100%,
  and for a page pinched larger on the trackpad. Chrome counts the desktop in one kind of pixel
  and the page in another, larger or smaller by the zoom, and the app keeps the two apart
  (`src/addons/epson-pens/place.ts`). That rule was read from Chrome on a Mac at those zooms, and
  the app tried there against a stand-in for the projector: at a real projector no zoom but 100%
  has been tried.
- **When a stroke is cut short.** A stroke is kept, ended where it had reached, when the pen says
  nothing for two seconds in the middle of it, as when someone stands between the pen and the
  projector, and when another app or window comes to the front. So is what was being rubbed out.
  Nothing is clicked by a press ended so. After another app has come to the front, and after
  rubbing out, the pen does nothing more until it has lifted. After a silence in the middle of a
  stroke it need not lift: heard of again still touching, it starts another stroke where it is, as
  a pen held quite still against the wall may only have stopped saying so. But heard of again with
  its button held, the button was pressed in the silence, which is the button pressed part way
  through a stroke: nothing comes of it, and the pen does nothing until it has lifted. The pens go on working
  while another app is in front, so long as OpenPresent is what the projector shows. A stroke is
  dropped, not kept, only when its tab goes behind another, or when another window of the app
  turns out to have the pen.
- **Which window answers.** Only one does, however many lessons are open: the tab that is showing,
  in a window on the projector, with the pen over it. Where two windows on the projector overlap
  it is the one that came to the front last. If neither has been in front since its lesson was
  loaded, as when Chrome brings its windows back, the app cannot know which is on top and takes
  one of them: click the one on top with the mouse to settle it. A tab behind another, and a
  window on another display, are left alone. A stroke under way is dropped, not kept, if its tab
  stops showing or another window turns out to have the pen. Chrome cannot say what another
  app's window covers, so a pen used on one that partly covers OpenPresent still reaches the
  lesson beneath.
- **Which display is the projector.** Its name says so if it has "Epson" in it. If not, the app
  takes the display the window is on when **File > Connect Epson Pens…** is chosen, and remembers
  it on this Mac. Choosing the item again with the window on another display changes it. A
  laptop's own display is not taken while there is another beside it. The only display there is,
  as when the Mac is mirrored, is remembered apart from one chosen beside others, so a projector
  used both ways is connected once for each. Where another display has the same name and size, the
  two cannot be told apart until one of them is given another resolution. Until the app knows
  which is the projector the pens do nothing, and a notice says what to do.
- **What is still untried.** All of the above is tried against a stand-in for the projector, fed
  what the projector was recorded to send, and the placing against what Chrome on a Mac reports
  about its window at 90%, 100% and 125%. None of what changed on 24 December 2026 has yet been
  tried at a projector: the button's settings, the button pressed part way through a stroke
  leaving the tool as it is, a stroke kept when the pen goes silent or another app comes to the
  front, and the placing at a zoom and in fullscreen. Fullscreen could not be brought about on
  the Mac the placing was measured on, so there it rests on the rule alone. And it is not known
  whether a pen held quite still against the wall goes on reporting: if it does not, a stroke
  paused for two seconds is ended there, and what is drawn after the pause is a second stroke.
  [`probes/EPSON-PEN.md`](probes/EPSON-PEN.md) lists what to try.

**Files.** File > Save writes a `.op` file wherever you choose, and later saves go to the same
file. OpenPresent also keeps a copy of the open lesson in Chrome about a second after every
change, and brings it back when the window is reopened, so a crash or a reload loses nothing.
The library's items are `.op` files too, in the folder chosen for them.

**Printing, and saving as a PDF.** **File > Print…**, or `⌘P`, prints the lesson, while preparing
or while teaching. It asks three things and then opens the Mac's own Print window, where a printer
is chosen or, under **PDF**, **Save as PDF**.

- **Pages.** All of them, or the one in view. There are no page ranges: the Print window has its
  own.
- **Each page.** **As prepared** is the lesson as it starts: no class ink, nothing made in class,
  nothing moved in class, and each object showing or hidden as it starts. It is what Reset Lesson
  would leave, and nothing is reset to print it. **As it stands now** is the page with what was
  drawn and made in class, each object where class left it, and, while teaching, whatever taps
  have shown or hidden. What taps show and hide is kept only while teaching, so from Prep it prints
  each object showing or hidden as it starts. **Class ink**, under it, can be unticked to leave
  the class ink out of a page as it stands; what was moved stays moved.
- **Show hidden objects** prints what is hidden too, at full strength. Left unticked, what is
  hidden is left out.

Each sheet is its own page's size and shape, edge to edge, so a lesson of Letter and landscape
pages is saved as a PDF of those very pages. A printer prints each on the paper it has, and the
Print window's **Scale** fits a page to paper of another size. Nothing is added: no page number
and no lesson name.
Text, shapes and ink are printed as outlines, sharp at any size, and words can be selected in the
PDF. A page of a PDF behind a lesson page is printed as a picture of it, at 150 dots to the inch.
What is beyond a page's edge is cut off, as while teaching. The revealer's cover, the zoom, a
selection and its handles are never printed, and a web link is not a link in the PDF.

Printing changes nothing in the lesson: nothing is marked edited and there is nothing for Undo.
The lesson is stored in the browser first, since the page is stopped while the Print window is
open. A text box being typed in is finished first. Chrome's own Print, from its menu, cannot wait
for a lesson to be made ready, and prints one line that says to use File > Print. While another
screen is open over the window, such as Settings, `⌘P` does nothing.

**Starting a new lesson by an address.** The app's address with `?new` on the end,
`https://bcransto.github.io/open-present/?new`, begins a new lesson: one blank page, kept nowhere,
so the first Save asks for its name and where, as it does for any new lesson. It is for a bookmark.
The plain address does what it always has, and brings back the last lesson.

- **It throws nothing away.** The lesson the last window left stays kept, and the plain address
  still brings it back, for as long as the new lesson has nothing in it to keep. Closing the tab,
  or reloading it, before anything is done in the new lesson leaves things as they were: the
  reload shows the last lesson. Once something is done in the new lesson, a reload brings the new
  one back. The last lesson is still there for another window, if it was left by a window that has
  closed. If it was in this very tab, the new lesson then takes its place, as with **File > New
  Lesson**.
- **In a tab with changes that are not saved,** it asks what **File > New Lesson** asks before it
  begins, and Cancel leaves the lesson as it was. OK gives the changes up, but they are really gone
  only once the new lesson has something to keep.
- **It is asked once.** `?new` is out of the address before anything else is done, so neither a
  reload nor Back begins another.

What begins a lesson for a page that was opened to begin one is `Files.beginNewLesson`
(`src/ui/files.ts`), and there is no other: an add-on whose address asks for a new lesson goes
through it too, saying where the lesson is to be kept, and the lesson is then saved there by the
rule of saving, as any new lesson is saved to a new place. How the last lesson is left is
`Autosave.leave` (`src/storage/autosave.ts`).

## Shortcuts

Tool keys follow Pixelmator Pro. Single keys are off while you are typing in a text box.

| Key                  | What it does                                               |
| -------------------- | ---------------------------------------------------------- |
| `V`                  | Select tool                                                |
| `T`                  | Text tool (Prep only)                                      |
| `U`                  | Shape tool                                                 |
| `B`                  | Pen                                                        |
| `L`                  | Highlighter                                                |
| `E`                  | Eraser                                                     |
| `H`                  | Hand, to scroll the page by dragging                       |
| `Space` `⇧Space`     | Held, with the pointer over the page area: a drag moves the page, whatever the tool (Prep only) |
| `C`                  | Clear the class ink on this page                           |
| `⌥R`                 | Turn the revealer on or off (Teach only)                   |
| `\`                  | Hide both side panels, or show them again (Prep only)      |
| `⌥⌘+` `⌥⇧⌘+`         | Zoom in on the page (Prep only)                            |
| `⌥⌘−`                | Zoom out (Prep only)                                       |
| `⌥⌘0`                | Fit the page to its area again (Prep only)                 |
| `Esc`                | Close a menu that is open, and nothing else; otherwise finish a text box, or put down the tool in hand for Select with what is selected kept, or with Select clear the selection |
| `←` `↑` `Page Up`    | Previous page                                              |
| `→` `↓` `Page Down`  | Next page                                                  |
| `←` `→` `↑` `↓`      | Nudge what is selected by a point                          |
| `⇧←` `⇧→` `⇧↑` `⇧↓`  | Nudge what is selected by ten points                       |
| `Delete` `Backspace` | Delete what is selected                                    |
| `⌘A`                 | Select everything on the page (Prep only)                  |
| `⌘C`                 | Copy what is selected (Prep only)                          |
| `⌘X`                 | Cut what is selected (Prep only)                           |
| `⌘V`                 | Paste what was copied or cut, or a picture (Prep only)     |
| `⌘D`                 | Duplicate what is selected (Prep only)                     |
| `⌘G`                 | Group what is selected (Prep only)                         |
| `⇧⌘G`                | Ungroup what is selected (Prep only)                       |
| `⌘Z`                 | Undo                                                       |
| `⇧⌘Z`                | Redo                                                       |
| `⌘Z`                 | While a text box is open: undo what was typed in it        |
| `⇧⌘Z`                | While a text box is open: redo it                          |
| `⌘B`                 | While a text box is open: bold, for the words selected or what is typed next |
| `⌘I`                 | While a text box is open: italic                           |
| `⌘U`                 | While a text box is open: underline                        |
| `⌘,`                 | While a text box is open: subscript, below the line        |
| `⌘.`                 | While a text box is open: superscript, above the line      |
| `⌘B`                 | With text boxes selected: bold, for the whole of each box  |
| `⌘I`                 | With text boxes selected: italic, for the whole of each    |
| `⌘U`                 | With text boxes selected: underline, for the whole of each |
| `⌘O`                 | Open a lesson                                              |
| `⌘S`                 | Save                                                       |
| `⇧⌘S`                | Save As                                                    |
| `⌘P`                 | Print the lesson, or save it as a PDF                      |

The arrow keys do one of three things. While you are typing in a text box, they move the caret,
and `Esc` finishes the box and leaves it selected. In Prep, with something selected, they nudge it,
as a drag would move it: a locked object stays put unless locks are ignored, and no object goes
further off the page than a drag takes it. An arrow held down keeps nudging, and the whole move is one step to undo.
With nothing selected, and always in Teach, they turn pages. `Page Up` and `Page Down` always do.

With the Select tool, Shift and a click adds an object to the selection or takes it out, and Shift
and a dragged box adds whatever the box touches. In the Layers panel, Command and a click adds a row
or takes it out, and Shift and a click selects every row from the one the selection was last chosen by to the one clicked, or from the furthest selected row when it was not chosen by its rows: see Layers. In Prep, Option held while what is selected is
dragged leaves it where it is and drags a copy, and Command held drags it with no pull into line with anything: see Lining up. With the
Shape tool, holding Shift draws a square, a circle, a line at a multiple of 45 degrees, or a
polygon whose sides are all the same length. In Prep any of them can run off the page, as far as an
object may be. In Teach none does: a square, a circle or
such a polygon is no bigger than the page has room for from where the drag started, and the line
stops at the page's edge without turning.

While a polygon is being drawn corner by corner, `Return` finishes it and `Esc` drops it, and
neither does anything else: `Esc` leaves the Shape tool in hand. Those two keys are not in the
table, or in the keymap, because they belong to the drawing while it lasts, as `Esc` belongs to a
drag while it lasts.

While a picture is being cropped, `Return` keeps the crop and `Esc` drops it, for the same reason and
in the same way. Any other shortcut keeps the crop and then does what the table says.

Option changes what a key types: on a Mac, Option and R types ®, and Option and = types ≠. So `⌥R`
is told by where the key is on the keyboard, the place a US keyboard has its R, and not by what it
typed, and the keys that zoom are told the same way: plus is the key where a US keyboard types =,
with Shift or without, minus the one beside it, and nought the one where a US keyboard has its 0.
On another layout they are those same keys, whatever is printed on them, as `⌥R` is, and a tooltip
names the key as a US keyboard has it. The numeric keypad's plus, minus and nought do the same. Command alone with those keys is the browser's own zoom, of the whole window, and is
left to it.

`\` is the other way about: it is told by what the key types, with no other key held. That suits a
keyboard that has a backslash key of its own, as a US or a British one has. On a layout that types
a backslash only with Option or Shift held, such as a German or a French one, the shortcut cannot
be pressed, and the buttons at the panels' edges are the way to hide and show them.

Every shortcut in the table above is defined in [`src/keymap.ts`](src/keymap.ts) and nowhere
else. Tooltips and menus read their key names from it, and a test checks that the table matches
it. A few keys are not shortcuts of the window, and are read where they are used: Enter in a
number or name field, which applies what was typed (`src/ui/fields.ts`), as a press on the page does
before it does anything else (`leaveField` in `src/ui/session.svelte.ts`); Esc in a name field of
the library panel, which gives the name up (`src/ui/LibraryPanel.svelte`); Esc, Enter and
Shift while something is being dragged or drawn, which belong to that gesture
(`src/tools/follow.ts`). A key pressed while a text box is open may be the box's, and is in the
keymap like any other, marked `inBox`: the box's Undo and Redo are. Undo and Redo chosen in
Chrome's own Edit menu are not keys, and the box answers those itself
(`src/view/text-box-editor.ts`). A menu or a screen that is open is closed with Esc by the browser itself.

## The lesson file

A `.op` file is a zip holding one JSON document and the files it refers to. A library item is
such a file, of one page: the library adds nothing to the format.

```
energy-transfer.op
├── lesson.json
└── assets/
    ├── <sha256>.pdf
    └── <sha256>.png
```

Everything in `lesson.json` is measured in PDF points from the page's top-left corner. The format
is described, field by field, in [`src/format/types.ts`](src/format/types.ts). It has a version
number, now 2. When the format changes shape, older files are upgraded as they open and written in
the new shape when next saved. A file from a newer version of OpenPresent opens read-only.

Places and sizes are saved to a hundredth of a point. Whatever makes an object, or changes where it
is or how big, puts the numbers it writes on the hundredths: a click that places a text box, a
drag that draws a shape, a move, a dragged handle, a number typed in the Arrange controls. The
width of a text box that hugs its words is rounded up to the next hundredth, so that it is never a
hair too narrow for them. Nothing is rounded when a lesson is opened or saved. So a file from
before this was so, which can hold a place with every digit the pointer gave, is saved back exactly
as it was, and an object in it is put on the hundredths only when it is next moved or sized, and
then only in the numbers that change. A page's own size, typed in the Page menu, is put on the hundredths
the same way: the side that was typed, and not the other.

A text box that hugs its words carries `autoWidth: true`: it is as wide as its longest line, and
its `width` is the width that was last measured for it. A text box that wraps at its `width` has no
such field, however it came to wrap: by a typed width, a dragged handle, or Fit width to text
unticked. A file from before that was settled can hold `autoWidth: false`, which a typed width and
a dragged handle used to write. It is read and means the same as no field. It is saved back as it
is while the box is left alone, moved, restyled or typed in, and is taken off when the box is next
given another width, or is told to fit its words and then not to.

A text box whose words are not all drawn alike carries `runs`, a list of the marks on stretches of
its words. Each entry has `start` and `end`, which count places in `text` as JavaScript counts them
(UTF-16 units), the stretch being from `start` up to and not including `end`, and one or more
marks: `bold: true`, `italic: true`, `underline: true`, and `shift`, which is `"sub"` for letters
below the line or `"super"` for letters above it. A letter is bold if the box's own `bold` is true
or a run over it says so, and the same for italic; underline and `shift` are on runs only. The app
writes the list in one form: in order, no two entries overlapping, none empty, none with no mark, a
mark that is off left out and never written `false`, entries that touch and have the same marks
made one, no entry beginning or ending between the two halves of a character that takes two places,
and no `runs` at all for a box with none. A bold or italic that comes to be on every letter of a
box is written as the box's own `bold` or `italic` and not as a run. The field was added to
version 2 without moving the version: a copy of the app from before it keeps the list and saves it
back, and draws the words plain. If that copy changes the words, the list is saved as it was and
may then mark other letters than it did.

An entry may also carry `link`, the web address a tap on those words opens while teaching:

```json
{ "start": 4, "end": 9, "link": "https://example.com/a/page" }
```

It is a mark like the others, so it can share an entry with them, and it is written after `shift`.
It has to be a web address by the rule an object's own `link` goes by, `isWebAddress`, and a
lesson with one that is not is refused when it is opened, in the same words. Entries that touch
are made one only when their every mark is the same, the address among them: words that touch
and open different addresses stay two entries. This too was added to version 2 without moving the
version. A copy of the app from before it takes `link` on an entry for a mark it does not know:
it keeps it with its letters, draws the words as if they had none, and a tap there does nothing.

An entry may also carry `color`, the color those words are drawn in where it is not the box's:

```json
{ "start": 4, "end": 9, "color": "#c0392b" }
```

It is written as the box's own `color` is and held to the same rule, `isHexColor` in
[`src/format/color.ts`](src/format/color.ts): `#` and six hex digits, or eight. A lesson with one
that is not is refused when it is opened, in the words the color of a box is refused in. It is a
mark like the others and is written after `link`, so the keys of an entry are always in this
order: `start`, `end`, `bold`, `italic`, `underline`, `shift`, `link`, `color`, and then any this
version does not know. Entries that touch are made one only when their colors are written the very
same, as every other mark must be. On words that are a link it is drawn in place of the color of a
link, and the line under them stays. A color that comes to be on every letter of a box is written
as the box's own `color` and not on its words, as bold is; and no entry gives words the color their
box has, which they are drawn in without it. The one exception is words that are a link: without a
color of their own they are the color of a link, so on them the color of the box is kept
(`runsSettled`). This too was added to version 2 without moving the version. A
copy of the app from before it takes `color` on an entry for a mark it does not know: it keeps it
with its letters and draws the words in the box's color.

A list in a file that is not in that form is read by one rule and drawn accordingly, and the file
is left as it is until the box is next changed, when the list is written in the app's form. Entries
are laid over one another in the order they are listed, so where two overlap a letter has the marks
of both, and the later one's `shift`. An entry is cut off at the end of the words. One that is then
empty, or runs backwards, or has no mark, or is not an entry at all, is passed over. A mark given
as `false` is not given. An entry that ends or begins between the halves of a character is moved to
take in the whole character. A field of an entry that this version does not know is kept as a mark
of its own, carried with the letters it is on, and draws nothing. A list that is not a list, or an
entry whose `start` or `end` is not a whole number from 0 up, or whose known mark is not of the
right type, or whose `link` is not a web address, or whose `color` is not a color, makes the file one this version refuses, as any field of the wrong type does. The rule
is `runsIn` in [`src/model/runs.ts`](src/model/runs.ts), where everything about marks on words is
kept: how they move when words change, what a new letter takes, and how a mark is put on or off.

Where `autoWidth` comes among a box's fields depends on how the box came to hug its words. It is
after `width` in a box from when a new box hugged them, and in one that was ticked to it is where the next paragraph says. A
changed field keeps its place, a new one goes last, and nothing reads a lesson by the order of its
fields: the order only decides whether two files are the same bytes.

One sort of field has a place of its own when it is put on: the ones an object carries only while
it has something to say by them, and which an action takes off and may put back. In order they are
`label`, `autoWidth`, `runs`, `rotation`, `flipHorizontal`, `flipVertical`, `crop`, `group`, `hidden`,
`locked`, `onTap`, `jump`, `link` and `movedInClass`. One that is put on goes just before the first of those after it that
the object carries, and last if it carries none. That says where a field sits, and nothing of the
numbers in other fields. A field taken off and put back is where it was among the others, and not
moved to the end, when the fields of this sort that the object carries sit together, after its
other fields, in that order. Then a lock and an unlock, which change no number, leave the lesson
saved as the same text. So do two flips wherever they put every number back, which is everywhere
but for a turned picture that a flip has to bring back onto the page: see what is said of turning,
above. A turn and a turn back put `rotation` back where it was, and can leave the object's place a
hundredth of a point off, which is the turn's own rounding, or a long way off when either turn is
brought back onto the page.
Where those fields do not sit so, a field that is taken off and put back goes to its place in the
order and stays there after. A text box from an older file, or one written by hand, is one such: its
`autoWidth` can be after its `width`, among its other fields, and unticked and ticked again it is
with the fields at the end. The app itself makes a box without the field and puts it at the end.
A file from before this rule is another case, and can hold these fields in the order they
were once put on. The order is `OPTIONAL_IN_ORDER` in
`src/model/commands.ts`, which does not compile if the format gains such a field with no place in it.

A picture is an object of type `image`: its `x` and `y`, its `width` and `height`, and `asset`,
the path of its file inside the lesson file. The kind was added to version 2 without moving the
version. A copy of the app from before it keeps a picture and its file and saves both back, as it
does any kind it does not know, and draws nothing for it. This version says so in a notice when it
opens a lesson that holds kinds it cannot show. A picture's file is a PNG, JPEG, WebP, GIF or SVG,
kept as it came under the SHA-256 of its contents, with `png`, `jpg`, `webp`, `gif` or `svg` after
it. Saving keeps a file only while something in the lesson names it, so the file of a picture that
has been deleted does not stay. A lesson that names a file it does not hold opens with a warning.

A picture that is flipped carries `flipHorizontal: true` if it is a mirror image left to right,
`flipVertical: true` if top to bottom, or both. They say how the picture's file is drawn inside
its box, before the box is turned, and move nothing: `x`, `y`, `width` and `height` mean what they
did. Flipping a picture that is turned changes its `rotation` to the angle the other way, and its
`x` and `y` so that its middle stays put, since that is how a turned thing looks in a mirror. The
two fields were added to version 2 without moving the version. A picture that is not flipped has
neither, a flip back takes the field off, and `false` is never written, so a lesson with no flipped
picture is saved exactly as before. A copy of the app from before the fields keeps them when it
saves, through a move, a resize, a turn and a copy, and draws the picture unflipped.

A picture that is cropped carries `crop`, the part of it that shows, as fractions of the whole:

```json
{ "crop": { "x": 0.25, "y": 0, "width": 0.5, "height": 0.8 } }
```

That is the middle half of the picture across, and all but the bottom fifth of it down. `x` and `y`
are 0 or more, `width` and `height` are more than 0, and the part lies within the picture: anything
else is refused, as any bad field is. It is a part of the picture as its file has it. A picture is
cropped first, then mirrored, then turned, so a flip or a turn never changes the crop. `x`, `y`,
`width` and `height` of the picture are the box of the part that shows. So whatever moves, sizes,
turns, lines up or picks up a picture goes by that box and knows nothing of the crop. Only drawing
a picture and cropping it do. The file inside the lesson is kept whole.

The fractions are saved as they are worked out, and are not rounded. It is the points that are
rounded: the whole picture, and the part of it that shows, are put on the hundredths of a point, and
the fractions say exactly where one is in the other. So however often a picture is cropped it does
not drift, and one cropped back to the whole is saved as the same text as before it was ever
cropped, if its numbers were on the hundredths, as every one the app gives is, and no crop had to
bring it back onto the page. A crop of a picture that is turned puts the corner of what shows on the
hundredths, so what shows can be as much as half a hundredth of a point from where it was, each way,
and no more however many crops are made. The first crop after a cropped picture has been resized or
turned puts the whole of it on the hundredths again, which can move what shows a little more, once:
by less than a hundredth of a point each way for an upright picture, no more than a hundredth for
one that has only been turned, and less than a fortieth of a point for a turned one that has been
resized. However many crops follow, it comes to no more than that. `src/model/crop.ts` shows how
those are worked out.

The field was added to version 2 without moving the version. A picture that is not cropped has no
such field, one cropped back to the whole loses it, and a crop that is the whole picture is never
written, so a lesson with no cropped picture is saved exactly as before. A copy of the app from
before the field keeps it when it saves, and does not know what it means: it draws the whole
picture squeezed into the box of the part that shows. A lesson with cropped pictures wants this
version or a later one to be taught from.

A polygon is an object of type `polygon`: `points`, its corners, each `[x, y]`, three or more, in
the order its sides join them, with the last joined to the first; and `fill`, `stroke` and
`strokeWidth`, as a rectangle has them, where `null` is no fill or no outline. That is all: it has
no place or size beside its corners, and no label. Nothing says whether it was drawn with equal
sides or corner by corner, or whether it has been flipped. Its corners are saved to a hundredth of
a point. The kind was added to version 2 without moving the version. A copy of the app from before
it keeps a polygon and saves it back, as it does any kind it does not know, and draws nothing for
it.

A text box, a rectangle, an ellipse, a picture, a polygon or a stroke of ink that is turned carries `rotation`: degrees
clockwise, from 0 up to but not including 360. The field was added to version 2 without moving the
version, as any optional field is. An object that is not turned has no such field, so a lesson
with nothing turned is saved exactly as before. A copy of the app from before the field draws a
turned object upright and keeps the field when it saves.

A text box, a rectangle, an ellipse and a picture turn about their own top-left corner, which is the point
their `x` and `y` name. Their `x`, `y`, `width` and `height` are their box before it is turned.
The corner and not the middle, because a text box's height is measured from its words and is not
in the file: turned about its corner, a box whose words change stays where it is.

A stroke of ink turns about the middle of the box around its points. Its points are where it was
drawn, and turning does not change them. The middle and not a corner, because a stroke has no
corner of its own, and the box around its points is known exactly from them: so a turn changes
that one number and nothing else. A polygon turns the same way and for the same reason, about the
middle of the box around its corners, which are where they were before it was turned. A `rotation` on class ink is refused, since class ink is drawn
all together and never picked up.

A line that is turned or flipped has its two ends moved, and saves nothing else. A `rotation` on a
line is refused.

An object in a group carries `group`: an id, such as `g1`, that the members of the group share
and nothing else on the page has. The field was added to version 2 without moving the version. An
object in no group has no such field, so a lesson with no groups is saved exactly as before. The
members are ordinary objects in the page's one list. There is no object for the group itself. An
object that is the only one on its page with its group is treated as being in none. A `group` on
class ink is refused. A copy of the app from before the field keeps it and takes no notice of it:
there the members are selected one at a time, and deleting some of them can leave one with the
field, which this version reads as no group.

An object that goes to a page when it is tapped while teaching carries `jump`, which says where:

```json
{ "jump": { "to": "page", "page": "p4" } }
```

`to` is `page`, `first`, `previous`, `next`, `last` or `back`. A jump to a chosen page names it in
`page`, by the page's own id and not its number, so it lands on the same page when the pages are
put in another order. No other jump has a `page`. `previous` and `next` are the pages before and
after the one the object is on. `back` is the page the teacher was on before the last jump a tap
made, which is the teaching window's to remember and is in no file. A `to` that is none of the six,
or a chosen page with no id, is refused, as any bad field is. A jump to a page that is not in the
lesson is not: the object does nothing when tapped. The app takes the field off when it deletes
the page, and Undo puts both back, so only a file from elsewhere holds one.

An object that opens a web link when it is tapped carries `link`, the address:

```json
{ "link": "https://example.com/a/page" }
```

It is an address of the web, over `https` or `http`, and nothing else. A lesson can come from
anyone, so a lesson with a `link` that is anything else is refused when it is opened: one that
would run a script, open a file on this Mac, or does not read as an address at all. What may be a
link is one rule, `isWebAddress` in `src/format/link.ts`.

Both fields were added to version 2 without moving the version. An object that does neither has
neither, so a lesson saved before them is saved exactly as before. A copy of the app from before
them keeps both when it saves, through a move, a lock, a copy and a duplicated page, and a tap
there does nothing. It knows nothing of pages a jump names, so deleting a page there leaves a jump
to it, and pasting into another lesson there carries one along.

An object does one thing when it is tapped: the app writes at most one of `onTap`, `jump` and
`link` on it, and giving it one takes the others off. A file can still hold more than one, since a
copy of the app from before `jump` and `link` can make a button of an object that already jumps.
Such a file opens. The object does the first of them that does anything, in that order, which is
what it does in the older copy too, and it keeps the rest until its action is next changed.

A later version that adds another place for `jump.to`, or another field for what a tap does, has
to raise the format's version number. This version refuses a file with a `to` it does not know,
and would keep a tap field it does not know without acting on it. With the number raised it opens
such a file read-only and says why.

Version 2 added the class layer. Version 1 kept class ink in a list of its own on each page,
`classInk`, of strokes that were not objects. A version 1 file, or a copy stored in the browser by
the version before, opens with each of those strokes as an ink object on the class layer, in the
order they were drawn.

## Develop

Needs Node 24 (`nvm use` picks it up from `.nvmrc`).

```bash
npm install
npm run dev
```

| Command               | What it does                                                 |
| --------------------- | ------------------------------------------------------------ |
| `npm run dev`         | Start the dev server                                         |
| `npm run build`       | Build the static site into `dist/`                           |
| `npm run preview`     | Serve the built site locally                                 |
| `npm run check`       | Type-check the app, the tests and the config files           |
| `npm test`            | Unit tests (Vitest)                                          |
| `npm run test:render` | Render tests against the built site (Playwright, Chromium)   |
| `npm run test:without-addons` | The check and unit tests, in a copy with each add-on taken out, and with all |
| `npm run test:all`    | The check, both sets of tests, and the run without add-ons   |
| `npm run test:linux`  | The render tests on Linux, in a container: see below         |
| `npm run speed`       | Measure how long the app is busy on pages full of ink        |

The first time you run the render tests, install Playwright's browser:

```bash
npx playwright install chromium
```

### Where things are

```
src/
├── format/      the .op format: types, validator, version upgrades, zip read and write
├── model/       an open lesson: every editing action, commands with undo, geometry
├── view/        drawing a page: fit rules, zoom, PDF backgrounds, objects, ink, the overlay
├── tools/       select, text, shape, pen and highlighter, eraser, hand
├── addons/      extras for one setup or another, each in a folder of its own, which the app is whole without
│   ├── epson-pens/  an Epson projector's pens, read through Chrome and sent to the page as a mouse would be
│   └── drive-link/  a lesson opened from Google Drive and saved back there, and the settings kept there too
├── saving/      the rule of saving: what is written where, and what the window then says
├── settings/    what a setting is, the rule its kept value is read by, the app's own settings, the settings file, and matching it with a second place
├── storage/     files on disk, the library's folder, the autosaved copy in the browser, and what is remembered on this Mac
├── ui/          the top bar, the panels and the tool strip (Svelte)
├── headless/    the editor and page drawer on a bare page, for the command line tool
├── keymap.ts    every shortcut
├── panels.ts    which of the two side panels show, and what the key for both does
└── main.ts
cli/             the command line tool
mcp/             the MCP server, which lets Claude work on lessons through the command line tool's engine
tests/
├── unit/        Vitest, in plain Node
├── render/      Playwright, in Chromium, against the built site
├── fixtures/    saved .op files, kept from every format version
└── library/     a library item, kept from when the library was built
```

`format/` and `model/` use no browser code, so they can be reused outside the browser. The unit
tests are type-checked without browser types to keep it that way, all but those of the session
and the File menu in `tests/unit/ui/`, which hold things of the browser's.

Everything a person can do to a lesson is a plain function in `src/model/edit.ts`: add a text
box, draw a stroke, line objects up, delete, and the rest. Each gives back one command that can be
run and undone. The tools and panels call these and hold no editing rules of their own, so
anything else that edits a lesson makes exactly the same changes.

What happened in class has one home, `src/model/in-class.ts`: what was made in class, which is
whatever is on the class layer (`isMadeInClass`); how far a prepared object was dragged in class
(`classOffset`); and the class so far (`ClassSoFar`): what is showing where a tap has changed that
(`Shown`) and the pages that taps have jumped from (`Trail`), which is the teaching window's and
is in no lesson's file. What a tap does while teaching is one rule there, `tapOn`: only an object
that has an action, and is itself showing, can be tapped, and it does the one thing `tapActionOf`
in `src/model/actions.ts` says it does: shows and hides, goes to a page, or opens a web address.
It gives back what the tap does and the class as it then is, and whoever tapped carries out what
only they can: the app's tap (`Session.tap`, asked by `src/tools/tap.ts`) turns the page and
opens the tab, and the command line tool's `--tap` (`afterTaps` in `src/headless/steps.ts`) notes
the page and reports the address. Both go by it, so neither can come to tap what the other would
not. A reset puts back the part of this that is in no file with `asPagesStart`, beside `resetPage` in `src/model/edit.ts` for what a class left in the lesson; `Session` joins the two as one rule, for the page in view or for every page. A further kind of action is one more kind in `TapDoes` and one more case in `tapOn`, and the
compiler then points at each place that has to carry it out.

A web link on some words of a text box is a mark on those words (`link` on a run), and its rules
are with the other marks' in `src/model/runs.ts`. `linkAt` says which link a place in the words
is in, and is the one thing that sets a link apart from the other marks: a caret is in a link
only with linked letters on both sides. New letters go by it (`runsReplaced`), so typing in a
box, a paste and the `editText` step all move links alike; `runsLinked` puts one on or takes it
off, and `linksIn` lists them for a description of a lesson. A tap finds them through
`tapActionOf(object, letter)`: given the place of the letter that was tapped, a text box's link
on that letter comes before the box's own action, and `tapOn` passes the place on. The place is
found in the view and nowhere else: `PageView.lettersAt` asks the browser what is drawn under
the press, and for a stretch of linked words answers with the place of its first letter
(`placeDrawnBy` in `src/view/text-box.ts`, which is beside `drawWords` because it reads what that
draws). A stretch never spans two links, so its first letter says which. The stylesheet makes a
linked stretch take a press only while teaching with the Select tool, which is the one case a
tap is asked about; everywhere else the words' holder takes it as before. `src/tools/tap.ts`
hands the place to `Session.tap`. The command line tool's `--tap` names an object and no letter,
so it does the box's own action.

In Prep the link is the draft's, like any mark: `linked` in `src/model/text-draft.ts` is a step
of the box's Undo, and `linkControlOf` says what the control shows. The editor tells the window
that with the marks (`showTextMarks`), and is reached by the handle (`EditingHandle.link`). The
field is `src/ui/AddressField.svelte`, which the Action controls use for an object's link too and
which knows neither: it is given an address and hands back what was typed. It is outside the
box, so the editor notes its selection as the keyboard leaves and shows it with a CSS highlight
(`op-kept-selection`) until the keyboard is back. No `<a>` is ever drawn, in a box that is typed
in or any other: linked words are a `span` with a class, like bold ones, and only
`openInNewTab` opens anything.

A color on some words of a text box is a mark on those words too (`color` on a run), and goes by
the rules every mark but a link goes by: a new letter takes the color of the letter before it,
and words put in place of others the color of the first of those (`marksTyped`, `runsReplaced`).
Nothing was added for that. What is the color's own is in `src/model/runs.ts` beside the rest:
`runsColored` puts one on letters or takes it off, `colorDrawn` says what color some marks are
drawn in in a box of a color (theirs, else the box's, and none a lesson holds for an uncolored
link), `colorAt` and `colorsMixed` say what the control shows, and `colorsIn` lists the colored
stretches for a description of a lesson. Two colors are the same color whatever their capitals
(`isSameColor` in `src/format/color.ts`).

What is the box's and what is its words' is sorted where it was for bold, `runsSettled`, asked
through `asSaved` in `src/model/text.ts` whenever a box that was typed in is saved. A color that
every letter has is the box's own. A color the box has is written on no word, but for words that
are a link, where it is what keeps them from a link's color. A box being typed in does not know
the color of its box: a letter in a draft has a color only if it was given one, so the draft's
rules need no color to be handed round, and `colorOf` and `colorControlOf` in
`src/model/text-draft.ts` are given the box's when the control asks. `colored` there is the pick
itself: a step of the box's Undo over a selection, and with a caret the color of what is typed
next, kept where a mark set for the caret is kept (`typing`).

There are two ways a whole box is given a color, and they differ on purpose. In an open box with
every word selected, each letter takes the color, linked ones too, and saving folds it into the
box's own. On a box that is selected and not open (`restyleText`, which the step of that name
and the `editText` step's `color` also are), `coloredThroughout` in `src/model/text.ts` sets the
box's color and takes every word's color off, a linked word's too, as `markedThroughout` does
for bold.

Colored words are drawn by `drawWords` like any marked words: a `span` with the class
`is-colored` and one style, the color, which beats the stylesheet's color for a link while the
link's underline, another declaration, stays. The style is the one thing `drawWords` writes that
is no class, and `isDrawnAs` holds an element's style to the very text the app writes for that
color (`inkOf`): Chrome writes the look of a deleted letter onto an element as a style, and that
must never pass for the app's drawing. The control is `ColourPicker.svelte` as before, asked by
`Session.setTextColor`, which sends a pick to the open box (`EditingHandle.color`) or, with none
open, on to `setTextStyle`. `TextControls.svelte` then hands the keyboard back
(`returnToText`), which is for Another color, a field that takes it; `resume` leaves a box alone
that never lost it.

What can be a web link is one rule, `isWebAddress` in `src/format/link.ts`: the file's validator
asks it, so a lesson with any other address does not open, and so does `linkFrom` in
`src/model/link.ts`, which reads what was typed for the Action panel, the steps and the MCP
server alike and gives the words of a refusal. `openInNewTab` in `src/ui/new-tab.ts` asks it once
more before a tab is opened, and is the only thing that opens one. A page asked for by its number is likewise found in one place,
`pageNumbered` in `src/model/lookup.ts`, counting from 1.

A press on the page that carries on until the pointer lifts is a gesture: a drag of a shape, a
stroke of the pen, a shape being drawn. A tool only says what its gesture does. One function,
`followPointer` in `src/tools/follow.ts`, follows every one of them, and the Layers panel's row
drag too. So they all behave alike: only the pointer that pressed counts, Esc drops the gesture
with nothing changed, and so does changing the tool or the page from the keyboard part-way. A
gesture is told which of those dropped it, because one that changes the selection puts it back
after Esc, and must leave it alone once another tool or page has settled it. A gesture is also told
when Option is pressed or let go, which can happen with the pointer still. It goes by what it was
last told, not by the events it is handed, so a move that is repeated while the page scrolls under
it cannot bring back a key that has since been let go.

A text box while it is typed in is in two places. The browser does the typing, in an element that
takes plain text only (`src/view/text-box-editor.ts`): the caret, the keys, a paste, a drop, a
keyboard that composes its characters. Beside it the app keeps a draft of the box
(`src/model/text-draft.ts`), with no screen: the words, what is selected in them as two places
counted in UTF-16 units, and the steps of the box's own Undo. A draft is a value, and its words
change in one way, `replaced`, a span of them taken out and others put in. After each thing the
browser does to the box, the editor reads the box's words and hands them to `followed`, which finds
the one such change that was made and makes it to the draft; while characters are being composed it
waits until they are committed. The selection is told to the draft (`selected`) before each key,
press and change in the box acts, so the draft knows what was selected when the browser changed the
words. Where words were selected, and the new words are the old with something in place of exactly
those and the caret just after it, that is the change (`changeOfSelected`): a word typed over a
selection replaces all of it, though it begins with the letter the old words began with. Only
otherwise is the change found by comparing the words (`changeBetween`, placed by where the caret
was left). What kind of
change one was is `editKindOf`, from the browser's name for it, and whether it is a step of its own
to undo is one rule, `joins`, which is Chrome's own grouping as it was measured before the draft
took Undo over. Undo and Redo in the box are the draft's (`undone`, `redone`). Their keys are in
the keymap and reach the editor by the handle the window holds for the box being typed in
(`EditingHandle`, which is also how a formatting button reaches it); the browser's own Undo is
kept from the box, and when it is asked for by Chrome's Edit menu the editor answers that with the
draft's too. Either way the editor first brings the draft up to the box, then draws the draft's
step back into the element with the selection the step holds. Nothing reaches the
lesson until the box is left: then the editor follows the box once more, so that what is kept is
what the box holds whatever it was told of, and the words go to `editText` or `addText` as one
step. The marks on the words (bold and the rest) are kept beside them in each `DraftMoment`, so
that `replaced` moves them with the words, by the rule in `src/model/runs.ts`, and Undo takes them
back with them; a mark pressed is `marked`. While a box is open every letter carries its own marks,
a bold box's bold among them (`markedOf`), and what the box as a whole is said to be is settled
again when it is saved (`asSaved`). The browser knows nothing of the marks, so after each thing it
does the editor compares the box with how the draft is drawn (`isDrawnAs`) and draws it again from
the draft, with the selection put back, only if they differ, and never while a keyboard is
composing. They differ unless the box holds exactly what `drawWords` makes: Chrome writes the look
of a letter it deleted onto the element the caret is left in, as a style of its own, and that is
not the app's drawing. A selection the browser held with no direction, as it holds a word chosen
by a double-click, is put back with none. The editor reads the box's words itself (`#words`), as
what the box shows, and not by `innerText`, which reads a blank line that is not shown after
pasted words that end with a line break. A box that holds one line break and nothing else, which
is what Chrome leaves in a box it has emptied, holds no words. The steps a draft keeps are not limited in number. Each holds the box's words
before and after it, and steps that follow one another share them, so a step costs about the size
of the words once: some 40 KB in a box of 20,000 characters, a few hundred bytes in a usual one.
A step is made only when a run of typing ends, and the whole draft is let go when the box is
left. A limit would be one more rule, and a teacher who met it would find Undo stopping short for
no reason they could see.

Which tool is in hand once something has been made is said in one place, `toolAfterMaking` in
`src/tools/types.ts`: the same one. A tool never picks the next one. It tells the window what it has
made (`made` in `src/ui/session.svelte.ts`), and the window selects that and asks the rule, as it
does when a text box is finished by `Esc` or a press outside it (`finishTyping`). The page view
shows the handles of what is selected whatever the tool, and `Workbench` gives a press on one to the
Select tool.

A polygon drawn corner by corner is not one press but several, so it is not a gesture. It is a
drawing made over several presses, `Drawing` in `src/tools/types.ts`, and the same file that follows
a gesture follows it, by the same rules: `followDrawing` in `src/tools/follow.ts`. It ends exactly
once, finished or dropped. `Esc` drops it with nothing changed, and so does a change of tool, mode
or page under it, or of what the Shape tool is set to draw. It is told of Shift at any time, with the pointer up or down, and never reads it from a
pointer's event. Each of its presses is a gesture like any other, followed by `followPointer`, so
only the pointer that pressed counts, and `Esc` while a press is held drops that press alone. A
tool starts one from `begin`, which `Workbench` asks before `pointerDown`. From then until it ends,
every press on the page goes to the drawing. `drawFreeform` in `src/tools/freeform.ts` is the one
that draws. Where the next corner goes, and which press finishes a polygon, are worked out in
`src/model/polygon.ts` with no screen.

Cropping a picture is the other thing done over several presses, so it is a `Drawing` too and is
followed by the same function: `cropPicture` in `src/tools/cropping.ts`, which a double-click starts.
It differs in one way. A polygon half drawn is dropped by whatever overtakes it, and a crop is kept.
So the window is told of a crop as it is told of a text box being typed in (`beginCropping` in
`src/ui/session.svelte.ts`), and `finishEditing`, which everything that leaves a page, a tool or a
lesson already calls, keeps it. A press or the keyboard going elsewhere keeps it, before whatever it
went to acts, and so does any shortcut, before it runs. If something changes the page under it all the same, it is
dropped as a drawing is, because it was worked out from a picture that may no longer be so. What is
seen meanwhile is `src/view/crop-frame.ts`, which stands in for the picture's own element as the text
editor does for a text box.

Everything a crop does is worked out in `src/model/crop.ts` with no screen: where the whole picture is
round the part that shows (`wholePictureOf`), what dragging a handle shows (`cropDragged`), and the
change that saves it (`cropPatch`), with how it is rounded. The editing function is `cropPicture`. It
all works in the whole picture's own frame, upright and the way round it is seen, so a turn or a flip
makes no difference until the last step, which turns the part that shows into fractions of the file.

`Workbench` in `src/tools/workbench.ts` starts every gesture on the page, and scrolls the page
under one held near an edge of the page area, down and up or across, if the gesture says `scrollsAtEdge`. The
pointer is still while the page moves, so such a gesture works from where the pointer is on the
page, not on the screen. How fast it scrolls is one plain function, `edgeScrollSpeed` in
`src/tools/edge-scroll.ts`.

What can be selected on the page, as against by its row in the Layers panel, is one rule:
`canBeSelectedOnPage` in `src/model/selection.ts`. Select All and the selection box both ask it,
and `boxSelection` beside it says what a box selects. The rows themselves are a rule there too:
`rowsOn` gives the objects that have a row, in the order the Layers panel lists them, and `rowRange`
says which of them Shift and a click selects. The page view has an overlay
(`src/view/overlay.ts`) above everything on the page, for what is shown while something is being
done and is no part of the lesson: the selection box, the handles of the one selected object, the
copies that a drag with Option held is about to leave, the lines that show what a drag is lined up with, the corners of a polygon being drawn, and the revealer's cover.
Where a drag is pulled to, and those lines, are worked out with no screen by `alignDragged` in
`src/model/snap.ts`, from the rectangle that is dragged and the rectangles of what stays. Which
objects those are is `linedUpWith` beside it. How near
is near enough is `SNAP_DISTANCE` there, in screen pixels, and nowhere else. `Carry` in
`src/tools/carry.ts` tells it what the drag moves and asks it during the drag, and the overlay only draws what it is given.
How far any drag moves things is `limitMove` in `src/model/arrange.ts`: as far as wanted, cut short where an object may be no further from its page, which `reachOf` beside it says and nothing else does, and put
on the hundredths, since that is all that is saved of a move. It is the one place that says a drag went no distance, and a
move, a drag of copies and a drag pulled into line all go by it: a drag of less than half a hundredth of a point moves
nothing, makes no copy and leaves no step to undo.
With nothing selected and the revealer off it is empty, which is why no saved picture of a page
changed when it was added.

The revealer is in four places, each with one job. Where the cover's edge can be, and where a drag
leaves it, is worked out in `src/model/revealer.ts` with no screen: the edge is one number, points
down the page, and `coverPulled` keeps it between the top of the page and the strip that is always
left. The session (`src/ui/session.svelte.ts`) holds whether the revealer is on and where the edge
is on the page in view, and puts it back to the top when the page turns, the revealer is turned on
or teaching begins. Neither is in the lesson, and the lesson file knows nothing of the revealer.
The cover is drawn in the overlay by the page view, which asks the model where the edge may be at
the page's size now. The view keeps two things apart: where the window has the edge (`showCover`),
and where a drag is holding it (`holdCover`). While it is held it is drawn there, so the page being
drawn again under the drag, as when a save finishes, cannot put it back where it was. And a press on it is a gesture like any other, `CoverDrag` in
`src/tools/cover.ts`, which `Workbench` sends every press on the cover to in place of the tool in
hand: it shows the cover where letting go would leave it, and tells the session when the pointer
lifts. That nothing done on the part that shows reaches under the cover is one rule,
`heldAboveCover` in `src/model/revealer.ts`: a pointer that has gone under the cover counts as
being at its edge, short of it by as much room as what it carries needs. The page view applies it
where every tool asks where the pointer is on the page, `pagePoint`, going by the edge as it is
drawn, so a tool obeys it without knowing of the revealer. The pen asks for half its line's width
of room and the eraser for as far as it reaches, and where less of the page shows than that the
pointer is held off the top of the page. What Shift makes of a drag could still run on under the
cover from a pointer held above it, so the Shape tool keeps what it makes within the part of the
page that shows, `showingOf` beside it, which the view gives as `showing`: the page's own size
with no cover, so the same room keeps a square on the page. A press on the grey beside the cover
is `pastCover`, which the eraser asks. Only `CoverDrag` asks for the point under the
pointer as it is, `sheetPoint`, since its pointer is on the cover. The rule is about a pointer,
so a step of the command line tool, which has none, is not held by it. Turning the revealer on or off drops whatever gesture is under way, as changing the tool
does. Whether it is on is remembered by `src/storage/remembered.ts`, in the browser's local
storage: one value for every window of the app, read when a window starts and written when its
switch is turned. A window that is already open is not told when another turns it.

How big the page is drawn while a lesson is prepared is the session's `zoom`, a number of times
the fitted size, which is in no lesson and is set back to fitted by every `open`. The sums are in
`src/view/zoom.ts` with no screen: the sizes the buttons step through (`zoomStepped`), what a pinch
makes of a zoom (`zoomPinched`), how big the sheet is and how much ground it has round it to
scroll over (`placePage`), and how far to scroll so that a point of the page is left where it was
(`scrollKeeping`). The page view (`src/view/page-view.ts`) only applies them. It is told the zoom
with everything else it shows, ignores it while teaching, and keeps what was in the middle of the
page area there through a change of zoom, or what `zoomAbout` named, which the page area says of
the pointer just before a pinch changes the zoom. A pinch reaches the page as a wheel turned with
Control held, which `src/ui/PageStage.svelte` listens for and always stops, so that the browser
never magnifies the window, wherever in it the pointer is. The control is `src/ui/ZoomControl.svelte`, in a strip the stage keeps
for it under the page area, and the keys are in the keymap.

The sheet sits on `.op-ground`, which is what the page area scrolls over and what cuts off anything
drawn beyond it. Fitted, the ground is the area with the gutter round the sheet, laid out by the
style sheet as it always was. Zoomed, it is four times the sheet each way, or the area if that is
bigger, with the sheet in the middle. While preparing the sheet cuts nothing off, so an object off
the page shows on the ground, and `.op-edge` draws the page's edge over it. While teaching the
sheet cuts off everything beyond its edge, by one rule of the style sheet.

What stands still of a page is drawn by a `Sheet` (`src/view/sheet.ts`): the PDF background, the
objects and the class ink, at a size it is told. The page view puts everything that is done to a
page round one, and print makes one for each page printed, so there is one drawing of a page.

A printed lesson is a block of the app's own document, `.op-print`, that `LessonPrinter`
(`src/ui/print.ts`) puts on the end of the body: a `Sheet` for each page, which `print.css` shows
to a printer and to nothing else, with the app itself hidden from the printer. It is not another
window or frame, and not a picture of the pages, so the text is measured by the ruler that
measures it on screen and wraps as it does there. What goes on each sheet is the model's to say,
`sheetsToPrint` in `src/model/print.ts`: which pages, each as prepared or as it stands, and what
is hidden. A page as prepared is what `resetPage` leaves and what `asPagesStart` shows, the very
rules Reset Lesson goes by, run on a copy. Each sheet is named paper of its own size by an
`@page` rule written for the job, which is how a lesson of mixed pages keeps each page's shape.
The sheets are made one at a time and read each PDF and each picture file once between them
(`DrawnFiles`), and each PDF page is drawn at `PAPER_PIXELS_PER_INCH` and then kept as a PNG
picture of itself (`PdfBackground.keepAsPicture`), since a drawing holds every pixel for as long
as it is up and a picture is held packed. The block is taken down when the browser says its Print
window has closed (`afterprint`), and before the next print whether it said so or not. A `pdf`
command for the command line tool and the MCP server is not built. It would follow from the same
block: the headless page would put the sheets up as `makeReady` does, and Playwright's `page.pdf`
with `preferCSSPageSize` would write them, each its own size, as the print tests already do.

One rule says where a point on screen is on the page, however the page is zoomed or scrolled:
`sheetPoint` in the page view, by where the sheet is on screen now and how many pixels a point
takes. Every tool's pointer goes through it, and so does anything that stands in for a pointer,
as the Epson pens add-on does by sending the page what a mouse would. Whether a press is on the
sheet or on the grey is `isOnPage` beside it, by the same rectangle, since an object that hangs off
the page is under the pointer on the grey too. How far off its page an object may be is the model's
`reachOf` in `src/model/arrange.ts`, and `roomToDraw` there says what a shape may be drawn out
into. Space is in the keymap with every other key, as `page.hold`: a shortcut that lasts while its
key is held, which the listener in `src/ui/shortcuts.ts` tells the `Workbench` of as the key goes
down and as it is let go. While the page is held the `Workbench` sends a press to the Hand tool's
own drag. The keymap leaves Space to a control the keyboard was taken to by the keyboard, by Tab or
an arrow, since the pointer last pressed. The listener keeps track of which controls those are
itself: Chrome's
`:focus-visible` is so of a button a click left the keyboard with as soon as any key goes down.
It is by the control and not by the last key pressed, because a screen or a menu that closes
hands the keyboard back to whatever opened it, which does not make a clicked button one the
keyboard was taken to.

Which of the two side panels show is the window's own, held in `src/App.svelte`, and what hiding
one or both leaves is said in `src/panels.ts`. The button at a panel's edge is
`src/ui/PanelEdge.svelte`. A panel that shows keeps its width, and the page area with it: the
button lies over the panel's own top corner, so the page is drawn exactly as it was before there
were buttons. A hidden panel's column is the narrow strip. Which panels show is remembered as the
revealer is, by `src/storage/remembered.ts`: the sides that are hidden, and nothing while both show.

What is painted with a fill and an outline is one question, which each kind answers in the table
of kinds: `paintOf` in `src/model/kinds.ts`. A shape and a polygon say yes. The Shape controls show
for whatever answers, and `restyleShapes` changes it. The kind of shape, rectangle, ellipse or
line, is only a shape's to change.

What a control can give is said in the model, once, and the control and the command line tool
both ask it. A size of text is a whole number from 4 to 400: `textSizeFrom` in
`src/model/text.ts` makes one of whatever is typed in the Size field. An outline is from 0 to 40
points wide in halves of a point: `outlineWidthFrom` in `src/model/shape.ts`. A colour is `#` and
six hex digits in small letters, which is what a swatch holds and what Another color gives:
`isPickedColour` in `src/model/colour.ts`, where the colours on the swatches are too. The pen has
four colours and four widths and no others, `PEN_COLOURS` and `PEN_WIDTHS` in `src/model/ink.ts`,
and the highlighter four colours and three widths of its own, `HIGHLIGHTER_COLOURS` and
`HIGHLIGHTER_WIDTHS` beside them. The eraser has three sizes, `ERASER_SIZES`.
A pen or a highlighter remembered on this Mac is asked the same, so one left by a version with other colours
or widths is not kept, and its holder starts with what every lesson starts with.
A label is on one line. Beside each is what the tool asks of a step, `textStyleRefused`,
`paintRefused`, `penRefused`, `eraserRefused` and `labelRefused`, which says in words what is wrong with a look
the controls would never give. These are rules for making and changing, not for reading: the
format allows more, and a lesson that holds a size of 500 or a pen of another colour opens, is
drawn and is saved as it is.

A setting is defined once, as a `Setting` in `src/settings/index.ts`: the name it is kept by, the
words for the Settings screen, the values it may take and its default. The screen,
`src/ui/SettingsDialog.svelte`, is drawn from the list of settings in force and has nothing written
for any one of them. What is kept for a setting is read by one rule, `settingValue`: one of its
values is taken, and anything else, a value from another version or a store that was damaged, is
its default, so nothing kept can stop the app opening. A setting put back to its default is kept as
nothing. The app's own are in `src/settings/core.ts`, made from the model's own lists, so the model
still says what a new text box's widths are (`TEXT_BOX_SHARES` and `DEFAULT_TEXT_BOX_SHARE` in
`src/model/text.ts`) and what the eraser's sizes are. The model reads no settings: a new box's share
of its page is given to `newTextBoxWidth` and `addText`, which the Text tool asks the session for,
and the command line tool's steps always give the default. The settings are kept in the browser's
storage under one name, `openpresent.settings` (`src/storage/remembered.ts`). A change is made to
what is kept there at that moment, `changeSettings`, and not to what the window read when it opened,
and each window follows the browser's `storage` event to show what another kept. What a window holds
that the storage would not take is named in its `HeldSettings` and laid over what is kept, by a
change and by another window's (`settingsHeld`), until what is kept is the same. A file is written
and read in `src/settings/file.ts`. An add-on's settings come in by the same door, `addSettings` on
its `Host`, each named with the add-on's name and a dot first, and `src/addons/run.ts` takes them
away when it is turned off, without the app knowing any add-on.

Each change also keeps when it was made, by the Mac's clock, beside the settings under
`openpresent.settingsChanged`, and a file may say the same as `"changed"`, which the one rule for
reading a file reads and Export does not write, so the file is version 1 still. An add-on may offer
a place other than this Mac to keep the settings in too, `addSettingsPlace` on its `Host`, a
`SettingsPlace` (`src/settings/place.ts`) that knows how to sign in and to read and write a settings
file there, and no more: the core knows no one place. Which way a matching goes is one rule,
`matchWay` in `src/settings/match.ts`, and one matching is `matchWith` in `place.ts`, which begins
again from what the place holds when it has moved on since it was read. When they are matched, what
the Mac remembers of it (`openpresent.settingsPlace`: on or off, what both sides held when last matched, how the
last matching went) and what the screen says are `SettingsElsewhere` in
`src/ui/settings-elsewhere.svelte.ts`, which the screen's section is drawn from. Drive's part,
finding the file by what the app set on it and saving it with a look before and after, is
`src/addons/drive-link/settings-file.ts`.

Keeping the settings in Drive is tried only against the fake Google of the tests, not yet on real
Google. What rests on real Google doing as the fake does: that a browser on a second Mac, signed in
with `drive.file` alone, finds by its search the file another Mac's browser made, by what the app
set on it, with no window for choosing (the project's MCP server saw Drive list app-made files to a
second client on 20 December 2026, but not this search, nor from a browser); that the
`headRevisionId` a save answers with is the one a look straight after gives, or else every save is
taken for one another Mac saved over, and the screen says the two were the same; that `'me' in
owners` and `orderBy=createdTime` are taken together in that search; and that Drive's answers let
the page read their `Date` header, which was checked only with `curl` and an `Origin`, where
`www.googleapis.com/drive/v3` answers `access-control-expose-headers` with `date` among them, and
not in a browser. Without it the screen says the clocks could not be compared whenever the times
have to decide. Until it has been tried on two Macs signed in to the school's Google, those are
not known.

The browser is asked to keep all the app keeps, local storage and its databases alike, by
`keepStorage` in `src/storage/persist.ts`, which `App.svelte` calls once as the app opens and does
not wait on; its answer is given to the Settings screen to say. One answer covers everything a page keeps, so this is the one place it is asked. It asks
with `navigator.storage.persist()` only when `persisted()` says the browser has not agreed already,
and a browser that fails to answer is taken as one that has not agreed, and one without
`persist` as one that cannot be asked, which the Settings screen says in words of its own: nothing
it does can throw.

A polygon's corners are worked out in `src/model/polygon.ts` with no screen: those of one with
equal sides fitted to a box (`regularPolygon`), the box a drag makes for it
(`polygonBoxFromDrag`), the polygon a drag draws or that it draws none (`polygonFromDrag`, which the
Shape tool and the step both ask), the tidying every polygon's corners get on the way in (`cornersFrom`), and
the corners of one fitted to a new box (`fittedCorners`), which is what resizing and a typed size
come to. The editing function is `addPolygon`, whichever way the polygon was drawn.

How an object is sized has one answer, in the table of kinds: `fitPatch` in `src/model/kinds.ts`
gives the change that fits an object to a box, and says how small each kind can be. The place it
is given is where the top-left corner of the box is to be drawn, which for a kind turned about
its middle, as a polygon is, is not the corner of the box before it is turned: such a kind works
out where its box has to be. A number typed
in the Arrange controls and a dragged handle both end there. Where an object's handles are, and
the box that dragging one to a point arrives at, are worked out in `src/model/resize.ts` with no
screen. The Select tool shows the object resized from that while the handle is dragged, and calls
the editing function `resizeObject` when the pointer lifts, as a move is shown and then saved.

A turned object has three things worked out in `src/model/kinds.ts`, each once: its own box
(`boxOf`), which is the box before it is turned; its outline (`outlineOf`), the four corners of
that box as drawn; and the rectangle it covers (`boundsOf`), the upright rectangle around the
outline. All three come from `turnedBoxOf`, which gives an object's box with how far it is turned
and the point of the box it is turned about. That point is its kind's to say, in the table of
kinds: the top-left corner for a text box, a rectangle, an ellipse or a picture, the middle for a stroke of
ink or a polygon. A selection box goes by the outline. Lining up, spacing out, the tool's listing and
whatever keeps an object near its page go by the rectangle: a drag in Prep (`limitMove`), and a
drag in Teach, alone, goes by a point and not by the rectangle (`limitMoveInClass`), because a
press does not take the rectangle: a corner of it holds nothing of an ellipse or of a turned
shape. The point is the object's grip (`gripOf`), the middle of what it is picked up by
(`holdOf`), which its kind says in the table of kinds, and it is given as far from there as the
object was dragged in class (`gripInClass`). Handles and resizing go by the
object's own box, in the frame it is upright in. Whether a dragged corner keeps an object's
proportions, given whether Shift is held, is one rule beside them, `keepsProportions`: the Select
tool and the tool's `resizeObject` step both ask it. What the eraser leaves of a stroke is worked out in `src/model/ink.ts` with no screen: `pointsLeft`
cuts a run of points where the eraser's path, from one report of the pointer to the next, comes
within reach of it, leaving alone a line that is within reach by less than rounding an end can bring it (`SETTLED`, which says what is exact and what is not for turned ink), so that an end once cut stays put, and `inkRubbed` does that for a stroke, meeting a turned one by turning the
eraser's path back into the frame the stroke's points are in. `rubbedBy` in `src/model/edit.ts`
gathers what one rub has left of every stroke it touched, which the page shows while the eraser is
down, and `rubOut` makes the one command of it when the eraser lifts: the Eraser tool and the
tool's `rubOut` step both ask them. Strokes left in parts are put back by `splitObjects` in
`src/model/commands.ts`, where the whole one was, the first part under the whole one's id. The
page draws a saved angle in one place, `ObjectLayer` in `src/view/object-layer.ts`, for every kind
that has one, so that the text drawer is left alone and text is always measured upright.

What a turn does to each kind is in the table of kinds: the angle it shows, the change that turns
it, the change that flips it, and for a line the two points it runs between, which its turning
handle stands off. `src/model/turn.ts` works out, with no screen, how far a drag of the turning
handle turns an object and where that handle is. The Select tool shows the turn from that and
calls the editing function `turnObject` when the pointer lifts. A typed angle calls `setAngle` and
a flip button `flipObject`.

A turn of anything that saves an angle is exact, because nothing but the angle changes: ink and
polygons among them. A flip is exact for a line, for ink, for a polygon and for a picture: two flips the same way put each back exactly as it was. For a picture that is turned, exactly means its `x`, `y` and `rotation`, where its place was on the hundredths, as whatever places a picture puts it. One flip of a turned picture puts its corner on the hundredths, so the rectangle it covers can move by up to half a hundredth of a point, and the second flip takes that back: how far the corner goes is worked out from the size of the angle alone and put on the hundredths, and the flip back takes off the very amount the flip put on, at any angle and for any size. A line is the one thing whose points a turn moves. A
quarter turn of a line leaves it exactly as long, and four of them, or one there and back, leave it
within a hundredth of a point of where it began: it is turned about its middle put on the
hundredths, and a middle half-way between two can be put on either. Any other turn puts its ends on
the angle it showed and the amount, each rounded to a hundredth of a point once. So a line set to 0,
90, 180 or 270 is exactly level or upright, whatever it was. At any other angle a short line shows
the nearest angle its ends can make, which for one under about 80 points long can be a hundredth of
a degree from the one asked for. A drag
of the handle is one turn however far it goes, worked out from the line as it was when the handle
was pressed. Turns made one after another add up: `tests/unit/model/turn.test.ts` holds a line to
three hundredths of a point after a turn there and back, and to half a point, and its own length
to a twentieth, after 360 separate turns of one degree.

Nothing inside an open lesson is ever altered once it is there. A command puts a changed copy in
place of each page and object it changes, and leaves the rest exactly as they were. So whether
something changed can be told by whether it is still the same object, a page or object in hand is
never changed from under whoever holds it, and undo puts back precisely what there was. The unit
tests freeze every lesson before editing it, so anything that broke this rule would throw.

Copy, cut, paste and duplicate are editing functions like the rest: `copyObjects`, `cutObjects`,
`pasteObjects` and `duplicateObjects` in `src/model/edit.ts`, and `dragCopies` for a drag with
Option held. What a copy keeps of its original is written once, for all of them. Two rules they
share are worked out in `src/model/clipboard.ts` with no screen: `canBeCopied`, and `landing`,
which says where pasted and duplicated copies land on a page. A dragged copy does not ask
`landing`: it lands where it was dropped. `Carry` in `src/tools/carry.ts` shows a move or a drag of
copies while it is under way, and saves either by calling the one editing function for it. Fresh ids and re-pointed links come from `copiesOf` in `src/model/references.ts`, which
duplicating a page uses too. A jump to a chosen page is a link of another sort, to a page, and the
same file keeps those right: deleting a page takes the jumps to it off, in the same step, and a
paste from anywhere but the lesson that is open, or into or out of the library, takes a chosen
page off what it copies (`withoutJumpsTo`, `withoutJumpsToPages`). Only whoever copied knows where
a clip came from, so the window remembers the text it last copied and says so when it pastes.

The library is in four places, each with one job, and adds no rule of its own about what is
copied or pasted. `src/model/library.ts` turns a clip into an item and an item into a clip, with no
screen and no folder. `libraryItemOf` makes the lesson: a blank page onto which the clip is pasted
at the corner, by the editing function `placeObjects`, and then cut to the size of what is on it.
So an item holds copies exactly as a paste makes them. `clipOfItem` is `copyObjects` on everything
on an item's page, and placing it is `pasteObjects`, or `placeObjects` for an item dropped at a
point. `placeObjects` is a paste told where to land: it shares `copiesOnto` with the rest, and
lands whole on the page by the function a dropped picture is placed by, `wholeOnPage` in
`src/model/arrange.ts`. What it puts at the point is the corner of the rectangle the clip's
objects cover, `coveredBy` in `src/model/clipboard.ts`, which the panel also asks for the outline
of an item being dragged. `readLibraryItem` says whether a file is an item, and why not. It reads
the file's lesson alone first (`readLessonAlone` in `src/format/lesson-file.ts`), and unpacks the
files the lesson carries only for one that is an item. An item's file name (`itemFileName`), and which file a save goes to without
writing over another unasked (`fileForItem`), are there too, and the app and the tool both ask.

`src/storage/library.ts` lists the folder and saves, removes and renames a file in it. It names no
browser type: it asks for as much of a folder as it uses (`LibraryFolder`), which Chrome's folder
gives and so does the folder in memory that its unit tests use. A file that has not changed since
it was last listed is not read again, and its entry is the very one it was, so its picture in the
panel is not drawn again. One that could not be read keeps no such mark, and is tried again. A
file that will not open is one entry that says so, and not the end of the listing. Whether a name
is free is asked of the folder itself, by `heldAs`, after the listing has been looked through: a
disk decides which names are one file, and a folder inside the folder is no file. Only a file
that a save itself made is ever removed after a failure. A rename writes the new file before it
deletes the old. Choosing the
folder and asking to be allowed to use it are in `src/storage/disk.ts` with the Open and Save
windows. The folder's handle is remembered in `src/storage/kept-folder.ts`, in a browser database
of its own: it cannot be written as text for local storage, and adding to the autosave's database
would stop a window still open on the old layout from starting.

`Library` in `src/ui/library.svelte.ts` is the library in the window: how the folder stands, which
is always one of five things for the panel to show, and what the panel's buttons do. It looks at
the folder again when asked, and a look that finishes late does not put back what a later one
found. The session gives it the selection as an item (`selectionAsItem`) and takes an item to
place (`placeItem`). `LibraryPanel.svelte` shows it. A press on an item is followed by
`followPointer`, as a row of the layers is, so a drag from the panel keeps the rules every drag
keeps, and it is dropped when the page or the mode changes under it, as `PageStage` drops a drag
on the page. `ItemPicture.svelte` draws an item with `ObjectLayer`, which is what draws a page's
objects, and takes the ids off what it drew: nothing in the panel is an object of the page.

Where a text box is picked up is one rule, in the table of kinds: `holdOf` in `src/model/kinds.ts`
gives the part of an object's box that it is held by, which is the whole box for every kind but a
text box, and for that the rectangle round its words. Where the words are comes with the size of
the text, from whatever measures it (`TextMeasurer`). A press on the page and a tap while teaching
both find their object through the page itself, by what element is under the pointer, as they
always have: a shape is pressed where it is drawn. So the page is told the rule and does not keep
one of its own: a text box's element takes no press, and inside it `drawTextObject` in
`src/view/text-box.ts` lays an empty element, its hold, exactly where `holdOf` says. A box dragged
to select asks the same function, through `touchesBox`. So do two more: the spot an object is held by while teaching (`gripOf`), and
the page for the part of a narrow text box that is pressed before its handles. An object's size
and its handles go by its box.

What is grouped with what is worked out in `src/model/groups.ts`, from the page alone, since a
group is only an id its members share. `wholeGroups` in `src/model/selection.ts` gives what a
click, a Shift-click or a box selects along with what it landed on: the Select tool asks it, and a
row in the Layers panel does not. Select All has no need to, since everything that can be selected
on the page already holds every group whole. `movedTogetherInClass` says what a drag of one object
moves while teaching. The editing functions are `groupObjects` and `ungroupObjects`. Whatever
removes objects does it through one function in `edit.ts`, `removed`, which takes the group off a
member left by itself. And `copiesOf` gives the copies of a group an id of their own, as it points a
copied button at the copied answer.

What goes on the clipboard is a clip, set out in `src/format/clip.ts`. It is saved data that another
window, and one day another version, will read, so it has a name and a version of its own,
`openpresent-clip` version 1, and goes on the clipboard under a type of its own,
`application/x-openpresent-clip`. Inside it is an ordinary lesson of one page that holds the copied
objects, and beside that, in `assets`, the files those objects need, each as base64 under its path:
a picture's file. `assets` is left out when nothing copied needs a file, so such a clip is written
exactly as it was before pictures. Pasting hands the files to the lesson (`LessonDocument.takeAssets`),
which keeps any it has not got. It is written by the code that writes `lesson.json` and read by the code that reads it, so
a paste can put nothing on a page that opening a file would have refused, and a clip from an older
version is upgraded as a file is. A new optional field beside the lesson does not move the clip's
version. A change of shape does.

The keys for copy, cut and paste are the browser's own. Chrome raises a `copy`, `cut` or `paste`
event for them, and for the same commands in its Edit menu, and only that event comes with the
clipboard in hand and no permission to ask for. So the app acts on the event and not on the key
press (`listenForShortcuts` in `src/ui/shortcuts.ts`). The keymap still decides when: each of the
three is a shortcut in `src/keymap.ts` with its conditions, and `clipboardActionFor` asks them of an
event as `actionFor` asks them of a key. When the answer is no, as while typing, the event is left
alone and the browser copies or pastes words.

The page drawer leans on that. It is handed the whole page after every change, and leaves alone
whatever it drew for an object or stroke that is still the very same one. So a change costs what
changed, not what the page holds.

A picture reaches a page in two steps, each written once. `takeInPicture` in
`src/view/picture-file.ts` takes the file into the lesson's files: it says what type the file is
from what is in it (`pictureTypeOf` in `src/format/picture-type.ts`), has the browser draw it to
learn its size, makes it smaller if it is too big, and stores it under a hash of its contents. It
needs a browser, so it is not in `model/`. Then the editing function `addPicture` places it, and
`pictureBox` in `src/model/picture.ts` says how big and where, with no screen. The button, a drop
and a paste all go through `Pictures` in `src/ui/pictures.ts`, and the command line tool through
the same two functions. The page draws a picture by pointing an `img` at its file
(`src/view/image-element.ts` and `picture-sources.ts`), and a page is not counted as drawn until
its pictures are.

Where every object is, and how big, is worked out in `model/` from the lesson alone. The one
exception is the size of text, which depends on a font: whatever draws the page hands the model a
way to measure it (`TextMeasurer` in `src/model/geometry.ts`).

### Adding a kind of object

Text, shapes, ink, pictures and polygons are the kinds of object a page can hold. Each is set out once in each part of
the code that needs to know about it. Add a new kind to `KnownObject` in `src/format/types.ts`,
and the compiler stops at every one of them until the new kind is there too:

| Where | What it says about a kind |
| --- | --- |
| `KNOWN_TYPES` in `src/format/types.ts` | that this build knows it |
| `CHECKS` in `src/format/validate.ts` | which fields it must have, checked on opening |
| `FILES` in `src/format/assets.ts` | which files inside the lesson it needs, so that a missing one is warned of and a copy takes them along |
| `KINDS` in `src/model/kinds.ts` | its name, the box it covers, the part of that box it is picked up by, how it moves, the fill and outline it is painted with or that it has none, the numbers that place and size it, the change that fits it to a box, how it is resized by dragging, whether it can be a button, how far its box is turned and about which point of it, the angle it shows, the change that turns it, the change that flips it or that it is not flipped, and whether it is a line between two points |
| `DRAWERS` in `src/view/object-layer.ts` | how it is drawn |
| `MARKS` in `src/ui/KindIcon.svelte` | its small picture in the panels |

The compiler does not ask for three things, which have to be remembered: the kind's own styles in
`src/view/page-view.css`, a fixture that holds one, and whichever tools and controls should act on
it. An object of a kind this build does not know is kept, saved back and never drawn.

The polygon, in stage 13, is the latest worked example: `git log --grep=olygon` lists its commits.

### The command line tool

`cli/op.ts` does from the command line what the app does in its window. It has no editor or page
drawer of its own: it opens the app's, on a bare page in a hidden copy of Chrome, and asks them.
So what it reads, writes and draws is exactly what the app would.

The tool is in two files. `cli/op.ts` reads what it is told on the command line and the files that
names, and writes files and what is printed. `cli/engine.ts` does the work between, as functions
that take and give back bytes and values and are told no path: it starts Vite's server and the
hidden Chrome once, and gives each call a page of its own, which starts from an empty lesson and is
closed when the call is over. So a program that stays running can ask the same things of one engine,
one after another. What the page refuses, such as a lesson that will not open or a step that cannot
be done, is thrown as a `UsageError` in the page's own words. Anything else thrown is a fault: a
`PageFault` if the page's own code threw it, which leaves the engine as good as before. Closing
the engine asks Chrome to close and, if it has not within five seconds, ends it, as one that has
stopped answering never would, and then closes the server whatever became of Chrome.
Told to end, as by Control-C, the tool ends there and then, Chrome with it. A program that keeps an
engine and closes it itself when it is told to end starts it with `endsOnSignal: false`: then nothing
in the engine ends the program, as Playwright and Vite each would by themselves. Vite works in a server
the engine starts for it, rather than one of its own, for that reason.

The engine has Vite bundle none of the libraries the app uses, and serve them as they are
(`BUNDLES_NOTHING` in `cli/engine.ts`). Left to itself Vite bundles them into one folder for the
whole project, `node_modules/.vite/deps`, and throws that folder away when it was made under
another `NODE_ENV`, or when the Svelte plugin reads its own record of it while another copy is
writing it. Several engines starting at once, as when the tests run many copies of the tool, then
threw away what each other's pages were loading from, and a page was slow to start or never did.
With nothing bundled, no engine touches anything another reads. A run of the tool takes as long as
it did: a second and a half.

```bash
npm run op -- check lesson.op
```

```bash
npm run op -- describe lesson.op
```

```bash
npm run op -- draw lesson.op --page 1 --mode teach --tap o2 --out page-1.png
```

```bash
npm run op -- draw lesson.op --page 1 --mode teach --cover 300 --out page-1.png
```

```bash
npm run op -- draw lesson.op --page 2 --area 552x1356 --out page-2.png
```

```bash
npm run op -- draw lesson.op --all --out pictures/
```

```bash
npm run op -- run steps.json --pdf worksheet.pdf --out lesson.op --draw pictures/
```

```bash
npm run op -- run steps.json --lesson lesson.op --library "OpenPresent Library" --out lesson.op
```

- **check** says whether a file is a lesson this version can open.
- **describe** prints each page and object, with the box every object covers where it was
  prepared, how far it has been moved in class, what a tap on it shows or hides, goes to or opens, and for a picture the ways it is flipped and the part
  of it that shows if it is cropped.
- **draw** makes a picture of one page, or with `--all` of every page, as it is while preparing or
  while teaching. While teaching, whatever was moved in class is drawn where it was moved to. `--tap` names an object that has been tapped, once for each tap, so a page can be
  drawn part-way through a lesson. A tap that goes to a page is followed: the tool prints the page the taps end on, and without `--page` or `--all` that is the page drawn. A tap that opens a web link opens and fetches nothing: the address is printed. A tap that would do nothing in the app is refused. `--cover` draws it with the revealer on and says where the edge
  of its cover is, in points down the page: `--cover 0` is the whole page covered. The cover is no
  part of a lesson, so there is no step for it. One pulled further than the app lets it go, into the
  strip that is always left, is refused. `--width` says how wide the sheet is drawn. `--area`, in
  its place, says how big the app's page area is, as `552x1356`: the window less its top bar and,
  while preparing, its panels. The page is then the size and in the place the app has it, which
  matters to a picture of a landscape page: see below.
- **run** builds a lesson from a list of steps and saves it. It starts from an empty lesson, from
  one given with `--lesson`, or from a PDF given with `--pdf`, which makes one page for each page
  of the PDF as New from PDF does. The file it saves must have a name
  that ends in `.op`, in capitals or not (`isLessonFileName` in `src/model/file-name.ts`): any
  other is refused before a step is run, and nothing is saved. The lesson is titled by the rest
  of the name, with the spaces at its ends left off, by the function Save in the app asks
  (`titleFromFileName`): `--out "The joule.op"` saves a lesson called The joule, whatever it was
  called when it was opened and whatever the PDF was called, and `--out "Chapter 1.2.op"` one
  called Chapter 1.2. A name that is nothing but `.op`, or spaces and `.op`, saves a lesson
  called Untitled Lesson. There is no option for a title, because the app has no way to give a lesson one
  that is not its file's name: `--title` is refused. With `--draw` it then draws every page into a folder, so a
  lesson can be built and looked at in one go. With `--library` it is given the folder the library
  is kept in, for the steps that save items there and place items from it.

A step names one thing a person can do in the app, and is carried out by the same function the
app's own tool calls:

```json
[
  { "do": "addText", "at": [72, 60], "words": "What is energy measured in?" },
  { "do": "addShape", "box": { "x": 72, "y": 120, "width": 120, "height": 40 } },
  { "do": "labelShapes", "ids": ["o2"], "label": "Reveal" },
  { "do": "addText", "at": [220, 130], "words": "The joule" },
  { "do": "setStartsHidden", "id": "o3", "hidden": true },
  { "do": "setTapTarget", "button": "o2", "target": "o3" },
  { "do": "alignObjects", "ids": ["o2", "o3"], "how": "middle" }
]
```

A text box that a step types is the box a click would have made with its corner there, and a
corner given off the page is brought onto it, ten points inside its right and bottom edges, as a
click is: as wide
as a new box is in the app with its setting at the default, half its page or as far as the page's right edge, and wrapping. A
`setFitsWidth` step makes it hug its words, as ticking Fit width to text does.

Objects are numbered as they are made: `o1`, `o2` and so on, and strokes of class ink `k1`, `k2`. A step is about the first page unless
it says otherwise, with `"page": 2`. A step that deletes, copies, moves or sizes a page has to say
which.

There is a step for every function in `src/model/edit.ts` that is something a person does, but for
one, under the function's own name, one each for `undo` and `redo`, and two for the library:

| Steps | What they do |
| --- | --- |
| `addBlankPage`, `duplicatePage`, `deletePage`, `movePage`, `setPageSize` | add a page, copy one, delete one, move one, and give a blank one a size |
| `addText`, `editText`, `restyleText`, `setFitsWidth` | type a text box, change its words, its formatting (and with `restyleText`, underline the whole box), and whether it hugs them. Marks on some words of a box are kept, and follow its words, but no step puts them on. `bold`, `italic` and `color` given to `editText` are of the whole box, as `restyleText` has them: in place of whatever some of its words had of that mark or of a color |
| `addShape`, `restyleShapes`, `labelShapes` | draw a shape, while preparing or with `"inClass": true` while teaching, change the fill and outline of shapes and polygons and the kind of shapes, and label a shape |
| `addPolygon` | draw a polygon through its corners, `"points"`, as when it is drawn corner by corner, or with a number of equal `"sides"` from 3 to 12 fitted to a `"box"`, as a drag from one corner of the box to the other draws one; with `"inClass": true` while teaching |
| `addPicture` | add a picture from a `"file"`, in the middle of the page or with its middle `"at"` a point |
| `drawStroke`, `rubOut`, `wipeClassInk`, `resetPage`, `resetLesson` | draw ink of either kind (`"ink": "class"` for class ink) with the pen or, with `"tool": "highlighter"`, the highlighter, rub ink out along a `"path"` of points with an eraser of a `"size"` (4, 10 or 24, for Small, Medium and Large; 10 if none is given), of both kinds of ink or with `"inClass": true` of class ink alone, clear a page's class ink, reset a page for the next class, and reset every page of the lesson as one step, which asks nothing, as a list of steps has no one to ask, and does nothing when there is nothing to reset |
| `moveObjects`, `moveInClass`, `alignObjects`, `distributeObjects`, `centreOnPage`, `setFrameField`, `resizeObject` | drag while preparing or while teaching, line up, space out, put in the middle of the page along an `"axis"`, `horizontal` (across it) or `vertical`, type a position or size, and drag a handle to a point |
| `turnObject`, `setAngle`, `flipObject` | turn an object about its middle by `"by"` degrees clockwise, turn a text box, a shape, a picture, a polygon, a stroke of ink or a line to an `"angle"`, and flip a line, a stroke, a polygon or a picture `"across"` `horizontal` (left to right) or `vertical` |
| `restackObjects`, `sendToLayer`, `shiftObjects` | reorder, and move between layers, which is how something made in class is kept |
| `deleteObjects`, `setLocked`, `setStartsHidden`, `setTapTarget` | delete, lock or unlock, hide at the start, and make a button |
| `setJump`, `setLink`, `clearTapAction` | have a tap on an object go `"to"` a page (`first`, `previous`, `next`, `last`, `back`, or `page` with the number `"toPage"`), have it open a web `"address"`, and have it do nothing. Each takes the place of whatever the tap did |
| `groupObjects`, `ungroupObjects` | make one group of two or more objects, with whatever any of them was grouped with, and take objects and the rest of their groups out of them |
| `copyObjects`, `cutObjects`, `pasteObjects`, `duplicateObjects`, `dragCopies` | copy or cut objects, paste what was last copied or cut onto a page, duplicate objects in place, and drag copies of objects as far as `"by"`, as a drag with Option held does |
| `saveToLibrary`, `placeFromLibrary` | save objects to the library as an item of a `"name"`, as Save Selection does, and put the item of a `"name"` on a page: where a paste lands, as a click on it does, or with the top-left corner of it all `"at"` a point, as a drag leaves it |

One thing a person does has no step: cropping a picture, which is judged by eye. The tool draws a
cropped picture as the app does, carries its crop through every other step, and says in `describe`
which part of it shows.

There is no step for selecting. A step names the objects it acts on by their ids, and selecting,
by a click, a box or Select All, changes nothing in a lesson. So a step acts on exactly the
objects it names: to move or delete a whole group, name every member. `describe` says which group
each object is in.

The tool has a clipboard of its own, which lasts for one run of steps: `pasteObjects` pastes what a
`copyObjects` or `cutObjects` earlier in the same list put there. It holds the same text the app
puts on the Mac's clipboard, and a paste reads it back the same way. It is not the Mac's clipboard,
so the tool cannot paste what was copied in the app, or the other way about. A paste or a duplicate
says which objects it made, as `ids`.

The library is how the tool carries objects from one lesson file to another, and how it adds to
the library the app uses. It is the same folder of the same files: give it with `--library`. One
run saves objects from a lesson as an item, and another places that item in a different lesson,
with its group, its button's answer and its picture's file. An item is found by its name whatever
its capitals, as a Mac finds a file. A step never writes over an item that has the name unless it
says `"replace": true`. The folder is made if it is not there, by steps that save to it. Steps
that begin by placing an item are refused a folder that is not there, which is most likely a
path mistyped. Items are written only once every step has been done, as the lesson is, so a run
that stops part-way leaves the folder as it was. The lesson and the items are then saved
together or not at all: each is written whole beside where it goes, and only when all are
written are they moved into place, the lesson first. So a replaced item is the old one or the
new one, never part of either, and a folder that cannot be written costs the lesson too. `saveToLibrary` says which file it wrote, as `file`, and the run lists them as
`savedToLibrary`. An item is an ordinary lesson, so `check`, `describe` and `draw` work on its
file. The tool does not rename or remove an item: that is a file to rename or delete.

A picture a step adds is read from the file the step names, looked for from the folder the list
of steps is in, and taken into the lesson as the app takes one in: a file that is not a picture
stops the run, and one that is too big is made smaller.

What each one takes is set out in `Step` in `src/headless/steps.ts`. The table of steps there is
typed from `edit.ts`, so an editing function added without a step does not compile. Five editing
functions have no step of their own name, and each is named in that file with its reason. Four
are what steps are built from and not things a person does: `asOne`, `moveEach`, `rubbedBy`, and
`placeObjects`, which is a paste told where to land. A person pastes at a point only by dragging
an item out of the library, so it is reached through `placeFromLibrary` with `"at"`. The fifth,
`cropPicture`, is a thing a person does that the tool has no step for: a crop is judged by eye.

A step refuses what the app gives no way to do, and says why: an object that is not on the page, a
height for a text box, a handle an object does not have, a tap on a button that is hidden, a move,
a resize or a deletion of an object that is locked, typing in a text box that is locked, a `style` or a `pen` that is not in braces, `null` included, a move of ink while teaching, anything moved
onto the class layer, anything done to one stroke of class ink but rubbing it out or keeping
it, a copy of a kind of object from a newer version, a cut of an object that is locked, a paste
before anything has been copied, a library step with no library folder given, an item with no name or one that is not in the folder, a file in the folder that is no item, a group with a kind of object from a newer version in it, a button made of a stroke of ink, a button that shows or hides itself, a jump or a web link on a stroke of ink, a jump to the page the object is on or to a page that is not there, a web link that is not a web address, a flip of anything but a line, ink, a polygon or a picture, a turn
or a flip of an object that is locked, a polygon with a number of sides that is not from 3 to 12 or in a box a drag would draw nothing in, and a picture whose file was not given. Where the app tidies what it is given, so does the step. A move and a dragged handle stop at
the same limit as in the app, a page's width or height clear of the page, and a shape or a polygon is drawn no further out than that, with a box that has no width or no height left there refused. A place or a size a step sets is taken as far as that and no further, as one typed in the app is. Ink is kept on the page, and on the class layer so are a shape and a polygon. A polygon given fewer than three corners is not drawn, and the
step says it did nothing, as the app draws nothing.

A step is also refused a look that the app's controls never give, with the limit said in the
refusal. A `fontSize` is a whole number from 4 to 400. A `color`, a `fill` and a `stroke` are `#`
and six hex digits in small letters, such as `#c0392b`, and a `fill` or a `stroke` may be `null`
for none. A `strokeWidth` is from 0 to 40 in halves of a point. The `color` and `width` of the `pen` in
a `drawStroke` step are one of the pen's own, or of the highlighter's when the step says `"tool": "highlighter"`, and the `size` in a `rubOut` step is one of the eraser's: the refusal lists them. A `label` has no line
break, and the `orientation` of a new page is `portrait` or `landscape`. The limits are the
model's, the ones the controls ask: see Where things are. Here the tool does not tidy as a
field does, turning 500 into 400: a field shows the teacher what it made of what was typed, and
a list of steps has nowhere to show it. Only what a step gives is looked at, so a step may
change the colour of a text box whose size, saved by an older version or written by hand, is
outside the limit, and the size is left as it is.

A lock holds for a step as it does in the app. A step that would move, size, turn, flip, restack,
delete, cut, rub out or type in a locked object can say `"locks": "ignored"`, which is Ignore Locks being
on while it is done: the object is changed and is locked still.

```json
{ "do": "moveObjects", "ids": ["o4"], "by": [12, 0], "locks": "ignored" }
```

The steps that take it are `moveObjects`, `alignObjects`, `distributeObjects`, `centreOnPage`, `setFrameField`,
`resizeObject`, `turnObject`, `setAngle`, `flipObject`, `restackObjects`, `sendToLayer`,
`shiftObjects`, `deleteObjects`, `cutObjects`, `rubOut` and `editText`. For all but the
last the editing function is told of locks, and asks `isLocked` in `src/model/locks.ts` whether
one holds, for the tool as for the app. `editText` is the other way about. In the app, typing in
a locked text box cannot be started while locks hold, because a press on it finds no box: the
page asks `isLocked` what a press lands on. The editing function is not told of locks, so the
step asks `isLocked` itself: it refuses to change the words or the formatting of a locked box,
or to empty it, and with locks ignored does each, as typing with Ignore Locks on does. The app
never has typing under way meet a lock that was not there when it began: whatever changes a lock
in the app first finishes the typing, and keeps what was typed. So a box locked by its padlock
while it is being typed in, or one begun with Ignore Locks on when that is turned off, is
finished there and then with its words as they were typed. `"locks": "kept"` says what a step with nothing there says, and any other word is refused. So is a `moveInClass` step that says
anything of locks: Ignore Locks is not there while teaching, and a lock always holds.

`tests/render/cli.spec.ts` holds the tool to its word. Its pictures of fixture pages must be the
very pictures the app is checked against. And a lesson that uses every kind of step, built once in
the app with the mouse and once by the tool, must be the same file to the byte, with the same
pictures while preparing, while teaching, and after a button has been tapped. That test fails if
there is a kind of step it does not use, so a new one has to be added to it. It saves an item to
the library by hand and by the tool, and the two item files must be the same to the byte as well.

`tests/render/engine.spec.ts` asks one engine many things in a row, as the tool never does: each
call starts from an empty lesson with nothing an earlier one made or copied, a call that fails
leaves the engine good for the next, and what the caller got wrong can be told from a fault.

`tests/render/cli.spec.ts` also holds the tool's picture of a page under the revealer to the app's: wholly covered,
and with the cover where a drag left it and a button tapped on the part that shows. It checks too
that a cover three points further down is not taken for the same picture.

A slanted edge is the hard case in that comparison. Chrome smooths one by where it falls on the
screen's pixels, worked out from its place on the whole screen and not on the sheet. So the tool
puts its page area where the app has its own, under the top bar and, while preparing, beside the
layers panel (`PAGE_AREA_IN_THE_APP` in `src/headless/api.ts`, which a test holds to the app's
layout). Its sheet is then on the very pixels the app's is on, and a page full of slanted edges is
held to the same four pixels as any other. Before that the tool's sheet was in the corner of its
page, and a slanted page was allowed sixteen. The fixture of polygons outgrew that on Linux, where
a scrollbar leaves the sheet a width that is no round number of pixels to the point: 40 differed.
A landscape page is the other hard case. It fits whole, and the app puts it in the middle of
its page area, so where its sheet falls on the screen's pixels depends on how deep that area
is, which a width does not say. Given a width alone, the tool's sheet is a fraction of a pixel
up or down from the app's in most windows, and every edge is smoothed a shade differently: a
plain page differed in 9,322 pixels. So `draw` can be told the size of the app's page area
instead, with `--area`, and then has the sheet where the app has it. `cli.spec.ts` holds that
on a landscape page whose every edge is slanted, in windows of five sizes, while preparing
and while teaching. The fixtures' own landscape pages are still not compared: their saved
pictures are held only to the app.

`cli.spec.ts` draws the polygons and the turned objects in windows of three other widths, to keep
such sizes covered on every system, and checks that an object turned one degree further still
fails.

### The MCP server

`mcp/` is a server that lets Claude, in claude.ai or Claude Code, look at lessons and build and
change them, over MCP. It has no lesson logic of its own: it asks the command line tool's engine,
`cli/engine.ts`, so what it reads, writes and draws is what the app would. It keeps a folder of
lesson files on this Mac or in Google Drive (see
[The lessons in Google Drive](#the-lessons-in-google-drive)), and runs on this Mac, from the
Terminal or as a service that claude.ai reaches through Cloudflare (see
[As a service, reached from claude.ai](#as-a-service-reached-from-claudeai)).

**It runs on the project's development tools.** It is not built into anything of its own, and is
no part of the site that `npm run build` makes. Node runs `mcp/` and `cli/` straight from their
TypeScript, the engine serves the app's code from `src/` through Vite as it is on disk, the kinds
of step are read from `src/headless/steps.ts` with TypeScript's own compiler as the server starts,
and Chrome is Playwright's. Vite, Playwright, Svelte, TypeScript and the MCP library are all among
the `devDependencies` in `package.json`. So the server needs this folder with `npm install` done
in full, and Playwright's Chrome installed: an install that leaves the development tools out
cannot run it. It also means that the server shows the code as it is in this folder at that
moment. A page is served from `src/` each time one is opened, so a change to `src/` reaches a
server that is running, finished or not.

**It has no sign-in of its own.** Anyone who can reach it can read and change every lesson in its
folder. It listens on `127.0.0.1` only, and turns away a request that names another host or comes
from a page of another site, so that a web page open on this Mac cannot use it. It must never be
made reachable from anywhere else, by a tunnel, a forwarded port or anything else, except behind
Cloudflare Access, as [As a service, reached from claude.ai](#as-a-service-reached-from-claudeai)
sets it up, where the server checks Access's sign-in too.

To try it on this Mac:

```bash
npm run mcp -- --lessons ~/Documents/Lessons --changes ~/Documents/lesson-changes.log
```

It prints the address it is at, `http://127.0.0.1:8787/mcp`, and runs until Control-C, or until
it is sent SIGTERM. Then it stops listening, so a new connection is refused. A request that comes
on a connection already open is answered that the server is stopping, and so is one still being
sent, if the rest of it comes within `--max-sending-seconds`; one that has not come by then has its
connection closed with no answer. Every call it has taken is finished, the one running and every
one waiting its turn, and what each saves is saved: so stopping can take as long as the calls
waiting take, up to `--max-waiting` times `--max-seconds`, about 40 minutes at the defaults, and on
Drive up to `--drive-seconds` more for each save. Then
it closes Chrome and ends. Told again while it is stopping, by a second Control-C or signal, it
ends there and then, and Chrome with it, without finishing what is under way. Its faults are
written to its standard error.

| Option | Default | What it is |
| --- | --- | --- |
| `--lessons <folder>` | none: it or `--drive-folder` must be given | the folder of lesson files on this Mac it keeps |
| `--drive-folder <id>` | none | in place of `--lessons`, the folder in Google Drive it keeps the lessons in: its id, the last part of its address in Drive, or that address. An id that begins with a dash is given as any other is |
| `--sign-in <file>` | `~/Library/Application Support/OpenPresent/mcp-google-sign-in.json` | where its sign-in to Google Drive is kept |
| `--drive-seconds` | 60 | the longest it takes to list, read or save a lesson in Drive, asking again included. A call that reads and saves can take this twice, beside `--max-seconds` at the engine. |
| `--changes <file>` | none: it must be given | the log of every change it makes, added to as it goes |
| `--port` | 8787 | the port it listens on, on `127.0.0.1` alone. 0 takes any that is free. |
| `--max-request-bytes` | 4194304 (4 MiB) | the largest request it takes. A larger one is answered 413. |
| `--max-list` | 10000 | the most in any one list in a request, such as a stroke's points, or in a set of fields |
| `--max-steps` | 1000 | the most steps in one call |
| `--max-pages` | 10 | the most pages drawn in one call |
| `--max-lesson-bytes` | 33554432 (32 MiB) | the largest lesson it saves. A change or a new lesson that would be larger is refused, and nothing saved, as one call can make a lesson many times what it was, and one too large could not be opened again within `--max-seconds`. |
| `--max-connections` | 50 | the most connections it holds open at once, at each of its ports. One past it is answered 503 and closed. |
| `--max-sending-seconds` | 30 | the longest a request may take to come, all of it. One that takes longer is answered 408 and closed. |
| `--max-waiting` | 20 | the most requests, each one call, that may wait for their turn at once. One more is refused at once. |
| `--max-megapixels` | 16 | the most pixels drawn in one call, in millions, for all its pictures together. It is worked out from each page's size before any is drawn, as a picture takes room for every pixel while it is made. |
| `--max-seconds` | 120 | the longest a call may take at the engine, from when its turn comes. Reading the lesson first is counted in it; saving it after is not. |
| `--public-host <name>` | none | with `--tunnel-port`, the name it is reached at through a Cloudflare Tunnel, such as `openpresent.938752.xyz`. What comes to the tunnel's port is taken only for this name. Without it, the server has no port for the tunnel, and its own port refuses anything through Cloudflare. |
| `--tunnel-port` | none | with `--public-host`, the port of its own, on `127.0.0.1` alone, that the tunnel is pointed at; another than `--port`. All that comes to it is taken to have come through Cloudflare, whatever it carries. It holds up to `--max-connections` of its own, apart from `--port`'s. |
| `--access-team <name>` | none | with `--public-host`, the Cloudflare Zero Trust team whose keys sign the token: the part of its address before `.cloudflareaccess.com`. With it and `--access-audience`, every request at the tunnel's port needs a token Cloudflare Access signed, to begin or to list the tools as much as to call one. Without them, the server only lists its tools there, and calls none: for setting up, alone. |
| `--access-audience <tag>` | none | with `--access-team`, the audience tag of the Access application in front of the server, which its tokens carry |
| `--log <file>` | none | write what it says and its faults to this file in place of the Terminal, as a service does |
| `--log-bytes` | 10485760 (10 MiB) | the most the log file holds. Past it the file is moved to `<file>.1`, in place of the one there, and another begun. |

A request is read, and looked over, before anything else has it. It is refused if it is larger
than `--max-request-bytes`, is nested more than 32 deep, has a list or a set of fields longer than
`--max-list`, has a field called `__proto__`, or is a list of messages, a batch: the protocol
no longer has them, and one would take as many places in the queue as it has calls. So each request
is one call. The MCP library, the checks of each tool's shape
and the page all call themselves once for each level of nesting, and enough levels ran out of room
on the stack in the library and hung the engine; each goes through a list one by one; and much
takes `__proto__` as what an object is made from, while the library drops it without a word. The
looking over calls nothing for each level, so it holds for any depth: Node's own reading of JSON
does too.

To connect Claude Code to it while it runs, add it as a server of its own:

```bash
claude mcp add --transport http openpresent http://127.0.0.1:8787/mcp
```

That is kept in Claude Code's settings. For one session only, give a file that says the same:
`{ "mcpServers": { "openpresent": { "type": "http", "url": "http://127.0.0.1:8787/mcp" } } }`,
with `claude --mcp-config openpresent.json`.

It offers seven tools:

- **list_lessons**: the lessons in the folder, each with an id and the name of its file. In Drive,
  two can have one name, each with its own id.
- **describe_lesson**: what `describe` prints: every page, and every object with its id and box,
  and for a text box the marks some of its words have (`marksOnWords`), the web links on its
  words, each with its words and its address (`wordLinks`), and the words that have a color of
  their own, each with its words and its color (`wordColors`); and the lesson's revision.
- **draw_pages**: pictures of pages, with the choices `draw` has: `mode`, `tapped`, `cover`, and
  `width` or `area`, and `density`. Each picture comes after a line that says how it was drawn.
  Taps that go to a page are followed: a line says which page they end on, and with `pages` left
  out that is the page drawn. A tap that opens a web link opens nothing: a line says the address. The
  lesson's revision comes first.
- **try_steps**: runs steps on a lesson or an empty one, and gives back what `run` prints, and
  pictures if asked. Nothing is saved. Run on a lesson, it gives back that lesson's revision.
- **change_lesson**: runs steps on a lesson and saves it over itself, if the lesson is still the
  revision it is given, and gives back the revision it then is. Anything the store knows of the
  save that the caller would want to, such as another save in Drive at the same moment, comes next.
  Steps that leave the lesson as it was, to the byte, save nothing and log nothing, and the caller
  is told so.
- **create_lesson**: makes a new lesson from steps and saves it under a name ending in `.op`, which
  titles it as Save does. A name that is taken, in any capitals, is refused: it never writes over a
  file. It gives back the new lesson's revision.

A revision is which version of a lesson it is: the first 16 hex digits of the SHA-256 of its file,
so it is another whenever the file is another by a byte. `change_lesson` is to be given the
revision of what the steps were written for, from the tool that showed it, and it is refused, with
nothing saved, unless the file is that revision when the steps are run and still is when it is
saved. That covers three cases: the lesson changed since, as in the app; the lesson renamed and
another saved under its old name, which has the same id, as an id is made from its file's name alone; and a change
sent again, as a client that gave up waiting for the answer to it would send it, which would run
the same steps twice. What it does not cover is the moment between the last look and the move into
place, which a folder gives no way to close: a change saved in that moment is lost. A lesson
changed and changed back to the same bytes is the same revision, as nothing of it is other. The
folder keeps no list of the revisions a lesson has had, so the refusal says that the lesson has
changed since, or that what was given is not one of its revisions: it cannot tell which.
`list_lessons` gives no revision, as it would have to read every lesson in the folder to give one.
In Google Drive a revision is the MD5 of the file, and the promise is the same, but for the moment
it does not cover, which is there too: see [The lessons in Google Drive](#the-lessons-in-google-drive).
- **list_steps**: every step and its fields, with the words written above each in `Step`.

There is no tool for each thing a step does: the three that run steps take a list, as `run` does.
The steps and their fields are read from `Step` in `src/headless/steps.ts` when the server starts,
by the TypeScript compiler, so a step added to the app is offered with no change here. That one
reading is what each step is checked against before any is run, and what `list_steps` gives Claude.
It is a tool, rather than a part of every tool's description, because claude.ai calls a tool by
itself when it needs it, and the list is too long to send with every conversation. A step of the
wrong shape is refused with which step and why, as the app refuses one it cannot do: the page alone
would take some, such as words that are a number, as a fault. The steps that need a file from this
Mac, `addPicture` and the two for the library, are refused as not offered yet, and so is starting
from a PDF: no tool takes a file.

A lesson is named by an id the server gives out, never by a path. A lesson is a plain file directly
in the folder whose name ends in `.op` and does not start with a dot: a folder, a link and a hidden
file are none, and are not listed or read. A file is opened so that a link put in its place is not
followed, and written beside its place and then moved there, which replaces a link rather than
writing through it. What is written beside it is a hidden file, a dot, a random UUID and `.saving`:
it is taken away if it cannot be moved, and any that a server ended in the middle of a save left
is taken away when the server starts, so no two servers are to keep one folder. No tool deletes,
moves or renames a lesson. A lesson saved over this way is a new file in the old one's place: it
can be read by anyone on this Mac, as the app's own files can, whatever the old one allowed, and a
hard link to the old one is left with the old bytes. A new lesson is made by a hard link to what
was written, so the folder must be on a disk that has them: some synced and network disks do not,
and there `create_lesson` would fail, as a fault. That has not been tried on one.

Requests are served one at a time, in the order they come: the rest wait, up to `--max-waiting`
of them, and one more is refused there and then. A request whose connection has closed by the time
its turn comes is not done, as nobody would hear what it came to. A client that gives up on a
request without closing its connection, as the MCP library's own does, by sending a notice that it
has cancelled it, is not heard: each request is served by a server of its own, which is gone by the
time the notice comes, and an id alone does not say whose request it was. There is one engine,
started with the server and kept. A fault the page threw is told as one, and the engine kept: each
call has a page of its own, so nothing of it is left, and the same steps would only fault again.
Should anything else go wrong in it that the request did not cause, it is closed, another is
started, and what was asked is asked again once: the engine changes nothing anywhere, so that is
safe. A request that runs past `--max-seconds` is stopped, and its
engine ended and replaced, as one that hangs would hold up all the rest. What the caller got wrong
comes back as a refusal in plain words. A fault comes back as a fault and a reference, and is
logged with all that is known of it, which the caller is not told. So is what the caller could
not help but can act on, such as Drive out of reach: it is told in plain words, and what more is
known of it is logged, with a reference the caller is given.

What the server opens on this Mac, while it runs:

- **Its own port**, `--port` on `127.0.0.1`, for the MCP requests from this Mac. It answers no
  request whose `Host` is not this Mac's, nor one from a page of another site, nor anything that
  came through Cloudflare.
- **The tunnel's port**, `--tunnel-port` on `127.0.0.1`, when it is given `--public-host`: for what
  Cloudflare's tunnel sends, alone (see
  [As a service, reached from claude.ai](#as-a-service-reached-from-claudeai)).
- **The engine's page server**, Vite's, on `127.0.0.1` at a port the system picks. It serves this
  repository, as the app is built from it, to the engine's Chrome. Any program on this Mac can read
  from it what it could read from the disk: Vite turns away a request whose `Host` is not this
  Mac's, a path outside the repository, and `.git`, and gives a page of another site no leave to
  read what it serves.
- **Chrome**, which listens nowhere: it is told what to do down a pipe of its own. Playwright's
  `launchServer` would open a port for driving it, which any program on this Mac could use to drive
  a browser, so the engine launches Chrome instead, asks it which process it is, and ends that
  process itself if Chrome stops answering.

Each change saved is logged, as a line of JSON: when the line was written (`at`, just after the
store said what came of it, which for a change not known to be saved is not when it may have been,
and for any is not Drive's own time), the store it went to (`the folder ...` or
`the Google Drive folder <id>`), the lesson's id and name, the tool, and the steps. In Drive the
lesson's id is its file's id, or null for a new lesson whose id Drive did not say. A change that
may or may not have been saved, as Drive could not say which, is logged with `"saved": "not
known"`. Nothing else of the lesson is.

Known limits:

- The cap on connections counts those a client keeps open between its requests, which Node holds
  for about five seconds after each. With a low `--max-connections`, a client that keeps its
  connections can keep another at the same port out for that long, but never one at the other. At the default of 50 that is not met: through a
  proxy that keeps up to 100 connections open for 90 seconds, as cloudflared does, the server had
  let go of every idle one five seconds after the last answer, and 60 requests sent at once had 57
  answered and 3 turned away.
- Ended by a second signal between saving a lesson and logging the change, the lesson is saved
  with no line in the change log; ended in the middle of writing the line, the line can be cut
  short.
- The MCP library still agrees to version 2025-03-26 of the protocol, which had batches of calls.
  The server refuses a batch whatever version was agreed.
- In Google Drive, if Drive's list of the folder is behind, a lesson made a moment before is not in
  it yet: making the same lesson again, as a caller told it is not known whether it was made may,
  can then make a second of the name, which `list_lessons` gives beside the first.
- In Google Drive, a save whose address Drive said had run out, and that Drive makes even so once
  the server has looked and found the lesson as it was, is told as not saved; the change log has
  no line for it. Sending it again is refused as not that revision, so its steps are not put on
  the lesson a second time: each save is the whole lesson, made from the one revision read.
- In Google Drive, a lesson's versions are put in order by the time Drive gives each
  (`modifiedTime`), which another program can set for itself. One that sets it out of order can
  have a save told as coming before or after another when it did not.

Where lessons come from and go to is `LessonStore` in `mcp/store.ts`: to list them, read one with a
revision, put new bytes in its place unless its revision has changed, and create one under a name
that is not taken. There are two kinds: `FolderStore`, beside it, a folder on this Mac, and
`DriveStore`, in `mcp/drive-store.ts`, a folder in Google Drive, which reaches Google through
`mcp/google.ts`. The rules for a new lesson's name and for which files are lessons are kept beside
`LessonStore`, for both.

#### The lessons in Google Drive

Started with `--drive-folder` in place of `--lessons`, the server keeps the lessons in a folder in
Google Drive: the `.op` files directly in it. It is the folder the app's Drive add-on saves to, which
for the school is `openPresent`, at the top of My Drive. New lessons go there too.

What the owner does once, on this Mac:

1. In the school's Google Cloud project, the one the app's Drive add-on is in, make an OAuth
   client of the kind **Desktop app**, called "OpenPresent MCP server on Taurus", and choose
   **Download JSON** in the window that shows it once it is made. That is the only chance: Google
   shows a client's secret, and lets its file be downloaded, only when it is made
   (https://support.google.com/cloud/answer/15549257). Nothing else in the project changes: the
   server asks for the same narrow scope as the app.
2. Before signing in, ask the school's Google Workspace admin whether a new client of an internal
   app is held back until it is trusted. If it is, the sign-in in step 4 stops with "The school's
   Google Workspace admin has not let this client of the OpenPresent app have the access to Google
   Drive it asks for (admin_policy_enforced)", and it is the admin who can allow it, in the Admin
   console's API controls (https://support.google.com/a/answer/7281227), by trusting the client or
   the app. The same is said by every call if it is held back later.
3. In OpenPresent, in Chrome, save a lesson to Google Drive into `openPresent`, choosing the folder
   in Google's window. That is what lets the app, and so the server, see the folder (see below).
4. Sign the server in, which opens the browser at Google's page: sign in as the school account and
   agree. It waits five minutes for that.

   ```bash
   npm run mcp -- sign-in --client ~/Downloads/client_secret_<...>.json --drive-folder <folder id>
   ```

   The folder's id is the last part of its address in Drive, after `folders/`. Given it, the
   command ends by saying whether the server can see the folder and how many lessons in it. The
   client's id and secret are kept with the sign-in, so the client file can then be deleted: to
   sign in again, as when the sign-in has run out, `npm run mcp -- sign-in` needs no `--client`.
5. Start the server on the folder:

   ```bash
   npm run mcp -- --drive-folder <folder id> --changes ~/Documents/lesson-changes.log
   ```

**What the server can see.** It asks Google for `drive.file` alone, the scope the app's Drive
add-on has, which reaches only the files the app made, or that the teacher opened with it or chose
in Google's window, and no others. Google's documentation speaks of that as granted to the app, by
the project's id, and the server is a second client of the same app, in the same project; but
whether a file the app in the browser made or opened is then one the server can see is not written
down, and is to be tried by hand (see below). What the server cannot see, Drive answers for as if there were none: a
lesson put in the folder some other way, by Drive's own upload or by Google Drive for desktop, is
not listed until it is opened once with OpenPresent from Drive. The folder is named by its id, not
looked for by its name, so that no other folder of that name can be taken for it. When the server
starts, when it is signed in with `--drive-folder`, and each time a lesson is listed or made, it
asks Drive for the folder: if Drive says there is none it can see, or it is not a folder, or it is
in the trash, it says what to do, and at starting does not start; a folder put in the trash or no
longer shared later is said to be so, and is never listed as if it were empty. A lesson read or
saved is looked at by its own file, which must be in the folder. Only a folder in My Drive is
taken: one in a shared drive is refused in plain words, at starting and at signing in, as its files
are the shared drive's and not the teacher's, and the server is not built or tested for them.

**What a lesson is, and what is never reached.** A lesson is a file directly in the folder, not in
the bin, whose name ends in `.op` and does not start with a dot, and that is not a folder, a
shortcut, a Google Doc or another of Google's own kinds. A lesson's id is its file's id in Drive,
which stays the same when it is renamed. An id sent by a caller is put in a request only if it is
made of what Drive's ids are made of, and no file of it is read or saved over until Drive has said
it is a lesson in the folder: a file of the id anywhere else, or in the trash, is no lesson. A new
lesson is made only in the folder.

**Revisions.** A lesson's revision is the MD5 of its bytes, which Drive keeps for each file, so it
is the same for as long as the bytes are, as in a folder on this Mac. Every download is checked
against it, and against the size Drive gives: one that comes cut short, or that was saved again
while it came, is asked again, and refused in plain words if it never comes whole. A lesson larger
than `--max-lesson-bytes` is refused before any of it is downloaded. The server keeps the bytes of
the lesson it read last, in memory alone: Drive is asked what the lesson is now on every read, and
while it gives the same MD5 the lesson is not downloaded again, as when it is described, then
drawn, then changed. Drive takes no condition on a save:
it saves whatever it is sent over whatever the file holds. So the lesson's revision is looked at
before the steps are run, again after Drive has said where to send the lesson, the last moment
before it is sent, and Drive's list of the lesson's versions is read once it is saved. A save that
came in the moment between, as the app saving the same lesson, is saved over, as in a folder; but
the caller is told, and what that save held is in the lesson's version history in Drive (Manage
versions). Drive keeps a file's old versions for 30 days, or fewer once it has 100 versions,
whichever comes first. A save that comes just after the server's, before Drive has been asked how
the server's went, is told as the change saved and then saved over, and the change is in the
version history. The revision given then is the change's, as the reply describes it, so that a
change made from it without describing the lesson again is refused as not that revision. Drive
does not say in which order it lists the versions, so they are put in the order they were made. If
the list cannot be read, or lacks the version looked at, the caller is told that it could not be
found out.

**Two lessons of one name.** Drive lets a folder hold two files of one name. Both are listed, each
with its own id. `create_lesson` refuses a name any lesson in the folder that the server can see
has, in any capitals, as a Mac's disk would; it looks again just before the lesson is sent, and
after it is made. If two callers make one name at the same moment, both lessons are made and
kept. Each caller looks for another of the name once, as its own is made. The one whose lesson is
made later is told of the other. The one whose lesson is made first is told only if the other was
made before it looked, and is not told afterwards: so at least one caller is told, and it may be
only one. A file of
the name that the server cannot see is not known to it, and a second of that name can be made.

**When Google fails.** Each call to the store, to list, read, save or make a lesson, has
`--drive-seconds` in all, and a request for a file's details, a list or a token 15 seconds of
that, so that one that hangs leaves time to ask again. Drive's answers that it is too busy (403
with `rateLimitExceeded` or `userRateLimitExceeded`, and 429) or failed of itself (500, 502, 503,
504), and a network that is down, are asked again after a wait that doubles from half a second,
with a part left to chance: each request is made five times at most. An answer that stops part
way is asked for again, five times at most, each of them so made, so that one list, look or page
of versions is up to 25 tries. The look at a lesson just saved is asked again for as long as Drive
gives no MD5 for it, within `--drive-seconds`. Sending a lesson is up to seven tries, each sending what has not
come or asking how it went. A try that Drive turns down for its token is made once more with a new
token, so that each try is up to two requests, besides those for the tokens: up to 50 for a list,
look or page of versions, and up to 14 to the address a lesson is sent to. All of it is within
`--drive-seconds`; then the call is refused in plain words, to ask again in a while. A lesson is sent to the address Drive gives for it (a
resumable upload). If the answer to sending it does not come, Drive is asked how much of it came
and whether it was saved, and what did not come is sent: so a save whose answer was lost is found
to have been made, and is made once. If Drive says all of it came but not that it was saved, it is
asked again. A new lesson is sent with an id Drive gives out first for a file to be made with
(`files.generateIds`), which Drive makes a file with once at most; but the lesson's id is the one
Drive's answer gives, as Drive does not say that it keeps to the one asked for.

What the caller is then told, and what the change log has, is decided in one place
(`mcp/outcome.ts`), from whether the lesson was changed: yes, no, or not known. From the moment
anything of the lesson has been sent, one of those three is what comes of the call, and nothing
else: what was sent may have been saved.

- **Yes**, whenever Drive said it was saved, or what the lesson holds, or a version of it since the
  one looked at, is what was sent. The revision given is that of what was sent, and the change is
  logged. Beside it the caller is told, as it was:
  - another save came just before it;
  - another came just after, so the lesson now holds that one;
  - whether another came could not be found out, as the versions could not be read, or lack the
    one looked at or the one sent;
  - what Drive held afterwards could not be looked at;
  - the lesson has been put in the trash or moved out of the folder since;
  - for a new lesson, that another of the name was made at the same moment, or that Drive did not
    say its id;
  - and the server needs signing in again, if that is why.
- **No**, when Drive turned down the one request that was sent (as when the Drive is full, which
  the caller is told), or when it lost the sending and the lesson is still the version looked at
  before it was sent, so that nothing at all has been saved since. Nothing is logged.
- **Not known**, when Drive cannot be asked in time, the sign-in is turned down part way, or what
  the lesson holds cannot be found out: the lesson could not be looked at, or has left the folder;
  or it has been saved since and its versions cannot be read, or do not say whether this was among
  them, as Drive need not keep a version of a save another came straight after; or Drive's answer
  to the sending says other bytes were saved than were sent. For a new lesson whose answer was
  lost, it is not known when there is no file of the id it was sent with, as Drive may have made it
  under one of its own. The caller is told why, how to find out (describe the lesson, or list the
  lessons, which is where a lesson no longer in the folder sends it), and how to sign the server in
  again if that is why. The change is logged, marked as not known, as it may have been made.

A call is refused as a fault, with nothing logged, only before anything is sent, so that nothing
can have been saved: a lesson not of the revision read, a name that is taken, a folder or lesson
that is not there, Drive giving no id for a new lesson, Drive turning down the request for the
address to send it to, Google not answering in time before then, or the first request to send the
lesson turned down for its token when no new one can then be got, of which Drive took nothing.
Sending the same change again with the same revision is safe, as one that was saved is refused as
not that revision; a lesson that holds the bytes it was read with again is that revision, and the
change, a whole lesson made from those bytes, is saved onto them, so its steps are never put over
themselves. Making the same lesson again is safe too, as one that was made is refused as a name that is taken, as long as
Drive's list of the folder has it (see the known limits above). One that has left the folder may
be made again, as the caller was told. `tests/unit/mcp/save-outcomes.test.ts` holds every way this
can come out as a row, each against what Drive then holds, and what two stores told at once are.

**The sign-in.** `sign-in` is Google's way for a program on a computer: the browser is opened at
Google's page, and Google sends it back to a listener of the program's own, on `127.0.0.1` at a
port it picks, for the five minutes it waits. The answer is taken only if it carries what the
program sent with the asking (its `state`), and the code in it is turned into a sign-in with a
secret made for that sign-in alone (PKCE, S256). It asks for `drive.file` alone, and keeps nothing
if Drive is not ticked. The server then gets an access token with the sign-in when it needs one,
and a new one a minute before it runs out, or when Drive turns one down. If Google turns the
sign-in down, as when it has run out, been taken back or the school's admin has stopped the app,
every call says that the server must be signed in again on this Mac, and how, and the server keeps
running: it reads the sign-in file again each time it gets a token, so once signed in again it
goes on with no restart. It does not start at all without a sign-in, or with one others can read.

**What it sends to Google, and keeps on this Mac.** It sends the sign-in and the client's secret
to Google's token endpoint, and an access token with each request to Drive's API, at
`www.googleapis.com`, and to nothing else: an answer that sends a request on to another address is
not followed. Drive's documents name no host it sends a download on to, so a download sent
elsewhere is refused as a fault, logged with the host it was sent to and no more of its address. It sends the lessons it saves and makes, with their names, and the folder's id. On
this Mac it keeps the sign-in, which holds the client's id and secret and the standing permission
(the refresh token), in `--sign-in`'s file, by default
`~/Library/Application Support/OpenPresent/mcp-google-sign-in.json`, outside the repository,
readable by its owner alone (mode 0600). The folder it is in is made for its owner alone (0700)
if it is not there; one that is there is left as it is. What is checked, each time the file is
read, is the file's own: it refuses one that others could read or change, or that is not its
owner's, and does not follow a link to one. Neither the sign-in, the secret nor a
token is logged, put in the change log or given to a caller; what is logged of what Google said is
its status, its word for why and, from Drive, its message; a save that Drive forbids is told to the
caller in Drive's own words. Anyone who can read that file can reach every lesson in the
folder as the server does, and any other file the app was given, so it is never to be copied off
this Mac or committed. Signing in again leaves the sign-in before it standing at Google. The
one way to take a sign-in back is to remove OpenPresent's access at myaccount.google.com, which
Google says takes back every sign-in of the project, the app's in the browser too, and which may
lose which files the app was given: it is for a sign-in file someone else may have seen.

**Not settled by Google's documentation, to be tried by hand once signed in:**

- That the server can see the folder, the lessons the app in the browser saved there, and those
  opened with Open with (step 4 says what it can see).
- That `describe_lesson`, `change_lesson` and `create_lesson` work on the real folder, that a
  lesson changed by the server opens in the app, that one changed in the app since it was described
  is refused, and that one made by the server can be opened from Drive with Open with.
- That Drive sends a lesson's bytes itself when they are asked for, and not on to another address,
  which the server would refuse: `describe_lesson` on the real folder says.
- That Drive makes a lesson with the id it gave out, sent in a resumable upload's details: its
  documents say such ids can be given in requests that make files, and do not say so of a
  resumable upload in so many words. If Drive takes the id and makes the file under another, the
  server still gives the one Drive's answer says, but a lesson whose answer is lost is then told
  as not known. `create_lesson` on the real folder says whether the request is taken; if it is
  refused, the server cannot make lessons. Whether Drive kept to the id cannot be seen from
  outside, and matters only for a lesson whose answer is lost.
- That a lesson the server has just made is in `list_lessons` at once, and that making the same
  name again straight away is refused as taken. That making a lesson again is safe rests on Drive's
  list being current, which only real Google can show.
- That Drive's version history of a lesson can be read with `drive.file`: a save through the server
  that says it could not be found out whether another save came at the same moment means it cannot.
- That the sign-in still works more than seven days after it was made. Google says a sign-in made
  with a project whose consent screen is External and in Testing runs out in seven days; the
  project is Internal, which should not be so, but its status is shown as Testing. If it runs
  out, every call says so, and the sign-in has to be made again each week until that is changed
  in the project.

#### As a service, reached from claude.ai

On Taurus the server runs as a service of the owner's account, and claude.ai reaches it the way it
reaches the owner's other MCP servers:

```
claude.ai → the MCP portal, openpresent-portal.938752.xyz (Cloudflare, email sign-in)
          → Cloudflare Access on openpresent.938752.xyz (the server's own Access application)
          → Cloudflare Tunnel → cloudflared on Taurus → http://127.0.0.1:8788/mcp, the tunnel's port
```

This Mac's own use goes to `http://127.0.0.1:8787/mcp`, a port of its own.

**The service.** `npm run mcp:service` runs it as a launchd agent of the user's, in
`~/Library/LaunchAgents/org.openpresent.mcp-server.plist`: started when the user logs in, which
Taurus does by itself after a restart, and started again within half a minute if it ends any way
but when told to stop. It is the user's, not the system's, because the server needs the user's
sign-in file and Chrome.

- **It runs from a copy of its own,** `~/Library/Application Support/OpenPresent/mcp-server`,
  made from `main` on GitHub, and never from the folder the work is done in: there, a change half
  made, another branch checked out or packages installed would change or break the running server.
  macOS also keeps a service from reading `~/Documents`: a Node started by launchd was refused the
  repository there (`EPERM`). So `install` refuses `--lessons`, `--changes` or `--sign-in` in
  `~/Documents`, `~/Desktop` or `~/Downloads`. `update` makes the new copy beside the running one,
  installs its packages and Chrome, then stops the service, puts the copy in place and starts it,
  and puts the one before back if it does not start.
- **Its file** is written for this Mac by `install`, from the options given, and holds no secret:
  where the copy, the lessons, the sign-in file and the logs are, the ports, and how it is reached
  through Cloudflare. `install` refuses a public name, team, tag or port the server would refuse,
  rather than leave launchd starting it again every 30 seconds. One there already that `install`
  did not write is never written over or taken away. It runs the Node that ran `install`, by its
  full path: with nvm that path has the version in it, so after Node is upgraded, run `install`
  again (`status` says when that Node is gone).
- **Stopping.** launchd sends SIGTERM once and waits `ExitTimeOut` before it ends the server. That
  is worked out from the server's own limits: the call running and each waiting, every one with
  `--max-seconds` and, in Drive, a read and a save of `--drive-seconds`, then `--max-sending-seconds`,
  then half a minute for Chrome. The service keeps `--max-waiting` at 4 unless told otherwise, as one
  teacher asks one thing at a time and claude.ai gives up long before twenty calls would have had
  their turns: so at the other defaults it is 1260 seconds on Drive. Tried, it stopped in 6 seconds
  with five calls under way, every one of them answered.
- **Its logs** are in `~/Library/Logs/OpenPresent/`. `mcp-server.log` has what the server says and
  its faults, written by the server itself (`--log`), kept to 10 MiB with the one before beside it
  as `mcp-server.log.1`, so 20 MiB at most. Anyone who can reach a port can send as many requests
  as they like: those turned away at either port are logged ten a minute, and the rest counted
  (`... more requests were turned away in that minute ...`), so a flood of them never pushes the
  faults out of it. `mcp-server.launchd.log` has only what Node writes itself: a warning, or a
  fault past catching that ends the server, a few lines each time, and empty in ordinary use. As
  launchd starts it again 30 seconds at the soonest after it ends, a server that keeps ending adds
  a few lines every 30 seconds, some megabytes a day, until it is stopped or mended; `status` says
  when it keeps ending. Past 1 MiB that file is moved to `mcp-server.launchd.log.1`, in place of
  the one there, whenever the service is installed, started or updated. The change log,
  `~/Library/Application Support/OpenPresent/lesson-changes.log`, has no bound, as it is the record
  of every change: a line of a few kilobytes for each. To start it afresh, stop the service, move
  the file away, and start it. Everything the service writes only its user can read.

**Two ports.** The tunnel is pointed at a port of the server's own, `--tunnel-port` (8788 for the
service), and this Mac uses `--port` (8787). All that comes to the tunnel's port is taken to have
come through Cloudflare, whatever it carries. It must name the public name, `--public-host`:
Cloudflare sends a request on with the `Host` it was asked for, and the tunnel is not to change it.
It must come from no page of another site, and it must carry Access's token (below). The port for
this Mac takes only this Mac's names, and refuses anything that names the public name or carries
any header Cloudflare's edge adds (`Cf-Ray`, `Cf-Connecting-Ip` and the rest, `cf-` and
`cdn-loop`): a second check, that the tunnel is pointed at the right port. Each port holds up to
`--max-connections` of its own, so whoever holds all the tunnel's never keeps this Mac out. Both
share one engine and one queue of calls.

**Access's sign-in, checked by the server too.** With the tunnel up, anything that reaches
`openpresent.938752.xyz` reaches the server, unless Cloudflare Access stops it. Access does, when
the server's own Access application covers that name (step 7 below): a request without a sign-in
is answered 401 by Cloudflare and never sent on. The server checks that again. Access puts on each
request it lets through a token, `Cf-Access-Jwt-Assertion`, signed with the team's keys for that
one application; Cloudflare says to check it against the keys at
`https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`, and to turn on Access's managed OAuth
only for servers that do. Given `--access-team` and `--access-audience`, the server checks, for
every request at the tunnel's port, that the token is signed by one of those keys (RS256 alone), is
from the team, is for the application's audience tag, and is in its time, with half a minute for
the clocks. Without such a token a request is refused, to begin or to list the tools as much as to
call one; and while the team's keys cannot be had, every one is. The keys are fetched, never
written in, as Cloudflare changes them every six weeks: again after an hour, or for a key it does
not have, but not more than once in 30 seconds; used for a day at most if Cloudflare cannot be
reached. Given `--public-host` alone, the server is in set-up mode: at the tunnel's port it only
lists its tools (`initialize`, or `server/discover` as clients of the 2026-07-28 revision begin,
`ping`, `tools/list`) and calls none, which is what Cloudflare's
first sync of a new server asks before Access covers the name; what that gives is in this
repository, which is public. Each request listed so is logged (`... was only given the list of
tools ...`). Set-up mode is for steps 5 to 9 below and no longer. Each refusal is logged with why,
and with its `Cf-Ray`, which Cloudflare's own logs know it by; never the token, nor who it was.
What a request sent is written in the log quoted, so that no request can begin a line of its own.

**What the portal needs, and what only the first connection will show.** Cloudflare's portal
reaches a server whose address ends in `/mcp` over streamable HTTP alone. The server is stateless,
as the owner's other servers are: it gives no session, and answers a GET to `/mcp` with 405, which
is what the owner's guide says the portal needs. Its tools are listed with a name, a description,
what they take and their hints alone: the owner's guide found that Cloudflare's sync fails, and goes
on failing until the server is deleted and added again, for a server whose tools carry more, such
as a `title`, and the server's tools no longer have one. Not known until the first sync and the
first call:

- Whether the sync takes the shapes of four of the tools' fields, which use `prefixItems` and
  `x-names` for a pair such as a point, which the owner's other servers' tools do not. If the sync
  fails with "failed to get information", that is where to look.
- That the token comes with every request Access lets through to the server, for the MCP server's
  application, the sync's among them: Cloudflare's documents imply it but do not say so of the
  portal. If it does not, the sync in step 10 or every call through the portal is refused, with
  "carries no Access token" in the log. Do not take away `--access-team` and `--access-audience` to
  get past that: tell the main session.
- What `Origin` the portal's requests carry. None is expected, as the portal calls the server from
  Cloudflare and not from a page; one that is refused is logged with the site it names.

**Times and sizes through Cloudflare.** The server sends its answer whole once the call is done, so
the time it takes, the wait for its turn included, is all before anything comes back. Cloudflare
waits 125 seconds for an answer before it answers 524 itself, the portal's documents give a tool
call 60 seconds (as a summary of the page had it: not seen word for word), and claude.ai 240. A call through the portal is held to the shortest of these,
whatever `--max-seconds` says; tried here, calls took from a tenth of a second to a second and a
half. A call given up on that way is still finished by the server: a change it saves is in the
change log, and the same change sent again is refused as not that revision. claude.ai's documents
give a tool's result about 150,000 characters at most, and say nothing of pictures in it. At the
defaults (612 wide, density 1), `draw_pages` gave a busy page as about 58,000 characters of picture
and a plain one as about 10,000; the two pages of `all-objects` came to 88,320 in all, and at
density 2 to 192,392. So if pictures count against that limit, three busy pages at the defaults may
be too many, and only a first real `draw_pages` will say.

**What the owner does, once,** on Taurus, after this stage is merged into `main`. Steps 6 to 12
follow the owner's own guide for the Raspberry Pi; where Taurus differs, it says so. The name is
routed to a running server without Access in front only from step 5 to step 7, and then in set-up
mode alone, which calls nothing: do steps 5 to 7 at one sitting. In that time anyone who finds the
name can list the tools, and hold the tunnel's port's 50 connections; this Mac's own port keeps its
own. Cloudflare's menus are named here as the owner's guide has them; they may now read
**Access controls** where this says **Access → AI Controls** or **Access**, as in **Access controls →
MCP Portals** and **Access controls → Applications**.

A `401` is always Cloudflare's: the server itself never answers one, and answers `403` to a
request through Cloudflare that is not signed in. So from outside, a `403` means a request reached
the server with no Access in front of it.

1. Install cloudflared:
   ```bash
   brew install cloudflared
   ```
2. Make the copy the service runs from, and install the service for this Mac alone, with no
   tunnel's port yet:
   ```bash
   cd ~/Documents/AppDev/open-present
   npm run mcp:service -- update
   npm run mcp:service -- install --drive-folder <folder id>
   ```
   It says `Started: http://127.0.0.1:8787/mcp, ...`.
3. In Cloudflare Zero Trust, **Networks → Tunnels → Create a tunnel**, of the kind Cloudflared,
   named `taurus-apps-tunnel`. Choose **macOS**, and run the command it shows in the Terminal on
   Taurus: `sudo cloudflared service install <token>`. Unlike the Pi's, it runs as a launch daemon,
   started when Taurus starts, with its logs in `/Library/Logs/com.cloudflare.cloudflared.err.log`.
   The token is the tunnel's secret: it is not to be put anywhere else. That command writes it into
   `/Library/LaunchDaemons/com.cloudflare.cloudflared.plist`, which every account and program on
   Taurus can read (`ls -l` shows it). With the token, one could run this tunnel's connector
   elsewhere and be sent some of what comes for its names: signed in by Access already, so the
   owner's own calls, to read or to answer falsely, but never a way into the server. On Taurus,
   with the owner's account alone, what can read that file can read the source code and the
   sign-ins already; making it root's alone (`sudo chmod 600` on it) has not been tried here.
4. In the tunnel, **Published application routes → Add**: subdomain `openpresent`, domain
   `938752.xyz`, service `http://127.0.0.1:8788`, the tunnel's port (not `localhost`, which can be
   taken as `::1`, where nothing listens; not 8787, which refuses all that comes through
   Cloudflare). Leave **HTTP Host Header** empty: the server refuses a request whose Host was
   changed. Nothing listens at 8788 yet, so Cloudflare answers every request with an error of its
   own. Check, until it gives two addresses:
   ```bash
   dig @1.1.1.1 openpresent.938752.xyz +short
   ```
5. Install the service in set-up mode, with the tunnel's port: until step 9, through
   Cloudflare it lists its tools and calls none.
   ```bash
   npm run mcp:service -- install --drive-folder <folder id> --public-host openpresent.938752.xyz
   ```
   It warns that it is in set-up mode, as `status` does until step 9.
6. **Access → AI Controls → MCP servers → Add**: URL `https://openpresent.938752.xyz/mcp`,
   authentication **OAuth**, credentials **Automatic**, policy Allow → Emails → the owner's email
   alone. Never **None**. If saving with OAuth fails with "An error occurred while fetching the MCP
   server configuration", save it as None, do step 7, and then switch it to OAuth. It should show
   **Ready** with 7 tools.
7. **The step not to skip.** **Access → Applications** (or **Access controls → Applications**), open the new application for the server
   (type MCP): fill in subdomain `openpresent` and domain `938752.xyz`, set **Session Duration** to
   1 month, and save. This is what puts Access in front of the name. Note its **Application
   Audience (AUD) Tag**, and the team's name, the part before `.cloudflareaccess.com` in the team
   domain under **Settings**.
8. Check that the name now asks for the sign-in: this must answer `401` with `invalid_token`, which
   is Cloudflare's. A `403` is the server's own, and means the request reached it with no Access in
   front; that, or anything else, means the name is open: stop the server (`npm run mcp:service -- stop`)
   until it is right.
   ```bash
   curl -s -w '\n%{http_code}\n' -X POST https://openpresent.938752.xyz/mcp -H 'Content-Type: application/json' -d '{}'
   ```
9. Install the service again with the team and the tag, which ends set-up mode: from now on every
   request through Cloudflare needs Access's token.
   ```bash
   npm run mcp:service -- install --drive-folder <folder id> --public-host openpresent.938752.xyz --access-team <team> --access-audience <tag>
   ```
   It says `Through Cloudflare, for openpresent.938752.xyz at port 8788, it takes only what
   Cloudflare Access signed in, ...`, and no longer warns of set-up mode.
10. **AI Controls → MCP servers → ⋯ → Sync capabilities**: it must stay **Ready** with 7 tools.
11. **AI Controls → MCP server portals → Add** (or **Access controls → MCP Portals**): URL `https://openpresent-portal.938752.xyz/mcp`,
    attach the server, policy Allow → Emails → the owner's email alone; code mode off, no Gateway
    routing. Then in **Access → Applications** (or **Access controls → Applications**), the portal's application (type MCP Portal): Session
    Duration 1 month.
12. In claude.ai, **Settings → Connectors → Add custom connector**: URL
    `https://openpresent-portal.938752.xyz/mcp`, the defaults it finds, OAuth fields blank. Connect,
    sign in with the email code, and choose the server.
13. Check, in a new chat in claude.ai: list the lessons; describe one; draw a page of it; and
    create a lesson called `Connector Test.op` and change it. Then, on Taurus:
    ```bash
    npm run mcp:service -- status
    ```
    It is not to warn of set-up mode. Its log is to have no `was only given the list of tools` and
    no `was refused` since step 9.
    The change log has a line for each of the two changes. Put `Connector Test.op` in the trash in
    Drive afterwards: no tool deletes a lesson.
14. Check from outside, signed in to nothing: both must answer `401`, which only Cloudflare
    answers. The server itself answers such a request `403`, never `401`: a `403` here means the request reached it
    with no Access in front, and the name is open. Stop the server until it is right.
    ```bash
    curl -s -o /dev/null -w '%{http_code}\n' -X POST https://openpresent.938752.xyz/mcp -H 'Content-Type: application/json' -d '{}'
    curl -s -o /dev/null -w '%{http_code}\n' -X POST https://openpresent-portal.938752.xyz/mcp -H 'Content-Type: application/json' -d '{}'
    ```

What keeps the sign-in mandatory, in Cloudflare: the server's Access application on
`openpresent.938752.xyz` (step 7) with its one Allow policy, the server's authentication **OAuth**
(step 6), and the portal's own policy (step 11); and on Taurus, the server refusing every request
without Access's token (step 9). A server set to **None** answered from anywhere on the owner's
other servers, and an Access application of one's own on the same name blocks the one AI Controls
made: neither is to be done. Nor is any other route to port 8787 or 8788, or a Hostname route.
Step 14 is the check, and is worth making again after anything in Cloudflare is changed.

**Afterwards:**

- Stop it, and start it again (stopped, it starts again at the next login):
  ```bash
  npm run mcp:service -- stop
  ```
  ```bash
  npm run mcp:service -- start
  ```
- See how it is, and the end of its log:
  ```bash
  npm run mcp:service -- status
  ```
- Bring it up to `main`, once something is merged; then, if a tool was added, changed or renamed,
  **Sync capabilities** in AI Controls, and reconnect the connector in claude.ai:
  ```bash
  npm run mcp:service -- update
  ```
- Sign in to Google again, when every call says the sign-in was turned down. It needs a browser on
  Taurus, as Google sends the browser back to the server on this Mac; the service goes on with the
  new sign-in with no restart:
  ```bash
  cd ~/Documents/AppDev/open-present
  ```
  ```bash
  npm run mcp -- sign-in
  ```
- After a macOS update: nothing, as long as Taurus still logs in by itself; check with `status`.
  After Node is upgraded (with nvm, a new version is a new folder): install the service again,
  with the same options as in step 9, from a Terminal where `node -v` is the new one. `status`
  says when the Node it runs with is gone, and warns if it was installed again without the team
  and the tag.
- Take it away (the copy, the logs and the change log are left):
  ```bash
  npm run mcp:service -- uninstall
  ```

### Tests

- **Unit tests** cover the format's validator, saving and reopening, every command's do and undo,
  and the geometry for fitting, aligning, stacking and ink.
- **A test that fails once has failed.** No test is tried a second time, on GitHub or on a Mac
  (`retries: 0` in `playwright.config.ts`). A test waits for the thing it needs and not for a time:
  that the browser has stored the window's own lesson as the window shows it, that both of two
  saves have come. Some waits of a fixed time are left, and not all of them are harmless. Each
  that the tests' own check finds says, on the line above it, which kind it is and why
  (`// Fixed wait (kind): why.`), and that check fails on one it finds that does not
  (`tests/unit/waits.test.ts`). It reads the test files as the TypeScript compiler does and
  finds a call of Playwright's fixed wait or of a timer however it is laid out over lines, and each
  use of a named helper that waits. It does not find a wait made through an object's method, by a
  function handed about under another name, or by any other way of passing time; its head says
  exactly what it finds and what it does not, and what each kind can cost. Searching the tests
  for "Fixed wait" lists those it found. Most wait for nothing to happen, which has no moment of its own
  to wait for: a scroll, a write out of turn or a request that came later than the wait would be
  passed over. Some of those sit through a clock of the app's own in real time, as do the few
  that need the app to be past such a clock; other tests move the page's clock on instead
  (`page.clock`). Some guess how long a thing the test cannot see will take, as a
  request reaching the MCP server, which says nothing as one comes, or two windows hearing from
  each other which has the pen: on a very busy machine such a test can fail with nothing at
  fault, and a few of them could pass having tried less than they are for, which their lines
  say. The rest are the slowness of a stand-in that is slow on purpose, the pace of a finger, a
  clock the test itself moves, or time that the test is there to measure. That writes to one
  file never overlap is held without any clock by the random runs of saving
  (`tests/unit/ui/window-saving.test.ts`), which play the app's own saving against files that
  record every write. A test's time limit is raised only where the test does slow work, as much
  as that work takes: a test that starts the command line tool is given time for each start
  (`tests/render/helpers/tool.ts`). It says why where it is raised. What several test files need is in `tests/helpers/` and
  `tests/render/helpers/`, once.
- **Render tests** drive the built app in Chromium: with a mouse, and in `touch.spec.ts` with
  emulated finger touches. Chrome's Open and Save windows cannot be driven from a test, so they
  are replaced with stand-ins that pick a file in the browser's private file system. Reading and
  writing after that is the app's real code. The tests that measure the page area or scroll it
  run in each kind of Chrome the machine can be made to give, since Chrome keeps room for a
  scroll bar in three ways: with bars that lie over the page and take up no room, as on a Mac
  with a trackpad; with bars that take up room, as with a mouse plugged in; and with them
  hidden, which is no teacher's. A Mac runs all three: Chrome as Playwright starts it has its
  bars over the page, and the other two are started by a switch. GitHub's Linux runs two:
  Chrome as Playwright starts it has its bars hidden, bars that take up room are started by a
  switch, and bars over the page are not run, since no switch is known to give them there. All
  three scroll to a whole pixel. Only with bars hidden, in Chrome started with
  `--hide-scrollbars`, is the gutter that a portrait page keeps for its scroll bar kept and yet
  scrolled over, so that the page area's far end is a gutter short of what its sizes say, and
  the app finds that end by trying to scroll further. `playwright.config.ts` says which tests,
  which kind runs where, and how each is started.
- **Fixture tests** open every file in `tests/fixtures/` and check that it is still the lesson it
  was saved as. Then they open it in the app and check each page, in Prep and in Teach, against
  two things saved earlier: a picture, and a list of every object as drawn, with its place, size,
  colours and type. The list is compared exactly, and catches what is too fine for a picture.
- **Damage tests**, at the end of `fixtures.spec.ts`, check those two checks. Each opens a fixture
  with one thing wrong (every object is taken away in turn) and requires the comparison to fail.
  For the fixture of turned objects, `tests/fixtures/v2/turned.op`, an angle alone is changed too.
  A turned object's line in the list ends with how far it is turned. For the fixture of pictures,
  `tests/fixtures/v2/pictures.op`, a picture's file, size, place and angle are changed. A picture's
  line in the list names the file it shows and how big the picture in that file is. A group draws
  nothing, so for the fixture of groups, `tests/fixtures/v2/groups.op`, the damage tests are in
  `groups.spec.ts`: a group lost or changed in the saved file must change what a click selects.
  For the fixture of polygons, `tests/fixtures/v2/polygons.op`, a polygon's corners, angle, fill
  and outline are changed. A polygon's line in the list gives its corners, since a corner can move
  inside the box around the rest and leave the box as it was.
- **Settings tests**, in `settings.spec.ts`, open the Settings screen from the File menu, change
  each setting and see it take effect and be kept across a reload, work the screen by the keyboard
  alone, and export a settings file and import it, a good one, one taken in part and files refused.
  The rules are held by unit tests in `tests/unit/settings/`.
- **Settings in Google Drive tests**, in `drive-settings.spec.ts`, turn on keeping the settings in
  Drive in a browser whose requests to Google are answered by the tests' own Google, the one in
  `tests/helpers/fake-google.ts`, signing in by going to it and back, and see them put in a file at
  the top of My Drive, taken by a second Mac, given back a few seconds after a change, matched as a
  signed-in window is reloaded, said in every window, and turned off with the file left as it is;
  and the screen say what happened when the sign-in has run out, Drive cannot be reached, the file
  is in the trash, damaged or of a newer version, there are two, or the clock is off. The rules are
  held by unit tests in `tests/unit/settings/`, and the Drive requests by
  `tests/unit/addons/drive-link/settings-file.test.ts` against the same fake.
- **Storage kept tests**, in `storage-kept.spec.ts`, open the app in a browser that agrees to keep
  what the app keeps, one that agreed already and is not asked again, and ones that refuse, fail to
  answer or cannot be asked, which the app opens in all the same, and see the Settings screen say
  which it is. The browser is a stand-in, as the
  real one's answer depends on how the site has been used.
- **Text hold tests**, in `text-hold.spec.ts`, press, drag, tap and box-select a text box by its
  words and by the empty part of its box, with the mouse, in Prep and in Teach, and put three
  labels side by side with the Text tool. The rule itself is held by unit tests of `holdOf`. No
  test presses with a finger or a pen: the classroom panel sends what a mouse does.
- **Typing tests**, in `typing.spec.ts`, type in a text box key by key and press by press, and look at
  the words in the box and where the caret is: letters, Enter, the keys that delete, arrows with Shift,
  a click, a double-click, a third click and a drag, copy, cut and paste of plain and formatted words,
  a drop, faces and flags, a box that wraps, one that hugs its words, a turned one and one zoomed in,
  the whole box's formatting changed part-way, what leaving the box keeps, and the box's own Undo
  and Redo: what is one step, where the caret is put back, and that the lesson is left alone. A keyboard that composes
  its characters is stood in for by Chrome's own way in for one, as is the accent chosen for a held
  key, and a face from the Mac's picker by text put in whole. So they do not prove the Mac's part of
  any of those, from the key to the text arriving, nor dictation: those are tried by hand. The keys
  that go by words are the Mac's on a Mac and Linux's on Linux, and the one test of a key Chrome has on
  a Mac alone is skipped elsewhere. A click with Shift held is not tried: a test's click does not
  stretch a selection as a hand's does. One test holds a fault as it is, and says so. The rules of
  the draft that the box is followed by are held by unit tests, `tests/unit/model/text-draft.test.ts`,
  with seeded runs of random changes.
- **Polygon tests**, in `polygons.spec.ts`, draw polygons both ways with the mouse, and work on one
  as on a rectangle. They hold a polygon being drawn corner by corner to the rules a gesture
  keeps: what is shown is what is saved, `Esc` drops it, so does a change of tool, mode, page or
  of what is to be drawn, and Shift counts whenever it is pressed or let go. No test draws one
  with a finger: they use the mouse, which is what the classroom panel sends.
- **Picture tests**, in `pictures.spec.ts`, add pictures the three ways, and check what is stored:
  once however many times a picture is placed, made smaller when it is too big, refused when it
  is not a picture. A drop is a made-up one, since a test cannot drag a file in from Finder. It
  shows the app takes the file and places it, and not what the pointer looks like on the way over.
- **Cropping tests**, in `crop.spec.ts`, look at the colours on the page to see that a cropped picture
  shows the right part of its file, upright, flipped and turned, and that what shows does not move
  when it is cropped. They crop with the mouse, and once each with a made-up pen and a made-up finger,
  and go through everything that keeps a crop or drops one. How a crop is rounded, and that it does not
  drift, is held by `tests/unit/model/crop.test.ts`. They measure the page, and have no saved pictures.
- **New lesson tests**, in `new-lesson.spec.ts`, open the address with `?new` in real windows with
  the browser's own storage behind them, and close and reload them at each moment to see which
  lesson comes back. What begins the lesson is held by `tests/unit/ui/new-lesson.test.ts`.
- **New lesson in Drive tests**, in `drive-new.spec.ts`, open the address that Google Drive's New
  opens the app with, in a browser whose requests to Google are answered by the tests' own Google,
  and see one file made in the folder and the app open on it: with the last lesson left for the plain
  address, after a reload and after Back, with each thing that can go wrong at Drive, and with the
  tab closed, reloaded, or the add-on turned off while the file is being made. What is asked and said
  is held by `tests/unit/addons/drive-link/starting.test.ts` and `saving-new.test.ts` beside it.
- **The saved-file test** builds a lesson with the app's own tools, one of everything, saves it,
  and compares the text of the file with a copy kept from when what the app saves was last changed
  on purpose: in phase 3, when how a new text box and a shape are saved was settled. The head of
  `saved-file.spec.ts` lists each time and what changed. The app's code can be
  rearranged freely, but a lesson made the same way must be saved as the same file.

- **The exit test**, in `exit.spec.ts`, goes by the file where the test above goes by the step.
  One lesson of four pages that holds one of everything a lesson file can hold is made in the
  app, with the pointer and the keys, and by the tool, from steps. The list of what a file can
  hold is at the head of that file, with where each thing is in the lesson and whether the app
  and the tool can each make it. The two lessons must be the same file to the byte, and so
  must the library item each saved. Every object must be in the same box, and every page the
  same picture, while preparing and while teaching, and the first page again after its button
  is tapped. One page is landscape, with slanted edges on it, and the tool is told the size of
  the app's page area for every picture. And the file, opened and saved again by the app and
  by the tool, must come out the same bytes. A check at the end of the file does not compile
  when a kind of object is added to the format, or a field to an object, a page, a background,
  a tap or the lesson, until it is told of it, and fails if the lesson does not hold it.

  How far a drawn box may be from where the lesson puts it is said once, with why, by
  `drawnWithin` in `tests/render/helpers/seen.ts`: a sixty-fourth of a point for each side of
  an upright object, and for a turned one what its width and height can each be out by, taken
  together. The fixture tests and the tool's tests ask it too.

  Where the pointer decided a number, the steps are given the number the app saved: where a
  press landed, a stroke's points, how far a drag went. Each of those is first held, to a
  hundredth of a point, to where the test itself pressed and how far it dragged, so that the
  tool is not handed the app's mistake to agree with. A new text box's place and a drawn
  shape's box are also held to being on the hundredths of a point themselves.

  Both save the lesson under one name that is not the PDF's, and the tool is told no title, so
  the files are the same only if the tool titles a lesson as Save does. One locked object is
  moved with its lock on: with Ignore Locks in the app, and by a step that says locks are
  ignored. No step gives a value the app's controls would not.

  It does not hold: a page part-way through a sequenced reveal, which is not built; a label
  on a line, which the app does not offer; Chrome's own windows for a file and a
  folder, and a folder on the Mac's disk; the classroom panel; and the Epson pens. Pressure
  is given by telling Chrome that a pen pressed, not by a pen.

- **MCP server tests**, in `mcp.spec.ts`, start the server on a folder made for them and ask it
  through the MCP library's own client, as Claude does: each tool in ordinary use, what each
  refuses, paths, links and names that would reach outside the folder, a lesson changed in the
  folder between its read and its save, two requests at once, a Chrome killed, and one stopped so
  that it hangs, a fault, the limits, and requests from another site or host. One test starts it
  from the command line as Node runs it, connects, and stops it with the signal to end (SIGTERM), which the server takes as it takes Control-C; Control-C itself is not tried by a test. The folder of
  lessons itself, and the steps read from `Step`, have unit tests in `tests/unit/mcp/`. A link put
  in a lesson's place in the moment between the folder being listed and the file opened cannot be
  made to happen in a test: that the file is opened so as not to follow one is not tested.
  `mcp-drive.spec.ts` asks the server the same way with its lessons in Google Drive, and the unit
  tests hold the Drive store, the sign-in and the access tokens, all against a fake Google in
  `tests/helpers/fake-google.ts` that answers as Drive's API does for the calls the server makes,
  sees only what the app may under `drive.file`, and can be told to be busy, fail, hang, stop part
  way, lose an answer or the upload address, send a download elsewhere, leave fields out of an
  answer or list versions in either order. Its client secret and tokens say what they are, and the
  tests check that no log, change log, reply, refusal or printed line holds one. What every store holds to is one set of tests,
  `tests/unit/mcp/store-contract.ts`, run on both kinds. Nothing in the tests reaches the real
  Google, so what the fake was written from, and the checks listed under
  [The lessons in Google Drive](#the-lessons-in-google-drive), are what has to be tried by hand.
  `tests/unit/mcp/server.test.ts` asks the server as Cloudflare would send a request down the
  tunnel, with an engine that does nothing: what it lists, the Host and page it takes, a token
  signed, forged, missing or for another application, each port refusing what is the other's, each
  holding its connections apart, a forged line in what is logged, and a flood of refusals;
  `refusal-log.test.ts` how many refusals a minute are logged; `access.test.ts` checks the token against keys
  made in the test and served by a fetch of its own, as they change and when they cannot be had; and
  `service.test.ts` writes the service's agent and makes its copy in a home folder of its own, with a
  launchd, git and npm of its own, so that no test touches the user's launchd. Nothing in the tests
  reaches Cloudflare or claude.ai: the steps in
  [As a service, reached from claude.ai](#as-a-service-reached-from-claudeai) are the checks.
- **Clipboard tests**, in `clipboard.spec.ts`, copy and paste with the keys: within a page, to
  another page, and between two windows with different lessons. A browser run for a test keeps a
  clipboard of its own, so they do not touch what you have copied on the Mac. It also means they
  do not prove the Mac's own clipboard carries a clip from one Chrome window to another.
- **Library tests**. The unit tests cover what an item is made of and read as
  (`tests/unit/model/library.test.ts`) and the folder (`tests/unit/storage/library.test.ts`), with
  a folder in memory standing in for the one on disk. `library.spec.ts` drives the panel in the
  app. Chrome's window for choosing a folder cannot be driven from a test, so a stand-in chooses a
  folder in the browser's private file system, as for Open and Save. Listing, reading, writing and
  deleting in it are the app's real code on real files. A folder there is always allowed, so what
  Chrome says about a folder, and what the teacher answers when asked, are stood in for as well.
  So these things are not tested, and were not tried by hand either: Chrome's own folder window
  and its question, and that Chrome asks again after a restart and stops asking when told to
  allow it every time; a folder on the Mac's disk, where two names that differ only in capitals
  are one file, which is why the rule for a name that is taken is tested by itself; a folder kept
  in iCloud or on a network drive; and a file changing in Finder while the app reads it. The
  folder in memory can be told to keep names as a Mac's disk does, and to refuse a name, so the
  rules for those are tested, but against that stand-in and not a real disk. Which names Chrome
  refuses in a folder on disk is not known: in its private file system it refuses none that were
  tried. A drag from the panel is made with the mouse and with one emulated finger, and not with
  a pen or on the classroom panel. A reading of a file can be held in these tests, to see what
  the panel shows meanwhile and that a look which finishes late changes nothing. One item file, kept from
  when the library was built, is read by a unit test, as a fixture is: `tests/library/`.
- **Revealer tests**, in `revealer.spec.ts`, turn the revealer on and off, pull its cover with the
  mouse and with one emulated finger, and reload the window to see that on or off was remembered.
  They take the pen, the highlighter, the eraser, a dragged object and a shape drawn in class on
  past the cover's edge with the mouse, and look at where each stopped.
  No test puts two fingers on the cover. The one about scrolling over it turns the mouse's wheel,
  which is how the classroom panel sends two fingers, and says so in its name.
- **Panel tests**, in `panels.spec.ts`, hide and show each side panel by its button and both by
  their key, measure the page area each time, and reload the window to see what was remembered.
- **Zoom tests**, in `zoom.spec.ts`, zoom the page by the control, by the keys and by a pinch,
  scroll it and move it with Space held, and then drag, resize, turn and crop objects, pull one
  into line, draw a stroke and a shape, start a text box and rub out ink, at one size bigger than fitted and one smaller, scrolled, looking at
  where each was left in the saved lesson. They resize the window and hide the panels under a zoomed page, hold Space through a change of mode, a
  lift of the key and a window that loses the keyboard, and see that the control is over no part of the page. They drag an object off the page as far as it goes, work
  on it there, and see that Teach shows and takes a press on nothing beyond the page's edge. The
  sums of zooming are held by unit tests, `tests/unit/view/zoom.test.ts`, and how far off its page
  an object may be by those of the model. No test can pinch a trackpad. Chrome gives a pinch to a
  page as the wheel turned with Control held, and that is what the tests send, so they prove what
  the app does with it and that it stops the browser acting on it, and not that Chrome on a Mac
  sends a pinch that way. Nor do they scroll with two fingers: they turn the wheel. Neither was
  tried with real fingers when this was built: both want trying on a trackpad, and on the
  classroom panel.
- **Alignment line tests**, in `alignment-lines.spec.ts`, drag objects near to lining up with
  another object and with the page, and look at where they are shown, the lines drawn and where
  they are left: one object, several, a turned one and a copy, with Command held and without.
- **Epson pen tests**, in `epson-pens.spec.ts`, put a stand-in where Chrome's reader of USB devices
  is, and feed it reports as the projector sends them. From the report on it is the app's own
  code, so they prove that a pen draws where it is put, taps buttons and menus, keeps its own
  colour, and that the button on its side rubs out, undoes, swaps tools, changes the colour while
  teaching, does what it is set to on the Settings screen, and drops a stroke it is
  pressed in the middle of and leaves the tool as it is. They leave a pen silent in the middle of a
  stroke, and take the window from the front, and see the stroke kept. They also unplug the
  stand-in and plug it in after the window has
  opened, refuse it the displays, turn the add-on on and off from the File menu and count what it
  is still listening for, and move the
  real mouse while a pen is at the screen. Where a pen lands at a zoom and in fullscreen is a
  unit test, `place.test.ts`, against numbers read from Chrome on a Mac, as the stand-in's window
  has no bars and no zoom. They do not prove anything about a real projector: that
  its reports are as written down in [`probes/EPSON-PEN.md`](probes/EPSON-PEN.md), that the picture lines up with the display, or
  how steady a hand is against a wall. Those were tried by hand, and want trying again after any
  change here.
- **Print tests**, in `print.spec.ts`, print by the File menu and by `⌘P` with a stand-in where
  the browser's Print window would be, which stops the page and cannot be driven. They look at the
  sheets as a printer is shown them (Playwright's print media), and have Chromium write the PDF
  it would save, read back with pdf.js: how many pages, each one's size, its words and its
  pictures. A sheet is compared with the same page in Teach drawn at paper's size, in the same
  run, so no reference picture is kept for them, and the lines a text box is broken into in the
  PDF are compared with those on screen. They print as prepared and as it stands, from Prep and
  from Teach; a lesson of sixty pages of several sizes; one that is read-only, one that has lost a
  picture's file, and one over a PDF of many pages; twice running; and stopped part way. They
  check that the lesson is stored before the Print window is asked for, that nothing is marked
  edited, and that nothing is left in the document afterwards. They do not prove anything about
  the Mac's Print window or a real printer, which are tried by hand. What is printed of a lesson
  is a unit test, `tests/unit/model/print.test.ts`.
- **Redraw tests**, in `redraw.spec.ts`, watch a page full of ink while one thing is done to it,
  and list what the page drawer touched. It must be only what changed: a new stroke, not every
  stroke. That is what keeps a full page as quick to write on as an empty one.
- **The speed measurement**, in `speed.spec.ts`, has the command line tool build lessons with 100,
  500 and 2,000 strokes to a page, and reports how long the browser is busy for each thing a
  teacher does on them: a pen stroke, a tap, a page turn. Its times are reported and never fail a
  run, because the machines differ. An ordinary run measures the smallest lesson only, so the file
  stays working. `npm run speed` measures them all, at this machine's speed and four times slower,
  and leaves its table and the three lessons in `test-results/speed/`.

### The render tests on Linux

GitHub runs the tests once for a change, when it reaches `main`, and publishes the app only if they
pass. They do not also run on a pull request; to try a branch before it is merged, run the
**Test and deploy** workflow on it by hand, which publishes nothing from a branch.

GitHub runs the render tests on Linux, where the fonts are other fonts: a word is another width,
a line wraps in another place, and a scrollbar leaves the page at another scale. A test that
passes on the Mac has failed there five times. So run them on Linux here before pushing:

```bash
npm run test:linux
```

```bash
npm run test:linux -- polygons -g "does nothing else"
```

It needs Docker or OrbStack, and takes about four minutes for the whole suite on this Mac. It
runs them in the image Playwright publishes for the version of it this project uses, on a copy of
the working tree: [`tests/in-linux.sh`](tests/in-linux.sh) says how. The image is fetched the first
time, and is about two and a half gigabytes. It is not GitHub's machine. On a Mac with Apple's chip
the container is arm64 where GitHub is x86-64, and the picture of the page of pictures (`v2
pictures`, page 1) comes out a few hundred pixels different: four tests fail on that, in
`fixtures.spec.ts` and `cli.spec.ts`, and did before any of this was written. Any other failure is
a real one.

A test presses a text box by its words, which is where one takes a press, and how far words reach
is the fonts' to say. So a test takes the place from the box's hold as it is drawn (`wordsOf` in
`tests/render/helpers/page.ts`), or from a point that is safe whatever the fonts: a little way into
words set to the left, or well clear of them. It does not press a fixed point that is on the words
in one system's fonts and beside them in another's.

A fixture is written once and never rewritten: it is the proof that a file saved by an old version
still opens. To add fixtures after a format change, see the top of
[`tests/unit/format/fixtures.test.ts`](tests/unit/format/fixtures.test.ts).

### Reference pictures

The saved pictures and lists are in `tests/render/fixtures.spec.ts-snapshots/`. There is one set
for each operating system, because text is drawn with the system's own fonts. After a change that
is meant to alter how pages look:

1. Make them for your own system, and look at what changed before keeping it:

   ```bash
   npm run pictures
   ```

2. Make the ones for Linux, which the checks on GitHub compare against, by running the workflow
   by hand with "new pictures" ticked, on the branch with your change:

   ```bash
   gh workflow run deploy.yml --ref <branch> -f new_pictures=true
   ```

3. Download that run's `render-test-output` into a folder of its own, look at the pictures, and
   copy the `*-linux.png` and `*-linux.txt` files from its
   `tests/render/fixtures.spec.ts-snapshots/` into the same folder here:

   ```bash
   gh run download <run-id> -n render-test-output -D /tmp/new-pictures
   ```

A run whose render tests fail uploads the same `render-test-output`, with a picture of what it
saw beside each one it expected.

The comparison is tight on purpose: a handful of pixels. If these tests fail with no change to the
code, the system's fonts have changed. Check the lists first. If only text sizes moved, make new
pictures and lists.

The copy that the saved-file test compares against is in
`tests/render/saved-file.spec.ts-snapshots/`, and is not remade by any of this. Changing it means
the app now writes a different file, which is a change to the format.

## Deploy

Every push to `main` runs the type check and all the tests, then publishes `dist/` to GitHub
Pages. If anything fails, nothing is published.

Work is done on a branch, which a push does not check or publish. To run the same checks on a
branch, start them by hand. Nothing is published from a branch:

```bash
gh workflow run deploy.yml --ref <branch>
```

The live app changes only when a branch is merged into `main`.

## Not built yet

Being built now, a stage at a time: objects that appear one after another.

Not built in the library: folders inside the folder, searching, and putting the items in an order
of your own: they are in order of their names. An item is not changed in place: it is saved again
under its name, or its file is opened as a lesson. The panel does not rename or remove a file it
cannot read as an item. Nothing ships with the app.

Not built: two Epson pens writing at the same time. They take turns.

Not built: dragging one corner of a finished polygon to reshape it. A polygon is resized whole, by
the box around it.

Being built, a stage at a time: the MCP server. It works on a folder on this Mac or in Google
Drive, and runs as a service. Reaching it from claude.ai through Cloudflare's sign-in is built and
tried as far as can be without Cloudflare: the owner's steps are under
[As a service, reached from claude.ai](#as-a-service-reached-from-claudeai).

Not planned yet: Google Drive storage for everyone (the Google Drive add-on is one school's), an installable offline app, importing
`.flipchart` files, export to standalone HTML, and browsers other than Chrome.

## Licence

Not chosen yet.
