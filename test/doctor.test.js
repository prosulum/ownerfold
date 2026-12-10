import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os, { homedir } from 'node:os';
import path from 'node:path';

import { main } from '../src/cli.js';
import { RUN } from '../src/help.js';
import { addTeam, scaffold } from '../src/scaffold.js';
import { runDoctor, parseTables, daysBetween, routedPaths } from '../src/doctor.js';
import { tmp, sampleConfig, tree, read, exists, run } from './helpers.js';

const messages = (report, level) => report.findings.filter((f) => f.level === level).map((f) => f.message);
const duplicate = (copy) => `Duplicate left by a sync app: "${copy}". Tell your AI: "Merge the duplicate files." It compares both and keeps every line.`;
const possibleDuplicate = (copy, original) => `Possible duplicate: "${copy}" sits next to "${original}". Tell your AI: "Check the possible duplicates." It merges real copies and leaves separate documents alone.`;
const incompleteScan = (scope) => `The scan for ${scope} stopped early, so some folders were not checked. Tell your AI: "Check the large folders for ${scope}, as _system/checkup.md says."`;
const directoryEntries = (entries) => ({ async *[Symbol.asyncIterator]() { yield* entries; } });
const write = (root, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};

function assertExistingTree(root, before) {
  const after = tree(root);
  assert.deepEqual(Object.fromEntries(Object.keys(before).map((rel) => [rel, after[rel]])), before);
}

async function workspace(team = 'none', extra = {}) {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root, team, ...extra }));
  return root;
}

/** Replace the kickoff placeholders so the team looks like one that is running. */
function finishKickoff(root, style) {
  if (style === 'goals') {
    write(root, 'team/goals.md', `# Goals\n\n### Goal 1: Grow\n\n| Measure | Owner | Start | Target | Now | Outlook | Updated |\n|---|---|---|---|---|---|---|\n| Leads a week | Marketing Lead | 10 | 30 | 14 | on pace | 2026-03-02 |\n`);
  } else {
    write(root, 'team/priorities.md', `# Quarterly priorities\n\n| # | Priority | Owner | Due | Status | Note |\n|---|---|---|---|---|---|\n| 1 | Ship the new site | Marketing Lead | 2026-03-31 | on track | |\n`);
    write(root, 'team/numbers.md', `# Weekly numbers\n\n| Number | Owner | Goal | 2026-03-02 | 2026-02-23 |\n|---|---|---|---|---|\n| New leads | Marketing Lead | 20 | 22 | 18 |\n`);
  }
  write(root, 'team/log.md', '# Team log\n\n- 2026-03-03 (Chief of Staff): weekly session done.\n- 2026-02-10 (Setup): installed.\n');
  write(root, `team/meetings/2026-03-02-${style === 'goals' ? 'check-in' : 'weekly'}.md`, '# notes\n');
}

test('a fresh folders-only workspace is healthy', async () => {
  const root = await workspace();
  const report = await runDoctor(root, { today: '2026-02-10' });
  assert.equal(report.healthy, true);
  assert.deepEqual(messages(report, 'fix'), []);
  assert.deepEqual(messages(report, 'look'), []);
  assert.ok(messages(report, 'info').some((m) => m.includes('blank')));
});

test('a folder with no workspace says so and is not repaired into one', async () => {
  const root = tmp();
  const snapshot = tree(root);
  for (const dryRun of [false, true]) {
    const report = await runDoctor(root, { fix: true, dryRun });
    assert.equal(report.healthy, false);
    assert.deepEqual(messages(report, 'fix'), [`No workspace found here. To create one, run: ${RUN} --output "${root}"`]);
    assert.deepEqual(report.fixed, []);
  }
  assert.deepEqual(tree(root), snapshot);
});

test('doctor distinguishes a workspace it cannot read from a missing one', async (t) => {
  const root = await workspace();
  const snapshot = tree(root);
  const denied = Object.assign(new Error('RAW PERMISSION FAILURE'), { code: 'EACCES', path: root });
  const stat = fsp.stat;
  const readdir = fsp.readdir;
  const access = fsp.access;
  for (const [method, original] of [['stat', stat], ['readdir', readdir], ['access', access]]) {
    t.mock.method(fsp, method, (file, ...args) =>
      file === root ? Promise.reject(denied) : original(file, ...args));
  }
  for (const fix of [false, true]) {
    const report = await runDoctor(root, { fix });
    assert.equal(report.healthy, false);
    assert.deepEqual(messages(report, 'fix'), [`Could not read "${root}". Check that you have permission to open it.`]);
    assert.deepEqual(report.fixed, []);
  }
  assert.deepEqual(tree(root), snapshot);
});

test('missing files are found, and --fix puts them back without touching the rest', async () => {
  const root = await workspace('growth');
  write(root, 'company/voice-brand.md', 'my own words');
  fs.rmSync(path.join(root, 'CLAUDE.md'));
  fs.rmSync(path.join(root, 'team/money.md'));
  fs.rmSync(path.join(root, 'departments/sales/output'), { recursive: true });

  const snapshot = tree(root);
  const before = await runDoctor(root, { today: '2026-02-10' });
  assert.equal(before.healthy, false);
  assert.ok(messages(before, 'fix').includes('Missing file: "CLAUDE.md"'));
  assert.ok(messages(before, 'fix').includes('Missing file: "team/money.md"'));
  assert.deepEqual(before.findings.find((f) => f.message.includes('departments/sales/output/')), {
    level: 'fix', message: 'Missing folder: "departments/sales/output/"', fixable: true,
  });
  assert.deepEqual(tree(root), snapshot);

  const preview = await runDoctor(root, { fix: true, dryRun: true, today: '2026-02-10' });
  assert.ok(preview.fixed.includes('would put back CLAUDE.md'));
  assert.ok(preview.fixed.includes('would put back departments/sales/output/'));
  assert.deepEqual(tree(root), snapshot);
  assert.ok(!exists(root, 'departments/sales/output'));

  const after = await runDoctor(root, { fix: true, today: '2026-02-10' });
  assert.equal(after.healthy, true);
  assert.ok(after.fixed.includes('put back CLAUDE.md'));
  assert.ok(after.fixed.includes('put back departments/sales/output/'));
  assert.ok(exists(root, 'team/money.md'));
  assert.equal(read(root, 'company/voice-brand.md'), 'my own words');
  assertExistingTree(root, snapshot);
});

test('preview and repair list every missing path once, including folders created with their files', async () => {
  const root = await workspace();
  fs.rmSync(path.join(root, 'company'), { recursive: true });
  const snapshot = tree(root);
  const paths = ['company/', 'company/CONTEXT.md', 'company/voice-brand.md', 'company/products.md', 'company/sop-sources.md'];
  const preview = await runDoctor(root, { fix: true, dryRun: true });
  assert.deepEqual(preview.fixed, paths.map((rel) => `would put back ${rel}`));
  const previewed = preview.findings.filter((finding) => finding.previewed);
  assert.deepEqual(previewed.map(({ message }) => message.match(/^Missing (?:folder|file): "(.*)"$/)[1]), paths);
  assert.equal(exists(root, 'company'), false);
  assert.deepEqual(tree(root), snapshot);

  const repaired = await runDoctor(root, { fix: true });
  assert.deepEqual(repaired.fixed, paths.map((rel) => `put back ${rel}`));
  assert.deepEqual(messages(repaired, 'fix'), []);
  assert.ok(paths.every((rel) => exists(root, rel)));
  assertExistingTree(root, snapshot);
});

test('repair prints the blocking item and puts back unrelated missing paths', async (t) => {
  const root = await workspace('weekly');
  const outside = tmp();
  fs.rmSync(path.join(root, 'team/roles'), { recursive: true });
  fs.symlinkSync(outside, path.join(root, 'team/roles'), 'dir');
  fs.rmSync(path.join(root, 'CLAUDE.md'));
  fs.rmSync(path.join(root, 'company/voice-brand.md'));
  fs.rmSync(path.join(root, 'departments/sales/output'), { recursive: true });
  const before = tree(root);
  const outsideBefore = tree(outside);
  const preview = await runDoctor(root, { fix: true, dryRun: true });
  assert.deepEqual(preview.fixed, [
    'would put back CLAUDE.md',
    'would put back company/voice-brand.md',
    'would put back departments/sales/output/',
  ]);
  assert.equal(preview.repairError, '"team/roles" is a link that leads outside this folder.');
  assert.deepEqual(tree(root), before);
  const output = t.mock.method(console, 'log', () => {});
  assert.equal(await main(['doctor', '--fix', '--output', root]), 1);
  const printed = output.mock.calls.map(({ arguments: [line] }) => line).join('\n');
  assert.match(printed, /FIX\s+"team\/roles" is a link that leads outside this folder\./);
  assert.match(printed, /Fix the item named above, then run --fix again\./);
  assert.doesNotMatch(printed, /To put back missing files and folders, run:/);
  for (const rel of ['CLAUDE.md', 'company/voice-brand.md', 'departments/sales/output']) {
    assert.equal(exists(root, rel), true);
  }
  assertExistingTree(root, before);
  assert.deepEqual(tree(outside), outsideBefore);
});

test('repair names a file blocking a parent folder once and still repairs other paths', async (t) => {
  const root = await workspace();
  fs.rmSync(path.join(root, 'company'), { recursive: true });
  write(root, 'company', 'keep these bytes');
  fs.rmSync(path.join(root, 'CLAUDE.md'));
  const warning = '"company" should be a folder. Move the item at that path before trying to repair it.';
  const preview = await runDoctor(root, { fix: true, dryRun: true });
  assert.deepEqual(preview.fixed, ['would put back CLAUDE.md']);
  assert.deepEqual(messages(preview, 'fix').filter((message) => message.includes('company')), [warning]);

  const output = t.mock.method(console, 'log', () => {});
  assert.equal(await main(['doctor', '--fix', '--output', root]), 1);
  const printed = output.mock.calls.map(({ arguments: [line] }) => line).join('\n');
  assert.equal(printed.split(warning).length, 2);
  assert.doesNotMatch(printed, /A parent is a file/);
  assert.equal(read(root, 'company'), 'keep these bytes');
  assert.equal(exists(root, 'CLAUDE.md'), true);
});

