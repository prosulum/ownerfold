# Workspace checkup

**When:** once a month, and any time your AI seems to be reading the wrong files
**How to start it:** ask your AI for a checkup, or let the timer run it

The checkup keeps this workspace healthy so every AI session starts from a true map. Fix what you can. Bring the owner a short recommendation for the rest.

## Steps

1. **Run the doctor.** In this folder run `{{npx}} doctor`. Read every line it prints.
2. **Fix the mechanical things.** Run `{{npx}} doctor --fix`. It puts back missing folders and files as fresh copies and leaves every file that already exists as it is. Then fix each remaining `FIX` line yourself and run the doctor again until none are left. Each `LOOK` line needs a decision: deal with it now, or bring it to the owner with a recommendation. A `NOTE` line is information, or one small addition to make when it says "Tell your AI".
3. **Look for what a script cannot see.**
   - Two files that disagree about the same fact. Find the true one and correct the other.
   - A department or product folder that the task table in `CONTEXT.md` or the map in `AGENTS.md` does not mention. Add its row. The same goes for a team folder that `CONTEXT.md` does not name: add a row that sends anything about the team to the team's own CONTEXT.md.
   - A project that is finished but still listed as active in `PROJECT-REGISTRY.md`. Update its status.
   - An `AGENTS.md` that has grown past 200 lines. Move detail into the folder it belongs to and leave a one-line pointer.
   - A map that does not mention the checkup. Add a row to the task table in `AGENTS.md`: check that this workspace is healthy, with `_system/checkup.md` as the file to read.
   - A map with no Setup paragraph. Add this paragraph to `AGENTS.md`, right after "How to work": "**Setup:** when the owner is in the conversation, open `_system/setup.md` before you end your first reply and do what it says. It names the one setup step to offer next, or tells you to say nothing. Skip this in a scheduled job."
   - Blank rows in the team's CONTEXT.md. Fill them as the roles step of the team's kickoff page says.
   - Duplicate files. See "Duplicate files" below.
4. **Fill three blanks.** When the owner is in the conversation, find the three `[TBD]` placeholders that would help most if filled and ask for them, one question at a time. In a scheduled run, skip this step.
5. **Report.** Tell the owner in a few plain sentences what you fixed and what you recommend.

## Duplicate files

When two devices save the same file before a sync app has caught up, the app keeps both. The second copy gets a longer name: "conflicted copy" (Dropbox), the name of a computer (OneDrive), a single digit such as "plan 2" (iCloud Drive) or "plan (1)", or "sync-conflict" (Syncthing). Either copy can hold the newer work, so read both.

When the checkup prints "Possible duplicate", the name alone could not settle it. Open both files. Merge them when one is a copy of the other. Leave both when they are separate documents, such as two invoices.

Compare the two versions, keep every line that appears in only one of them, keep the plain file name, and remove the extra copy once nothing in it is missing from the kept file. In a table, keep every row from both, and when each copy added a different column keep both columns. Tell the owner in one sentence what you combined. When both copies changed the same line and you cannot tell which is right, show the owner the two lines and ask.

When the checkup says the scan stopped early, one folder holds more files than it reads in one pass. Look through the largest folders yourself for the copy names above, and tell the owner in one sentence what you found. In a synced folder, also look in them for a hidden folder named .git, and move that repository out as "Git and sync together" below says. The line comes back for as long as a folder stays that large.

## When this folder syncs

If Dropbox, iCloud Drive, OneDrive, Google Drive or another sync app carries this folder and the map does not say so, add a `##` heading named "This folder syncs" to `AGENTS.md`, after "How to work", with these three habits:

- Code lives outside this folder. Put a code repository in a folder the sync app does not carry, such as a code folder in your home folder, push it to a place online where code is kept, such as GitHub, and write where it is in that project's `CONTEXT.md`.
- One device writes at a time. Read a file again right before you change it, so a change from the other computer is never written over. Run scheduled jobs on one computer only.
- Before you work on a file, look beside it for a second copy. Its name gains "conflicted copy", "sync-conflict", a computer's name, or a single digit such as "plan 2" or "plan (1)". Merge it first, as "Duplicate files" above says.

## When this folder is in git

If this folder is a git repository and the map does not say so, add a `##` heading named "This folder is in git" to `AGENTS.md`, after "How to work", with these three habits:

- When the repository has a remote, start each session with `git pull`.
- End each piece of work with a commit of the files you changed in this folder, with a message that says what changed, then `git push` when there is a remote.
- If a pull or a push reports a conflict, keep every line from both versions, finish the merge, and tell the owner in one sentence what you combined. Ask only when both versions changed the same line.

## Git and sync together

A git repository inside a synced folder gets damaged over time, because the sync app and git both write the same hidden files. So the workspace lives in one of them, and the sync app is the one to keep.

Find the hidden folder named .git. When it sits in this workspace, move it out to a folder the sync app does not carry, such as a code folder in your home folder. The files stay where they are and the history is kept. To use the history later, run git from this folder with `--git-dir` set to the new place. Under "This folder syncs" in `AGENTS.md`, write where it went, in place of any line there that sent you to this page. Tell the owner in one sentence what you did.

When it sits in a folder above this workspace, or when .git here is a small file that names a repository somewhere else, the history belongs to a bigger project. Tell the owner in one sentence that the project keeps its git history inside a synced folder, and move it only when they say yes. When they say to leave it, write this line under "This folder syncs" in `AGENTS.md`, in place of any line there that sent you to this page: "The owner chose to keep the git history in this synced folder." The checkup stops raising it from then on.

An owner who works in git every day may say they would rather keep git. Then move the whole workspace to a folder the sync app does not carry, and push it to a place online where code is kept, such as GitHub, so the other computers can pull it. In `AGENTS.md`, replace the "This folder syncs" section with "This folder is in git" and its three habits from above.

A code repository that sits inside a synced workspace moves out the same way: to a folder the sync app does not carry. When the repository is a project's own folder, move everything except that project's `CONTEXT.md`, and write the new location in the `CONTEXT.md` that stays.

## Put it on a timer

A workspace with a team already has this covered: the team's own monthly checkup runs these steps first, so skip this section.

For folders only, if your AI tool can schedule a prompt, schedule this one for the first day of each month:

`Read _system/checkup.md and do what it says.`
