// All workspace file generators. Each function takes a config object and returns a string.

import { slugify, today } from './config.js';
import { titleFromSlug } from './team.js';

const toTitle = titleFromSlug;

// Hosting pages and every mention of them exist only when the owner said there is a server.
const hasInfra = (config) => Boolean(config.infra && (config.infra.hasVps || config.infra.hasLocalServer));

// Tree rows for the map: the last row of a group closes it.
const treeRows = (names) =>
  names.map((n, i) => `│   ${i === names.length - 1 ? '└──' : '├──'} ${n}/`).join('\n');

// The on-disk filename for the local-server infra doc. Must match scaffold.js.
const localServerFile = (config) =>
  (slugify(config.infra.localServerName) || 'local-server') + '.md';

// ─── AGENTS.md (the map) ─────────────────────────────────────────────────────

const DEPT_NAV = {
  marketing: 'Write marketing copy or campaigns',
  sales: 'Work on a sales process or pipeline',
  operations: 'Design a workflow or write a process',
  finance: 'Work on the numbers, invoices or reports',
  hr: 'Hire, onboard or write a people policy',
  'customer-success': 'Help or keep a customer',
};

function keepingSection({ sync, git, gitInside } = {}) {
  if (sync) {
    const service = sync === 'a sync app' ? 'the sync app' : sync;
    const gitHabit = gitInside
      ? '\n- This folder is also a git repository, and the two do not mix well in one folder. Follow "Git and sync together" in `_system/checkup.md`, then replace this line as that page says.'
      : '';
    return `

## This folder syncs

${sync === 'a sync app' ? 'A sync app' : sync} keeps this folder the same on every device you use. Three habits keep it clean.

- Code lives outside this folder. Put a code repository in a folder ${service} does not carry, such as a code folder in your home folder, push it to a place online where code is kept, such as GitHub, and write where it is in that project's \`CONTEXT.md\`.
- One device writes at a time. Read a file again right before you change it, so a change from the other computer is never written over. Run scheduled jobs on one computer only.
- Before you work on a file, look beside it for a second copy. Its name gains "conflicted copy", "sync-conflict", a computer's name, or a single digit such as "plan 2" or "plan (1)". Merge it first, as "Duplicate files" in \`_system/checkup.md\` says.${gitHabit}`;
  }
  if (git) return `

## This folder is in git

- When the repository has a remote, start each session with \`git pull\`.
- End each piece of work with a commit of the files you changed in this folder, with a message that says what changed, then \`git push\` when there is a remote.
- If a pull or a push reports a conflict, keep every line from both versions, finish the merge, and tell the owner in one sentence what you combined. Ask only when both versions changed the same line.`;
  return '';
}

