import { readFile } from 'node:fs/promises';

const PKG_URL = new URL('../package.json', import.meta.url);

const version = JSON.parse(await readFile(PKG_URL, 'utf8')).version;
export const RUN = `npx ownerfold@${version.split('.')[0]}`;

export async function getVersion() {
  return version;
}

export const HELP = `ownerfold

  Give your AI tool a map of your business with an organized workspace
  in plain folders and an optional AI team.

  USAGE
    ${RUN} [command] [options]

  COMMANDS
    init                 Create a workspace (the default)
    guide                Print the setup guide for your AI assistant to follow
    add-team             Add an AI team to a workspace you already have
    doctor               Check that a workspace is healthy
    help                 Show this help

  INIT OPTIONS
    -o, --output <dir>   Override the workspace folder
        --team <style>   Override the team style with none, weekly, growth or goals
        --config <file>  Read a JSON file and skip all questions
        --dry-run        Preview what would be created, kept or replaced
    -y, --yes            Skip the final "Create it?" question in terminal setup
    -f, --force          Replace existing files in the setup plan

    Terminal setup suggests a folder named after the business. Press Enter to
    skip the team, or choose to add one and press Enter for weekly.
    --config uses outputDir from the JSON file, or the current directory if
    omitted. A new workspace starts without a team if the file omits team.
    Setup keeps existing files unless you pass --force.

  ADD-TEAM OPTIONS
    -o, --output <dir>   Workspace folder (default: the current folder, or the nearest workspace above it)
        --team <style>   weekly, growth or goals. Required without a terminal.
                         In a terminal, the style prompt defaults to weekly.
        --dry-run        Preview team changes without writing

  DOCTOR OPTIONS
    -o, --output <dir>   Workspace folder (default: the current folder, or the nearest workspace above it)
        --fix            Put back missing files and folders where possible
        --dry-run        Preview repairs without writing. Requires --fix.
        --json           Print the checkup result as JSON

    Doctor checks without writing by default. It exits with status 1 when anything is marked FIX.

  GLOBAL OPTIONS
        --example-config Print an example config and exit. Use on its own.
    -v, --version        Print the version and exit. Use on its own.
    -h, --help           Show this help

  TEAM STYLES
    weekly   One weekly meeting, quarterly priorities, weekly numbers.
             Fits most owner-led businesses.
    growth   Adds a daily check-in, a monthly review and a money page.
             Fits a business with managers and several teams.
    goals    Two or three goals a quarter and one short weekly check-in.
             The lightest option.

  EXAMPLES
    # Let your AI assistant walk you through it
    ${RUN} guide

    # Answer the questions yourself
    ${RUN} --output ./my-business

    # See the plan first
    ${RUN} --dry-run --output ./my-business

    # Add a team later
    ${RUN} add-team --team weekly --output ./my-business

    # Check a workspace, then repair what is missing
    ${RUN} doctor --output ./my-business
    ${RUN} doctor --fix --dry-run --output ./my-business
    ${RUN} doctor --fix --output ./my-business

    # No questions (scripts)
    ${RUN} --example-config > workspace.json
    ${RUN} --config workspace.json

  Docs: https://github.com/prosulum/ownerfold
`;
