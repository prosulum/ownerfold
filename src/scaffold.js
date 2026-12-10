// Builds the workspace on disk.
//
// Existing files are kept unless init is forced or add-team has a change to
// make to the map or its installation record.

import path from 'node:path';
import fs from 'node:fs/promises';
import { detectKeeping } from './keeping.js';
import { constants } from 'node:fs';
import { cleanText, isCalendarDate, normalizeConfig, slugify, today, validateConfig } from './config.js';
import {
  generateAgentsMd,
  generateContextMd,
  generateProjectRegistry,
  generateCompanyContextMd,
  generateVoiceBrand,
  generateProductsMd,
  generateDeptContextMd,
  generateProductContextMd,
  generateSystemContextMd,
  generateVpsMd,
  generateLocalServerMd,
  generateBizInitiativeTemplateMd,
  generateProcessTemplateMd,
  generateProductBuildTemplateMd,
  generateSopSources,
  AGENTS_POINTER,
  CLAUDE_POINTER,
} from './templates.js';
import {
  TEAM_STYLES,
  teamFiles,
  checkupFile, setupFile,
  agentsTeamBlock,
  teamBlockState,
  withTeamBlock,
  titleFromSlug,
  TEAM_BLOCK_MARKERS,
} from './team.js';
import { filesystemError, quotePath } from './ui.js';
import { getVersion, RUN } from './help.js';

/** Where ownerfold records what it installed. `add-team` and `doctor` read it. */
export const MANIFEST_PATH = '_system/ownerfold.json';

/** Root files that mark a folder as an ownerfold workspace. */
export const WORKSPACE_MARKERS = ['AGENTS.md', 'CONTEXT.md', 'PROJECT-REGISTRY.md'];

/** Resolve the absolute workspace root from a config's outputDir. */
export function resolveRoot(config) {
  return config.outputDir === '.' ? process.cwd() : path.resolve(config.outputDir);
}

/** Is there anything at this path? A link counts, even one whose target is gone. */
export async function pathExists(p) {
  try {
    await fs.lstat(p);
    return true;
  } catch {
    return false;
  }
}

async function statIfPresent(file, stat = fs.lstat) {
  try {
    return await stat(file);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    if (error.code === 'ENOTDIR') throw new Error(`A parent of ${quotePath(file)} is a file. Use a folder instead.`, { cause: error });
    throw error;
  }
}

/**
 * Ownerfold writes only inside the workspace folder. If any part of `rel` is a
 * link that leads somewhere else, stop before anything is written.
 */
export async function assertInside(root, rel) {
  let realRoot;
  try {
    realRoot = await fs.realpath(root);
  } catch {
    return; // The folder is not there yet, so everything under it will be created fresh.
  }
  let current = root;
  const walked = [];
  const separators = path.sep === '/' ? '/' : /[\\/]/;
  for (const segment of rel.split(separators).filter(Boolean)) {
    current = path.join(current, segment);
    walked.push(segment);
    let stat;
    try {
      stat = await fs.lstat(current);
    } catch {
      return;
    }
    if (!stat.isSymbolicLink()) continue;
    let target;
    try {
      target = await fs.realpath(current);
    } catch (error) {
      if (error.code === 'ELOOP') throw new Error(filesystemError(error), { cause: error });
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
      throw new Error(
        `${quotePath(walked.join('/'))} is a link that does not lead to a file or folder inside this folder. Delete the link, then run ${RUN} doctor --fix to put the file back.`
      );
    }
    if (target !== realRoot && !target.startsWith(realRoot + path.sep)) {
      throw new Error(
        `${quotePath(walked.join('/'))} is a link that leads outside this folder.\n` +
          '  Ownerfold only writes inside the workspace folder. Replace the link with a real file or folder, then run this again.'
      );
    }
  }
}

/** Does `dir` already hold a workspace? */
export async function workspaceExists(dir) {
  try {
    await fs.access(dir, constants.R_OK | constants.X_OK);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
    throw new Error(`Could not read ${quotePath(dir)}. Check that you have permission to open it.`);
  }
  const isFile = async (f) => (await fs.stat(path.join(dir, f)).catch(() => null))?.isFile() === true;
  const [manifest, ...markers] = await Promise.all([MANIFEST_PATH, ...WORKSPACE_MARKERS].map(isFile));
  return manifest || markers.every(Boolean);
}

