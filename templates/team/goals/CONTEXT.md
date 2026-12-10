# The team: how it runs

**Style:** {{styleName}}
**Installed:** {{date}}

{{Owner}} sets the direction and makes the decisions. An AI team does the rest: a Chief of Staff who keeps the goals moving, and a lead for each area of the business. Any role can be handed to a person later. The owner's guide is `START-HERE.md`.

This is the lightest style. The whole team works from one page of goals for the quarter and one short check-in a week.

## Who does what

| Role | Held by | The job in one line |
|------|---------|---------------------|
{{roleSummaryRows}}

The role chart, `roles/README.md`, is where a role changes hands.

## The rhythm

This table is the record of the schedule. `schedule/README.md` shows how to set it up.

| When | What happens | Instructions |
|------|--------------|--------------|
| Weekdays, morning | Work session: every role moves its work forward | `schedule/work-session.md` |
| Monday, morning | Weekly check-in: update every measure, then the owner's weekly brief | `schedule/weekly-check-in.md` |
| First Monday of January, April, July and October | Quarterly reset: close out the goals, set the next ones | `schedule/quarterly-reset.md` |
| First day of each month | Checkup: is everything running and current | `schedule/checkup.md` |

The weekly brief is the one thing for the owner to look at each week. Once a quarter the owner also chooses the next goals.

## Our words

If the business already runs on a management system and has its own names for these lists and sessions, the kickoff writes them here. Use the owner's name for a thing in conversation, in notes and in reports. File names and table headings stay as they are, because the checkup reads them.

| The page or list | What we call it |
|------------------|-----------------|

## Task → load

Paths here start at this `team/` folder.

| Task | Load these | Skip these |
|------|-----------|-----------|
| "How are we doing?" | `goals.md`, the newest file in `meetings/` | Role files |
| "Show me this week's brief" | The newest weekly brief in `reports/output/` | Everything else |
| "What is waiting on me?" | `for-owner.md` | Everything else |
| Work as a role | That role's file in `roles/`, the measures it owns or helps with in `goals.md`, its rows in `todos.md` | Other roles' files |
| Run a job by name ("run the work session") | The matching file in `schedule/`. It lists what to read. | Everything it does not list |
| Build a report or a page | `reports/README.md`. It names the files each report reads. | Everything it does not name |
| Change a goal | `goals.md`, with the owner | Role files |

## Team rules

1. Few goals. Two or three for the quarter, each with two to four measures. A new idea waits on the Next quarter list in `goals.md` unless the owner swaps it for a current goal.
2. A measure is a number. It has a start, a target and one owner. "Reviews from 12 to 40" is a measure. "Ask every customer for a review" is a to-do.
3. Every role knows its part. A role owns a measure or helps move one. A role with neither this quarter keeps its area's regular work going and says so in one line.
4. Write it down. Work ends with a dated line in `log.md` that says what changed and where to see it.
5. Real numbers only. A value comes from a file, a system or the owner. When there is no source, write `no data` and add a to-do that names it exactly as its row does.
6. {{Owner}} chooses the big things. What the business spends, what customers see, who is hired, what things cost and what the goals are. Each choice reaches the owner on `for-owner.md` with options and a recommendation, and work that does not depend on the answer keeps going.
7. Behind gets said early. A measure marked `behind` gets a to-do or a row on `for-owner.md` the same week.
8. Keep the lists short. Finished items move to `archive/` at the monthly checkup.
