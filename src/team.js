// The optional team layer: an AI team that sits on top of the folders.
//
// The owner is the one human role. A Chief of Staff and one lead per department
// are held by AI until the owner puts a person's name in the role chart. The
// "style" only changes how that team plans, meets and reports.
//
// Every team file is a Markdown template under templates/team/. This module picks
// the files for a style and fills in the {{placeholders}}.

import { today } from './config.js';
import { RUN } from './help.js';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const TEMPLATE_ROOT = new URL('../templates/', import.meta.url);

/** The styles an owner can choose. Order is the order they are offered in. */
export const TEAM_STYLES = {
  weekly: {
    id: 'weekly',
    name: 'Weekly',
    line: 'One weekly meeting, a short list of quarterly priorities, and a page of weekly numbers.',
    bestFor: 'Most owner-led businesses. Start here if you are not sure.',
    benefits: [
      'Every week ends with decisions made and a clear owner for each next step.',
      'A one-minute read of your numbers tells you whether the week was good.',
      'A short list of priorities each quarter keeps the team on what matters most.',
    ],
    ownerTime: 'about 30 minutes a week',
  },
  growth: {
    id: 'growth',
    name: 'Growth',
    line: 'Adds a daily check-in, a monthly review, a money page and one aim for each quarter.',
    bestFor: 'A business with managers and several teams, or one where cash and strategy need a closer watch.',
    benefits: [
      'A short check each morning catches what is stuck while it is still small.',
      'One aim and one number each quarter point every area at the same result.',
      'A twelve-week cash view and a monthly review keep growth from outrunning the money.',
    ],
    ownerTime: 'about an hour a week',
  },
  goals: {
    id: 'goals',
    name: 'Goals',
    line: 'Two or three goals a quarter, each proven by a few numbers, and one short weekly check-in.',
    bestFor: 'A very small or fast-changing business that wants focus without meetings.',
    benefits: [
      'The whole plan fits on one page, so everyone knows what winning the quarter means.',
      'Each goal is proven by numbers with a start and a target, so progress shows in the figures.',
      'One 20-minute check-in is the only session each week.',
    ],
    ownerTime: 'about 20 minutes a week',
  },
};

const ACRONYMS = { hr: 'HR', it: 'IT', pr: 'PR', bd: 'BD', qa: 'QA', rd: 'R&D', seo: 'SEO', ai: 'AI' };

