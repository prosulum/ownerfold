#!/usr/bin/env node
import { main } from '../src/cli.js';
import { c, Cancelled, filesystemError } from '../src/ui.js';

// `ownerfold --help | head` closes the pipe early; exit quietly instead of crashing.
process.stdout.on('error', (err) => {
  if (err && err.code === 'EPIPE') process.exit(0);
  process.exitCode = 1;
});

main(process.argv.slice(2))
  .then((code) => {
    if (typeof code === 'number' && code !== 0) process.exitCode = code;
  })
  .catch((err) => {
    // Prompt cancellation always occurs before writes.
    if (err instanceof Cancelled) {
      console.log(c.gray('\n  Cancelled. Nothing was written.\n'));
      process.exitCode ??= 130;
      return;
    }
    const message = err.code ? filesystemError(err) || 'Could not finish this command. Check the path and its permissions.' : err.message;
    console.error(c.red('\n  Error: ', process.stderr) + message + '\n');
    process.exitCode = 1;
  });
