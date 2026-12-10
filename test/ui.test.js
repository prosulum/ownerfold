import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';

import { Cancelled, colorEnabled, filesystemError, openPrompt, parseYesNo, parseList, quotePath } from '../src/ui.js';
import { gatherConfig, parseStyle, confirm, chooseTeamStyle } from '../src/prompts.js';
import { normalizeConfig, validateConfig } from '../src/config.js';

/** A stand-in for the terminal: answers come from a list, in order. */
function script(answers) {
  const asked = [];
  const queue = [...answers];
  return {
    asked,
    ask: async (question, { def = '' } = {}) => {
      asked.push(question);
      if (!queue.length) throw new Error(`No scripted answer for: ${question}`);
      return queue.shift() || def;
    },
  };
}

async function quiet(fn, messages) {
  const log = console.log;
  console.log = (...args) => { messages?.push(args.join(' ')); };
  try {
    return await fn();
  } finally {
    console.log = log;
  }
}

test('color follows NO_COLOR, FORCE_COLOR and whether output is a terminal', () => {
  assert.equal(colorEnabled({}, { isTTY: true }), true);
  assert.equal(colorEnabled({}, { isTTY: false }), false);
  assert.equal(colorEnabled({ NO_COLOR: '1' }, { isTTY: true }), false);
  assert.equal(colorEnabled({ NO_COLOR: '' }, { isTTY: true }), true);
  assert.equal(colorEnabled({ FORCE_COLOR: '1' }, { isTTY: false }), true);
  assert.equal(colorEnabled({ TERM: 'dumb' }, { isTTY: true }), false);
});

test('yes/no and list answers are read the way a person types them', () => {
  assert.equal(parseYesNo('Y'), true);
  assert.equal(parseYesNo(' yes '), true);
  assert.equal(parseYesNo('n', true), false);
  assert.equal(parseYesNo('', true), true);
  assert.equal(parseYesNo('maybe', false), null);
  assert.equal(parseYesNo('maybe', true), null);
  assert.deepEqual(parseList('marketing, sales;  ops\n finance,,'), ['marketing', 'sales', 'ops', 'finance']);
  assert.deepEqual(parseList(''), []);
});

test('the prompt consumes every pasted line in order, even after EOF', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const prompt = openPrompt(input, output);
  const first = prompt.ask('First?');
  input.end(' one \r\n\r\nthree');
  assert.equal(await first, 'one');
  assert.equal(await prompt.ask('Second?', { def: 'two' }), 'two');
  assert.equal(await prompt.ask('Third?'), 'three');
  await assert.rejects(prompt.ask('One more?'), Cancelled);
});

test('EOF cancels a question waiting for an answer', async () => {
  const input = new PassThrough();
  const prompt = openPrompt(input, new PassThrough());
  const answer = prompt.ask('First?');
  input.end();
  await assert.rejects(answer, Cancelled);
});

test('a style can be named or picked by number', () => {
  assert.equal(parseStyle('Weekly'), 'weekly');
  assert.equal(parseStyle('2'), 'growth');
  assert.equal(parseStyle('3'), 'goals');
  assert.equal(parseStyle('7'), null);
  assert.equal(parseStyle('matrix'), null);
  assert.equal(parseStyle('0x2'), null);
  assert.equal(parseStyle(' ', 'weekly'), 'weekly');
});

test('pressing Enter through setup gives folders only, four areas, and a folder named after the business', async () => {
  const io = script(['', 'Acme Robotics', 'We build robots.', '', '', '', '']);
  const config = normalizeConfig(await quiet(() => gatherConfig({}, io)));
  assert.deepEqual(validateConfig(config), []);
  assert.equal(config.team.style, 'none');
  assert.deepEqual(config.departments, ['marketing', 'sales', 'operations', 'finance']);
  assert.equal(config.outputDir, './acme-robotics');
  assert.equal(io.asked.length, 7, 'setup asks seven short questions when no team is wanted');
});

test('saying yes to the team asks one more question and defaults to weekly', async () => {
  const io = script(['Dana', 'Acme', 'Robots.', 'sales, service', 'PickBot, Repairs', 'yes', '', './here']);
  const config = normalizeConfig(await quiet(() => gatherConfig({}, io)));
  assert.equal(config.owner, 'Dana');
  assert.equal(config.team.style, 'weekly');
  assert.deepEqual(config.departments, ['sales', 'service']);
  assert.deepEqual(config.products.map((p) => p.slug), ['pickbot', 'repairs']);
  assert.equal(io.asked.length, 8);
});

test('answers given on the command line are not asked again', async () => {
  const io = script(['', 'Acme', 'Robots.', '', '']);
  const config = normalizeConfig(await quiet(() => gatherConfig({ outputDir: './x', team: 'goals' }, io)));
  assert.equal(config.team.style, 'goals');
  assert.equal(config.outputDir, './x');
  assert.equal(io.asked.length, 5);
});

test('a required answer is asked again, then setup stops', async () => {
  const io = script(['', '', '', '']);
  await assert.rejects(() => quiet(() => gatherConfig({}, io)), /needs an answer/);
});

