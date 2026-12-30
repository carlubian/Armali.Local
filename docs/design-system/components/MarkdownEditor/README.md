# MarkdownEditor

Edits Markdown as plain text: the symbols stay visible and nothing is rendered. It has no controls; they go in the ribbon.

Provide `value`, `onChange`, `label` and the `editor` that `useMarkdownEditor()` returns. Place it in a `flush` window as the main element: it takes the full height and scrolls by itself.

**Ribbon.** `markdownGroups(editor, { reading, onReading })` returns the groups, ready to spread in a tab next to yours. `markdownTableTab(editor)` returns a contextual tab while the caret is in a table, and null otherwise. For a command of your own, call `editor.run`: `run("bold")`, `run("heading", 2)`, `run("list", "task")`, `run("newTable", 3)`. `editor.state` says what the caret is in, plus `line` and `column`.

**Editing and reading.** Keep the editor mounted with `hidden` while `MarkdownView` shows. That preserves the undo history and the caret, and passing the same `editor` to both opens them at about the same place. Give the editor a `key` per document so that undo never crosses from one to another.

**Keyboard.** Ctrl+B, Ctrl+I and Ctrl+K for bold, italic and link. Enter continues a list or quote and, on an empty item, leaves it. Tab indents a list item or moves to the next cell of a table; anywhere else it leaves the editor. Undo is the browser's own and covers the ribbon commands too.

It does not save, upload images or check links: that is up to the app. The caret marks the focus; there is no ring around the text.
