#!/usr/bin/env node
// Fails if `client/src/generated` is not exactly what `spacetime:generate`
// writes for the current module, so a binding that drifted from the module
// cannot reach a green branch.
//
// Two things make this more than `generate && git diff`:
//
//   - The generator runs in a container that is neither root nor this
//     checkout's owner, so the directory has to be made writable first.
//     A file that container creates belongs to it and cannot be reformatted
//     here, so a binding missing from the commit is reported before prettier
//     reaches it — and untracked is also the one case a diff against the
//     index does not show.
//   - The generator emits double quotes where the repo stores prettier's
//     single quotes, so the output is formatted before the diff.
//
// The modes it borrows are put back afterwards: later steps mount the whole
// workspace into a container, and nothing here should leave it world-writable.

import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const GENERATED = 'client/src/generated';

function modes(dir) {
  const recorded = [[dir, statSync(dir).mode & 0o777]];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) recorded.push(...modes(full));
    else recorded.push([full, statSync(full).mode & 0o777]);
  }
  return recorded;
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const outcome =
      result.status === null
        ? `was killed by ${result.signal ?? 'a signal'}`
        : `exited ${result.status}`;
    const failure = new Error(`${command} ${args.join(' ')} ${outcome}`);
    failure.status = result.status ?? 1;
    throw failure;
  }
}

let borrowed = [];
let status = 0;

try {
  borrowed = modes(GENERATED);
  run('chmod', ['-R', 'a+rwX', GENERATED]);
  run('pnpm', ['spacetime:generate']);

  const missing = execFileSync(
    'git',
    ['ls-files', '--others', '--exclude-standard', '--', GENERATED],
    { encoding: 'utf8' },
  ).trim();

  if (missing !== '') {
    console.error(
      'ensure-generated-bindings: bindings written but never committed:',
    );
    console.error(missing);
    status = 1;
  } else {
    run('pnpm', ['exec', 'prettier', '--write', GENERATED]);
    run('git', ['diff', '--exit-code', '--', GENERATED]);
  }
} catch (error) {
  console.error(`ensure-generated-bindings: ${error.message}`);
  status = error.status ?? 1;
} finally {
  for (const [file, mode] of borrowed) {
    try {
      chmodSync(file, mode);
    } catch {
      // A file the container created is not ours to hand back.
    }
  }
}

process.exit(status);
