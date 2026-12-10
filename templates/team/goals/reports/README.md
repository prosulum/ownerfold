# Standard reports

The reports this team produces, what goes in each, and how to build them. {{Owner}} can ask for any of them at any time: "show me the goals as a page". Paths here start at the folder this file is in, `team/reports/`.

## How to build any report

1. Every figure comes from a file in this workspace. Name the file next to any figure the owner might question. Where there is no figure, show `no data`.
2. Write one HTML file that needs nothing else to display: styles inside the file, with fonts, scripts and images all inside it too. Save it as `output/YYYY-MM-DD-<report-name>.html`, using the report names below in lower case with hyphens. Save the same report as plain Markdown beside it, with the same name and a Markdown ending.
3. If the tool you are running in can show a report as a page of its own, ask the owner whether they want it there too, and build it when they say yes. The saved file stays the record.
4. The first screen shows the status and what needs attention. Detail comes after. Keep the look plain: white background, dark text, one accent color, green for ahead or on pace, red for behind, grey for no data, and tables that fit a phone screen.
5. Add a log line with the report name and where it is saved, and tell the owner which file to open (the HTML one).

## Weekly brief

For the owner. The weekly check-in builds it every week. One page.
Reads `../goals.md`, `../todos.md`, `../for-owner.md`, `../log.md` and this week's notes in `../meetings/`.

1. The week in a few sentences: what moved, what is behind, what happens next.
2. One tile per goal: its name, the progress of each measure as a percent (see "How to read this page" in `../goals.md`), and any measure that is behind.
3. Decisions for you: each row in `../for-owner.md` with no answer yet, with its options and the recommendation.
4. The measures that moved most this week, up or down, with the reason.
5. This week's work, by role, with the measure each piece moves.
6. Other pages: one closing line that names the other reports on this page, so the owner knows what they can ask for.

## Goals board

For the owner and every role, on request. Reads `../goals.md`.

One block per goal. Inside it, one row per measure: owner, a bar from start to target with the current value marked, the outlook, and the date it was last updated. A measure that is behind is shown in red. A line across each bar marks how much of the quarter has passed.

## Quarter results

For the owner. The quarterly reset builds it.
Reads `../goals.md` and the quarter's notes in `../meetings/`.

1. Each goal with its measures: start, target, where it ended, and whether it was reached, partly reached or missed.
2. What was learned: two lines per goal.
3. What carries over, what changed and what was dropped.
4. Next quarter's goals and measures, with owners.

## Role chart

For the owner, on request.

Read `../roles/README.md` and each role file. Draw a simple chart: the owner at the top, the Chief of Staff below, the leads below that. Each box shows the role, who holds it, and what it does.
