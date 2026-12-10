import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

async function tryRead(read, ...args) {
  try {
    return await read(...args);
  } catch {
    return undefined;
  }
}

function* ancestors(dir, paths) {
  while (true) {
    yield dir;
    const parent = paths.dirname(dir);
    if (parent === dir) return;
    dir = parent;
  }
}

async function resolveExisting(dir, paths, realpath) {
  const absolute = paths.resolve(dir);
  const missing = [];
  for (const ancestor of ancestors(absolute, paths)) {
    try {
      const real = await realpath(ancestor);
      return typeof real === 'string' ? paths.join(real, ...missing.reverse()) : absolute;
    } catch (error) {
      if (error?.code !== 'ENOENT' && error?.code !== 'ENOTDIR') return undefined;
    }
    missing.push(paths.basename(ancestor));
  }
  return absolute;
}

function isWithin(dir, base, paths, includeBase = true) {
  const relative = paths.relative(base, dir);
  if (!relative) return includeBase;
  return relative !== '..' && !relative.startsWith(`..${paths.sep}`) && !paths.isAbsolute(relative);
}

function isWithinSyncRoot(dir, root, paths, includeRoot = true) {
  return isWithin(dir.toLowerCase(), root.toLowerCase(), paths, includeRoot);
}

function resolveAbsolute(dir, paths, realpath) {
  if (typeof dir !== 'string' || !paths.isAbsolute(dir)) return undefined;
  return resolveExisting(dir, paths, realpath);
}

async function isVolumeRoot(dir, paths, platform, stat) {
  if (dir === paths.parse(dir).root || (platform === 'darwin' && /^\/Volumes\/[^/]+$/.test(dir))) return true;
  if (platform === 'win32') return false;

  const entry = await tryRead(stat, dir);
  if (entry?.dev == null) return false;
  const parent = await tryRead(stat, paths.dirname(dir));
  return parent?.dev != null && entry.dev !== parent.dev;
}

async function readDropboxFolders(files, readFile) {
  const folders = [];
  for (const file of files) {
    const contents = await tryRead(readFile, file, 'utf8');
    if (contents === undefined) continue;
    try {
      const accounts = JSON.parse(contents.replace(/^\uFEFF/, ''));
      folders.push(accounts?.personal?.path, accounts?.business?.path);
    } catch {
      // A stale or malformed config does not preclude other detection methods.
    }
  }
  return folders;
}

const FILE_LIMIT = 64 * 1024;

async function readLocalFile(file, encoding, prefixLength) {
  const handle = await fs.open(file, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const entry = await handle.stat();
    if (!entry.isFile() || (!prefixLength && entry.size > FILE_LIMIT)) return undefined;

    const contents = Buffer.alloc(prefixLength ?? FILE_LIMIT + 1);
    let offset = 0;
    while (offset < contents.length) {
      const { bytesRead } = await handle.read(contents, offset, contents.length - offset, offset);
      if (bytesRead === 0) return contents.toString(encoding, 0, offset);
      offset += bytesRead;
    }
    return prefixLength ? contents.toString(encoding) : undefined;
  } finally {
    await handle.close();
  }
}

function pathSegments(dir, paths) {
  const root = paths.parse(dir).root;
  const segments = dir.slice(root.length).toLowerCase().split(paths.sep).filter(Boolean);
  if (paths === path.win32 && root.startsWith('\\\\')) {
    const share = root.split(paths.sep).filter(Boolean).at(-1);
    segments.unshift(share.toLowerCase());
  }
  return segments;
}

