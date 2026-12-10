import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { detectKeeping, inspectGitRepository, inspectKeeping, isGitRepository } from '../src/keeping.js';
import { tmp } from './helpers.js';

function dropboxConfig(home) {
  if (process.platform === 'win32') {
    const appData = path.join(home, 'AppData', 'Roaming');
    return { config: path.join(appData, 'Dropbox', 'info.json'), env: { APPDATA: appData } };
  }
  return { config: path.join(home, '.dropbox', 'info.json'), env: {} };
}

test('detects sync providers by whole path segments and documented prefixes', async () => {
  const home = '/Users/example';
  const deps = {
    home, env: {}, platform: 'darwin', realpath: (dir) => dir,
    readFile: () => undefined, stat: () => undefined, lstat: () => undefined,
  };
  const cases = [
    ['DrOpBoX', 'Dropbox'],
    ['Dropbox (Team)', 'Dropbox'],
    ['Dropbox Migration', null],
    ['Dropbox-Migration', null],
    ['Dropbox Alternatives', null],
    ['dropbox-notes', null],
    ['DropboxArchive', null],
    ['Dropbox(other', null],
    ['Dropbox (Team) Backup', null],
    ['Dropbox\n', null],
    ['Library/CloudStorage/Dropbox-Team', 'Dropbox'],
    ['Library/CloudStorage/DropboxTeam', 'Dropbox'],
    ['Library/CloudStorage/Other/Dropbox-Team', 'a sync app'],
    ['Library/Mobile Documents/com~apple~CloudDocs', 'iCloud Drive'],
    ['iCloudDrive', 'iCloud Drive'],
    ['iCloud Drive', 'iCloud Drive'],
    ['Library/Other/Mobile Documents', null],
    ['iCloud Drive Backup', null],
    ['OneDrive', 'OneDrive'],
    ['OneDrive - Team', 'OneDrive'],
    ['OneDrive-Team', null],
    ['OneDrive @ Team', null],
    ['OneDrive Documents', null],
    ['OneDrive\n', null],
    ['onedrive-tips', null],
    ['onedrive-old', null],
    ['Library/CloudStorage/OneDrive-Organization', 'OneDrive'],
    ['Library/CloudStorage/OneDrivePersonal', 'OneDrive'],
    ['Library/CloudStorage/Other/OneDrive-Personal', 'a sync app'],
    ['Library/CloudStorage/GoogleDrive-example', 'Google Drive'],
    ['Library/CloudStorage/GoogleDriveExample', 'Google Drive'],
    ['Google Drive', 'Google Drive'],
    ['Clients/Google Drive', 'Google Drive'],
    ['My Drive', null],
    ['Clients/My Drive', null],
    ['Shared Drives', null],
    ['GoogleDrive', null],
    ['GoogleDrive-example', null],
    ['Library/CloudStorage/Other/GoogleDrive-example', 'a sync app'],
    ['Library/CloudStorage/Box-account', 'Box'],
    ['Library/CloudStorage/BoxAccount', 'Box'],
    ['bOx', null],
    ['bOx SyNc', 'Box'],
    ['Box Sync Backup', null],
    ['Clients/Box Sync', null],
    ['Box-account', null],
    ['Boxed', null],
    ['Library/CloudStorage/Other/Box-account', 'a sync app'],
    ['Library/CloudStorage/Other', 'a sync app'],
    ['Library/CloudStorageish/Other', null],
  ];
  for (const [dir, sync] of cases) {
    assert.deepEqual(await detectKeeping(path.posix.join(home, dir, 'workspace'), deps),
      { sync, git: false, gitInside: false }, dir);
  }
  for (const dir of [home + '/Library/CloudStorage', '/Users/elsewhere/Library/CloudStorage/Other']) {
    assert.deepEqual(await detectKeeping(dir, deps), { sync: null, git: false, gitInside: false });
  }
  for (const [dir, sync] of [
    ['/Volumes/GoogleDrive', 'Google Drive'],
    ['/Volumes/gOoGlEdRiVe/My Drive/workspace', 'Google Drive'],
    ['/Volumes/GoogleDrive Archive/My Drive', null],
    ['/Volumes/Other/GoogleDrive/My Drive', null],
    [home + '/Volumes/GoogleDrive/My Drive', null],
    ['/Users/elsewhere/Box Sync/workspace', null],
  ]) {
    assert.deepEqual(await detectKeeping(dir, deps), { sync, git: false, gitInside: false }, dir);
  }
});

