# The schedule

The team's recurring work. Each row is one job. The prompt is the same every time: it points at a file in this folder, and that file holds the instructions. The kickoff in `kickoff.md` comes first: run it once, with the owner in the conversation, before any of these start.

| Job | When | Prompt |
|-----|------|--------|
| Daily check-in, then the work session | Weekdays, 8:00 AM | `Read team/schedule/daily-check-in.md and do what it says, then read team/schedule/work-session.md and do what it says.` |
| Weekly meeting | Monday, 9:30 AM | `Read team/schedule/weekly-meeting.md and do what it says.` |
| Monthly review | First Monday of each month, 11:00 AM | `Read team/schedule/monthly-review.md and do what it says.` |
| Quarterly planning | First Monday of January, April, July and October, 1:00 PM | `Read team/schedule/quarterly-planning.md and do what it says.` |
| Checkup | First day of each month, 7:00 AM | `Read team/schedule/checkup.md and do what it says.` |

When two jobs land on the same morning they run in the order of this table. In a month that opens a quarter, quarterly planning covers the month as well, so skip the monthly review. Once the team has more to-dos than one session a day can finish, add a second work session in the afternoon with the work session's prompt.

## How to set it up

The kickoff leads straight into these steps. If the owner stopped before them, `../../_system/setup.md` offers them again. The owner can also ask for the schedule in their own words at any time.

1. Show the owner the table above and ask one question: "Are these times right for you?" Use their local time and change what they want changed.
2. Write the agreed times into the rhythm table in `../CONTEXT.md`. That table is the record of the schedule. Under it, add one line that says which computer the timer runs on, or that jobs run when asked.
3. If the tool you are running in has its own scheduler, look at what is already scheduled for this workspace. Update a job that is already there, create the ones that are missing, and remove a job whose prompt names a file that is no longer there, and remove a separate job for `_system/checkup.md`, because the team checkup includes it. Each job works in this workspace folder with the prompt exactly as written. Set the jobs up on one computer only, the one that is on the most, so the work is done once. If the tool has no scheduler, tell the owner in one sentence that the team works whenever they name a job ("run the work session", "run the weekly meeting") or paste its prompt.
4. Run the daily check-in and the work session once now, with the owner watching, so they see what a session produces.
5. Add a line at the top of `../log.md`: the jobs, their times, and the computer the timer runs on, or that they run when asked.
6. In `../../_system/setup.md`, write `done` next to Team schedule.

When the owner asks to change a time later, update the timer and the table in `../CONTEXT.md` together.

Most tools run a scheduled job only while the computer is on and the app is open. Find out how yours works, and choose times when it will be running.
