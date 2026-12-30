# Window

A glass panel with a title bar; the container for every block of content on the desktop.

Provide `title`, usually `icon` and `hue`, and the content. Pass `onClose` or `onExpand` only when they do something: a control that does nothing breaks the desktop feel. Mark the one the person is working in as `active`.

- `flush` removes the padding, for tables and lists.
- The content scrolls between the title bar and the `footer`, which stay in place. `compactFooter` suits pagination.
- `actions` adds small icon buttons to the title bar. Two at most; put the rest in a menu.
- Do not nest windows. Inside one, separate content with space, `edge` lines or `well`.