export function generateAgentsMd(config, keeping) {
  const { company, departments, products } = config;
  const hasTeam = config.team && config.team.style !== 'none';
  const infra = hasInfra(config);
  const deptRows = departments.length
    ? treeRows(departments)
    : '│   └── (add an area by creating a folder with a CONTEXT.md)';
  const productRows = products.length
    ? treeRows(products.map(p => p.slug))
    : '│   └── (add products as you build them)';

  const navRows = [
    '| **Capture scattered thoughts or voice notes** | Paste them here. I route and file them (see Update protocol) |',
    '| **Create a new project** | Say: "New project: [description]" |',
    ...departments.map(d =>
      `| **${Object.hasOwn(DEPT_NAV, d) ? DEPT_NAV[d] : `Work on ${toTitle(d)}`}** | \`departments/${d}/CONTEXT.md\` |`
    ),
    ...products.map(p => `| **Work on the ${p.name} product** | \`products/${p.slug}/CONTEXT.md\` |`),
  ].join('\n');

  const infraSection = infra ? `
## Devices & sync

| Device | Role | Sync |
|--------|------|------|
| Primary machine | Day-to-day work | [TBD: how this folder is synced or backed up] |${config.infra.hasVps ? `\n| VPS (${config.infra.vpsHost || 'TBD'}) | Hosting for web apps | [TBD] |` : ''}${config.infra.hasLocalServer ? `\n| ${config.infra.localServerName || 'Local Server'} | [TBD: what runs on it] | [TBD] |` : ''}

---
` : '';

  return `# ${company.name}: Workspace Map

## What this is

${company.description}${company.tagline ? `\n\n*${company.tagline}*` : ''}
${config.owner ? `\n**Owner:** ${config.owner}\n` : ''}
This folder is the map of ${company.name} for any AI tool. An agent reads \`CONTEXT.md\` to find the right workspace, loads only what that workspace names, does its work, and reports.

**How to work:** act on routine work without asking for approval, then report what you did. Ask the owner for any name, price, date or policy these files do not hold, and when a rule in this workspace says a decision is theirs.

**Setup:** when the owner is in the conversation, open \`_system/setup.md\` before you end your first reply and do what it says. It names the one setup step to offer next, or tells you to say nothing. Skip this in a scheduled job.${keepingSection(keeping)}

---

## Folder structure

\`\`\`
workspace/
├── AGENTS.md                       ← You are here (always loaded)
├── CLAUDE.md, GEMINI.md            ← One-line pointers to AGENTS.md
├── CONTEXT.md                      ← Which folder handles which task
├── PROJECT-REGISTRY.md             ← Index of all projects
│
├── company/                        ← Evergreen company knowledge
│   ├── CONTEXT.md
│   ├── voice-brand.md              ← Brand voice, tone, messaging rules
│   ├── products.md                 ← Product catalog
│   └── sop-sources.md              ← Where your team's written processes live
│
├── departments/                    ← One workspace per area of the business
${deptRows}
│
├── products/                       ← Product-specific workspaces
${productRows}
│
├── projects/                       ← Time-bounded work, one folder each
│
${hasTeam ? '├── team/                           ← Your AI team: roles, plan, schedule, reports\n│\n' : ''}└── _system/                        ← ${infra ? 'Setup steps, templates, checkup, hosting notes' : 'Setup steps, project templates and the checkup'}
    ├── CONTEXT.md
    ├── setup.md
    ├── checkup.md
${infra ? '    ├── infra/\n' : ''}${config.infra.hasVps ? `    │   ${config.infra.hasLocalServer ? '├──' : '└──'} vps.md\n` : ''}${config.infra.hasLocalServer ? `    │   └── ${localServerFile(config)}\n` : ''}    └── templates/
        ├── biz-initiative/
        ├── process/
        └── product-build/
\`\`\`

---

## Quick navigation

| Want to... | Go here |
|------------|---------|
${navRows}
| **Find or draft a written process (SOP)** | \`company/sop-sources.md\` (where they live; draft new ones in \`projects/\`) |
| **See every project** | \`PROJECT-REGISTRY.md\` |
| **Check that this workspace is healthy** | \`_system/checkup.md\` |
${infra ? '| **Check or update hosting and servers** | `_system/CONTEXT.md` |\n' : ''}
---

## New project creation

When the owner says **"New project: [description]"**:
1. Work out the type, the department, and a short folder name in lowercase with hyphens. The types:
   - \`biz-initiative\`: anything with an end date that is not a product, such as a campaign, a launch, an event or a hire
   - \`process\`: writing down how a job gets done so someone else can do it
   - \`product-build\`: making or changing something the business sells
2. Create \`projects/[name]/\` with a copy of the matching \`CONTEXT.md\` from \`_system/templates/\`, plus an assets folder and an output folder
3. Fill in that copy from what the owner said: the goal, the description, and what done looks like
4. Add a row to \`PROJECT-REGISTRY.md\`
5. Report what was created

---

## Naming conventions

| Content Type | Pattern | Example |
|-------------|---------|---------|
| Project folders | \`[name]/\` | q2-newsletter-campaign/ |
| Deliverables | \`[name]-v[n].[ext]\` | onboarding-guide-v2.docx |
| Process drafts (in \`projects/\`) | \`sop-[process].md\` | sop-client-onboarding.md |
| Newsletters | \`[YYYY-MM-DD]-[name].md\` | 2026-03-10-launch-week.md |
| Social posts | \`[platform]-[name].md\` | linkedin-launch-announce.md |

**Statuses:** \`draft\` → \`review\` → \`final\`

---

## Load only what the task needs

Each folder stands on its own. Reading less keeps answers fast, keeps the cost down and keeps one area's details out of another's work.

Start at \`CONTEXT.md\`. It names the folder for the task, and that folder's own CONTEXT.md names the files to open. Two rules hold everywhere:

- Anything a customer will read uses \`company/voice-brand.md\`.
- Anything about a product or service also uses \`company/products.md\`.
${infra ? '- Hosting or server work uses `_system/infra/`.\n' : ''}
---
${infraSection}
## Update protocol

The workspace keeps itself current. When given unstructured input (voice notes, brain dumps, scattered thoughts):

### Routing table

| Information Type | Update These Files |
|-----------------|-------------------|
| Brand voice, tone, audience, messaging | \`company/voice-brand.md\` |
| Product description, features, positioning | \`company/products.md\` |
| How a department functions | \`departments/[dept]/CONTEXT.md\` |
| A new written process for the team | Draft it in \`projects/\` for the owner to move into the team's process library, then list its location in \`company/sop-sources.md\` |
| New product or major tool | \`company/products.md\` + \`products/[name]/CONTEXT.md\` |
| A new area of the business | \`departments/[name]/CONTEXT.md\`, plus a row in \`CONTEXT.md\` |
${infra ? '| Hosting, server or tech changes | `_system/infra/` files |\n' : ''}| New project need | Start the New project flow (see above) |

### Steps
1. **Parse:** extract the key facts, discard filler words
2. **Route:** identify which file or files this belongs in
3. **Edit only what changed:** fill \`[TBD]\` placeholders and keep everything already written
4. **Propagate:** if the update affects other files, update those too
5. **Report:** tell the owner what changed and where (no need to ask first)
`;
}