/** "customer-success" becomes "Customer Success"; "hr" becomes "HR". */
export function titleFromSlug(slug) {
  return String(slug)
    .split('-')
    .filter(Boolean)
    .map((w) => Object.hasOwn(ACRONYMS, w) ? ACRONYMS[w] : w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

// What each lead answers for. Used to pre-fill the role files so the kickoff
// starts from a draft the owner can correct, not from a blank page.
const LEAD_PRESETS = {
  marketing: {
    job: 'Make sure the right people know the business exists and want to talk to it.',
    duties: [
      'Plan the month\'s campaigns and content and draft each piece',
      'Keep the message and the brand voice the same everywhere',
      'Track which channels bring leads and which do not',
      'Pass each new lead on with what the next person needs to know',
    ],
    numbers: ['New leads this week', 'Website visitors', 'Cost for each new lead', 'Pieces of content published'],
  },
  sales: {
    job: 'Turn interested people into customers.',
    duties: [
      'Keep the list of open deals current, with the next step for each',
      'Draft follow-ups and proposals so no lead waits',
      'Say what is likely to close this month and what it is worth',
    ],
    numbers: ['Sales conversations held', 'Proposals sent', 'New customers', 'Revenue signed this week'],
  },
  operations: {
    job: 'Deliver what was sold, on time and done right.',
    duties: [
      'Track every job or order from sold to delivered',
      'Keep the main processes written down and current',
      'Find what slowed the work this week and propose a fix',
      'Log what customers report and see each one through',
      'Look ahead at the workload for the coming weeks',
    ],
    numbers: ['Jobs or orders delivered on time', 'Open customer problems', 'Days from order to delivery', 'Work in progress'],
  },
  finance: {
    job: 'Keep the money clear: what came in, what went out, and what is coming.',
    duties: [
      'Keep a current view of cash, money owed to us and bills due',
      'Prepare invoices and reminders for what is owed',
      'List the bills and payroll coming due, ready for approval',
      'Write up each month within a week of its end',
    ],
    numbers: ['Cash in the bank', 'Money owed to us past 30 days', 'Revenue this week', 'Bills due in the next 14 days'],
  },
  hr: {
    job: 'Make sure the business has the right people and that they do well here.',
    duties: [
      'Draft role descriptions and job posts for open roles',
      'Keep a first-weeks plan ready for each new person',
      'Keep roles and expectations written down',
      'Prepare the agenda for regular one-to-one check-ins',
    ],
    numbers: ['Open roles', 'Days to fill a role', 'People who left this quarter', 'Check-ins held this month'],
  },
  'customer-success': {
    job: 'Make sure customers get the result they bought and stay.',
    duties: [
      'Track every new customer to a first win',
      'Draft answers to customer questions and problems the same day',
      'Flag customers who may leave, with the reason',
      'Prepare review and referral requests at the right moment',
      'Bring what customers say back to the team',
    ],
    numbers: ['Customers lost this month', 'Open support requests', 'Hours to first reply', 'Reviews or referrals received'],
  },
  product: {
    job: 'Decide what gets built next and why.',
    duties: [
      'Keep the roadmap current and tied to what customers need',
      'Write clear requirements for what gets built',
      'Collect what customers ask for and rank it',
    ],
    numbers: ['Customer conversations this week', 'Releases shipped', 'Active users', 'Requests waiting for a decision'],
  },
  engineering: {
    job: 'Build and run the product so that it works.',
    duties: [
      'Ship what is on the roadmap',
      'Fix bugs in order of customer impact',
      'Keep the code and systems easy to change',
      'Estimate work so plans can be trusted',
    ],
    numbers: ['Releases shipped', 'Open bugs', 'Uptime', 'Days from start to shipped'],
  },
  networking: {
    job: 'Build the relationships and partnerships that bring business in.',
    duties: [
      'Find the events and groups worth being part of',
      'Keep a list of partners with the last contact and the next step',
      'Draft the follow-up after every meeting',
      'Track which relationships lead to business',
    ],
    numbers: ['Partner conversations this week', 'Introductions received', 'Events attended', 'Referrals passed on'],
  },
};

function genericPreset(dept) {
  const title = titleFromSlug(dept);
  return {
    job: `[TBD at kickoff: what ${title} is here to do, in one sentence]`,
    duties: [
      '[TBD at kickoff]',
      '[TBD at kickoff]',
      '[TBD at kickoff]',
    ],
    numbers: ['[TBD at kickoff: two to four numbers that show this area is doing its job]'],
  };
}

/** The roles of a workspace: the owner, the Chief of Staff, and one lead per department. */
export function roleList(config) {
  const ownerName = config.owner || '[your name]';
  const roles = [
    {
      kind: 'owner',
      title: 'Owner',
      heldBy: ownerName,
      answersFor: 'Direction, the plan, and the decisions in `../for-owner.md`',
      job: 'Sets the direction and makes the decisions the team brings',
      file: null,
    },
    {
      kind: 'chief',
      title: 'Chief of Staff',
      heldBy: 'AI',
      answersFor: 'The rhythm, the team lists and the weekly brief',
      job: "Runs the team and is the owner's one point of contact",
      file: 'chief-of-staff.md',
    },
  ];
  for (const dept of config.departments) {
    const preset = Object.hasOwn(LEAD_PRESETS, dept) ? LEAD_PRESETS[dept] : genericPreset(dept);
    roles.push({
      kind: 'lead',
      dept,
      title: `${titleFromSlug(dept)} Lead`,
      heldBy: 'AI',
      answersFor: `\`departments/${dept}/\``,
      job: preset.job.replace(/\.$/, ''),
      file: `${dept}-lead.md`,
      preset,
    });
  }
  return roles;
}

/** The planning quarter starts early when fewer than six weeks remain. */
export function quarterInfo(isoDate) {
  const [year, month] = String(isoDate).split('-').map(Number);
  const quarter = Math.ceil(month / 3);
  const endDates = ['03-31', '06-30', '09-30', '12-31'];
  const endOfQuarter = `${String(year).padStart(4, '0')}-${endDates[quarter - 1]}`;
  const remainingMs = Date.parse(endOfQuarter) - Date.parse(isoDate);
  const advance = remainingMs < 42 * 86400000;
  const planningQuarter = advance ? quarter % 4 + 1 : quarter;
  const planningYear = advance && quarter === 4 ? year + 1 : year;
  const end = `${String(planningYear).padStart(4, '0')}-${endDates[planningQuarter - 1]}`;
  return { year: planningYear, quarter: planningQuarter, end, label: `${planningYear} Q${planningQuarter} (ends ${end})` };
}

/** Which template files make up each style. [target path under team/, template path under templates/team/]. */
function manifest(style) {
  const common = [
    ['todos.md', 'common/todos.md'],
    ['for-owner.md', 'common/for-owner.md'],
    ['log.md', 'common/log.md'],
    ['roles/README.md', 'common/roles/README.md'],
    ['roles/chief-of-staff.md', 'common/roles/chief-of-staff.md'],
    ['schedule/work-session.md', 'common/schedule/work-session.md'],
    ['schedule/checkup.md', 'common/schedule/checkup.md'],
  ];
  const planned = [
    ['priorities.md', 'common/priorities.md'],
    ['numbers.md', 'common/numbers.md'],
    ['issues.md', 'common/issues.md'],
  ];
  const own = (names) => names.map((n) => [n, `${style}/${n}`]);
  if (style === 'weekly') {
    return [
      ...own(['CONTEXT.md', 'START-HERE.md', 'plan.md']),
      ...planned,
      ...common,
      ...own([
        'meetings/README.md',
        'schedule/README.md',
        'schedule/kickoff.md',
        'schedule/weekly-meeting.md',
        'schedule/quarterly-planning.md',
        'reports/README.md',
      ]),
    ];
  }
  if (style === 'growth') {
    return [
      ...own(['CONTEXT.md', 'START-HERE.md', 'plan.md', 'money.md']),
      ...planned,
      ...common,
      ...own([
        'meetings/README.md',
        'schedule/README.md',
        'schedule/kickoff.md',
        'schedule/daily-check-in.md',
        'schedule/weekly-meeting.md',
        'schedule/monthly-review.md',
        'schedule/quarterly-planning.md',
        'reports/README.md',
      ]),
    ];
  }
  if (style === 'goals') {
    return [
      ...own(['CONTEXT.md', 'START-HERE.md', 'goals.md']),
      ...common,
      ...own([
        'meetings/README.md',
        'schedule/README.md',
        'schedule/kickoff.md',
        'schedule/weekly-check-in.md',
        'schedule/quarterly-reset.md',
        'reports/README.md',
      ]),
    ];
  }
  throw new Error(`Unknown team style: ${style}`);
}

/** The files a team of this style must have. Used by the doctor. */
export function teamFileList(style, departments = []) {
  return [
    ...manifest(style).map(([target]) => `team/${target}`),
    ...departments.map((d) => `team/roles/${d}-lead.md`),
  ];
}

const cache = new Map();
async function readTemplate(rel) {
  if (!cache.has(rel)) {
    cache.set(rel, await fs.readFile(fileURLToPath(new URL(rel, TEMPLATE_ROOT)), 'utf8'));
  }
  return cache.get(rel);
}

/** Replace every {{name}}. An unknown placeholder is a bug in a template, so it throws. */
export function fill(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in vars)) throw new Error(`Template placeholder {{${key}}} has no value`);
    return vars[key];
  });
}

