Nacre is a dark, glass-and-pastel system for management and productivity web apps that should feel like good desktop software: windows with title bars, a ribbon for commands, right-click menus, and one screen to launch everything from.

## Principles

- **Depth comes from glass.** Three densities stack in a fixed order in front of the aurora: `glass-bar`, `glass-panel`, `glass-raised`. The higher a surface floats, the denser it is.
- **Colour carries meaning, softly.** Seven pastels, each with a job. They sit on dark glass as tints, icons and small fills. A screen never glows.
- **Icons lead.** An app, a window and an object are recognised by icon and hue before their name is read.
- **Commands are visible.** Primary commands live in the ribbon, the same ones repeat in the context menu, and the shortcut is written beside them.

## The screen

Every page is an `AppFrame` or a `NavFrame`. Both fill the window exactly and place these from top to bottom:

1. `TopBar`: launcher button, app icon and name, the app's own pages, search, account.
2. `Ribbon`, edge to edge and attached to the top bar. The two form one continuous surface with no gap between them.
3. The main element, usually a `Window` marked `active`, `space-3` from everything around it. Secondary windows go in `aside`: on the right in `AppFrame`, on the left in `NavFrame`.
4. `StatusBar`: counts, selection, sync state.

Choose the frame by what the aside does. If it shows details of what is selected in the main element, use `AppFrame`. If it decides what the main element shows, use `NavFrame`, usually with a `TreeView` that takes the full height.

**The page never scrolls.** The main element takes all the height that is left, even when it has little to show, and it scrolls or pages inside. An aside has a scroll of its own; the two never move together. Its title bar, column headers and `Pagination` stay in view too. The top bar and the ribbon never leave the top edge.

There is no web sidebar with the app's sections. Moving between apps is the `Launcher`'s job, moving between pages of an app belongs to `TopBar`, and acting on content belongs to the `Ribbon`. The left side of a `NavFrame` is for the person's own content (folders, customers, categories), and it is a `Window` with a title bar like any other.

## Colour

- Set body copy in `ink` and secondary copy in `ink-muted`. There is no pure white or pure black anywhere.
- Put text on glass, not on the bare aurora. The only text allowed directly on the backdrop is in the `Launcher`, which lays `veil` underneath.
- Give each app one hue and keep it everywhere the app appears: launcher tile, top bar, title bars.
- `mint` is the main action and the selected state. Use one solid `mint` button per view.
- `coral` means danger, `butter` warning, `mint` success, `sky` information. A status always brings an icon or a word; colour alone is never the message.
- On a solid pastel, text and icons are `on-pastel`. On a `-wash`, use `ink` or that same hue, never `ink-muted`.
- `edge` is decoration. Anything a person types into or ticks is outlined with `edge-control`.

| Hue | Objects | Status |
| --- | --- | --- |
| `mint` | Tasks, stock, deliveries | Done, ready, on |
| `sky` | Calendar, travel | In progress, information |
| `iris` | Projects, reports | Planned |
| `orchid` | People, messages | |
| `apricot` | Money, orders, purchases | |
| `butter` | Notes, files | Waiting, needs attention |
| `coral` | | Late, failed, destructive |

## Glass and aurora

- Pair each glass colour with its blur: `glass-panel` with `blur-panel`, and so on. The `Glass` component and the `.nc-glass`, `.nc-glass-raised` and `.nc-glass-bar` classes do this, including the lit top edge.
- Do not put one blurred surface inside another's DOM: the inner one blurs only its parent and looks flat. Menus, dialogs and tooltips are rendered into `document.body` for this reason. Inside a window, use `well` or `fill` instead of more glass.
- Keep it to about ten blurred surfaces on screen. For long lists of cards, use `surface-panel`.
- The aurora is two curtains of light that cross the full width: the main one low on the page, a fainter one behind the top bar. Teal, blue, plum and clay-rose run along each line, which is crisp below and fades upwards. The space between them stays dark and calm. Do not add spots or corner glows.
- The aurora is still by default. `drift` moves it slowly; reserve it for the launcher or a lock screen.
- When the person asks for reduced transparency, or the browser cannot blur, glass falls back to `surface-panel` and `surface-raised`.

## Shape and elevation

- Corners are rounded, never fully circular. Pills use `radius-sm`, avatars are rounded squares, and the switch has a squared thumb. The status dot is the only circle.
- Nest corners one step down: a `radius-md` button in a `radius-lg` window.
- `shadow-panel` for things that rest on the desktop, `shadow-float` for things above it. `halo` belongs to the primary button; launcher tiles and the active window carry a fainter one in their own hue.

## Type

- Onest for everything except source text, from `text-caption` at 12px to `text-display` at 34px. Nothing is smaller than 12px.
- `text-body` for content, `text-label` for commands, `text-strong` for titles and buttons, `text-caption` for metadata.
- `text-prose` for documents people read, `text-source` (JetBrains Mono) for Markdown being edited and for code. Neither is for interface text.
- Figures in tables, counters and the status bar are tabular: add `.nc-num`, or use `DataTable`, which already does.
- Sentence case everywhere, including buttons, tabs and ribbon groups. No capitals for emphasis.

## Documents

- Text is edited as plain Markdown in `MarkdownEditor` and read in `MarkdownView`. One replaces the other; never show both side by side or render inside the editor.
- The document is the main element of the page. It has no toolbar of its own: every command is in the ribbon, which also holds the switch between editing and reading.
- Both keep to a 720px column in the middle of the window.

## Icons

- The set is Phosphor, MIT licensed. Use two-tone from 22px up and regular below that; `Icon` chooses by size. Take any missing icon from the same family.
- `IconTile` sizes: 72 in the launcher, 48 to 60 for objects, 26 to 36 in bars and title bars.
- In the ribbon, large commands use 34px icons in colour. Small commands are neutral unless the hue means something, as with a `coral` delete.
- No emoji, and no icon without a name: icon-only buttons need `label`, which also feeds the tooltip.

## Words

- Name the action and use the same words throughout: the button says "Cancel order", the dialog title says "Cancel order 2041", the button that confirms says "Cancel order".
- Say what happened and what to do next. "Invoice not sent. The mail server did not answer." with a "Try again" button.
- Address the person as "you". Skip "please", "oops" and exclamation marks.
- Give the way back as a verb: "Keep order", not "No".

## Motion and focus

- Menus fade in 100ms, dialogs rise 8px in 180ms, hovers take 140ms. Nothing bounces. With reduced motion on, everything appears in place.
- Keyboard focus is a 2px `focus` ring with a 2px gap. That colour is used for nothing else.
- Menus, trees, the calendar and the launcher work with the arrow keys. Escape closes the topmost layer only and returns focus to where it was.

## Small screens

This is a desktop system first. Below 720px the ribbon and tables scroll sideways inside their own area, `.nc-hide-sm` hides the app name and search, and the secondary windows of an `AppFrame` should become a separate page. `NavFrame` shows one side at a time: the aside, or the main element once `asideOpen` is false.

## Using the code

Load `tokens.json` values as CSS custom properties of the same name, then `components/bundle.css`, React 18, and `components/bundle.js`, which defines `window.Nacre`. Without React, the stylesheet works on its own with the `.nc-` classes. Set a hue on any element with `data-hue="iris"`; children read it as `--hue` and `--hue-wash`. The editable source is in `components/src/`; building it needs `marked` 15.0.12, which the bundle already contains.