// ─── CONTEXT.md (root task router) ───────────────────────────────────────────

export function generateContextMd(config) {
  const { company, departments, products } = config;
  const infra = hasInfra(config);
  const productRows = products.map(p =>
    `\n| ${p.name} product work | \`products/${p.slug}/CONTEXT.md\` | What that file names for the task |`
  ).join('');
  const teamRow = config.team && config.team.style !== 'none'
    ? '\n| Anything about the team: meetings, priorities, numbers, roles, reports | `team/CONTEXT.md` | Only what it names |'
    : '';
  const deptRows = departments.map(d =>
    `| ${toTitle(d)} work | \`departments/${d}/CONTEXT.md\` | What that file names for the task |`
  ).join('\n');

  return `# ${company.name}: Where Each Task Goes

Read this at the start of every session to find the right folder for the task.

---

## Task → workspace

| Task | Load | Also Load |
|------|------|-----------|
| Unstructured voice or text input | Stay here and run the Update protocol in \`AGENTS.md\` | Nothing |
| New project | Stay here and run the New project flow in \`AGENTS.md\` | \`_system/templates/\` |
| Company voice or brand | \`company/CONTEXT.md\` | \`company/voice-brand.md\` |
| Product info | \`company/CONTEXT.md\` | \`company/products.md\` |
${deptRows}${productRows}${teamRow}
| Workspace checkup | \`_system/checkup.md\` | Nothing |
${infra ? '| Hosting, servers or deployment | `_system/CONTEXT.md` | The relevant `_system/infra/` file |\n' : ''}
---

## Which way knowledge flows

\`\`\`
company/ (brand + products)
    ↓
departments/ (the work of each area)
    ↓
products/ (what you sell)${infra ? '\n    ↓\n_system/infra/ (host + deploy)' : ''}
\`\`\`

Each level reads from the ones above it. A department reads the company files it needs, and the company files stay free of department detail.

---

## Keep it light

- Open one department's CONTEXT.md: the one the task belongs to
- Open \`company/voice-brand.md\` only when writing
${infra ? '- Open `_system/infra/` only for hosting or deployment work\n' : ''}`;
}

// ─── PROJECT-REGISTRY.md ──────────────────────────────────────────────────────

export function generateProjectRegistry(config) {
  return `# Project Registry

Index of every project. A row is added when a project is created, and its status is updated when it ends.

| Project | Type | Department | Status | Path | Created | Notes |
|---------|------|-----------|--------|------|---------|-------|
`;
}

// ─── company/CONTEXT.md ───────────────────────────────────────────────────────

