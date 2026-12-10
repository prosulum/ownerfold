# Finish setting up

A few setup steps need the owner in the conversation. This page tells you, the AI, which one to offer and when. The owner never has to remember what to ask for. In a scheduled job the owner is not there: skip this page.

**Last offer:** none yet

| Step | For | Status |
|------|-----|--------|
| Team kickoff | A team | open |
| Team schedule | A team | open |
| The business in your words | Every workspace | open |
| An AI team | Folders only | open |

Status is `open`, `done` or `never`. There is a team when a `team` folder sits next to `_system`. A step counts only when its "For" column fits this workspace.

## How to offer a step

1. Do what the owner asked first. Setup waits for real work.
2. Find the first step that fits and is `open`. Read its section below. If the work is already done, write `done` and look at the next one. If no step is left, say nothing about setup.
3. If "Last offer" is fewer than seven days ago, say nothing about setup today. One offer a week is the most the owner hears.
4. Offer that one step at the end of your reply, in a sentence or two: what the owner gets, how long it takes, and that "later" and "don't remind me" are both fine answers. When the owner only said hello, or asked what to do next, open with the offer. As you make it, write today's date (year-month-day, like 2026-01-05) after "Last offer". Say nothing about having written it.
5. **Yes:** do it now. When it is finished, write `done`. If a step is still open, ask once: "Want to keep going with the next one, or stop here?"
6. **"Don't remind me", "never" or "stop asking":** write `never` for that step and bring it up again only when the owner does. If they mean all of it, write `never` on every step that is not done.
7. **Any other answer, or none:** there is nothing to write. The date brings the offer back in a week. Give the owner no phrase to remember. When they are ready, they say so in their own words.

When the owner asks what is left to set up, show every step that fits, one line each, with its status.

## The steps

### Team kickoff

- **Offer:** "Your team is installed and waiting for direction. The kickoff takes 15 to 30 minutes: I ask what you sell, where you want to go and which numbers matter, then fill in the plan. Want to start?"
- **Do:** follow `../team/schedule/kickoff.md`. If the owner stops partway, keep what is written and pick up at the first unanswered step next time.
- **Already done when:** the team's log has a "Kickoff done" line, or the team's planning page and role pages have no `[TBD at kickoff` blanks left.

### Team schedule

- **Offer:** "One short step is left, about two minutes: the schedule. I confirm the times with you, and from then on the team's work runs without you having to ask."
- **Do:** follow "How to set it up" in `../team/schedule/README.md`.
- **Already done when:** a line under the rhythm table in `../team/CONTEXT.md` says which computer the timer runs on, or that jobs run when asked.

### The business in your words

- **Offer:** "Give me five minutes on the business in your own words: who you serve, what you sell, how you like to sound. Everything I write for you gets better from it."
- **Do:** ask one question at a time. Start with the blanks in `../company/voice-brand.md` and `../company/products.md`, and file each answer as the Update protocol in `../AGENTS.md` says. Stop after five minutes or when the owner has had enough. The rest can stay blank.
- **Already done when:** `../company/voice-brand.md` says who the customers are, and `../company/products.md` describes at least one thing the business sells.

### An AI team

- **Offer:** "These folders can also carry an AI team: a chief of staff and a lead for each area that keep a plan, run the week and bring you decisions. It is optional, and the folders work well without it. Want to hear the three styles?"
- **Do:** run `{{npx}} guide` and read "Choosing the team" and "The styles side by side". Say what each style would do for this business, recommend one with the reason in a line, and let the owner pick. Then run `{{npx}} add-team --team [style]` in the workspace folder and go to the Team kickoff step.
- **Already done when:** a `team` folder sits next to `_system`.
