# Changelog

All notable changes to this project are documented here. This project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [4.1.0] - 2026-12-10

### Added
- **Guided setup, with nothing to remember.** Every workspace now has `_system/setup.md`, a short list of the setup steps that need the owner: the team kickoff, the team schedule, a few minutes on the business in the owner's words, and the offer of an AI team for a folders-only workspace. The map tells any AI tool to offer the next step at the end of its first reply. The owner hears one offer a week at most. "Don't remind me" ends it for good, and `doctor` respects that too.
- **The kickoff asks what you sell and who buys it** before the team starts work, and offers the schedule as soon as the plan is written.
- **The weekly brief ends with the other pages the owner can ask for.**

### Changed
- After `init` and `add-team`, the one next step is "open this folder in your AI tool and say hello".
- `company/voice-brand.md` starts with 12 blanks in place of 27, so the first conversation about the business is short.
- `init --force` keeps the owner's answers on the setup page.
- A workspace made by an older version: `doctor --fix` adds the setup page, and the checkup says which paragraph to add to the map.

## [4.0.2] - 2026-12-10

### Changed
- **The team checkup compares the written schedule with the jobs that are really set up.** A job whose time or prompt differs from the rhythm table, or a row with no job behind it, gets corrected in the monthly checkup.

## [4.0.1] - 2026-12-10

### Changed
- **`doctor` and `add-team` use a workspace above the current folder only when that folder is yours.** On a shared computer, a workspace that belongs to another account is left alone. Point at it with `--output` when you mean to use it.

## [4.0.0] - 2026-12-10

The folders stay the foundation. Version 4 adds an optional AI team on top of them, a checkup, and a setup your AI can walk you through in about five minutes.

