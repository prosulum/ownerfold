# The team: how it runs

**Style:** {{styleName}}
**Installed:** {{date}}

{{Owner}} sets the direction and makes the decisions. An AI team does the rest: a Chief of Staff who runs the rhythm, and a lead for each area of the business. Any role can be handed to a person later. The owner's guide is `START-HERE.md`.

This style is built for a business with several teams. On top of the weekly meeting it adds a short daily check-in, a monthly review, a money page and one aim for each quarter.

## Who does what

| Role | Held by | The job in one line |
|------|---------|---------------------|
{{roleSummaryRows}}

The role chart, `roles/README.md`, is where a role changes hands.

## The rhythm

This table is the record of the schedule. `schedule/README.md` shows how to set it up.

| When | What happens | Instructions |
|------|--------------|--------------|
| Weekdays, morning | Daily check-in: what is stuck, and who clears it today | `schedule/daily-check-in.md` |
| Weekdays, after the check-in | Work session: every role moves its to-dos and priorities forward | `schedule/work-session.md` |
| Monday, morning | Weekly meeting, then the owner's weekly brief | `schedule/weekly-meeting.md` |
| First Monday of each month | Monthly review: what the month taught us and what changes | `schedule/monthly-review.md` |
| First Monday of January, April, July and October, in place of that month's review | Quarterly planning: close the quarter, set the next aim and priorities | `schedule/quarterly-planning.md` |
| First day of each month | Checkup: is everything running and current | `schedule/checkup.md` |

## One aim, one list, one page of numbers

The quarter has one aim, written in `plan.md` with the one number that proves it. `priorities.md` holds three to five priorities that deliver the aim. `numbers.md` holds the weekly numbers, the aim's number among them. Every lead owns at least one priority or one number, so each area can see its part in the quarter.

## Our words

If the business already runs on a management system and has its own names for these lists and sessions, the kickoff writes them here. Use the owner's name for a thing in conversation, in notes and in reports. File names and table headings stay as they are, because the checkup reads them.

| The page or list | What we call it |
|------------------|-----------------|

## Task → load

Paths here start at this `team/` folder.

| Task | Load these | Skip these |
|------|-----------|-----------|
| "How are we doing?" | `plan.md` (this quarter's aim), `numbers.md`, `priorities.md`, the newest file in `meetings/` | Role files |
| "Show me this week's brief" | The newest weekly brief in `reports/output/` | Everything else |
| "What is waiting on me?" | `for-owner.md` | Everything else |
| "How is the money?" | `money.md` | Role files |
| Work as a role | That role's file in `roles/`, its rows in `todos.md`, `priorities.md` and `numbers.md` | Other roles' files |
| Run a job by name ("run the work session") | The matching file in `schedule/`. It lists what to read. | Everything it does not list |
| Build a report or a page | `reports/README.md`. It names the files each report reads. | Everything it does not name |
| Change the plan or direction | `plan.md`, with the owner | Role files |
| A problem nobody owns yet | Add a row to `issues.md` (the In the way list) | |

## Team rules

1. One owner per item. Every priority, number, to-do and problem on the In the way list names one role.
2. Write it down. Work ends with a dated line in `log.md` that says what changed and where to see it.
3. Real numbers only. A number comes from a file, a system or the owner. When there is no source, write `no data` and add a to-do that names it exactly as its row does. A forecast is marked as a forecast.
4. {{Owner}} chooses the big things. What the business spends, what customers see, who is hired, what things cost and where the plan goes. Each choice reaches the owner on `for-owner.md` with options and a recommendation, and work that does not depend on the answer keeps going.
5. Stuck gets said early. Stuck for two days, it is named at the daily check-in. Stuck for a week, it gets a row in `issues.md`.
6. Everything serves the quarter's aim. A new priority that does not help the aim needs a reason in its Note column.
7. Keep the lists short. Finished items move to `archive/` at the monthly checkup.
