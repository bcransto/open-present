# A kept library item

`Reveal with a picture.op` is a library item as OpenPresent saved one on 12 December 2026, when
the library was built. It holds a button and the answer it shows, which starts hidden, and a
picture grouped with a triangle. It was made with the command line tool, by `saveToLibrary`.

Like a fixture, it is written once and never rewritten. `tests/unit/model/library.test.ts` reads
it, to prove that an item saved then is still an item, and still places what it held.

It is kept here and not in `tests/fixtures/`, because it is no page of a lesson to compare with a
saved picture: what matters about it is that it is read as an item and what it places.
