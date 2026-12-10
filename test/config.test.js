import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  slugify,
  cleanText,
  today,
  normalizeConfig,
  normalizeOutputDir,
  validateConfig,
  loadConfigFile,
  exampleConfig,
} from '../src/config.js';
import { tmp, read, sampleConfig } from './helpers.js';
import { scaffold } from '../src/scaffold.js';

test('slugify normalizes names to filesystem-safe slugs', () => {
  assert.equal(slugify('Customer Success'), 'customer-success');
  assert.equal(slugify('  R&D / Labs  '), 'rd-labs');
  assert.equal(slugify('../../etc/passwd'), 'etcpasswd');
  assert.equal(slugify('---'), '');
});

test('today uses the local calendar date', () => {
  assert.equal(today(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
});

test('cleanText flattens lines, removes leading markers, and replaces backticks and pipes', () => {
  assert.equal(cleanText('line one\n## Injected heading'), 'line one ## Injected heading');
  assert.equal(cleanText('  \t > ## - * + 2. 3) Real heading  '), 'Real heading');
  assert.equal(cleanText('a `code` | cell'), "a 'code' / cell");
  assert.equal(cleanText('x'.repeat(900)).length, 500);
  assert.equal(cleanText(null), '');
});

test('normalizeConfig slugs and dedupes departments', () => {
  const c = normalizeConfig({ departments: ['Marketing', 'Marketing', 'Customer Success'] });
  assert.deepEqual(c.departments, ['marketing', 'customer-success']);
});

test('normalizeConfig derives product slugs from names and accepts plain strings', () => {
  const c = normalizeConfig({ products: [{ name: 'PickBot 3000' }, 'Field Service'] });
  assert.deepEqual(c.products.map((p) => p.slug), ['pickbot-3000', 'field-service']);
});

test('identical product entries merge and conflicting entries name the product', () => {
  const first = { name: 'PickBot 3000', description: 'Picks orders.', slug: 'pickbot' };
  assert.deepEqual(normalizeConfig({ products: [first, { ...first }] }).products, [first]);
  for (const other of [{ ...first, description: 'Packs orders.' }, { ...first, slug: 'pickbot-2' }]) {
    assert.throws(
      () => normalizeConfig({ products: [first, other] }),
      /Product "PickBot 3000" is listed more than once/
    );
  }
});

test('department entries ask for a text name and give an example', () => {
  assert.throws(
    () => normalizeConfig({ departments: [{ name: 'sales' }] }),
    { message: 'departments[0] must be a text name, like "sales".' }
  );
});

test('output paths trim surrounding whitespace, expand the home directory and reject blanks', () => {
  assert.equal(normalizeOutputDir(' ./my folder '), './my folder');
  for (const home of ['~', '~/', '~\\']) assert.equal(normalizeOutputDir(home), os.homedir());
  for (const prefix of ['~/', '~\\']) {
    assert.equal(normalizeOutputDir(prefix + 'my folder'), path.join(os.homedir(), 'my folder'));
  }
  assert.equal(normalizeOutputDir('~other'), '~other');
  assert.equal(normalizeConfig({ outputDir: '  ~/my folder  ' }).outputDir, path.join(os.homedir(), 'my folder'));
  for (const outputDir of ['', ' \t\n ']) {
    assert.throws(() => normalizeConfig({ outputDir }), /Give the path of an output folder/);
  }
  assert.throws(() => normalizeConfig({ outputDir: 3 }), /outputDir must be a string/);
});

test('normalizeConfig tolerates a completely empty input', () => {
  const c = normalizeConfig();
  assert.equal(c.company.name, '');
  assert.deepEqual(c.departments, []);
  assert.equal(c.team.style, 'none');
  assert.equal(c.owner, '');
  assert.equal(c.outputDir, '.');
});

test('the team can be written as a string, an object, or a yes/no', () => {
  assert.equal(normalizeConfig({ team: 'Weekly' }).team.style, 'weekly');
  assert.equal(normalizeConfig({ team: { style: 'growth' } }).team.style, 'growth');
  assert.equal(normalizeConfig({ team: true }).team.style, 'weekly');
  assert.equal(normalizeConfig({ team: false }).team.style, 'none');
  assert.equal(normalizeConfig({ team: 'no' }).team.style, 'none');
});

test('the owner must be a string', () => {
  assert.equal(normalizeConfig({ owner: 'Dana' }).owner, 'Dana');
  assert.throws(() => normalizeConfig({ owner: { name: 'Dana' } }), /owner/);
});

test('validateConfig needs only a name and a description', () => {
  assert.deepEqual(validateConfig(normalizeConfig({ company: { name: 'A', description: 'B' } })), []);
  const errors = validateConfig(normalizeConfig({}));
  assert.ok(errors.some((e) => e.includes('company.name')));
  assert.ok(errors.some((e) => e.includes('company.description')));
  assert.ok(!errors.some((e) => e.includes('industry')));
});

test('validateConfig rejects an unknown team style', () => {
  const errors = validateConfig(normalizeConfig({ company: { name: 'A', description: 'B' }, team: 'matrix' }));
  assert.ok(errors.some((e) => e.includes('team.style')));
});

test('validateConfig requires vpsHost when hasVps is true', () => {
  const c = normalizeConfig({ company: { name: 'A', description: 'B' }, infra: { hasVps: true } });
  assert.ok(validateConfig(c).some((e) => e.includes('vpsHost')));
});

test('the built-in example config passes validation', () => {
  assert.deepEqual(validateConfig(normalizeConfig(exampleConfig())), []);
});

test('loadConfigFile rejects invalid JSON and a missing file', async () => {
  const dir = tmp();
  const bad = path.join(dir, 'bad.json');
  fs.writeFileSync(bad, 'secret value');
  await assert.rejects(() => loadConfigFile(bad), (error) => {
    assert.match(error.message, /not valid JSON/);
    assert.doesNotMatch(error.message, /secret value|Unexpected token/);
    return true;
  });
  await assert.rejects(() => loadConfigFile(path.join(dir, 'nope.json')), /not found/);
});

test('config path errors quote paths without escaping backslashes or printing control characters', async () => {
  const dir = tmp();
  const file = path.join(dir, process.platform === 'win32' ? 'one\\two.json' : 'one\\two\nthree.json');
  await assert.rejects(loadConfigFile(file), {
    message: 'Config file not found: "' + file.replace('\n', '\\u000a') + '"',
  });
});

test('loadConfigFile gives a direct remedy for a folder or a blank path', async () => {
  const dir = tmp();
  await assert.rejects(loadConfigFile(dir), {
    message: 'That path is a folder. Give the path of a JSON file.',
  });
  for (const missing of ['', ' \t ']) {
    await assert.rejects(loadConfigFile(missing), {
      message: 'Give the path of a JSON file after --config.',
    });
  }
});

test('loadConfigFile loads, normalizes, validates, and tolerates a byte-order mark', async () => {
  const dir = tmp();
  const file = path.join(dir, 'ws.json');
  fs.writeFileSync(file, '﻿' + JSON.stringify(exampleConfig()));
  const c = await loadConfigFile(file);
  assert.equal(c.company.name, 'Acme Robotics');
  assert.equal(c.products[0].slug, 'pickbot-3000');
});

test('loadConfigFile reports every problem in a bad config', async () => {
  const dir = tmp();
  const file = path.join(dir, 'ws.json');
  fs.writeFileSync(file, JSON.stringify({ company: {} }));
  await assert.rejects(() => loadConfigFile(file), /2 problem/);
});

test('config files reject unknown settings at every level and suggest the closest match', async () => {
  const file = path.join(tmp(), 'settings.json');
  const base = exampleConfig();
  const cases = [
    [{ deparments: ['sales'] }, 'deparments', 'departments'],
    [{ company: { ...base.company, descripton: 'A shop' } }, 'descripton', 'description'],
    [{ infra: { hasVPS: true } }, 'hasVPS', 'hasVps'],
    [{ team: { styel: 'weekly' } }, 'styel', 'style'],
    [{ products: ['Service', { name: 'Another', slg: 'another' }] }, 'slg', 'slug'],
    [{ madeUpSetting: true }, 'madeUpSetting'],
    [{ ['__proto__']: null }, '__proto__'],
  ];
  for (const [overrides, key, suggestion] of cases) {
    fs.writeFileSync(file, JSON.stringify({ ...base, ...overrides }));
    const hint = suggestion ? ' Did you mean "' + suggestion + '"?' : '';
    await assert.rejects(loadConfigFile(file, 'weekly'), {
      message: 'Unknown setting "' + key + '" in the config file.' + hint,
    });
  }
});


test('config checks raw field types without coercing or discarding values', async () => {
  const file = path.join(tmp(), 'settings.json');
  const company = { name: 'A', description: 'B' };
  const cases = [
    [null, 'config'], [[], 'config'], [{ company: [] }, 'company'],
    [{ company: { ...company, name: 2 } }, 'company.name'],
    [{ company: { ...company, description: ' ' } }, 'company.description'],
    ...['tagline', 'website', 'industry'].map((key) => [{ company: { ...company, [key]: null } }, 'company.' + key]),
    [{ owner: 7 }, 'owner'], [{ departments: 'sales' }, 'departments'],
    ...[null, '', {}, 21].map((item) => [{ departments: [item] }, 'departments[0]']),
    [{ products: {} }, 'products'], [{ products: [' '] }, 'products[0]'],
    [{ products: [null] }, 'products[0]'], [{ products: [{ name: {} }] }, 'products[0].name'],
    [{ products: [{ name: 'A', description: [] }] }, 'products[0].description'],
    [{ team: [] }, 'team'], [{ team: {} }, 'team.style'], [{ team: 1 }, 'team'],
    [{ infra: { hasVps: 'false' } }, 'infra.hasVps'], [{ infra: { vpsHost: true } }, 'infra.vpsHost'],
  ];
  for (const [input, field] of cases) {
    const raw = input && !Array.isArray(input) ? { company, ...input } : input;
    fs.writeFileSync(file, JSON.stringify(raw));
    await assert.rejects(loadConfigFile(file), (error) => error.message.includes(field));
  }
});

test('Unicode folder names are portable and collisions name both entries', () => {
  const config = normalizeConfig({ departments: ['東京', 'ＡＢ'], products: ['修理', '修理'] });
  assert.deepEqual(config.departments, ['東京', 'ab']);
  assert.deepEqual(config.products.map((p) => p.slug), ['修理']);
  for (const key of ['departments', 'products']) {
    for (const name of ['!!!', '🎉', 'a'.repeat(61), 'CON', 'PrN', 'com1', 'LPT9', 'aux', 'Nul']) {
      assert.throws(() => normalizeConfig({ [key]: [name] }), (err) => err.message.includes(name));
    }
    assert.throws(() => normalizeConfig({ [key]: ['A/B', 'AB'] }), /"A\/B" and "AB"/);
  }
});

test('emoji-only areas need a new name and products can supply a slug', () => {
  assert.throws(() => normalizeConfig({ departments: ['🎉'] }), {
    message: '"🎉" needs a letter or number. Use a name with at least one.',
  });
  assert.throws(() => normalizeConfig({ products: ['🎉'] }), {
    message: '"🎉" needs a letter or number for its folder name. Add a "slug" such as "smile" for this product.',
  });
  assert.deepEqual(normalizeConfig({ products: [{ name: '🎉', slug: 'party' }] }).products, [
    { name: '🎉', slug: 'party', description: '' },
  ]);
});

test('local servers cannot use the names reserved for other infrastructure pages', () => {
  for (const hasVps of [false, true]) {
    for (const localServerName of ['VPS', '1. VPS', 'README', 'Context']) {
      assert.throws(() => normalizeConfig({ infra: { hasVps, hasLocalServer: true, localServerName } }), {
        message: 'infra.localServerName needs a different name.',
      });
    }
  }
});

test('Hindi folder names retain combining marks and distinct words stay distinct', () => {
  const c = normalizeConfig({ departments: ['कला', 'काली'], products: ['निर्माण सेवा'] });
  assert.deepEqual(c.departments, ['कला', 'काली']);
  assert.equal(c.products[0].slug, 'निर्माण-सेवा');
});

test('created and company.date require a real calendar date', () => {
  for (const date of ['2026-99-99', '2026-02-29', '2026-1-01', null]) {
    assert.throws(() => normalizeConfig({ created: date }), /created/);
    assert.throws(() => normalizeConfig({ company: { date } }), /company.date/);
  }
  assert.equal(normalizeConfig({ created: '2000-02-29' }).company.date, '2000-02-29');
});

test('both forms of created date accept today and reject a future date', () => {
  const date = today();
  assert.equal(normalizeConfig({ created: date }).company.date, date);
  assert.equal(normalizeConfig({ company: { date } }).company.date, date);
  for (const raw of [{ created: '9999-12-31' }, { company: { date: '9999-12-31' } }]) {
    assert.throws(() => normalizeConfig(raw), { message: `${raw.company ? 'company.date' : 'created'} cannot be a date in the future.` });
  }
});

test('display names retain punctuation, reject excess length, and remove reserved markup', () => {
  assert.equal(cleanText('<b>{{sample}}</b>'), 'sample');
  assert.equal(cleanText('{{<b>sample</b>}}'), 'sample');
  assert.equal(cleanText('<script>'), '');
  assert.equal(cleanText('![photo](here) and [link](there)'), '!(photo)(here) and (link)(there)');
  const config = normalizeConfig({
    company: { name: '<b>Acme [East]</b>' },
    products: ['<i>My [Product]</i>'],
    departments: ['<span class="team">Field [Work]</span>'],
  });
  assert.equal(config.company.name, 'Acme (East)');
  assert.equal(config.products[0].name, 'My (Product)');
  assert.deepEqual(config.departments, ['field-work']);
  assert.equal(normalizeConfig({ products: ['R&D, Inc.'] }).products[0].name, 'R&D, Inc.');
  for (const raw of [{ owner: 'a'.repeat(81) }, { company: { name: 'a'.repeat(81) } }, { products: ['a'.repeat(81)] }]) {
    assert.throws(() => normalizeConfig(raw), /80 characters/);
  }
});

test('company fields and product descriptions report their length limits before truncation', () => {
  for (const [field, maxLen] of Object.entries({ description: 1000, tagline: 300, website: 300, industry: 200 })) {
    const atLimit = 'x'.repeat(maxLen);
    assert.equal(normalizeConfig({ company: { [field]: atLimit } }).company[field], atLimit);
    assert.throws(
      () => normalizeConfig({ company: { [field]: atLimit + 'x' } }),
      { message: `company.${field} must be ${maxLen} characters or fewer.` }
    );
  }
  const description = '💡'.repeat(1000);
  assert.equal(normalizeConfig({ products: [{ name: 'Service', description }] }).products[0].description, description);
  assert.throws(
    () => normalizeConfig({ products: [{ name: 'Service', description: description + 'x' }] }),
    { message: 'products[0].description must be 1000 characters or fewer.' }
  );
});

test('leading markdown markers are stripped before names and descriptions reach generated files', () => {
  const c = normalizeConfig({
    owner: '  >> Ada',
    company: {
      name: '  > # - Acme',
      description: ' \t 2) What we do.',
      tagline: ' +    Our tagline',
      industry: '1. * > Robotics',
    },
    departments: ['  > 4) + Customer Success'],
    products: [{ name: '7. ## PickBot', description: ' ** > Autonomous picking.' }],
  });
  assert.equal(c.owner, 'Ada');
  assert.equal(c.company.name, '- Acme');
  assert.equal(c.company.description, 'What we do.');
  assert.equal(c.company.tagline, 'Our tagline');
  assert.equal(c.company.industry, 'Robotics');
  assert.deepEqual(c.departments, ['customer-success']);
  assert.deepEqual(c.products, [{ name: 'PickBot', slug: 'pickbot', description: 'Autonomous picking.' }]);
  assert.throws(
    () => normalizeConfig({ products: [{ name: ' > 2. ##', slug: 'pickbot' }] }),
    { message: 'products[0].name must contain text.' }
  );
});

test('prototype names and Unicode departments generate ordinary lead and department files', async () => {
  const root = tmp();
  await scaffold(sampleConfig({ outputDir: root, team: 'weekly', departments: ['constructor', 'toString', '東京'] }));
  for (const dept of ['constructor', 'tostring', '東京']) {
    assert.ok(read(root, 'departments/' + dept + '/CONTEXT.md').includes('Department Workspace'));
    assert.ok(read(root, 'team/roles/' + dept + '-lead.md').includes('Lead'));
  }
  assert.match(read(root, 'AGENTS.md'), /Work on Constructor/);
});
