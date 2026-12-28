#!/usr/bin/env node
// Waits up to 30 attempts for the local SpacetimeDB to answer.
//
// A Node script, not an inline shell loop: pnpm runs package scripts through
// cmd.exe on Windows, which has no `until`, `sleep` or `$((…))`.

import { setTimeout as sleep } from 'node:timers/promises';

for (let attempt = 0; attempt < 30; attempt++) {
  try {
    const response = await fetch('http://localhost:3000/v1/identity', {
      method: 'POST',
      signal: AbortSignal.timeout(2000),
    });
    if (response.ok) process.exit(0);
  } catch {
    // Not accepting connections yet.
  }
  await sleep(1000);
}

console.error('SpacetimeDB did not become ready in time');
process.exit(1);
