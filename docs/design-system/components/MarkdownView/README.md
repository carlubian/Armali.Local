# MarkdownView

Shows Markdown rendered and read-only.

Provide `value`, and `editor` if it takes turns with a `MarkdownEditor`. It covers GitHub-style Markdown: headings, lists, tasks, tables, quotes, code, links and images. Task boxes are not clickable.

- HTML inside the text is shown as text, not run, and links that are not web, mail or phone are dropped. It is safe for text written by others.
- Links open in a new tab, except `#` links, which scroll to their heading.
- Images load from wherever they point. Use `resolveUrl(url, kind)` to map your own attachments, or return an empty string to block one.
- Code is not coloured by language.
