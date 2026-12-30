# ContextMenu

A right-click menu with nested submenus, quick actions, checks and shortcuts.

Wrap any area and pass `items`, as an array or a function that returns one. Every action must also exist somewhere visible, normally the ribbon.

- `type: "quick"` puts up to four icon actions in a row at the top.
- `items` inside an item opens a submenu. Two levels is comfortable, three is the limit.
- `checked` gives a check item; add `radio: true` for one-of-many.
- Put the destructive action last, after a separator, with `danger: true`.

Arrows move, Right and Left enter and leave submenus, letters jump, Escape goes back one level. Menus flip at the window edge. For a menu under a button, use the `menu` prop of `Button` or `IconButton`; `Menu` is the bare version for custom triggers.
