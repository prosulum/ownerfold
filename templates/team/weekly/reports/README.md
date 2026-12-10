# Standard reports

The reports this team produces, what goes in each, and how to build them. {{Owner}} can ask for any of them at any time: "show me the weekly numbers as a page". Paths here start at the folder this file is in, `team/reports/`.

## How to build any report

1. Every figure comes from a file in this workspace. Name the file next to any figure the owner might question. Where there is no figure, show `no data`.
2. Write one HTML file that needs nothing else to display: styles inside the file, with fonts, scripts and images all inside it too. Save it as `output/YYYY-MM-DD-<report-name>.html`, using the report names below in lower case with hyphens. Save the same report as plain Markdown beside it, with the same name and a Markdown ending.
3. If the tool you are running in can show a report as a page of its own, ask the owner whether they want it there too, and build it when they say yes. The saved file stays the record.
4. The first screen shows the status and what needs attention. Detail comes after. Keep the look plain: white background, dark text, one accent color, green for on goal, red for off goal, grey for no data, and tables that fit a phone screen.
5. Add a log line with the report name and where it is saved, and tell the owner which file to open (the HTML one).

## Weekly brief

For the owner. The weekly meeting builds it every week. One page.
Reads `../numbers.md`, `../priorities.md`, `../todos.md`, `../issues.md`, `../for-owner.md`, `../log.md` and this week's notes in `../meetings/`.

1. The week in a few sentences: what moved, what is off, what happens next.
2. At a glance: numbers on goal (for example 7 of 9), priorities on track, to-dos done, open problems.
3. Decisions for you: each row in `../for-owner.md` with no answer yet, with its options and the recommendation.
4. Numbers: this week against goal for every number, misses first.
5. Priorities: one line each with the owner, the status and the next step.
6. Decided this week: each decision and who has the next step.
7. Next week: the to-dos due, by role.
8. Other pages: one closing line that names the other reports on this page, so the owner knows what they can ask for.

## Weekly numbers

For the owner and every role, on request. Reads `../numbers.md`.

A grid: one row per number, one column per week, newest first. Each cell is green when it met the goal (at least or at most, as the goal says), red when it missed, grey for `no data`. Show the owner and the goal beside each number, and a small trend line when the tool can draw one.

## Priorities board

For the owner and every role, on request. Reads `../priorities.md` and `../log.md`.

One card per quarterly priority: what done looks like, the owner, the status, the due date, the last three log lines about it. Cards that are off track come first. A bar at the top shows how many are in each status.

## Quarterly review

For the owner. Quarterly planning builds it.
Reads `../priorities.md`, `../numbers.md`, `../issues.md` and the quarter's notes in `../meetings/`.

1. Priorities: how many finished out of how many, and one line on each.
2. Numbers: the trend over the quarter for each, with the goal.
3. In the way: problems opened, solved and still open in the quarter. Solved ones are in `../archive/`.
4. What the team learned, in a few lines.
5. Next quarter: the approved priorities and their owners.

## Role chart

For the owner, on request.

Read `../roles/README.md` and each role file. Draw a simple chart: the owner at the top, the Chief of Staff below, the leads below that. Each box shows the role, who holds it, and what it does.
