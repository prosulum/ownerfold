import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { scaffold, addTeam, assertInside, buildPlan, workspaceExists, inferConfig, readManifest } from '../src/scaffold.js';
import { TEAM_STYLES, teamFileList, quarterInfo, titleFromSlug, withTeamBlock, teamBlockState, TEAM_BLOCK_MARKERS, fill } from '../src/team.js';
import { runDoctor } from '../src/doctor.js';
import { exampleConfig, loadConfigFile, normalizeConfig, today } from '../src/config.js';
import { RUN } from '../src/help.js';
import { tmp, sampleConfig, walk, tree, run, read, exists } from './helpers.js';

const STYLES = Object.keys(TEAM_STYLES);

test('a folders-only workspace has the map, the router, and no team', async () => {
  const root = tmp();
  const result = await scaffold(sampleConfig({ outputDir: root }));
  for (const f of [
    'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'CONTEXT.md', 'PROJECT-REGISTRY.md',
    'company/voice-brand.md', 'company/products.md', 'company/sop-sources.md',
    'departments/marketing/CONTEXT.md', 'departments/finance/CONTEXT.md',
    'products/pickbot-3000/CONTEXT.md',
    '_system/CONTEXT.md', '_system/checkup.md', '_system/ownerfold.json',
    '_system/templates/biz-initiative/CONTEXT.md', '_system/templates/process/CONTEXT.md',
    '_system/templates/product-build/CONTEXT.md',
  ]) {
    assert.ok(exists(root, f), `missing ${f}`);
  }
  assert.ok(exists(root, 'projects'));
  assert.ok(exists(root, 'departments/sales/output'));
  assert.ok(!exists(root, 'team'));
  assert.equal(result.kept.length, 0);
  assert.ok(!read(root, 'AGENTS.md').includes('## The team'));
  assert.ok(!read(root, 'CONTEXT.md').includes('team/CONTEXT.md'));
  assert.ok(await workspaceExists(root));
});

test('AGENTS.md is the map; CLAUDE.md imports it; GEMINI.md points to it', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const agents = read(root, 'AGENTS.md');
  assert.match(agents, /^# Acme Robotics: Workspace Map/);
  assert.ok(agents.includes('**Owner:** Dana'));
  assert.ok(agents.split('\n').length < 200, 'AGENTS.md must stay under 200 lines');
  assert.ok(read(root, 'CLAUDE.md').startsWith('@AGENTS.md\n'));
  assert.equal(read(root, 'GEMINI.md'), 'Read AGENTS.md first. It is the map for this folder.\n');
});

test('navigation rows exist only for the areas that were chosen', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root, departments: ['operations', 'Research Lab'] }));
  const agents = read(root, 'AGENTS.md');
  assert.ok(agents.includes('departments/operations/CONTEXT.md'));
  assert.ok(agents.includes('**Work on Research Lab**'));
  assert.ok(!agents.includes('departments/marketing/'));
  assert.ok(!agents.includes('departments/sales/'));
});

test('an area named constructor gets the same map row and page as any custom area', async () => {
  const root = tmp();
  const config = sampleConfig({ outputDir: root, departments: ['constructor'] });
  await scaffold(config);
  assert.ok(read(root, 'AGENTS.md').includes('| **Work on Constructor** | `departments/constructor/CONTEXT.md` |'));
  const page = read(root, 'departments/constructor/CONTEXT.md');
  assert.match(page, /^# Constructor: Department Workspace\n/);
  assert.ok(page.includes('[TBD: define the goal for Constructor]'));
});

test('dry-run reports a plan but writes nothing', async () => {
  const root = path.join(tmp(), 'ws');
  const before = tree(path.dirname(root));
  const result = await scaffold(sampleConfig({ outputDir: root, team: 'weekly' }), { dryRun: true });
  assert.deepEqual(tree(path.dirname(root)), before);
  assert.ok(result.created.includes('AGENTS.md'));
  assert.ok(result.created.includes('team/CONTEXT.md'));
  assert.ok(!fs.existsSync(root));
});

test('running again keeps every existing file, edits included', async () => {
  const root = tmp();
  const config = sampleConfig({ outputDir: root });
  await scaffold(config);
  fs.writeFileSync(path.join(root, 'company/voice-brand.md'), 'my own words');
  fs.rmSync(path.join(root, 'GEMINI.md'));
  const before = tree(root);
  const again = await scaffold(config);
  const after = tree(root);
  delete after['GEMINI.md'];
  assert.deepEqual(after, before);
  assert.deepEqual(again.created, ['GEMINI.md']);
  assert.deepEqual(again.overwritten, []);
  assert.ok(again.kept.includes('company/voice-brand.md'));
  assert.equal(read(root, 'company/voice-brand.md'), 'my own words');
});

test('force replaces existing files and says so', async () => {
  const root = tmp();
  const config = sampleConfig({ outputDir: root });
  await scaffold(config);
  fs.writeFileSync(path.join(root, 'CONTEXT.md'), 'edited');
  const forced = await scaffold(config, { force: true });
  assert.ok(forced.overwritten.includes('CONTEXT.md'));
  assert.deepEqual(forced.created, []);
  assert.notEqual(read(root, 'CONTEXT.md'), 'edited');
});

test('init protects a folders-only workspace in preview and on disk, and force installs a complete team', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const agents = path.join(root, 'AGENTS.md');
  fs.appendFileSync(agents, '\nMy own instructions.\n');
  const snapshot = () => tree(root);
  const before = snapshot();
  const config = sampleConfig({ outputDir: root, team: 'weekly' });
  for (const dryRun of [true, false]) {
    await assert.rejects(scaffold(config, { dryRun }), {
      message: `This folder already has a workspace without a team. To add one, run: ${RUN} add-team --team weekly`,
    });
    assert.deepEqual(snapshot(), before);
  }
  const preview = await scaffold(config, { dryRun: true, force: true });
  assert.ok(preview.overwritten.includes('AGENTS.md'));
  assert.ok(preview.created.includes('team/CONTEXT.md'));
  assert.deepEqual(snapshot(), before);

  const installed = await scaffold(config, { force: true });
  assert.deepEqual(installed, preview);
  assert.equal((await readManifest(root)).team.style, 'weekly');
  assert.equal(teamBlockState(read(root, 'AGENTS.md')), 'present');
  assert.ok(read(root, 'CONTEXT.md').includes('team/CONTEXT.md'));
  assert.equal((await runDoctor(root)).healthy, true);
});

