// The terminal setup: a few questions, each with an answer you can accept by
// pressing Enter. Everything asked here can be changed later by editing a file.

import { c, Cancelled, parseYesNo, parseList } from './ui.js';
import {
  cleanText, normalizeNamedEntries, slugify, DEFAULT_DEPARTMENTS, TEAM_STYLE_IDS,
  NAME_LIMIT, DESCRIPTION_LIMIT,
} from './config.js';
import { RUN } from './help.js';
import { TEAM_STYLES } from './team.js';

async function askText(ask, question, max, { required = true, keepListMarkers = false } = {}) {
  for (let i = 0; i < 3; i++) {
    const answer = await ask(question);
    if ([...answer].length > max) {
      console.log(c.yellow(`    That is too long. Use ${max} characters or fewer.`));
    } else if (!required || cleanText(answer, max, { keepListMarkers })) {
      return answer;
    } else {
      console.log(c.yellow('    This one is needed. A few words is enough.'));
    }
  }
  if (!required) throw new Cancelled();
  throw new Error('Setup needs an answer to that question. Run it again when you are ready.');
}

/** Turn "weekly", "2", "Growth" and so on into a style id, or null. */
export function parseStyle(answer, def = null) {
  const a = String(answer || '').trim().toLowerCase();
  if (!a) return def;
  const styles = Object.keys(TEAM_STYLES);
  if (styles.includes(a)) return a;
  return styles.find((_, index) => a === String(index + 1)) ?? null;
}

async function askChoice(ask, question, label, parse, hint) {
  for (let i = 0; i < 3; i++) {
    const choice = parse(await ask(question, { def: label }));
    if (choice !== null) return choice;
    console.log(c.yellow(`    ${hint}`));
  }
  throw new Cancelled();
}

function askYesNo(ask, question, def) {
  return askChoice(
    ask, question, def ? 'yes' : 'no', (answer) => parseYesNo(answer, def), 'Enter yes or no.'
  );
}

async function askNames(ask, question, field, options) {
  for (let i = 0; i < 3; i++) {
    const names = parseList(await ask(question, options));
    if (names.some((name) => [...name].length > NAME_LIMIT)) {
      console.log(c.yellow(`    That is too long. Use ${NAME_LIMIT} characters or fewer.`));
      continue;
    }
    try {
      normalizeNamedEntries(names, field, { interactive: true });
      return names;
    } catch (error) {
      console.log(c.yellow(`    ${error.message}`));
    }
  }
  throw new Cancelled();
}

export async function chooseTeamStyle(ask) {
  console.log('');
  Object.values(TEAM_STYLES).forEach((s, i) => {
    console.log(`    ${i + 1}. ${c.bold(s.name.padEnd(7))} ${s.line}`);
    console.log(c.dim(`       ${s.bestFor}`));
  });
  return askChoice(
    ask, 'Which style?', 'weekly', (answer) => parseStyle(answer, 'weekly'),
    'Enter weekly, growth, or goals, or choose 1, 2, or 3.'
  );
}

/**
 * Ask the setup questions.
 * @param {object} preset  answers already given on the command line: { outputDir, team }
 * @param {object} io      the caller's open question session
 * @returns {Promise<object>} raw config for normalizeConfig()
 */
export async function gatherConfig(preset, { ask }) {
  console.log('');
  console.log(c.bold('  Ownerfold'));
  console.log('  A few questions, then you get an organized workspace any AI can use.');
  console.log(c.dim('  Press Enter to accept the answer in [brackets]. You can change anything later.'));
  console.log('');

  const owner = await askText(ask, 'Your first name (optional):', NAME_LIMIT, { required: false });
  const name = await askText(ask, 'What is the business called?', NAME_LIMIT, { keepListMarkers: true });
  const description = await askText(ask, 'What does it do, in a sentence?', DESCRIPTION_LIMIT);

  const departments = await askNames(ask, 'Main areas of the business:', 'departments', {
    def: DEFAULT_DEPARTMENTS.join(', '),
  });
  const productNames = await askNames(ask, 'What do you sell? Names, separated by commas (optional):', 'products');
  const products = productNames.map((name) => ({ name }));

  let style = preset.team;
  if (!TEAM_STYLE_IDS.includes(style)) {
    console.log('');
    console.log('  The folders are the foundation. You can also add an AI team that works');
    console.log('  on a schedule: a chief of staff and a lead for each area, with you deciding.');
    console.log(c.dim(`  You can add it any time later with ${RUN} add-team.`));
    const wantsTeam = await askYesNo(ask, 'Add the AI team now?', false);
    style = wantsTeam ? await chooseTeamStyle(ask) : 'none';
  }

  let outputDir = preset.outputDir;
  if (!outputDir) {
    console.log('');
    const nameSlug = slugify(cleanText(name, NAME_LIMIT, { keepListMarkers: true }));
    outputDir = await ask('Folder to create:', { def: `./${nameSlug || 'workspace'}` });
  }

  return { owner, company: { name, description }, departments, products, team: { style }, outputDir };
}

/** One yes/no question on the caller's prompt session. */
export function confirm(question, def, { ask }) {
  return askYesNo(ask, question, def);
}
