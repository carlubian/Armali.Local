# Ribbon

The main command surface: tabs of labelled groups holding large and small commands.

It runs edge to edge, attached to the bottom of `TopBar`; pass it as the `ribbon` of `AppFrame`. Never float it or give it side margins.

Provide `tabs`. A group item is a large command by default, `kind: "stack"` for up to three small ones, or `kind: "custom"` with `render`. Any command can take `menu`, `pressed`, `disabled` and `shortcut`.

- One or two large commands per group, the ones used every day.
- Order groups by how often they are used, left to right.
- Disable commands that need a selection; do not hide them.
- `contextual: true` adds a tinted tab that exists only while its object is selected. Do not jump to it automatically.
- Double-click a tab, or use the arrow at the end, to collapse it. On narrow screens it scrolls sideways.