export function generateCompanyContextMd(config) {
  return `# Company Knowledge

## When to load what

| Task | Load | Skip |
|------|------|------|
| Writing copy or messaging | \`voice-brand.md\`, plus \`products.md\` when it mentions a product or service | Written processes |
| Answering a question about products or services | \`products.md\` | \`voice-brand.md\` |
| Writing about a business process | The team's written process for it (location in \`sop-sources.md\`) | Everything else |

---

## Folder contents

- \`voice-brand.md\`: How the business sounds and who it serves
- \`products.md\`: Product catalog, descriptions, positioning
- \`sop-sources.md\`: where the team's written processes (SOPs) live. Read them there; edit them only when asked

---

## SOP draft naming

When drafting a new written process for the team (in \`projects/\`): \`sop-[process].md\`, for example sop-client-onboarding.md. The owner moves it into the team's process library and lists it in \`sop-sources.md\`.
`;
}

// ─── company/voice-brand.md ───────────────────────────────────────────────────

export function generateVoiceBrand(config) {
  const { company } = config;
  return `# ${company.name}: Brand Voice & Messaging

**Last updated:** ${today()}

---

## Company overview

**What we do:** ${company.description}
${company.tagline ? `**Tagline:** ${company.tagline}` : '**Tagline:** [TBD]'}
**Industry:** ${company.industry || '[TBD]'}
**Website:** ${company.website || '[TBD]'}

---

## Brand voice

**Tone:** [TBD: for example professional but approachable, confident, direct]

**We sound like:** [TBD: describe the voice in 1 sentence]

**We never sound:** [TBD: what to avoid]

**Words we use:** [TBD]
**Words we avoid:** [TBD]

---

## Who we serve

- **Who:** [TBD]
- **Their problem:** [TBD]
- **What they want:** [TBD]

**Why they pick us:** [TBD]

Add a section here for anything else that shapes how the business sounds, such as a second audience or a rule for one channel.
`;
}

// ─── company/products.md ──────────────────────────────────────────────────────

export function generateProductsMd(config) {
  const { company, products } = config;

  const productSections = products.length
    ? products.map(p => `
## ${p.name}

**Folder:** \`products/${p.slug}/\`
**Description:** ${p.description || '[TBD]'}
**Status:** [TBD: for example active, in development, sunsetting]
**Target customer:** [TBD]
**Key differentiator:** [TBD]
**Pricing:** [TBD]
`).join('\n---\n')
    : `
## [Product Name]

**Folder:** \`products/[name]/\`
**Description:** [TBD]
**Status:** [TBD]
**Target customer:** [TBD]
**Key differentiator:** [TBD]
**Pricing:** [TBD]
`;

  return `# ${company.name}: Products & Services

**Last updated:** ${today()}

---
${productSections}
`;
}

// ─── departments/[dept]/CONTEXT.md ────────────────────────────────────────────