test('uses Dropbox personal and business paths from a BOM-prefixed info.json', async () => {
  const home = tmp();
  const personal = path.join(home, 'Personal Files');
  const business = path.join(home, 'Company Files');
  const { config, env } = dropboxConfig(home);
  fs.mkdirSync(path.dirname(config), { recursive: true });
  fs.writeFileSync(config, '\uFEFF' + JSON.stringify({
    personal: { path: personal },
    business: { path: business },
    other: { path: path.join(home, 'Other') },
  }));
  for (const dir of [personal, path.join(business, 'workspace')]) {
    assert.deepEqual(await detectKeeping(dir, { home, env }), { sync: 'Dropbox', git: false, gitInside: false });
  }
  for (const dir of [personal + ' Backup', path.join(home, 'Other')]) {
    assert.deepEqual(await detectKeeping(dir, { home, env }), { sync: null, git: false, gitInside: false });
  }
});

test('ignores Dropbox configuration paths that resolve to home, filesystem roots, or mount roots', async () => {
  const home = '/Users/example';
  const realpath = (dir) => dir === home + '/shortcut' ? home : dir;
  for (const [platform, folder, dir] of [
    ['darwin', '/', '/workspace'],
    ['darwin', home + '/shortcut', home + '/workspace'],
    ['darwin', '/Volumes/Work', '/Volumes/Work/workspace'],
    ['linux', '/mnt/disk', '/mnt/disk/workspace'],
    ['win32', 'D:\\', 'D:\\workspace'],
    ['win32', '\\\\host\\share\\', '\\\\host\\share\\workspace'],
    ['win32', 'c:\\users\\EXAMPLE', 'C:\\Users\\example\\workspace'],
  ]) {
    const windows = platform === 'win32';
    const deps = {
      home: windows ? 'C:\\Users\\example' : home,
      env: windows ? { APPDATA: 'C:\\Users\\example\\AppData\\Roaming' } : {},
      platform, realpath, lstat: () => undefined,
      stat: (file) => file.endsWith('.git') ? undefined : { dev: file === '/mnt' ? 1 : 2 },
      readFile: () => JSON.stringify({ personal: { path: folder } }),
    };
    assert.deepEqual(await detectKeeping(dir, deps), { sync: null, git: false, gitInside: false }, dir);
  }
});

test('ignores OneDrive environment values that name home or a filesystem or volume root', async () => {
  const home = '/Users/example';
  const realpath = (dir) => dir === home + '/shortcut' ? home : dir;
  const deps = { home, platform: 'darwin', realpath };
  const env = { OneDrive: '/', OneDriveConsumer: home + '/shortcut', OneDriveCommercial: '/Volumes/Work' };
  for (const dir of [home + '/workspace', '/Volumes/Work/workspace', '/workspace']) {
    assert.deepEqual(await detectKeeping(dir, { ...deps, env }), { sync: null, git: false, gitInside: false }, dir);
  }

  const windowsDeps = { platform: 'win32', home: 'C:\\Users\\example', realpath: (dir) => dir };
  const windowsEnv = {
    OneDrive: 'D:\\', OneDriveConsumer: '\\\\host\\share\\', OneDriveCommercial: 'c:\\users\\EXAMPLE',
  };
  for (const dir of ['D:\\workspace', '\\\\host\\share\\workspace', 'C:\\Users\\example\\workspace']) {
    assert.deepEqual(await detectKeeping(dir, { ...windowsDeps, env: windowsEnv }), { sync: null, git: false, gitInside: false }, dir);
  }

  const devices = new Map([['/mnt', 1], ['/mnt/disk', 2], ['/mnt/disk/company', 2]]);
  const linuxDeps = {
    home: '/home/example', platform: 'linux', realpath: (dir) => dir,
    stat: (dir) => devices.has(dir) ? { dev: devices.get(dir) } : undefined,
  };
  const dir = '/mnt/disk/company/planned';
  for (const [folder, sync] of [['/mnt/disk', null], ['/mnt/disk/company', 'OneDrive']]) {
    assert.deepEqual(await detectKeeping(dir, { ...linuxDeps, env: { OneDrive: folder } }), { sync, git: false, gitInside: false });
  }
});

