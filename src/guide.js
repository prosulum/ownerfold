// `ownerfold guide` prints the setup guide an owner's AI assistant follows.
//
// The guide ships inside the package, so the instructions an AI reads are the
// ones that match this version of the command.

import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { exampleConfig } from './config.js';
import { RUN } from './help.js';
import { TEAM_STYLES, fill } from './team.js';

function stylesSection() {
  return Object.values(TEAM_STYLES)
    .map((s) =>
      [
        `### ${s.name} (\`${s.id}\`)`,
        '',
        s.line,
        '',
        `- **Best for:** ${s.bestFor}`,
        ...s.benefits.map((b) => `- ${b}`),
        `- **The owner's time:** ${s.ownerTime}.`,
      ].join('\n')
    )
    .join('\n\n');
}

/** The full guide as Markdown. */
export async function setupGuide() {
  const template = await fs.readFile(
    fileURLToPath(new URL('../templates/guide.md', import.meta.url)),
    'utf8'
  );
  return fill(template, {
    npx: RUN,
    styles: stylesSection(),
    example: JSON.stringify({ ...exampleConfig(), team: { style: 'weekly' } }, null, 2),
  });
}
