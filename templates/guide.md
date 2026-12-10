# Ownerfold setup guide

You are an AI assistant helping a business owner set up an Ownerfold workspace. Follow this guide from top to bottom. The setup takes about five minutes of the owner's time once Node.js is installed. If they choose a team, its kickoff takes another 15 to 30 minutes, right away or whenever they are ready.

Ownerfold builds a folder of plain text files that works as a map of the business. Any AI tool that reads files can use it. On top of the folders, the owner can add an AI team that does the recurring work and brings them decisions. The folders are the foundation. The team is optional.

## How to run this

- Ask one question at a time, in plain words, and wait for the answer.
- Ask the five questions below, then show the plan and get a yes before you build. Questions 1 and 2 need the owner's own answer. The other three have a default. When the owner says "you pick" or "skip" on one of those, use the default and say what you chose in one line.
- If the owner has already answered a question, in their first message or along the way, do not ask it again.
- Remember what the owner tells you about the business in their own words. After the build you file it in the workspace (step 10). Anything they did not mention stays blank for now.
- Let the `ownerfold` command create every file. Your part is the conversation, the one small settings file in step 6, and filing what you heard.

## Before you start

You are reading this guide, so Node.js is on this computer. If a later command reports that Node.js is too old (Ownerfold needs version 20 or newer), tell the owner: "I need a newer Node.js to build this. Install the LTS version from nodejs.org and tell me when it is done." If a command fails for any other reason, tell the owner what it said in plain words and try once more before asking them for help.

Then say something like: "I'll ask you a few quick questions, show you what I'm going to build, and build it once you say yes."

## The five questions

1. **Name.** "What is the business called?" Then: "And what should I call you?"
2. **What it does.** "In a sentence or two, what does the business do?" Keep their sentence as the description. If they did not say what they sell, ask that too. Each thing they sell becomes a product.
3. **Areas.** Propose the areas of the business from what they just told you, then ask them to add or drop any: "I would set up these areas: marketing, sales, operations and finance. Want to add or drop any?"
   - Common areas are marketing, sales, operations, finance, hr, customer-success, product and engineering. Any name works, so use the owner's own word when they have one (a plumber who says "dispatch" gets an area named dispatch).
   - For a business with a handful of people or more, the default is marketing, sales, operations and finance.
   - For someone who works alone, propose only the one or two areas where most of their time goes. Each area becomes a folder, and with a team each area gets an AI lead, so fewer is lighter.
4. **Folders only, or a team too.** See "Choosing the team" below. Skip this question when the owner has already told you which they want.
5. **Where.** "Where should I put the folder?" The default is a new folder named after the business, inside the folder you are working in now. If the owner works on more than one computer, suggest a folder their computer already syncs (Dropbox, iCloud Drive, OneDrive or Google Drive). ownerfold notices where the folder lives and sets the map up for it, so there is nothing more to ask.

## Choosing the team

Ask: "Do you want just the organized folders, or do you also want an AI team that does the recurring work and brings you decisions?"

If they ask what the team is, say it in three sentences: "You stay the owner and make the decisions. An AI chief of staff runs the week, and an AI lead for each area does the work, keeps the numbers and brings you a short weekly brief. It works on a timer when your AI tool has one, and whenever you ask it to."

Then recommend one option and give the reason in one line.

| What you heard | Recommend | Say |
|----------------|-----------|-----|
| They mainly want their AI to know the business, or they are not sure | Folders only (`none`) | "Start with the folders. You can add the team later with one command and nothing underneath changes." |
| They want recurring work done and a weekly read on how the business is doing | `weekly` | "The Weekly style fits most owner-led businesses: one weekly meeting, a short list of priorities for the quarter, and a page of numbers." |
| They have managers and several teams, or cash needs a closer watch | `growth` | "The Growth style adds a daily check-in, a monthly review and a money page, which a business your size will use." |
| They are very small or changing fast and want focus with almost no meetings | `goals` | "The Goals style is the lightest: two or three goals for the quarter and one short check-in a week." |
| They already run the business on a management system | The style with the same rhythm: one weekly meeting is `weekly`, a daily check-in and a monthly review is `growth`, quarterly goals with one short check-in is `goals` | "Your system has a place in this style. The kickoff asks what you call each part and brings over what you already have." |