test('recognizes all OneDrive environment roots with case-insensitive containment', async () => {
  const home = tmp();
  const env = {
    OneDrive: path.join(home, 'First Share'),
    OneDriveConsumer: path.join(home, 'Second Share'),
    OneDriveCommercial: path.join(home, 'Third Share'),
  };
  for (const folder of Object.values(env)) {
    const dir = path.join(home, path.basename(folder).toUpperCase(), 'workspace');
    assert.deepEqual(await detectKeeping(dir, { home, env }), { sync: 'OneDrive', git: false, gitInside: false });
    assert.deepEqual(await detectKeeping(folder + ' Backup', { home, env }), { sync: null, git: false, gitInside: false });
  }
});

test('uses Dropbox Windows config paths, Windows drives, and UNC share boundaries', async () => {
  const home = 'C:\\Users\\example';
  const env = {
    APPDATA: home + '\\AppData\\Roaming',
    LOCALAPPDATA: home + '\\AppData\\Local',
    OneDriveCommercial: '\\\\host\\share\\Company Files',
  };
  const configPaths = [
    env.APPDATA + '\\Dropbox\\info.json',
    env.LOCALAPPDATA + '\\Dropbox\\info.json',
  ];
  const roots = ['D:\\Files', '\\\\host\\archive\\Files'];
  const readFile = async (file, encoding) => {
    assert.equal(encoding, 'utf8');
    const index = configPaths.indexOf(file);
    assert.notEqual(index, -1);
    return JSON.stringify({ business: { path: roots[index] } });
  };
  const deps = { home, env, platform: 'win32', readFile, realpath: () => undefined };
  const cases = [
    ['d:/files/Workspace', 'Dropbox'],
    ['\\\\HOST\\ARCHIVE\\files\\Workspace', 'Dropbox'],
    ['\\\\HOST\\SHARE\\company files\\Workspace', 'OneDrive'],
    ['\\\\HOST\\SHARE-two\\company files\\Workspace', null],
    ['\\\\HOST\\SHARE\\company files-other\\Workspace', null],
    ['\\\\HOST\\Dropbox\\Workspace', 'Dropbox'],
    ['\\\\Dropbox\\Other\\Workspace', null],
    ['G:\\My Drive\\Workspace', 'Google Drive'],
    ['G:\\Shared Drives\\Workspace', 'Google Drive'],
    ['G:\\Clients\\My Drive\\Workspace', null],
    ['G:\\Clients\\Shared Drives\\Workspace', null],
    ['\\\\host\\My Drive\\Workspace', null],
    ['\\\\host\\share\\My Drive\\Workspace', null],
    [home + '\\Box\\Workspace', 'Box'],
    [home + '\\BOX SYNC\\Workspace', 'Box'],
    [home + '\\Clients\\Box Sync\\Workspace', null],
    ['C:\\Users\\other\\Box Sync\\Workspace', null],
    [home + '\\Boxed\\Workspace', null],
    ['C:\\Users\\other\\Box\\Workspace', null],
    ['F:\\Files\\Workspace', null],
  ];
  for (const [dir, sync] of cases) {
    assert.deepEqual(await detectKeeping(dir, deps), { sync, git: false, gitInside: false }, dir);
  }
});

