// Guards on the words that ship: no em or en dashes, none of the terms other
// companies claim for their business systems, and nothing left unfilled.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

import { scaffold } from '../src/scaffold.js';
import { setupGuide } from '../src/guide.js';
import { HELP } from '../src/help.js';
import { TEAM_STYLES } from '../src/team.js';
import { tmp, sampleConfig, walk, read, REPO } from './helpers.js';

// The names other companies use for their own programs, meetings and tools.
// A way of running a business is free for anyone to use. Their names are theirs,
// so nothing ownerfold ships uses them. Hashes keep the names out of this
// repository too. To add a term,
// pass its lowercase, space-separated words to this command:
// node -e "console.log(require('node:crypto').createHash('sha256').update(process.argv[1]).digest('hex'))" 'words here'
const CLAIMED_TERMS = new Set([
  '16149626b0365e04a9a52d02e17ca8aeb63680b9f5ee2ba334b0b1a38a833cfe',
  '8fc9098b42744526c1e175ac1626f6e5b46b49219db640f01331254f262418b6',
  '6f46b4f3617b527966e99fbe30737e322f6df43948cedeadd9a0d49c24f66740',
  '350a770c0ec9f353e1a5629895f374fdaa299876c3870c03feb60eb4a3769d94',
  'f6056ef7890a99494c34951817c2ed4fd3608a8488ef0ae6f2afac93ed76854e',
  'e94110d6680ec4422985c46900b606c97de31b4daf0a7ba523356a794adde2bb',
  '332ae32df0414effec01ee254beed574099b5516e37d6ad640944a67c69dd37b',
  '1dbd550e5f9c65cb5c63af3962491a66d7f9e30fac3b05a6e901d7f6e8f20399',
  'ff10b4535453c7fc9736d9962090b181184546dab010f2c9fe23e9eb9f13b4f0',
  '034cf47ddc194b67456ca2535dfbbcccd420b308b9cee5518b75fd98124b57f8',
  '23466067f626bf8a3ae1a39cdf81f31303220b331b5064c6e00662dcc34deaaf',
  '215c5900d7beac9af54e262003b1e747d920120231314f91e72ab3241fc5e3ce',
  '2b8644e24f72dbea9f07b372550ee4d051f02517c07db4c14dfe3ee14e6d892a',
  '168196d133817ed25c3fe0bf9a5254309ab899daa622e81d3ead0daf0eb33def',
  '8fad3e916b98df98caa7f0e95f9920cc0b3fc997b0518b6490157602bb072af8',
  '9959ef1f6873f6afb1ad8695a4604c6b4450ed9c0d41e63719198e0b2dcf1ef8',
  'a6f66e7ff5ee36b7e55e31703d05f0771c7d9bfde50d83bebde1f64d5dc481e7',
  '1d2782a226a1daf5f69e17febe426c16ef5dbafa45af75681d8ac71f2a75dbe6',
  '2314893f522e2086bb27b7bb341672681b7a699d7e5b226c0fe7c1472cb684c8',
  '43698b6682f3b5fda8e847900af213e39c04ca48a21f17ab59ec3e5cc9a0290a',
  'd5fe8b2d917628800a665795334830748a94588ab27044a846b25518af2b0843',
  'ac8c6e9fccfc2f9ef3f0d58ae78da4608f49f41d58e0887265aa17f8a2a2086e',
  '18b85469ceeed1e1268ee21d752ebcc86265d9fb984e257081ba29f721e50412',
  '11c7f007a3dcc88e1a3b7f7b014f22bc5f9ea04af9bf8f936a712e684174a280',
  '92caa838f138d5179e7643f66f1de3e57939823cb150ce6218f37010e1748787',
  '5d2c13d6f9fa421125a9f55e56fd0e4df9319ef30087f8f4675cd6f05135f397',
  '2530aa222c31f46dda5c7f589aeb063ad0e7c3be5fb0dd8e23bb38f620366c90',
  '2f2a777499082e77cbf3f7cbb59618ba6826341d029277b2b4c57c2cb108246c',
  '956ff546494425aa0dc1f0f12bee78576782c345acc3fde868e3d3e37e0b62bc',
  '6b36b8ad3a2f204f55f2de9020a88e73f5a7a2b8d40d279641e1fb8b568690de',
  '087efba04a4926856fd93a2260fdb2e81788dd371551a35aec47d67459b9f91e',
  '184f0a35359ac1b22363351854594f6461d7d73076d297422a56b1e0d60c9ebd',
  'b018d7f24cea0c6f0d2bcdc657a68b468b412c9805a6665260c14f27c9ea4595',
  '393d7ffd18636f46c53c29e1f080d02da9f52b6659f3e2f7e4f5108bc2ae0fb0',
  '85e96bb3d5790e6084c781a46618a3f42ac8811554de3de0675946a96156049a',
  '2249476332138d1ed3ea3dc61ccc61e6a1640872b423b0f708f919433b988aba',
  'b59e8ffb3594662e633cd53407a5ef890f4934bdda48f7d0b3b9b7f205602f96',
  '26e5303a8362896184c218e9bbb1f2ab537036ad3e2262e2da50fccff4a5d0e9',
  'fabb47c8c60043cd6348beb1c3907d82fe0725f0c291050b6e8e455e26f91d64',
  '28ee793c0f72d1d49c61351ca6c4ee4cc18937554fc3711530a04cdfb9cf6aa2',
  '0d6dc79e523921f370d1f4a998723299e72ef567b5ee660703b326c60381a846',
  'a7c85e04eacc24e439f26f2cf2c460e9f8e0c6b1d8576c22dc296f69d33dd566',
  '3a64dcdfbd0dd050cc2f225d5c6fd3e58fc052881cddcf954512437342ca1f41',
]);

