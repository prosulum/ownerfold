// Canonical workspace config: normalization, validation, and JSON loading.
//
// The interactive questions, the AI-led setup (`ownerfold guide`) and the
// `--config file.json` path all funnel through `normalizeConfig` + `validateConfig`,
// so the entry points can never drift apart. `scaffold()` only ever receives a
// normalized, validated config.

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { quotePath } from './ui.js';

/** The team styles a workspace can carry. `none` is the folders-only install. */
export const TEAM_STYLE_IDS = ['none', 'weekly', 'growth', 'goals'];

/** Departments used when the owner does not name any. */
export const DEFAULT_DEPARTMENTS = ['marketing', 'sales', 'operations', 'finance'];

export const NAME_LIMIT = 80;
export const DESCRIPTION_LIMIT = 1000;

const COMPANY_LIMITS = { name: NAME_LIMIT, description: DESCRIPTION_LIMIT, tagline: 300, website: 300, industry: 200 };
const SERVER_FLAGS = ['hasVps', 'hasLocalServer'];
const SERVER_DETAILS = ['vpsHost', 'vpsSshAlias', 'localServerName'];

/** Turn a free-text name into a filesystem-safe slug. */
export function slugify(str) {
  const slug = String(str)
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{M}\p{N}-]/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return /[\p{L}\p{N}]/u.test(slug) ? slug : '';
}

/** Today's date (YYYY-MM-DD) on this computer's clock, not UTC. */
export function today(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Prepare a single line of config text for generated Markdown.
 * Replace ASCII control characters and whitespace runs with single spaces.
 * Remove HTML tags, angle brackets, repeated braces, and leading Markdown
 * markers. Company names can keep leading list markers because they are
 * inserted into headings and sentences. Replace brackets with parentheses,
 * backticks with apostrophes, and pipes with slashes.
 * Limit the result to maxLen Unicode code points.
 */
export function cleanText(value, maxLen = 500, { keepListMarkers = false, keepBrackets = false } = {}) {
  const cleaned = String(value ?? '')
    .replace(/<[^>]*>/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f\x7f]+/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\{{2,}|\}{2,}/g, '')
    .replace(/`+/g, "'")
    .replace(/\|+/g, '/')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(keepListMarkers ? /^(?:#+ *)+/ : /^(?:(?:#+|[-*+]+|\d+[.)])(?: +|$))+/, '');
  const text = keepBrackets ? cleaned : cleaned.replace(/\[/g, '(').replace(/\]/g, ')');
  return [...text].slice(0, maxLen).join('');
}

/** Accept `"weekly"`, `{ style: "weekly" }`, `true`, `false`, or nothing. */
function normalizeTeam(raw) {
  let style = 'none';
  if (typeof raw === 'string') style = raw;
  else if (raw === true) style = 'weekly';
  else if (raw && typeof raw === 'object' && raw.style) style = raw.style;
  style = String(style).toLowerCase().trim();
  if (style === 'no' || style === 'off' || style === 'false' || style === '') style = 'none';
  return { style };
}

export function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function requireObject(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${field} must be an object.`);
  }
}

function stringField(value, field, { required = false, maxLen } = {}) {
  if (value === undefined && !required) return;
  if (typeof value !== 'string' || (required && !value.trim())) {
    throw new Error(`${field} must be ${required ? 'a non-empty' : 'a'} string.`);
  }
  if (maxLen !== undefined && [...value].length > maxLen) {
    throw new Error(`${field} must be ${maxLen} characters or fewer.`);
  }
}

/** A missing output path uses the working directory. */
export function normalizeOutputDir(value) {
  if (value === undefined) return '.';
  stringField(value, 'outputDir');
  const dir = value.trim();
  if (!dir) throw new Error('Give the path of an output folder.');
  if (dir === '~') return os.homedir();
  return /^~[\\/]/.test(dir) ? path.join(os.homedir(), dir.slice(2)) : dir;
}

function folderName(value, field, input, missingMessage = `${field} "${input}" needs a letter or number for its folder name.`) {
  const slug = slugify(value);
  if (!slug) throw new Error(missingMessage);
  if ([...slug].length > 60 || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(slug)) {
    throw new Error(`Choose another folder name for ${field} "${input}". Use up to 60 characters and avoid reserved device names.`);
  }
  return slug;
}

