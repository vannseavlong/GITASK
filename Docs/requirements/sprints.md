# Sprints on the board

File format and rules: [../architecture/sprints.md](../architecture/sprints.md). Teams without a `sprint` block see none of this.

## Switcher
- In the filter bar: Active sprint, each sprint (newest first), Backlog, All.
- Nothing chosen means the active sprint when there is one, else All. A sprint that no longer exists means All.
- It scopes Overview, Board, List and Timeline together with the other filters, and is remembered per viewer, never committed.
- Backlog means tasks with no sprint that are not in a done status.
- With no sprint file yet it reads "No sprint yet".

## Strip
- Shown while one sprint is in scope: name, goal, dates, days left, done/total tasks and points.
- Progress counts the whole sprint, whatever else is filtered. A closed sprint shows none (unfinished tasks left it); its numbers are in the sprint file's Summary.
- Points are hidden when estimates are off or no task in the sprint has one.
- An active sprint past its end says "ended N days ago" in the warning colour. A closed sprint is marked read only.

## Badges
Cards, list rows and the task detail show the sprint id and the estimate.
