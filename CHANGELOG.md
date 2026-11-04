# Changelog

All notable changes to this project are documented here. This project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.0.0] — 2026-11-04

Renamed from `foldermind` to **`ownerfold`**, because other products already use the name foldermind.

### Changed
- **Package and command are now `ownerfold`.** `npx ownerfold` works. The `foldermind` package is deprecated with a pointer here, and the GitHub repo moved to `prosulum/ownerfold` (the old address redirects).
- **The answers file in the docs is now `ownerfold.json`.** Any file name still works; pass it with `--config`.
- Nothing else changed: the workspace it builds is the same as 2.0.0.

### Removed
- The `foldermind` command. Use `ownerfold`.

## [2.0.0] — 2026-10-25

Renamed from `claude-code-ultimate-optimal-framework` to **`foldermind`**, and made AI-agnostic.

### Changed
- **Package and command are now `foldermind`.** `npx foldermind` works (the package name and the command match). The old package name is deprecated with a pointer here.
- **`AGENTS.md` is the master map** (the file name most AI agents look for). `CLAUDE.md` and `GEMINI.md` are one-line pointers to it. The overwrite guard also protects an existing `AGENTS.md`.
- **SOPs stay where your team works.** The workspace no longer creates `company/sops/`. It creates `company/sop-sources.md`, which records where the team's SOPs live (for example Google Docs) so the AI can read them there.
- **README** rewritten for owners, with a copy-paste prompt that lets your AI do the whole setup.
- **The overwrite guard covers every file the tool would write**, not just four marker files.

### Removed
- The `ccuof` and `claude-code-ultimate-optimal-framework` commands. Use `foldermind`.

## [1.1.1] — 2026-07-19

### Fixed
- **Docs**: `npx ccuof` was documented but cannot work — `npx` resolves package
  names, and `ccuof` is a bin alias, not a package. README and `--help` now show
  `npx claude-code-ultimate-optimal-framework` for npx use, with `ccuof` available
  after `npm install -g`. Troubleshooting rows added for both failure modes.
- **package.json**: `bin` paths lost their `./` prefix (npm 11's strict publish
  validation was silently removing the entries otherwise).

## [1.1.0] — 2026-07-18

Backward-compatible release. Existing usage (`npx claude-code-ultimate-optimal-framework`)
behaves exactly as before; everything below is additive or a safety fix.

### Added
- **Short command alias** `ccuof` alongside the full package name.
- **Real CLI flags** via a proper argument parser:
  - `--help` / `-h`, `--version` / `-v` (previously ignored — they dropped you into the prompts).
  - `--output` / `-o <dir>` to set the target directory without a prompt.
  - `--config <file>` — **non-interactive mode**: build from a JSON file (CI / scripting friendly).
  - `--dry-run` — preview the exact files that would be written, writing nothing.
  - `--force` / `-f` and `--yes` / `-y`.
  - `--example-config` — print a ready-to-edit config file.
- **Tests** (`npm test`, Node's built-in test runner, no extra dependencies).
- **`LICENSE`** file now ships in the package (MIT was declared but the file was missing).
- `repository`, `homepage`, and `bugs` metadata so the npm page links to source.
- A `files` allowlist so only intended files are published.

### Fixed
- **Data-loss guard**: running in a directory that already contains a workspace no
  longer silently overwrites your edited files. It now asks (interactive) or refuses
  unless `--force` is passed (non-interactive). The guard triggers on any root
  workspace file (`CLAUDE.md`, `CONTEXT.md`, or `PROJECT-REGISTRY.md`), and
  `--config` runs never prompt (so CI jobs cannot hang on a hidden confirm).
- **Security — path containment**: the always-on machine name is now slugified to
  `[a-z0-9-]` before becoming a filename, so free-text names (including
  traversal-shaped or Windows-reserved characters) can never write outside the
  workspace or produce invalid Windows paths.
- **Security — input sanitization**: free-text config fields are stripped of
  control characters, newlines, and backticks before being written into the
  generated instruction files, and are length-capped.
- **Windows console rendering**: decorative glyphs (`✓ • → —`) now fall back to
  code-page-safe characters on legacy `cmd.exe`, preventing mojibake. Modern terminals
  (Windows Terminal, VS Code, Git Bash, WSL, macOS, Linux) still get full Unicode.
- **Non-interactive stdin** no longer hangs: without a TTY and without `--config`, the
  CLI prints a clear message instead of waiting forever on a prompt.

### Changed
- Generated `CLAUDE.md` uses a cloud-agnostic sync label ("Cloud sync (Dropbox /
  OneDrive / etc.)") instead of assuming one provider.

## [1.0.2]

- Initial published scaffolder.