test('traversal-shaped names stay inside the workspace and newlines cannot add a Markdown heading', async () => {
  const parent = tmp();
  const root = path.join(parent, 'workspace');
  const config = normalizeConfig({
    company: { name: 'Evil\n# Injected', description: 'x `rm -rf` | y' },
    departments: ['../../outside', 'ok dept'],
    products: [{ name: '../../../etc/passwd' }],
    infra: { hasLocalServer: true, localServerName: '../../boom' },
    outputDir: root,
  });
  await scaffold(config);
  const files = walk(root);
  assert.ok(files.every((f) => !f.includes('..')));
  assert.ok(exists(root, 'departments/outside/CONTEXT.md'));
  assert.ok(exists(root, 'products/etcpasswd/CONTEXT.md'));
  assert.ok(exists(root, '_system/infra/boom.md'));
  assert.deepEqual(fs.readdirSync(parent), ['workspace']);
  const agents = read(root, 'AGENTS.md');
  assert.match(agents, /^# Evil # Injected: Workspace Map\n/);
  assert.ok(!/^# Injected/m.test(agents));
  assert.ok(!agents.includes('`rm -rf`'));
});

for (const style of STYLES) {
  test(`the ${style} team installs every file its style needs`, async () => {
    const root = tmp();
    const config = sampleConfig({ outputDir: root, team: style });
    await scaffold(config);
    for (const f of teamFileList(style, config.departments)) assert.ok(exists(root, f), `missing ${f}`);
    assert.ok(exists(root, 'team/reports/output'));
    assert.ok(exists(root, 'team/archive'));

    const context = read(root, 'team/CONTEXT.md');
    assert.ok(context.includes(`**Style:** ${TEAM_STYLES[style].name}`));
    assert.ok(context.split('\n').includes('| Role | Held by | The job in one line |'));
    assert.ok(context.includes('| Owner | Dana |'));
    assert.ok(context.includes('| Chief of Staff | AI |'));
    assert.ok(context.includes('| Finance Lead | AI |'));

    const chart = read(root, 'team/roles/README.md');
    for (const d of config.departments) assert.ok(chart.includes(`\`${d}-lead.md\``));

    const agents = read(root, 'AGENTS.md');
    assert.ok(agents.includes('## The team'));
    assert.ok(agents.includes('| "Change the team style" | Follow "Change the style" in `team/START-HERE.md` |'));
    assert.ok(agents.includes('team/schedule/kickoff.md'));
    assert.ok(agents.split('\n').length < 200);
    assert.ok(read(root, 'CONTEXT.md').includes('team/CONTEXT.md'));

    // Every schedule prompt in the README points at a file that exists.
    const schedule = read(root, 'team/schedule/README.md');
    const prompts = [...schedule.matchAll(/Read (team\/schedule\/[\w-]+\.md)/g)].map((m) => m[1]);
    assert.ok(prompts.length >= 4, 'expected at least four scheduled prompts');
    for (const p of prompts) assert.ok(exists(root, p), `schedule points at missing ${p}`);

    // No template placeholder survives.
    for (const f of walk(root)) {
      const text = read(root, f);
      assert.ok(!/\{\{\w+\}\}/.test(text), `${f} has an unfilled placeholder`);
      assert.ok(!text.includes('undefined'), `${f} contains "undefined"`);
    }
  });
}

test('each style differs where it should', async () => {
  const roots = {};
  for (const style of STYLES) {
    roots[style] = tmp();
    await scaffold(sampleConfig({ outputDir: roots[style], team: style }));
  }
  assert.ok(exists(roots.weekly, 'team/plan.md') && exists(roots.weekly, 'team/numbers.md'));
  assert.ok(!exists(roots.weekly, 'team/money.md') && !exists(roots.weekly, 'team/goals.md'));
  assert.ok(exists(roots.growth, 'team/money.md'));
  assert.ok(exists(roots.growth, 'team/schedule/daily-check-in.md'));
  assert.ok(exists(roots.growth, 'team/schedule/monthly-review.md'));
  assert.ok(exists(roots.goals, 'team/goals.md'));
  assert.ok(exists(roots.goals, 'team/schedule/weekly-check-in.md'));
  assert.ok(!exists(roots.goals, 'team/priorities.md') && !exists(roots.goals, 'team/numbers.md'));
  assert.ok(!exists(roots.goals, 'team/issues.md'));
  assert.ok(read(roots.goals, 'team/schedule/work-session.md').includes('../goals.md'));
  assert.ok(read(roots.weekly, 'team/schedule/work-session.md').includes('../priorities.md'));
  assert.ok(read(roots.growth, 'team/money.md').includes('the Finance Lead'));
});

test('the money page falls to the Chief of Staff when there is no finance area', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root, team: 'growth', departments: ['sales'] }));
  assert.ok(read(root, 'team/money.md').includes('This page belongs to the Chief of Staff.'));
});

test('a team works with no owner name and with areas ownerfold has no preset for', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root, team: 'weekly', owner: '', departments: ['hr', 'field-crew'] }));
  assert.ok(read(root, 'team/roles/README.md').includes('| Owner | [your name] |'));
  assert.ok(read(root, 'team/CONTEXT.md').startsWith('# The team'));
  assert.ok(read(root, 'team/roles/hr-lead.md').startsWith('# HR Lead'));
  assert.ok(read(root, 'team/roles/field-crew-lead.md').includes('[TBD at kickoff'));
});

test('lead pages list three to five duties, with exactly three prompts for a custom area', async () => {
  const root = tmp();
  const departments = ['marketing', 'sales', 'operations', 'finance', 'hr', 'customer-success',
    'product', 'engineering', 'networking', 'field-crew'];
  await scaffold(sampleConfig({ outputDir: root, team: 'weekly', departments }));
  for (const dept of departments) {
    const lead = read(root, `team/roles/${dept}-lead.md`);
    const section = lead.split('## What this role does\n')[1].split('\n## ')[0];
    const duties = [...section.matchAll(/^\d+\. (.+)$/gm)].map((match) => match[1]);
    assert.ok(duties.length >= 3 && duties.length <= 5, `${dept} has ${duties.length} duties`);
    if (dept === 'field-crew') assert.deepEqual(duties, Array(3).fill('[TBD at kickoff]'));
  }
});

test('the manifest records what was installed and nothing else', async () => {
  const root = tmp();
  const config = sampleConfig({
    outputDir: root,
    team: 'goals',
    company: {
      name: 'Acme Robotics', description: 'We build warehouse robots.', date: '2026-02-10',
      tagline: 'Robots at work.', website: 'https://example.com', industry: 'Robotics',
    },
    infra: {
      hasVps: true, vpsHost: 'example.com', vpsSshAlias: 'acme',
      hasLocalServer: true, localServerName: 'Workshop',
    },
  });
  await scaffold(config);
  const m = await readManifest(root);
  assert.deepEqual(Object.keys(m).sort(), ['company', 'created', 'departments', 'infra', 'owner', 'ownerfold', 'products', 'team']);
  assert.equal(m.created, config.company.date);
  assert.deepEqual(m.team, { style: 'goals', added: today() });
  assert.deepEqual(m.products, config.products);
  assert.deepEqual(m.infra, config.infra);
  assert.deepEqual((await inferConfig(root)).config, { ...config, team: m.team });
  assert.deepEqual(m.departments, ['marketing', 'sales', 'operations', 'finance']);
  assert.ok(!JSON.stringify(m).includes(root), 'the manifest must not hold a path from this computer');
});

