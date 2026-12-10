# Checkup

**When:** the first day of each month, and any time something looks off
**Who:** the Chief of Staff

The checkup keeps the workspace and the team healthy: files where they should be, lists current, the schedule really running. Fix what you can. Bring the owner a recommendation for the rest.

## Steps

1. **Run the workspace checkup.** Follow `../../_system/checkup.md` from top to bottom. It runs `{{npx}} doctor`, puts back anything missing, and checks the map. This checkup includes that one, so the workspace needs only this timer.
2. **Check the team.**
   - A scheduled job that left no record on a day it should have run. Check the schedule in your AI tool and run the job now.
   - A job in your AI tool's scheduler whose time or prompt differs from the rhythm table in `../CONTEXT.md`, or a row in that table with no job behind it. The scheduler is what really runs, so correct the table to match it, unless the owner wants the time changed.
   - Two files that disagree about the same fact. Find the true one, correct the other, note it in the log.
   - A role with nothing to do, or one carrying far more than the others.
   - A rule in `../CONTEXT.md` that the team is not following.
3. **Tidy.** Move these into `../archive/`, word for word, in one file per month named `YYYY-MM.md` with one heading for each kind: finished to-dos, solved rows from the in-the-way list, owner rows that are carried out, and log lines older than 60 days.
4. **Report.** Add a log line listing what was fixed. Anything that would change how the team works goes on `../for-owner.md` as a recommendation with options.

## Done looks like

`{{npx}} doctor` prints no `FIX` lines, every `LOOK` line has been dealt with or brought to the owner, the lists hold only live items, and the log says what changed. A `NOTE` line is information, or one small addition to make when it says "Tell your AI".
