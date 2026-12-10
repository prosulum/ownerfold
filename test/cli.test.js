import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { exampleConfig } from '../src/config.js';
import { RUN } from '../src/help.js';
import { tmp, run, tree, walk, read, exists, BIN, REPO } from './helpers.js';

const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));

function configFile(dir, overrides = {}) {
  const file = path.join(dir, 'ws.json');
  fs.writeFileSync(file, JSON.stringify({ ...exampleConfig(), outputDir: path.join(dir, 'ws'), ...overrides }));
  return file;
}

/** Run the real bin with a controlled stdin or a fault injected at a process stream. */
function runBin(args, { cwd, setup, input = '', env = {}, closeAt } = {}) {
  const source = `
    import { pathToFileURL } from 'node:url';
    ${setup}
    await import(pathToFileURL(process.argv[1]));
  `;
  return new Promise((resolve, reject) => {
    const child = execFile(process.execPath, ['--input-type=module', '-e', source, BIN, ...args], {
      cwd,
      timeout: 5000,
      env: { ...process.env, NO_COLOR: '1', ...env },
    }, (err, stdout, stderr) => {
      if (err && typeof err.code !== 'number') reject(err);
      else resolve({ code: err?.code ?? 0, stdout, stderr });
    });
    if (closeAt) {
      let displayed = '';
      child.stdout.on('data', (data) => {
        displayed += data;
        if (!child.stdin.writableEnded && displayed.includes(closeAt)) child.stdin.end();
      });
      child.stdin.write(input);
    } else {
      child.stdin.end(input);
    }
  });
}

function assertPreserved(before, after, changed = []) {
  const paths = Object.keys(before).filter((rel) => !changed.includes(rel));
  assert.deepEqual(paths.map((rel) => [rel, after[rel]]), paths.map((rel) => [rel, before[rel]]));
}

test('--version prints the package version', async () => {
  const dir = tmp();
  const before = tree(dir);
  const r = await run(['--version'], { cwd: dir });
  assert.equal(r.code, 0);
  assert.equal(r.stdout.trim(), pkg.version);
  assert.deepEqual(tree(dir), before);
});

test('--help and help list every command and the three team styles without writing', async () => {
  const dir = tmp();
  const before = tree(dir);
  const r = await run(['--help'], { cwd: dir });
  assert.equal(r.code, 0);
  assert.equal(r.stdout.split('\n')[0], 'ownerfold');
  for (const word of ['init', 'guide', 'add-team', 'doctor', 'help', 'weekly', 'growth', 'goals', '--dry-run', '--fix']) {
    assert.ok(r.stdout.includes(word), `help is missing ${word}`);
  }
  assert.doesNotMatch(r.stdout, /npx ownerfold(?!@\d)/);
  const outputOption = '    -o, --output <dir>   Workspace folder (default: the current folder, or the nearest workspace above it)';
  for (const section of ['ADD-TEAM OPTIONS', 'DOCTOR OPTIONS']) {
    assert.equal(r.stdout.split(`  ${section}\n`)[1]?.split('\n')[0], outputOption);
  }
  assert.deepEqual(await run(['help'], { cwd: dir }), r);
  assert.deepEqual(tree(dir), before);
});

test('--example-config prints a config that builds', async () => {
  const dir = tmp();
  const before = tree(dir);
  const r = await run(['--example-config'], { cwd: dir });
  assert.equal(r.code, 0);
  assert.equal(JSON.parse(r.stdout).company.name, 'Acme Robotics');
  assert.deepEqual(tree(dir), before);
});

test('an unknown option or command exits 1 with a helpful error', async () => {
  const a = await run(['--nope']);
  assert.equal(a.code, 1);
  assert.match(a.stderr, /--help/);
  const b = await run(['frobnicate']);
  assert.equal(b.code, 1);
  assert.match(b.stderr, /Unknown command: frobnicate/);
});

test('missing and unexpected option values get plain help', async () => {
  const dir = tmp();
  const before = tree(dir);
  for (const [args, message] of [
    [['--output'], 'Give a value after --output.'],
    [['--output', '--dry-run'], 'Give a value after --output.'],
    [['--force=true'], "Option '--force' does not take a value."],
  ]) {
    const result = await run(args, { cwd: dir });
    assert.equal(result.code, 1);
    assert.equal(result.stderr.trim(), `Error: ${message}\n  Run ${RUN} --help to see available options.`);
  }
  assert.deepEqual(tree(dir), before);
});

test('global output flags still reject an unknown command', async () => {
  for (const flag of ['--help', '--version', '--example-config']) {
    const r = await run(['frobnicate', flag]);
    assert.equal(r.code, 1);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /Unknown command: frobnicate/);
  }
});

test('help accepts a command name and global output flags reject operation arguments', async () => {
  for (const command of ['init', 'guide', 'doctor', 'add-team', 'help']) {
    const help = await run([command, '--help']);
    assert.equal(help.code, 0, help.stderr);
    assert.match(help.stdout, /^ownerfold\n/);
    assert.match(help.stdout, /exits with status 1 when anything is marked FIX/);
    assert.deepEqual(await run(['help', command]), help);
  }
  for (const args of [['doctor', '--help', '--fix'], ['init', '--version'], ['--example-config', '--team', 'weekly']]) {
    const r = await run(args);
    assert.equal(r.code, 1, args.join(' '));
    assert.match(r.stderr, /Use --(?:help|version|example-config)/);
    assert.equal(r.stdout, '');
  }
});

test('command-scoped options name the command that accepts them', async () => {
  for (const [args, error] of [
    [['guide', '--output', '.'], /--output.*init, add-team, doctor/],
    [['add-team', '--force'], /--force.*init/],
    [['add-team', '--config', 'unused.json'], /--config.*init/],
    [['doctor', '--team', 'weekly'], /--team.*init, add-team/],
    [['init', '--fix'], /--fix.*doctor/],
    [['init', '--json'], /--json.*doctor/],
    [['doctor', '--dry-run'], /doctor --dry-run needs --fix/],
  ]) {
    const r = await run(args);
    assert.equal(r.code, 1, args.join(' '));
    assert.match(r.stderr, error);
    assert.equal(r.stdout, '');
  }
});

test('different values for the same option and the removed --style alias are errors', async () => {
  const dir = tmp();
  const cfg = configFile(dir);
  const before = tree(dir);
  for (const [args, error] of [
    [['--output', 'a', '-o', 'b'], /--output was given different values/],
    [['--team=weekly', '--team', 'growth'], /--team was given different values/],
    [['--config', cfg, '--config', 'other.json'], /--config was given different values/],
    [['--style', 'weekly'], /Unknown option '--style'/],
  ]) {
    const r = await run(['--config', cfg, ...args]);
    assert.equal(r.code, 1, args.join(' '));
    assert.match(r.stderr, error);
    assert.deepEqual(tree(dir), before);
  }
  const r = await run(['--config', cfg, '--team=goals', '--team', 'goals', '--dry-run']);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /Goals style/);
  assert.deepEqual(tree(dir), before);
});