test('add-team creates only new files and one marked section in AGENTS.md', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  fs.appendFileSync(path.join(root, 'AGENTS.md'), '\n## My own notes\n\nKeep this. \n\n  ');
  const before = tree(root);
  const originalMap = read(root, 'AGENTS.md');

  const result = await addTeam(root, 'weekly');
  assert.ok(result.agentsUpdated);
  assert.ok(result.created.every((f) => f.startsWith('team/')));

  const after = tree(root);
  for (const [f, entry] of Object.entries(before)) {
    if (f === 'AGENTS.md' || f === '_system/ownerfold.json') continue;
    assert.deepEqual(after[f], entry, `${f} was changed`);
  }
  const agents = read(root, 'AGENTS.md');
  assert.ok(agents.startsWith(originalMap), 'existing AGENTS.md text must be kept as it was');
  assert.ok(agents.includes('Keep this.'));
  assert.equal(agents.split('ownerfold:team:start').length - 1, 1);
  assert.equal((await readManifest(root)).team.style, 'weekly');
  assert.equal((await readManifest(root)).team.added, today());
  assert.ok(read(root, 'team/CONTEXT.md').includes('**Installed:** ' + today()));
  assert.deepEqual((await readManifest(root)).departments, ['marketing', 'sales', 'operations', 'finance']);
});

test('add-team twice changes nothing the second time', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  await addTeam(root, 'growth');
  fs.writeFileSync(path.join(root, 'team/plan.md'), 'our plan');
  const snapshot = () => tree(root);
  const before = snapshot();
  const second = await addTeam(root, 'growth');
  assert.deepEqual(second.created, []);
  assert.equal(second.agentsUpdated, false);
  assert.equal(second.manifestUpdated, false);
  assert.deepEqual(snapshot(), before);
});

test('add-team refuses to mix two styles, an unknown style, or a folder with no workspace', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root, team: 'weekly' }));
  await assert.rejects(() => addTeam(root, 'goals'), /already has a Weekly team/);
  await assert.rejects(() => addTeam(root, 'matrix'), /Unknown team style/);
  const blank = tmp();
  await assert.rejects(() => addTeam(blank, 'weekly'), {
    message: `No workspace found at "${blank}". To create one there, run: ${RUN} --output "${blank}"`,
  });
});

test('add-team dry-run writes nothing', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const before = tree(root);
  const agents = read(root, 'AGENTS.md');
  const result = await addTeam(root, 'weekly', { dryRun: true });
  assert.ok(result.created.includes('team/CONTEXT.md'));
  assert.deepEqual(tree(root), before);
  assert.equal(read(root, 'AGENTS.md'), agents);
});

test('add-team works on a workspace made by an older version (no manifest, old heading)', async () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, 'departments/sales'), { recursive: true });
  fs.mkdirSync(path.join(root, 'departments/support'), { recursive: true });
  const oldMap = '# Old Co \u2014 Workspace Map\r\n\r\n## What This Is\r\n\r\nFirst line.\r\nSecond line.\r\n\r\nOther text.\r\n';
  fs.writeFileSync(path.join(root, 'AGENTS.md'), oldMap);
  fs.writeFileSync(path.join(root, 'CONTEXT.md'), 'Router');
  fs.writeFileSync(path.join(root, 'PROJECT-REGISTRY.md'), 'Registry');
  const { config } = await inferConfig(root);
  assert.equal(config.company.name, 'Old Co');
  assert.equal(config.company.description, 'First line. Second line.');
  assert.deepEqual(config.departments, ['sales', 'support']);
  await addTeam(root, 'goals');
  assert.ok(exists(root, 'team/roles/support-lead.md'));
  assert.ok(read(root, 'AGENTS.md').startsWith(oldMap + '\r\n'));
  assert.equal((await readManifest(root)).company.name, 'Old Co');
});

test('inference reads UTF-8 BOMs in the workspace map, product page and team context', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root, team: 'goals' }));
  fs.rmSync(path.join(root, '_system/ownerfold.json'));
  fs.writeFileSync(path.join(root, 'products/pickbot-3000/CONTEXT.md'), '# PickBot 3000: Product Workspace\n');
  fs.writeFileSync(path.join(root, 'team/CONTEXT.md'), '**Style:** Goals\n**Installed:** 2026-02-10\n');
  for (const rel of ['AGENTS.md', 'products/pickbot-3000/CONTEXT.md', 'team/CONTEXT.md']) {
    fs.writeFileSync(path.join(root, rel), '\uFEFF' + read(root, rel));
  }
  const { config, diskStyle } = await inferConfig(root);
  assert.equal(config.company.name, 'Acme Robotics');
  assert.equal(config.products[0].name, 'PickBot 3000');
  assert.equal(diskStyle, 'goals');
  assert.equal(config.team.added, '2026-02-10');
});

test('small helpers', () => {
  assert.deepEqual(quarterInfo('2026-02-10'), { year: 2026, quarter: 1, end: '2026-03-31', label: '2026 Q1 (ends 2026-03-31)' });
  assert.equal(quarterInfo('2028-05-01').end, '2028-06-30');
  assert.equal(titleFromSlug('customer-success'), 'Customer Success');
  assert.equal(titleFromSlug('hr'), 'HR');
  assert.throws(() => fill('{{missing}}', {}), /no value/);
  const once = withTeamBlock('# Map\n', '<!-- ownerfold:team:start -->\nA\n<!-- ownerfold:team:end -->\n');
  const twice = withTeamBlock(once, '<!-- ownerfold:team:start -->\nB\n<!-- ownerfold:team:end -->\n');
  assert.equal(twice, once);
});

test('the planning quarter advances below 42 days remaining and rolls into the next year', () => {
  assert.equal(quarterInfo('2026-02-17').end, '2026-03-31');
  assert.equal(quarterInfo('2026-02-18').end, '2026-06-30');
  assert.equal(quarterInfo('2028-02-18').end, '2028-03-31');
  assert.equal(quarterInfo('2028-02-19').end, '2028-06-30');
  assert.equal(quarterInfo('2026-11-19').end, '2026-12-31');
  assert.deepEqual(quarterInfo('2026-11-20'), { year: 2027, quarter: 1, end: '2027-03-31', label: '2027 Q1 (ends 2027-03-31)' });
  assert.equal(quarterInfo('2026-12-31').end, '2027-03-31');
});

test('init and add-team both fill the future planning quarter while preserving the install date', async (t) => {
  const fixedDate = new Date(2026, 11, 10, 12).getTime();
  t.mock.method(globalThis, 'Date', class extends Date {
    constructor(...args) {
      super(...(args.length ? args : [fixedDate]));
    }
  });
  for (const style of STYLES) {
    const created = tmp();
    const upgraded = tmp();
    const config = sampleConfig({ outputDir: created, team: style });
    assert.notEqual(config.company.date, today());
    await scaffold(config);
    await scaffold(sampleConfig({ outputDir: upgraded }));
    await addTeam(upgraded, style);
    const target = style === 'goals' ? 'team/goals.md' : 'team/priorities.md';
    for (const root of [created, upgraded]) {
      assert.ok(read(root, target).includes('2027 Q1 (ends 2027-03-31)'));
      assert.ok(read(root, 'team/CONTEXT.md').includes('**Installed:** 2026-12-10'));
      assert.equal((await readManifest(root)).team.added, '2026-12-10');
    }
  }
});

test('the plan is the same data the scaffolder writes', async () => {
  const root = tmp();
  const config = sampleConfig({ outputDir: root, team: 'growth' });
  const plan = await buildPlan(config);
  await scaffold(config);
  assert.deepEqual(walk(root), plan.files.map(([f]) => f).sort());
});

