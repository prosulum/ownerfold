# The team: how it runs

**Style:** {{styleName}}
**Installed:** {{date}}

{{Owner}} sets the direction and makes the decisions. An AI team does the rest: a Chief of Staff who runs the week, and a lead for each area of the business. Any role can be handed to a person later. The owner's guide is `START-HERE.md`.

## Who does what

| Role | Held by | The job in one line |
|------|---------|---------------------|
{{roleSummaryRows}}

The role chart, `roles/README.md`, is where a role changes hands.

## The rhythm

This table is the record of the schedule. `schedule/README.md` shows how to set it up.

| When | What happens | Instructions |
|------|--------------|--------------|
| Weekdays, morning | Work session: every role moves its to-dos and priorities forward | `schedule/work-session.md` |
| Monday, morning | Weekly meeting, then the owner's weekly brief | `schedule/weekly-meeting.md` |
| First Monday of January, April, July and October | Quarterly planning: close the quarter, set the next priorities | `schedule/quarterly-planning.md` |
| First day of each month | Checkup: is everything running and current | `schedule/checkup.md` |

## Our words

If the business already runs on a management system and has its own names for these lists and sessions, the kickoff writes them here. Use the owner's name for a thing in conversation, in notes and in reports. File names and table headings stay as they are, because the checkup reads them.

| The page or list | What we call it |
|------------------|-----------------|

## Task → load

Paths here start at this `team/` folder.

| Task | Load these | Skip these |
|------|-----------|-----------|
| "How are we doing?" | `numbers.md`, `priorities.md`, the newest file in `meetings/` | Role files |
| "Show me this week's brief" | The newest weekly brief in `reports/output/` | Everything else |
| "What is waiting on me?" | `for-owner.md` | Everything else |
| Work as a role | That role's file in `roles/`, its rows in `todos.md` and `priorities.md` | Other roles' files |
| Run a job by name ("run the work session") | The matching file in `schedule/`. It lists what to read. | Everything it does not list |
| Build a report or a page | `reports/README.md`. It names the files each report reads. | Everything it does not name |
| Change the plan or direction | `plan.md`, with the owner | Role files |
| A problem nobody owns yet | Add a row to `issues.md` (the In the way list) | |

## Team rules

1. One owner per item. Every priority, number, to-do and problem on the In the way list names one role.
2. Write it down. Work ends with a dated line in `log.md` that says what changed and where to see it.
3. Real numbers only. A number comes from a file, a system or the owner. When there is no source, write `no data` and add a to-do that names it exactly as its row does.
4. {{Owner}} chooses the big things. What the business spends, what customers see, who is hired, what things cost and where the plan goes. Each choice reaches the owner on `for-owner.md` with options and a recommendation, and work that does not depend on the answer keeps going.
5. Stuck for a week gets a row. A to-do or priority that has not moved in seven days goes on `issues.md`.
6. Keep the lists short. Finished items move to `archive/` at the monthly checkup.