test('an empty --team value says which styles to give', async () => {
  const dir = tmp();
  const before = tree(dir);
  for (const command of ['init', 'add-team']) {
    const result = await run([command, '--team='], { cwd: dir });
    assert.equal(result.code, 1);
    assert.equal(result.stderr.trim(), 'Error: Give a team style after --team: weekly, growth, goals or none.');
    assert.deepEqual(tree(dir), before);
  }
});

test('setup without a terminal fails clearly and points to the two other ways in', async () => {
  const r = await run([]);
  assert.equal(r.code, 1);
  assert.ok(r.stderr.includes(`npx ownerfold@${pkg.version.split('.')[0]} guide`));
  assert.match(r.stderr, /--config/);
});

const setupInput = '\nAcme Robotics\nWe build robots.\n\n\n';
const terminalInput = 'process.stdin.isTTY = true;';

test('interactive init previews and accepts a pasted no without writing', async () => {
  const dir = tmp();
  const before = tree(dir);
  const result = await runBin(['init', '--team', 'none', '--output', 'ws'], {
    cwd: dir, setup: terminalInput, input: setupInput + 'n\n',
  });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /Here is what will be created[\s\S]+Create it\?[^\n]*\n[\s\S]*Cancelled\. Nothing was written\./);
  assert.deepEqual(tree(dir), before);
});

test('interactive preview detects a synced destination before it exists', async () => {
  const dir = tmp();
  const result = await runBin(['init', '--team', 'none', '--output', 'Dropbox/ws'], {
    cwd: dir, setup: terminalInput, input: setupInput + 'n\n',
  });
  assert.equal(result.code, 0, result.stderr);
  assert.ok(result.stdout.includes('This folder syncs through Dropbox. The map is set up for that.'));
  assert.equal(exists(dir, 'Dropbox'), false);
});

test('init detects the destination in dry runs and builds, without saving a setting', async () => {
  const dir = tmp();
  const config = configFile(dir, { team: 'none' });
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, NO_COLOR: '1' };
  for (const [folder, sync, git, message] of [
    ['Dropbox', 'Dropbox', false, 'This folder syncs through Dropbox. The map is set up for that.'],
    ['Library/CloudStorage/unknown', 'a sync app', false, 'This folder is carried by a sync app. The map is set up for that.'],
    ['git', null, true, 'This folder is in a git repository. The map is set up for that.'],
    ['OneDrive', 'OneDrive', true, `This folder is a git repository inside OneDrive. Your AI keeps the files here and moves the git history out, as the map tells it to. It asks you first when the history belongs to a bigger project.`],
    ['plain', null, false, null],
  ]) {
    const output = path.join(dir, folder);
    if (git) {
      fs.mkdirSync(path.join(output, '.git'), { recursive: true });
      fs.writeFileSync(path.join(output, '.git/HEAD'), 'ref: refs/heads/main');
    }
    const args = ['init', '--config', config, '--output', output];
    for (const extra of [['--dry-run'], []]) {
      const result = await run([...args, ...extra], { env });
      assert.equal(result.code, 0, result.stderr);
      const summaries = result.stdout.split('\n').map((line) => line.trim()).filter((line) => line.startsWith('This folder '));
      assert.deepEqual(summaries, message ? [message] : []);
      if (extra.length) assert.equal(exists(output, 'AGENTS.md'), false);
    }
    const map = read(output, 'AGENTS.md');
    const gitHabit = '- This folder is also a git repository, and the two do not mix well in one folder. Follow "Git and sync together" in `_system/checkup.md`, then replace this line as that page says.';
    assert.equal(map.split('\n').includes(gitHabit), Boolean(sync && git));
    const heading = sync ? '## This folder syncs' : '## This folder is in git';
    assert.deepEqual(map.match(/^## This folder .*$/gm) || [], sync || git ? [heading] : []);
    if (sync || git) {
      assert.ok(map.indexOf('**How to work:**') < map.indexOf(heading));
      assert.ok(map.indexOf(heading) < map.indexOf('## Folder structure'));
    }
    if (sync === 'a sync app') {
      assert.ok(map.includes('A sync app keeps this folder'));
      assert.ok(map.includes('a folder the sync app does not carry'));
      assert.ok(map.includes(`- Code lives outside this folder. Put a code repository in a folder the sync app does not carry, such as a code folder in your home folder, push it to a place online where code is kept, such as GitHub, and write where it is in that project's \`CONTEXT.md\`.
- One device writes at a time. Read a file again right before you change it, so a change from the other computer is never written over. Run scheduled jobs on one computer only.
- Before you work on a file, look beside it for a second copy. Its name gains "conflicted copy", "sync-conflict", a computer's name, or a single digit such as "plan 2" or "plan (1)". Merge it first, as "Duplicate files" in \`_system/checkup.md\` says.`));
    }
    if (git && !sync) {
      assert.ok(map.includes('- End each piece of work with a commit of the files you changed in this folder, with a message that says what changed, then `git push` when there is a remote.'));
      assert.ok(map.includes('- If a pull or a push reports a conflict, keep every line from both versions, finish the merge, and tell the owner in one sentence what you combined. Ask only when both versions changed the same line.'));
    }
    assert.equal(Object.hasOwn(JSON.parse(read(output, '_system/ownerfold.json')), 'keeping'), false);
    if (sync === 'Dropbox') {
      const args = ['add-team', '--output', output, '--team', 'weekly'];
      const preview = await run([...args, '--dry-run'], { env });
      assert.equal(preview.code, 0, preview.stderr);
      assert.deepEqual(preview.stdout.trim().split('\n').map(line => line.trim()).filter(Boolean).slice(0, 3), [
        'Dry run: nothing was written.', message, 'Would add the team section to AGENTS.md.',
      ]);
      const team = await run(args, { env });
      assert.equal(team.code, 0, team.stderr);
      const [headline, location, section] = team.stdout.trim().split('\n').map(line => line.trim()).filter(Boolean);
      assert.match(headline, /Your Weekly team is in place\.$/);
      assert.equal(location, message);
      assert.equal(section, 'Added the team section to AGENTS.md.');
      assert.ok(read(output, 'AGENTS.md').includes(heading));
    }
  }
});

test('a synced workspace with external git history gets only its sync habits', async () => {
  const dir = tmp();
  const ws = path.join(dir, 'Dropbox', 'work');
  fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, '.git'), 'gitdir: ../../outside-history\n');
  const args = ['init', '--config', configFile(dir), '--output', ws];
  const preview = await runBin(['init', '--team', 'none', '-o', ws], {
    cwd: dir, setup: terminalInput, input: setupInput + 'n\n',
  });
  for (const result of [preview, await run([...args, '--dry-run']), await run(args)]) {
    assert.equal(result.code, 0, result.stderr);
    assert.ok(result.stdout.includes('This folder syncs through Dropbox. The map is set up for that.'));
    assert.doesNotMatch(result.stdout, /git repository inside/);
  }
  assert.doesNotMatch(read(ws, 'AGENTS.md'), /Git and sync together/);
  const result = await run(['doctor', '-o', ws, '--json']);
  assert.equal(result.code, 0, result.stderr);
  const { keeping, findings } = JSON.parse(result.stdout);
  assert.deepEqual(keeping, { sync: 'Dropbox', git: true, gitInside: false });
  assert.ok(!findings.some(({ message }) => message.includes('git repository inside')));
});