test('empty workspaces still get the departments, products, and projects directories', async () => {
  const root = path.join(tmp(), 'new');
  const config = sampleConfig({ outputDir: root, departments: [], products: [] });
  const before = tree(path.dirname(root));
  const preview = await scaffold(config, { dryRun: true });
  assert.deepEqual(tree(path.dirname(root)), before);
  const result = await scaffold(config);
  assert.deepEqual(result.dirs, preview.dirs);
  for (const dir of ['departments', 'products', 'projects']) {
    assert.ok(fs.statSync(path.join(root, dir)).isDirectory());
  }
});

test('a workspace needs the manifest file or all three root files', async () => {
  const root = tmp();
  fs.writeFileSync(path.join(root, 'AGENTS.md'), '# Repository instructions');
  fs.writeFileSync(path.join(root, 'CONTEXT.md'), 'Router');
  assert.equal(await workspaceExists(root), false);
  fs.mkdirSync(path.join(root, 'PROJECT-REGISTRY.md'));
  assert.equal(await workspaceExists(root), false);

  fs.mkdirSync(path.join(root, '_system'));
  fs.writeFileSync(path.join(root, '_system/ownerfold.json'), 'broken manifest');
  assert.equal(await workspaceExists(root), true);
});

test('legacy folder inference accepts valid names made of supplementary Unicode letters', async () => {
  const root = tmp();
  const name = '\u{10428}'.repeat(40);
  await scaffold(sampleConfig({ outputDir: root, departments: [name], products: [{ name }] }));
  fs.rmSync(path.join(root, '_system/ownerfold.json'));
  const { config } = await inferConfig(root);
  assert.deepEqual(config.departments, [name]);
  assert.equal(config.products[0].slug, name);
});

test('add-team reads a BOM and merges the two team fields without changing other manifest fields', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const file = path.join(root, '_system/ownerfold.json');
  const raw = await readManifest(root);
  raw.ownerfold = '4.0.0';
  raw.custom = { status: 'private' };
  raw.company.custom = 'company metadata';
  raw.products[0].custom = 'product metadata';
  raw.team.custom = ['team metadata'];
  fs.writeFileSync(file, '\uFEFF' + JSON.stringify(raw));

  assert.equal((await inferConfig(root)).manifestStatus, 'valid');
  await addTeam(root, 'weekly');
  assert.deepEqual(await readManifest(root), {
    ...raw,
    team: { ...raw.team, style: 'weekly', added: today() },
  });
});

test('an invalid manifest cannot supply metadata or block a team install', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const file = path.join(root, '_system/ownerfold.json');
  const raw = await readManifest(root);
  raw.departments = ['unknown-department'];
  raw.products = ['This is a config shortcut, not an entry in a manifest.'];
  const malformed = JSON.stringify(raw);
  fs.writeFileSync(file, malformed);
  const inferred = await inferConfig(root);
  assert.equal(inferred.manifestStatus, 'invalid');
  assert.equal(inferred.config.company.description, 'We build warehouse robots.');
  assert.ok(inferred.config.departments.includes('sales'));
  assert.ok(!inferred.config.departments.includes('unknown-department'));
  assert.equal(inferred.config.products[0].description, 'Picking robot.');
  const result = await addTeam(root, 'goals');
  assert.equal(result.manifestUpdated, false);
  assert.equal(result.manifestStatus, 'invalid');
  assert.equal(read(root, '_system/ownerfold.json'), malformed);
  assert.ok(exists(root, 'team/goals.md'));
});

test('add-team keeps damaged markers and can finish after the owner removes them', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const file = path.join(root, 'AGENTS.md');
  const original = fs.readFileSync(file, 'utf8');
  const damaged = original + '\n<!-- ownerfold:team:start -->\n';
  fs.writeFileSync(file, damaged);
  const result = await addTeam(root, 'weekly');
  assert.equal(result.agentsDamaged, true);
  assert.equal(result.agentsUpdated, false);
  assert.equal(read(root, 'AGENTS.md'), damaged);
  assert.ok(exists(root, 'team/CONTEXT.md'));

  fs.writeFileSync(file, original);
  const repaired = await addTeam(root, 'weekly');
  assert.equal(repaired.agentsUpdated, true);
  assert.equal(repaired.agentsDamaged, false);
  assert.deepEqual(repaired.created, []);
});

test('add-team leaves non-UTF-8 and NUL-containing maps byte for byte and still installs the team', async () => {
  const maps = [
    Buffer.from([0x23, 0x20, 0xff, 0x0a]),
    Buffer.from('\uFEFF# UTF-16 Map\n', 'utf16le'),
    Buffer.from('# Map\u0000\n'),
  ];
  for (const contents of maps) {
    const root = tmp();
    await scaffold(sampleConfig({ outputDir: root }));
    const file = path.join(root, 'AGENTS.md');
    fs.writeFileSync(file, contents);
    const before = tree(root);
    for (const dryRun of [true, false]) {
      const result = await addTeam(root, 'weekly', { dryRun });
      if (dryRun) assert.deepEqual(tree(root), before);
      assert.equal(result.agentsNotText, true);
      assert.equal(result.agentsUpdated, false);
      assert.equal(result.agentsDamaged, false);
      assert.equal(exists(root, 'team/CONTEXT.md'), !dryRun);
      assert.equal((await readManifest(root)).team.style, dryRun ? 'none' : 'weekly');
      assert.deepEqual(fs.readFileSync(file), contents);
    }
  }
});

test('add-team appends to a UTF-8 BOM map without changing the original bytes', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const file = path.join(root, 'AGENTS.md');
  const original = Buffer.from('\uFEFF# Map\n\nNotes from the caf\u00e9\n');
  fs.writeFileSync(file, original);
  const result = await addTeam(root, 'weekly');
  assert.equal(result.agentsNotText, false);
  assert.equal(result.agentsUpdated, true);
  const saved = fs.readFileSync(file);
  assert.deepEqual(saved.subarray(0, original.length), original);
  assert.equal(teamBlockState(saved.toString('utf8')), 'present');
});

test('a file named team gets a specific error from init and add-team before any writes', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const teamPath = path.join(root, 'team');
  fs.writeFileSync(teamPath, 'My existing notes.');
  const config = sampleConfig({ outputDir: root, team: 'weekly' });
  const expected = { message: 'There is a file named team where the team folder goes. Rename it first.' };
  const before = tree(root);
  for (const dryRun of [true, false]) {
    await assert.rejects(scaffold(config, { dryRun }), expected);
    await assert.rejects(scaffold(config, { dryRun, force: true }), expected);
    await assert.rejects(addTeam(root, 'weekly', { dryRun }), expected);
    assert.deepEqual(tree(root), before);
  }
});