async function detectSync(dir, { home, env, paths, platform, readFile, realpath, stat, lstat }) {
  const segments = pathSegments(dir, paths);
  const lineage = [...ancestors(dir, paths)].reverse();
  // On Windows, a UNC share is both a named segment and the filesystem root.
  const rootAt = (index) => lineage[lineage.length - segments.length + index];
  const match = (provider, predicate) => {
    const index = segments.findIndex(predicate);
    return index < 0 ? undefined : { provider, root: rootAt(index) };
  };
  const cloudFolder = (prefix, name, index) =>
    name.startsWith(prefix) && segments[index - 2] === 'library' && segments[index - 1] === 'cloudstorage';
  const configuredMatch = async (provider, folder) => {
    const root = await resolveAbsolute(folder, paths, realpath);
    if (!root || !isWithinSyncRoot(dir, root, paths)) return undefined;
    if (home && root.toLowerCase() === home.toLowerCase()) return undefined;
    if (await isVolumeRoot(root, paths, platform, stat)) return undefined;
    return { provider, root };
  };

  let sync = match('Dropbox', (name, index) => name === 'dropbox'
    || (name.startsWith('dropbox (') && name.endsWith(')')) || cloudFolder('dropbox', name, index));
  if (sync) return sync;
  const dropboxFiles = [];
  if (paths === path.win32) {
    for (const appData of [env.APPDATA, env.LOCALAPPDATA]) {
      if (typeof appData === 'string' && paths.isAbsolute(appData)) {
        dropboxFiles.push(paths.join(appData, 'Dropbox', 'info.json'));
      }
    }
  } else if (home) {
    dropboxFiles.push(paths.join(home, '.dropbox', 'info.json'));
  }
  for (const folder of await readDropboxFolders(dropboxFiles, readFile)) {
    sync = await configuredMatch('Dropbox', folder);
    if (sync) return sync;
  }

  sync = match('iCloud Drive', (name, index) =>
    name === 'iclouddrive' || name === 'icloud drive'
    || (name === 'mobile documents' && segments[index - 1] === 'library'));
  if (sync) return sync;

  sync = match('OneDrive', (name, index) => name === 'onedrive' || /^onedrive - .+/s.test(name)
    || cloudFolder('onedrive', name, index));
  if (sync) return sync;
  for (const folder of [env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial]) {
    sync = await configuredMatch('OneDrive', folder);
    if (sync) return sync;
  }

  const windowsDrive = platform === 'win32' && /^[a-z]:\\$/i.test(paths.parse(dir).root);
  sync = match('Google Drive', (name, index) => name === 'google drive' || cloudFolder('googledrive', name, index)
    || (platform === 'darwin' && index === 1 && segments[0] === 'volumes' && name === 'googledrive')
    || (windowsDrive && index === 0 && ['my drive', 'shared drives'].includes(name)));
  if (sync) return sync;

  sync = match('Box', (name, index) => cloudFolder('box', name, index));
  if (sync) return sync;
  if (home) {
    const legacyBox = paths.join(home, 'Box Sync');
    if (isWithinSyncRoot(dir, legacyBox, paths)) return { provider: 'Box', root: legacyBox };
    if (platform === 'win32') {
      const root = await resolveAbsolute(paths.join(home, 'Box'), paths, realpath);
      if (root && isWithinSyncRoot(dir, root, paths)) return { provider: 'Box', root };
    }
  }

  for (const root of ancestors(dir, paths)) {
    if (await tryRead(lstat, paths.join(root, '.stfolder'))) return { provider: 'Syncthing', root };
  }
  if (home) {
    const cloudStorage = await resolveAbsolute(paths.join(home, 'Library', 'CloudStorage'), paths, realpath);
    if (cloudStorage && isWithinSyncRoot(dir, cloudStorage, paths, false)) {
      const relative = paths.relative(cloudStorage.toLowerCase(), dir.toLowerCase());
      const index = segments.length - relative.split(paths.sep).length;
      return { provider: 'a sync app', root: rootAt(index) };
    }
  }
  return null;
}

const noGit = Object.freeze({ git: false, gitInside: false });
const gitOutside = Object.freeze({ git: true, gitInside: false });