test('a config file cannot supply its own keeping result', async () => {
  const dir = tmp();
  const config = configFile(dir, { keeping: { sync: 'Dropbox', git: true } });
  const result = await run(['--config', config]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /keeping/);
  assert.equal(exists(dir, 'ws'), false);
});

test('interactive init --yes skips confirmation and builds', async () => {
  const dir = tmp();
  const result = await runBin(['init', '--team', 'none', '--output', 'ws', '--yes'], {
    cwd: dir, setup: terminalInput, input: setupInput,
  });
  assert.equal(result.code, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /Create it\?/);
  assert.match(result.stdout, /Your workspace is ready/);
  assert.ok(exists(dir, 'ws/AGENTS.md'));
});

test('bin exits 130 on EOF at confirmation with a plain cancellation message', async () => {
  const dir = tmp();
  const before = tree(dir);
  const result = await runBin(['init', '--team', 'none', '--output', 'ws'], {
    cwd: dir, setup: terminalInput, input: setupInput, closeAt: 'Create it?',
  });
  assert.equal(result.code, 130);
  assert.equal(result.stderr, '');
  assert.match(result.stdout, /Create it\?[\s\S]+Cancelled\. Nothing was written\./);
  assert.deepEqual(tree(dir), before);
});

test('bin reports a filesystem failure with plain text, hiding raw errors', async () => {
  const dir = tmp();
  const cfg = configFile(dir);
  const before = tree(dir);
  const result = await runBin(['--config', cfg], {
    cwd: dir,
    setup: `
      import fs from 'node:fs/promises';
      fs.mkdir = async () => {
        throw Object.assign(new Error('raw injected I/O failure'), { code: 'EIO' });
      };
    `,
  });
  assert.equal(result.code, 1);
  assert.equal(result.stderr, '\n  Error: Could not finish this command. Check the path and its permissions.\n\n');
  assert.deepEqual(tree(dir), before);
});

test('bin colors errors based on stderr independently of stdout', async () => {
  for (const stderrIsTTY of [true, false]) {
    const result = await runBin(['invalid-command'], {
      env: { NO_COLOR: '', FORCE_COLOR: '', TERM: 'xterm' },
      setup: `process.stdout.isTTY = ${!stderrIsTTY}; process.stderr.isTTY = ${stderrIsTTY};`,
    });
    assert.equal(result.code, 1);
    assert.ok(result.stderr.includes('Unknown command: invalid-command'));
    assert.equal(result.stderr.includes('\x1b[31m'), stderrIsTTY);
  }
});

test('bin exits quietly on a closed pipe and exits 1 for other stdout errors', async () => {
  for (const [code, exitCode] of [['EPIPE', 0], ['ENOSPC', 1]]) {
    const result = await runBin(['--help'], {
      setup: `
        process.stdout.write = function () {
          queueMicrotask(() => this.emit('error', Object.assign(new Error('stdout failed'), { code: '${code}' })));
          return false;
        };
      `,
    });
    assert.deepEqual(result, { code: exitCode, stdout: '', stderr: '' });
  }
});

test('--config builds a folders-only workspace and asks nothing', async () => {
  const dir = tmp();
  const r = await run(['--config', configFile(dir)]);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(exists(dir, 'ws/AGENTS.md'));
  assert.ok(!exists(dir, 'ws/team'));
  assert.match(r.stdout, /Your workspace is ready/);
  assert.match(r.stdout, /Next step/);
  assert.match(r.stdout, /tell it about your business/);
});

test('--team adds the team and changes the next step', async () => {
  const dir = tmp();
  const r = await run(['--config', configFile(dir), '--team', 'goals']);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(exists(dir, 'ws/team/goals.md'));
  assert.match(r.stdout, /Run the team kickoff/);
  const bad = await run(['--config', configFile(dir), '--team', 'matrix']);
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /Unknown team style/);
});

test('--team overrides an invalid style from a config before validation', async () => {
  const dir = tmp();
  const cfg = configFile(dir, { team: { style: 'matrix' } });
  const r = await run(['--config', cfg, '--team', 'weekly']);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(exists(dir, 'ws/team/schedule/weekly-meeting.md'));
});

test('--output wins over the folder named in the config', async () => {
  const dir = tmp();
  const r = await run(['--config', configFile(dir), '--output', path.join(dir, 'elsewhere')]);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(exists(dir, 'elsewhere/AGENTS.md'));
  assert.ok(!exists(dir, 'ws'));
});

test('--dry-run writes nothing and lists the plan', async () => {
  const dir = tmp();
  const cfg = configFile(dir, { team: 'weekly' });
  const before = tree(dir);
  const r = await run(['--config', cfg, '--dry-run']);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(tree(dir), before);
  assert.match(r.stdout, /nothing was written/);
  assert.match(r.stdout, /team\/schedule\/weekly-meeting\.md/);
});