test('init and add-team respect style on disk even in previews and with force', async () => {
  const root = tmp();
  const config = sampleConfig({ outputDir: root, team: 'weekly' });
  await scaffold(config);
  const base = () => sampleConfig({ outputDir: root });
  const changed = () => sampleConfig({ outputDir: root, team: 'goals' });
  for (const dryRun of [true, false]) {
    const before = tree(root);
    await assert.rejects(scaffold(changed(), { force: true, dryRun }), /already has a Weekly team/);
    const result = await scaffold(base(), { force: true, dryRun });
    if (dryRun) assert.deepEqual(tree(root), before);
    assert.equal(result.style, 'weekly');
  }
  assert.equal((await readManifest(root)).team.style, 'weekly');

  fs.rmSync(path.join(root, 'team/CONTEXT.md'));
  assert.equal((await inferConfig(root)).diskStyle, 'weekly');
  fs.writeFileSync(path.join(root, 'team/CONTEXT.md'), '**Style:** Custom\n');
  assert.equal((await inferConfig(root)).diskStyle, 'unknown');
  await assert.rejects(scaffold(config, { force: true, dryRun: true }), /Rename team\//);
  fs.renameSync(path.join(root, 'team'), path.join(root, 'team-old'));
  assert.equal((await inferConfig(root)).diskStyle, 'none');
  fs.mkdirSync(path.join(root, 'team/custom'), { recursive: true });
  fs.writeFileSync(path.join(root, 'team/custom/notes.md'), 'Unmanaged team');
  const manifestFile = path.join(root, '_system/ownerfold.json');
  const manifest = await readManifest(root);
  fs.writeFileSync(manifestFile, JSON.stringify({ ...manifest, team: { style: 'none' } }));
  await assert.rejects(scaffold(changed(), { force: true, dryRun: true }), /Rename team\//);
  await assert.rejects(addTeam(root, 'goals'), /Rename team\//);
  assert.equal((await scaffold(base(), { dryRun: true })).style, 'none');
});

test('a blocked path fails preflight before creating another file', async () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, 'company/products.md'), { recursive: true });
  const config = sampleConfig({ outputDir: root });
  const before = tree(root);
  for (const dryRun of [true, false]) {
    await assert.rejects(scaffold(config, { dryRun }), /Expected a file at "company\/products\.md"\. Move or rename that item, or choose another folder\./);
    assert.deepEqual(tree(root), before);
  }
  const file = path.join(root, 'not-a-folder');
  fs.writeFileSync(file, 'contents');
  const withFile = tree(root);
  await assert.rejects(scaffold({ ...config, outputDir: file }), {
    message: `Expected a folder at "${file}". Move or rename that item, or choose another folder.`,
  });
  for (const outputDir of [file, path.join(file, 'nested')]) {
    await assert.rejects(scaffold({ ...config, outputDir }, { dryRun: true }), /Expected a folder|parent.*is a file/i);
    assert.deepEqual(tree(root), withFile);
  }
});

test('a duplicate or invalid target fails in both preview and real builds', async () => {
  const root = tmp();
  const config = sampleConfig({ outputDir: root });
  const before = tree(root);
  for (const dryRun of [true, false]) {
    await assert.rejects(scaffold({ ...config, products: [...config.products, ...config.products] }, { dryRun }),
      /targets products\/pickbot-3000\/CONTEXT\.md more than once/);
    await assert.rejects(scaffold({ ...config, departments: ['../bad'] }, { dryRun }), /Invalid path/);
    assert.deepEqual(tree(root), before);
  }
});

test('the filesystem root cannot be used as a workspace', async () => {
  const root = path.parse(tmp()).root;
  await assert.rejects(scaffold(sampleConfig({ outputDir: root }), { dryRun: true }), /filesystem root/);
  if (process.platform !== 'win32') {
    const link = path.join(tmp(), 'root-link');
    fs.symlinkSync(root, link);
    await assert.rejects(scaffold(sampleConfig({ outputDir: link }), { dryRun: true }), /filesystem root/);
  }
});

test('add-team checks map and manifest before creating any team files', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const file = path.join(root, '_system/ownerfold.json');
  fs.rmSync(file);
  fs.mkdirSync(file);
  const before = tree(root);
  for (const dryRun of [true, false]) {
    await assert.rejects(addTeam(root, 'growth', { dryRun }), /Expected a file at "_system\/ownerfold\.json"/);
    assert.deepEqual(tree(root), before);
  }
});

test('an unwritable closest folder is rejected for previews and writes', {
  skip: process.platform === 'win32' || process.getuid?.() === 0,
}, async () => {
  const parent = tmp();
  fs.chmodSync(parent, 0o500);
  try {
    const config = sampleConfig({ outputDir: path.join(parent, 'missing', 'new') });
    const before = tree(parent);
    for (const dryRun of [true, false]) {
      await assert.rejects(scaffold(config, { dryRun }), /Cannot write to/);
      assert.deepEqual(tree(parent), before);
    }
  } finally {
    fs.chmodSync(parent, 0o700);
  }
});

// Links inside a workspace: ownerfold writes only inside the workspace folder.
const linkTest = { skip: process.platform === 'win32' };

test('a folder link that leads outside the workspace stops the build before anything is written', linkTest, async () => {
  const root = tmp();
  const outside = tmp();
  fs.symlinkSync(outside, path.join(root, 'company'));
  const before = [tree(root), tree(outside)];
  await assert.rejects(() => scaffold(sampleConfig({ outputDir: root })), /"company" is a link that leads outside this folder/);
  assert.deepEqual([tree(root), tree(outside)], before);
});

test('a dangling file link is kept by default and explained when force would write through it', linkTest, async () => {
  const root = tmp();
  const outside = tmp();
  const target = path.join(outside, 'notes.md');
  fs.symlinkSync(target, path.join(root, 'CONTEXT.md')); // points at a file that does not exist
  const result = await scaffold(sampleConfig({ outputDir: root }));
  assert.ok(result.kept.includes('CONTEXT.md'));
  assert.ok(!fs.existsSync(target));
  const before = [tree(root), tree(outside)];
  for (const dryRun of [true, false]) {
    await assert.rejects(scaffold(sampleConfig({ outputDir: root }), { force: true, dryRun }), {
      message: `"CONTEXT.md" is a link that does not lead to a file or folder inside this folder. Delete the link, then run ${RUN} doctor --fix to put the file back.`,
    });
  }
  assert.deepEqual([tree(root), tree(outside)], before);
});

test('containment checks intermediate links in mixed workspace and platform paths', async () => {
  const root = tmp();
  const outside = tmp();
  fs.mkdirSync(path.join(root, 'nested'));
  fs.symlinkSync(outside, path.join(root, 'nested', 'linked'), 'junction');
  const rel = path.join('nested', 'linked') + '/missing/notes.md';
  await assert.rejects(assertInside(root, rel), /"nested\/linked" is a link that leads outside this folder/);
});

test('a link that stays inside the workspace is fine', linkTest, async () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, 'shared'));
  fs.symlinkSync(path.join(root, 'shared'), path.join(root, 'company'));
  const result = await scaffold(sampleConfig({ outputDir: root }));
  assert.ok(result.created.includes('company/voice-brand.md'));
  assert.ok(fs.existsSync(path.join(root, 'shared', 'voice-brand.md')));
});

test('add-team and the checkup refuse to edit an AGENTS.md that is a link to somewhere else', linkTest, async () => {
  const root = tmp();
  const outside = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const real = path.join(outside, 'AGENTS.md');
  fs.renameSync(path.join(root, 'AGENTS.md'), real);
  fs.symlinkSync(real, path.join(root, 'AGENTS.md'));
  const before = [tree(root), tree(outside)];
  await assert.rejects(() => addTeam(root, 'weekly'), /"AGENTS\.md" is a link that leads outside/);
  assert.deepEqual([tree(root), tree(outside)], before);
});

