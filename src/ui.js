// Terminal output without dependencies: color that respects NO_COLOR and
// non-terminal output, and a plain line-by-line question helper.

import readline from 'node:readline';

/** Should we print ANSI color? Follows https://no-color.org and common practice. */
export function colorEnabled(env = process.env, stream = process.stdout) {
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== '') return false;
  if (env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== '' && env.FORCE_COLOR !== '0') return true;
  if (env.TERM === 'dumb') return false;
  return Boolean(stream && stream.isTTY);
}

const CODES = {
  bold: [1, 22],
  dim: [2, 22],
  red: [31, 39],
  green: [32, 39],
  yellow: [33, 39],
  cyan: [36, 39],
  gray: [90, 39],
};

/** `c.red('text')`, `c.bold('text')` and so on. Plain text when color is off. */
export const c = Object.freeze(
  Object.fromEntries(
    Object.entries(CODES).map(([name, [open, close]]) => [
      name,
      (text, stream) => (colorEnabled(process.env, stream) ? `\x1b[${open}m${text}\x1b[${close}m` : String(text)),
    ])
  )
);

/** Thrown when interactive setup is cancelled. */
export class Cancelled extends Error {
  constructor() {
    super('Cancelled');
    this.name = 'Cancelled';
  }
}

/**
 * Open a question session on the terminal. Returns `{ ask, close }`.
 * `ask(question, { def })` resolves with the trimmed answer, or `def` on Enter.
 */
export function openPrompt(input = process.stdin, output = process.stdout) {
  const rl = readline.createInterface({ input, output, crlfDelay: Infinity });
  const queue = [];
  let pending = null;
  let closed = false;

  const close = () => {
    queue.length = 0;
    rl.close();
  };
  rl.on('SIGINT', close);
  rl.on('close', () => {
    closed = true;
    pending?.reject(new Cancelled());
    pending = null;
  });
  rl.on('line', (line) => {
    if (closed) return;
    if (pending) {
      pending.resolve(line);
      pending = null;
    } else {
      queue.push(line);
    }
  });

  const ask = async (question, { def = '' } = {}) => {
    if (!queue.length && closed) throw new Cancelled();
    const hint = def ? ` ${c.dim(`[${def}]`, output)}` : '';
    const prompt = `  ${question}${hint} `;
    const answer = queue.length ? queue.shift() : new Promise((resolve, reject) => {
      pending = { resolve, reject };
    });
    if (closed) {
      output.write(prompt);
    } else {
      rl.setPrompt(prompt);
      rl.prompt();
    }
    return (await answer).trim() || def;
  };

  return { ask, close };
}

/** Parse a yes/no answer. Empty input uses the default. Invalid input returns null. */
export function parseYesNo(answer, def = false) {
  const a = String(answer || '').trim().toLowerCase();
  if (!a) return def;
  if (['y', 'yes', 'yeah', 'yep', 'sure', 'ok', 'okay'].includes(a)) return true;
  if (['n', 'no', 'nope'].includes(a)) return false;
  return null;
}

const permissionError = ['Permission denied', 'Check the path permissions or choose a path you can access.'];
export const MISSING_WORKING_FOLDER =
  'The folder you are in no longer exists. Open a new terminal in an existing folder.';
const FS_ERRORS = new Map([
  ['EACCES', permissionError],
  ['EPERM', permissionError],
  ['ENOTDIR', ['A parent is a file', 'Use a directory for each parent of the path.']],
  ['ENAMETOOLONG', ['The path is too long', 'Shorten the path or its longest name.']],
  ['EEXIST', ['An item already exists', 'Move the item blocking this path or use a different output folder.']],
  ['EROFS', ['The filesystem is read-only', 'Choose a writable location.']],
]);

export function singleLine(value, replacement = ' ') {
  return String(value).replace(/[\p{Cc}\u2028\u2029]/gu, replacement);
}

export function quotePath(value) {
  const escaped = singleLine(value, (character) =>
    `\\u${character.codePointAt(0).toString(16).padStart(4, '0')}`
  );
  return `"${escaped.replaceAll('"', "'")}"`;
}

export function filesystemError(error) {
  for (const err of [error, error?.cause]) {
    if (err?.code === 'ENOENT' && err.syscall === 'uv_cwd') {
      return MISSING_WORKING_FOLDER;
    }
    if (err?.code === 'ELOOP') return 'That path is a link that points back to itself.';
    const message = FS_ERRORS.get(err?.code);
    if (!message) continue;
    const [problem, hint] = message;
    const target = err.path ? ` at ${quotePath(err.path)}` : '';
    return `${problem}${target}. ${hint}`;
  }
  return null;
}

/** Split "a, b; c" into a clean list. */
export function parseList(answer) {
  return String(answer || '')
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}