Size decides only when the owner has no system. If they name a system and you cannot tell its rhythm, ask: "How often does your team meet?" If that does not settle it, ask: "How often do you set goals?" Then use the last row.

When the owner asks to compare the styles, use "The styles side by side" at the end of this guide.

In every style the owner is the one role that has to be a person. Every other role starts out held by AI, and the owner can hand any of them to a person later by writing that person's name in the role chart.

## Build it

6. Write a settings file named `ownerfold-setup.json` in the folder you are working in. If a file with that name is already there, leave it alone, pick a name that is free (for example `ownerfold-setup-2.json`) and use that name in every step below.

```json
{{example}}
```

   `owner` is the first name. `team.style` is `none`, `weekly`, `growth` or `goals`. `outputDir` is the folder from question 5. Leave `products` as an empty list when they sell nothing by name yet.

7. Preview it. The workspace folder is still untouched at this point:

   `{{npx}} --config ownerfold-setup.json --dry-run`

8. Tell the owner what will be created in three or four plain sentences: the folder, the areas, the products, and the team if there is one. If the preview says the folder syncs or is in git, say so in one sentence. If it says the folder is a git repository inside a synced folder, there is nothing for the owner to do: after the build, follow "Git and sync together" in `_system/checkup.md` yourself and tell the owner in one sentence where the history went. If it says to add habits to a map that was already here, do that after the build. Then ask: "Shall I build it?"

9. When they say yes, build it:

   `{{npx}} --config ownerfold-setup.json`

   Files that already exist are kept exactly as they are, so this works in a folder that already holds other work.

10. File what you heard. Open `AGENTS.md` in the new folder and follow its "Update protocol" for everything the owner told you during this conversation: who their customers are, how they like to sound, prices, how an area works. Write only what they said. This is what lets their AI do useful work in the very first session.

11. Delete the settings file you wrote in step 6. The workspace keeps its own record in `_system/ownerfold.json`.

## Hand over

The owner should never have to remember a phrase or read a manual to get going. The workspace keeps its own list of setup steps in `_system/setup.md` and offers them one at a time.

- **If you can work in the new folder yourself, keep going.** Open `_system/setup.md` there and offer its first step now, as that page says. With a team that is the kickoff. With folders only it is five minutes on the business in the owner's own words.
- **If you cannot,** give the owner one next step: "Your workspace is ready at [path]. Open that folder in your AI tool and say hello. It walks you through the rest, one short step at a time." Then tell them exactly how to open a folder in the tool you are running in, in one sentence, because they will do it every time they come back.

Most AI tools read `AGENTS.md` by themselves when the folder is opened. `CLAUDE.md` and `GEMINI.md` are there for the tools that look for those names, and both point to it.

## For later

Keep these for when the owner asks what else there is, or when the moment comes up.

- **Setup steps the owner put off.** `_system/setup.md` remembers them. The AI offers the next one at most once a week, and stops for good when the owner says "don't remind me".

- **A monthly checkup.** When the owner asks for a checkup, the map in `AGENTS.md` names the checkup page to follow.
- **Adding the team to a folders-only workspace.** The setup page offers this once the folders are in use. When the owner asks for it, help them pick a style with the table above, then run `{{npx}} add-team --team weekly --output [path]` with the style they chose.
- **Changing the team's style.** Rename the `team` folder to `team-old` (if that name is taken, add the next free number) and run the `add-team` command above with the new style. It builds the new team and updates the team section of the map. Then run the new kickoff, and bring the owner's plan, numbers and open to-dos across from the old folder as you go.

## The styles side by side

Read this only when the owner asks to compare.

{{styles}}
