# AppFrame

The skeleton of every page: fixed bars at the top and bottom, and one main element that fills the rest.

Provide `topBar`, `ribbon`, `statusBar` and the main element as the only child. `aside` holds secondary windows in a column that scrolls by itself, `asideWidth` wide.

- The frame is exactly as tall as the window and never scrolls. Do not give the page a scroll of its own.
- The aside is for details of what is selected. If it is for choosing, use `NavFrame`.
- Make the main element a `Window` or anything else that scrolls inside.
- It already includes `Backdrop`; do not add another.