/** Normalize a list as soon as setup or a config file supplies it. */
export function normalizeNamedEntries(values, field, { interactive = false } = {}) {
  if (values === undefined) return [];
  const product = field === 'products';
  const listLabel = interactive && !product ? 'areas' : field;
  if (!Array.isArray(values)) throw new Error(`${listLabel} must be an array.`);
  const namesBySlug = new Map();
  const productsByName = new Map();
  const entries = [];
  for (const [index, item] of values.entries()) {
    const label = interactive ? listLabel : `${field}[${index}]`;
    const nameLabel = product && !interactive ? label + '.name' : label;
    if (!product && (typeof item !== 'string' || !item.trim())) {
      throw new Error(`${label} must be a text name, like "sales".`);
    }
    const entry = !product || typeof item === 'string' ? { name: item } : item;
    requireObject(entry, label);
    stringField(entry.name, nameLabel, { required: true, maxLen: NAME_LIMIT });
    stringField(entry.slug, interactive ? label : label + '.slug');
    stringField(entry.description, interactive ? label : label + '.description', { maxLen: DESCRIPTION_LIMIT });
    const name = cleanText(entry.name);
    const missingMessage = product
      ? `"${entry.name}" needs a letter or number for its folder name. Add a "slug" such as "smile" for this product.`
      : `"${entry.name}" needs a letter or number. Use a name with at least one.`;
    const slug = folderName(entry.slug ?? name, label, entry.slug ?? entry.name, missingMessage);
    if (!name) throw new Error(`${nameLabel} must contain text.`);
    if (product) {
      const first = productsByName.get(name);
      const description = entry.description ?? '';
      if (first && (first.slug !== slug || first.description !== description)) {
        throw new Error(`Product "${name}" is listed more than once with different descriptions or folder names. Keep one entry.`);
      }
      productsByName.set(name, { slug, description });
    }
    if (namesBySlug.has(slug)) {
      const first = namesBySlug.get(slug);
      if (first === entry.name) continue;
      throw new Error(`"${first}" and "${entry.name}" would share the folder "${slug}". Give one of them a different name.`);
    }
    namesBySlug.set(slug, entry.name);
    entries.push(product
      ? { name, slug, description: cleanText(entry.description, DESCRIPTION_LIMIT, { keepBrackets: true }) }
      : slug);
  }
  return entries;
}

/** Check input types before deriving folder names and filling defaults. */
export function normalizeConfig(raw = {}) {
  requireObject(raw, 'config');
  const { company = {}, infra = {} } = raw;
  requireObject(company, 'company');
  requireObject(infra, 'infra');
  const companyFields = {};
  for (const [field, maxLen] of Object.entries(COMPANY_LIMITS)) {
    stringField(company[field], 'company.' + field, { maxLen });
    companyFields[field] = cleanText(company[field], maxLen, { keepListMarkers: field === 'name', keepBrackets: field !== 'name' });
  }
  stringField(raw.owner, 'owner', { maxLen: NAME_LIMIT });
  for (const field of SERVER_DETAILS) {
    stringField(infra[field], 'infra.' + field, { maxLen: field === 'localServerName' ? NAME_LIMIT : undefined });
  }
  for (const field of SERVER_FLAGS) {
    if (infra[field] !== undefined && typeof infra[field] !== 'boolean') {
      throw new Error(`infra.${field} must be true or false.`);
    }
  }
  // The fallback from an older workspace carries the bracketed placeholder.
  const localServerName = infra.hasLocalServer
    ? cleanText(infra.localServerName, NAME_LIMIT, { keepBrackets: infra.localServerName === '[TBD]' })
    : '';
  if (localServerName) {
    const slug = folderName(localServerName, 'infra.localServerName', infra.localServerName);
    if (['vps', 'readme', 'context'].includes(slug)) throw new Error('infra.localServerName needs a different name.');
  }
  if (raw.team !== undefined && !['string', 'boolean'].includes(typeof raw.team)) {
    requireObject(raw.team, 'team');
    stringField(raw.team.style, 'team.style', { required: true });
  }
  const currentDate = today();
  for (const [field, date] of [['created', raw.created], ['company.date', company.date]]) {
    if (date === undefined) continue;
    if (!isCalendarDate(date)) throw new Error(`${field} needs a real date in YYYY-MM-DD format.`);
    if (date > currentDate) throw new Error(`${field} cannot be a date in the future.`);
  }

  return {
    owner: cleanText(raw.owner),
    company: {
      ...companyFields,
      date: raw.created ?? company.date ?? currentDate,
    },
    departments: normalizeNamedEntries(raw.departments, 'departments'),
    products: normalizeNamedEntries(raw.products, 'products'),
    team: normalizeTeam(raw.team),
    infra: {
      hasVps: infra.hasVps ?? false,
      vpsHost: infra.hasVps ? cleanText(infra.vpsHost, 300, { keepBrackets: true }) : '',
      vpsSshAlias: infra.hasVps ? cleanText(infra.vpsSshAlias, 200, { keepBrackets: true }) : '',
      hasLocalServer: infra.hasLocalServer ?? false,
      localServerName,
    },
    outputDir: normalizeOutputDir(raw.outputDir),
  };
}