test('uses the specified provider order when more than one matches', async () => {
  const home = tmp();
  const generic = path.join(home, 'Library', 'CloudStorage', 'Other');
  fs.mkdirSync(path.join(generic, '.stfolder'), { recursive: true });
  const cases = [
    [generic, 'Syncthing'],
    [path.join(generic, 'Library', 'CloudStorage', 'Box-account'), 'Box'],
    [path.join(generic, 'Library', 'CloudStorage', 'Box-account', 'Google Drive'), 'Google Drive'],
    [path.join(generic, 'Google Drive', 'OneDrive'), 'OneDrive'],
    [path.join(generic, 'OneDrive', 'iCloud Drive'), 'iCloud Drive'],
    [path.join(generic, 'iCloud Drive', 'Dropbox'), 'Dropbox'],
  ];
  for (const [dir, sync] of cases) {
    assert.deepEqual(await detectKeeping(dir, { home, env: {} }), { sync, git: false, gitInside: false });
  }
  const custom = path.join(generic, 'iCloud Drive');
  const readFile = () => JSON.stringify({ personal: { path: custom } });
  assert.deepEqual(await detectKeeping(custom, { home, env: dropboxConfig(home).env, readFile }), { sync: 'Dropbox', git: false, gitInside: false });
});

test('looks for marker entries only in the target or its ancestors', async () => {
  const home = tmp();
  const dir = path.join(home, 'work');
  fs.mkdirSync(path.join(dir, '.git'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  fs.writeFileSync(path.join(dir, '.stfolder'), '');
  for (const root of [dir, path.join(dir, 'missing', 'workspace')]) {
    assert.deepEqual(await detectKeeping(root, { home, env: {} }), { sync: 'Syncthing', git: true, gitInside: true });
  }
  assert.deepEqual(await detectKeeping(home, { home, env: {} }), { sync: null, git: false, gitInside: false });
  fs.writeFileSync(path.join(home, '.git'), 'gitdir: ../elsewhere');
  assert.deepEqual(await detectKeeping(home, { home, env: {} }), { sync: null, git: false, gitInside: false });
  assert.deepEqual(await detectKeeping(path.join(home, 'unrelated'), { home, env: {} }), { sync: null, git: false, gitInside: false });
});

test('validates Git metadata in directories and worktree pointers', async () => {
  const home = tmp();
  const root = path.join(home, 'workspace');
  const marker = path.join(root, '.git');
  const detect = () => detectKeeping(root, { home, env: {} });
  fs.mkdirSync(path.join(marker, 'HEAD'), { recursive: true });
  assert.equal(await isGitRepository(marker), false);
  assert.equal((await detect()).git, false);
  fs.rmdirSync(path.join(marker, 'HEAD'));
  assert.equal(await isGitRepository(marker), false);
  assert.equal((await detect()).git, false);
  fs.writeFileSync(path.join(marker, 'HEAD'), 'ref: refs/heads/main\n');
  assert.equal(await isGitRepository(marker), true);
  assert.equal((await detect()).git, true);

  fs.rmSync(marker, { recursive: true });
  for (const contents of ['', 'not a Git pointer', ' gitdir: elsewhere', '#\ngitdir: elsewhere']) {
    fs.writeFileSync(marker, contents);
    assert.equal(await isGitRepository(marker), false, contents);
    assert.equal((await detect()).git, false, contents);
  }
  fs.writeFileSync(marker, 'gitdir: elsewhere\n' + ' '.repeat(64 * 1024));
  assert.equal(await isGitRepository(marker), true);
  assert.deepEqual(await detect(), { sync: null, git: true, gitInside: true });
});

test('reports Git pointer target containment relative to its marker and the workspace boundary', async () => {
  const home = tmp();
  const workspace = path.join(home, 'workspace');
  const nested = path.join(workspace, 'projects', 'repository');
  const rootMarker = path.join(workspace, '.git');
  const nestedMarker = path.join(nested, '.git');
  const inside = path.join(workspace, 'Git History');
  const outside = workspace + '-external';
  for (const dir of [inside, outside, nested]) fs.mkdirSync(dir, { recursive: true });
  const shortcut = path.join(workspace, 'history-shortcut');
  fs.symlinkSync(outside, shortcut, 'junction');

  for (const [target, gitInside] of [[inside, true], [outside, false], [shortcut, false]]) {
    for (const absolute of [true, false]) {
      for (const marker of [rootMarker, nestedMarker]) {
        fs.writeFileSync(marker, `gitdir: ${absolute ? target : path.relative(path.dirname(marker), target)}\r\n`);
        assert.deepEqual(await inspectGitRepository(marker, workspace), { git: true, gitInside }, marker);
      }
      assert.deepEqual(await detectKeeping(workspace, { home, env: {} }), { sync: null, git: true, gitInside });
      assert.equal((await detectKeeping(nested, { home, env: {} })).gitInside, false);
    }
  }
});

test('uses the detected sync root for Git worktree pointers', async () => {
  const home = await fs.promises.realpath(tmp());
  const syncRoot = path.join(home, 'Dropbox');
  const workspace = path.join(syncRoot, 'wt');
  const marker = path.join(workspace, '.git');
  const inside = path.join(syncRoot, 'main', '.git', 'worktrees', 'x');
  const outside = path.join(syncRoot + '-external', 'main', '.git', 'worktrees', 'x');
  for (const dir of [workspace, inside, outside]) fs.mkdirSync(dir, { recursive: true });
  const shortcut = path.join(syncRoot, 'external-shortcut');
  fs.symlinkSync(outside, shortcut, 'junction');

  for (const [target, gitInside] of [[inside, true], [outside, false], [shortcut, false]]) {
    for (const pointer of [target, path.relative(workspace, target)]) {
      fs.writeFileSync(marker, `gitdir: ${pointer}\n`);
      const keeping = { sync: 'Dropbox', git: true, gitInside };
      assert.deepEqual(await inspectKeeping(workspace, { home, env: {} }), { keeping, syncRoot }, pointer);
      assert.deepEqual(await detectKeeping(workspace, { home, env: {} }), keeping, pointer);
      assert.deepEqual(await inspectGitRepository(marker, workspace, { syncRoot }), { git: true, gitInside }, pointer);
      assert.deepEqual(await inspectGitRepository(marker, workspace), { git: true, gitInside: false }, pointer);
    }
  }
});

test('stops the Git walk before home and home ancestors, and at filesystem or volume roots', async () => {
  const cases = [
    ['/Users/example/workspace', '/Users/example', 'darwin', '/Users/example/workspace/.git'],
    ['/Users/example', '/Users/example', 'darwin'],
    ['/Users/sibling/workspace', '/Users/example', 'darwin',
      '/Users/sibling/workspace/.git', '/Users/sibling/.git'],
    ['/Volumes/Work/workspace', '/Users/example', 'darwin', '/Volumes/Work/workspace/.git', '/Volumes/Work/.git'],
    ['/workspace', '/home/example', 'linux', '/workspace/.git'],
    ['D:\\workspace', 'C:\\Users\\example', 'win32', 'D:\\workspace\\.git', 'D:\\.git'],
    ['C:\\Users\\sibling\\workspace', 'C:\\Users\\example', 'win32',
      'C:\\Users\\sibling\\workspace\\.git', 'C:\\Users\\sibling\\.git'],
    ['\\\\host\\share\\workspace', 'C:\\Users\\example', 'win32', '\\\\host\\share\\workspace\\.git', '\\\\host\\share\\.git'],
  ];
  for (const [root, home, platform, ...expected] of cases) {
    const calls = [];
    const stat = (file) => {
      if (file.endsWith('.git')) calls.push(file);
    };
    const seen = await detectKeeping(root, { home, platform, env: {}, realpath: (dir) => dir, stat });
    assert.equal(seen.git, false, root);
    assert.deepEqual(calls, expected, root);
  }
});

test('detects Git at and below a Unix mount point without crossing the mount root', async () => {
  const devices = new Map([
    ['/mnt', 1],
    ['/mnt/disk', 2],
    ['/mnt/disk/project', 2],
    ['/mnt/disk/empty', 2],
    ['/home/example', 1],
  ]);
  const markers = new Set(['/mnt/.git', '/mnt/disk/.git', '/mnt/disk/project/.git']);
  const checked = [];
  const deps = {
    home: '/home/example', platform: 'linux', env: {}, readFile: () => undefined, lstat: () => undefined,
    realpath: (dir) => {
      if (devices.has(dir)) return dir;
      throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    },
    stat: (file) => {
      if (devices.has(file)) return { dev: devices.get(file) };
      if (file.endsWith('.git')) {
        checked.push(file);
        if (markers.has(file)) return { isDirectory: () => true };
      }
      if (markers.has(path.posix.dirname(file))) return { isFile: () => true };
      return undefined;
    },
  };
  for (const [root, git, expected] of [
    ['/mnt/disk', true, ['/mnt/disk/.git']],
    ['/mnt/disk/empty/planned', true, ['/mnt/disk/empty/planned/.git', '/mnt/disk/empty/.git', '/mnt/disk/.git']],
    ['/mnt/disk/project/planned', true, ['/mnt/disk/project/planned/.git', '/mnt/disk/project/.git']],
  ]) {
    checked.length = 0;
    assert.deepEqual(await detectKeeping(root, deps), { sync: null, git, gitInside: git }, root);
    assert.deepEqual(checked, expected, root);
  }
  markers.delete('/mnt/disk/.git');
  checked.length = 0;
  assert.deepEqual(await detectKeeping('/mnt/disk/empty', deps), { sync: null, git: false, gitInside: false });
  assert.deepEqual(checked, ['/mnt/disk/empty/.git', '/mnt/disk/.git']);
});

test('Git detection stops at the sync root found by each detection method', async () => {
  const home = tmp();
  const parent = path.join(home, 'projects');
  const { config, env } = dropboxConfig(home);
  fs.mkdirSync(path.dirname(config), { recursive: true });
  const dropboxConfigRoot = path.join(parent, 'Custom Dropbox Files');
  fs.writeFileSync(config, JSON.stringify({ personal: { path: dropboxConfigRoot } }));
  const oneDriveConfigRoot = path.join(parent, 'Team Files');
  env.OneDrive = oneDriveConfigRoot;
  const syncthingRoot = path.join(parent, 'Synced Files');
  fs.mkdirSync(syncthingRoot, { recursive: true });
  fs.writeFileSync(path.join(syncthingRoot, '.stfolder'), '');
  const cases = [
    [path.join(parent, 'Dropbox'), 'Dropbox'],
    [dropboxConfigRoot, 'Dropbox'],
    [path.join(parent, 'Library', 'Mobile Documents'), 'iCloud Drive'],
    [path.join(parent, 'OneDrive'), 'OneDrive'],
    [oneDriveConfigRoot, 'OneDrive'],
    [path.join(parent, 'Library', 'CloudStorage', 'GoogleDrive-example'), 'Google Drive'],
    [path.join(parent, 'Library', 'CloudStorage', 'Box-example'), 'Box'],
    [syncthingRoot, 'Syncthing'],
    [path.join(home, 'Library', 'CloudStorage', 'OtherProvider'), 'a sync app'],
  ];
  for (const [root, sync] of cases) {
    const ancestorGit = path.join(path.dirname(root), '.git');
    fs.mkdirSync(ancestorGit, { recursive: true });
    fs.writeFileSync(path.join(ancestorGit, 'HEAD'), 'ref: refs/heads/main\n');
    const workspace = path.join(root, 'workspace');
    assert.deepEqual(await detectKeeping(workspace, { home, env }), { sync, git: false, gitInside: false }, root);

    const gitDir = path.join(root, '.git');
    fs.mkdirSync(gitDir, { recursive: true });
    fs.writeFileSync(path.join(gitDir, 'HEAD'), 'ref: refs/heads/main\n');
    assert.deepEqual(await detectKeeping(workspace, { home, env }), { sync, git: true, gitInside: true }, root);
  }
});

test('the first matching provider folder supplies the boundary when a path matches the same provider twice', async () => {
  const home = '/Users/example';
  const syncRoot = home + '/Library/CloudStorage/Dropbox-Team';
  const reads = [];
  const deps = {
    home, platform: 'darwin', env: {}, realpath: (dir) => dir,
    readFile: (file) => reads.push(file),
    stat: (file) => {
      if (file === syncRoot + '/.git') return { isDirectory: () => true };
      if (file === syncRoot + '/.git/HEAD') return { isFile: () => true };
    },
  };
  assert.deepEqual(await detectKeeping(syncRoot + '/Dropbox/workspace', deps),
    { sync: 'Dropbox', git: true, gitInside: true });
  assert.deepEqual(reads, []);
});

test('resolves symlinks on the existing part of the workspace path', async () => {
  const home = tmp();
  const target = path.join(home, 'Dropbox', 'folder');
  fs.mkdirSync(target, { recursive: true });
  const alias = path.join(home, 'alias');
  fs.symlinkSync(target, alias, 'junction');
  for (const [pointer, gitInside] of [['../elsewhere', true], ['../../elsewhere', false]]) {
    fs.writeFileSync(path.join(target, '.git'), `gitdir: ${pointer}`);
    for (const dir of [alias, path.join(alias, 'not-created', 'workspace')]) {
      assert.deepEqual(await detectKeeping(dir, { home, env: {} }), { sync: 'Dropbox', git: true, gitInside });
    }
  }
});

test('tolerates unreadable paths and malformed Dropbox config', async () => {
  const home = tmp();
  const unavailable = async () => {
    throw Object.assign(new Error('unavailable'), { code: 'EACCES' });
  };
  const deps = { home, env: {}, readFile: unavailable, stat: unavailable, lstat: unavailable };
  assert.deepEqual(await detectKeeping(path.join(home, 'plain'), deps), { sync: null, git: false, gitInside: false });
  assert.deepEqual(await detectKeeping(path.join(home, 'Google Drive'), deps), { sync: 'Google Drive', git: false, gitInside: false });
  assert.deepEqual(await detectKeeping(path.join(home, 'plain'), { ...deps, readFile: () => '{' }),
    { sync: null, git: false, gitInside: false });
});

test('skips nonregular and oversized local Dropbox config files', async () => {
  const home = tmp();
  const { config, env } = dropboxConfig(home);
  const target = path.join(home, 'custom sync folder');
  fs.mkdirSync(config, { recursive: true });
  assert.deepEqual(await detectKeeping(target, { home, env }), { sync: null, git: false, gitInside: false });

  fs.rmdirSync(config);
  fs.writeFileSync(config, JSON.stringify({ personal: { path: target } }) + ' '.repeat(64 * 1024));
  assert.deepEqual(await detectKeeping(target, { home, env }), { sync: null, git: false, gitInside: false });
});

test('handles invalid workspace paths and malformed environment values', async () => {
  for (const root of [undefined, null, {}, 1, '', 'a\0b']) {
    assert.deepEqual(await detectKeeping(root), { sync: null, git: false, gitInside: false });
  }
  const unreadable = { get home() { throw new Error('unavailable'); } };
  assert.deepEqual(await detectKeeping(tmp(), unreadable), { sync: null, git: false, gitInside: false });
  assert.deepEqual(await detectKeeping('C:\\sample', {
    platform: 'win32',
    home: {},
    env: { APPDATA: 1, LOCALAPPDATA: false, OneDrive: {} },
  }), { sync: null, git: false, gitInside: false });
});

test('returns no matches when realpath cannot determine the target', async () => {
  const home = tmp();
  const root = path.join(home, 'Dropbox', 'unreadable');
  const calls = [];
  const realpath = (dir) => {
    calls.push(dir);
    throw Object.assign(new Error('unavailable'), { code: 'EACCES' });
  };
  assert.deepEqual(await detectKeeping(root, { home, env: {}, realpath }), { sync: null, git: false, gitInside: false });
  assert.deepEqual(calls, [root]);
});
