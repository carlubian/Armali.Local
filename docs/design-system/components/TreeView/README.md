# TreeView

Navigates a hierarchy: branches open and close, leaves are selected.

Provide `label`, `items`, `selected` and `onSelect`. A node with `items` is a branch, even when the list is empty; one without is a leaf. It fills its container and scrolls by itself, so place it in a `flush` window in the aside of a `NavFrame`.

- `icon` and `hue` are optional per node. `iconOpen` replaces the icon while a branch is open. The chevron is always there on branches, with or without an icon.
- `meta` is a short figure at the end, such as a count.
- Nodes at the same level should all have icons or none.

**Menus.** Set `menu` on a node, as an array or a function of the node, to give it its own. `menu` on the tree covers the nodes that do not set one; `menu: null` leaves a node without. Right-clicking does not select or open the node. As with every context menu, its actions also need a visible place, normally the ribbon.

**What is open.** Leave it to the tree with `defaultExpanded`, or control it with `expanded` and `onExpandedChange`, for example to add "Collapse all" or load children on demand. A new `selected` opens the branches that lead to it. When a closed branch hides the selection, its chevron turns `mint`.

**Keyboard.** Up and Down move, Right opens or goes in, Left closes or goes out, Enter opens or selects, letters jump, `*` opens all the siblings, Shift+F10 opens the menu.

It draws every visible row: with more than about a thousand open at once, load by branch. It has no drag and drop, renaming in place or multiple selection.
