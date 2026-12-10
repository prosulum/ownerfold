// The checkup: is this workspace still a true map, and is the team still running?
//
// Three kinds of finding:
//   fix   something is broken or missing. The command exits 1 while any remain.
//   look  something needs attention from the owner or their AI. Exit code stays 0.
//   info  worth knowing, nothing to do.
//
// `--fix` puts back missing files and folders without writing AGENTS.md.

import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import { isCalendarDate, today } from './config.js';
import { RUN } from './help.js';
import { inspectKeeping, inspectGitRepository } from './keeping.js';
import {
  assertInside,
  buildPlan,
  decodeWorkspaceText,
  inferConfig,
  scaffold,
  workspaceExists,
} from './scaffold.js';
import { TEAM_STYLES, teamBlockState, teamBlockStyle } from './team.js';
import { filesystemError, quotePath, singleLine } from './ui.js';

const AGENTS_MAX_LINES = 200;
const AGENTS_MAX_BYTES = 24 * 1024;
const BIG_LIST_BYTES = 60 * 1024;
const SCAN_FOLDER_LIMIT = 5000;
const SCAN_FILES_PER_FOLDER = 10000;
const SCAN_ENTRY_LIMIT = 200000;
const NESTED_REPO_LIMIT = 5;

function unfencedLines(text) {
  let fence = '';
  return String(text).split(/\r?\n/).map((line) => {
    if (fence) {
      const closing = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/)?.[1];
      if (closing?.startsWith(fence)) fence = '';
      return '';
    }
    const opening = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
    if (!opening) return line;
    fence = opening;
    return '';
  });
}

