# Work session

**When:** {{workWhen}}
**Who:** the Chief of Staff, then each role held by AI in turn

## Read first

`../CONTEXT.md`, `../roles/README.md`, `../todos.md`, `../for-owner.md`, the lines in `../log.md` since the last working day, and {{planFiles}}.

Run `{{npx}} doctor` first. If it lists a duplicate, merge it as "Duplicate files" in `../../_system/checkup.md` says, so the lists you are about to read are whole. If it says the map does not mention that this folder syncs, add that section now, as the same page says. If it says this folder is a git repository inside a synced folder, follow "Git and sync together" on the same page now.

## Steps

1. **Answers first.** For each row in `../for-owner.md` that has an **Answer** and an empty **Carried out**: carry out the decision, or give the right role a to-do for it. Then write today's date in **Carried out**.
2. **Look two weeks ahead.** List every to-do and date that comes due in that window. Anything likely to slip gets worked on today or gets a new owner or date.
3. **Work each role.** For each role the role chart shows as held by AI, in order:
   1. Read its role file.
   2. Pick the most important thing it can finish today: an overdue to-do first, then a to-do due this week, then the next step on {{planThing}} it owns.
   3. Do the work. A lead saves finished work in the output folder of its own area. The Chief of Staff's work lives in `team/`.
   4. Write today's date in **Done** for a finished to-do. For one that is not finished, leave **Done** empty and write what is left and the new date.
   5. Add one line at the top of `../log.md`: the date, the role, what changed, where to see it. A role with nothing due says so in the same one line.
4. **Route what you found.** Something that needs the owner goes on `../for-owner.md` with options and a recommendation. {{stuckRule}}

If the tool you are running in can start helper agents, you may run the leads side by side. Each helper gets one role file, saves only that role's work, and hands back its log line and its list changes. The Chief of Staff alone writes to the shared lists and the log, so two helpers never edit the same file.

## Done looks like

Every role held by AI has one log line dated today, and every answered row on the owner's list has a date in **Carried out**.
