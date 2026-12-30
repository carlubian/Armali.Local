# NavFrame

An `AppFrame` with the aside on the left and the main element on the right, for apps where people pick on the left and work on the right.

It takes the same props. The aside fills the height: its last window takes whatever is left and scrolls inside, separately from the main element. Put a `TreeView` or a list there, in a `flush` window.

- `asideWidth` is 300 by default; 240 to 360 works for most trees.
- `asideOpen` hides it to give the main element the full width. Offer that as a toggle in the View group of the ribbon.
- `asideLabel` names the area for screen readers.
- Below 720px it shows one side at a time. Start with the aside open and set `asideOpen` to false when the person picks something.
- Do not use it for the pages of the app: those belong in `TopBar`.

`AppFrame` accepts `asideSide` and `asideFill` too, if you need another combination.