export async function requireWorkspace(root) {
  if (!(await workspaceExists(root))) {
    throw new Error(`No workspace found at ${quotePath(root)}. To create one there, run: ${RUN} --output ${quotePath(root)}`);
  }
}

/** The record of what was installed. No secrets, no paths outside the workspace. */
export async function manifestFor(config) {
  const { date, ...company } = config.company;
  const team = { ...config.team };
  if (team.style !== 'none' && !team.added) team.added = today();
  return serializeManifest({
    ownerfold: await getVersion(),
    created: date,
    owner: config.owner || '',
    company,
    departments: config.departments,
    products: config.products.map(({ name, slug, description }) => ({ name, slug, description })),
    infra: config.infra,
    team,
  });
}

const SETUP_PATH = '_system/setup.md';

const serializeManifest = (manifest) => JSON.stringify(manifest, null, 2) + '\n';

/**
 * Everything a workspace is made of, as data. Nothing is written here.
 * @returns {Promise<{files: Array<[string, string]>, dirs: string[]}>}
 */
export async function buildPlan(config, keeping) {
  const files = [];
  const dirs = [];
  const hasTeam = config.team.style !== 'none';

  // Root
  const agents = generateAgentsMd(config, keeping);
  files.push(['AGENTS.md', hasTeam ? withTeamBlock(agents, agentsTeamBlock(config)) : agents]);
  files.push(['CLAUDE.md', CLAUDE_POINTER]);
  files.push(['GEMINI.md', AGENTS_POINTER]);
  files.push(['CONTEXT.md', generateContextMd(config)]);
  files.push(['PROJECT-REGISTRY.md', generateProjectRegistry(config)]);

  // company/
  files.push(['company/CONTEXT.md', generateCompanyContextMd(config)]);
  files.push(['company/voice-brand.md', generateVoiceBrand(config)]);
  files.push(['company/products.md', generateProductsMd(config)]);
  files.push(['company/sop-sources.md', generateSopSources()]);

  // departments/
  for (const dept of config.departments) {
    files.push([`departments/${dept}/CONTEXT.md`, generateDeptContextMd(dept, config)]);
    dirs.push(`departments/${dept}/assets`, `departments/${dept}/output`);
  }

  // products/
  for (const product of config.products) {
    files.push([`products/${product.slug}/CONTEXT.md`, generateProductContextMd(product, config)]);
    dirs.push(
      `products/${product.slug}/specs`,
      `products/${product.slug}/assets`,
      `products/${product.slug}/output`
    );
  }

  dirs.push('departments', 'products', 'projects');

  // _system/
  files.push(['_system/CONTEXT.md', generateSystemContextMd(config)]);
  files.push(await checkupFile());
  files.push(await setupFile());
  files.push([MANIFEST_PATH, await manifestFor(config)]);
  if (config.infra.hasVps || config.infra.hasLocalServer) dirs.push('_system/infra');

  if (config.infra.hasVps) files.push(['_system/infra/vps.md', generateVpsMd(config)]);
  if (config.infra.hasLocalServer) {
    // Use the same portable name as the infrastructure router.
    const slug = slugify(config.infra.localServerName) || 'local-server';
    files.push([`_system/infra/${slug}.md`, generateLocalServerMd(config)]);
  }

  files.push(['_system/templates/biz-initiative/CONTEXT.md', generateBizInitiativeTemplateMd()]);
  files.push(['_system/templates/process/CONTEXT.md', generateProcessTemplateMd()]);
  files.push(['_system/templates/product-build/CONTEXT.md', generateProductBuildTemplateMd(config)]);
  dirs.push(
    '_system/templates/biz-initiative/assets',
    '_system/templates/biz-initiative/output',
    '_system/templates/process/assets',
    '_system/templates/process/output',
    '_system/templates/product-build/specs',
    '_system/templates/product-build/assets',
    '_system/templates/product-build/output'
  );

  // team/ (optional)
  if (hasTeam) {
    const team = await teamFiles(config);
    files.push(...team.files);
    dirs.push(...team.dirs);
  }

  return { files, dirs };
}

const RESERVED_PATH_SEGMENT = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