test('setup asks again immediately for overlong answers', async () => {
  const longName = 'x'.repeat(81);
  const longDescription = 'x'.repeat(1001);
  const io = script([
    longName, '', longName, 'Acme', longDescription, 'Robots.',
    longName, 'Sales', longName, 'PickBot',
  ]);
  const messages = [];
  const preset = { outputDir: './workspace', team: 'none' };
  const config = normalizeConfig(await quiet(() => gatherConfig(preset, io), messages));
  assert.deepEqual(io.asked, [
    ...Array(2).fill('Your first name (optional):'),
    ...Array(2).fill('What is the business called?'),
    ...Array(2).fill('What does it do, in a sentence?'),
    ...Array(2).fill('Main areas of the business:'),
    ...Array(2).fill('What do you sell? Names, separated by commas (optional):'),
  ]);
  assert.equal(messages.filter((line) => line.trim() === 'That is too long. Use 80 characters or fewer.').length, 4);
  assert.ok(messages.some((line) => line.trim() === 'That is too long. Use 1000 characters or fewer.'));
  assert.deepEqual(validateConfig(config), []);
});

test('setup resolves area and product folder errors before asking the next question', async () => {
  const io = script(['', 'Acme', 'Robots.', 'A/B, AB', '🎉', 'Sales', 'X/Y, XY', '!!!', 'PickBot']);
  const messages = [];
  const preset = { outputDir: './workspace', team: 'none' };
  const config = normalizeConfig(await quiet(() => gatherConfig(preset, io), messages));
  const area = 'Main areas of the business:';
  const product = 'What do you sell? Names, separated by commas (optional):';
  assert.deepEqual(io.asked.slice(3), [area, area, area, product, product, product]);
  assert.deepEqual(messages.filter((line) => line.startsWith('    ')).map((line) => line.trim()), [
    '"A/B" and "AB" would share the folder "ab". Give one of them a different name.',
    '"🎉" needs a letter or number. Use a name with at least one.',
    '"X/Y" and "XY" would share the folder "xy". Give one of them a different name.',
    '"!!!" needs a letter or number for its folder name. Add a "slug" such as "smile" for this product.',
  ]);
  assert.deepEqual(config.departments, ['sales']);
  assert.deepEqual(config.products.map((p) => p.slug), ['pickbot']);
});

test('setup cancels after three invalid area lists', async () => {
  const io = script(['', 'Acme', 'Robots.', '!!!', '!!!', '!!!']);
  await assert.rejects(() => quiet(() => gatherConfig({}, io)), Cancelled);
  assert.deepEqual(io.asked.slice(3), Array(3).fill('Main areas of the business:'));
});

test('confirm reads yes and no, with a default', async () => {
  assert.equal(await confirm('Create it?', true, script([''])), true);
  assert.equal(await confirm('Create it?', true, script(['n'])), false);
  assert.equal(await confirm('Create it?', false, script([''])), false);
});

test('setup reprompts for invalid team answers before using a valid choice', async () => {
  const io = script(['', 'Acme', 'Robots.', '', '', 'maybe', 'yes', 'other', '2', './here']);
  const config = normalizeConfig(await quiet(() => gatherConfig({}, io)));
  assert.equal(config.team.style, 'growth');
  assert.equal(io.asked.filter((q) => q === 'Add the AI team now?').length, 2);
  assert.equal(io.asked.filter((q) => q === 'Which style?').length, 2);
});

test('three invalid yes/no replies cancel confirmation', async () => {
  const io = script(['maybe', 'later', 'what?']);
  await assert.rejects(() => quiet(() => confirm('Create it?', true, io)), Cancelled);
  assert.equal(io.asked.length, 3);
});

test('confirmation retries an invalid answer and accepts no', async () => {
  const io = script(['maybe', 'no']);
  assert.equal(await quiet(() => confirm('Create it?', true, io)), false);
  assert.equal(io.asked.length, 2);
});

test('the shared style menu cancels after three invalid replies', async () => {
  const io = script(['4', 'other', 'none']);
  await assert.rejects(() => quiet(() => chooseTeamStyle(io.ask)), Cancelled);
  assert.equal(io.asked.length, 3);
});

test('filesystem errors name the path and offer a single-line remedy', () => {
  for (const [code, action] of [
    ['EACCES', /permissions/],
    ['EPERM', /permissions/],
    ['ENOTDIR', /directory/],
    ['ENAMETOOLONG', /Shorten/],
    ['EEXIST', /Move/],
    ['EROFS', /writable/],
  ]) {
    const message = filesystemError({ cause: { code, path: 'folder/line\nbreak' } });
    assert.ok(message);
    assert.ok(message.includes('"folder/line\\u000abreak"'));
    assert.match(message, action);
    assert.doesNotMatch(message, /\n/);
  }
  assert.equal(filesystemError({ code: 'ENOENT' }), null);
  assert.equal(filesystemError({ code: 'ENOENT', syscall: 'uv_cwd' }),
    'The folder you are in no longer exists. Open a new terminal in an existing folder.');
  assert.equal(filesystemError({ cause: { code: 'ELOOP', path: 'loop' } }),
    'That path is a link that points back to itself.');
  assert.equal(quotePath('C:\\Users\\you\\line\tbreak\u2028or\u2029two'), '"C:\\Users\\you\\line\\u0009break\\u2028or\\u2029two"');
  assert.equal(quotePath('before\u0000\u001f\u007f\u0085after'), '"before\\u0000\\u001f\\u007f\\u0085after"');
  assert.equal(quotePath('line\r\nbreak'), '"line\\u000d\\u000abreak"');
  assert.doesNotMatch(quotePath('line\u0085break'), /[\p{Cc}\u2028\u2029]/u);
});
