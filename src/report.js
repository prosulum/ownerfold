// What the person sees: the plan before anything is written, and one next step after.

import { RUN } from './help.js';
import { gitInsideSyncMessage, mapHasKeepingSection, ownerKeepsGit, teamKickoffPending } from './doctor.js';
import { c, quotePath } from './ui.js';
import { S } from './symbols.js';
import { TEAM_STYLES, roleList } from './team.js';

function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

function keepingSummary({ sync, git, gitInside } = {}, keptMapText) {
  if (sync && gitInside && !(keptMapText !== undefined && ownerKeepsGit(keptMapText))) return gitInsideSyncMessage(sync, keptMapText === undefined || keptMapText.includes('Git and sync together'));
  if (!sync && !git) return '';
  let location = 'This folder is in a git repository.';
  if (sync) location = sync === 'a sync app' ? 'This folder is carried by a sync app.' : `This folder syncs through ${sync}.`;
  if (keptMapText === undefined || mapHasKeepingSection(keptMapText, { sync, git })) {
    return `${location} The map is set up for that.`;
  }
  return `${location} Your map was already here and was left as it is. Tell your AI: "Add the ${sync ? 'sync' : 'git'} habits from _system/checkup.md to the map."`;
}

/** The plan in plain words. Used before writing and for --dry-run. */
export function describePlan(config, root, teamStyle = config.team.style, keeping, keptMapText) {
  const lines = [];
  lines.push(`  ${c.bold(config.company.name)}`);
  lines.push(`  Folder: ${c.cyan(quotePath(root))}`);
  const summary = keepingSummary(keeping, keptMapText);
  if (summary) lines.push(`  ${summary}`);
  lines.push('');
  lines.push(`  ${S.bullet} A map of the business that any AI tool reads first (AGENTS.md)`);
  lines.push(`  ${S.bullet} Company folder: brand voice, products, where your processes live`);
  lines.push(
    config.departments.length
      ? `  ${S.bullet} ${plural(config.departments.length, 'area')} of the business: ${config.departments.join(', ')}`
      : `  ${S.bullet} No areas yet (add them any time)`
  );
  if (config.products.length) {
    lines.push(`  ${S.bullet} ${plural(config.products.length, 'product')}: ${config.products.map((p) => p.name).join(', ')}`);
  }
  lines.push(`  ${S.bullet} A place for projects, three project templates, and a monthly checkup`);
  if (teamStyle === 'none') {
    lines.push(`  ${S.bullet} No AI team (add one later with: ${RUN} add-team)`);
  } else if (config.team.style === 'none') {
    lines.push(`  ${S.bullet} This folder already has a ${TEAM_STYLES[teamStyle].name} team. It was left as it is.`);
  } else {
    const style = TEAM_STYLES[teamStyle];
    const roles = roleList(config).filter((r) => r.kind !== 'owner');
    lines.push(`  ${S.bullet} An AI team, ${style.name} style: ${roles.map((r) => r.title).join(', ')}`);
    lines.push(c.dim(`    ${style.line}`));
  }
  return lines.join('\n');
}

function nextStep(teamStyle, planningText) {
  if (teamStyle === 'none') {
    return [
      'Open this folder in your AI tool and tell it about your business in your own words.',
      'It files what you say in the right place.',
    ];
  }
  if (planningText !== undefined && !teamKickoffPending(planningText, teamStyle)) {
    return ['Open this folder in your AI tool and say: "Run the work session."'];
  }
  return ['Open this folder in your AI tool and say:', c.bold('"Run the team kickoff."')];
}