test('doctor translates repair filesystem failures in JSON and uses a safe fallback for unknown errors', async (t) => {
  const root = await workspace();
  const destination = path.join(root, 'CLAUDE.md');
  fs.rmSync(destination);
  fs.rmSync(path.join(root, 'GEMINI.md'));
  const snapshot = tree(root);
  const output = t.mock.method(console, 'log', () => {});
  const writeFile = fsp.writeFile;
  let code = 'EROFS';
  t.mock.method(fsp, 'writeFile', async (file, ...args) => {
    if (file === destination) {
      const cause = Object.assign(new Error('RAW SECRET'), { code, path: file });
      throw new Error('RAW FAILURE', { cause });
    }
    return writeFile(file, ...args);
  });
  assert.equal(await main(['doctor', '--fix', '--json', '--output', root]), 1);
  const json = output.mock.calls[0].arguments[0];
  const report = JSON.parse(json);
  assert.ok(messages(report, 'fix').some((message) =>
    message.includes('The filesystem is read-only') && message.includes(destination)));
  assert.ok(report.fixed.includes('put back GEMINI.md'));
  assert.ok(exists(root, 'GEMINI.md'));
  assertExistingTree(root, snapshot);
  assert.doesNotMatch(json, /RAW SECRET|RAW FAILURE/);

  const afterPartialRepair = tree(root);
  code = 'UNRECOGNIZED';
  const fallback = await runDoctor(root, { fix: true });
  assert.ok(messages(fallback, 'fix').includes(
    'Missing files and folders could not be restored. Check the workspace folder and try again.'));
  assert.doesNotMatch(JSON.stringify(fallback), /RAW SECRET|RAW FAILURE/);

  const access = fsp.access;
  t.mock.method(fsp, 'access', (file, mode) => {
    if (file === root && (mode & fs.constants.W_OK)) {
      return Promise.reject(Object.assign(new Error('RAW PERMISSION FAILURE'), { code: 'EACCES', path: file }));
    }
    return access(file, mode);
  });
  const permission = await runDoctor(root, { fix: true });
  assert.ok(messages(permission, 'fix').some((message) =>
    message.includes('Permission denied') && message.includes(root)));
  assert.doesNotMatch(JSON.stringify(permission), /RAW PERMISSION FAILURE/);
  assert.deepEqual(tree(root), afterPartialRepair);
});

test('--fix leaves AGENTS.md bytes intact and points to the command that restores an absent team section', async () => {
  const root = await workspace('weekly');
  const agents = read(root, 'AGENTS.md');
  const withoutTeam = agents.slice(0, agents.indexOf('<!-- ownerfold:team:start -->')).replace(/\n/g, '\r\n');
  write(root, 'AGENTS.md', withoutTeam);
  const snapshot = tree(root);
  const before = await runDoctor(root, { today: '2026-02-10' });
  assert.ok(before.findings.some((f) => f.level === 'fix' && !f.fixable &&
    f.message.includes(`${RUN} add-team --team weekly`)));
  const after = await runDoctor(root, { fix: true, today: '2026-02-10' });
  assert.equal(after.healthy, false);
  assert.deepEqual(after.fixed, []);
  assert.equal(read(root, 'AGENTS.md'), withoutTeam);
  assert.deepEqual(tree(root), snapshot);
});

test('doctor identifies damaged team markers even on a folders-only workspace and never creates AGENTS.md', async () => {
  for (const style of ['none', 'weekly']) {
    const root = await workspace(style);
    const damaged = '# Workspace\n\n<!-- ownerfold:team:end -->\n';
    write(root, 'AGENTS.md', damaged);
    const damagedSnapshot = tree(root);
    const report = await runDoctor(root, { fix: true, today: '2026-02-10' });
    assert.ok(messages(report, 'look').some((m) => m.includes('team section markers in AGENTS.md are damaged')));
    assert.deepEqual(messages(report, 'fix'), []);
    assert.equal(read(root, 'AGENTS.md'), damaged);
    assert.deepEqual(tree(root), damagedSnapshot);
    fs.rmSync(path.join(root, 'AGENTS.md'));
    const missingSnapshot = tree(root);
    const missing = await runDoctor(root, { fix: true, today: '2026-02-10' });
    assert.equal(missing.healthy, false);
    assert.ok(missing.findings.some((f) => f.level === 'fix' && !f.fixable && f.message.startsWith('Missing file: "AGENTS.md"')));
    assert.ok(messages(missing, 'fix').some((m) => m.includes(`run ${RUN} to put it back.`)));
    assert.ok(!exists(root, 'AGENTS.md'));
    assert.deepEqual(tree(root), missingSnapshot);
  }
});

test('an invalid install record gets its reason and is preserved while doctor repairs other files', async () => {
  const root = await workspace('goals');
  const invalidDate = JSON.stringify({ ...JSON.parse(read(root, '_system/ownerfold.json')), created: '2026-02-30' });
  for (const manifest of ['{', '{"departments": {},"team":{"style":"goals"}}', 'null', invalidDate]) {
    write(root, '_system/ownerfold.json', manifest);
    fs.rmSync(path.join(root, 'CLAUDE.md'));
    const snapshot = tree(root);
    const report = await runDoctor(root, { fix: true, today: '2026-02-10' });
    assert.equal(report.healthy, true, messages(report, 'fix').join('\n'));
    const warning = messages(report, 'look').find((m) => m.startsWith('_system/ownerfold.json is not valid ('));
    assert.ok(warning?.endsWith(`). Rename it to ownerfold.old.json and run ${RUN} doctor --fix to write a fresh one.`));
    if (manifest === invalidDate) assert.match(warning, /the created date is not a date/);
    assert.ok(report.fixed.includes('put back CLAUDE.md'));
    assert.equal(read(root, '_system/ownerfold.json'), manifest);
    assertExistingTree(root, snapshot);
  }
});

test('an install record that cannot be opened gets a distinct LOOK', async (t) => {
  const root = await workspace();
  const before = tree(root);
  const manifest = path.join(root, '_system/ownerfold.json');
  const open = fsp.readFile;
  t.mock.method(fsp, 'readFile', (file, ...args) =>
    file === manifest
      ? Promise.reject(Object.assign(new Error('RAW PERMISSION FAILURE'), { code: 'EACCES' }))
      : open(file, ...args));
  const report = await runDoctor(root, { fix: true });
  assert.deepEqual(messages(report, 'fix'), []);
  assert.deepEqual(messages(report, 'look'), [
    `_system/ownerfold.json could not be read. Rename it to ownerfold.old.json and run ${RUN} doctor --fix to write a fresh one.`,
  ]);
  assert.deepEqual(tree(root), before);
});

test('non-UTF-8 AGENTS.md gets one fix and no findings based on its contents', async () => {
  const root = await workspace('weekly');
  write(root, 'AGENTS.md', Buffer.from('caf\xe9. See `company/not-there.md` and <!-- ownerfold:team:end -->.\n', 'latin1'));
  const snapshot = tree(root);
  const report = await runDoctor(root, { fix: true });
  assert.deepEqual(messages(report, 'fix'), [
    'AGENTS.md is not plain UTF-8 text. Open it in a text editor, save it as UTF-8, then run this checkup again.',
  ]);
  assert.ok(!report.findings.some(({ message }) => /not-there|markers|mention the checkup/.test(message)));
  assert.deepEqual(tree(root), snapshot);
});

test('doctor identifies a stale map section and the suggested command clears the finding', async () => {
  const root = await workspace('weekly');
  const map = read(root, 'AGENTS.md');
  write(root, 'AGENTS.md', map.replace('(style: Weekly)', '(style: Growth)'));
  const before = tree(root);
  const stale = await runDoctor(root, { fix: true });
  const warning = `The team section in AGENTS.md describes the Growth style, but the team folder is Weekly. Run ${RUN} add-team --team weekly to update it.`;
  assert.ok(messages(stale, 'look').includes(warning));
  assert.deepEqual(tree(root), before);
  await addTeam(root, 'weekly');
  assert.ok(!messages(await runDoctor(root), 'look').includes(warning));
  assert.match(read(root, 'AGENTS.md'), /\(style: Weekly\)/);
});

test('doctor looks at an unknown team without replacing it', async () => {
  const root = await workspace();
  const team = '# Our own team\n\n**Style:** Other\n';
  write(root, 'team/CONTEXT.md', team);
  const snapshot = tree(root);
  const report = await runDoctor(root, { fix: true, today: '2026-02-10' });
  assert.equal(report.healthy, true);
  assert.ok(messages(report, 'look').some((m) => m.includes('team/CONTEXT.md does not name a style')));
  assert.equal(read(root, 'team/CONTEXT.md'), team);
  assert.deepEqual(fs.readdirSync(path.join(root, 'team')), ['CONTEXT.md']);
  assert.deepEqual(tree(root), snapshot);
});

test('a file occupying team gets a fix and is preserved', async () => {
  const root = await workspace();
  write(root, 'team', 'owner data');
  const snapshot = tree(root);
  const report = await runDoctor(root, { fix: true });
  assert.deepEqual(messages(report, 'fix'), ['"team" is a file. Rename it so the team folder can go there.']);
  assert.deepEqual(tree(root), snapshot);
});

test('a workspace from an older version gets its setup page back and a note to add it to the map', async () => {
  for (const style of ['none', 'weekly']) {
    const root = await workspace(style);
    const note = 'AGENTS.md has no Setup paragraph yet, so your AI does not offer the setup steps. Tell your AI: "Add the Setup paragraph to the map, as _system/checkup.md says."';
    const paragraph = '**Setup:** when the owner is in the conversation, open `_system/setup.md` before you end your first reply and do what it says. It names the one setup step to offer next, or tells you to say nothing. Skip this in a scheduled job.';
    assert.ok(read(root, 'AGENTS.md').includes(paragraph));
    assert.ok(!messages(await runDoctor(root), 'info').includes(note));
    // An older workspace has neither the page nor the paragraph that points to it.
    // A mention of the page elsewhere in the map does not count: only the paragraph makes the AI offer the steps.
    write(root, 'AGENTS.md', read(root, 'AGENTS.md').replace(paragraph, 'See `_system/setup.md` some time.'));
    fs.rmSync(path.join(root, '_system/setup.md'));
    const map = read(root, 'AGENTS.md');
    const report = await runDoctor(root, { fix: true });
    assert.ok(exists(root, '_system/setup.md'));
    assert.equal(read(root, 'AGENTS.md'), map);
    assert.ok(messages(report, 'info').includes(note));
    assert.ok(read(root, '_system/checkup.md').includes(paragraph));
  }
});