/**
 * Validate a normalized config. Returns an array of human-readable error strings;
 * an empty array means the config is valid.
 */
export function validateConfig(config) {
  const errors = [];
  const c = config.company || {};

  if (!c.name) errors.push('company.name is required');
  if (!c.description) errors.push('company.description is required');

  if (!Array.isArray(config.departments)) {
    errors.push('departments must be an array');
  }
  if (!Array.isArray(config.products)) {
    errors.push('products must be an array');
  }
  if (!TEAM_STYLE_IDS.includes(config.team?.style)) {
    errors.push(`team.style must be one of: ${TEAM_STYLE_IDS.join(', ')}`);
  }

  if (config.infra?.hasVps && !config.infra.vpsHost) {
    errors.push('infra.vpsHost is required when infra.hasVps is true');
  }
  if (config.infra?.hasLocalServer && !config.infra.localServerName) {
    errors.push('infra.localServerName is required when infra.hasLocalServer is true');
  }

  return errors;
}

function editDistance(input, known) {
  let row = Array.from({ length: known.length + 1 }, (_, index) => index);
  for (let i = 1; i <= input.length; i++) {
    const above = row;
    row = [i];
    for (let j = 1; j <= known.length; j++) {
      const substitution = above[j - 1] + (input[i - 1] === known[j - 1] ? 0 : 1);
      row.push(Math.min(above[j] + 1, row[j - 1] + 1, substitution));
    }
  }
  return row[known.length];
}

function checkKeys(value, known) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  for (const key of Object.keys(value)) {
    if (known.includes(key)) continue;
    const closest = known
      .filter((candidate) => Math.abs(candidate.length - key.length) <= 2)
      .map((candidate) => ({ candidate, distance: editDistance(key, candidate) }))
      .sort((a, b) => a.distance - b.distance)[0];
    const suggestion = closest?.distance <= 2 ? ` Did you mean "${closest.candidate}"?` : '';
    throw new Error(`Unknown setting ${quotePath(key)} in the config file.${suggestion}`);
  }
}

function checkConfigKeys(raw) {
  // Install records can also be used as configs.
  checkKeys(raw, ['owner', 'company', 'departments', 'products', 'team', 'infra', 'created', 'outputDir', 'ownerfold']);
  checkKeys(raw.company, [...Object.keys(COMPANY_LIMITS), 'date']);
  checkKeys(raw.infra, [...SERVER_FLAGS, ...SERVER_DETAILS]);
  checkKeys(raw.team, ['style', 'added']);
  if (Array.isArray(raw.products)) {
    for (const product of raw.products) checkKeys(product, ['name', 'slug', 'description']);
  }
}

/**
 * Load and normalize a config from a JSON file. Throws a friendly Error on a
 * missing file, bad JSON, or validation failure.
 */
export async function loadConfigFile(filePath, teamOverride) {
  if (typeof filePath !== 'string' || !filePath.trim()) {
    throw new Error('Give the path of a JSON file after --config.');
  }
  const resolved = path.resolve(filePath);
  const displayPath = quotePath(resolved);

  let text;
  try {
    if (!(await fs.stat(resolved)).isDirectory()) text = await fs.readFile(resolved, 'utf8');
  } catch (err) {
    if (err.code === 'ELOOP') throw err;
    if (err.code !== 'EISDIR') {
      if (err.code === 'ENOENT') throw new Error(`Config file not found: ${displayPath}`);
      throw new Error(`Could not read the config file at ${displayPath}. Check the file path and permissions.`);
    }
  }
  if (text === undefined) throw new Error('That path is a folder. Give the path of a JSON file.');

  let raw;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new Error(`Config file at ${displayPath} is not valid JSON. Check its format and try again.`);
  }

  requireObject(raw, 'config');
  checkConfigKeys(raw);
  if (teamOverride !== undefined) raw.team = teamOverride;
  const config = normalizeConfig(raw);
  const errors = validateConfig(config);
  if (errors.length) {
    throw new Error(
      `Config file has ${errors.length} problem(s):\n  - ${errors.join('\n  - ')}`
    );
  }
  return config;
}

/** A complete example config, printed by `--example-config`. */
export function exampleConfig() {
  return {
    owner: 'Dana',
    company: {
      name: 'Acme Robotics',
      description: 'We build warehouse automation robots.',
    },
    departments: ['marketing', 'sales', 'operations', 'finance'],
    products: [
      { name: 'PickBot 3000', description: 'Autonomous picking robot.' },
    ],
    team: { style: 'none' },
    outputDir: './acme-robotics',
  };
}