test('init preview and result report the existing team style for a folders-only config', async () => {
  const dir = tmp();
  const cfg = configFile(dir);
  const built = await run(['--config', cfg, '--team', 'weekly']);
  assert.equal(built.code, 0, built.stderr);
  const ws = path.join(dir, 'ws');
  fs.appendFileSync(path.join(ws, 'AGENTS.md'), '\nOwner notes on how we work.\n');
  const before = tree(ws);
  const preview = await run(['--config', cfg, '--dry-run', '--force']);
  assert.equal(preview.code, 0, preview.stderr);
  assert.match(preview.stdout, /This folder already has a Weekly team\. It was left as it is\./);
  assert.doesNotMatch(preview.stdout, /No AI team/);
  assert.deepEqual(tree(ws), before);
  const repeat = await run(['--config', cfg]);
  assert.equal(repeat.code, 0, repeat.stderr);
  assert.match(repeat.stdout, /This folder already has a Weekly team\. It was left as it is\./);
  assert.match(repeat.stdout, /Run the team kickoff/);
  assert.deepEqual(tree(ws), before);
  const plan = 'team/priorities.md';
  fs.writeFileSync(path.join(ws, plan), read(ws, plan).replaceAll('[TBD at kickoff]', 'Reviewed by Dana'));
  const afterKickoff = tree(ws);
  const later = await run(['--config', configFile(dir, { team: 'none' })]);
  assert.equal(later.code, 0, later.stderr);
  assert.match(later.stdout, /This folder already has a Weekly team\. It was left as it is\./);
  assert.doesNotMatch(later.stdout, /Run the team kickoff/);
  assert.deepEqual(tree(ws), afterKickoff);
  const teamBeforeForce = tree(path.join(ws, 'team'));
  const forced = await run(['--config', cfg, '--force']);
  assert.equal(forced.code, 0, forced.stderr);
  assert.doesNotMatch(forced.stdout, /Run the team kickoff/);
  assert.deepEqual(tree(path.join(ws, 'team')), teamBeforeForce);
});

test('a filesystem error prints one actionable line', async () => {
  const dir = tmp();
  const cfg = configFile(dir);
  const r = await run(['--config', cfg, '--output', path.join(dir, 'x'.repeat(1024))]);
  assert.equal(r.code, 1);
  assert.equal(r.stderr.trim().split('\n').length, 1);
  assert.match(r.stderr, /path is too long.*Shorten/);
});

test('running again keeps existing files; --force replaces them', async () => {
  const dir = tmp();
  const cfg = configFile(dir);
  await run(['--config', cfg]);
  fs.writeFileSync(path.join(dir, 'ws/CONTEXT.md'), 'edited');
  const before = tree(dir);
  const again = await run(['--config', cfg]);
  assert.equal(again.code, 0, again.stderr);
  assert.match(again.stdout, /Your workspace was already here\./);
  assert.doesNotMatch(again.stdout, /Your workspace is ready\./);
  assert.match(again.stdout, /already there and left as they were/);
  assert.deepEqual(tree(dir), before);
  const yes = await run(['--config', cfg, '--yes']);
  assert.equal(yes.code, 0);
  assert.deepEqual(tree(dir), before, '--yes must keep existing files');
  const forced = await run(['--config', cfg, '--force']);
  assert.equal(forced.code, 0);
  assert.match(forced.stdout, /Your workspace is ready\./);
  assert.match(forced.stdout, /0 files created, \d+ replaced/);
  assert.notEqual(read(dir, 'ws/CONTEXT.md'), 'edited');
});

test('a bad config file is an error and writes nothing', async () => {
  const dir = tmp();
  const cfg = configFile(dir, { company: {} });
  const before = tree(dir);
  const r = await run(['--config', cfg]);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /company\.name is required/);
  assert.deepEqual(tree(dir), before);
});

test('guide prints the AI setup guide with the commands for this version', async () => {
  const dir = tmp();
  const before = tree(dir);
  const r = await run(['guide'], { cwd: dir });
  assert.equal(r.code, 0);
  assert.deepEqual(tree(dir), before);
  const major = pkg.version.split('.')[0];
  assert.match(r.stdout, /^# Ownerfold setup guide/);
  assert.ok(r.stdout.includes(`npx ownerfold@${major} --config ownerfold-setup.json --dry-run`));
  assert.ok(r.stdout.includes('### Weekly (`weekly`)'));
  assert.ok(r.stdout.includes('### Growth (`growth`)'));
  assert.ok(r.stdout.includes('### Goals (`goals`)'));
  assert.ok(!/\{\{\w+\}\}/.test(r.stdout));
  // The example in the guide is a config the command accepts.
  const json = r.stdout.match(/```json\n([\s\S]+?)\n```/)[1];
  fs.writeFileSync(path.join(dir, 'ownerfold-setup.json'), json);
  const build = await run(['--config', 'ownerfold-setup.json'], { cwd: dir });
  assert.equal(build.code, 0, build.stderr);
  assert.ok(exists(dir, 'acme-robotics/team/CONTEXT.md'));
});

test('add-team adds a team to an existing workspace, and needs a style when there is no terminal', async () => {
  const dir = tmp();
  await run(['--config', configFile(dir)]);
  const ws = path.join(dir, 'ws');
  const before = tree(ws);
  const noStyle = await run(['add-team', '--output', ws]);
  assert.equal(noStyle.code, 1);
  assert.match(noStyle.stderr, /--team weekly \| growth \| goals/);
  const none = await run(['add-team', '--team', 'none', '--output', ws]);
  assert.equal(none.code, 1);

  const dry = await run(['add-team', '--team', 'weekly', '--output', ws, '--dry-run']);
  assert.equal(dry.code, 0, dry.stderr);
  assert.deepEqual(tree(ws), before);

  const r = await run(['add-team', '--team', 'weekly', '--output', ws]);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(exists(ws, 'team/START-HERE.md'));
  assert.match(r.stdout, /Run the team kickoff/);
  assertPreserved(before, tree(ws), ['AGENTS.md', '_system/ownerfold.json']);

  const missing = path.join(dir, 'missing');
  const empty = tree(dir);
  const nowhere = await run(['add-team', '--team', 'weekly', '--output', missing]);
  assert.equal(nowhere.code, 1);
  assert.ok(nowhere.stderr.includes(`No workspace found at "${missing}". To create one there, run: ${RUN} --output "${missing}"`));
  const check = await run(['doctor', '--output', missing]);
  assert.equal(check.code, 1);
  assert.ok(check.stdout.includes(`No workspace found here. To create one, run: ${RUN} --output "${missing}"`));
  assert.deepEqual(tree(dir), empty);
});

test('interactive add-team asks for a style and uses the selected number', async () => {
  const dir = tmp();
  const build = await run(['--config', configFile(dir)]);
  assert.equal(build.code, 0, build.stderr);
  const result = await runBin(['add-team', '--output', 'ws'], { cwd: dir, setup: terminalInput, input: '3\n' });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /Which style\? \[weekly\]/);
  assert.match(result.stdout, /Your Goals team is in place/);
  assert.ok(exists(dir, 'ws/team/goals.md'));
});