function printSection(result, dryRun) {
  if (result.agentsNotText) {
    console.log(c.yellow('  AGENTS.md is not plain UTF-8 text, so the team section was not added. Open it in a text editor, save it as UTF-8, then run this command again.'));
  } else if (result.agentsDamaged) {
    console.log(c.yellow('  The team markers in AGENTS.md are damaged. Remove the stray marker lines and rerun add-team.'));
  } else if (result.agentsUpdated) {
    const message = result.agentsAdded
      ? (dryRun ? 'Would add the team section to AGENTS.md.' : 'Added the team section to AGENTS.md.')
      : (dryRun ? 'Would update the team section in AGENTS.md.' : 'Updated the team section in AGENTS.md.');
    console.log(c.gray(`  ${message}`));
  }
}

/** After a real run. */
export function printResult(result, config) {
  const { root, created, kept, overwritten, style } = result;
  const headline = created.length || overwritten.length ? 'Your workspace is ready.' : 'Your workspace was already here.';
  console.log(c.green(c.bold(`\n  ${S.tick} ${headline}\n`)));
  console.log(describePlan(config, root, style, result.keeping, result.keptMapText));
  console.log('');
  const counts = [`${plural(created.length, 'file')} created`];
  if (overwritten.length) counts.push(`${overwritten.length} replaced`);
  if (kept.length) counts.push(`${kept.length} already there and left as they were`);
  console.log(c.gray(`  ${counts.join(', ')}.`));
  printSection(result, false);
  if (!result.agentsNotText && !result.agentsDamaged) {
    console.log(c.bold('\n  Next step\n'));
    for (const line of nextStep(style ?? config.team.style, result.planningText)) console.log(`  ${line}`);
  }
  console.log('');
}

/** For --dry-run: nothing was written. */
export function printDryRun(result, config) {
  const { root, created, kept, overwritten, dirs, style } = result;
  console.log(c.yellow(c.bold('\n  Dry run: nothing was written.\n')));
  console.log(describePlan(config, root, style, result.keeping, result.keptMapText));
  console.log('');
  if (overwritten.length) {
    console.log(c.red(c.bold(`  Would REPLACE ${plural(overwritten.length, 'existing file')}:`)));
    for (const f of overwritten) console.log(c.red(`    ${S.cross} ${f}`));
    console.log('');
  }
  console.log(c.bold(`  Would create ${plural(created.length, 'file')}:`));
  for (const f of created) console.log(c.green(`    ${S.tick} ${f}`));
  if (kept.length) {
    console.log(c.bold(`\n  Would keep ${plural(kept.length, 'file')} that already exist:`));
    for (const f of kept) console.log(c.gray(`    ${S.middot} ${f}`));
  }
  if (dirs.length) {
    console.log(c.bold(`\n  Would create ${plural(dirs.length, 'folder')}:`));
    for (const dir of dirs) console.log(c.green(`    ${S.tick} ${dir}/`));
  }
  printSection(result, true);
  console.log(c.gray('  Run it again without --dry-run to build.\n'));
}