function styleVars(style) {
  if (style === 'goals') {
    return {
      workWhen: 'weekdays, in the morning',
      planFiles: '`../goals.md`',
      planThing: 'a measure',
      stuckRule:
        'Something stuck for a week gets a new owner or date, or goes on `../for-owner.md` when only the owner can clear it.',
    };
  }
  return {
    workWhen: style === 'growth' ? 'weekdays, right after the daily check-in' : 'weekdays, in the morning',
    planFiles: '`../priorities.md`',
    planThing: 'a quarterly priority',
    stuckRule: 'Something stuck for a week goes on `../issues.md`.',
  };
}

/**
 * Build every file of the team layer.
 * @returns {Promise<{files: Array<[string, string]>, dirs: string[]}>} paths are relative to the workspace root
 */
export async function teamFiles(config) {
  const style = config.team.style;
  if (style === 'none') return { files: [], dirs: [] };

  const def = TEAM_STYLES[style];
  const roles = roleList(config);
  const date = config.team.added || today();
  const q = quarterInfo(date);
  const hasFinance = config.departments.includes('finance');

  const vars = {
    npx: RUN,
    owner: config.owner || 'the owner',
    Owner: config.owner || 'The owner',
    company: config.company.name,
    description: config.company.description,
    date,
    year: String(q.year),
    quarter: q.label,
    quarterEnd: q.end,
    styleName: def.name,
    moneyOwner: hasFinance ? 'the Finance Lead' : 'the Chief of Staff',
    roleRows: roles
      .map((r) => `| ${r.title} | ${r.heldBy} | ${r.answersFor} | ${r.file ? `\`${r.file}\`` : ''} |`)
      .join('\n'),
    roleSummaryRows: roles.map((r) => `| ${r.title} | ${r.heldBy} | ${r.job} |`).join('\n'),
    ...styleVars(style),
  };

  const files = [];
  for (const [target, source] of manifest(style)) {
    files.push([`team/${target}`, fill(await readTemplate(`team/${source}`), vars)]);
  }

  const leadTemplate = await readTemplate('team/common/roles/_lead.md');
  for (const role of roles.filter((r) => r.kind === 'lead')) {
    files.push([
      `team/roles/${role.file}`,
      fill(leadTemplate, {
        ...vars,
        roleTitle: role.title,
        dept: role.dept,
        roleJob: role.preset.job,
        roleDuties: role.preset.duties.map((d, i) => `${i + 1}. ${d}`).join('\n'),
        roleNumbers: role.preset.numbers.map((n) => `- ${n}`).join('\n'),
      }),
    ]);
  }

  return { files, dirs: ['team/reports/output', 'team/archive'] };
}

/** The workspace checkup guide. Every install gets it, with or without a team. */
export async function checkupFile() {
  return ['_system/checkup.md', fill(await readTemplate('system/checkup.md'), { npx: RUN })];
}

/** The setup steps that wait for the owner, and how the AI offers them. Every install gets it. */
export async function setupFile() {
  return ['_system/setup.md', fill(await readTemplate('system/setup.md'), { npx: RUN })];
}

const BLOCK_START = '<!-- ownerfold:team:start -->';
const BLOCK_END = '<!-- ownerfold:team:end -->';

/** The section of AGENTS.md that tells any AI the team exists and where to go. */
export function agentsTeamBlock(config) {
  const style = config.team.style;
  if (style === 'none') return '';
  const def = TEAM_STYLES[style];
  const owner = config.owner || 'The owner';
  const weekly =
    style === 'goals'
      ? ['"Run the weekly check-in"', '`team/schedule/weekly-check-in.md`']
      : ['"Run the weekly meeting"', '`team/schedule/weekly-meeting.md`'];
  return `${BLOCK_START}
## The team

This workspace has an AI team (style: ${def.name}). ${owner} sets the direction and makes the decisions. A Chief of Staff and one lead for each area do the rest. For anything about the team, start at \`team/CONTEXT.md\`.

| When the owner says... | Do this |
|------------------------|---------|
| "Run the team kickoff" | Follow \`team/schedule/kickoff.md\` |
| "Set up the team schedule" | Follow \`team/schedule/README.md\` |
| ${weekly[0]} | Follow ${weekly[1]} |
| "Run the work session", or any other job by name | Follow the matching file in \`team/schedule/\` |
| "How are we doing?", "Show me this week's brief" or "What is waiting on me?" | Read \`team/CONTEXT.md\` (Task → load) and answer from the files it names |
| Gives a role some work | Add a to-do for that role in \`team/todos.md\`, then do it as that role if it is held by AI |
| Asks for a report or a page | Follow \`team/reports/README.md\` |
| "Run a checkup" | Follow \`team/schedule/checkup.md\` |
| "Change the team style" | Follow "Change the style" in \`team/START-HERE.md\` |

The owner's guide to the team is \`team/START-HERE.md\`.
${BLOCK_END}
`;
}

function inspectTeamBlock(text) {
  const markerLines = [];
  let fence = '';
  let offset = text.startsWith('\uFEFF') ? 1 : 0;
  for (const raw of text.slice(offset).split('\n')) {
    const line = raw.replace(/\r$/, '');
    const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (match && match[1][0] === fence[0] && match[1].length >= fence.length && !match[2].trim()) {
        fence = '';
      }
    } else if (match && (match[1][0] === '~' || !match[2].includes('`'))) {
      fence = match[1];
    } else if (line.includes(BLOCK_START) || line.includes(BLOCK_END)) {
      markerLines.push({ line, offset });
    }
    offset += raw.length + 1;
  }
  if (!markerLines.length) return { state: 'absent', fence };
  const complete = markerLines.length === 2 && markerLines[0].line === BLOCK_START && markerLines[1].line === BLOCK_END;
  if (!complete) return { state: 'damaged', fence };
  const start = text.indexOf('\n', markerLines[0].offset) + 1;
  const end = markerLines[1].offset;
  const style = /\(style: (\w+)\)/i.exec(text.slice(start, end))?.[1].toLowerCase();
  return { state: 'present', start, end, style };
}

/** Both markers must be unique, on their own lines and in order outside code fences. */
export function teamBlockState(text) {
  return inspectTeamBlock(text).state;
}

export function teamBlockStyle(text) {
  return inspectTeamBlock(text).style;
}

export function withTeamBlock(agentsText, block) {
  const { state, fence, style, start, end } = inspectTeamBlock(agentsText);
  const newline = agentsText.includes('\r\n') ? '\r\n' : '\n';
  if (state === 'present' && style && style !== teamBlockStyle(block)) {
    const body = block.slice(block.indexOf('\n') + 1, block.lastIndexOf(BLOCK_END));
    return agentsText.slice(0, start) + body.replace(/\r?\n/g, newline) + agentsText.slice(end);
  }
  if (state !== 'absent') return agentsText;
  const separator = agentsText.endsWith('\n') ? newline : newline.repeat(2);
  const closeFence = fence ? fence + newline.repeat(2) : '';
  return agentsText + separator + closeFence + '---' + newline.repeat(2) + block.replace(/\r?\n/g, newline);
}

export const TEAM_BLOCK_MARKERS = { start: BLOCK_START, end: BLOCK_END };