### Added
- **An optional AI team.** `--team weekly`, `growth` or `goals` adds a `team/` folder: a role chart with the owner as the one human role, an AI chief of staff and an AI lead for each area, a plan or a goals page, the lists the team works from, a page of instructions for each meeting, and a kickoff your AI runs with you. Any role can be handed to a person by writing their name in the role chart.
- **Your own words.** If you already run the business on a management system, the kickoff asks what you call your plan, priorities, numbers and meetings, and the team uses your names from then on.
- **`ownerfold add-team`** adds a team to a workspace you already have. It creates only new files, adds one marked section to `AGENTS.md`, and records the team in `_system/ownerfold.json`. A workspace that already has a team keeps it as it is.
- **A schedule.** Each recurring job (work session, weekly meeting or check-in, quarterly planning, checkup, and more in the Growth style) is one page of instructions with a one-line prompt. Your AI confirms the times with you and puts the jobs on the scheduler built into the tool you use. Without a scheduler, a job runs when you name it.
- **Standard reports.** Each style describes its reports and how to build each one as a single page that opens in any browser. The weekly brief is written every week. The others are built when their meeting calls for them or when you ask.
- **`ownerfold doctor`** checks that a workspace is healthy: missing files, pointers to things that do not exist, projects missing from the registry, duplicate copies, and, with a team, stale numbers, overdue to-dos, decisions that were answered and never carried out, and a quiet log. `--fix` puts back missing files and folders as fresh copies and changes no existing file. `--fix --dry-run` shows what it would put back. `--json` prints the result for scripts. It exits with status 1 when something needs fixing.
- **`ownerfold guide`** prints the setup guide your AI assistant follows: five questions, a recommendation, a preview, the build, and then filing what you told it.
- **A monthly checkup** your AI can run (`_system/checkup.md`, or the team's own when there is a team), and **`_system/ownerfold.json`**, a record of what was installed, so a deleted page comes back with your business name and areas in it.
- **Run it from anywhere inside the workspace.** `doctor` and `add-team` find the workspace above the folder you are in.
- **It notices where the folder lives.** In a Dropbox, iCloud Drive, OneDrive or Google Drive folder (Box and Syncthing too), the map gets three habits that keep synced files clean, and the checkup looks for duplicate copies and for code repositories that ended up inside the synced folder. In a git repository, the map tells your AI when to pull, commit and push. The setup is decided for you, with no new question.
- **Names in any alphabet.** Department and product names keep their letters, so a business named in Japanese, Greek or Hindi gets readable folders.

### Changed
- **Existing files are kept.** Running ownerfold on a folder that already has a workspace adds what is missing and leaves the rest as it is. Version 3 stopped with an error. `--force` replaces files. Asking for a team on a workspace that has none points you to `add-team`.
- **`--yes` skips the confirmation question.** Replacing files is `--force`.
- **Setup is shorter.** It asks for a name, what the business does, its main areas, what it sells, whether you want a team, and where to put the folder. Tagline, website, industry and server details are still accepted in a `--config` file, and `industry` is optional.
- **Hosting pages only when you have a server.** `_system/infra/` and the rows that point to it are created when the config says there is a VPS or a local server.
- **Clear answers to unclear input.** A reply the setup does not recognize gets the question again. A config file with a wrong value or a misspelled setting gets a message that names it. Two names that would share a folder get a message that names both.
- **Each option belongs to its command.** Using one with the wrong command says which command takes it.
- **No dependencies.** The package installs only itself. Node.js 20 or newer is required.
- `CLAUDE.md` now imports the map with `@AGENTS.md`.
- The `va-workflow` project template is now `process`, for any written process.
- Product pages fit any kind of product, and the root `CONTEXT.md` has a row for each one.
- A new project keeps its goal and its description in one file, the project's own `CONTEXT.md`, and the map says what each project type is for.
- Color output respects `NO_COLOR`.

### Upgrading
Run `npx ownerfold@4 doctor --fix` in an existing workspace. It adds the new files and leaves yours as they are, the map included. Tell your AI once: "Add the checkup to the map, and replace the old va-workflow project template with process."

## [3.0.0] - 2026-11-04

Renamed from `foldermind` to **`ownerfold`**, because other products already use the name foldermind.

### Changed
- **Package and command are now `ownerfold`.** `npx ownerfold@3` works. The `foldermind` package is deprecated with a pointer here, and the GitHub repo moved to `prosulum/ownerfold` (the old address redirects).
- **The answers file in the docs is now `ownerfold.json`.** Any file name still works; pass it with `--config`.
- Nothing else changed: the workspace it builds is the same as 2.0.0.

### Removed
- The `foldermind` command. Use `ownerfold`.

## [2.0.0] - 2026-10-25

Renamed from `claude-code-ultimate-optimal-framework` to **`foldermind`**, and made AI-agnostic.

### Changed
- **Package and command are now `foldermind`.** `npx foldermind` works (the package name and the command match). The old package name is deprecated with a pointer here.
- **`AGENTS.md` is the master map** (the file name most AI agents look for). `CLAUDE.md` and `GEMINI.md` are one-line pointers to it. The overwrite guard also protects an existing `AGENTS.md`.
- **SOPs stay where your team works.** The workspace no longer creates `company/sops/`. It creates `company/sop-sources.md`, which records where the team's SOPs live (for example Google Docs) so the AI can read them there.
- **README** rewritten for owners, with a copy-paste prompt that lets your AI do the whole setup.
- **The overwrite guard covers every file the tool would write.** It used to cover four marker files.

### Removed
- The `ccuof` and `claude-code-ultimate-optimal-framework` commands. Use `foldermind`.

## [1.1.1] - 2026-07-19

### Fixed
- **Docs**: `npx ccuof` was documented but cannot work: `npx` resolves package
  names, and `ccuof` is a bin alias, not a package. README and `--help` now show
  `npx claude-code-ultimate-optimal-framework` for npx use, with `ccuof` available
  after `npm install -g`. Troubleshooting rows added for both failure modes.
- **package.json**: `bin` paths lost their `./` prefix (npm 11's strict publish
  validation was silently removing the entries otherwise).

## [1.1.0] - 2026-07-18

Backward-compatible release. Existing usage (`npx claude-code-ultimate-optimal-framework`)
behaves exactly as before; everything below is additive or a safety fix.

### Added
- **Short command alias** `ccuof` alongside the full package name.
- **Real CLI flags** via a proper argument parser:
  - `--help` / `-h`, `--version` / `-v` (previously ignored: they dropped you into the prompts).
  - `--output` / `-o <dir>` to set the target directory without a prompt.
  - `--config <file>`: **non-interactive mode**: build from a JSON file (CI / scripting friendly).
  - `--dry-run`: preview the exact files that would be written, writing nothing.
  - `--force` / `-f` and `--yes` / `-y`.
  - `--example-config`: print a ready-to-edit config file.
- **Tests** (`npm test`, Node's built-in test runner, no extra dependencies).
- **`LICENSE`** file now ships in the package (MIT was declared but the file was missing).
- `repository`, `homepage`, and `bugs` metadata so the npm page links to source.
- A `files` allowlist so only intended files are published.

### Fixed
- **Your edits are kept**: running in a directory that already contains a workspace no
  longer silently overwrites your edited files. It now asks (interactive) or refuses
  unless `--force` is passed (non-interactive). The guard triggers on any root
  workspace file (`CLAUDE.md`, `CONTEXT.md`, or `PROJECT-REGISTRY.md`), and
  `--config` runs never prompt (so CI jobs cannot hang on a hidden confirm).
- **Safe folder names**: the always-on machine name becomes lowercase letters,
  digits and hyphens before it is used as a file name, so any name you type gives
  a valid folder on every system.
- **Clean text in your files**: line breaks and backticks in your answers are
  removed and long answers are shortened before they are written into the
  instruction files.
- **Windows console rendering**: decorative glyphs (the check mark, bullet and arrow) now fall back to
  code-page-safe characters on legacy `cmd.exe`, preventing mojibake. Modern terminals
  (Windows Terminal, VS Code, Git Bash, WSL, macOS, Linux) still get full Unicode.
- **Non-interactive stdin** no longer hangs: without a TTY and without `--config`, the
  CLI prints a clear message instead of waiting forever on a prompt.

### Changed
- Generated `CLAUDE.md` uses a cloud-agnostic sync label ("Cloud sync (Dropbox /
  OneDrive / etc.)") instead of assuming one provider.

## [1.0.2]

- Initial published scaffolder.
