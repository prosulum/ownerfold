# ownerfold

**Your AI forgets your business. ownerfold gives it a map to read first, every time.**

[![npm version](https://img.shields.io/npm/v/ownerfold.svg)](https://www.npmjs.com/package/ownerfold)
[![node](https://img.shields.io/node/v/ownerfold.svg)](https://nodejs.org)
[![license](https://img.shields.io/npm/l/ownerfold.svg)](./LICENSE)
[![platform](https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-4c9)](#windows)

You explain your business to your AI. Next chat, it has forgotten, and you start from zero. It is like onboarding the same new employee every morning.

And when you ask for one small thing in one corner of the business, it reads everything it can find first. You pay for every word of that, and you wait for it.

## What that has been costing you

If you use AI for real work, some of this will sound familiar.

- You keep a "context" document to paste in. Keeping it current is a chore, so it goes stale.
- A long session fills up, the tool quietly shortens its own memory, and the AI loses track of what was finished. It redoes work. Or it tells you something is done that it never touched.
- The instructions file you wrote for it kept growing. The AI follows it for ten minutes, then drifts.
- It answers from the wrong project's files, or works in the wrong project for a whole session.
- A week's allowance is gone in a few days. One request eats the limit. The bill climbs while the workload stays the same.
- A new model or an app update lands, and the setup you spent months on stops working, because it lived inside one vendor's app.
- You wanted help and got a second job, checking and correcting.

Then there is the business itself.

- The ideas live in your head, so every launch starts from scratch.
- Nobody is sure who owns what, so it all comes back to you. Each new hire takes a small slice and you stay buried.
- Meetings run long and decide nothing. The same problems come back month after month.
- Priorities are set at the start of the quarter and nobody looks at them again until it ends. Whatever shows up next pulls everyone off course.
- The numbers are stale or missing, so nobody can say whether it was a good week.
- Everyone waits for your direction.

It does not stay at the office. It follows you home, into your sleep, your health and the evenings you meant to spend with your family. It is easy to look up after ten years of hard work and find you are barely closer to where you meant to go.

That is the years behind you. Today it is the evening spent re-explaining and the hours spent checking work you meant to hand off. Leave it alone and next year is this year again, with more files to re-explain.

## What changes

One folder holds how your business works, in plain text files you own. Any AI tool that reads files opens it and knows where everything is. Tell it something once and it writes that down where the next task will find it. Ask for a sales email and it opens the sales folder, your brand voice and your product list, and leaves everything else closed. You pay for the files the task needs. Switch AI tools next year and the folder comes with you.

If you want more, an AI team works from that same folder. A chief of staff runs the week. A lead for each area does that area's work and keeps its numbers. Once a week you get one page: what moved, what is off, and the decisions that need you, each with a recommendation. You answer the list. They carry it out.

Your evenings stop being the place where the follow-up happens. A business that keeps moving when you are not pushing it gives you back more than hours: you get to be where you are, at dinner or on a week away. And you get back the job you started the business to have, which is deciding where it goes.

## Start in about five minutes

Open an AI tool that can work with files on your computer (Claude Code, Codex, Gemini CLI and Cursor all can) and paste this:

```text
Run "npx ownerfold@4 guide" and follow the guide it prints to set up a workspace for my business.
```

Your AI asks a few plain questions, recommends folders only or one of three team styles based on what you tell it, shows you what it is about to build, and builds it when you say yes. Then it files what you told it. The first real task starts from your business name, what you do, your areas and what you sell, and your AI fills in the rest as you tell it more. After that the workspace guides you itself: each time you open it, your AI offers the one setup step that comes next, such as a team's kickoff (15 to 30 minutes), until you have done them or told it to stop asking.

The five minutes assume [Node.js](https://nodejs.org) 20 or newer is already on your computer. If that first command fails, Node.js is missing: install the LTS version from nodejs.org and paste the line again.

Would you rather answer the questions yourself in a terminal?

```bash
npx ownerfold@4
```

Everything can be changed later by editing a file.

## Why I built it

My AI kept forgetting things. I was also burning through a ridiculous amount of usage, because every time I wanted one specific thing done in one department or one project, it read the context files and a pile of other things that had nothing to do with the job. That cost me money and time, and it still forgot.

So I built the folders first: one map, and a rule that each task loads only what it needs.

The team came second. I wanted an organization that was always working, around the clock. No AI I had did that, and no team of people can be asked to. So I gave the AI roles, a plan and a schedule, and kept one job for myself: deciding.

Dean Soto, Pro Sulum

## The foundation: folders that route

```text
your-business/
├── AGENTS.md              The map. Every AI tool reads it first.
├── CLAUDE.md, GEMINI.md   Pointers to the map for tools that look for their own name
├── CONTEXT.md             Which folder handles which task, and what to leave closed
├── PROJECT-REGISTRY.md    Every project, one row each
├── company/               Brand voice, products, where your written processes live
├── departments/           One workspace per area: marketing, sales, operations...
├── products/              One workspace per thing you sell
├── projects/              Time-bounded work, one folder each
├── _system/               Project templates and the monthly checkup
└── team/                  Optional: your AI team
```

The folders are the product. They are enough on their own, and here is what each part does about the list above.

| What was going wrong | What the folders do |
|----------------------|---------------------|
| The AI starts every chat from zero | `AGENTS.md` is a short map of the whole business. The AI reads it at the start of a session, so it begins already knowing where things are. |
| It reads everything and you pay for it | `CONTEXT.md` sends each task to one folder. That folder's own `CONTEXT.md` lists what to load for the task and what to skip. A new department adds one row to the map and leaves every other task reading what it read before. |
| It mixes up products and projects | Each department, product and project has its own folder with its own instructions. Work on one stays in that one. |
| Your context document goes stale | Say something once ("our brand voice is warm but direct") and the AI files it where every later task will read it. The map has a table for where each kind of fact goes. |
| The instructions file is too long to follow | The map stays short. Detail lives in the folder it belongs to and is read only when that folder is in use. |
| A new tool or model breaks your setup | It is plain text in folders you own. Point a different AI tool at the same folder and it is caught up. |
| Every project starts from scratch | Say "New project: spring promotion". The AI creates the folder from a template, writes the brief from what you said, and adds it to the registry. |
| Two computers save the same file and you get "conflicted copy" files | ownerfold notices when the folder lives in a Dropbox, iCloud Drive, OneDrive or Google Drive folder (Box and Syncthing too) and sets the map up for it. The checkup finds the common duplicates those apps leave, and your AI merges them so nothing either copy held is lost. |

### Dropbox, iCloud, OneDrive, Google Drive and git

Put the folder wherever you already keep your work. ownerfold looks at where it lives and writes the matching habits into the map. The setup is decided for you.

- In a folder that syncs, your AI keeps code in a separate folder outside it, reads a file again right before changing it, and merges a duplicate copy before it works on that file. The team's timer runs on one computer.
- In a git repository (a folder that keeps the history of every change), your AI fetches the latest copy before it starts, and saves and uploads its work when a piece is done.
- A git repository and a sync app do not mix well in one folder. When ownerfold finds both, your AI keeps the files in the synced folder and moves the history out. It asks you first when the history belongs to a bigger project. If you would rather keep git, it moves the whole folder out of the synced one.
- On one computer with no sync app, the map stays as it is. Move the folder into a synced one later, or run ownerfold on a map you already had, and the checkup tells your AI what to add.

## The optional AI team

Say yes to the team and ownerfold adds a `team/` folder that turns your AI into a small staff. You are the owner, the one role that has to be a person. An AI chief of staff runs the rhythm and is your single point of contact. An AI lead for each area of the business does that area's work. Want a person in one of those roles? Write their name in the role chart.

The table describes the Weekly and Growth styles. Goals keeps one page of goals with their measures instead, and a measure that falls behind gets a to-do or a line on your list the same week.

| What was going wrong | What the team does |
|----------------------|--------------------|
| Nobody is sure who owns what | One role chart, and one page per role: what it does, what it decides alone, what it brings to you. Every priority, number and to-do names one owner. |
| Everything waits for you | The team keeps working on everything that does not depend on you. What does depend on you lands on one list, with options and a recommendation for each. |
| Meetings that decide nothing | In the Weekly and Growth styles, most of the weekly meeting goes to what is in the way. Each item ends with a decision and a dated to-do, or it comes to you with a recommendation. |
| The same problems every month | A to-do or priority that has not moved in a week goes on that list. So does a number that misses its goal two weeks running. The costliest ones are worked first. |
| Priorities nobody looks at | A short list for the quarter, checked every week. Each one is on track or off track, with nothing in between. |
| No idea if it was a good week | A page of weekly numbers, each with an owner, a goal and the place it is read from. |
| Work only happens when you push | A schedule. Each recurring job is one page of instructions: a work session on weekdays, a weekly meeting, quarterly planning and a monthly checkup. |
| It said the job was done and it was not | Every job ends with a dated line in the log that says what changed and where to see it. The checkup looks for a day with no line and runs what was missed. |

Pick the style that fits how you like to run things. Your AI recommends one during setup.

| Style | How it runs | Best for | Your time |
|-------|-------------|----------|-----------|
| **Weekly** | One weekly meeting, a short list of quarterly priorities, a page of weekly numbers | Most owner-led businesses | About 30 minutes a week |
| **Growth** | Adds a daily check-in, a monthly review, a money page and one aim for each quarter | A business with managers and several teams | About an hour a week |
| **Goals** | Two or three goals a quarter, each proven by a few numbers, and one short weekly check-in | A very small or fast-changing business | About 20 minutes a week |

**Already run your company on a management system?** Pick the style with the same rhythm. The kickoff asks what you call your plan, your priorities, your numbers and your meetings, then uses your words from then on and brings across what you already have. The roles, the lists and the meeting pages are plain files, so you can shape them to the way you already work.

Each style comes with a kickoff, a schedule and its own reports.

There is no phrase to remember and no manual to read. Open the folder in your AI tool and say hello, and it offers the next setup step by itself.

First comes the kickoff: your AI asks about your goals and your numbers, then fills in the plan. You can answer "you pick" to anything. The kickoff runs straight on into the schedule, where your AI confirms the times with you. If the tool you use has a scheduler built in, it puts the jobs on it, and they run while your computer is on and the app is open. If it has none, a job runs whenever you ask for it.

Not ready for a step? Say "later" and you get a short reminder, at most once a week. Say "don't remind me" and it never comes up again.

With a timer running, the weekly brief is written for you every week. Without one, it is written when you ask. Each style also has a short list of one-page reports, such as the numbers, the priorities, the goals, the money or the role chart, and you can ask for any of them. Each is built as one file that opens in any browser. If your tool can show a live page, your AI offers that too.

Start with the folders if you are unsure. Add the team whenever you like, and the folders underneath stay as they are:

```bash
npx ownerfold@4 add-team --team weekly
```

## The checkup

Workspaces drift. A file goes missing, a folder never makes it onto the map, a scheduled job quietly stops. The checkup catches that.

```bash
npx ownerfold@4 doctor          # look
npx ownerfold@4 doctor --fix    # put back missing files and folders
```

It checks that the map still points at real files, that every project is in the registry, that duplicate copies left by a sync app get found and merged, and, when you have a team, that the numbers, to-dos and meeting notes are current. `--fix` puts back what is missing as a fresh copy and leaves every existing file as it is. Every workspace also carries a monthly checkup your AI can run: tell it "run a checkup".

## Reference

### Commands

```text
npx ownerfold@4 [command] [options]
```

| Command | What it does |
|---------|--------------|
| `init` (default) | Create a workspace. Asks a few questions. |
| `guide` | Print the setup guide for your AI assistant |
| `add-team` | Add an AI team to a workspace you already have |
| `doctor` | Check that a workspace is healthy. Exits with status 1 when something needs fixing. |

| Option | What it does |
|--------|--------------|
| `-o, --output <dir>` | The workspace folder (default: the current folder) |
| `--team <style>` | `none`, `weekly`, `growth` or `goals` |
| `--config <file>` | Build from a JSON file and ask no questions |
| `--dry-run` | Show what would be created and write nothing |
| `-y, --yes` | Skip the "Create it?" question |
| `-f, --force` | Replace files that already exist |
| `--fix` | With `doctor`: put back missing files and folders |
| `--json` | With `doctor`: print the result as JSON |
| `--example-config` | Print a starter config file |

Files that already exist are kept as they are. Run ownerfold twice in the same folder and the second run only adds what is missing. `--force` is the one option that replaces a file. Installing a team adds one marked section to `AGENTS.md` so the map knows about the team, and records the team in `_system/ownerfold.json`. That section belongs to ownerfold: it is rewritten only if you change team style, and everything around it stays yours.

### Building from a file

```bash
npx ownerfold@4 --example-config > workspace.json
# edit workspace.json
npx ownerfold@4 --config workspace.json
```

```json
{
  "owner": "Dana",
  "company": {
    "name": "Acme Robotics",
    "description": "We build warehouse automation robots."
  },
  "departments": ["marketing", "sales", "operations", "finance"],
  "products": [{ "name": "PickBot 3000", "description": "Autonomous picking robot." }],
  "team": { "style": "none" },
  "outputDir": "./acme-robotics"
}
```

### Coming from version 3

Your workspace keeps working as it is. To add what is new (the checkup, the process template, the install record), run this in the workspace folder:

```bash
npx ownerfold@4 doctor --fix
```

It adds the new files and leaves yours as they are, the map included. So tell your AI once: "Add the checkup to the map, and replace the old va-workflow project template (the one for written processes) with process." Three things behave differently in version 4:

- Running ownerfold on an existing workspace keeps your files and adds what is missing. Version 3 stopped with an error.
- `--yes` skips the confirmation question. Replacing files is now `--force`.
- Setup asks fewer questions. Tagline, website, industry and server details are still accepted in a `--config` file.

### Windows

ownerfold runs the same on Windows, macOS and Linux. Windows paths work as arguments:

```powershell
npx ownerfold@4 --output C:\Users\you\workspaces\acme
```

On the older Windows console (`cmd.exe`), check marks and arrows are swapped for characters that console can draw. Generated files use line endings that Git and current Windows editors handle.

### Requirements

- Node.js 20 or newer. Check with `node --version`.
- An AI tool that works with files in a folder, to use the workspace once it exists.

### What it writes

ownerfold writes plain Markdown files, one small JSON record (`_system/ownerfold.json`) and empty folders, all inside the workspace folder you choose. Folder names that come from your answers become lowercase with hyphens, in whatever alphabet you typed. It has no dependencies. Pin a version (`npx ownerfold@4.1.0`) to get the same build every time. The code is in [`src/`](https://github.com/prosulum/ownerfold/tree/main/src) and the file templates are in [`templates/`](https://github.com/prosulum/ownerfold/tree/main/templates).

### Troubleshooting

| Symptom | Fix |
|---------|-----|
| `ownerfold: command not found` | Use `npx ownerfold@4`, or install it once with `npm install -g ownerfold`. |
| It says setup needs a terminal | You are in a shell that cannot ask questions. Use `npx ownerfold@4 guide` with your AI, or `--config`. |
| It created nothing and said files were "already there" | A workspace is already in that folder, and ownerfold kept it. Choose another `--output` folder, or pass `--force` to replace the files. |
| It says the folder already has a workspace without a team | Add the team with `npx ownerfold@4 add-team --team weekly` (or the style you want). |
| `add-team` says there is no workspace | Run it inside the workspace folder, or pass `--output` with that folder. |
| The folder syncs and the map has no "This folder syncs" section | Desktop and Documents folders that sync through iCloud, and sync apps ownerfold does not know, look like ordinary folders from the outside. Tell your AI: "Add the sync habits from _system/checkup.md to the map." |
| You want a different team style | Tell your AI: "Change the team style to Goals" (or the one you want). The steps are in `team/START-HERE.md`, and your plan and numbers come across. |
| It stopped and said a link leads outside this folder | Something in the workspace is a shortcut to another location. Replace it with a real file or folder and run the command again. |
| A scheduled job did not run | Jobs that work with files on your computer run while the computer is on and your AI app is open. Run `npx ownerfold@4 doctor` to see what is behind. |

## Good to know

The templates are a starting point for running your business and are not legal, tax or financial advice.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](https://github.com/prosulum/ownerfold/blob/main/CONTRIBUTING.md) for local setup, the project layout and the release steps. Run `npm test` before opening a pull request.

## License

[MIT](./LICENSE) © Pro Sulum