test('doctor stops asking for the kickoff once the owner has said never on the setup page', async () => {
  const root = await workspace('weekly');
  const pending = (report) => messages(report, 'look').filter((message) => message.startsWith('The team kickoff has not been run yet.'));
  assert.deepEqual(pending(await runDoctor(root)), ['The team kickoff has not been run yet. Your AI offers it the next time you talk to it in this folder.']);
  write(root, '_system/setup.md', read(root, '_system/setup.md').replace('| Team kickoff | A team | open |', '| Team kickoff | A team | never |'));
  assert.deepEqual(pending(await runDoctor(root)), []);
});

test('init --force keeps the answers on the setup page', async () => {
  const root = await workspace('none');
  const answered = read(root, '_system/setup.md').replace('| An AI team | Folders only | open |', '| An AI team | Folders only | never |').replace('**Last offer:** none yet', '**Last offer:** 2026-01-05');
  write(root, '_system/setup.md', answered);
  await scaffold(sampleConfig({ outputDir: root }), { force: true });
  assert.equal(read(root, '_system/setup.md'), answered);
});

test('doctor notes missing checkup and team directions in existing maps', async () => {
  const root = await workspace('weekly');
  const checkup = 'AGENTS.md does not mention the checkup yet. Tell your AI: "Add the checkup to the map."';
  const routing = 'CONTEXT.md does not send team questions to the team yet. Tell your AI: "Add the team to the task table in CONTEXT.md."';
  assert.ok(!messages(await runDoctor(root), 'info').some((message) => [checkup, routing].includes(message)));
  for (const [rel, mention] of [['AGENTS.md', '_system/checkup.md'], ['CONTEXT.md', 'team/']]) {
    write(root, rel, read(root, rel).split('\n').filter((line) => !line.includes(mention)).join('\n'));
  }
  const snapshot = tree(root);
  const report = await runDoctor(root, { fix: true });
  assert.ok(messages(report, 'info').includes(checkup));
  assert.ok(messages(report, 'info').includes(routing));
  assert.deepEqual(messages(report, 'fix'), []);
  assert.deepEqual(tree(root), snapshot);
});

test('a folder in a required file path and a file in a required folder path are both fixes', async () => {
  const root = await workspace();
  fs.rmSync(path.join(root, 'CLAUDE.md'));
  fs.mkdirSync(path.join(root, 'CLAUDE.md'));
  fs.rmdirSync(path.join(root, 'departments/sales/output'));
  write(root, 'departments/sales/output', 'owner data');
  const snapshot = tree(root);

  const report = await runDoctor(root, { fix: true, today: '2026-02-10' });
  assert.equal(report.healthy, false);
  assert.ok(messages(report, 'fix').some((m) => m.includes('"CLAUDE.md" should be a file')));
  assert.ok(messages(report, 'fix').some((m) => m.includes('"departments/sales/output" should be a folder')));
  assert.ok(fs.statSync(path.join(root, 'CLAUDE.md')).isDirectory());
  assert.equal(read(root, 'departments/sales/output'), 'owner data');
  assert.deepEqual(tree(root), snapshot);
});

test('--fix brings a workspace from an older version up to date', async () => {
  const root = tmp();
  write(root, 'AGENTS.md', '# Old Co \u2014 Workspace Map\n\nSee `company/voice-brand.md`.\n');
  write(root, 'CONTEXT.md', [
    '# Router',
    '',
    '| Task | Load | Skip |',
    '|---|---|---|',
    '| Sales | `departments/sales/CONTEXT.md` | |',
    '| Delivery | `departments/delivery/CONTEXT.md` | |',
  ].join('\n'));
  write(root, 'PROJECT-REGISTRY.md', '# Registry\n');
  write(root, 'company/voice-brand.md', 'kept');
  write(root, 'departments/sales/CONTEXT.md', 'kept sales');
  write(root, 'departments/delivery/CONTEXT.md', 'kept delivery');
  const snapshot = tree(root);
  const report = await runDoctor(root, { fix: true, today: '2026-02-10' });
  assert.equal(report.healthy, true);
  assert.ok(exists(root, '_system/checkup.md'));
  assert.ok(exists(root, '_system/ownerfold.json'));
  const manifest = JSON.parse(read(root, '_system/ownerfold.json'));
  assert.deepEqual(manifest.departments, ['sales', 'delivery']);
  assert.equal(Object.hasOwn(manifest, 'created'), false);
  assert.deepEqual(messages(await runDoctor(root), 'look').filter((message) => message.includes('ownerfold.json')), []);
  assert.ok(exists(root, '_system/templates/process/CONTEXT.md'));
  assert.equal(read(root, 'company/voice-brand.md'), 'kept');
  assert.equal(read(root, 'departments/sales/CONTEXT.md'), 'kept sales');
  assert.ok(read(root, 'AGENTS.md').startsWith('# Old Co \u2014 Workspace Map'));
  assert.ok(!exists(root, 'team'));
  assertExistingTree(root, snapshot);
});

test('a pointer to something that does not exist is a problem', async () => {
  const root = await workspace();
  fs.appendFileSync(path.join(root, 'CONTEXT.md'), '\n| Legal work | `departments/legal/CONTEXT.md` | Nothing |\n');
  const report = await runDoctor(root, { today: '2026-02-10' });
  assert.equal(report.healthy, false);
  assert.ok(messages(report, 'fix').some((m) => m.includes('CONTEXT.md points to "departments/legal/CONTEXT.md"')));
});

test('doctor follows required files, folders and routed links that stay inside the workspace', async () => {
  const root = await workspace();
  fs.mkdirSync(path.join(root, '.local'));
  fs.renameSync(path.join(root, 'company'), path.join(root, '.local/company'));
  fs.symlinkSync('.local/company', path.join(root, 'company'), 'dir');
  fs.renameSync(path.join(root, 'AGENTS.md'), path.join(root, '.local/map.md'));
  fs.symlinkSync('.local/map.md', path.join(root, 'AGENTS.md'), 'file');
  fs.symlinkSync('../.local/map.md', path.join(root, 'departments/extra.md'), 'file');
  fs.symlinkSync('../.local/company', path.join(root, 'departments/extra'), 'dir');
  fs.appendFileSync(path.join(root, 'CONTEXT.md'), '\nSee `departments/extra.md` and `departments/extra/`.\n');
  const snapshot = tree(root);
  for (const fix of [false, true]) {
    const report = await runDoctor(root, { fix });
    assert.deepEqual(messages(report, 'fix'), []);
    assert.deepEqual(report.fixed, []);
    assert.deepEqual(tree(root), snapshot);
  }
});

test('doctor flags outside and dangling links without reading outside documents', async (t) => {
  const root = await workspace();
  const outside = tmp();
  write(outside, 'CONTEXT.md', '`company/should-not-be-read.md`');
  const outsideFile = path.join(outside, 'CONTEXT.md');
  fs.rmSync(path.join(root, 'CONTEXT.md'));
  fs.symlinkSync(outsideFile, path.join(root, 'CONTEXT.md'), 'file');
  fs.rmSync(path.join(root, 'CLAUDE.md'));
  fs.symlinkSync('missing.md', path.join(root, 'CLAUDE.md'), 'file');
  fs.symlinkSync(outside, path.join(root, 'departments/outside'), 'dir');
  fs.symlinkSync('missing', path.join(root, 'departments/dangling'), 'dir');
  fs.appendFileSync(path.join(root, 'AGENTS.md'), '\nSee `departments/outside/` and `departments/dangling/`.\n');
  fs.renameSync(path.join(root, 'products'), path.join(root, '.products'));
  fs.symlinkSync(outside, path.join(root, 'products'), 'dir');
  const readdir = t.mock.method(fsp, 'readdir');
  const readFile = t.mock.method(fsp, 'readFile');

  const report = await runDoctor(root);
  const fix = messages(report, 'fix');
  assert.ok(fix.includes('"CONTEXT.md" is a link that leads outside this folder.'));
  assert.ok(fix.includes('"products" is a link that leads outside this folder.'));
  assert.ok(!readdir.mock.calls.some(({ arguments: [dir] }) => dir === path.join(root, 'products')));
  assert.ok(fix.includes(`"CLAUDE.md" is a link that does not lead to a file or folder inside this folder. Delete the link, then run ${RUN} doctor --fix to put the file back.`));
  assert.ok(fix.some((m) => m.includes('2 broken pointers') && m.includes('departments/outside/') && m.includes('departments/dangling/')));
  assert.ok(!readFile.mock.calls.some(({ arguments: [file] }) =>
    file === outsideFile || file === path.join(root, 'CONTEXT.md')));
});

test('repair reports a dangling link as the blocker and restores other files', async () => {
  const root = await workspace();
  const linked = path.join(root, 'CLAUDE.md');
  fs.rmSync(linked);
  fs.symlinkSync('missing.md', linked, 'file');
  fs.rmSync(path.join(root, 'GEMINI.md'));
  const before = tree(root);
  const report = await runDoctor(root, { fix: true });
  const warning = `"CLAUDE.md" is a link that does not lead to a file or folder inside this folder. Delete the link, then run ${RUN} doctor --fix to put the file back.`;
  assert.equal(report.repairError, warning);
  assert.deepEqual(messages(report, 'fix'), [warning]);
  assert.deepEqual(report.fixed, ['put back GEMINI.md']);
  assertExistingTree(root, before);
});

test('unreadable files get one fix and checks based on their contents are skipped', async (t) => {
  const root = await workspace('weekly');
  finishKickoff(root, 'weekly');
  fs.mkdirSync(path.join(root, 'projects/registered'));
  const files = ['AGENTS.md', 'CONTEXT.md', 'PROJECT-REGISTRY.md', 'team/numbers.md', 'team/log.md'];
  const unreadable = new Set(files.map((rel) => path.join(root, rel)));
  const readFile = fsp.readFile;
  t.mock.method(fsp, 'readFile', (file, ...args) => {
    if (unreadable.has(file)) return Promise.reject(Object.assign(new Error('denied'), { code: 'EACCES' }));
    return readFile(file, ...args);
  });
  const report = await runDoctor(root, { today: '2026-03-04' });
  assert.deepEqual(messages(report, 'fix').sort(), files.map((rel) => `Could not read "${rel}". Check its permissions.`).sort());
  assert.deepEqual(messages(report, 'look'), []);
});

