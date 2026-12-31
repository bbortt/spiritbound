// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 Timon Borter. See LICENSE at the repository root.

/**
 * Publishes the bundled module to a local or CI SpacetimeDB instance as an
 * identity this script mints, and writes that identity's token next to the
 * bundle.
 *
 * The published module records whoever publishes it as its owner (`init`'s
 * sender is the database's owner), and the test-shaped reducers require that
 * owner. `spacetime publish --anonymous` mints an identity nobody keeps, so the
 * integration suite could never act as the owner; publishing over the same HTTP
 * route the CLI uses lets the suite hold the token instead.
 *
 * Never used against maincloud: production publishes with the CLI, from a real
 * logged-in identity, so the owner there is a person and not a test fixture.
 */

import { writeFile, readFile } from 'node:fs/promises';

const HOST = process.env.SPACETIME_HOST ?? 'http://127.0.0.1:3000';

// Loopback only, deliberately without an override. The owner this mints is a
// throwaway: publishing a real database with it would hand ownership to a token
// that lives in `dist/` until the next run, and nothing could administer that
// database afterwards. Production publishes with the CLI, as a logged-in
// person (`spacetime:publish`).
const host = new URL(HOST);
if (host.hostname !== '127.0.0.1' && host.hostname !== 'localhost') {
  throw new Error(
    `refusing to publish to ${host.host}: this script mints a throwaway owner ` +
      'and is for a local or CI instance only. Publish a real database with ' +
      '`pnpm run spacetime:publish`.',
  );
}
const DB = process.env.SPACETIME_DB ?? 'spiritbound';
const BUNDLE = 'spacetimedb/dist/bundle.js';
const OWNER_FILE = 'spacetimedb/dist/owner-identity.json';

async function mintIdentity() {
  const res = await fetch(`${HOST}/v1/identity`, { method: 'POST' });
  if (!res.ok)
    throw new Error(
      `minting an identity failed: HTTP ${res.status} ${await res.text()}`,
    );
  return await res.json();
}

async function publish(owner, module) {
  // PUT with the name in the path, which is what registers the name as a
  // domain: `POST /v1/database?name=...` creates the database but leaves it
  // reachable only by identity, and every later call by name then answers
  // "`spiritbound` not found".
  //
  // `host_type=Js` is what the CLI's unstable `-j` flag sends; the route
  // otherwise reads the body as WebAssembly and fails on the magic number.
  const url = `${HOST}/v1/database/${encodeURIComponent(DB)}?host_type=Js`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${owner.token}`,
      'Content-Type': 'application/octet-stream',
    },
    body: module,
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`publish failed: HTTP ${res.status} ${body}`);
  return body;
}

const module = await readFile(BUNDLE);
const owner = await mintIdentity();
const result = await publish(owner, module);
await writeFile(OWNER_FILE, JSON.stringify(owner, null, 2));
console.log(`[publish] ${DB} published to ${HOST} as ${owner.identity}`);
console.log(`[publish] ${result}`);
console.log(`[publish] owner token written to ${OWNER_FILE}`);
