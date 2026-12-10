# Contributing

Thanks for your interest in improving `ownerfold`.

## Local development

```bash
git clone https://github.com/prosulum/ownerfold.git
cd ownerfold

# There is nothing to install: the package has no dependencies.

# Run the command from source
node bin/ownerfold.js --help
node bin/ownerfold.js --dry-run --output ./scratch
node bin/ownerfold.js guide

# Run the tests
npm test
```

## Project layout

```
bin/        Thin executable that calls src/cli.js and maps the result to an exit code
src/
  cli.js        Argument parsing and the four commands: init, guide, add-team, doctor
  prompts.js    The terminal questions (returns a raw config)
  config.js     Config: normalize, validate, load JSON, example
  scaffold.js   Builds the plan and writes it; add-team; reads a workspace back from disk
  keeping.js    Notices where the folder lives: a sync app, a git repository, or neither
  templates.js  String generators for the folder layer (AGENTS.md, routers, templates)
  team.js       The optional team: styles, roles, and the fill for templates/team/
  doctor.js     The checkup and its --fix
  guide.js      Builds the setup guide an AI assistant follows
  report.js     What the person sees: the plan, the result, the checkup
  ui.js         Color and the question helper (no dependencies)
  help.js       --help text and --version
  symbols.js    Terminal-safe glyphs (Windows-aware)
templates/
  guide.md      The AI setup guide
  system/       The workspace checkup
  team/         Markdown for the team: common/ plus one folder per style
test/       node:test suites
```

The terminal questions and the `--config` file both go through `normalizeConfig()` and `validateConfig()`, so the two ways in cannot drift apart.

## Conventions

- **Existing files are kept.** Nothing but `--force` may replace a file. Installing a team creates missing files and adds one marked section to `AGENTS.md`, which is rewritten only when the team style changes. `doctor --fix` creates missing files and folders and changes no existing file.
- **Plain words.** The person using this may never have opened a terminal. Every question that can have a default has one, and every run ends with one next step.
- **Our own names and our own words.** A way of running a business (a weekly meeting, quarterly priorities, a page of numbers) is free for anyone to use, and the team styles are built so an owner who already runs a known system finds a place for each part of it. The names, wording, forms and graphics of a business-coaching company, book or program are theirs: do not add them, in templates, docs, examples or tests. `test/content.test.js` checks the names, and its header says how to add one.
- **Notice, do not ask.** Where the folder lives (Dropbox, iCloud Drive, OneDrive, Google Drive, git) is read from the folder's path and the local disk, and never becomes a question, an option or a setting. A new sync app is one more rule in `src/keeping.js` with a test.
- **Hosting pages only when asked for.** `_system/infra/` and every mention of it appear only when the config says there is a server.
- **No em dashes or en dashes** in anything that ships. The same test checks it.
- **No dependencies.** Use the Node.js standard library.
- Keep `scaffold.js` free of questions. The caller decides what to ask.
- Any decorative glyph printed to the terminal goes through `src/symbols.js`.
- Add or update a test for any behavior change. `npm test` must pass.

## Releasing (maintainers)

```bash
npm test                         # must be green
npm version <patch|minor|major>  # bumps package.json and tags
npm publish --dry-run            # check the file list
npm publish
git push --follow-tags
```