test('an unreadable folder does not report unreadable descendants again', async (t) => {
  const root = await workspace();
  const directory = path.join(root, 'company');
  const access = fsp.access;
  const stat = fsp.stat;
  const readdir = fsp.readdir;
  const denied = () => Object.assign(new Error('denied'), { code: 'EACCES' });
  t.mock.method(fsp, 'access', (file, ...args) =>
    file === directory ? Promise.reject(denied()) : access(file, ...args));
  t.mock.method(fsp, 'stat', (file, ...args) =>
    typeof file === 'string' && file.startsWith(directory + path.sep) ? Promise.reject(denied()) : stat(file, ...args));
  t.mock.method(fsp, 'readdir', (dir, ...args) =>
    dir === directory ? Promise.reject(denied()) : readdir(dir, ...args));
  const report = await runDoctor(root);
  assert.deepEqual(messages(report, 'fix'), ['Could not read "company". Check its permissions.']);
  assert.deepEqual(messages(report, 'look'), []);
});

test('folders nobody routes to, and projects missing from the registry, are flagged', async () => {
  const root = await workspace();
  write(root, 'departments/legal/CONTEXT.md', '# Legal\n');
  fs.mkdirSync(path.join(root, 'departments/legal/assets'));
  fs.mkdirSync(path.join(root, 'departments/legal/output'));
  write(root, 'projects/spring-launch/CONTEXT.md', '# Spring launch\n');
  const report = await runDoctor(root, { today: '2026-02-10' });
  const look = messages(report, 'look');
  assert.ok(look.some((m) => m.startsWith('"departments/legal/" is not mentioned')));
  assert.ok(look.some((m) => m.startsWith('"projects/spring-launch/" is not in PROJECT-REGISTRY.md')));
  assert.equal(report.healthy, true, 'things to look at do not fail the checkup');

  fs.appendFileSync(path.join(root, 'PROJECT-REGISTRY.md'), '| spring-launch | biz-initiative | marketing | active | projects/spring-launch/ | 2026-02-10 | |\n');
  fs.appendFileSync(path.join(root, 'CONTEXT.md'), '\n| Legal work | `departments/legal/CONTEXT.md` | Nothing |\n');
  assert.deepEqual(messages(await runDoctor(root, { today: '2026-02-10' }), 'look'), []);
});

test('the registry requires exact project paths or whole cells in complete tables', async () => {
  const root = await workspace();
  for (const slug of ['spring', 'fall', 'summer', 'winter', 'other']) {
    fs.mkdirSync(path.join(root, 'projects', slug));
  }
  fs.appendFileSync(path.join(root, 'PROJECT-REGISTRY.md'), [
    '',
    'spring was discussed in the meeting.',
    '',
    'Record | Link',
    '--- | ---',
    'spring-launch | projects/spring-launch/',
    'Launched in fall | projects/fall/tasks/',
    'summer |',
    'Notes | `projects/winter`',
    '',
    '```md',
    '| Record | Link |',
    '| --- | --- |',
    '| other | projects/other/ |',
    '```',
    '',
  ].join('\n'));
  const look = messages(await runDoctor(root, { today: '2026-02-10' }), 'look');
  assert.equal(look.length, 1);
  assert.match(look[0], /^3 projects are missing from PROJECT-REGISTRY.md\./);
  for (const slug of ['spring', 'fall', 'other']) assert.ok(look[0].includes(`projects/${slug}/`));
  for (const slug of ['summer', 'winter']) assert.ok(!look[0].includes(`projects/${slug}/`));
});

