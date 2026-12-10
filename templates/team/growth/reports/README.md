# Standard reports

The reports this team produces, what goes in each, and how to build them. {{Owner}} can ask for any of them at any time: "show me the plan on one page". Paths here start at the folder this file is in, `team/reports/`.

## How to build any report

1. Every figure comes from a file in this workspace. Name the file next to any figure the owner might question. Where there is no figure, show `no data`.
2. Write one HTML file that needs nothing else to display: styles inside the file, with fonts, scripts and images all inside it too. Save it as `output/YYYY-MM-DD-<report-name>.html`, using the report names below in lower case with hyphens. Save the same report as plain Markdown beside it, with the same name and a Markdown ending.
3. If the tool you are running in can show a report as a page of its own, ask the owner whether they want it there too, and build it when they say yes. The saved file stays the record.
4. The first screen shows the status and what needs attention. Detail comes after. Keep the look plain: white background, dark text, one accent color, green for on goal, red for off goal, grey for no data, and tables that fit a phone screen.
5. Add a log line with the report name and where it is saved, and tell the owner which file to open (the HTML one).

## Weekly brief

For the owner. The weekly meeting builds it every week. One page.
Reads `../plan.md`, `../numbers.md`, `../priorities.md`, `../money.md`, `../todos.md`, `../issues.md`, `../for-owner.md`, `../log.md` and this week's notes in `../meetings/`.

1. The week in a few sentences: what moved, what is off, what happens next.
2. The quarter's aim: its number this week, the target, and how much of the quarter has passed.
3. At a glance: numbers on goal (for example 7 of 9), priorities on track, to-dos done, open problems, cash at this week's end.
4. Decisions for you: each row in `../for-owner.md` with no answer yet, with its options and the recommendation.
5. Numbers: this week against goal for every number, misses first. The aim's number is shown against its pace line.
6. Priorities: one line each with the owner, the status and the next step.
7. Decided this week: each decision and who has the next step.
8. Next week: the to-dos due, by role.
9. Other pages: one closing line that names the other reports on this page, so the owner knows what they can ask for.

## The plan as a page

For the owner and every role. Quarterly planning builds it, and it is there on request. Reads `../plan.md`.

`../plan.md` laid out as one page, one block per section. This quarter's aim sits at the top with its number and a progress bar.

## Weekly numbers

For the owner and every role, on request. Reads `../numbers.md`.

A grid: one row per number, one column per week, newest first. Each cell is green when it met the goal (at least or at most, as the goal says), red when it missed, grey for `no data`. The aim's number is green when it is on or ahead of the even line from its start to its target. Show the owner and the goal beside each number.

## Money view

For the owner. The monthly review builds it, and it is there on request. Reads `../money.md` and `../plan.md`.

"The next twelve weeks" from `../money.md` as a simple chart: cash at each week end, with a line at the least the owner wants in the bank. Below it, the newest "Where we stand" row and the year's targets.

## Monthly review

For the owner. The monthly review builds it.
Reads this month's notes in `../meetings/`, `../plan.md`, `../numbers.md`, `../money.md` and `../priorities.md`.

1. The quarter's aim: its number and whether the target is in reach.
2. The month's numbers against goal, with the trend.
3. Money: the month against the year's targets.
4. Priorities: the status of each, and what is left against the weeks left.
5. One lesson from each area.
6. The changes for next month, with owners.

## Quarterly review

For the owner. Quarterly planning builds it.
Reads `../plan.md`, `../priorities.md`, `../numbers.md`, `../money.md`, `../issues.md` and the quarter's notes in `../meetings/`.

1. The aim: did its number reach the target?
2. Priorities: how many finished out of how many, and one line on each.
3. Numbers and money: the trend over the quarter for each.
4. In the way: problems opened, solved and still open in the quarter. Solved ones are in `../archive/`.
5. What the team learned, in a few lines.
6. Next quarter: the approved aim, its number and the priorities.

## Role chart

For the owner, on request.

Read `../roles/README.md` and each role file. Draw a simple chart: the owner at the top, the Chief of Staff below, the leads below that. Each box shows the role, who holds it, and what it does.
