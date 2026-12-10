# The schedule

The team's recurring work. Each row is one job. The prompt is the same every time: it points at a file in this folder, and that file holds the instructions. The kickoff in `kickoff.md` comes first: run it once, with the owner in the conversation, before any of these start.

| Job | When | Prompt |
|-----|------|--------|
| Work session | Weekdays, 8:00 AM | `Read team/schedule/work-session.md and do what it says.` |
| Weekly check-in | Monday, 9:00 AM | `Read team/schedule/weekly-check-in.md and do what it says.` |
| Quarterly reset | First Monday of January, April, July and October, 10:00 AM | `Read team/schedule/quarterly-reset.md and do what it says.` |
| Checkup | First day of each month, 7:00 AM | `Read team/schedule/checkup.md and do what it says.` |

When two jobs land on the same morning they run in the order of this table. For a lighter week, run the work session three days instead of five. The weekly check-in is the one job to keep.

## How to set it up

The kickoff leads straight into these steps. If the owner stopped before them, `../../_system/setup.md` offers them again. The owner can also ask for the schedule in their own words at any time.

1. Show the owner the table above and ask one question: "Are these times right for you?" Use their local time and change what they want changed.
2. Write the agreed times into the rhythm table in `../CONTEXT.md`. That table is the record of the schedule. Under it, add one line that says which computer the timer runs on, or that jobs run when asked.
3. If the tool you are running in has its own scheduler, look at what is already scheduled for this workspace. Update a job that is already there, create the ones that are missing, and remove a job whose prompt names a file that is no longer there, and remove a separate job for `_system/checkup.md`, because the team checkup includes it. Each job works in this workspace folder with the prompt exactly as written. Set the jobs up on one computer only, the one that is on the most, so the work is done once. If the tool has no scheduler, tell the owner in one sentence that the team works whenever they name a job ("run the work session", "run the weekly check-in") or paste its prompt.
4. Run the work session once now, with the owner watching, so they see what a session produces.
5. Add a line at the top of `../log.md`: the jobs, their times, and the computer the timer runs on, or that they run when asked.
6. In `../../_system/setup.md`, write `done` next to Team schedule.

When the owner asks to change a time later, update the timer and the table in `../CONTEXT.md` together.

Most tools run a scheduled job only while the computer is on and the app is open. Find out how yours works, and choose times when it will be running.