test('add-team reports a no-op only if there are no repairs or updates', async () => {
  const dir = tmp();
  const built = await run(['--config', configFile(dir, { team: 'weekly' })]);
  assert.equal(built.code, 0, built.stderr);
  const ws = path.join(dir, 'ws');
  const args = ['add-team', '--team', 'weekly', '--output', ws];
  const before = tree(ws);
  const existing = await run(args);
  assert.equal(existing.code, 0, existing.stderr);
  assert.match(existing.stdout, /already in place/);
  assert.doesNotMatch(existing.stdout, /Run the team kickoff/);
  assert.deepEqual(tree(ws), before);

  fs.rmSync(path.join(ws, 'team/archive'), { recursive: true });
  const missing = tree(ws);
  const dry = await run([...args, '--dry-run']);
  assert.equal(dry.code, 0, dry.stderr);
  assert.match(dry.stdout, /team\/archive\//);
  assert.doesNotMatch(dry.stdout, /already in place/);
  assert.deepEqual(tree(ws), missing);

  const repaired = await run(args);
  assert.equal(repaired.code, 0, repaired.stderr);
  assert.match(repaired.stdout, /1 folder created/);
  assert.doesNotMatch(repaired.stdout, /already in place/);
  assert.ok(exists(ws, 'team/archive'));
  assertPreserved(missing, tree(ws));
});

test('add-team reports a damaged manifest and preserves its contents', async () => {
  const dir = tmp();
  const built = await run(['--config', configFile(dir, { team: 'weekly' })]);
  assert.equal(built.code, 0, built.stderr);
  const ws = path.join(dir, 'ws');
  const manifest = '_system/ownerfold.json';
  fs.writeFileSync(path.join(ws, manifest), '{ damaged');
  const before = tree(ws);

  const r = await run(['add-team', '--team', 'weekly', '--output', ws]);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(r.stdout.includes(`_system/ownerfold.json is not valid (the text is not valid JSON). Rename it to ownerfold.old.json and run ${RUN} doctor --fix to write a fresh one.`));
  assert.doesNotMatch(r.stdout, /Updated _system\/ownerfold\.json/);
  assert.deepEqual(tree(ws), before);
});

test('add-team previews and installs through damaged team markers with a repair note', async () => {
  const dir = tmp();
  const built = await run(['--config', configFile(dir)]);
  assert.equal(built.code, 0, built.stderr);
  const ws = path.join(dir, 'ws');
  fs.appendFileSync(path.join(ws, 'AGENTS.md'), '\n<!-- ownerfold:team:start -->\n');
  const before = tree(ws);
  const args = ['add-team', '--team', 'weekly', '--output', ws];
  const dry = await run([...args, '--dry-run']);
  assert.equal(dry.code, 0, dry.stderr);
  assert.match(dry.stdout, /Remove the stray marker lines and rerun add-team/);
  assert.deepEqual(tree(ws), before);

  const installed = await run(args);
  assert.equal(installed.code, 0, installed.stderr);
  assert.match(installed.stdout, /Remove the stray marker lines and rerun add-team/);
  assert.doesNotMatch(installed.stdout, /Run the team kickoff/);
  assert.ok(exists(ws, 'team/CONTEXT.md'));
  assertPreserved(before, tree(ws), ['_system/ownerfold.json']);
});

test('doctor exits 0 when healthy, 1 when something is broken, and --fix repairs it', async () => {
  const dir = tmp();
  await run(['--config', configFile(dir)]);
  const ws = path.join(dir, 'ws');
  const before = tree(ws);
  const healthy = await run(['doctor', '--output', ws]);
  assert.equal(healthy.code, 0, healthy.stdout);
  assert.match(healthy.stdout, /Healthy/);
  assert.deepEqual(tree(ws), before);

  fs.rmSync(path.join(ws, 'CLAUDE.md'));
  const missing = tree(ws);
  const broken = await run(['doctor', '--output', ws]);
  assert.equal(broken.code, 1);
  assert.match(broken.stdout, /FIX {4}Missing file: "CLAUDE\.md"/);
  assert.deepEqual(tree(ws), missing);

  const json = await run(['doctor', '--json', '--output', ws]);
  assert.equal(json.code, 1);
  const report = JSON.parse(json.stdout);
  assert.equal(report.healthy, false);
  assert.ok(report.findings.some((f) => f.level === 'fix' && f.fixable));
  assert.deepEqual(tree(ws), missing);

  const fixed = await run(['doctor', '--fix', '--output', ws]);
  assert.equal(fixed.code, 0, fixed.stdout);
  assert.match(fixed.stdout, /FIXED {2}put back CLAUDE\.md/);
  assert.deepEqual(tree(ws), before);
});

test('doctor runs in the current folder when no --output is given', async () => {
  const dir = tmp();
  await run(['--config', configFile(dir, { team: 'weekly' })]);
  const r = await run(['doctor'], { cwd: path.join(dir, 'ws') });
  assert.equal(r.code, 0, r.stdout);
  assert.match(r.stdout, /kickoff has not been run/);
});

test('doctor finds the workspace from team/schedule and leaves it untouched', async () => {
  const dir = fs.realpathSync(tmp());
  const root = path.join(dir, 'workspace with spaces');
  const config = configFile(dir, { outputDir: root, team: 'weekly' });
  assert.equal((await run(['--config', config])).code, 0);
  const cwd = path.join(root, 'team', 'schedule');
  fs.rmSync(path.join(root, 'CLAUDE.md'));
  const before = tree(root);
  const notice = `  Checking the workspace at "${root}".\n`;

  const text = await run(['doctor'], { cwd });
  assert.equal(text.code, 1);
  assert.equal(text.stderr, '');
  assert.ok(text.stdout.startsWith(notice));
  assert.match(text.stdout, /CLAUDE\.md/);

  const json = await run(['doctor', '--json', '--output', cwd], { cwd: dir });
  assert.equal(json.code, 1);
  assert.equal(json.stderr, notice);
  const report = JSON.parse(json.stdout);
  assert.equal(report.root, root);
  assert.equal(report.healthy, false);
  assert.deepEqual(report.fixed, []);
  assert.deepEqual(tree(root), before);
});

test('add-team installs in the nearest workspace when run inside a subfolder', async () => {
  const dir = fs.realpathSync(tmp());
  const config = configFile(dir);
  const outer = path.join(dir, 'ws');
  const nearest = path.join(outer, 'nested');
  assert.equal((await run(['--config', config])).code, 0);
  assert.equal((await run(['--config', config, '--output', nearest])).code, 0);
  const cwd = path.join(nearest, 'departments', 'marketing');

  const result = await run(['add-team', '--team', 'goals'], { cwd });
  assert.equal(result.code, 0, result.stderr);
  assert.ok(result.stdout.startsWith(`  Using the workspace at "${nearest}".\n`));
  assert.ok(exists(nearest, 'team/START-HERE.md'));
  assert.equal(JSON.parse(read(nearest, '_system/ownerfold.json')).team.style, 'goals');
  assert.equal(exists(outer, 'team'), false);
  assert.equal(exists(cwd, 'team'), false);
});

test('an explicit folder link finds the workspace containing its target', async () => {
  const dir = fs.realpathSync(tmp());
  const config = configFile(dir);
  const ws = path.join(dir, 'ws');
  assert.equal((await run(['--config', config])).code, 0);
  const link = path.join(dir, 'shortcut');
  fs.symlinkSync(path.join(ws, 'company'), link, 'junction');
  const result = await run(['doctor', '--json', '-o', link]);
  assert.equal(result.code, 0);
  assert.equal(result.stderr, `  Checking the workspace at "${ws}".\n`);
  assert.equal(JSON.parse(result.stdout).root, ws);
});

test('add-team keeps an explicit subfolder as the target and writes nothing', async () => {
  const dir = fs.realpathSync(tmp());
  assert.equal((await run(['--config', configFile(dir)])).code, 0);
  const ws = path.join(dir, 'ws');
  const cwd = path.join(ws, 'company');
  const before = tree(ws);
  for (const flags of [[], ['--team', 'goals']]) {
    const result = await run(['add-team', '--output', '.', ...flags], { cwd });
    assert.equal(result.code, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr.trim(), `Error: No workspace found at "${cwd}". To create one there, run: ${RUN} --output "${cwd}"`);
  }
  assert.deepEqual(tree(ws), before);
});

test('add-team follows a symlinked current folder to the workspace holding its target', async () => {
  const dir = fs.realpathSync(tmp());
  assert.equal((await run(['--config', configFile(dir)])).code, 0);
  const ws = path.join(dir, 'ws');
  const link = path.join(dir, 'shortcut');
  fs.symlinkSync(path.join(ws, 'company'), link, 'junction');
  const result = await runBin(['add-team', '--team', 'goals'], {
    cwd: link,
    // Some operating systems return the physical path from cwd(). Exercise the link path too.
    setup: `process.cwd = () => ${JSON.stringify(link)};`,
  });
  assert.equal(result.code, 0, result.stderr);
  assert.ok(result.stdout.startsWith(`  Using the workspace at "${ws}".\n`));
  assert.equal(JSON.parse(read(ws, '_system/ownerfold.json')).team.style, 'goals');
  assert.equal(exists(link, 'team'), false);
});

test('workspace lookup stops at home and keeps an explicit missing folder as the target', async () => {
  const dir = fs.realpathSync(tmp());
  const config = configFile(dir, { outputDir: dir });
  assert.equal((await run(['--config', config])).code, 0);
  const home = path.join(dir, 'home');
  const cwd = path.join(home, 'child');
  fs.mkdirSync(cwd, { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home, NO_COLOR: '1' };
  const before = tree(dir);

  const doctor = await run(['doctor', '--json'], { cwd, env });
  assert.equal(doctor.code, 1);
  assert.equal(doctor.stderr, '');
  const report = JSON.parse(doctor.stdout);
  assert.equal(report.root, cwd);
  assert.match(report.findings[0].message, /No workspace found here/);

  const missing = path.join(dir, 'missing');
  const add = await run(['add-team', '--team', 'weekly', '--output', missing], { cwd, env });
  assert.equal(add.code, 1);
  assert.equal(add.stdout, '');
  assert.ok(add.stderr.includes(`No workspace found at "${missing}".`));
  assert.deepEqual(tree(dir), before);
});

test('workspace lookup does not climb from a starting folder above home', async () => {
  const dir = fs.realpathSync(tmp());
  assert.equal((await run(['--config', configFile(dir)])).code, 0);
  const ws = path.join(dir, 'ws');
  const cwd = path.join(ws, 'users');
  const home = path.join(cwd, 'home');
  fs.mkdirSync(home, { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home, NO_COLOR: '1' };
  const before = tree(ws);

  const doctor = await run(['doctor', '--json'], { cwd, env });
  assert.equal(doctor.code, 1);
  assert.equal(doctor.stderr, '');
  const report = JSON.parse(doctor.stdout);
  assert.equal(report.root, cwd);
  assert.deepEqual(report.findings, [{
    level: 'fix', message: `No workspace found here. To create one, run: ${RUN} --output "${cwd}"`,
  }]);

  const add = await run(['add-team', '--team', 'goals'], { cwd, env });
  assert.equal(add.code, 1);
  assert.equal(add.stdout, '');
  assert.equal(add.stderr.trim(), `Error: No workspace found at "${cwd}". To create one there, run: ${RUN} --output "${cwd}"`);
  assert.deepEqual(tree(ws), before);
});

test('doctor --fix --dry-run lists missing paths without creating them in text or JSON mode', async () => {
  const dir = tmp();
  const built = await run(['--config', configFile(dir)]);
  assert.equal(built.code, 0, built.stderr);
  const ws = path.join(dir, 'ws');
  fs.rmSync(path.join(ws, 'CLAUDE.md'));
  const before = tree(ws);
  const args = ['doctor', '--fix', '--dry-run', '--output', ws];
  const preview = await run(args);
  assert.equal(preview.code, 1, preview.stderr);
  assert.match(preview.stdout, /would put back CLAUDE\.md/);
  assert.doesNotMatch(preview.stdout, /FIXED/);
  assert.deepEqual(tree(ws), before);
  const json = await run([...args, '--json']);
  assert.equal(json.code, 1, json.stderr);
  const report = JSON.parse(json.stdout);
  assert.equal(report.healthy, false);
  assert.ok(report.fixed.includes('would put back CLAUDE.md'));
  assert.deepEqual(tree(ws), before);
});

test('with NO_COLOR set, output carries no color codes', async () => {
  const dir = tmp();
  const r = await run(['--config', configFile(dir)]);
  // eslint-disable-next-line no-control-regex
  assert.ok(!/\x1b\[/.test(r.stdout));
  assert.ok(walk(path.join(dir, 'ws')).length > 10);
});

test('both error paths use the same layout and keep the specific parent-file remedy', async () => {
  const dir = tmp();
  const cfg = configFile(dir);
  const ws = path.join(dir, 'ws');
  fs.mkdirSync(ws);
  fs.writeFileSync(path.join(ws, 'company'), 'occupied');
  const blocked = await run(['--config', cfg]);
  assert.equal(blocked.code, 1);
  assert.match(blocked.stderr, /^\n  Error: A parent of .* is a file\. Use a folder instead\.\n\n$/);
  const system = await run(['--config', cfg, '-o', path.join(dir, 'x'.repeat(1024))]);
  assert.match(system.stderr, /^\n  Error: The path is too long[^\n]*\n\n$/);
});

test('doctor, init and add-team explain when the output path is a file', async () => {
  const dir = tmp();
  const file = configFile(dir);
  const fromConfig = configFile(fs.mkdtempSync(path.join(dir, 'config-')), { outputDir: file });
  const before = tree(dir);
  for (const args of [
    ['doctor', '--output', file],
    ['init', '--output', file],
    ['init', '--config', fromConfig],
    ['add-team', '--output', file],
  ]) {
    const result = await run(args, { cwd: dir });
    assert.equal(result.code, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr.trim(), `Error: "${file}" is a file. Give the folder that holds the workspace.`);
  }
  assert.deepEqual(tree(dir), before);
});

test('the bin explains a deleted working folder', { skip: process.platform === 'win32' }, async () => {
  const result = await runBin(['doctor'], {
    cwd: tmp(),
    setup: `
      import { rmdirSync } from 'node:fs';
      rmdirSync(process.cwd());
    `,
  });
  assert.equal(result.code, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr.trim(),
    'Error: The folder you are in no longer exists. Open a new terminal in an existing folder.');
});

test('each workspace command reports an output path caught in a link loop', { skip: process.platform === 'win32' }, async () => {
  const dir = tmp();
  const link = path.join(dir, 'loop');
  fs.symlinkSync('loop', link);
  const before = tree(dir);
  for (const args of [['doctor', '-o', link], ['init', '-o', link], ['add-team', '-o', link], ['init', '--config', link]]) {
    const result = await run(args, { cwd: dir });
    assert.equal(result.code, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr.trim(), 'Error: That path is a link that points back to itself.');
  }
  assert.deepEqual(tree(dir), before);
});

test('output paths trim spaces, expand home and reject blank options on every workspace command', async () => {
  const dir = tmp();
  const cfg = configFile(dir);
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, NO_COLOR: '1' };
  const args = ['-o', '  ~/expanded  '];
  for (const command of [['--config', cfg], ['add-team', '--team', 'goals'], ['doctor']]) {
    const result = await run([...command, ...args], { env });
    assert.equal(result.code, 0, result.stderr || result.stdout);
    const blank = await run([...command, '-o', '   '], { env });
    assert.equal(blank.code, 1);
    assert.match(blank.stderr, /output folder/);
  }
  assert.ok(exists(dir, 'expanded/team/goals.md'));
});

test('add-team explains when the map is not plain UTF-8 text', async () => {
  const dir = tmp();
  const cfg = configFile(dir);
  assert.equal((await run(['--config', cfg])).code, 0);
  const ws = path.join(dir, 'ws');
  const file = path.join(ws, 'AGENTS.md');
  const contents = Buffer.from('\ufeff# Map', 'utf16le');
  fs.writeFileSync(file, contents);
  const before = tree(ws);
  const result = await run(['add-team', '--team', 'goals', '-o', ws]);
  assert.equal(result.code, 0, result.stderr);
  assert.ok(result.stdout.includes('AGENTS.md is not plain UTF-8 text, so the team section was not added. Open it in a text editor, save it as UTF-8, then run this command again.'));
  assert.doesNotMatch(result.stdout, /Run the team kickoff/);
  assert.ok(result.stdout.includes('The team files are in place. The map still needs the team section.'));
  assert.doesNotMatch(result.stdout, /Your Goals team (?:files are|is) in place/);
  assertPreserved(before, tree(ws), ['_system/ownerfold.json']);
});

test('doctor lists each repair once and explains what restoring a file means', async () => {
  const dir = tmp();
  const cfg = configFile(dir);
  assert.equal((await run(['--config', cfg])).code, 0);
  const ws = path.join(dir, 'ws');
  fs.rmSync(path.join(ws, 'products/pickbot-3000'), { recursive: true });
  const before = tree(ws);
  const command = ['doctor', '-o', ws, '--fix'];
  const preview = await run([...command, '--dry-run']);
  const planned = [...preview.stdout.matchAll(/PREVIEW  would put back (.+)/g)].map((m) => m[1]);
  assert.ok(planned.includes('products/pickbot-3000/'), preview.stdout);
  assert.equal(planned.length, new Set(planned).size);
  assert.doesNotMatch(preview.stdout, /FIX +Missing|fresh copies/);
  assert.ok(preview.stdout.includes(planned.length + ' to put back.'));
  assert.ok(preview.stdout.trimEnd().endsWith('Run again with --fix and without --dry-run to put these back.'));
  assert.deepEqual(tree(ws), before);
  const repaired = await run(command);
  assert.equal(repaired.code, 0, repaired.stdout);
  const actual = [...repaired.stdout.matchAll(/FIXED  put back (.+)/g)].map((m) => m[1]);
  assert.deepEqual(actual.sort(), planned.sort());
  assert.ok(repaired.stdout.includes(actual.length + ' put back.'));
  const notice = 'Files that were put back are fresh copies from the template. Text you had written in them is not recovered.';
  assert.equal(repaired.stdout.split(notice).length, 2);
  assert.ok(repaired.stdout.trimEnd().endsWith(notice));
  assertPreserved(before, tree(ws));
  fs.rmdirSync(path.join(ws, 'products/pickbot-3000/assets'));
  const noAssets = tree(ws);
  assert.ok(!(await run(command)).stdout.includes(notice));
  assertPreserved(noAssets, tree(ws));
});

test('setup redirects both flag and config team requests before it writes', async () => {
  const dir = tmp();
  const cfg = configFile(dir);
  assert.equal((await run(['--config', cfg])).code, 0);
  const ws = path.join(dir, 'ws');
  const before = tree(ws);
  for (const [style, args] of [['weekly', ['--team', 'weekly']], ['growth', []]]) {
    if (!args.length) configFile(dir, { team: style });
    for (const flags of [[], ['--dry-run']]) {
      const result = await run(['--config', cfg, ...args, ...flags]);
      assert.equal(result.code, 1);
      assert.ok(result.stderr.includes(`This folder already has a workspace without a team. To add one, run: ${RUN} add-team --team ${style}`), result.stderr);
      assert.deepEqual(tree(ws), before);
    }
  }
});

test('init and both previews distinguish fresh and kept storage headings', async () => {
  const dir = tmp();
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, NO_COLOR: '1' };
  const config = configFile(dir, { team: 'none' });
  for (const [folder, location, kind] of [
    ['Dropbox/ws', 'This folder syncs through Dropbox.', 'sync'],
    ['Library/CloudStorage/other/ws', 'This folder is carried by a sync app.', 'sync'],
    ['repo/ws', 'This folder is in a git repository.', 'git'],
    ['Library/CloudStorage/repo/ws', 'This folder is a git repository inside a synced folder', 'both'],
  ]) {
    const ws = path.join(dir, folder);
    fs.mkdirSync(ws, { recursive: true });
    if (kind !== 'sync') fs.writeFileSync(path.join(ws, '.git'), 'gitdir: history');
    const args = ['init', '--config', config, '--output', ws];
    const map = path.join(ws, 'AGENTS.md');
    const fresh = kind === 'both'
      ? location + '. Your AI keeps the files here and moves the git history out, as the map tells it to. It asks you first when the history belongs to a bigger project.'
      : location + ' The map is set up for that.';
    for (let pass = 0; pass < 2; pass++) {
      const result = await run(args, { env });
      assert.equal(result.code, 0, result.stderr);
      assert.ok(result.stdout.includes(fresh), result.stdout);
    }
    const ownerMap = '# Map\n\n```md\n## This folder syncs\n## This folder is in git\n```\n';
    fs.writeFileSync(map, ownerMap);
    const kept = kind === 'both'
      ? location + '. Tell your AI: "Follow Git and sync together in _system/checkup.md." It keeps the files here and moves the history out, and asks you first when the history belongs to a bigger project.'
      : location + ` Your map was already here and was left as it is. Tell your AI: "Add the ${kind} habits from _system/checkup.md to the map."`;
    for (const flags of [[], ['--dry-run'], ['--dry-run', '--force']]) {
      const result = await run([...args, ...flags], { env });
      assert.equal(result.code, 0, result.stderr);
      assert.ok(result.stdout.includes(flags.includes('--force') ? fresh : kept), result.stdout);
      if (!flags.includes('--force')) assert.doesNotMatch(result.stdout, /The map is set up for that/);
      assert.equal(fs.readFileSync(map, 'utf8'), ownerMap);
    }
    if (folder === 'Dropbox/ws' || kind === 'both') {
      const preview = await runBin(['init', '--team', 'none', '-o', ws], {
        cwd: dir, setup: terminalInput, input: setupInput + 'n\n', env,
      });
      assert.equal(preview.code, 0, preview.stderr);
      assert.ok(preview.stdout.includes(kept), preview.stdout);
      assert.equal(fs.readFileSync(map, 'utf8'), ownerMap);
    }
    if (kind !== 'both') {
      fs.appendFileSync(map, kind === 'sync' ? '# THIS FOLDER SYNCS today\n' : '###### This Folder Is In Git today\n');
      const preview = await run([...args, '--dry-run'], { env });
      assert.ok(preview.stdout.includes(fresh), preview.stdout);
      fs.writeFileSync(map, ownerMap);
    }
    for (const flags of [['--dry-run'], []]) {
      const team = await run(['add-team', '--team', 'weekly', '-o', ws, ...flags], { env });
      assert.equal(team.code, 0, team.stderr);
      assert.ok(team.stdout.includes(kept), team.stdout);
    }
    const replaced = await run([...args, '--force'], { env });
    assert.equal(replaced.code, 0, replaced.stderr);
    assert.ok(replaced.stdout.includes(fresh), replaced.stdout);
    assert.notEqual(fs.readFileSync(map, 'utf8'), ownerMap);
  }
});

test('doctor healthy summary counts zero, one and multiple notes', async () => {
  const dir = tmp();
  const config = configFile(dir);
  const ws = path.join(dir, 'ws');
  assert.equal((await run(['--config', config])).code, 0);
  for (const rel of ['company/voice-brand.md', 'company/products.md']) {
    fs.writeFileSync(path.join(ws, rel), read(ws, rel).replaceAll('[TBD', '[filled'));
  }
  for (const [count, message] of ['Healthy. Nothing to do.', 'Healthy. 1 note above.', 'Healthy. 2 notes above.'].entries()) {
    if (count === 1) fs.appendFileSync(path.join(ws, 'company/voice-brand.md'), '\n[TBD]\n');
    if (count === 2) fs.writeFileSync(path.join(ws, 'AGENTS.md'), read(ws, 'AGENTS.md').replaceAll('_system/checkup.md', 'checkup'));
    const result = await run(['doctor', '-o', ws]);
    assert.equal(result.code, 0, result.stdout);
    assert.equal((result.stdout.match(/\bNOTE   /g) || []).length, count);
    assert.ok(result.stdout.includes(message), result.stdout);
  }
});

test('repeat init with the same team config points a finished team to its work session', async () => {
  for (const [style, plan] of [['weekly', 'priorities'], ['growth', 'priorities'], ['goals', 'goals']]) {
    const dir = tmp();
    const ws = path.join(dir, 'ws');
    const args = ['--config', configFile(dir, { team: style })];
    assert.equal((await run(args)).code, 0);
    const file = path.join(ws, 'team', plan + '.md');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('[TBD at kickoff]', 'Reviewed'));
    const before = tree(ws);
    const result = await run(args);
    assert.equal(result.code, 0, result.stderr);
    assert.ok(result.stdout.includes('Open this folder in your AI tool and say: "Run the work session."'));
    assert.doesNotMatch(result.stdout, /Run the team kickoff/);
    assert.deepEqual(tree(ws), before);
  }
});

test('a workspace above the current folder is used only when the same account owns it', async () => {
  const dir = fs.realpathSync(tmp());
  const root = path.join(dir, 'workspace');
  const config = configFile(dir, { outputDir: root, team: 'none' });
  assert.equal((await run(['--config', config])).code, 0);
  const cwd = path.join(root, 'company');
  const before = tree(root);
  const otherAccount = {
    cwd,
    env: { ...process.env, NO_COLOR: '1', NODE_OPTIONS: '--import=data:text/javascript,process.getuid=()=>424242' },
  };

  const mine = await run(['doctor'], { cwd });
  assert.ok(mine.stdout.startsWith(`  Checking the workspace at "${root}".\n`));

  const doctor = await run(['doctor'], otherAccount);
  assert.doesNotMatch(doctor.stdout + doctor.stderr, /Checking the workspace at/);
  assert.notEqual(doctor.code, 0);

  const addTeam = await run(['add-team', '--team', 'weekly', '--yes'], otherAccount);
  assert.doesNotMatch(addTeam.stdout + addTeam.stderr, /Using the workspace at/);
  assert.notEqual(addTeam.code, 0);
  assert.deepEqual(tree(root), before);

  const named = await run(['doctor', '--output', root], { ...otherAccount, cwd: dir });
  assert.equal(named.code, 0, named.stdout + named.stderr);
});