const DEPT_DETAILS = {
  marketing: {
    tasks: [
      ['Write copy or campaign content', '`company/voice-brand.md`, plus `company/products.md` when it is about a product', 'Everything else'],
      ['Research trends or competitors', 'None. Use web search', '`company/`'],
      ['Create social posts', '`company/voice-brand.md`, plus `company/products.md` when the post is about a product', 'Everything else'],
      ['Build a campaign plan', '`company/products.md`, `company/voice-brand.md`', 'Everything else'],
    ],
    tools: [
      ['Web search', 'Research, trends, what competitors are doing'],
      ['Documents', 'Written deliverables, campaign briefs'],
      ['Slides', 'Presentations and pitch decks'],
    ],
    goal: 'Generate awareness and qualified leads.',
  },
  sales: {
    tasks: [
      ['Write outreach or follow-up copy', '`company/voice-brand.md`, `company/products.md`', 'Everything else'],
      ['Build a sales process or playbook', '`company/products.md`', 'Everything else'],
      ['Research a prospect', 'None. Use web search', 'Everything else'],
      ['Create a proposal', '`company/products.md`, `company/voice-brand.md`', 'Everything else'],
    ],
    tools: [
      ['Web search', 'Prospect and company research'],
      ['Documents', 'Proposals, follow-up documents'],
    ],
    goal: 'Turn interested people into customers.',
  },
  operations: {
    tasks: [
      ['Design a workflow', 'One or two related written processes (see `company/sop-sources.md`)', 'Marketing and sales docs'],
      ['Write a process (SOP)', 'One or two related written processes (see `company/sop-sources.md`)', 'Everything else'],
      ['Prepare a deliverable', 'The files the task names', 'Everything else'],
      ['Review or revise a process (only when asked)', 'The process being revised', 'Everything else'],
    ],
    tools: [
      ['Documents', 'Formatted process docs'],
      ['PDFs', 'Final versions to send out'],
    ],
    goal: 'Design and document efficient processes.',
  },
  networking: {
    tasks: [
      ['Find networking events', 'None. Use web search', 'Everything else'],
      ['Write outreach messages', '`company/voice-brand.md`', 'Everything else'],
      ['Build a partnership plan', '`company/products.md`, `company/voice-brand.md`', 'Everything else'],
    ],
    tools: [
      ['Web search', 'Finding events, researching contacts'],
      ['Documents', 'Outreach templates, partnership plans'],
    ],
    goal: 'Build strategic relationships and partnerships.',
  },
  hr: {
    tasks: [
      ['Write a job posting', '`company/voice-brand.md`', 'Everything else'],
      ['Build a recruiting process', 'Related written processes (see `company/sop-sources.md`)', 'Everything else'],
      ['Draft a people policy', 'One or two related written processes (see `company/sop-sources.md`)', 'Everything else'],
    ],
    tools: [
      ['Documents', 'Job descriptions, people policies'],
    ],
    goal: 'Attract, hire, and retain great people.',
  },
  finance: {
    tasks: [
      ['Build a forecast or a budget', 'The figures the owner gives you or points to, and `company/products.md` for prices', 'Everything else'],
      ['Create a monthly report', 'The last report in `output/`, and the source the owner names for this month\'s figures', 'Everything else'],
      ['Write to a customer or a lender about money', '`company/voice-brand.md`', 'Everything else'],
    ],
    tools: [
      ['Spreadsheets', 'Forecasts, budgets, models'],
      ['Documents', 'Financial reports, summaries'],
    ],
    goal: 'Maintain financial clarity and health.',
  },
  'customer-success': {
    tasks: [
      ['Write to a customer', '`company/voice-brand.md`, plus `company/products.md` when it is about what they bought', 'Everything else'],
      ['Document a customer process', 'Related written processes (see `company/sop-sources.md`)', 'Everything else'],
      ['Build an onboarding flow', '`company/products.md`, `company/voice-brand.md`', 'Everything else'],
    ],
    tools: [
      ['Documents', 'Onboarding docs, customer guides'],
    ],
    goal: 'Make sure customers get the result they bought and stay.',
  },
  product: {
    tasks: [
      ['Define what a product needs to do', '`company/products.md`', 'Everything else'],
      ['Write product copy', '`company/voice-brand.md`, `company/products.md`', 'Everything else'],
      ['Plan a feature', '`company/products.md`, and that product\'s `products/[name]/CONTEXT.md`', 'Everything else'],
    ],
    tools: [
      ['Web search', 'Competitor and customer research'],
      ['Documents', 'Requirement docs, feature plans'],
    ],
    goal: 'Define and evolve the product.',
  },
  engineering: {
    tasks: [
      ['Build a feature', 'That product\'s `products/[name]/CONTEXT.md`', '`company/` and other departments'],
      ['Release an app', 'That product\'s `products/[name]/CONTEXT.md`. Its resources table says where it runs', '`company/`'],
      ['Review code or architecture', 'That product\'s `products/[name]/CONTEXT.md`', 'Everything else'],
    ],
    tools: [
      ['Web search', 'Library docs, API references'],
    ],
    goal: 'Build and maintain reliable software.',
  },
};

function getDefaultDeptDetails(dept) {
  return {
    tasks: [
      ['Day-to-day work in this area', 'The files in this folder that the task names', 'Everything else'],
      ['Writing anything a customer will read', '`company/voice-brand.md`, plus `company/products.md` when it is about a product', 'Everything else'],
    ],
    tools: [
      ['Documents', 'Written deliverables'],
      ['Web search', 'Research'],
    ],
    goal: `[TBD: define the goal for ${toTitle(dept)}]`,
  };
}