/** After add-team. */
export function printTeamAdded(result, dryRun) {
  const style = TEAM_STYLES[result.style];
  const { created, kept, dirs, agentsUpdated, agentsDamaged, manifestUpdated, manifestStatus } = result;
  const changed = created.length || dirs.length || agentsUpdated || manifestUpdated;
  if (dryRun) {
    console.log(c.yellow(c.bold('\n  Dry run: nothing was written.\n')));
  }
  const mapIncomplete = agentsDamaged || result.agentsNotText;
  const incompleteSummary = 'The team files are in place. The map still needs the team section.';
  if (!changed) {
    let summary = `Your ${style.name} team is already in place.`;
    if (mapIncomplete) summary = dryRun ? 'No team files needed changes.' : incompleteSummary;
    console.log(`  ${summary}`);
  } else if (!dryRun) {
    if (mapIncomplete) console.log(`  ${incompleteSummary}`);
    else console.log(c.green(c.bold(`\n  ${S.tick} Your ${style.name} team is in place.\n`)));
  }
  const location = keepingSummary(result.keeping, result.keptMapText);
  if (location) console.log(`  ${location}`);
  printSection(result, dryRun);
  if (result.manifestProblem) console.log(c.yellow(`  ${result.manifestProblem}`));
  if (!changed) {
    console.log('');
    return;
  }
  if (dryRun) {
    if (created.length) {
      console.log(c.bold(`  Would create ${plural(created.length, 'file')} in team/:`));
      for (const f of created) console.log(c.green(`    ${S.tick} ${f}`));
    }
    if (dirs.length) {
      console.log(c.bold(`  Would create ${plural(dirs.length, 'folder')}:`));
      for (const dir of dirs) console.log(c.green(`    ${S.tick} ${dir}/`));
    }
    if (kept.length) console.log(c.gray(`\n  Would keep ${plural(kept.length, 'existing file')}.`));
    if (manifestUpdated) {
      const action = manifestStatus === 'missing' ? 'create' : 'update';
      console.log(c.gray(`  Would ${action} _system/ownerfold.json.`));
    }
    console.log('');
    return;
  }
  console.log(`  ${style.line}`);
  console.log(c.gray(`\n  ${plural(created.length, 'file')} created in team/${kept.length ? `, ${kept.length} already there and left as they were` : ''}.`));
  if (dirs.length) console.log(c.gray(`  ${plural(dirs.length, 'folder')} created.`));
  if (manifestUpdated) {
    const action = manifestStatus === 'missing' ? 'Created' : 'Updated';
    console.log(c.gray(`  ${action} _system/ownerfold.json.`));
  }
  if (!mapIncomplete) {
    console.log(c.bold('\n  Next step\n'));
    console.log('  Open this folder in your AI tool and say:');
    console.log(`  ${c.bold('"Run the team kickoff."')}\n`);
  }
}

/** The doctor's findings. */
export function printDoctor(report, dryRun = false) {
  const { root, findings, fixed } = report;
  const fix = findings.filter((f) => f.level === 'fix');
  const look = findings.filter((f) => f.level === 'look');
  console.log(c.bold(`\n  Checkup: ${quotePath(root)}\n`));
  if (dryRun) console.log(c.yellow('  Dry run: nothing was written.\n'));
  for (const line of fixed) {
    if (dryRun) console.log(c.yellow(`  PREVIEW  ${line}`));
    else console.log(c.green(`  FIXED  ${line}`));
  }
  const remaining = dryRun ? fix.filter((finding) => !finding.previewed) : fix;
  for (const f of remaining) console.log(c.red(`  FIX    ${f.message}`));
  for (const f of look) console.log(c.yellow(`  LOOK   ${f.message}`));
  const notes = findings.filter((f) => f.level === 'info');
  for (const f of notes) console.log(c.gray(`  NOTE   ${f.message}`));
  if (findings.length || fixed.length) console.log('');
  const parts = [];
  if (fixed.length) parts.push(`${fixed.length} ${dryRun ? 'to put back' : 'put back'}`);
  if (remaining.length) parts.push(`${remaining.length} to fix`);
  if (look.length) parts.push(`${look.length} to look at`);
  if (parts.length) console.log(c.bold(`  ${parts.join(', ')}.`));
  if (!fix.length && !look.length) {
    const detail = notes.length ? `${plural(notes.length, 'note')} above.` : 'Nothing to do.';
    console.log(c.green(c.bold(`  ${S.tick} Healthy. ${detail}`)));
  }
  if (report.repairError) {
    console.log(c.gray('  Fix the item named above, then run --fix again.'));
  } else if (dryRun && fixed.length) {
    console.log(c.gray('  Run again with --fix and without --dry-run to put these back.'));
  } else if (remaining.some((f) => f.fixable)) {
    console.log(c.gray('  Run again with --fix to put back missing files and folders.'));
  }
  if (!dryRun && fixed.some((line) => !line.endsWith('/'))) {
    console.log(c.gray('  Files that were put back are fresh copies from the template. Text you had written in them is not recovered.'));
  }
  console.log('');
}
