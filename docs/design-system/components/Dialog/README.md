# Dialog

A modal window for one decision or a short form. It can be dragged by its title bar.

Provide `open`, `onClose`, `title` and a `footer` with the way out first and the action last. Focus moves inside, stays there and returns on close; Escape closes it.

Name the action in the title and in the button. For anything longer than about six fields, use a `Window`. `closeLabel` translates the close button. `contained` keeps it inside its parent and is only for documentation.