export function generateDeptContextMd(dept, config) {
  const details = Object.hasOwn(DEPT_DETAILS, dept) ? DEPT_DETAILS[dept] : getDefaultDeptDetails(dept);
  const infra = hasInfra(config);
  const tasks = infra && dept === 'engineering'
    ? [...details.tasks, ['Work on hosting or a server', 'The relevant file in `_system/infra/`', '`company/`']]
    : details.tasks;
  const taskRows = tasks.map(([task, load, skip]) =>
    `| ${task} | ${load} | ${skip} |`
  ).join('\n');
  const toolRows = details.tools.map(([tool, purpose]) =>
    `| ${tool} | ${purpose} |`
  ).join('\n');

  return `# ${toTitle(dept)}: Department Workspace

**Goal:** ${details.goal}

---

## Task → load

| Task | Load These | Skip These |
|------|-----------|-----------|
${taskRows}

---

## Folder structure

- \`assets/\`: Research, source materials, raw inputs
- \`output/\`: Finished deliverables (\`[name]-v[n].[ext]\`)

---

## Tools & outputs

| What | Use it for |
|------|---------|
${toolRows}

---

## Keep it light

- Work from this department's files. Each other department has its own CONTEXT.md
- From \`company/\`, open the files the table above names for the task
${infra ? '- Open `_system/infra/` only when the task involves hosting or a server\n' : ''}`;
}

// ─── products/[slug]/CONTEXT.md ───────────────────────────────────────────────

export function generateProductContextMd(product, config) {
  const infra = hasInfra(config);
  return `# ${product.name}: Product Workspace

**Description:** ${product.description || '[TBD]'}
**Status:** [TBD: planning / active / launched]

---

## Resources

Fill in the rows that fit this product and delete the rest.

| Resource | Details |
|----------|---------|
| Where customers buy it (page, listing or contact) | [TBD] |
| How it is delivered | [TBD] |
| Price and offers | See \`company/products.md\` |
| Where it is made or kept (a supplier, a shared folder, a code repository) | [TBD] |

---

## Task → load

| Task | Load These | Skip These |
|------|-----------|-----------|
| Planning what to offer or build next | \`company/products.md\`, and the newest plan in \`specs/\` | Everything else |
| Writing about this product | \`company/voice-brand.md\`, \`company/products.md\` | \`specs/\` |
| Delivering or supporting it | The team's written process for it (see \`company/sop-sources.md\`) | \`specs/\` |
| Making or changing it | \`specs/\` | \`company/\` |
${infra ? '| Putting it on a server | The relevant `_system/infra/` file | Everything else |\n' : ''}
---

## Folder structure

- \`specs/\`: the plans, one file per feature or part (\`[feature]-spec.md\`). Each opens with what it is for and why
- \`assets/\`: reference materials, designs, source files
- \`output/\`: finished pieces and release notes

---

## How work moves

1. Decide: start a file in \`specs/\` with the what and the why
2. Plan: add the details to that file
3. Make it. Software code lives in its own repository, outside this folder
4. Release it${infra ? '. Anything hosted follows the steps in `_system/infra/`' : ''}
5. Record: update the **Resources** table above
`;
}

// ─── _system/CONTEXT.md ───────────────────────────────────────────────────────

export function generateSystemContextMd(config) {
  const infra = hasInfra(config);
  const infraFiles = [];
  if (config.infra.hasVps) infraFiles.push('| Deploy or update a VPS app | `infra/vps.md` | Everything else |');
  if (config.infra.hasLocalServer) {
    infraFiles.push(`| ${config.infra.localServerName} tasks | \`infra/${localServerFile(config)}\` | Everything else |`);
  }
  const infraRows = infraFiles.length ? `${infraFiles.join('\n')}\n` : '';

  return `# System: ${infra ? 'Templates, Checkup and Hosting Notes' : 'Templates and Checkup'}

## When to load

| Task | Load These | Skip |
|------|-----------|------|
| Use a project template | \`templates/[type]/CONTEXT.md\` | Everything else |
| Run a workspace checkup | \`checkup.md\` | Everything else |
| Offer the next setup step | \`setup.md\` | Everything else |
${infraRows}
---

## Folder contents

- \`setup.md\`: the setup steps that wait for the owner, and how to offer them
- \`checkup.md\`: how to check that this workspace is healthy, and how to put that on a timer
- \`ownerfold.json\`: what was installed here (read by the \`ownerfold\` command)
- \`templates/\`: project type templates (biz-initiative, process, product-build)
${infra ? '- `infra/`: notes on where things are hosted (servers, always-on machines)\n' : ''}
---

## Keep it light

- Open \`_system/\` for ${infra ? 'hosting, template or checkup' : 'template or checkup'} work
- Company and department docs stay closed while you work here
`;
}