export function mapHasKeepingSection(text, { sync, git }) {
  const lines = unfencedLines(text);
  if (sync) return lines.some((line) => /^#{1,6}\s+this folder syncs\b/i.test(line));
  return git && lines.some((line) => /^#{1,6}\s+this folder is in git\b/i.test(line));
}

/** True when the map records the owner's choice to keep git history in the synced folder. */
export function ownerKeepsGit(text) {
  return unfencedLines(text).some((line) => /owner chose to keep the git history/i.test(line));
}

export function gitInsideSyncMessage(sync, mapGivesDirections = false) {
  const location = sync === 'a sync app' ? 'a synced folder' : sync;
  const action = mapGivesDirections
    ? 'Your AI keeps the files here and moves the git history out, as the map tells it to. It asks you first when the history belongs to a bigger project.'
    : 'Tell your AI: "Follow Git and sync together in _system/checkup.md." It keeps the files here and moves the history out, and asks you first when the history belongs to a bigger project.';
  return `This folder is a git repository inside ${location}. ${action}`;
}

function tableCells(line) {
  const text = line.trim();
  const cells = [''];
  let escapes = 0;
  let hasPipe = false;
  let endsWithPipe = false;
  for (const char of text) {
    endsWithPipe = char === '|' && escapes % 2 === 0;
    if (endsWithPipe) {
      hasPipe = true;
      cells.push('');
    } else {
      let cell = cells.at(-1);
      if (char === '|') cell = cell.slice(0, -1);
      cells[cells.length - 1] = cell + char;
    }
    escapes = char === '\\' ? escapes + 1 : 0;
  }
  if (!hasPipe) return null;
  if (text.startsWith('|')) cells.shift();
  if (endsWithPipe) cells.pop();
  return cells.length ? cells.map((cell) => cell.trim()) : null;
}

const divider = (cells) => cells?.every((cell) => /^:?-+:?$/.test(cell));

/** Parse Markdown tables with a header and divider into `{ headers, rows }`. */
export function parseTables(text) {
  const cells = unfencedLines(text).map(tableCells);
  const tables = [];
  for (let i = 0; i < cells.length - 1; i++) {
    const headers = cells[i];
    const separator = cells[i + 1];
    if (!headers || headers.length !== separator?.length || !divider(separator)) continue;
    const rows = [];
    i += 2;
    while (cells[i] && !divider(cells[i]) && !divider(cells[i + 1])) {
      if (cells[i].some(Boolean)) rows.push(cells[i]);
      i++;
    }
    tables.push({ headers, rows });
    i--;
  }
  return tables;
}

function columnIndex(table, header) {
  return table.headers.findIndex((h) => h.toLowerCase().replace(/\s*\(.*\)$/, '') === header);
}

function rowsWith(text, ...headers) {
  return parseTables(text).flatMap((table) => {
    const columns = headers.map((header) => columnIndex(table, header));
    if (columns[0] === -1) return [];
    return table.rows.map((row) => columns.map((index) => row[index]));
  });
}

function dateChecks(add) {
  const problems = new Map();
  const check = (value, file, column, latest) => {
    if (!value) return null;
    const invalid = !isCalendarDate(value);
    if (!invalid && (!latest || value <= latest)) return value;
    const key = JSON.stringify([file, column, invalid]);
    const problem = problems.get(key) || { file, column, invalid, values: [], count: 0 };
    problem.count++;
    if (problem.values.length < 3 && !problem.values.includes(value)) problem.values.push(value);
    problems.set(key, problem);
    return null;
  };
  const report = () => {
    for (const { file, column, invalid, values, count } of problems.values()) {
      const [value] = values;
      if (count === 1 && invalid) {
        add('look', `Invalid ${column} date "${value}" in ${file}. Use YYYY-MM-DD and a real calendar date.`);
      } else if (count === 1) {
        add('look', `The ${column} date ${value} in ${file} is in the future. Check the date.`);
      } else if (invalid) {
        const examples = values.map((sample) => JSON.stringify(sample)).join(', ');
        add('look', `${count} invalid ${column} dates in ${file} (${examples}). Use YYYY-MM-DD and real calendar dates.`);
      } else if (column === 'log entry') {
        add('look', `${count} log entries in ${file} are dated in the future. Check the dates.`);
      } else {
        add('look', `${count} ${column} dates in ${file} are in the future (first: ${value}). Check the dates.`);
      }
    }
  };
  return { check, report };
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export function daysBetween(from, to) {
  return (Date.parse(to) - Date.parse(from)) / 86400000;
}

function mondayOf(date) {
  const monday = new Date(date);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

async function inspectPath(root, rel) {
  const file = path.resolve(root, rel);
  const inside = path.relative(root, file);
  if (inside === '..' || inside.startsWith('..' + path.sep) || path.isAbsolute(inside)) {
    return { kind: 'unsafe' };
  }
  try {
    await assertInside(root, inside.split(path.sep).join('/'));
  } catch (error) {
    const code = error.code || error.cause?.code;
    if (code === 'EACCES' || code === 'EPERM') return { kind: 'inaccessible' };
    return { kind: 'unsafe', reason: error.code ? null : error.message.split('\n', 1)[0] };
  }
  try {
    const stat = await fs.stat(file);
    if (stat.isFile()) return { kind: 'file', stat };
    if (stat.isDirectory()) return { kind: 'folder', stat };
    return { kind: 'other' };
  } catch (error) {
    if (error.code === 'ENOENT') return { kind: 'missing' };
    return { kind: error.code === 'ENOTDIR' ? 'blocked' : 'inaccessible' };
  }
}

function pathIsMarked(paths, rel) {
  for (let current = rel; ; current = path.posix.dirname(current)) {
    if (paths.has(current)) return true;
    if (current === '.' || current === '/') return false;
  }
}

function workspaceReader(root, add) {
  const unreadable = new Set();
  const documents = new Map();
  const isUnreadable = (rel) => pathIsMarked(unreadable, rel);
  const readProblem = (rel, level = 'fix') => {
    if (isUnreadable(rel)) return;
    unreadable.add(rel);
    add(level, `Could not read ${quotePath(rel)}. Check its permissions.`);
  };
  const read = async (rel) => {
    if (isUnreadable(rel)) return null;
    if (documents.has(rel)) return documents.get(rel);
    const { kind } = await inspectPath(root, rel);
    let text = null;
    if (kind === 'inaccessible') readProblem(rel);
    if (kind === 'file') {
      try {
        const file = path.join(root, rel);
        if (rel === 'AGENTS.md') {
          text = decodeWorkspaceText(await fs.readFile(file));
          if (text === null) {
            add('fix', 'AGENTS.md is not plain UTF-8 text. Open it in a text editor, save it as UTF-8, then run this checkup again.');
          }
        } else {
          text = await fs.readFile(file, 'utf8');
        }
      } catch {
        readProblem(rel);
      }
    }
    documents.set(rel, text);
    return text;
  };
  const list = async (rel) => {
    if (isUnreadable(rel)) return null;
    const { kind } = await inspectPath(root, rel);
    if (kind === 'inaccessible') readProblem(rel);
    if (kind !== 'folder') return null;
    try {
      return await fs.readdir(path.join(root, rel), { withFileTypes: true });
    } catch {
      readProblem(rel);
      return null;
    }
  };
  return { read, list, readProblem, isUnreadable };
}

async function entryKind(root, parent, entry) {
  if (entry.isFile()) return 'file';
  if (entry.isDirectory()) return 'folder';
  if (entry.isSymbolicLink()) {
    return (await inspectPath(root, path.posix.join(parent, entry.name))).kind;
  }
  return 'other';
}

const TOP_FOLDERS = ['company/', 'departments/', 'products/', 'projects/', '_system/', 'team/'];
const ROOT_FILES = ['AGENTS.md', 'CONTEXT.md', 'PROJECT-REGISTRY.md'];

/** Paths a routing file sends an AI to. Placeholders like `products/[name]/` are skipped. */
export function routedPaths(text, { relative = false } = {}) {
  const out = new Set();
  for (const m of String(text).matchAll(/`([^`\n]+)`/g)) {
    const token = m[1].trim();
    if (/[[\]<>*{}\s]/.test(token)) continue;
    if (relative) {
      if (/^[\p{L}\p{N}\p{M}_.-]+(\/[\p{L}\p{N}\p{M}_.-]+)*\/?$/u.test(token) &&
          (token.endsWith('.md') || token.endsWith('/'))) out.add(token);
    } else if (TOP_FOLDERS.some((p) => token.startsWith(p)) || ROOT_FILES.includes(token)) {
      out.add(token);
    }
  }
  return [...out];
}

const CONFLICT_MARKERS = [
  / *\([^)]*\bconflicted copy\b[^)]*\)/i,
  / *\((?:case conflict|conflict(?: on [^)]+)?|conflicted(?: [^)]+)?)\)/i,
  / +conflicted copy\b[^.]*/i,
  /(?<=.)\.sync-conflict-[^.]+/i,
];
const BRACKETED_CONFLICT = / *\[conflict\] */ig;
const NUMBERED_COPY = / \([1-9]\)(?=\.|$)/;
const SPACE_NUMBER_COPY = / [2-9]$/;
const COMPUTER_COPY = /-(?:DESKTOP|LAPTOP|PC)-[A-Z0-9]{4,}$/;
const ONEDRIVE_STANDARD_COMPUTER_COPY = new RegExp(COMPUTER_COPY, 'i');
const ONEDRIVE_COMPUTER_COPY = /-(?=[A-Z0-9]+-[A-Z0-9]+(?:-[A-Z0-9]+)*$)/g;
const ONEDRIVE_DEVICE_COPY = /-(?=[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+){0,3}$)/gu;
const DEVICE_WORD = /^(?:mac|imac|pc|laptop|desktop)$|macbook(?:air|pro)?$/i;
const MACBOOK_MODEL = /(?:^|-)macbook-(?:air|pro)$/i;
const VERSION_SUFFIX = /^(?:[A-Z]{1,3}-)*\d+(?:-\d+)*$/;
const ARCHIVE_EXTENSION = /\.tar\.(?:gz|bz2|xz)$/i;
const DATE_LIKE_HEADER = /^\d{1,4}[-/.]\d{1,2}(?:[-/.]\d{1,4})?$/;
const COPY_DATE_SUFFIX = /(?:^|[- ])(?:19|20)\d{2}(?:-\d{1,2}){0,2}$/;

function removeNumberedCopy(name) {
  return name.replace(NUMBERED_COPY, '');
}

function duplicateNames(name, hostSuffixes, sync) {
  const ext = name.match(ARCHIVE_EXTENSION)?.[0] || path.extname(name);
  const stem = path.basename(name, ext);
  const conflicts = [];
  for (const marker of CONFLICT_MARKERS) {
    const original = name.replace(marker, '');
    if (original && original !== name) conflicts.push(original);
  }
  // A bracketed marker can also occur after the extension or between words.
  const unbracketed = name.replace(BRACKETED_CONFLICT, ' ');
  if (unbracketed !== name) {
    conflicts.push(name.replace(BRACKETED_CONFLICT, ''), unbracketed.trim());
  }
  const guesses = [removeNumberedCopy(name)];
  if (ext && !COPY_DATE_SUFFIX.test(stem)) {
    const lowerStem = stem.toLowerCase();
    for (const host of hostSuffixes) {
      if (!lowerStem.endsWith(`-${host}`)) continue;
      const candidates = host.length >= 6 || host.includes('-') ? conflicts : guesses;
      candidates.push(`${stem.slice(0, -(host.length + 1))}${ext}`);
    }
  }
  if (ext) {
    guesses.push(`${stem.replace(SPACE_NUMBER_COPY, '')}${ext}`, `${stem.replace(COMPUTER_COPY, '')}${ext}`);
    if (sync === 'OneDrive' && !/-for-(?:mac|imac|pc|laptop|desktop)$/i.test(stem)) {
      guesses.push(`${stem.replace(ONEDRIVE_STANDARD_COMPUTER_COPY, '')}${ext}`);
      for (const suffix of [...stem.matchAll(ONEDRIVE_COMPUTER_COPY)].reverse()) {
        if (!VERSION_SUFFIX.test(stem.slice(suffix.index + 1))) guesses.push(`${stem.slice(0, suffix.index)}${ext}`);
      }
      for (const suffix of [...stem.matchAll(ONEDRIVE_DEVICE_COPY)].reverse()) {
        const device = stem.slice(suffix.index + 1);
        const finalGroup = device.slice(device.lastIndexOf('-') + 1);
        if (DEVICE_WORD.test(finalGroup) || MACBOOK_MODEL.test(device)) guesses.push(`${stem.slice(0, suffix.index)}${ext}`);
      }
    }
  }
  return { conflicts: [...conflicts, ...conflicts.map(removeNumberedCopy)], guesses };
}

/** Inspect copies and nested repositories in one bounded walk. */
async function scanWorkspace(root, sync, syncRoot, readProblem) {
  const conflicts = [];
  const possibleCopies = [];
  const repositories = [];
  let repositoryCount = 0;
  let entryCount = 0;
  let incomplete = false;
  const host = os.hostname().toLowerCase();
  const hostSuffixes = [...new Set([host, host.split('.')[0]])].filter(Boolean);

  const findOriginal = async (rel, copy, candidates) => {
    for (const candidate of new Set(candidates)) {
      if (!candidate || candidate === copy) continue;
      const original = path.posix.join(rel, candidate);
      if ((await inspectPath(root, original)).kind === 'file') return original;
    }
    return null;
  };

  const queue = [''];
  for (let index = 0; index < queue.length && index < SCAN_FOLDER_LIMIT && entryCount < SCAN_ENTRY_LIMIT; index++) {
    const rel = queue[index];
    try {
      if (rel) {
        const marker = await fs.lstat(path.join(root, rel, '.git')).catch((error) => {
          if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
        });
        if (marker?.isFile() || marker?.isDirectory()) {
          const { git, gitInside } = await inspectGitRepository(path.join(root, rel, '.git'), root, { syncRoot });
          if (gitInside) {
            repositoryCount++;
            if (repositories.length < NESTED_REPO_LIMIT) repositories.push(rel);
          }
          if (git) continue;
        }
      }
      const entries = [];
      // Read one entry at a time so even a large directory cannot exceed the shared limit.
      const directory = await fs.opendir(path.join(root, rel), { bufferSize: 1 });
      for await (const entry of directory) {
        entries.push(entry);
        if (++entryCount === SCAN_ENTRY_LIMIT) {
          incomplete = true;
          break;
        }
      }
      entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      let files = 0;
      for (const entry of entries) {
        if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules' && (rel || !/^_?archive$/i.test(entry.name))) {
          queue.push(path.posix.join(rel, entry.name));
        }
        if (!entry.isFile() || entry.name === '.git') continue;
        if (files === SCAN_FILES_PER_FOLDER) {
          incomplete = true;
          continue;
        }
        files++;
        const file = path.posix.join(rel, entry.name);
        const names = duplicateNames(entry.name, hostSuffixes, sync);
        if (await findOriginal(rel, entry.name, names.conflicts)) {
          conflicts.push(file);
        } else if (!entry.name.startsWith('.')) {
          const original = await findOriginal(rel, entry.name, names.guesses);
          if (original) possibleCopies.push({ file, original });
        }
      }
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') readProblem(rel || '.', 'look');
    }
  }
  return { conflicts, possibleCopies, repositories, repositoryCount, incomplete: incomplete || queue.length > SCAN_FOLDER_LIMIT };
}

function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

function requiredPaths(plan) {
  const paths = new Map(plan.files.map(([file]) => [file, 'file']));
  for (const dir of plan.dirs) paths.set(dir, 'folder');
  for (const rel of paths.keys()) {
    const parent = path.posix.dirname(rel);
    if (parent !== '.' && !paths.has(parent)) paths.set(parent, 'folder');
  }
  return [...paths].sort(([a], [b]) => a.split('/').length - b.split('/').length);
}

async function inspectRequiredPaths(root, required) {
  const paths = new Map();
  for (const [rel, expected] of required) {
    const parent = paths.get(path.posix.dirname(rel));
    const blocked = parent && parent.kind !== 'folder' && parent.kind !== 'missing';
    const state = blocked ? { kind: 'blocked' } : await inspectPath(root, rel);
    paths.set(rel, { ...state, expected });
  }
  return paths;
}

function registryValue(cell) {
  return (cell || '').replace(/^`([^`]+)`$/, '$1').trim();
}

function registeredProjects(text) {
  const cells = parseTables(text).flatMap(({ rows }) => rows.flat().map(registryValue));
  const body = unfencedLines(text).join('\n');
  const pathTokens = [...routedPaths(body), ...body.split(/\s+/)]
    .filter((value) => value.startsWith('projects/'));
  return new Set([...cells, ...pathTokens].map((value) => value.startsWith('projects/') ? value.replace(/\/$/, '') : value));
}

const noData = (value) => value?.toLowerCase() === 'no data';
const KICKOFF_PLACEHOLDER = '[TBD at kickoff]';

function measureRows(text) {
  return parseTables(text).flatMap((table) => {
    const measure = columnIndex(table, 'measure');
    const now = columnIndex(table, 'now');
    const updated = columnIndex(table, 'updated');
    // Earlier plans use the same value columns and put the measure first.
    if (measure === -1 && (now <= 0 || updated <= 0 || columnIndex(table, 'target') <= 0)) return [];
    return table.rows.map((row) => [row[Math.max(measure, 0)], row[now], row[updated]]);
  });
}

function teamPlanning(text, style) {
  const rows = style === 'goals'
    ? measureRows(text || '')
    : rowsWith(text || '', 'priority', 'owner', 'status', 'due');
  return { rows, pendingKickoff: rows.some(([name]) => name === KICKOFF_PLACEHOLDER) };
}

/** A planning row still asks for the kickoff to fill it in. */
function countUnassignedData(rows, openTodos) {
  const normalize = (text) => text.toLowerCase().replace(/-/g, ' ')
    .replace(/([\p{L}\p{M}\p{N}])s(?![\p{L}\p{M}\p{N}])/gu, '$1').replace(/\s+/g, ' ');
  const normalizedTodos = openTodos.map(normalize);
  const hasLabel = (label, todos) => {
    const literal = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${literal}(?![\\p{L}\\p{M}\\p{N}])`, 'iu');
    return todos.some((todo) => pattern.test(todo));
  };
  return rows.filter(([name, value]) => {
    if (!noData(value)) return false;
    const label = registryValue(name).normalize('NFC');
    return !hasLabel(label, openTodos) && !hasLabel(normalize(label), normalizedTodos);
  }).length;
}

/** Checks on the optional team layer. */
async function checkTeam(root, style, todayStr, add, reader, unready) {
  const team = (rel) => path.posix.join('team', rel);
  const read = (rel) => reader.read(team(rel));
  const list = (rel) => reader.list(team(rel));
  const { check: checkedDate, report: reportDates } = dateChecks(add);

  // Role chart and role files agree.
  const chart = await read('roles/README.md');
  const roles = ((await list('roles')) || [])
    .filter((entry) => entry.name.endsWith('.md') && entry.name !== 'README.md');
  if (chart !== null) {
    const listed = new Set([...chart.matchAll(/`([^`/\\\n]+\.md)`/g)].map((m) => m[1]));
    const missing = [];
    for (const file of listed) {
      const rel = team(`roles/${file}`);
      if (pathIsMarked(unready, rel)) continue;
      const { kind } = await inspectPath(root, rel);
      if (kind === 'inaccessible') reader.readProblem(rel);
      else if (kind !== 'file') missing.push(rel);
    }
    if (missing.length === 1) {
      add('fix', `The role chart lists ${quotePath(missing[0])}, but there is no role file at that path. Write the role file or remove the row.`);
    } else if (missing.length) {
      add('fix', `The role chart lists ${plural(missing.length, 'missing file')} (${missing.map(quotePath).join(', ')}). Write the role files or remove the rows.`);
    }
    const unlisted = [];
    for (const entry of roles) {
      if (listed.has(entry.name)) continue;
      if (await entryKind(root, 'team/roles', entry) === 'file') unlisted.push(`team/roles/${entry.name}`);
    }
    if (unlisted.length === 1) {
      add('look', `${quotePath(unlisted[0])} is not in the role chart (team/roles/README.md). Add a row for it.`);
    } else if (unlisted.length) {
      add('look', `${plural(unlisted.length, 'role file')} are missing from the role chart (team/roles/README.md). Add rows for ${unlisted.map(quotePath).join(', ')}.`);
    }
  }

  // Lists that have grown past what an AI should load every session.
  for (const entry of (await list('')) || []) {
    if (!entry.name.endsWith('.md')) continue;
    const { kind, stat } = await inspectPath(root, team(entry.name));
    if (kind === 'file' && stat.size > BIG_LIST_BYTES) {
      add('look', `${quotePath(team(entry.name))} is large (${Math.round(stat.size / 1024)} KB). Run the checkup's tidy step to move finished rows to team/archive/.`);
    }
  }

  // The kickoff puts real rows into the planning lists.
  const planFile = style === 'goals' ? 'goals.md' : 'priorities.md';
  const plan = await read(planFile);
  const { rows: planningRows, pendingKickoff } = teamPlanning(plan, style);
  // An owner who said "don't remind me" has that written on the setup page. Respect it here too.
  const kickoffDeclined = /^\|\s*Team kickoff\s*\|[^|\n]*\|\s*never\s*\|/m.test(await reader.read('_system/setup.md') ?? '');
  if (pendingKickoff && !kickoffDeclined) {
    add('look', 'The team kickoff has not been run yet. Your AI offers it the next time you talk to it in this folder.');
  } else if (planningRows.some(([name]) => name)) {
    if ((await read('CONTEXT.md'))?.includes('[TBD at kickoff')) {
      add('look', 'team/CONTEXT.md still has blank rows under Who does what. Tell your AI: "Fill in the blank rows in team/CONTEXT.md."');
    }
    let blanks = 0;
    for (const entry of roles) {
      if ((await read(`roles/${entry.name}`))?.includes('[TBD at kickoff')) blanks++;
    }
    if (blanks) {
      add('look', `${plural(blanks, 'role page')} in team/roles/ still ${blanks === 1 ? 'has' : 'have'} blanks. Tell your AI: "Fill in the blank role pages."`);
    }
  }

  const todos = rowsWith((await read('todos.md')) || '', 'to-do', 'due', 'done');
  const openTodos = todos.filter(([task, , done]) => task && !done)
    .map(([task]) => task.normalize('NFC'));

  // Numbers or measures are current.
  if (style === 'goals' && plan !== null) {
    const measures = planningRows
      .filter(([name]) => name && name !== KICKOFF_PLACEHOLDER)
      .map(([name, value, updated]) => [name, value, checkedDate(updated, 'team/goals.md', 'Updated', todayStr)]);
    const newest = measures.map(([, , date]) => date).filter(Boolean).sort().at(-1);
    if (!newest) {
      if (!pendingKickoff || measures.length) {
        add('look', 'No measure in team/goals.md has an Updated date yet. Run the weekly check-in.');
      }
    } else if (daysBetween(newest, todayStr) > 9) {
      add('look', `The measures in team/goals.md were last updated ${daysBetween(newest, todayStr)} days ago. Run the weekly check-in.`);
    }
    if (!pendingKickoff) {
      if (newest) {
        const latestWeek = mondayOf(newest);
        const missing = measures.filter(([, value, date]) => !noData(value) && (!value || !date || mondayOf(date) !== latestWeek)).length;
        if (missing) add('look', `${plural(missing, 'measure')} in team/goals.md ${missing === 1 ? 'has' : 'have'} no value for the week of ${latestWeek}.`);
      }
      const unavailable = countUnassignedData(measures, openTodos);
      if (unavailable) add('look', `${plural(unavailable, 'measure')} in team/goals.md ${unavailable === 1 ? 'says' : 'say'} no data and ${unavailable === 1 ? 'has no to-do to get it' : 'have no to-do to get them'}.`);
    }
  }

  if (style !== 'goals') {
    const numbers = await read('numbers.md');
    const tables = parseTables(numbers || '')
      .filter((table) => columnIndex(table, 'number') !== -1);
    const weeks = tables.flatMap((table) => table.headers
      .filter((header) => DATE_LIKE_HEADER.test(header))
      .map((header) => checkedDate(header, 'team/numbers.md', 'week', todayStr)))
      .filter(Boolean).sort();
    const newest = weeks.at(-1);
    const numberRows = tables.flatMap((table) => {
      const label = columnIndex(table, 'number');
      const value = table.headers.indexOf(newest);
      return table.rows.filter((row) => row[label] && row[label] !== KICKOFF_PLACEHOLDER).map((row) => [row[label], row[value]]);
    });
    if (!newest) {
      if (numbers !== null && ((plan !== null && !pendingKickoff) || numberRows.length)) {
        add('look', 'team/numbers.md has no week filled in yet. Run the weekly meeting.');
      }
    } else if (daysBetween(newest, todayStr) > 9) {
      add('look', `The newest week in team/numbers.md is ${newest}, ${daysBetween(newest, todayStr)} days ago. Run the weekly meeting.`);
    }
    if (plan !== null && !pendingKickoff && newest) {
      const missing = numberRows.filter(([, value]) => !value).length;
      if (missing) add('look', `${plural(missing, 'number')} in team/numbers.md ${missing === 1 ? 'has' : 'have'} no value for the week of ${newest}.`);
      const unavailable = countUnassignedData(numberRows, openTodos);
      if (unavailable) add('look', `${plural(unavailable, 'number')} in team/numbers.md ${unavailable === 1 ? 'says' : 'say'} no data and ${unavailable === 1 ? 'has no to-do to get it' : 'have no to-do to get them'}.`);
    }

    const priorities = planningRows.filter(([title]) => title && title !== KICKOFF_PLACEHOLDER);
    const loose = priorities.filter(([, owner, status, due]) => {
      checkedDate(due, 'team/priorities.md', 'Due');
      return !owner || !status;
    }).length;
    if (loose) add('look', `${plural(loose, 'priority', 'priorities')} in team/priorities.md ${loose === 1 ? 'has' : 'have'} no owner or no status.`);

    const issues = rowsWith((await read('issues.md')) || '', 'opened', 'status');
    const old = issues.filter(([opened, status]) => {
      const date = checkedDate(opened, 'team/issues.md', 'Opened');
      return date && status?.toLowerCase() !== 'solved' && daysBetween(date, todayStr) > 30;
    }).length;
    if (old) add('look', `${plural(old, 'issue')} in team/issues.md ${old === 1 ? 'has' : 'have'} been open for more than 30 days.`);
  }

  // To-dos past due.
  const late = todos
    .map(([, due, done]) => {
      const dueDate = checkedDate(due, 'team/todos.md', 'Due');
      const doneDate = checkedDate(done, 'team/todos.md', 'Done');
      return !doneDate && dueDate && dueDate < todayStr ? dueDate : null;
    })
    .filter(Boolean).sort();
  if (late.length) add('look', `${plural(late.length, 'to-do')} in team/todos.md ${late.length === 1 ? 'is' : 'are'} past due (oldest: ${late[0]}).`);

  // Decisions waiting on the owner.
  let waiting = 0;
  let uncarried = 0;
  for (const table of parseTables((await read('for-owner.md')) || '')) {
    const asked = columnIndex(table, 'asked');
    const answer = columnIndex(table, 'answer');
    const carried = columnIndex(table, 'carried out');
    if (asked === -1 || answer === -1) continue;
    for (const row of table.rows) {
      const date = checkedDate(row[asked], 'team/for-owner.md', 'Asked');
      checkedDate(row[carried], 'team/for-owner.md', 'Carried out');
      if (!date || daysBetween(date, todayStr) <= 7) continue;
      if (!row[answer]) waiting++;
      else if (carried !== -1 && !row[carried]) uncarried++;
    }
  }
  if (waiting) add('look', `${plural(waiting, 'decision')} in team/for-owner.md ${waiting === 1 ? 'has' : 'have'} waited on the owner for more than a week.`);
  if (uncarried) add('look', `${plural(uncarried, 'answered decision')} in team/for-owner.md ${uncarried === 1 ? 'has' : 'have'} no Carried out date more than a week after being asked.`);

  // The schedule is really running.
  const log = await read('log.md');
  const logDates = unfencedLines(log || '')
    .filter((line) => (plan !== null && !pendingKickoff) || !/^ {0,3}(?:[-*+] )?\S+ \(Setup\):/.test(line))
    .map((line) => line.match(/^ {0,3}(?:[-*+] )?(\d{4}-\d{2}-\d{2})(?=[:\s]|$)/)?.[1])
    .map((date) => checkedDate(date, 'team/log.md', 'log entry', todayStr))
    .filter(Boolean).sort();
  const lastLog = logDates.at(-1);
  if (!lastLog && plan !== null && !pendingKickoff && log !== null) {
    add('look', 'team/log.md has no dated work entries yet. Check that the schedule is running (team/schedule/README.md).');
  } else if (lastLog && daysBetween(lastLog, todayStr) > 7) {
    add('look', `The team log has been quiet for ${daysBetween(lastLog, todayStr)} days. Check that the schedule is running (team/schedule/README.md).`);
  }

  const suffix = style === 'goals' ? '-check-in.md' : '-weekly.md';
  const meetings = await list('meetings');
  const notes = [];
  for (const entry of meetings || []) {
    if (!entry.name.endsWith(suffix)) continue;
    const date = entry.name.slice(0, -suffix.length);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (await entryKind(root, 'team/meetings', entry) !== 'file') continue;
    const checked = checkedDate(date, quotePath(team(`meetings/${entry.name}`)), 'meeting', todayStr);
    if (checked) notes.push(checked);
  }
  notes.sort();
  const lastNotes = notes.at(-1);
  const session = style === 'goals' ? 'weekly check-in' : 'weekly meeting';
  if (!lastNotes) {
    if (meetings && plan !== null && !pendingKickoff) {
      add('look', `No ${session} notes in team/meetings/ yet. Say: "Run the ${session}."`);
    }
  } else if (daysBetween(lastNotes, todayStr) > 9) {
    add('look', `The last session notes in team/meetings/ are from ${lastNotes}. Say: "Run the ${session}."`);
  }
  reportDates();
}

/**
 * Run the checkup.
 * @param {string} root  the workspace folder
 * @param {object} [opts]
 * @param {boolean} [opts.fix=false]  put back missing files and folders first
 * @param {boolean} [opts.dryRun=false]  list repairs without writing
 * @param {string}  [opts.today]      YYYY-MM-DD, injectable for tests
 * @returns {Promise<{root: string, keeping: {sync: string|null, git: boolean, gitInside: boolean}, healthy: boolean, findings: Array<{level: string, message: string, fixable?: boolean, previewed?: boolean}>, fixed: string[], repairError?: string}>}
 */
export async function runDoctor(root, opts = {}) {
  const { fix = false, dryRun = false, today: todayStr = today() } = opts;
  const { keeping, syncRoot } = await inspectKeeping(root);
  const { sync, git } = keeping;
  const findings = [];
  const fixed = [];
  let repairError;
  const add = (level, message, extra = {}) => findings.push({ level, message: singleLine(message), ...extra });
  const done = () => ({
    root, keeping, healthy: !findings.some((f) => f.level === 'fix'), findings, fixed,
    ...(repairError ? { repairError: singleLine(repairError) } : {}),
  });
  const reader = workspaceReader(root, add);
  const { read, list, readProblem, isUnreadable } = reader;

  let found;
  try {
    found = await workspaceExists(root);
  } catch (error) {
    add('fix', error.message);
    return done();
  }
  if (!found) {
    add('fix', `No workspace found here. To create one, run: ${RUN} --output ${quotePath(root)}`);
    return done();
  }

  const { config, diskStyle, manifestProblem } = await inferConfig(root);
  const style = config.team.style;
  const plan = await buildPlan(config);
  const required = requiredPaths(plan);
  let paths = await inspectRequiredPaths(root, required);
  const missing = [...paths].filter(([rel, { kind }]) => rel !== 'AGENTS.md' && kind === 'missing');
  const previewed = new Set();

  if (fix && missing.length) {
    try {
      const result = await scaffold(config, { repair: true, dryRun });
      repairError = result.repairError;
      const verb = dryRun ? 'would put back' : 'put back';
      const targets = new Set([...result.created, ...result.dirs]);
      // The scaffold creates parent folders as it writes files, even if those
      // folders aren't listed explicitly in its plan.
      for (const rel of targets) {
        const parent = path.posix.dirname(rel);
        if (parent !== '.') targets.add(parent);
      }
      for (const [rel, { expected }] of missing) {
        if (!targets.has(rel)) continue;
        fixed.push(singleLine(`${verb} ${rel}${expected === 'folder' ? '/' : ''}`));
        if (dryRun) previewed.add(rel);
      }
    } catch (error) {
      repairError = filesystemError(error) || 'Missing files and folders could not be restored. Check the workspace folder and try again.';
    }
    if (repairError) add('fix', repairError);
    if (!dryRun) paths = await inspectRequiredPaths(root, required);
  }

  // 1. Every file and folder a workspace of this shape should have.
  const unready = new Set();
  for (const [rel, { kind, expected, reason }] of paths) {
    if (rel === '_system/ownerfold.json' && manifestProblem && kind !== 'unsafe') {
      unready.add(rel);
      continue;
    }
    if (isUnreadable(path.posix.dirname(rel))) {
      unready.add(rel);
      continue;
    }
    if (kind === expected) {
      try {
        const mode = expected === 'folder' ? constants.R_OK | constants.X_OK : constants.R_OK;
        await fs.access(path.join(root, rel), mode);
      } catch {
        readProblem(rel);
        unready.add(rel);
      }
      continue;
    }
    unready.add(rel);
    if (kind === 'missing') {
      if (rel === 'AGENTS.md') {
        add('fix', `Missing file: "AGENTS.md". Restore it from a backup or run ${RUN} to put it back.`);
      } else {
        const details = previewed.has(rel) ? { fixable: true, previewed: true } : { fixable: true };
        add('fix', `Missing ${expected}: ${quotePath(rel + (expected === 'folder' ? '/' : ''))}`, details);
      }
    } else if (kind === 'blocked') {
      // Parent folders are checked separately.
      continue;
    } else if (kind === 'inaccessible') {
      readProblem(rel);
    } else if (kind === 'unsafe') {
      if (!reason || reason !== repairError) {
        add('fix', reason || `Could not check the link at ${quotePath(rel)}. Replace it with a ${expected} in this workspace.`);
      }
    } else {
      add('fix', `${quotePath(rel)} should be a ${expected}. Move the item at that path before trying to repair it.`);
    }
  }
  if (manifestProblem) add('look', manifestProblem);

  // 2. The map is small enough to load every session, and points at the team.
  const agents = await read('AGENTS.md');
  if (agents !== null) {
    const lines = agents.split('\n').length;
    const bytes = Buffer.byteLength(agents);
    if (lines > AGENTS_MAX_LINES || bytes > AGENTS_MAX_BYTES) {
      add('look', `AGENTS.md is ${lines} lines (${Math.round(bytes / 1024)} KB). Every AI session loads all of it. Move detail into the folder it belongs to and leave a one-line pointer (aim for under ${AGENTS_MAX_LINES} lines).`);
    }
    const block = teamBlockState(agents);
    if (block === 'absent' && style !== 'none') {
      add('fix', `AGENTS.md does not point to the team. Run ${RUN} add-team --team ${style} to restore the team section.`);
    }
    if (block === 'damaged') {
      add('look', `The team section markers in AGENTS.md are damaged. Check the section and repair its markers before running ${RUN} add-team.`);
    }
    const mapStyle = teamBlockStyle(agents);
    if (mapStyle && style !== 'none' && mapStyle !== style) {
      const mapStyleName = Object.hasOwn(TEAM_STYLES, mapStyle) ? TEAM_STYLES[mapStyle].name : mapStyle;
      add('look', `The team section in AGENTS.md describes the ${mapStyleName} style, but the team folder is ${TEAM_STYLES[style].name}. Run ${RUN} add-team --team ${style} to update it.`);
    }
    if (paths.get('_system/checkup.md')?.kind === 'file' && !agents.includes('_system/checkup.md')) {
      add('info', 'AGENTS.md does not mention the checkup yet. Tell your AI: "Add the checkup to the map."');
    }
    if (paths.get('_system/setup.md')?.kind === 'file' && !/^\*\*Setup:\*\*.*_system\/setup\.md/m.test(agents)) {
      add('info', 'AGENTS.md has no Setup paragraph yet, so your AI does not offer the setup steps. Tell your AI: "Add the Setup paragraph to the map, as _system/checkup.md says."');
    }
  }
  if (diskStyle === 'unknown') {
    for (const rel of ['team', 'team/CONTEXT.md']) {
      const { kind, reason } = await inspectPath(root, rel);
      if (kind === 'unsafe') {
        add('fix', reason || `Could not check the link at ${quotePath(rel)}. Replace it with an item in this workspace.`);
        unready.add(rel);
        break;
      }
      if (kind === 'inaccessible') {
        readProblem(rel);
        unready.add(rel);
        break;
      }
      if (rel === 'team' && kind === 'file') {
        add('fix', '"team" is a file. Rename it so the team folder can go there.');
        unready.add(rel);
        break;
      }
      if (rel === 'team/CONTEXT.md' && (await read(rel) !== null || kind === 'missing')) {
        add('look', `team/CONTEXT.md does not name a style ownerfold knows (${Object.values(TEAM_STYLES).map((s) => s.name).join(', ')}). The team checks were skipped.`);
      }
    }
  }

  // 3. Every path the routing files send an AI to exists.
  const routers = [
    ['AGENTS.md', '', false],
    ['CONTEXT.md', '', false],
    ['team/CONTEXT.md', 'team', true],
  ];
  const broken = new Set();
  for (const [file, base, relative] of routers) {
    const text = await read(file);
    if (text === null) continue;
    const pointers = [];
    for (const token of routedPaths(text, { relative })) {
      const rel = base ? `${base}/${token}` : token;
      const clean = rel.replace(/\/$/, '');
      if ((base === 'team' && token === 'team/') || pathIsMarked(unready, clean) || broken.has(clean)) continue;
      const expected = token.endsWith('/') ? 'folder' : token.endsWith('.md') ? 'file' : null;
      const { kind } = await inspectPath(root, clean);
      if (expected ? kind === expected : kind === 'file' || kind === 'folder') continue;
      broken.add(clean);
      if (kind === 'inaccessible') readProblem(clean);
      else pointers.push({ rel, expected });
    }
    if (pointers.length === 1) {
      const [{ rel, expected }] = pointers;
      add('fix', `${file} points to ${quotePath(rel)}. Restore the ${expected || 'path'} or correct the pointer.`);
    } else if (pointers.length) {
      add('fix', `${file} has ${plural(pointers.length, 'broken pointer')} (${pointers.map(({ rel }) => quotePath(rel)).join(', ')}). Restore those paths or correct the pointers.`);
    }
  }

  // 4. Every area and product folder is routed.
  const context = await read('CONTEXT.md');
  if (context !== null && !context.includes('team/') &&
      (paths.get('team') || await inspectPath(root, 'team')).kind === 'folder') {
    add('info', 'CONTEXT.md does not send team questions to the team yet. Tell your AI: "Add the team to the task table in CONTEXT.md."');
  }
  if (agents !== null && context !== null) {
    const router = `${agents}\n${context}`.normalize('NFC');
    const unrouted = [];
    for (const kind of ['departments', 'products']) {
      for (const entry of (await list(kind)) || []) {
        if (entry.name.startsWith('.') || await entryKind(root, kind, entry) !== 'folder') continue;
        if (!router.includes(`${kind}/${entry.name.normalize('NFC')}/`)) {
          unrouted.push(`${kind}/${entry.name}/`);
        }
      }
    }
    if (unrouted.length === 1) {
      add('look', `${quotePath(unrouted[0])} is not mentioned in CONTEXT.md or AGENTS.md, so an AI will not be sent there. Add a row for it.`);
    } else if (unrouted.length) {
      add('look', `${plural(unrouted.length, 'folder')} are missing from CONTEXT.md and AGENTS.md. Add rows for ${unrouted.map(quotePath).join(', ')}.`);
    }
  }

  // 5. Every project folder is in the registry.
  const registryText = await read('PROJECT-REGISTRY.md');
  if (registryText !== null) {
    const registry = registeredProjects(registryText);
    const unregistered = [];
    for (const entry of (await list('projects')) || []) {
      if (entry.name.startsWith('.') || entry.name.startsWith('_') || await entryKind(root, 'projects', entry) !== 'folder') continue;
      if (!registry.has(`projects/${entry.name}`) && !registry.has(entry.name)) {
        unregistered.push(`projects/${entry.name}/`);
      }
    }
    if (unregistered.length === 1) {
      add('look', `${quotePath(unregistered[0])} is not in PROJECT-REGISTRY.md. Add a row for it.`);
    } else if (unregistered.length) {
      add('look', `${plural(unregistered.length, 'project')} are missing from PROJECT-REGISTRY.md. Add rows for ${unregistered.map(quotePath).join(', ')}.`);
    }
  }

  // 6. Sync and Git checks, including copies left by a sync app.
  const { conflicts, possibleCopies, repositories, repositoryCount, incomplete } = await scanWorkspace(root, sync, syncRoot, readProblem);
  if (sync && keeping.gitInside && !(agents !== null && ownerKeepsGit(agents))) add('look', gitInsideSyncMessage(sync));
  if (agents !== null && !mapHasKeepingSection(agents, keeping)) {
    if (sync) {
      add('look', `This folder syncs through ${sync} and the map does not say so yet. Tell your AI: "Add the sync habits from _system/checkup.md to the map."`);
    } else if (git) {
      add('info', 'This folder is in a git repository and the map does not say so yet. Tell your AI: "Add the git habits from _system/checkup.md to the map."');
    }
  }
  if (sync) {
    const location = sync === 'a sync app' ? 'the synced folder' : sync;
    for (const rel of repositories) {
      add('look', `Code repository inside a synced folder: ${quotePath(rel)}. Tell your AI: "Move this repository out of ${location} and note where it went."`);
    }
    if (repositoryCount > repositories.length) {
      const more = plural(repositoryCount - repositories.length, 'more code repository', 'more code repositories');
      add('look', `...and ${more} inside ${location}.`);
    }
  }
  const duplicate = (copy) => `Duplicate left by a sync app: ${quotePath(copy)}. Tell your AI: "Merge the duplicate files." It compares both and keeps every line.`;
  for (const copy of conflicts.slice(0, 10)) add('look', duplicate(copy));
  if (conflicts.length > 10) add('look', `...and ${conflicts.length - 10} more duplicates left by a sync app.`);
  for (const { file, original } of possibleCopies.slice(0, 10)) {
    add('look', `Possible duplicate: ${quotePath(file)} sits next to ${quotePath(original)}. Tell your AI: "Check the possible duplicates." It merges real copies and leaves separate documents alone.`);
  }
  if (possibleCopies.length > 10) add('look', `...and ${possibleCopies.length - 10} more possible duplicates.`);
  if (incomplete) {
    const scope = sync ? 'duplicate copies and code repositories' : 'duplicate copies';
    add('look', `The scan for ${scope} stopped early, so some folders were not checked. Tell your AI: "Check the large folders for ${scope}, as _system/checkup.md says."`);
  }

  // 7. Blanks still to fill.
  let blanks = 0;
  for (const rel of ['company/voice-brand.md', 'company/products.md']) {
    blanks += ((await read(rel)) || '').split('[TBD').length - 1;
  }
  if (blanks) add('info', `${plural(blanks, 'blank')} left to fill in company/. Tell your AI about the business in your own words and it fills them in.`);

  // 8. The team.
  if (style !== 'none' && diskStyle !== 'unknown' && paths.get('team')?.kind === 'folder') {
    await checkTeam(root, style, todayStr, add, reader, unready);
  }

  return done();
}
