import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { gatherConfig, confirm, chooseTeamStyle } from './prompts.js';
import {
  normalizeConfig,
  normalizeOutputDir,
  validateConfig,
  loadConfigFile,
  exampleConfig,
  TEAM_STYLE_IDS,
} from './config.js';
import { scaffold, addTeam, requireWorkspace, workspaceExists } from './scaffold.js';
import { runDoctor } from './doctor.js';
import { setupGuide } from './guide.js';
import { describePlan, printResult, printDryRun, printTeamAdded, printDoctor } from './report.js';
import { HELP, getVersion, RUN } from './help.js';
import { TEAM_STYLES } from './team.js';
import { c, MISSING_WORKING_FOLDER, openPrompt, quotePath } from './ui.js';

const OPTIONS = {
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
  output: { type: 'string', short: 'o' },
  config: { type: 'string' },
  team: { type: 'string' },
  'dry-run': { type: 'boolean' },
  force: { type: 'boolean', short: 'f' },
  yes: { type: 'boolean', short: 'y' },
  fix: { type: 'boolean' },
  json: { type: 'boolean' },
  'example-config': { type: 'boolean' },
};

const COMMAND_OPTIONS = {
  init: ['output', 'team', 'config', 'dry-run', 'yes', 'force'],
  'add-team': ['output', 'team', 'dry-run'],
  doctor: ['output', 'fix', 'json', 'dry-run'],
  guide: [],
  help: [],
};
const GLOBAL_OPTIONS = ['help', 'version', 'example-config'];

/** Parse argv and check option values before dispatching a command. */
function parse(args) {
  const parsed = parseArgs({ args, options: OPTIONS, allowPositionals: true, tokens: true, strict: false });
  const help = `\n  Run ${RUN} --help to see available options.`;
  const seen = new Map();
  for (const token of parsed.tokens) {
    if (token.kind !== 'option') continue;
    const { name, rawName, value, inlineValue } = token;
    if (!Object.hasOwn(OPTIONS, name)) throw new Error(`Unknown option '${rawName}'.${help}`);
    if (OPTIONS[name].type === 'boolean' && value !== undefined) {
      throw new Error(`Option '${rawName}' does not take a value.${help}`);
    }
    if (OPTIONS[name].type === 'string') {
      if (value === undefined || (!inlineValue && value.startsWith('-') && value.length > 1)) {
        throw new Error(`Give a value after ${rawName}.${help}`);
      }
    }
    if (seen.has(name) && seen.get(name) !== value) {
      throw new Error(`--${name} was given different values. Use one value.`);
    }
    seen.set(name, value);
  }
  return parsed;
}

/** Read the optional `--team` style. */
function styleOption(values, { allowNone }) {
  const raw = values.team;
  if (raw === undefined) return undefined;
  const style = String(raw).toLowerCase().trim();
  if (!style) throw new Error('Give a team style after --team: weekly, growth, goals or none.');
  const allowed = allowNone ? TEAM_STYLE_IDS : Object.keys(TEAM_STYLES);
  if (!allowed.includes(style)) {
    throw new Error(`Unknown team style: ${raw}\n  Choose one of: ${allowed.join(', ')}`);
  }
  return style;
}

async function checkOutputPath(root) {
  const entry = await fs.stat(root).catch((error) => {
    // Each command still handles missing, inaccessible and blocked directories.
    if (error.code === 'ELOOP') throw error;
  });
  if (entry?.isFile()) {
    throw new Error(`${quotePath(root)} is a file. Give the folder that holds the workspace.`);
  }
  return entry?.isDirectory() === true;
}

async function commandWorkspace(values, command) {
  const start = values.output ?? process.cwd();
  if (values.output !== undefined) {
    const isDirectory = await checkOutputPath(start);
    if (!isDirectory || command === 'add-team') return start;
  }
  try {
    if (await workspaceExists(start)) return start;
  } catch {
    return start; // Let the command report the inaccessible workspace.
  }
  const realStart = await fs.realpath(start);
  const home = await fs.realpath(os.homedir()).catch(() => os.homedir());
  // A start above home is already past the home boundary for this search.
  const homeFromStart = path.relative(realStart, home);
  if (homeFromStart && !path.isAbsolute(homeFromStart) &&
      homeFromStart !== '..' && !homeFromStart.startsWith(`..${path.sep}`)) return start;
  for (let dir = realStart; dir !== home && dir !== path.dirname(dir); ) {
    dir = path.dirname(dir);
    const found = await workspaceExists(dir).catch(() => null);
    if (found === null) return start;
    if (found) {
      // A workspace above the start is used only when it belongs to the person running the command.
      if (typeof process.getuid === 'function' && (await fs.stat(dir)).uid !== process.getuid()) return start;
      const verb = command === 'doctor' ? 'Checking' : 'Using';
      const stream = values.json ? process.stderr : process.stdout;
      stream.write(`  ${verb} the workspace at ${quotePath(dir)}.\n`);
      return dir;
    }
  }
  return start;
}