test('team markers must be unique standalone lines in order; appending preserves CRLF and user edits', async () => {
  const { start, end } = TEAM_BLOCK_MARKERS;
  assert.equal(teamBlockState('owner notes'), 'absent');
  for (const text of [start, end, end + '\n' + start, start + '\n' + end + '\n' + end,
    start + '\n' + start + '\n' + end, 'example ' + start + '\n' + end, start + '\n' + end + ' inline']) {
    assert.equal(teamBlockState(text), 'damaged');
    assert.equal(withTeamBlock(text, 'unused'), text);
  }
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const map = path.join(root, 'AGENTS.md');
  const prefix = '# Workspace\r\n\r\nKeep the spaces.   ';
  fs.writeFileSync(map, prefix);
  await addTeam(root, 'weekly');
  const installed = read(root, 'AGENTS.md');
  assert.equal(teamBlockState(installed), 'present');
  assert.ok(installed.startsWith(prefix));
  assert.doesNotMatch(installed, /(?<!\r)\n/);
  assert.ok(read(root, 'team/priorities.md').includes(quarterInfo(today()).end));
  const edited = installed.replace('## The team', '## Our edited instructions');
  fs.writeFileSync(map, edited);
  await addTeam(root, 'weekly');
  assert.equal(read(root, 'AGENTS.md'), edited);
});

test('team markers in Markdown fences are ignored by add-team and the checkup', async () => {
  const { start, end } = TEAM_BLOCK_MARKERS;
  const examples = [
    ['````markdown', start, '```', end, '````'],
    ['   ~~~md', start, end, '   ~~~~   '],
  ].map((lines) => lines.join('\r\n')).join('\r\n\r\n');
  assert.equal(teamBlockState(examples), 'absent');
  assert.equal(teamBlockState(examples + '\r\n' + end), 'damaged');
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const map = path.join(root, 'AGENTS.md');
  const original = '# Map\r\n\r\n' + examples + '\r\n';
  fs.writeFileSync(map, original);

  const result = await addTeam(root, 'weekly');
  assert.equal(result.agentsUpdated, true);
  assert.equal(result.agentsDamaged, false);
  const saved = read(root, 'AGENTS.md');
  assert.ok(saved.startsWith(original));
  assert.equal(teamBlockState(saved), 'present');
  assert.equal((await addTeam(root, 'weekly')).agentsUpdated, false);
  assert.equal(read(root, 'AGENTS.md'), saved);
  assert.equal((await runDoctor(root)).healthy, true);

  fs.writeFileSync(map, original);
  const missing = await runDoctor(root);
  assert.ok(missing.findings.some(({ message }) => message.includes('AGENTS.md does not point to the team')));
});

test('appending after an open code fence puts the team section outside the example', () => {
  const { start, end } = TEAM_BLOCK_MARKERS;
  const original = '\uFEFF~~~markdown\n' + start + '\n';
  const added = withTeamBlock(original, start + '\nInstructions\n' + end + '\n');
  assert.ok(added.startsWith(original));
  assert.match(added.slice(original.length), /^\n~~~\n\n---\n/);
  assert.equal(teamBlockState(added), 'present');
});

test('infrastructure is planned and created only for the server flags set', async () => {
  for (const hasVps of [false, true]) {
    for (const hasLocalServer of [false, true]) {
      const root = tmp();
      const config = sampleConfig({ outputDir: root,
        infra: { hasVps, vpsHost: 'host.example', hasLocalServer, localServerName: 'Office Server' } });
      const plan = await buildPlan(config);
      assert.equal(plan.dirs.includes('_system/infra'), hasVps || hasLocalServer);
      assert.deepEqual(plan.files.map(([rel]) => rel).filter((rel) => rel.startsWith('_system/infra/')), [
        ...(hasVps ? ['_system/infra/vps.md'] : []),
        ...(hasLocalServer ? ['_system/infra/office-server.md'] : []),
      ]);
      const before = tree(root);
      const preview = await scaffold(config, { dryRun: true });
      assert.deepEqual(tree(root), before);
      const written = await scaffold(config);
      assert.deepEqual(written, preview);
      assert.equal(exists(root, '_system/infra'), hasVps || hasLocalServer);
    }
  }
});

test('legacy infrastructure pages recover server flags and names and keep recorded choices', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const manifestPath = path.join(root, '_system/ownerfold.json');
  const manifest = await readManifest(root);
  fs.rmSync(manifestPath);
  const dir = path.join(root, '_system/infra');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'README.md'), '# Infrastructure');
  fs.writeFileSync(path.join(dir, 'CONTEXT.md'), '# Infrastructure Router');
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'Notes');
  assert.deepEqual((await inferConfig(root)).config.infra, manifest.infra);

  fs.writeFileSync(path.join(dir, 'VPS.md'), '\uFEFF# VPS\n\n**Host**: `host.example`\n**SSH alias**: `work-vps` (in SSH config)\n');
  fs.writeFileSync(path.join(dir, 'Office Server.md'), '# Office Server\n');
  const inferred = {
    hasVps: true, vpsHost: 'host.example', vpsSshAlias: 'work-vps',
    hasLocalServer: true, localServerName: 'Office Server',
  };
  assert.deepEqual((await inferConfig(root)).config.infra, inferred);

  fs.writeFileSync(manifestPath, JSON.stringify({ ...manifest, infra: { hasLocalServer: false } }));
  assert.deepEqual((await inferConfig(root)).config.infra, {
    ...inferred, hasLocalServer: false, localServerName: '',
  });
});

test('a legacy VPS page with no host keeps the host open and lets add-team write its install record', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  fs.rmSync(path.join(root, '_system/ownerfold.json'));
  fs.mkdirSync(path.join(root, '_system/infra'), { recursive: true });
  fs.writeFileSync(path.join(root, '_system/infra/vps.md'), '# VPS\n\nServer notes\n');
  const expected = {
    hasVps: true, vpsHost: '[TBD]', vpsSshAlias: '', hasLocalServer: false, localServerName: '',
  };
  assert.deepEqual((await inferConfig(root)).config.infra, expected);
  assert.equal((await addTeam(root, 'goals')).manifestUpdated, true);
  assert.deepEqual((await readManifest(root)).infra, expected);
});

test('a legacy local server page with an unsafe name still records the server with its name open', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  fs.rmSync(path.join(root, '_system/ownerfold.json'));
  fs.mkdirSync(path.join(root, '_system/infra'), { recursive: true });
  fs.writeFileSync(path.join(root, '_system/infra/!!!.md'), '# !!!\n');
  const expected = {
    hasVps: false, vpsHost: '', vpsSshAlias: '', hasLocalServer: true, localServerName: '[TBD]',
  };
  assert.deepEqual((await inferConfig(root)).config.infra, expected);
  assert.equal((await addTeam(root, 'goals')).manifestUpdated, true);
  assert.deepEqual((await readManifest(root)).infra, expected);
});

