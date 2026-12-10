import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeConfig } from '../src/config.js';

export const BIN = fileURLToPath(new URL('../bin/ownerfold.js', import.meta.url));
export const REPO = fileURLToPath(new URL('..', import.meta.url));

const temporaryDirectories = new Set();
process.on('exit', () => {
  for (const dir of temporaryDirectories) fs.rmSync(dir, { recursive: true, force: true });
});

export function tmp(prefix = 'ownerfold-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  temporaryDirectories.add(dir);
  return dir;
}

/** Run the real command as a subprocess. stdin is not a terminal here. */
export function run(args, opts = {}) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [BIN, ...args],
      { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' }, ...opts },
      (err, stdout, stderr) => resolve({ code: err ? (err.code ?? 1) : 0, stdout, stderr })
    );
  });
}

export function sampleConfig(overrides = {}) {
  return normalizeConfig({
    owner: 'Dana',
    company: { name: 'Acme Robotics', description: 'We build warehouse robots.', date: '2026-02-10' },
    departments: ['marketing', 'sales', 'operations', 'finance'],
    products: [{ name: 'PickBot 3000', description: 'Picking robot.' }],
    ...overrides,
  });
}

/** Every file under `dir`, as forward-slash paths relative to it. */
export function walk(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out.sort();
}

export const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');
export const exists = (root, rel) => fs.existsSync(path.join(root, rel));

export function tree(dir) {
  const entries = new Map();
  function visit(rel) {
    const full = path.join(dir, rel);
    const stat = fs.lstatSync(full);
    const item = { mode: stat.mode };
    entries.set(rel, item);
    if (stat.isSymbolicLink()) item.target = fs.readlinkSync(full);
    else if (stat.isFile()) item.sha256 = createHash('sha256').update(fs.readFileSync(full)).digest('hex');
    else if (stat.isDirectory()) {
      for (const name of fs.readdirSync(full)) visit(path.posix.join(rel, name));
    }
  }
  visit('.');
  return Object.fromEntries(entries);
}