async function runInit(values, { input, output }) {
  if (values.output !== undefined) await checkOutputPath(values.output);
  const dryRun = Boolean(values['dry-run']);
  const force = Boolean(values.force);
  const style = styleOption(values, { allowNone: true });

  let config;
  if (values.config !== undefined) {
    config = await loadConfigFile(values.config, style);
    if (values.output !== undefined) config.outputDir = values.output;
    else await checkOutputPath(path.resolve(config.outputDir));
  } else {
    if (!input.isTTY) {
      throw new Error(
        'Setup asks a few questions, so it needs a terminal.\n' +
          '  Two ways to run it without one:\n' +
          `    ${RUN} guide                           # let your AI assistant walk you through it\n` +
          `    ${RUN} --example-config > workspace.json   # or fill in a file, then:\n` +
          `    ${RUN} --config workspace.json`
      );
    }
    const io = openPrompt(input, output);
    try {
      config = normalizeConfig(await gatherConfig({ outputDir: values.output, team: style }, io));
      const errors = validateConfig(config);
      if (errors.length) throw new Error(`Invalid input:\n  - ${errors.join('\n  - ')}`);
      if (values.output === undefined) await checkOutputPath(path.resolve(config.outputDir));
      if (!dryRun && !values.yes && !(await confirmInit(config, force, io))) return 0;
    } finally {
      io.close();
    }
  }

  if (dryRun) {
    printDryRun(await scaffold(config, { dryRun: true, force }), config);
    return 0;
  }

  printResult(await scaffold(config, { force }), config);
  return 0;
}

async function confirmInit(config, force, io) {
  const preview = await scaffold(config, { dryRun: true, force });
  console.log(c.bold('\n  Here is what will be created\n'));
  console.log(describePlan(config, preview.root, preview.style, preview.keeping, preview.keptMapText));
  if (preview.kept.length) {
    console.log(c.gray(`\n  ${preview.kept.length} file(s) are already there and will be left as they are.`));
  }
  if (preview.overwritten.length) {
    console.log(c.red(`\n  ${preview.overwritten.length} existing file(s) will be REPLACED because of --force.`));
  }
  console.log('');
  const accepted = await confirm('Create it?', true, io);
  if (!accepted) console.log(c.gray('\n  Cancelled. Nothing was written.\n'));
  return accepted;
}

async function runAddTeam(values, { input, output }) {
  const root = await commandWorkspace(values, 'add-team');
  let style = styleOption(values, { allowNone: false });

  if (!style) {
    if (values.output !== undefined) await requireWorkspace(root);
    if (!input.isTTY) {
      throw new Error(`Say which style to add: --team ${Object.keys(TEAM_STYLES).join(' | ')}`);
    }
    const io = openPrompt(input, output);
    try {
      style = await chooseTeamStyle(io.ask);
    } finally {
      io.close();
    }
  }

  const dryRun = Boolean(values['dry-run']);
  printTeamAdded(await addTeam(root, style, { dryRun }), dryRun);
  return 0;
}

async function runDoctorCommand(values) {
  const root = await commandWorkspace(values, 'doctor');
  const dryRun = Boolean(values['dry-run']);
  const report = await runDoctor(root, { fix: Boolean(values.fix), dryRun });
  if (values.json) console.log(JSON.stringify(report, null, 2));
  else printDoctor(report, dryRun);
  return report.healthy ? 0 : 1;
}

/**
 * Main CLI entry. Resolves with an exit code (0 unless the doctor found
 * something to fix), throws on failure. The bin wrapper maps both to the process.
 *
 * @param {string[]} args  process.argv.slice(2)
 * @param {object} [streams] streams for terminal setup and the team prompt
 * @returns {Promise<number>}
 */
export async function main(args, { input = process.stdin, output = process.stdout } = {}) {
  const { values, positionals } = parse(args);
  if (positionals[0] === 'help' && positionals.length === 2) {
    positionals.shift();
    values.help = true;
  }

  const unknown = positionals.filter((p) => !Object.hasOwn(COMMAND_OPTIONS, p));
  if (unknown.length || positionals.length > 1) {
    throw new Error(
      `Unknown command: ${(unknown.length ? unknown : positionals).join(' ')}\n  Run ${RUN} --help to see available commands.`
    );
  }

  const command = positionals[0] || 'init';
  if (command === 'help') values.help = true;
  for (const flag of Object.keys(values)) {
    if (GLOBAL_OPTIONS.includes(flag) || COMMAND_OPTIONS[command].includes(flag)) continue;
    const owners = Object.keys(COMMAND_OPTIONS).filter((name) => COMMAND_OPTIONS[name].includes(flag));
    throw new Error(`--${flag} is available with ${owners.join(', ')}. You ran ${command}.`);
  }
  if (command === 'doctor' && values['dry-run'] && !values.fix) {
    throw new Error(`doctor --dry-run needs --fix. Use ${RUN} doctor --fix --dry-run to preview repairs.`);
  }
  for (const flag of GLOBAL_OPTIONS) {
    if (!values[flag]) continue;
    if (Object.keys(values).length > 1 || (flag !== 'help' && positionals.length)) {
      const allowed = flag === 'help' ? 'by itself or with a command name' : 'on its own';
      throw new Error(`Use --${flag} ${allowed}.`);
    }
  }

  if (values.help) {
    console.log(HELP);
    return 0;
  }
  if (values.version) {
    console.log(await getVersion());
    return 0;
  }
  if (values['example-config']) {
    console.log(JSON.stringify(exampleConfig(), null, 2));
    return 0;
  }

  if (command === 'guide') {
    console.log(await setupGuide());
    return 0;
  }
  // Check the working folder even when all supplied paths are absolute.
  const cwd = process.cwd();
  await fs.stat(cwd).catch((error) => {
    // On some systems cwd() can still return the name of a removed directory.
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') throw new Error(MISSING_WORKING_FOLDER);
    throw error;
  });
  if (values.output !== undefined) {
    values.output = path.resolve(cwd, normalizeOutputDir(values.output));
  }
  if (command === 'add-team') return runAddTeam(values, { input, output });
  if (command === 'doctor') return runDoctorCommand(values);
  return runInit(values, { input, output });
}
