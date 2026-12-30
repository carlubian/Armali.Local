# Calendar

A month of days, each with three marks that can be switched on and off, and a daily note.

Provide `days` and `onDayChange`, and place it in a `flush` window: it takes the full height. It shows one month, with buttons for the previous and next ones and for going back to today. Pass `month` and `onMonthChange` only if something outside has to move it.

**Marks.** Rest, remote work and away from home, in that order of priority: the last active one colours the day, so a day that is both rest and away takes the colour of away. The other active marks stay lit in their own colour. Switch them on the day itself or in its context menu.

**Defaults.** Saturdays and Sundays are rest days. `defaults` changes that, for example to add public holidays: it takes a day and returns the ids of its marks.

**Data.** `days` holds only what was changed by hand, by day: `{ "2027-01-09": { rest: false, away: true, note: "Train at 8:15" } }`. A mark that is absent follows the default; `false` switches a default off. `onDayChange(day, change)` brings only what changed, to merge into that day. `activeMarks(day, days[day])` gives the result with the defaults applied, for counts and reports.

**Note.** The context menu, Enter or a double click open it, and so does the icon that days with a note show. It is plain text and is saved once, on closing, whichever way it is closed.

**Language.** `locale` sets the names of days and months. Texts and marks come in English and Spanish; for others, pass `marks`. The week starts on Monday, or on Sunday with `weekStart={0}`.

**Keyboard.** Arrows move by day and week, Home and End within the week, Page Up and Page Down by month. Tab goes into the marks of the day and Shift+F10 opens its menu.

In narrow spaces the marks become small icons and tapping a day opens its menu. It has no events with times, no ranges and no week view.