// ─── _system/infra/vps.md ────────────────────────────────────────────────────

export function generateVpsMd(config) {
  const { infra } = config;
  return `# VPS: Infrastructure Reference

**Host**: \`${infra.vpsHost || 'TBD'}\`
**SSH alias**: \`${infra.vpsSshAlias || 'TBD'}\` (config: \`~/.ssh/config\`)

---

## Deployed applications

| App | Domain | Internal Port | Stack | Directory |
|-----|--------|--------------|-------|-----------|
| (none yet: add as apps are deployed) | | | | |

---

## A starting deployment pattern

An example for a Docker app behind Nginx. Replace it with the way this server is really set up, so the next deployment follows what is written here.

\`\`\`bash
# 1. Create the app folder
mkdir -p ~/docker/[app-name] && cd ~/docker/[app-name]

# 2. Add docker-compose.yml, Dockerfile and .env

# 3. Start the containers
docker compose up -d

# 4. Save the Nginx config from the template below, then turn it on
sudo nano /etc/nginx/sites-available/[subdomain.yourdomain.com]
sudo ln -s /etc/nginx/sites-available/[subdomain.yourdomain.com] /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

# 5. Get the certificate. Certbot adds the HTTPS settings to the config for you
sudo certbot --nginx -d [subdomain.yourdomain.com]
\`\`\`

---

## Nginx config template

\`\`\`nginx
server {
    listen 80;
    server_name [subdomain.yourdomain.com];

    location / {
        proxy_pass http://127.0.0.1:[PORT];
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_cache_bypass \$http_upgrade;
    }
}
\`\`\`

---

## Running services

[TBD: list what runs on this server, for example the web server and each app's containers]

---

## Known issues

- (none yet: document as discovered)
`;
}

// ─── _system/infra/local-server.md ────────────────────────────────────────────

export function generateLocalServerMd(config) {
  const name = config.infra.localServerName || 'Local Server';
  return `# ${name}: Infrastructure Reference

**Role:** [TBD: what this machine is for, for example scheduled jobs or local development]
**Always on:** [TBD: yes or no]

---

## What runs here

| What | When it runs | Notes |
|------|--------------|-------|
| [TBD] | [TBD] | |

---

## Good to know

- [TBD: how to reach it and who looks after it]
`;
}

// ─── _system/templates/biz-initiative/CONTEXT.md ────────────────────────────

export function generateBizInitiativeTemplateMd() {
  return `# [PROJECT-NAME]: Business Initiative

**Type:** biz-initiative
**Department:** [DEPARTMENT]
**Created:** [YYYY-MM-DD]
**Status:** active
**Goal:** [1-sentence goal from project description]

---

## What this project is

[Full description from project creation prompt]

**Done looks like:** [what will be true when this project is finished]

---

## Task → load

| Task | Load These | Skip These |
|------|-----------|-----------|
| Research or planning | None. Use web search | \`company/\` unless writing copy |
| Writing deliverables | \`company/voice-brand.md\`, plus \`company/products.md\` when it is about a product | Everything else |
| Campaign assets | \`company/voice-brand.md\` | Everything else |
| Final review | \`company/voice-brand.md\`, and the goal and done line above | Everything else |

---

## Folder structure

- \`assets/\`: Research, source materials, raw inputs
- \`output/\`: Finished deliverables (naming: \`[name]-v[n].[ext]\`)

---

## Process

1. Check the goal and the done line above and fill any gap with the owner
2. Research: \`assets/\`
3. Create deliverables: working files or directly to \`output/\`
4. Review against the goal and the done line
5. Finalize: \`output/[name]-v[n].[ext]\`
6. Mark complete: update **Status** above + \`PROJECT-REGISTRY.md\`

`;
}

