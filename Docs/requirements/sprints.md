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

## Sprint tab (planning)
- Shown only with sprints on. Backlog on the left, one open sprint on the right: the one chosen in the switcher, else the active one, else the newest planned.
- Move a task with Add / Remove or by dragging; the file stays in its status folder.
- Estimates are edited in place. A capacity bar compares the sum with `Capacity` and warns when over.
- New sprint, Edit sprint (name, goal, dates, capacity) and Start sprint (planned only, not while another is active). A new sprint becomes the one in scope.
- The new task form has an optional Sprint, preset to the sprint in scope.
- Backlog search and the shared filters apply to both sides; they never hide that the sprint has tasks.

## Complete sprint
- Offered for the active sprint on the strip (emphasised when overdue) and on the Sprint tab.
- The dialog shows done and unfinished counts and points, a Backlog / Next sprint choice per unfinished task with Apply to all, Reset status for carried tasks, and warnings (claimed tasks, a sprint to be created).
- Nothing changes before the confirm button. If the board changed since the plan was shown, nothing is changed and a new plan appears.
- Success offers Plan next sprint, which opens the Sprint tab on the sprint the carried tasks went to.

User guide: `packages/web/docs/sprints.md`.