test('legacy infrastructure inference uses links to pages inside the workspace', linkTest, async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  fs.rmSync(path.join(root, '_system/ownerfold.json'));
  fs.mkdirSync(path.join(root, '_system/infra'), { recursive: true });
  const outside = path.join(tmp(), 'notes.md');
  const inside = path.join(root, 'notes.md');
  fs.writeFileSync(outside, '# Outside\n');
  fs.writeFileSync(inside, '# Inside Server: Infrastructure Reference\n');
  fs.symlinkSync(outside, path.join(root, '_system/infra/a-outside.md'));
  fs.symlinkSync(inside, path.join(root, '_system/infra/inside-server.md'));
  const { config } = await inferConfig(root);
  assert.equal(config.infra.hasLocalServer, true);
  assert.equal(config.infra.localServerName, 'Inside Server');
});

test('doctor rebuilds brand, product and infrastructure pages byte for byte from the install record', async () => {
  const root = tmp();
  const config = sampleConfig({ outputDir: root,
    infra: { hasVps: true, vpsHost: 'localhost', hasLocalServer: true, localServerName: 'Workshop' } });
  Object.assign(config.company, { tagline: 'Fixture tagline', website: 'example.com', industry: 'Robotics' });
  await scaffold(config);
  const removed = ['company/voice-brand.md', 'products/pickbot-3000/CONTEXT.md', '_system/infra/vps.md', '_system/infra/workshop.md'];
  const before = removed.map((rel) => fs.readFileSync(path.join(root, rel)));
  for (const rel of removed) fs.unlinkSync(path.join(root, rel));
  assert.equal((await runDoctor(root, { fix: true })).healthy, true);
  assert.deepEqual(removed.map((rel) => fs.readFileSync(path.join(root, rel))), before);
});

test('init appends one team section to a kept map and explains an undecodable map', async () => {
  for (const original of [Buffer.from('\uFEFF# Café\r\nOwner text.   '), Buffer.from([0x23, 0xff])]) {
    const root = tmp();
    const args = ['--config', path.join(tmp(), 'config.json'), '--output', root, '--team', 'weekly'];
    fs.writeFileSync(args[1], JSON.stringify(sampleConfig()));
    fs.writeFileSync(path.join(root, 'AGENTS.md'), original);
    const before = tree(root);
    const preview = await run([...args, '--dry-run']);
    assert.equal(preview.code, 0, preview.stderr);
    assert.deepEqual(tree(root), before);
    const install = await run(args);
    assert.equal(install.code, 0, install.stderr);
    const saved = fs.readFileSync(path.join(root, 'AGENTS.md'));
    assert.deepEqual(saved.subarray(0, original.length), original);
    if (original.includes(0xff)) {
      assert.deepEqual(saved, original);
      assert.ok(install.stdout.includes('AGENTS.md is not plain UTF-8 text, so the team section was not added. Open it in a text editor, save it as UTF-8, then run this command again.'));
      assert.doesNotMatch(install.stdout, /say hello/);
      fs.writeFileSync(path.join(root, 'AGENTS.md'), '# Saved as UTF-8');
      assert.match((await run(args)).stdout, /Added the team section to AGENTS\.md/);
    } else {
      assert.match(preview.stdout, /Would add the team section to AGENTS\.md\./);
      assert.match(install.stdout, /Added the team section to AGENTS\.md\./);
      assert.equal((await runDoctor(root)).healthy, true);
      const snapshot = tree(root);
      assert.equal((await run(args)).code, 0);
      assert.deepEqual(tree(root), snapshot);
    }
  }
});

test('a style change replaces only the owned section, including on an already installed team', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root, team: 'growth' }));
  const map = path.join(root, 'AGENTS.md');
  const { start, end } = TEAM_BLOCK_MARKERS;
  const original = '\uFEFF' + read(root, 'AGENTS.md').replaceAll('\n', '\r\n') + 'owner suffix   ';
  fs.writeFileSync(map, original);
  fs.renameSync(path.join(root, 'team'), path.join(root, 'team-old'));
  const args = ['add-team', '--team', 'goals', '-o', root];
  const snapshot = tree(root);
  const preview = await run([...args, '--dry-run']);
  assert.match(preview.stdout, /Would update the team section in AGENTS\.md\./);
  assert.deepEqual(tree(root), snapshot);
  const install = await run(args);
  assert.match(install.stdout, /Updated the team section in AGENTS\.md\./);
  const updated = read(root, 'AGENTS.md');
  assert.equal(updated.split(start)[0], original.split(start)[0]);
  assert.equal(updated.split(end)[1], original.split(end)[1]);
  assert.match(updated, /style: Goals/);
  fs.unlinkSync(path.join(root, 'team/roles/chief-of-staff.md'));
  const after = tree(root);
  fs.writeFileSync(map, original);
  assert.ok((await runDoctor(root)).findings.some(f => f.level === 'look' && f.message.includes('describes the Growth style')));
  assert.match((await run(args)).stdout, /Updated the team section in AGENTS\.md\./);
  assert.deepEqual(tree(root), after);
});

test('force keeps the original creation date; repairing a legacy install preserves area order and an unknown date', async () => {
  const root = tmp();
  const config = sampleConfig({ outputDir: root, departments: ['sales', 'delivery'] });
  await scaffold(config);
  const created = (await readManifest(root)).created;
  await scaffold({ ...config, company: { ...config.company, date: '2026-01-01' } }, { force: true });
  assert.equal((await readManifest(root)).created, created);
  fs.unlinkSync(path.join(root, '_system/ownerfold.json'));
  const router = path.join(root, 'CONTEXT.md');
  fs.writeFileSync(router, '| Other | `departments/delivery/CONTEXT.md` |\n\n' + fs.readFileSync(router, 'utf8'));
  const before = tree(root);
  await runDoctor(root, { fix: true });
  const record = await readManifest(root);
  assert.equal(Object.hasOwn(record, 'created'), false);
  assert.deepEqual(record.departments, ['sales', 'delivery']);
  const after = tree(root);
  delete after['_system/ownerfold.json'];
  assert.deepEqual(after, before);
});

test('legacy area names returned as NFD are recognized in NFC', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root, departments: [] }));
  fs.unlinkSync(path.join(root, '_system/ownerfold.json'));
  fs.mkdirSync(path.join(root, 'departments', 'café'.normalize('NFD')));
  assert.deepEqual((await inferConfig(root)).config.departments, ['café']);
});

test('init with no team selection reports the existing style and gives the one next step', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root, team: 'weekly' }));
  const file = path.join(tmp(), 'config.json');
  fs.writeFileSync(file, JSON.stringify(sampleConfig({ outputDir: root })));
  const args = ['--config', file];
  for (const pending of [true, false]) {
    if (!pending) {
      const rel = 'team/priorities.md';
      fs.writeFileSync(path.join(root, rel), read(root, rel).replaceAll('[TBD at kickoff]', 'Updated'));
    }
    const snapshot = tree(root);
    const result = await run(args);
    assert.equal(result.code, 0, result.stderr);
    assert.ok(result.stdout.includes('This folder already has a Weekly team. It was left as it is.'));
    assert.ok(result.stdout.includes('say hello'));
    assert.deepEqual(tree(root), snapshot);
  }
});