// ─── _system/templates/process/CONTEXT.md ────────────────────────────────────

export function generateProcessTemplateMd() {
  return `# [PROJECT-NAME]: Process

**Type:** process
**For:** [who will follow this process: a team, a role, a customer]
**Created:** [YYYY-MM-DD]
**Status:** active
**Goal:** [1-sentence goal]

---

## What this project is

[Full description from project creation prompt]

---

## Task → load

| Task | Load These | Skip These |
|------|-----------|-----------|
| Design the workflow | One or two written processes listed in \`company/sop-sources.md\`, for style | Everything else |
| Write the process | One or two written processes listed in \`company/sop-sources.md\`, for style | Everything else |
| Prepare the final version | The draft in this folder | Everything else |
| Review or revise | The process being revised | Everything else |

---

## Folder structure

- \`assets/\`: inputs, how it is done today, reference materials
- \`output/\`: finished processes (naming: \`sop-[process]-v[n].[ext]\`)

---

## Process

1. Check the goal and who it is for, above, and ask the owner what "done right" looks like
2. Gather inputs in \`assets/\`
3. Draft the process, one step per line, written for the person who will do it
4. Review it with the person who does the work today
5. Finalize in \`output/sop-[process]-v[n].[ext]\`
6. The owner moves it into the team's process library; list its location in \`company/sop-sources.md\`
7. Mark complete: update **Status** above and \`PROJECT-REGISTRY.md\`
`;
}

// ─── _system/templates/product-build/CONTEXT.md ──────────────────────────────

export function generateProductBuildTemplateMd(config) {
  const infra = hasInfra(config);
  return `# [PROJECT-NAME]: Product Build

**Type:** product-build
**Product:** [PRODUCT-NAME]
**Created:** [YYYY-MM-DD]
**Status:** planning
**Goal:** [1-sentence goal]

---

## What this project is

[Full description from project creation prompt]

---

## External resources

| Resource | Details |
|----------|---------|
| Code repository | [URL: add when created] |
| Database or backend | [add when created] |
| Where it is hosted | [domain: add when deployed] |
| Built with | [TBD: decide in specs] |

---

## Task → load

| Task | Load These | Skip These |
|------|-----------|-----------|
| Planning | \`company/products.md\` | \`specs/\` |
${infra ? '| Technical specs | The hosting notes, when this workspace keeps them (the map in `AGENTS.md` says where) | `company/` |\n' : ''}| Active development | \`specs/\` (this project) | \`company/\` |
${infra ? '| Release | The hosting notes, when this workspace keeps them | Everything else |\n' : ''}| Writing product copy | \`company/voice-brand.md\`, \`company/products.md\` | \`specs/\` |

---

## Folder structure

- \`specs/\`: technical specs, database design, API design (naming: \`[feature]-spec.md\`). Create the folder with the first spec
- \`assets/\`: Design mockups, reference materials
- \`output/\`: Build artifacts, deployment notes

---

## Build pipeline

1. Brief: the goal and description above (what and why)
2. Specs: \`specs/[feature]-spec.md\` (tech decisions)
3. Build: the code lives in its own repository, outside this folder
${infra ? '4. Release: follow the hosting notes when this workspace keeps them\n' : ''}${infra ? 5 : 4}. Document: update the **External resources** table above with live URLs
${infra ? 6 : 5}. Mark complete: update **Status** above + \`PROJECT-REGISTRY.md\`

`;
}

// ─── AGENTS.md pointers + SOP sources ───────────────────────────────────────

/** Tools that look for their own file name get a pointer to the one real map. */
export const AGENTS_POINTER = 'Read AGENTS.md first. It is the map for this folder.\n';

/** Claude Code imports a file named with @, so the map is loaded without a second read. */
export const CLAUDE_POINTER = `@AGENTS.md\n\n${AGENTS_POINTER}`;

export function generateSopSources() {
  return `# Where the Written Processes Live

Your written processes (SOPs) stay where your people already work, for example a shared drive, and this page lists where.
List each folder or document below. The AI reads them there to learn how the business works, through a
connector, a shared link or an exported copy you give it, and edits them only when you ask.

| SOP or folder | Location (link) |
|---------------|-----------------|
| | |
`;
}