const PUBLISHER_TERMS = new Set([
  'b0f82f387a32630a0468b29d2650b064e25a4cf497c0a97a4ea969645d00f3e3',
  'da3dc73d4c77bbfb2232b14dd348f7f1e02df24c0542bd14655b0568e3894acf',
  'e323c389c7991c5796391b61a0c6fca3df037f7b5d0475ccbd5ffea21a6630a8',
  '0488ad8b019cbaa0d92ae7a7dc695ae574b8a2d0e339960f062afec830d59d36',
  '782cf01cd511ce47682606ff4d043f1fdafa10e9e6a66a31180ac61b4ba0b5f6',
  '0f9a79acd620eca491493e9f03e2137d3a8ba1615a3953010d1cfb876eb2471e',
  '516382d040a9c4df1f5e8d80c19f9ab3e1311bf623e9ffc70cc43d92cdda9050',
]);

function hash(words) {
  return createHash('sha256').update(words).digest('hex');
}

function matchingLine(text, terms) {
  const window = [];
  for (const [index, line] of text.split('\n').entries()) {
    const words = line.toLowerCase().replace(/['’]|(?<=\w)_(?=\w)/g, '').match(/[\p{L}\p{M}\p{N}]+/gu) || [];
    for (const word of words) {
      window.push({ word, line: index + 1 });
      if (window.length > 4) window.shift();
      let phrase = '';
      for (let i = window.length - 1; i >= 0; i--) {
        phrase = phrase ? window[i].word + ' ' + phrase : word;
        if (terms.has(hash(phrase))) return window[i].line;
      }
    }
  }
  return 0;
}

function checkTerms(file, text, terms) {
  const line = matchingLine(text, terms);
  if (line) assert.fail(`${file}:${line}`);
}

const DASHES = /[\u2013\u2014]/;

function shippedFiles() {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
  const out = [];
  for (const entry of pkg.files) {
    const full = path.join(REPO, entry);
    if (fs.statSync(full).isDirectory()) out.push(...walk(full).map((f) => `${entry}/${f}`));
    else out.push(entry);
  }
  return out;
}

async function generated(visit) {
  const texts = {};
  const layouts = [
    ...['none', ...Object.keys(TEAM_STYLES)].map((style) => [style, style, {}]),
    ['vps', 'none', { hasVps: true, vpsHost: 'localhost' }, { sync: 'Dropbox', git: false }],
    ['local', 'none', { hasLocalServer: true, localServerName: 'Office Mac' }, { sync: null, git: true }],
    ['both', 'growth', { hasVps: true, vpsHost: 'localhost', hasLocalServer: true, localServerName: 'Office Mac' }],
  ];
  for (const [layout, style, infra, keeping] of layouts) {
    const root = tmp();
    await scaffold(sampleConfig({
      outputDir: root,
      team: style,
      departments: ['marketing', 'sales', 'operations', 'finance', 'hr', 'customer-success', 'product', 'engineering', 'networking', 'field-crew'],
      infra,
    }), { keeping });
    for (const f of walk(root)) {
      const text = read(root, f);
      texts[`${layout}:${f}`] = text;
      if (visit) visit(root, f, text, layout);
    }
  }
  texts.guide = await setupGuide();
  texts.help = HELP;
  return texts;
}

test('nothing that ships contains an em dash or an en dash', async () => {
  for (const f of [...shippedFiles(), 'package.json', 'CONTRIBUTING.md']) {
    const text = fs.readFileSync(path.join(REPO, f), 'utf8');
    const line = text.split('\n').find((l) => DASHES.test(l));
    assert.equal(line, undefined, `${f}: ${line}`);
  }
  for (const [name, text] of Object.entries(await generated())) {
    const line = text.split('\n').find((l) => DASHES.test(l));
    assert.equal(line, undefined, `${name}: ${line}`);
  }
});

test('generated files, the guide and the templates use none of the terms other systems claim', async () => {
  for (const [name, text] of Object.entries(await generated())) {
    checkTerms(name, text, CLAIMED_TERMS);
  }
  const testFiles = walk(path.join(REPO, 'test')).map((f) => 'test/' + f);
  for (const f of new Set([...shippedFiles(), ...testFiles, 'README.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'package.json'])) {
    checkTerms(f, fs.readFileSync(path.join(REPO, f), 'utf8'), CLAIMED_TERMS);
  }
});

test('generated files carry nothing from the publisher', async () => {
  for (const [name, text] of Object.entries(await generated())) {
    // --help names the project's home page, which is the one place the publisher appears.
    if (name === 'help') continue;
    checkTerms(name, text, PUBLISHER_TERMS);
  }
  for (const f of shippedFiles().filter((f) => f.startsWith('templates/'))) {
    checkTerms(f, fs.readFileSync(path.join(REPO, f), 'utf8'), PUBLISHER_TERMS);
  }
});

test('the package ships with no dependencies and no install scripts', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.optionalDependencies, undefined);
  for (const hook of ['preinstall', 'install', 'postinstall', 'prepare']) assert.equal(pkg.scripts[hook], undefined);
  for (const f of shippedFiles().filter((f) => f.endsWith('.js'))) {
    const text = fs.readFileSync(path.join(REPO, f), 'utf8');
    for (const m of text.matchAll(/from '([^']+)'/g)) {
      assert.ok(m[1].startsWith('node:') || m[1].startsWith('.'), `${f} imports ${m[1]}`);
    }
    assert.ok(!/\b(fetch|https?\.request|child_process)\b/.test(text), `${f} must not reach the network or start programs`);
  }
});

test('storage detection only reads local paths, environment and disk', () => {
  const source = fs.readFileSync(path.join(REPO, 'src/keeping.js'), 'utf8');
  for (const banned of ['child_process', 'node:net', 'node:http', 'node:https', 'node:dns', 'fetch(']) {
    assert.ok(!source.includes(banned), banned);
  }
});

test('every generated file is plain, complete text', async () => {
  for (const [name, text] of Object.entries(await generated())) {
    assert.ok(!/\{\{\w+\}\}/.test(text), `${name} has an unfilled placeholder`);
    assert.ok(!/\bundefined\b|\[object Object\]|\bNaN\b/.test(text), `${name} has a broken value`);
    assert.ok(!/[“”‘’]/.test(text), `${name} has curly quotes`);
    assert.ok(text.endsWith('\n'), `${name} must end with a newline`);
  }
});

test('the README documents every command, option and team style', () => {
  const readme = fs.readFileSync(path.join(REPO, 'README.md'), 'utf8');
  for (const word of ['guide', 'add-team', 'doctor', '--team', '--config', '--dry-run', '--force', '--fix', '--json', 'Weekly', 'Growth', 'Goals']) {
    assert.ok(readme.includes(word), `README is missing ${word}`);
  }
  const major = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8')).version.split('.')[0];
  assert.ok(readme.includes(`npx ownerfold@${major} guide`));
});

test('every generated relative path resolves in every team and hosting layout', async () => {
  const missing = new Map();
  await generated((root, file, text, style) => {
    for (const match of text.matchAll(/(?<!`)`([^`\n]+)`(?!`)/g)) {
      // A backticked prompt may contain a path in the middle of a sentence.
      const words = match[1].split(/\s+/);
      for (const word of words) {
        const token = word.replace(/[,:;.!?]+$/, '');
        if (/YYYY-MM|<[^>]+>|\[[^\]]+\]|[*?]/.test(token)) continue;
        if (token.startsWith('~/') || path.isAbsolute(token) || token.includes('://')) continue;
        if (!token.includes('/') && !/\.[\w-]+$/u.test(token)) continue;
        const rooted = /^(?:_system|company|departments|products|projects|team)\//.test(token) ||
          ['AGENTS.md', 'PROJECT-REGISTRY.md'].includes(token);
        const base = rooted ? root : path.dirname(path.join(root, file));
        const target = path.resolve(base, token);
        if (target.startsWith(root + path.sep) && fs.existsSync(target)) continue;
        // The setup page lists the team's steps in every workspace. They apply once a team folder exists.
        if (file === '_system/setup.md' && token.startsWith('../team/') && !fs.existsSync(path.join(root, 'team'))) continue;
        const key = `${file} -> ${token}`;
        if (!missing.has(key)) missing.set(key, new Set());
        missing.get(key).add(style);
      }
    }
  });
  assert.equal(missing.size, 0, [...missing].map(([key, styles]) => `${key} (${[...styles].join(', ')})`).join('\n'));
});

test('setup is guided: every workspace has the setup page, and no page asks the owner to remember a phrase', async () => {
  await generated((root, file, text, style) => {
    if (file === '_system/setup.md') {
      const steps = ['Team kickoff', 'Team schedule', 'The business in your words', 'An AI team'];
      assert.equal(text.match(/^\| .+ \| (?:open|done|never) \|$/gm).length, steps.length, style);
      for (const step of steps) {
        assert.ok(text.includes(`| ${step} |`), `${style}: ${step} row`);
        assert.ok(text.includes(`### ${step}\n`), `${style}: ${step} section`);
      }
      for (const rule of ['**Last offer:** none yet', 'fewer than seven days ago', "don't remind me", 'Give the owner no phrase to remember', 'In a scheduled job']) {
        assert.ok(text.includes(rule), `${style}: ${rule}`);
      }
    }
    if (file === 'AGENTS.md') assert.match(text, /^\*\*Setup:\*\* when the owner is in the conversation, open `_system\/setup\.md`/m, style);
    assert.doesNotMatch(text, /say: \*\*"|Tell your AI: \*\*"|Say 'set up the team schedule'/, `${style}: ${file}`);
    if (file === 'team/schedule/kickoff.md') {
      assert.ok(text.includes('write `done` next to Team kickoff'), style);
      assert.ok(text.includes('that starts "Kickoff done"'), style);
      assert.ok(text.includes('**What do you sell, and to whom?**'), style);
      assert.ok(text.includes('follow "How to set it up" in `README.md`'), style);
    }
    if (file === 'team/schedule/README.md') assert.ok(text.includes('write `done` next to Team schedule'), style);
    if (file === 'team/START-HERE.md') assert.ok(text.includes('Open this folder in your AI tool and say hello.'), style);
  });
});

test('the word guard matches whole normalized phrases and reports their first line', () => {
  const words = new Set([hash('sample'), hash('owners blue file folder')]);
  assert.equal(matchingLine('samples', words), 0);
  assert.equal(matchingLine('First line.\n(SaMpLe)', words), 2);
  assert.equal(matchingLine("Intro\nOwner's blue-file\nfolder", words), 2);
});

test('commands in source, templates and README use the current package major', () => {
  const major = JSON.parse(read(REPO, 'package.json')).version.split('.')[0];
  for (const f of [...walk(path.join(REPO, 'src')).map((f) => 'src/' + f),
    ...walk(path.join(REPO, 'templates')).map((f) => 'templates/' + f), 'README.md']) {
    for (const match of read(REPO, f).matchAll(/\bnpx ownerfold@(\d+)\b/g)) {
      assert.equal(match[1], major, f);
    }
  }
});

test('temporary workspaces are removed on process exit', () => {
  const script = "import { tmp } from './test/helpers.js'; console.log(tmp())";
  const folder = execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: REPO, encoding: 'utf8' }).trim();
  assert.equal(fs.existsSync(folder), false);
});

test('generated team tables use the headers and statuses the checkup reads', async () => {
  const pages = await generated();
  const header = (page, row) => assert.ok(pages[page].split('\n').includes(row), page);
  header('goals:team/goals.md', '| Measure | Owner | Start | Target | Now | Outlook | Updated |');
  for (const style of Object.keys(TEAM_STYLES)) {
    header(style + ':team/for-owner.md', '| Asked | Decision needed | Options | Recommendation and why | Answer | Carried out |');
    if (style === 'goals') continue;
    header(style + ':team/issues.md', '| Opened | What is wrong (one sentence) | What it costs | Raised by | Owner | Status | Decision and next step |');
    header(style + ':team/numbers.md', '| Number | Owner | Goal |');
    for (const status of ['on track', 'off track', 'done', 'dropped']) {
      assert.ok(pages[style + ':team/priorities.md'].includes(`\`${status}\``));
    }
  }
});

test('README commands pin the major and every template gets the command from RUN', () => {
  const major = JSON.parse(read(REPO, 'package.json')).version.split('.')[0];
  for (const command of read(REPO, 'README.md').matchAll(/\bnpx ownerfold\b(@\d+)?/g)) {
    assert.equal(command[1], '@' + major);
  }
  for (const file of walk(path.join(REPO, 'templates'))) {
    assert.ok(!read(REPO, 'templates/' + file).includes('ownerfold@'), file);
  }
});