test('the tree snapshot records empty folders, file contents, modes and link targets', { skip: process.platform === 'win32' }, () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, 'empty'));
  fs.writeFileSync(path.join(root, 'file'), 'abc');
  fs.symlinkSync('file', path.join(root, 'link'));
  const snapshot = tree(root);
  assert.deepEqual(Object.keys(snapshot).sort(), ['.', 'empty', 'file', 'link']);
  assert.equal(snapshot.file.sha256, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(snapshot.link.target, 'file');
  fs.chmodSync(path.join(root, 'file'), 0o400);
  assert.notEqual(tree(root).file.mode, snapshot.file.mode);
});

const productBuildPath = '_system/templates/product-build/CONTEXT.md';

test('config creation dates are recorded without dating a first team install or generated pages', async () => {
  const created = '2000-02-29';
  const base = exampleConfig();
  for (const choice of [{ created }, { company: { ...base.company, date: created } }]) {
    const root = tmp();
    const input = path.join(tmp(), 'settings.json');
    const settings = { ...base, ...choice, team: { style: 'weekly', added: created }, outputDir: root };
    fs.writeFileSync(input, JSON.stringify(settings));
    const date = today();
    await scaffold(await loadConfigFile(input));
    const manifest = await readManifest(root);
    assert.equal(manifest.created, created);
    assert.equal(manifest.team.added, date);
    assert.ok(read(root, 'team/CONTEXT.md').includes('**Installed:** ' + date));
    assert.ok(read(root, 'team/priorities.md').includes(quarterInfo(date).label));
    for (const file of ['company/voice-brand.md', 'company/products.md']) {
      assert.ok(read(root, file).includes('**Last updated:** ' + date));
    }
  }
});

test('generated install records can be loaded as config files', async () => {
  const root = tmp();
  const original = sampleConfig({ outputDir: root, team: 'growth' });
  await scaffold(original);
  const loaded = await loadConfigFile(path.join(root, '_system/ownerfold.json'));
  assert.deepEqual(loaded.company, original.company);
  assert.deepEqual(loaded.products, original.products);
  assert.deepEqual(loaded.infra, original.infra);
  assert.equal(loaded.team.style, original.team.style);
});

test('product-build notes point to hosting only when a server is recorded', async () => {
  for (const [hasVps, hasLocalServer] of [[false, false], [true, false], [false, true]]) {
    const root = tmp();
    await scaffold(sampleConfig({
      outputDir: root,
      infra: { hasVps, hasLocalServer, vpsHost: 'host.example', localServerName: 'Workshop' },
    }));
    const page = read(root, productBuildPath);
    if (hasVps || hasLocalServer) {
      assert.match(page, /\| Technical specs \| The hosting notes/);
      assert.match(page, /\| Release \| The hosting notes/);
      assert.match(page, /^4\. Release: follow the hosting notes/m);
    } else {
      assert.doesNotMatch(page, /hosting notes|\| Technical specs \||\| Release \|/);
      assert.match(page, /^4\. Document:/m);
      assert.match(page, /^5\. Mark complete:/m);
    }
  }
});

test('the manifest only includes the details of enabled servers', async () => {
  for (const [hasVps, hasLocalServer] of [[false, false], [true, false], [false, true], [true, true]]) {
    const root = tmp();
    const details = { vpsHost: 'host.example', vpsSshAlias: 'work-vps', localServerName: 'Workshop' };
    await scaffold(sampleConfig({ outputDir: root, infra: { hasVps, hasLocalServer, ...details } }));
    assert.deepEqual((await readManifest(root)).infra, {
      hasVps,
      hasLocalServer,
      vpsHost: hasVps ? details.vpsHost : '',
      vpsSshAlias: hasVps ? details.vpsSshAlias : '',
      localServerName: hasLocalServer ? details.localServerName : '',
    });
    assert.equal(exists(root, '_system/infra/vps.md'), hasVps);
    assert.equal(exists(root, '_system/infra/workshop.md'), hasLocalServer);
  }
});

test('company names keep list markers in headings, sentences and the install record', async () => {
  for (const [name, expected] of [['> # 1. Smith and Sons', '1. Smith and Sons'], ['- Acme', '- Acme']]) {
    const root = tmp();
    await scaffold(sampleConfig({ outputDir: root, company: { name, description: 'A workshop.' } }));
    const agents = read(root, 'AGENTS.md');
    assert.ok(agents.startsWith('# ' + expected + ': Workspace Map\n'));
    assert.ok(agents.includes('This folder is the map of ' + expected + ' for any AI tool.'));
    assert.ok(read(root, 'CONTEXT.md').startsWith('# ' + expected + ': Where Each Task Goes\n'));
    assert.equal((await readManifest(root)).company.name, expected);
  }
});

test('the default voice and brand document starts short: a dozen blanks and no channel table', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const page = read(root, 'company/voice-brand.md');
  assert.doesNotMatch(page, /^\| (LinkedIn|Email|Website|Proposals) \|/m);
  assert.ok(page.includes('## Who we serve'));
  assert.ok(page.match(/\[TBD/g).length <= 12, String(page.match(/\[TBD/g).length));
});

test('quick navigation uses action wording for custom areas and products and keeps preset wording', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root, departments: ['Marketing', 'Dispatch'] }));
  const agents = read(root, 'AGENTS.md');
  assert.match(agents, /\| \*\*Work on Dispatch\*\* \| .*departments\/dispatch\/CONTEXT\.md/);
  assert.match(agents, /\| \*\*Work on the PickBot 3000 product\*\* \| .*products\/pickbot-3000\/CONTEXT\.md/);
  assert.match(agents, /\| \*\*Write marketing copy or campaigns\*\* \| .*departments\/marketing\/CONTEXT\.md/);
});

test('add-team reports a workspace that cannot be read and preserves an unreadable install record', {
  skip: process.platform === 'win32' || process.getuid?.() === 0,
}, async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const before = tree(root);
  fs.chmodSync(root, 0);
  try {
    await assert.rejects(addTeam(root, 'weekly'), {
      message: `Could not read "${root}". Check that you have permission to open it.`,
    });
  } finally {
    fs.chmodSync(root, before['.'].mode & 0o777);
  }
  assert.deepEqual(tree(root), before);
  const record = path.join(root, '_system/ownerfold.json');
  fs.chmodSync(record, 0);
  try {
    const result = await run(['add-team', '--team', 'weekly', '-o', root]);
    assert.equal(result.code, 0, result.stderr);
    assert.ok(result.stdout.includes(`_system/ownerfold.json could not be read. Rename it to ownerfold.old.json and run ${RUN} doctor --fix to write a fresh one.`));
  } finally {
    fs.chmodSync(record, before['_system/ownerfold.json'].mode & 0o777);
  }
  assert.deepEqual(tree(root)['_system/ownerfold.json'], before['_system/ownerfold.json']);
});

test('add-team clears disabled server details when updating an older record', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root }));
  const record = await readManifest(root);
  record.infra = { hasVps: false, vpsHost: 'unused', hasLocalServer: false, localServerName: 'unused' };
  fs.writeFileSync(path.join(root, '_system/ownerfold.json'), JSON.stringify(record));
  await addTeam(root, 'weekly');
  assert.deepEqual((await readManifest(root)).infra, { ...record.infra, vpsHost: '', localServerName: '' });
});