function assertSafePath(rel) {
  for (const segment of rel.split('/')) {
    if (!segment || /^[.]{1,2}$/.test(segment) || /[<>:"\\|?*\x00-\x1f]|[. ]$/.test(segment) || RESERVED_PATH_SEGMENT.test(segment)) {
      throw new Error(`Invalid path in the workspace plan: ${rel}`);
    }
    if (Buffer.byteLength(segment) > 255) throw new Error(`Path name is too long: ${rel}`);
  }
}

async function locateDirectory(dir) {
  const stat = await statIfPresent(dir, fs.stat);
  if (stat) {
    if (!stat.isDirectory()) throw new Error(`Expected a folder at ${quotePath(dir)}. Move or rename that item, or choose another folder.`);
    return { real: await fs.realpath(dir), ancestor: dir, exists: true };
  }
  if (await statIfPresent(dir)) throw new Error(`The folder at ${quotePath(dir)} is a broken link.`);
  const parent = await locateDirectory(path.dirname(dir));
  return { real: path.join(parent.real, path.basename(dir)), ancestor: parent.ancestor, exists: false };
}

async function assertWritable(file, directory = false) {
  try {
    await fs.access(file, constants.W_OK | (directory ? constants.X_OK : 0));
  } catch (error) {
    throw new Error(`Cannot write to ${quotePath(file)}. Check its permissions or choose another location.`, { cause: error });
  }
}

async function locateWorkspace(root) {
  const workspace = await locateDirectory(root);
  if (workspace.real === path.parse(workspace.real).root) {
    throw new Error('Choose a workspace folder inside the filesystem root.');
  }
  return workspace;
}

/** Check the entire plan before any writes, including paths only add-team edits. */
async function preflight(root, plan, force, changes, repair) {
  const workspace = await locateWorkspace(root);
  if (!repair) await assertWritable(workspace.ancestor, true);
  const result = { root, created: [], kept: [], overwritten: [], dirs: [] };
  const files = [];
  const seen = new Set();
  const destinations = new Set();
  const plannedFiles = new Set();
  const plannedDirs = new Set();
  const planned = [
    ...plan.files.map(([rel, content]) => ({ rel, content, file: true })),
    ...plan.dirs.map((rel) => ({ rel, file: false })),
    ...changes.map(([rel, content, append]) => ({ rel, content, append, file: true, targeted: true })),
  ];

  async function check({ rel, content, file, targeted, append }) {
    assertSafePath(rel);
    if (seen.has(rel)) throw new Error(`The workspace plan targets ${rel} more than once.`);
    seen.add(rel);

    const full = path.join(root, rel);
    const entry = await statIfPresent(full);
    const edits = typeof content === 'string' && (force || targeted || !entry);
    // A file link can be kept without writing through it. Its parents must still remain inside.
    await assertInside(root, file && !edits && !repair ? path.posix.dirname(rel) : rel);
    const target = entry?.isSymbolicLink() ? await statIfPresent(full, fs.stat) : entry;
    if (file && target && !target.isFile()) throw new Error(`Expected a file at ${quotePath(rel)}. Move or rename that item, or choose another folder.`);

    const parent = await locateDirectory(path.dirname(full));
    const real = target ? await fs.realpath(full) : path.join(parent.real, path.basename(full));
    if (destinations.has(real) || (file && plannedDirs.has(real))) {
      throw new Error(`The workspace plan targets ${rel} more than once.`);
    }
    destinations.add(real);
    if (file) plannedFiles.add(real);
    for (let dir = file ? parent.real : real; ; dir = path.dirname(dir)) {
      if (plannedFiles.has(dir)) throw new Error(`The workspace plan uses ${dir} as both a file and a folder.`);
      plannedDirs.add(dir);
      if (path.dirname(dir) === dir) break;
    }

    if (!file) {
      if (repair && target && !target.isDirectory()) return; // Doctor reports this blocking path.
      const dir = await locateDirectory(full);
      if (!dir.exists) {
        await assertWritable(dir.ancestor, true);
        result.dirs.push(rel);
      }
    } else if (edits) {
      if (entry) await assertWritable(full);
      else await assertWritable(parent.ancestor, true);
      files.push({ rel, full, content, exists: Boolean(entry), append });
      if (!targeted) (entry ? result.overwritten : result.created).push(rel);
    } else if (!targeted) {
      result.kept.push(rel);
    }
  }
  for (const item of planned) {
    try {
      await check(item);
    } catch (error) {
      if (!repair) throw error;
      if (error.cause?.code === 'ENOTDIR') continue; // Doctor reports the nonfolder parent once.
      result.repairError ||= repairReason(error);
    }
  }
  return { result, files };
}

function repairReason(error) {
  if (!error.code && !error.cause) return error.message.split('\n')[0];
  return filesystemError(error) || 'Missing files and folders could not be restored. Check the workspace folder and try again.';
}

/** Write only the changes that passed preflight. */
async function writePlan(root, plan, { dryRun = false, force = false, changes = [], repair = false } = {}) {
  const { result, files } = await preflight(root, plan, force, changes, repair);
  if (!dryRun) {
    const failed = new Set();
    function failedWrite(error, rel) {
      if (!repair) throw error;
      result.repairError ||= filesystemError(error) ||
        'Missing files and folders could not be restored. Check the workspace folder and try again.';
      failed.add(rel);
    }
    for (const { rel, full, content, exists, append } of files) {
      try {
        await fs.mkdir(path.dirname(full), { recursive: true });
        if (append) {
          await fs.appendFile(full, content, { encoding: 'utf8', flag: constants.O_WRONLY | constants.O_APPEND });
        } else {
          // 'wx' keeps a file created by another process after preflight.
          await fs.writeFile(full, content, { encoding: 'utf8', flag: exists ? 'w' : 'wx' });
        }
      } catch (error) {
        failedWrite(error, rel);
      }
    }
    for (const rel of result.dirs) {
      try {
        await fs.mkdir(path.join(root, rel), { recursive: true });
      } catch (error) {
        failedWrite(error, rel);
      }
    }
    if (failed.size) {
      result.created = result.created.filter((rel) => !failed.has(rel));
      result.dirs = result.dirs.filter((rel) => !failed.has(rel));
    }
  }
  return result;
}

/**
 * Generate the workspace. Never prompts.
 *
 * @param {object} config  normalized, validated config
 * @param {object} [opts]
 * @param {boolean} [opts.dryRun=false]  compute the plan but write nothing
 * @param {boolean} [opts.force=false]   replace files that already exist
 * @returns {Promise<{root: string, created: string[], kept: string[], overwritten: string[], dirs: string[]}>}
 */
export async function scaffold(config, opts = {}) {
  const root = resolveRoot(config);
  await locateWorkspace(root);
  const { manifest } = await manifestRecord(root);
  const diskStyle = await detectTeamStyle(root, manifest);
  const style = await resolveTeamStyle(root, config.team.style, diskStyle);
  if (!opts.force && diskStyle === 'none' && style !== 'none' && await workspaceExists(root)) {
    throw new Error(`This folder already has a workspace without a team. To add one, run: ${RUN} add-team --team ${style}`);
  }
  const added = style === diskStyle
    ? await detectTeamDate(root, manifest, style)
    : today();
  const team = { style };
  if (style !== 'none' && added) team.added = added;
  const install = { ...config, team };
  const keeping = opts.keeping ?? await detectKeeping(root);
  const plan = await buildPlan(install, keeping);

  const existingTeam = config.team.style === 'none' && style !== 'none';
  if (existingTeam && !opts.repair) {
    plan.files = plan.files.filter(([rel]) => !rel.startsWith('team/'));
    plan.dirs = plan.dirs.filter((rel) => !rel.startsWith('team/'));
  }
  if (opts.repair) plan.files = plan.files.filter(([rel]) => rel !== 'AGENTS.md');
  // --force rebuilds the pages. The owner's setup answers ("done", "never") are not ours to reset.
  if (opts.force && await pathExists(path.join(root, SETUP_PATH))) {
    plan.files = plan.files.filter(([rel]) => rel !== SETUP_PATH);
  }
  if (opts.force && !opts.repair && manifest) {
    const entry = plan.files.find(([rel]) => rel === MANIFEST_PATH);
    entry[1] = serializeManifest(mergeManifest(manifest, JSON.parse(entry[1])));
  }
  let map = {};
  if (!opts.force && !opts.repair && config.team.style !== 'none' &&
      (await statIfPresent(path.join(root, 'AGENTS.md'), fs.stat))?.isFile()) {
    map = await planTeamSection(root, install);
    if (map.change) plan.files = plan.files.filter(([rel]) => rel !== 'AGENTS.md');
  }
  const { change, ...mapStatus } = map;
  const result = await writePlan(root, plan, { ...opts, changes: change ? [change] : [], force: opts.force && !opts.repair });
  const keptMapText = !opts.repair && (keeping.sync || keeping.git) &&
      !result.created.includes('AGENTS.md') && !result.overwritten.includes('AGENTS.md')
    ? map.keptMapText ?? await readWorkspaceText(root, 'AGENTS.md') : undefined;
  return { ...result, ...mapStatus, keeping, keptMapText, style, existingTeam };
}

/** Read `_system/ownerfold.json`, or null when it is missing or unreadable. */
export async function readManifest(root) {
  return (await manifestRecord(root)).manifest;
}

function manifestProblem(reason) {
  const status = reason ? 'invalid' : 'unreadable';
  const problem = reason ? `is not valid (${reason})` : 'could not be read';
  return { manifest: null, manifestStatus: status, reason,
    manifestProblem: `${MANIFEST_PATH} ${problem}. Rename it to ownerfold.old.json and run ${RUN} doctor --fix to write a fresh one.` };
}

async function manifestRecord(root) {
  const file = path.join(root, MANIFEST_PATH);
  let text;
  try {
    if (!(await statIfPresent(file))) return { manifest: null, manifestStatus: 'missing' };
    await assertInside(root, MANIFEST_PATH);
    if (!(await fs.stat(file)).isFile()) return manifestProblem('the record is not a file');
    text = await fs.readFile(file, 'utf8');
  } catch {
    return manifestProblem();
  }
  let manifest;
  try {
    manifest = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return manifestProblem('the text is not valid JSON');
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return manifestProblem('the record is not an object');
  if (typeof manifest.ownerfold !== 'string' || !manifest.ownerfold.trim()) return manifestProblem('the version is missing');
  if (manifest.created !== undefined && !isCalendarDate(manifest.created)) return manifestProblem('the created date is not a date');
  if (typeof manifest.owner !== 'string') return manifestProblem('the owner is not text');
  if (!Array.isArray(manifest.departments)) return manifestProblem('the areas are not a list');
  if (!Array.isArray(manifest.products)) return manifestProblem('the products are not a list');
  if (manifest.team?.style !== 'none' && !isTeamStyle(manifest.team?.style)) return manifestProblem('the team style is unknown');
  if (manifest.team.added !== undefined && !isCalendarDate(manifest.team.added)) return manifestProblem('the team install date is not a date');
  if (manifest.products.some((p) => !p || typeof p !== 'object' || typeof p.name !== 'string' ||
      typeof p.slug !== 'string' || p.slug !== slugify(p.slug))) return manifestProblem('a product name or folder name is invalid');
  try {
    const manifestConfig = normalizeConfig(manifest);
    const [error] = validateConfig(manifestConfig);
    if (error) return manifestProblem(plainSetting(error));
    return { manifest, manifestConfig, manifestStatus: 'valid' };
  } catch (error) {
    return manifestProblem(plainSetting(error.message));
  }
}

function plainSetting(message) {
  if (message.startsWith('created cannot')) return 'the created date is in the future';
  if (message.includes('localServerName')) return 'the local server name is invalid';
  if (message.includes('company.name')) return 'the company name is missing or invalid';
  if (message.includes('company.description')) return 'the company description is missing or invalid';
  if (/products?\[|^Product |product\./i.test(message)) return 'a product name or folder name is invalid';
  if (/departments?\[|^areas?\b/.test(message)) return 'an area name is invalid';
  if (message.includes('share the folder')) return 'two names use the same folder';
  if (message.includes('infra')) return 'a server setting is invalid';
  if (message.startsWith('owner')) return 'the owner name is invalid';
  return 'a business setting is missing or invalid';
}

function mergeManifest(manifest, record) {
  const previousProducts = new Map((manifest.products || []).map((p) => [p.slug, p]));
  const { added: previousDate, ...previousTeam } = manifest.team || {};
  const { date: previousCompanyDate, ...previousCompany } = manifest.company;
  return {
    ...manifest,
    ...record,
    created: manifest.created,
    company: { ...previousCompany, ...record.company },
    products: record.products.map((product) => ({ ...previousProducts.get(product.slug), ...product })),
    infra: { ...manifest.infra, ...record.infra },
    team: { ...previousTeam, ...record.team },
  };
}

async function listDirs(root, rel) {
  let entries;
  try {
    await assertInside(root, rel);
    entries = await fs.readdir(path.join(root, rel), { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name.normalize('NFC'))
    .filter((name) => slugify(name) === name && [...name].length <= 60)
    .filter((name) => {
      try {
        assertSafePath(name);
        return true;
      } catch {
        return false;
      }
    })
    .sort();
}

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export function decodeWorkspaceText(bytes) {
  if (bytes.includes(0)) return null;
  try {
    return utf8.decode(bytes);
  } catch {
    return null;
  }
}

async function readWorkspaceText(root, rel) {
  const full = path.join(root, rel);
  try {
    await assertInside(root, rel);
    if ((await fs.stat(full)).isFile()) {
      return decodeWorkspaceText(await fs.readFile(full))?.replace(/^\uFEFF/, '') ?? '';
    }
  } catch {
    // A missing or unreadable document cannot supply metadata.
  }
  return '';
}

function isTeamStyle(style) {
  return typeof style === 'string' && Object.hasOwn(TEAM_STYLES, style);
}

async function hasTeamFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  if (entries.some((entry) => !entry.isDirectory())) return true;
  for (const entry of entries) {
    if (await hasTeamFiles(path.join(dir, entry.name))) return true;
  }
  return false;
}

/** On-disk team information wins. A manifest hint applies only to an existing team folder. */
export async function detectTeamStyle(root, manifest) {
  const team = path.join(root, 'team');
  if (!(await pathExists(team))) return 'none';
  try {
    await assertInside(root, 'team');
    if (!(await fs.stat(team)).isDirectory()) return 'unknown';
    const context = await readWorkspaceText(root, 'team/CONTEXT.md');
    const styleLine = /^\*\*Style:\*\*[ \t]*([^\r\n]*)/im.exec(context);
    if (styleLine) {
      const label = styleLine[1].trim().toLowerCase();
      return Object.values(TEAM_STYLES).find(({ name }) => name.toLowerCase() === label)?.id || 'unknown';
    }
    if (manifest === undefined) manifest = await readManifest(root);
    if (isTeamStyle(manifest?.team?.style)) return manifest.team.style;
    return (await hasTeamFiles(team)) ? 'unknown' : 'none';
  } catch {
    return 'unknown';
  }
}

async function resolveTeamStyle(root, requested, diskStyle) {
  if (requested === 'none') return isTeamStyle(diskStyle) ? diskStyle : 'none';
  if (!isTeamStyle(requested)) throw new Error(`Unknown team style: ${requested}`);
  if (diskStyle === 'none' || diskStyle === requested) return requested;

  if (diskStyle === 'unknown') {
    await assertInside(root, 'team');
    if ((await statIfPresent(path.join(root, 'team'), fs.stat))?.isFile()) {
      throw new Error('There is a file named team where the team folder goes. Rename it first.');
    }
  }

  const current = isTeamStyle(diskStyle)
    ? `This workspace already has a ${TEAM_STYLES[diskStyle].name} team in team/.`
    : 'There is already a team/ folder Ownerfold did not set up.';
  throw new Error(
    current + '\n  Rename team/ (for example to team-old/) before installing another team.'
  );
}

function markdownField(text, label) {
  const value = text.match(new RegExp('^\\*\\*' + label + '(?::\\*\\*|\\*\\*:)[ \\t]*([^\\r\\n]*)', 'im'))?.[1]
    .trim().replace(/^`(.*)`$/, '$1');
  return value && !/^\[TBD\]|^TBD$/i.test(value) ? value : '';
}

function markdownTitle(text, label) {
  const rule = new RegExp('^#[ \\t]+(.+?)[ \\t]*(?::|\\u2014|-)[ \\t]*' + label + '[ \\t]*\\r?$', 'im');
  return text.match(rule)?.[1] || '';
}

function firstDescription(text) {
  const heading = /^##[ \t]+What this is[ \t]*\r?$/im.exec(text);
  if (!heading) return '';
  const body = text.slice(heading.index + heading[0].length).trimStart();
  if (/^(?:#{1,6}[ \t]|---)/.test(body)) return '';
  return body.split(/\r?\n(?:[ \t]*\r?\n|(?=#|---))/)[0].trim();
}

function knownName(text, options) {
  return cleanText(text, 80, options);
}

async function detectTeamDate(root, manifest, style) {
  if (style === 'none') return undefined;
  const context = await readWorkspaceText(root, 'team/CONTEXT.md');
  const installed = markdownField(context, 'Installed');
  if (manifest?.team?.style === style && isCalendarDate(manifest.team.added)) return manifest.team.added;
  return isCalendarDate(installed) ? installed : undefined;
}

async function inferProducts(root, manifestProducts, dirs) {
  const products = new Map(manifestProducts.map((product) => [product.slug, product]));
  for (const slug of dirs) {
    const product = products.get(slug);
    if (product && product.description !== undefined) continue;
    const text = await readWorkspaceText(root, `products/${slug}/CONTEXT.md`);
    products.set(slug, {
      slug,
      name: product?.name || knownName(markdownTitle(text, 'Product Workspace')) || titleFromSlug(slug),
      description: markdownField(text, 'Description'),
    });
  }
  return [...products.values()];
}

async function inferInfra(root, recorded = {}) {
  if (recorded.hasVps !== undefined && recorded.hasLocalServer !== undefined) return recorded;

  const rel = '_system/infra';
  let entries;
  try {
    await assertInside(root, rel);
    entries = await fs.readdir(path.join(root, rel), { withFileTypes: true });
  } catch {
    return recorded;
  }
  const files = [];
  for (const entry of entries) {
    if (!/\.md$/i.test(entry.name)) continue;
    if (entry.isFile()) {
      files.push(entry.name);
    } else if (entry.isSymbolicLink()) {
      const page = `${rel}/${entry.name}`;
      const target = await assertInside(root, page)
        .then(() => fs.stat(path.join(root, page)))
        .catch(() => null);
      if (target?.isFile()) files.push(entry.name);
    }
  }
  files.sort();
  const vps = files.find((file) => /^vps\.md$/i.test(file));
  const local = files.find((file) => !/^(?:readme|context|vps)\.md$/i.test(file));

  const infra = { ...recorded };
  if (infra.hasVps === undefined && vps) {
    const text = await readWorkspaceText(root, `${rel}/${vps}`);
    infra.hasVps = true;
    infra.vpsHost ||= markdownField(text, 'Host') || '[TBD]';
    infra.vpsSshAlias ??= /^\*\*SSH alias(?:\*\*:|:\*\*)[ \t]*`([^`\r\n]+)`/im.exec(text)?.[1];
    if (infra.vpsSshAlias === 'TBD') infra.vpsSshAlias = '';
  }
  if (infra.hasLocalServer === undefined && local) {
    const stem = local.slice(0, -3);
    const slug = slugify(stem);
    const text = await readWorkspaceText(root, `${rel}/${local}`);
    const title = knownName(markdownTitle(text, 'Infrastructure Reference'));
    const name = slug === stem ? titleFromSlug(slug) : knownName(stem);
    infra.hasLocalServer = true;
    infra.localServerName ||= [title, name, slug].find((candidate) => {
      const candidateSlug = slugify(candidate);
      return candidateSlug && [...candidateSlug].length <= 60 &&
        !RESERVED_PATH_SEGMENT.test(candidateSlug) && candidateSlug !== 'vps';
    }) || '[TBD]';
  }
  return infra;
}

/** Recover what the installed workspace records, including older maps without a manifest. */
export async function inferConfig(root) {
  const { manifest, manifestConfig, manifestStatus, manifestProblem } = await manifestRecord(root);
  const [agents, voice, deptDirs, productDirs, diskStyle, infra, router] = await Promise.all([
    readWorkspaceText(root, 'AGENTS.md'),
    readWorkspaceText(root, 'company/voice-brand.md'),
    listDirs(root, 'departments'),
    listDirs(root, 'products'),
    detectTeamStyle(root, manifest),
    inferInfra(root, manifest?.infra),
    readWorkspaceText(root, 'CONTEXT.md'),
  ]);
  const company = manifest?.company || {};
  const products = await inferProducts(root, manifest?.products || [], productDirs);
  const style = isTeamStyle(diskStyle) ? diskStyle : 'none';

  const taskTable = /^\|\s*Task\s*\|\s*Load\s*\|[^\n]*(?:\n\|[^\n]*)*/im.exec(router)?.[0] || '';
  const routedAreas = [...taskTable.matchAll(/^\|[^\n]*?\|\s*`departments\/([^`/]+)\/CONTEXT\.md`\s*\|/gm)]
    .map(([, name]) => name.normalize('NFC')).filter((name) => deptDirs.includes(name));
  const config = normalizeConfig({
    owner: manifest?.owner ?? knownName(markdownField(agents, 'Owner')),
    company: {
      name: company.name || knownName(markdownTitle(agents, 'Workspace Map'), { keepListMarkers: true }) ||
        knownName(titleFromSlug(slugify(path.basename(root)))) || 'My Business',
      description: company.description || firstDescription(agents) || markdownField(voice, 'What we do') || '[TBD]',
      tagline: company.tagline ?? markdownField(voice, 'Tagline'),
      website: company.website ?? markdownField(voice, 'Website'),
      industry: company.industry ?? markdownField(voice, 'Industry'),
      date: manifest?.created ?? company.date,
    },
    departments: [...new Set([...(manifestConfig?.departments || routedAreas), ...deptDirs])],
    products,
    infra,
    team: { style },
    outputDir: root,
  });
  const added = await detectTeamDate(root, manifest, style);
  if (added) config.team.added = added;
  if (!manifest?.created) delete config.company.date;
  return { config, manifest, diskStyle, manifestStatus, manifestProblem };
}

async function planTeamSection(root, config) {
  await assertInside(root, 'AGENTS.md');
  const agents = decodeWorkspaceText(await fs.readFile(path.join(root, 'AGENTS.md')));
  const state = agents === null ? null : teamBlockState(agents);
  const updated = agents === null ? null : withTeamBlock(agents, agentsTeamBlock(config));
  const agentsUpdated = updated !== agents;
  const append = state === 'absent';
  return {
    keptMapText: updated ?? '',
    agentsUpdated, agentsAdded: agentsUpdated && append,
    agentsDamaged: state === 'damaged', agentsNotText: agents === null,
    change: agentsUpdated ? ['AGENTS.md', append ? updated.slice(agents.length) : updated, append] : undefined,
  };
}

/** Install a team and append its map section only if one is absent. */
export async function addTeam(root, style, opts = {}) {
  root = path.resolve(root);
  if (!isTeamStyle(style)) {
    throw new Error(`Unknown team style: ${style}\n  Choose one of: ${Object.keys(TEAM_STYLES).join(', ')}`);
  }
  await requireWorkspace(root);

  await locateWorkspace(root);
  // Check both paths before reading or planning changes. Existing links out of the workspace are never edited.
  await assertInside(root, 'AGENTS.md');
  await assertInside(root, MANIFEST_PATH);
  const agentsPath = path.join(root, 'AGENTS.md');
  if (!(await statIfPresent(agentsPath, fs.stat))?.isFile()) {
    throw new Error('Add-team needs an AGENTS.md file in the workspace. Restore the map and try again.');
  }
  const { config, diskStyle, manifest, manifestStatus, manifestProblem } = await inferConfig(root);
  await resolveTeamStyle(root, style, diskStyle);
  const added = (diskStyle === style ? config.team.added : undefined) || today();
  config.team = { style, added };
  const errors = validateConfig(config);
  if (errors.length) throw new Error(`Could not read this workspace.\n  - ${errors.join('\n  - ')}`);

  const { change, ...mapStatus } = await planTeamSection(root, config);
  const keeping = await detectKeeping(root);
  if (diskStyle === style && change && !mapStatus.agentsAdded) {
    const result = await writePlan(root, { files: [], dirs: [] }, { ...opts, force: false, changes: [change] });
    return { ...result, ...mapStatus, keeping, manifestUpdated: false, manifestStatus, manifestProblem, style };
  }
  const manifestUpdated = manifestStatus === 'missing' ||
    (manifestStatus === 'valid' && (manifest.team?.style !== style || manifest.team?.added !== added));
  let updatedManifest;
  if (manifestUpdated && manifest) {
    const record = { ...manifest, team: { ...manifest.team, style, added } };
    if (record.infra) {
      const infra = { ...record.infra };
      for (const key of ['vpsHost', 'vpsSshAlias', 'localServerName']) {
        if (Object.hasOwn(infra, key) && !config.infra[key]) infra[key] = '';
      }
      record.infra = infra;
    }
    updatedManifest = serializeManifest(record);
  } else if (manifestUpdated) {
    updatedManifest = await manifestFor(config);
  }

  const changes = [change || ['AGENTS.md'], [MANIFEST_PATH, updatedManifest]];
  const result = await writePlan(root, await teamFiles(config), { ...opts, force: false, changes });
  return { ...result, ...mapStatus, keeping, manifestUpdated, manifestStatus, manifestProblem, style };
}

export { TEAM_BLOCK_MARKERS };