/** Check a .git marker and whether a pointer target is in the sync root or workspace. */
export async function inspectGitRepository(gitPath, workspaceRoot, {
  stat = fs.stat, readFile = readLocalFile, realpath = fs.realpath, paths = path, syncRoot,
} = {}) {
  const entry = await tryRead(stat, gitPath);
  if (entry?.isDirectory()) {
    const head = await tryRead(stat, paths.join(gitPath, 'HEAD'));
    const git = head?.isFile() ?? false;
    return { git, gitInside: git };
  }
  if (!entry?.isFile()) return noGit;
  const boundaryRoot = syncRoot ?? workspaceRoot;
  const prefix = 'gitdir:';
  const contents = await tryRead(readFile, gitPath, 'utf8', boundaryRoot ? FILE_LIMIT + 1 : prefix.length);
  if (typeof contents !== 'string' || !contents.startsWith(prefix)) return noGit;

  const targetLine = contents.split(/[\r\n]/, 1)[0];
  const targetPath = targetLine.slice(prefix.length).replace(/^[ \t]/, '');
  if (!boundaryRoot || !targetPath || Buffer.byteLength(targetLine) > FILE_LIMIT || targetPath.includes('\0')) {
    return gitOutside;
  }

  const target = await resolveExisting(paths.resolve(paths.dirname(gitPath), targetPath), paths, realpath);
  const boundary = await resolveExisting(boundaryRoot, paths, realpath);
  return target && boundary && isWithin(target, boundary, paths) ? { git: true, gitInside: true } : gitOutside;
}

export async function isGitRepository(gitPath, deps) {
  return (await inspectGitRepository(gitPath, undefined, deps)).git;
}

async function detectGit(dir, { home, paths, platform, stat, readFile, realpath }, syncRoot) {
  const normalized = (value) => platform === 'win32' ? value.toLowerCase() : value;
  const homeAncestors = home ? new Set([...ancestors(home, paths)].map(normalized)) : new Set();
  for (const ancestor of ancestors(dir, paths)) {
    if (homeAncestors.has(normalized(ancestor))) break;
    const repo = await inspectGitRepository(paths.join(ancestor, '.git'), dir, { stat, readFile, realpath, paths, syncRoot });
    if (repo.git) return repo;
    if (ancestor.toLowerCase() === syncRoot?.toLowerCase() || await isVolumeRoot(ancestor, paths, platform, stat)) break;
  }
  return noGit;
}

/** Inspect local storage evidence and retain the sync boundary for further Git checks. */
export async function inspectKeeping(root, deps = {}) {
  const noKeeping = { keeping: { sync: null, ...noGit }, syncRoot: undefined };
  if (typeof root !== 'string' || root.length === 0 || root.includes('\0')) return noKeeping;

  try {
    const {
      home = os.homedir(),
      env = process.env,
      platform = process.platform,
      readFile = readLocalFile,
      realpath = fs.realpath,
      stat = fs.stat,
      lstat = fs.lstat,
    } = deps ?? {};
    const paths = platform === 'win32' ? path.win32 : path.posix;
    const dir = await resolveExisting(root, paths, realpath);
    if (!dir) return noKeeping;
    const absoluteHome = typeof home === 'string' && paths.isAbsolute(home) ? paths.resolve(home) : undefined;
    const resolvedHome = await resolveAbsolute(absoluteHome, paths, realpath) ?? absoluteHome;
    const options = { home: resolvedHome, env: env ?? {}, paths, platform, readFile, realpath, stat, lstat };
    const sync = await detectSync(dir, options);
    const syncRoot = sync?.root;
    const keeping = { sync: sync?.provider ?? null, ...await detectGit(dir, options, syncRoot) };
    return { keeping, syncRoot };
  } catch {
    return noKeeping;
  }
}

/** Detect local evidence of storage sync and Git for an existing or planned folder. */
export async function detectKeeping(root, deps) {
  return (await inspectKeeping(root, deps)).keeping;
}
