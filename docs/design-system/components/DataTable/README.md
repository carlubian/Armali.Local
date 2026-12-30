# DataTable

Rows of records with selection, sorting and a row context menu.

Provide `columns`, `rows` with an `id`, and a `label`. Sorting and selection are controlled: you hold `sort` and `selected`. The first column is the name, numbers go to the right with `align: "end"`, and `menu` returns the items for a row. Click selects one row, Ctrl-click adds. Place it in a `flush` window: it takes the height available, scrolls inside, and keeps its headers in view.

It renders every row: past a few hundred, add `Pagination` to the window footer and pass the page as `resetKey`, so each page starts at the top.