test('unrouted areas and products share one finding with their count', async () => {
  const root = await workspace();
  fs.mkdirSync(path.join(root, 'departments/legal'));
  fs.mkdirSync(path.join(root, 'products/extra'));
  const look = messages(await runDoctor(root), 'look');
  assert.equal(look.length, 1);
  assert.match(look[0], /^2 folders are missing from CONTEXT.md and AGENTS.md\./);
  assert.match(look[0], /departments\/legal\/.*products\/extra\//);
});

test('doctor compares accented area folder names with the router in NFC', async (t) => {
  const root = await workspace('none', { departments: ['Café'] });
  const dir = path.join(root, 'departments');
  const readdir = fsp.readdir;
  t.mock.method(fsp, 'readdir', async (folder, ...args) => {
    const entries = await readdir(folder, ...args);
    if (folder === dir) {
      for (const entry of entries) entry.name = entry.name.normalize('NFD');
    }
    return entries;
  });
  const report = await runDoctor(root);
  assert.deepEqual(messages(report, 'look'), []);
  assert.deepEqual(messages(report, 'fix'), []);
});

test('sync conflicts and numbered copies both need a look', async () => {
  const root = await workspace('weekly');
  write(root, "team/todos (Dana's conflicted copy 2026-02-01).md", 'x');
  write(root, 'company/products (1).md', 'x');
  write(root, 'departments/sales/output/proposal (2).pdf', 'x');
  write(root, 'company/report.md', 'original');
  write(root, 'company/report.sync-conflict-2026-02-01.md', 'copy');
  write(root, 'company/.sync-conflict-2026-02-01.txt', 'x');
  write(root, 'company/notes', 'original');
  write(root, 'company/notes (1)', 'duplicate');
  write(root, 'team/archive/2026-11 (conflicted copy).md', 'old');
  write(root, 'team/archive/2026-11.md', 'old original');
  write(root, 'projects/_archive/report.sync-conflict-2026-02-01.md', 'old');
  write(root, 'projects/_archive/report.md', 'old original');
  for (const archive of ['archive', '_archive']) {
    write(root, `${archive}/report (conflicted copy).md`, 'root archive copy');
    write(root, `${archive}/report.md`, 'root archive original');
  }
  const report = await runDoctor(root, { today: '2026-02-10' });
  assert.deepEqual(messages(report, 'fix'), []);
  const look = messages(report, 'look');
  assert.deepEqual(look.filter((m) => m.startsWith('Duplicate left by a sync app')).sort(), [
    duplicate('company/report.sync-conflict-2026-02-01.md'),
    duplicate('projects/_archive/report.sync-conflict-2026-02-01.md'),
    duplicate('team/archive/2026-11 (conflicted copy).md'),
    duplicate("team/todos (Dana's conflicted copy 2026-02-01).md"),
  ]);
  const expected = [
    possibleDuplicate('company/notes (1)', 'company/notes'),
    possibleDuplicate('company/products (1).md', 'company/products.md'),
  ];
  assert.deepEqual(look.filter((m) => m.startsWith('Possible duplicate')).sort(), expected);
  assert.ok(!report.findings.some(({ message }) => /proposal \(2\)\.pdf|"_?archive\/|company\/\.sync-conflict/.test(message)));
  assert.equal((await run(['doctor', '-o', root])).code, 0);
});

test('the checkup detects Git and sync at runtime and recognizes unfenced sync headings', async () => {
  const local = await workspace();
  const initial = await runDoctor(local);
  assert.deepEqual(initial.keeping, { sync: null, git: false, gitInside: false });
  const fakeDropbox = path.join(tmp(), 'Dropbox');
  fs.mkdirSync(fakeDropbox);
  const root = path.join(fakeDropbox, 'workspace');
  fs.renameSync(local, root);
  write(root, '.git', 'gitdir: elsewhere\n');
  const agents = read(root, 'AGENTS.md');
  write(root, 'AGENTS.md', `${agents}\n## This folder syncsToday\n\n\`\`\`md\n## This folder syncs\n\`\`\`\n`);

  const before = tree(root);
  const cli = await run(['doctor', '--output', root, '--fix', '--json']);
  assert.equal(cli.code, 0, cli.stderr);
  const report = JSON.parse(cli.stdout);
  assert.deepEqual(report.keeping, { sync: 'Dropbox', git: true, gitInside: true });
  assert.deepEqual(report.fixed, []);
  const note = 'This folder syncs through Dropbox and the map does not say so yet. Tell your AI: "Add the sync habits from _system/checkup.md to the map."';
  assert.deepEqual(messages(report, 'look'), [
    `This folder is a git repository inside Dropbox. Tell your AI: "Follow Git and sync together in _system/checkup.md." It keeps the files here and moves the history out, and asks you first when the history belongs to a bigger project.`,
    note,
  ]);
  assert.deepEqual(tree(root), before);

  write(root, 'AGENTS.md', `${agents}\r\n###### THIS FOLDER SYNCS today\r\n`);
  fs.rmSync(path.join(root, '.git'));
  const updated = await runDoctor(root);
  assert.deepEqual(updated.keeping, { sync: 'Dropbox', git: false, gitInside: false });
  assert.ok(!messages(updated, 'info').includes(note));
  assert.deepEqual(messages(updated, 'look'), []);

  fs.rmSync(path.join(root, 'AGENTS.md'));
  assert.deepEqual(messages(await runDoctor(root), 'look'), []);
});

test('a Git map gets a note only if a readable map omits its Git habits', async () => {
  const root = await workspace();
  write(root, '.git/HEAD', 'ref: refs/heads/main\n');
  const agents = read(root, 'AGENTS.md');
  const note = 'This folder is in a git repository and the map does not say so yet. Tell your AI: "Add the git habits from _system/checkup.md to the map."';
  write(root, 'AGENTS.md', `${agents}\n## This folder is in gitHub\n\n~~~md\n## This folder is in git\n~~~\n`);
  const stale = await runDoctor(root);
  assert.ok(messages(stale, 'info').includes(note));
  assert.deepEqual(messages(stale, 'look'), []);

  write(root, 'AGENTS.md', `${agents}\n# THIS FOLDER IS IN GIT today\n`);
  assert.ok(!messages(await runDoctor(root), 'info').includes(note));
  fs.rmSync(path.join(root, 'AGENTS.md'));
  assert.ok(!messages(await runDoctor(root), 'info').includes(note));
});

test('sync duplicates require an original sibling and --fix preserves both copies', async (t) => {
  const root = path.join(tmp(), 'Dropbox', 'workspace');
  await scaffold(sampleConfig({ outputDir: root }));
  const fullHost = 'test-laptop.local';
  t.mock.method(os, 'hostname', () => fullHost);
  const shortHost = fullHost.split('.')[0];
  const conflicts = [
    ['logs.md', "logs (Dana's conflicted copy 2026-12-10).md"],
    ['plans.md', 'plans (conflict on this device).md'],
    ['outline.md', 'outline (Case Conflict).md'],
    ['outline.md', 'outline (conflict).md'],
    ['outline.md', 'outline (conflicted by Dana).md'],
    ['report.md', 'report [Conflict].md'],
    ['sales Q1.md', 'sales [conflict] Q1.md'],
    ['picture.png', 'picture.[Conflict]png'],
    ['cover.png', 'cover.png [Conflict]'],
    ['budget.pdf', `budget-${fullHost.toUpperCase()}.pdf`],
    ['survey.md', `survey-${shortHost.toUpperCase()}.md`],
    ['journal.md', 'journal.sync-conflict-20261210-140000-ABCDEFG.md'],
  ];
  for (const [original, copy] of conflicts) {
    write(root, `company/${original}`, 'original\n');
    write(root, `company/${copy}`, 'copy\n');
    write(root, `company/orphans/${copy}`, 'copy with no sibling\n');
  }
  const guesses = [
    ['intake.png', 'intake 2.png'],
    ['intake.png', 'intake 9.png'],
    ['data.tar.gz', 'data 2.tar.gz'],
    ['data.tar.bz2', 'data 2.tar.bz2'],
    ['data.tar.xz', 'data 2.tar.xz'],
  ];
  const numbered = [
    ['profile.md', 'profile (1).md'],
    ['profile.md', 'profile (9).md'],
    ['backup.tar.gz', 'backup (2).tar.gz'],
    ['backup.tar.bz2', 'backup (2).tar.bz2'],
    ['backup.tar.xz', 'backup (2).tar.xz'],
  ];
  for (const [original, copy] of [...guesses, ...numbered]) {
    write(root, `company/${original}`, 'original\n');
    write(root, `company/${copy}`, 'copy\n');
    write(root, `company/orphans/${copy}`, 'copy with no sibling\n');
  }
  for (const name of [
    '2026.md', '2026-01.md', 'notes.md', 'notes-2026.md', 'notes 1.md', 'notes 10.md', 'notes 2026.md', 'notes .md',
    'Invoice.md', 'Invoice 1042.md', 'Budget.md', 'Budget 20260101.md', 'Meeting.md', 'Meeting 12.md',
    'Q.md', 'Q2.md', 'v.md', 'v2.md', 'plan 2.md', 'README', 'README 2',
    'outline (conflict resolution).md', 'outline (conflicted-other).md', 'Taxes.pdf', 'Taxes (2024).pdf', 'Notes.md', 'Notes (12).md',
    '.hidden.md', '.hidden 2.md', '.hidden (1).md', 'profile (0).md',
  ]) {
    write(root, `company/${name}`, 'unrelated document\n');
  }
  const before = tree(root);
  const report = await runDoctor(root, { fix: true });
  assert.deepEqual(messages(report, 'fix'), []);
  assert.deepEqual(messages(report, 'look').sort(), [
    ...conflicts.map(([, copy]) => copy).sort().slice(0, 10).map((copy) => duplicate(`company/${copy}`)),
    '...and 2 more duplicates left by a sync app.',
    ...[...guesses, ...numbered].map(([original, copy]) => possibleDuplicate(`company/${copy}`, `company/${original}`)),
  ].sort());
  assert.deepEqual(report.fixed, []);
  assert.deepEqual(tree(root), before);

  // Check an extensionless Syncthing copy.
  const extensionless = 'metrics.sync-conflict-20261210-140000-ABCDEFG';
  write(root, 'company/metrics', 'original');
  write(root, `company/${extensionless}`, 'copy');
  assert.ok(messages(await runDoctor(root), 'look').includes(duplicate(`company/${extensionless}`)));
});

test('computer-name guesses require a sibling and company-style suffixes are OneDrive only', async (t) => {
  t.mock.method(os, 'hostname', () => 'test-host.local');
  for (const service of ['Dropbox', 'OneDrive']) {
    const root = path.join(tmp(), service, 'workspace');
    await scaffold(sampleConfig({ outputDir: root }));
    const guesses = [
      ['upload.md', 'upload-LAPTOP-ABCD.md'],
      ['roster.md', 'roster-PC-2026.md'],
    ];
    const oneDrive = [
      ['sales-plan.md', 'sales-plan-ACME-201B.md'],
      ['for-owner.md', 'for-owner-ACME-WORK-1.md'],
      ['plan.md', 'plan-desktop-ab12.md'],
      ['budget.md', 'budget-Front-Desk-MacBook-Pro.md'],
      ['survey.md', 'survey-WORK-IMac.md'],
      ['timeline.md', 'timeline-mac.md'],
      ['roadmap.md', 'roadmap-studioMacBookAir.md'],
      ['clients.md', 'clients-Émile-pc.md'],
    ];
    for (const [original, copy] of [...guesses, ...oneDrive]) {
      write(root, `company/${original}`, 'original');
      write(root, `company/${copy}`, 'copy');
      write(root, `company/orphans/${copy}`, 'no original');
    }
    for (const name of ['plan-ACME.md', 'plan-Acme-WORK.md', 'plan-macaw.md', 'plan-myPC.md', 'plan-his-old-work-laptop-2.md']) {
      write(root, `company/${name}`, 'separate');
    }
    for (const [original, separate] of [
      ['report.md', 'report-2026-12.md'],
      ['budget.md', 'budget-FY-2026.md'],
      ['setup.md', 'setup-for-pc.md'],
      ['roadmap.md', 'roadmap-studioMacBookAir-home-office-two.md'],
    ]) {
      write(root, `company/${original}`, 'original');
      write(root, `company/${separate}`, 'separate');
    }
    const report = await runDoctor(root);
    const expected = service === 'OneDrive' ? [...guesses, ...oneDrive] : guesses;
    assert.deepEqual(messages(report, 'look').sort(), expected.map(([original, copy]) =>
      possibleDuplicate(`company/${copy}`, `company/${original}`)).sort());
    assert.deepEqual(messages(report, 'fix'), []);
  }
});

test('short hostnames are guesses and date-like hostname endings are ignored', async (t) => {
  const root = await workspace();
  const hostname = t.mock.method(os, 'hostname', () => 'mac.office');
  for (const file of ['plan.md', 'plan-MAC.md', 'plan-MAC.OFFICE.md', 'plan-X-1.md', 'plan-box-2026.md']) {
    write(root, `company/${file}`, 'document');
  }
  assert.deepEqual(messages(await runDoctor(root), 'look'), [
    duplicate('company/plan-MAC.OFFICE.md'),
    possibleDuplicate('company/plan-MAC.md', 'company/plan.md'),
  ]);
  hostname.mock.mockImplementation(() => 'x-1');
  assert.deepEqual(messages(await runDoctor(root), 'look'), [duplicate('company/plan-X-1.md')]);
  hostname.mock.mockImplementation(() => 'box-2026');
  assert.deepEqual(messages(await runDoctor(root), 'look'), []);
});

test('compound numbered conflicts use the original archive as their sibling', async () => {
  const root = await workspace();
  const copies = [];
  for (const ext of ['tar.gz', 'tar.bz2', 'tar.xz']) {
    write(root, `company/archive.${ext}`, 'original');
    for (const name of ['archive (1) (conflicted copy)', 'archive (conflicted copy) (1)']) {
      write(root, `company/${name}.${ext}`, 'copy');
      write(root, `company/orphans/${name}.${ext}`, 'no original');
      copies.push(`company/${name}.${ext}`);
    }
  }
  const report = await runDoctor(root);
  assert.deepEqual(messages(report, 'fix'), []);
  assert.deepEqual(messages(report, 'look'), copies.sort().map(duplicate));
});

test('nested git pointers report history anywhere inside the sync root', async () => {
  const root = path.join(tmp(), 'Dropbox', 'work');
  await scaffold(sampleConfig({ outputDir: root }));
  write(root, 'code/external/.git', 'gitdir: ../../../../outside-history\n');
  write(path.dirname(path.dirname(root)), 'outside-history/HEAD', 'ref: refs/heads/main\n');
  write(root, 'code/internal/.git', 'gitdir: ../../history\n');
  write(root, 'code/sibling/.git', 'gitdir: ../../../sibling-history\n');
  write(path.dirname(root), 'sibling-history/HEAD', 'ref: refs/heads/main\n');
  const report = await runDoctor(root);
  assert.deepEqual(messages(report, 'look'), [
    'Code repository inside a synced folder: "code/internal". Tell your AI: "Move this repository out of Dropbox and note where it went."',
    'Code repository inside a synced folder: "code/sibling". Tell your AI: "Move this repository out of Dropbox and note where it went."',
  ]);
});

test('the bounded scan reports up to five synced repositories and skips their contents', async () => {
  const root = path.join(tmp(), 'Dropbox', 'workspace');
  await scaffold(sampleConfig({ outputDir: root }));
  const shallow = Array.from({ length: 5 }, (_, i) => `code/repo-${i}`);
  const repos = [...shallow, 'code/a/b/c/d/repo', 'code/a/b/c/d/e/repo'];
  for (const [index, rel] of repos.entries()) {
    write(root, `${rel}/plan.md`, 'original');
    write(root, `${rel}/plan (1).md`, 'do not scan');
    if (index % 2) write(root, `${rel}/.git`, 'gitdir: elsewhere\n');
    else write(root, `${rel}/.git/HEAD`, 'ref: refs/heads/main\n');
  }
  for (const rel of [`${shallow[0]}/internal`, 'node_modules/dependency', '.git/nested']) {
    write(root, `${rel}/.git`, 'gitdir: elsewhere\n');
    write(root, `${rel}/plans.md`, 'original');
    write(root, `${rel}/plans (1).md`, 'do not scan');
  }
  const report = await runDoctor(root);
  const nested = (rel) => `Code repository inside a synced folder: "${rel}". Tell your AI: "Move this repository out of Dropbox and note where it went."`;
  const look = messages(report, 'look');
  assert.equal(look.filter((message) => repos.some((rel) => message === nested(rel))).length, 5);
  assert.deepEqual(look.filter((message) => message.startsWith('Code repository inside a synced folder: ')), shallow.map(nested));
  assert.ok(look.includes('...and 2 more code repositories inside Dropbox.'));
  assert.ok(!report.findings.some(({ message }) => /Duplicate left by|Possible duplicate/.test(message)));
  for (const rel of shallow.slice(0, 2)) fs.rmSync(path.join(root, rel), { recursive: true });
  const remaining = messages(await runDoctor(root), 'look').filter((message) => message.startsWith('Code repository inside a synced folder: '));
  assert.deepEqual(remaining, repos.slice(2).map(nested));

  const local = path.resolve(root, '../..', 'local');
  fs.renameSync(root, local);
  write(local, '.git/HEAD', 'ref: refs/heads/main\n');
  const moved = await runDoctor(local);
  assert.deepEqual(moved.keeping, { sync: null, git: true, gitInside: true });
  assert.deepEqual(messages(moved, 'look'), []);
});

test('the scan finds a conflicted copy nine folders deep', async () => {
  const root = await workspace();
  const folder = Array.from({ length: 9 }, (_, index) => `level-${index + 1}`).join('/');
  const copy = `${folder}/plan (conflicted copy).md`;
  write(root, `${folder}/plan.md`, 'original');
  write(root, copy, 'copy');

  const report = await runDoctor(root);
  assert.deepEqual(messages(report, 'fix'), []);
  assert.deepEqual(messages(report, 'look'), [duplicate(copy)]);
});

test('the scan ignores a directory symlink back to the workspace root', async (t) => {
  const root = await workspace();
  const copy = 'records/plan (conflicted copy).md';
  write(root, 'records/plan.md', 'original');
  write(root, copy, 'copy');
  const loop = path.join(root, 'records', 'loop');
  fs.symlinkSync('..', loop, 'dir');
  const opendir = t.mock.method(fsp, 'opendir');

  const report = await runDoctor(root);
  assert.deepEqual(messages(report, 'fix'), []);
  assert.deepEqual(messages(report, 'look'), [duplicate(copy)]);
  assert.ok(!opendir.mock.calls.some(({ arguments: [dir] }) => dir === loop));
});

test('the scan caps files per folder without skipping other folders', async (t) => {
  const root = path.join(tmp(), 'Dropbox', 'workspace');
  await scaffold(sampleConfig({ outputDir: root }));
  write(root, 'y-shallow-repo/.git/HEAD', 'ref: refs/heads/main\n');
  const sibling = path.join(root, 'b-sibling', 'data');
  write(sibling, 'plan.md', 'original');
  write(sibling, 'plan (conflicted copy).md', 'copy');
  const bulk = path.join(root, 'a-deep', 'data');
  write(bulk, 'early.md', 'original');
  write(bulk, 'early [conflict].md', 'copy');
  write(bulk, 'g-boundary.md', 'original');
  write(bulk, 'g-boundary [conflict].md', 'copy');
  const lastCopy = 'g-boundary.sync-conflict-device.md';
  write(bulk, lastCopy, 'copy');
  write(bulk, 'z-late-repo/.git/HEAD', 'ref: refs/heads/main\n');
  const readdir = fsp.readdir;
  const opendir = fsp.opendir;
  const checked = [];
  let fileCount;
  t.mock.method(fsp, 'opendir', async (dir, ...args) => {
    if (dir === bulk || dir === sibling) checked.push(dir);
    if (dir !== bulk) return opendir(dir, ...args);
    const entries = await readdir(dir, { withFileTypes: true });
    const realFiles = entries.filter((entry) => entry.isFile()).length;
    const filler = Array.from({ length: fileCount - realFiles }, (_, index) => ({
      name: `file-${index}.txt`,
      isDirectory: () => false,
      isFile: () => true,
    }));
    return directoryEntries([...entries, ...filler].sort((a, b) => a.name < b.name ? 1 : -1));
  });
  const expected = [
    'Code repository inside a synced folder: "y-shallow-repo". Tell your AI: "Move this repository out of Dropbox and note where it went."',
    'Code repository inside a synced folder: "a-deep/data/z-late-repo". Tell your AI: "Move this repository out of Dropbox and note where it went."',
    duplicate('a-deep/data/early [conflict].md'),
    duplicate('a-deep/data/g-boundary [conflict].md'),
  ];
  const siblingFinding = duplicate('b-sibling/data/plan (conflicted copy).md');
  for (const [count, lastFindings] of [
    [1200, [duplicate(`a-deep/data/${lastCopy}`), siblingFinding]],
    [10000, [duplicate(`a-deep/data/${lastCopy}`), siblingFinding]],
    [10001, [siblingFinding, incompleteScan('duplicate copies and code repositories')]],
  ]) {
    fileCount = count;
    checked.length = 0;
    const report = await runDoctor(root);
    assert.deepEqual(checked, [bulk, sibling]);
    assert.deepEqual(messages(report, 'fix'), []);
    assert.deepEqual(messages(report, 'look'), [...expected, ...lastFindings], `findings with ${count} files`);
  }
});

test('the scan counts the root toward the 5000-folder limit', async (t) => {
  const root = await workspace();
  const opendir = fsp.opendir;
  const filler = Array.from({ length: 5000 }, (_, index) => ({
    name: `folder-${String(index).padStart(4, '0')}`,
    isDirectory: () => true,
    isFile: () => false,
  }));
  const checked = [];
  let childCount;
  t.mock.method(fsp, 'opendir', async (dir, ...args) => {
    if (dir === root) return directoryEntries(filler.slice(0, childCount));
    if (path.dirname(dir) !== root || !path.basename(dir).startsWith('folder-')) return opendir(dir, ...args);
    checked.push(path.basename(dir));
    return directoryEntries([]);
  });
  for (const [count, expected] of [[4999, []], [5000, [incompleteScan('duplicate copies')]]]) {
    childCount = count;
    checked.length = 0;
    const report = await runDoctor(root);
    assert.deepEqual(checked, filler.slice(0, 4999).map(({ name }) => name));
    assert.deepEqual(messages(report, 'fix'), []);
    assert.deepEqual(messages(report, 'look'), expected, `findings with ${count + 1} folders`);
  }
});

test('the scan stops reading at 200000 entries across folders', async (t) => {
  const root = await workspace();
  const copy = 'a-second/plan (conflicted copy).md';
  write(root, 'a-second/plan.md', 'original');
  write(root, copy, 'copy');
  const entries = new Map([
    ['', ['a-first', 'a-second', 'z-last'].map((name) => ({ name, isDirectory: () => true, isFile: () => false }))],
    ['a-first', []],
    ['a-second', await fsp.readdir(path.join(root, 'a-second'), { withFileTypes: true })],
    ['z-last', []],
  ]);
  const ignored = { name: '.ignored', isDirectory: () => true, isFile: () => false };
  let overLimit;
  let readCount;
  const opened = [];
  t.mock.method(fsp, 'opendir', async (dir, { bufferSize }) => {
    assert.equal(bufferSize, 1);
    const rel = path.relative(root, dir);
    opened.push(rel);
    return {
      async *[Symbol.asyncIterator]() {
        for (const entry of entries.get(rel)) {
          readCount++;
          yield entry;
        }
        const filler = rel === 'a-first' ? 100000 : rel === 'a-second' ? 99994 + overLimit : 0;
        for (let i = 0; i < filler; i++) {
          readCount++;
          yield ignored;
        }
      },
    };
  });
  for (overLimit of [0, 1, 2]) {
    readCount = 0;
    opened.length = 0;
    const report = await runDoctor(root);
    assert.equal(readCount, overLimit ? 200000 : 199999);
    assert.deepEqual(opened, overLimit ? ['', 'a-first', 'a-second'] : ['', 'a-first', 'a-second', 'z-last']);
    assert.deepEqual(messages(report, 'fix'), []);
    assert.deepEqual(messages(report, 'look'), overLimit ? [duplicate(copy), incompleteScan('duplicate copies')] : [duplicate(copy)]);
  }
});

test('unreadable folders need a look and do not stop later folders', async (t) => {
  const root = await workspace();
  fs.mkdirSync(path.join(root, 'a-unreadable'));
  fs.mkdirSync(path.join(root, 'b-unreadable'));
  write(root, 'z-readable/plan.md', 'original');
  write(root, 'z-readable/plan (1).md', 'copy');
  const opendir = fsp.opendir;
  t.mock.method(fsp, 'opendir', (dir, ...args) => {
    if (dir.endsWith('-unreadable')) throw Object.assign(new Error('Permission denied'), { code: 'EACCES' });
    return opendir(dir, ...args);
  });
  const report = await runDoctor(root);
  assert.deepEqual(messages(report, 'fix'), []);
  assert.deepEqual(messages(report, 'look'), [
    'Could not read "a-unreadable". Check its permissions.',
    'Could not read "b-unreadable". Check its permissions.',
    possibleDuplicate('z-readable/plan (1).md', 'z-readable/plan.md'),
  ]);
});

test('duplicate paths replace each control and any inner quote', {
  skip: process.platform === 'win32' && 'Windows filenames cannot contain these characters',
}, async () => {
  const root = await workspace();
  const name = 'say "hi"\n\t\x1b\u2028\u2029';
  write(root, `company/${name}.md`, 'original');
  write(root, `company/${name} (1).md`, 'copy');
  assert.deepEqual(messages(await runDoctor(root), 'look'), [
    possibleDuplicate("company/say 'hi'\\u000a\\u0009\\u001b\\u2028\\u2029 (1).md", "company/say 'hi'\\u000a\\u0009\\u001b\\u2028\\u2029.md"),
  ]);
});

test('Git and nested repository findings name a generic sync folder naturally', async (t) => {
  const syncRoot = await fsp.realpath(tmp());
  const root = path.join(syncRoot, 'work');
  await scaffold(sampleConfig({ outputDir: root }));
  write(root, '.git/HEAD', 'ref: refs/heads/main\n');
  write(root, 'code/my repo/.git/HEAD', 'ref: refs/heads/main\n');
  write(root, 'code/ordinary/.git', 'not a Git pointer');
  const realpath = fsp.realpath;
  t.mock.method(fsp, 'realpath', (file, ...args) => file === path.join(homedir(), 'Library', 'CloudStorage')
    ? Promise.resolve(syncRoot) : realpath(file, ...args));
  const report = await runDoctor(root);
  assert.deepEqual(report.keeping, { sync: 'a sync app', git: true, gitInside: true });
  const look = messages(report, 'look');
  assert.ok(look.includes('This folder is a git repository inside a synced folder. Tell your AI: "Follow Git and sync together in _system/checkup.md." It keeps the files here and moves the history out, and asks you first when the history belongs to a bigger project.'));
  assert.deepEqual(look.filter((m) => m.startsWith('Code repository')), [
    'Code repository inside a synced folder: "code/my repo". Tell your AI: "Move this repository out of the synced folder and note where it went."',
  ]);
});

test('findings replace control characters and line separators from paths and table cells', {
  skip: process.platform === 'win32' && 'Windows filenames cannot contain control characters',
}, async () => {
  const root = await workspace('weekly');
  finishKickoff(root, 'weekly');
  write(root, 'projects/line\nbreak\tname\u2028x\u2029y/notes.md', 'notes');
  write(root, 'team/roles/dispatch\x1b[31m lead.md', 'role');
  write(root, 'company/monthly\tplan.md', 'original');
  write(root, 'company/monthly\tplan 2.md', 'copy');
  write(root, 'team/todos.md', 'To-do | Due | Done\n--- | --- | ---\nCheck dates | soon\u0085later |');
  const report = await runDoctor(root, { today: '2026-03-04' });
  const look = messages(report, 'look');
  assert.ok(look.some((message) => message.startsWith('"projects/line\\u000abreak\\u0009name\\u2028x\\u2029y/" is not in')));
  assert.ok(look.some((message) => message.startsWith('"team/roles/dispatch\\u001b[31m lead.md" is not in')));
  assert.ok(look.includes(possibleDuplicate('company/monthly\\u0009plan 2.md', 'company/monthly\\u0009plan.md')));
  assert.ok(look.includes('Invalid Due date "soon later" in team/todos.md. Use YYYY-MM-DD and a real calendar date.'));
  for (const { message } of report.findings) assert.doesNotMatch(message, /[\p{Cc}\u2028\u2029]/u);
});

test('an oversized AGENTS.md is flagged', async () => {
  const root = await workspace();
  fs.appendFileSync(path.join(root, 'AGENTS.md'), '\nextra line'.repeat(120));
  const look = messages(await runDoctor(root, { today: '2026-02-10' }), 'look');
  assert.ok(look.some((m) => m.startsWith('AGENTS.md is ')));
});

for (const style of ['weekly', 'growth', 'goals']) {
  test(`a new ${style} team reports only that the kickoff is waiting`, async () => {
    const root = await workspace(style);
    const report = await runDoctor(root, { today: '2026-02-10' });
    assert.equal(report.healthy, true);
    assert.deepEqual(messages(report, 'fix'), []);
    const look = messages(report, 'look');
    assert.equal(look.length, 1, look.join('\n'));
    assert.match(look[0], /kickoff has not been run/);
  });

  test(`a running ${style} team is clean, then goes stale`, async () => {
    const root = await workspace(style);
    finishKickoff(root, style);
    const fresh = await runDoctor(root, { today: '2026-03-04' });
    assert.deepEqual(messages(fresh, 'look'), []);
    assert.deepEqual(messages(fresh, 'fix'), []);

    const stale = messages(await runDoctor(root, { today: '2026-04-20' }), 'look');
    assert.ok(stale.some((m) => m.includes('team log has been quiet for 48 days')));
    assert.ok(stale.some((m) => m.includes('last session notes in team/meetings/ are from 2026-03-02')));
    assert.ok(stale.some((m) => (style === 'goals' ? m.includes('measures') : m.includes('newest week in team/numbers.md is 2026-03-02'))));
  });
}

test('overdue to-dos, old issues, loose priorities and waiting decisions are counted', async () => {
  const root = await workspace('weekly');
  finishKickoff(root, 'weekly');
  write(root, 'team/todos.md', '# To-dos\n\n| To-do | Owner | Due | Done |\n|---|---|---|---|\n| Call the bank | Finance Lead | 2026-02-20 | |\n| Send invoice | Finance Lead | 2026-02-25 | 2026-02-25 |\n| Draft post | Marketing Lead | 2026-03-01 | |\n| Later | Sales Lead | 2026-03-20 | |\n');
  write(root, 'team/issues.md', '# Open issues\n\n| Opened | What is wrong (one sentence) | What it costs | Raised by | Owner | Status | Decision and next step |\n|---|---|---|---|---|---|---|\n| 2026-01-05 | Leads are slow | 4 hours | Sales Lead | Marketing Lead | open | |\n| 2026-01-06 | Old and solved | 1 hour | Sales Lead | Sales Lead | solved | done |\n| 2026-03-01 | New one | 1 day | Owner | Sales Lead | open | |\n');
  write(root, 'team/priorities.md', '# Quarterly priorities\n\n| # | Priority | Owner | Due | Status | Note |\n|---|---|---|---|---|---|\n| 1 | Ship the site | Marketing Lead | 2026-03-31 | on track | |\n| 2 | Hire a tech | | 2026-03-31 | | |\n');
  write(root, 'team/for-owner.md', '# For the owner\n\n| Asked | Decision needed | Options | Recommendation and why | Answer | Carried out |\n|---|---|---|---|---|---|\n| 2026-02-15 | Raise prices? | A or B | A | | |\n| 2026-02-16 | New logo? | A or B | B | B | 2026-02-17 |\n| 2026-03-03 | Fresh one | A or B | A | | |\n');
  const look = messages(await runDoctor(root, { today: '2026-03-04' }), 'look');
  assert.ok(look.includes('2 to-dos in team/todos.md are past due (oldest: 2026-02-20).'), look.join('\n'));
  assert.ok(look.includes('1 issue in team/issues.md has been open for more than 30 days.'));
  assert.ok(look.includes('1 priority in team/priorities.md has no owner or no status.'));
  assert.ok(look.includes('1 decision in team/for-owner.md has waited on the owner for more than a week.'));
  assert.ok(!look.some((m) => m.includes('Carried out')), 'the answered decision was carried out');
});

test('pending kickoff still checks real work across multiple tables and validates date cells', async () => {
  const root = await workspace('weekly');
  fs.appendFileSync(path.join(root, 'team/priorities.md'), '\nPriority | Owner | Due | Status\n--- | --- | --- | ---\nFinish handbook | | next week | open\n');
  write(root, 'team/issues.md', 'Opened | Issue | Status\n--- | --- | ---\n2026-01-01 | Pipeline stalls | unsolved\n');
  write(root, 'team/todos.md', [
    'To-do | Due | Done',
    '--- | --- | ---',
    'Call the bank | 2026-02-20 | 2026-02-30',
    'Send invoice | 2026-02-20 | 2026-02-27',
    'No real deadline | last week |',
    '',
    '| To-do | Due | Done |',
    '| --- | --- | --- |',
    '| Review A \\| B | 2026-02-25 | yes |',
    '',
    '~~~markdown',
    'To-do | Due | Done',
    '--- | --- | ---',
    'Ignore the example | 2026-02-20 |',
    '~~~',
  ].join('\n'));
  write(root, 'team/for-owner.md', [
    'Asked | Decision needed | Answer | Carried out',
    '--- | --- | --- | ---',
    '2026-02-20 | Old pending | |',
    '2026-02-20 | Old answered | Yes |',
    '2026-02-25 | Exactly one week | Yes |',
    '2026-02-20 | Acted on | Yes | 2026-02-21',
    '2026-02-20 | Bad date | Yes | yesterday',
    '',
    '| Asked | Decision needed | Answer |',
    '| --- | --- | --- |',
    '| 2026-02-23 | Another pending | |',
    '| 2026-02-21 | Older columns | Yes |',
  ].join('\n'));

  const look = messages(await runDoctor(root, { today: '2026-03-04' }), 'look');
  assert.ok(look.some((m) => m.includes('kickoff has not been run')));
  assert.ok(look.some((m) => m.startsWith('2 to-dos in team/todos.md are past due')));
  assert.ok(look.some((m) => m.startsWith('1 issue in team/issues.md has been open')));
  assert.ok(look.some((m) => m.startsWith('1 priority in team/priorities.md has no owner')));
  assert.ok(look.some((m) => m.startsWith('2 decisions in team/for-owner.md have waited')));
  assert.ok(look.some((m) => m.startsWith('1 answered decision in team/for-owner.md has no Carried out date')));
  for (const [file, value] of [
    ['team/todos.md', '2026-02-30'],
    ['team/todos.md', 'last week'],
    ['team/todos.md', 'yes'],
    ['team/priorities.md', 'next week'],
    ['team/for-owner.md', 'yesterday'],
  ]) {
    assert.ok(look.some((m) => m.includes(file) && m.includes(`"${value}"`)), look.join('\n'));
  }
  assert.ok(!look.some((m) => /no week filled|no dated work entries|No weekly meeting notes/i.test(m)));
});

test('the newest real non-future numbers week includes all tables and counts unavailable values', async () => {
  const root = await workspace('growth');
  finishKickoff(root, 'growth');
  write(root, 'team/numbers.md', [
    'Number | Owner | Goal | Scope | 2026-02-23 | 2026-03-09 | 2026-02-29 | soon',
    '--- | --- | --- | --- | --- | --- | --- | ---',
    'Zero is a value | Team | 50 | Company | 0 | 12 | 12 | 12',
    'Unavailable | Team | 50 | Company | no data | 12 | 12 | 12',
    'Missing | Team | 50 | Company | | 12 | 12 | 12',
    '',
    '| Number | Owner | Goal | 2026-02-16 |',
    '| --- | --- | --- | --- |',
    '| Other number | Team | 5 | 5 |',
  ].join('\n'));
  const look = messages(await runDoctor(root, { today: '2026-03-05' }), 'look');
  assert.ok(look.includes('2 numbers in team/numbers.md have no value for the week of 2026-02-23.'));
  assert.ok(look.includes('1 number in team/numbers.md says no data and has no to-do to get it.'));
  assert.ok(look.some((m) => m.includes('2026-03-09') && m.includes('future') && m.includes('team/numbers.md')));
  assert.ok(look.some((m) => m.includes('Invalid week date "2026-02-29"') && m.includes('team/numbers.md')));
  assert.ok(!look.some((m) => m.includes('"soon"')));
  assert.ok(!look.some((m) => m.includes('Invalid week date "Scope"')));
});

for (const style of ['weekly', 'goals']) {
  test(`the ${style} check treats no data separately and requires an open to-do naming the number`, async () => {
    const root = await workspace(style);
    finishKickoff(root, style);
    const goals = style === 'goals';
    const page = goals ? 'team/goals.md' : 'team/numbers.md';
    const noun = goals ? 'measure' : 'number';
    const rows = [
      ['Gross sales (weekly)', 'No Data'],
      ['Customers refunds', 'no data'],
      ['Bookings', 'no data'],
      ['Returns', 'no data'],
      ['Fresh leads', '12'],
      ['Open tickets', ''],
    ];
    write(root, page, [
      goals ? 'Measure | Now | Updated' : 'Number | Owner | 2026-03-02',
      '--- | --- | ---',
      ...rows.map(([name, value]) => goals ? `${name} | ${value} | 2026-03-02` : `${name} | Team | ${value}`),
    ].join('\n'));
    write(root, 'team/todos.md', [
      'To-do | Due | Done',
      '--- | --- | ---',
      'Find GROSS SALES (WEEKLY) | 2026-03-05 |',
      'Get the CUSTOMER-REFUND total | 2026-03-05 |',
      'Get Bookings | 2026-03-03 | 2026-03-03',
      'Review nonreturns | 2026-03-05 |',
    ].join('\n'));
    const look = messages(await runDoctor(root, { today: '2026-03-04' }), 'look');
    assert.ok(look.includes(`1 ${noun} in ${page} has no value for the week of 2026-03-02.`));
    assert.ok(look.includes(`2 ${noun}s in ${page} say no data and have no to-do to get them.`));

    fs.appendFileSync(path.join(root, 'team/todos.md'), '\nGet the booking total | 2026-03-05 |\n');
    const updated = messages(await runDoctor(root, { today: '2026-03-04' }), 'look');
    assert.ok(updated.includes(`1 ${noun} in ${page} says no data and has no to-do to get it.`));
  });
}

test('numbers week checks ignore metadata and flag date-like headers with the wrong format', async () => {
  const root = await workspace('weekly');
  finishKickoff(root, 'weekly');
  write(root, 'team/numbers.md', [
    'Number | Owner | Goal | Source | Notes | 12/07/2026 | 2026-03-02',
    '--- | --- | --- | --- | --- | --- | ---',
    'New leads | Team | 50 | CRM | Follow up Friday | 12 | 12',
  ].join('\n'));
  const look = messages(await runDoctor(root, { today: '2026-03-04' }), 'look');
  assert.deepEqual(look, ['Invalid week date "12/07/2026" in team/numbers.md. Use YYYY-MM-DD and a real calendar date.']);
});

test('measures across goals count updates in the newest Monday-to-Sunday week', async () => {
  const root = await workspace('goals');
  finishKickoff(root, 'goals');
  write(root, 'team/goals.md', [
    'Measure | Now | Updated',
    '--- | --- | ---',
    'Current | 10 | 2026-03-04',
    'Also current | 0 | 2026-03-02',
    'Blank | | 2026-03-03',
    'Future | 30 | 2026-03-17',
    '',
    '| Measure | Now | Updated |',
    '| --- | --- | --- |',
    '| Old | 5 | 2026-03-01 |',
    '| No date | 5 | |',
    '| Bad date | 5 | 2026-02-31 |',
  ].join('\n'));
  const look = messages(await runDoctor(root, { today: '2026-03-04' }), 'look');
  assert.ok(look.some((m) => m.includes('5 measures in team/goals.md have no value for the week of 2026-03-02')));
  assert.ok(look.some((m) => m.includes('Invalid Updated date "2026-02-31" in team/goals.md')));
});

test('post-kickoff checks require dated log entries and ignore unrelated meeting filenames', async () => {
  const root = await workspace('weekly');
  finishKickoff(root, 'weekly');
  write(root, 'team/log.md', '# Team log\n\n```md\n- 2026-03-12 (Example): This is a sample.\n```\n');
  write(root, 'team/meetings/2030-03-15-weekly.txt', '# Miscellaneous\n');
  write(root, 'team/meetings/2026-03-11-monthly.md', '# Wrong type of meeting\n');
  fs.mkdirSync(path.join(root, 'team/meetings/2026-03-11-weekly.md'));
  const look = messages(await runDoctor(root, { today: '2026-03-12' }), 'look');
  assert.ok(look.some((m) => m.includes('team/log.md has no dated work entries')));
  assert.ok(look.some((m) => m.includes('last session notes in team/meetings/ are from 2026-03-02')));
});

test('repeated future log dates collapse into one finding with the entry count', async () => {
  const root = await workspace('weekly');
  finishKickoff(root, 'weekly');
  fs.appendFileSync(path.join(root, 'team/log.md'), [10, 10, 11, 12, 13]
    .map((day) => `- 2026-03-${day}: Work entry.\n`).join(''));
  const look = messages(await runDoctor(root, { today: '2026-03-04' }), 'look');
  assert.deepEqual(look, ['5 log entries in team/log.md are dated in the future. Check the dates.']);
});

test('the role chart and the role files must agree', async () => {
  const root = await workspace('weekly');
  write(root, 'team/roles/legal-lead.md', '# Legal Lead\n');
  fs.appendFileSync(path.join(root, 'team/roles/README.md'), '\n| Support Lead | AI | support | `support-lead.md` |\n');
  const report = await runDoctor(root, { today: '2026-02-10' });
  assert.ok(messages(report, 'look').some((m) => m.startsWith('"team/roles/legal-lead.md" is not in the role chart')));
  assert.ok(messages(report, 'fix').some((m) => m.includes('The role chart lists "team/roles/support-lead.md"')));
});

test('role pages with blank kickoff fields are counted only after kickoff', async () => {
  const root = await workspace('weekly', { departments: ['dispatch', 'purchasing'] });
  const remarks = async () => messages(await runDoctor(root, { today: '2026-03-04' }), 'look');
  assert.ok(!(await remarks()).some((m) => m.includes('role pages in team/roles/ still')));
  write(root, 'team/priorities.md', '# Quarterly priorities\n');
  assert.ok(!(await remarks()).some((m) => m.includes('role pages in team/roles/ still')));
  finishKickoff(root, 'weekly');
  assert.ok((await remarks()).includes(
    '2 role pages in team/roles/ still have blanks. Tell your AI: "Fill in the blank role pages."'));
  write(root, 'team/roles/dispatch-lead.md', '# Dispatch lead\n\nManage the schedule.');
  assert.ok((await remarks()).includes(
    '1 role page in team/roles/ still has blanks. Tell your AI: "Fill in the blank role pages."'));
});

test('blank jobs in team/CONTEXT.md are reported only after kickoff', async () => {
  const root = await workspace('weekly', { departments: ['dispatch'] });
  const blankRows = 'team/CONTEXT.md still has blank rows under Who does what. Tell your AI: "Fill in the blank rows in team/CONTEXT.md."';
  const check = () => runDoctor(root, { today: '2026-03-04' });
  assert.ok(!messages(await check(), 'look').includes(blankRows));
  write(root, 'team/priorities.md', '# Quarterly priorities\n');
  assert.ok(!messages(await check(), 'look').includes(blankRows));

  finishKickoff(root, 'weekly');
  write(root, 'team/roles/dispatch-lead.md', '# Dispatch lead\n\nManage the schedule.');
  assert.ok(messages(await check(), 'look').includes(blankRows));
  write(root, 'team/CONTEXT.md', read(root, 'team/CONTEXT.md')
    .replace(/\[TBD at kickoff[^\]]*\]/g, 'Manage the schedule.'));
  assert.ok(!messages(await check(), 'look').includes(blankRows));
});

test('a plain checkup never writes', async () => {
  const root = await workspace('growth');
  finishKickoff(root, 'growth');
  fs.rmSync(path.join(root, 'GEMINI.md'));
  const before = tree(root);
  await runDoctor(root, { today: '2026-06-01' });
  assert.deepEqual(tree(root), before);
});

test('helpers', () => {
  const tables = parseTables('| A | B |\n|---|---|\n| 1 | 2 |\n|  |  |\n\ntext\n\n| C |\n|:--|\n| x |\n');
  assert.equal(tables.length, 2);
  assert.deepEqual(tables[0], { headers: ['A', 'B'], rows: [['1', '2']] });
  assert.deepEqual(tables[1].rows, [['x']]);
  assert.equal(daysBetween('2026-02-27', '2026-03-02'), 3);
  assert.equal(daysBetween('2026-03-02', '2026-02-27'), -3);
  assert.deepEqual(
    routedPaths('See `company/voice-brand.md`, `products/[name]/CONTEXT.md`, `q2-campaign/`, `CONTEXT.md` and `on track`.'),
    ['company/voice-brand.md', 'CONTEXT.md']
  );
  assert.deepEqual(routedPaths('`numbers.md`, `schedule/`, `on track`, `departments/<area>/`', { relative: true }), ['numbers.md', 'schedule/']);
});

test('table parsing handles adjacent complete tables, escaped pipes, and fenced examples', () => {
  const text = [
    '| A | B |',
    '| :-- | --: |',
    '3 \\| 4 | 5',
    '| C | D |',
    '| --- | --- |',
    '| 6 | 7 |',
    '',
    '| incomplete | table |',
    '| no | separator |',
    '',
    '  ````md',
    '| fenced | table |',
    '| --- | --- |',
    '```',
    '| another | example |',
    '| --- | --- |',
    '  ````',
    '',
    'First | Second',
    '--- | ---',
    '  | 8 | 9 |',
  ].join('\n');
  assert.deepEqual(parseTables(text), [
    { headers: ['A', 'B'], rows: [['3 | 4', '5']] },
    { headers: ['C', 'D'], rows: [['6', '7']] },
    { headers: ['First', 'Second'], rows: [['8', '9']] },
  ]);
});

test('a recorded owner choice to keep git history in a synced folder ends the reminder', async () => {
  const local = await workspace();
  const fakeDropbox = path.join(tmp(), 'Dropbox');
  fs.mkdirSync(fakeDropbox);
  const root = path.join(fakeDropbox, 'workspace');
  fs.renameSync(local, root);
  write(fakeDropbox, '.git/HEAD', 'ref: refs/heads/main\n');
  const agents = read(root, 'AGENTS.md');
  const section = '\n## This folder syncs\n\n- One device writes at a time.\n';
  const choice = '- The owner chose to keep the git history in this synced folder.\n';
  const reminder = (report) => messages(report, 'look').filter((m) => m.startsWith('This folder is a git repository inside Dropbox.'));

  write(root, 'AGENTS.md', agents + section);
  const asked = await runDoctor(root);
  assert.equal(asked.keeping.gitInside, true);
  assert.equal(reminder(asked).length, 1);

  write(root, 'AGENTS.md', agents + section + choice);
  const before = tree(root);
  const settled = await runDoctor(root);
  assert.equal(settled.keeping.gitInside, true);
  assert.deepEqual(reminder(settled), []);
  assert.deepEqual(tree(root), before);

  write(root, 'AGENTS.md', agents + section + '\n```md\n' + choice + '```\n');
  assert.equal(reminder(await runDoctor(root)).length, 1);
});
