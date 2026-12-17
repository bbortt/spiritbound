#!/usr/bin/env node
// Fails if the pinned `clockworklabs/spacetime` image tag disagrees with the
// `spacetimedb` SDK version.
//
// The two are one unit: a module bundled by a newer SDK than the server
// running it is rejected at publish time as `invalid bsatn module def`.
// Dependabot bumps only the SDK — the tag lives in `run:` steps and npm
// scripts, which no ecosystem watches — so three workspace-dependency group
// PRs in a row failed this way before the check existed.
//
// Compared at major.minor: the SDK is pinned exactly but
// `spacetimedb/package.json` carries a patch range, and the image does not
// publish every SDK patch.

import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const IMAGE_TAG = /clockworklabs\/spacetime:v(\d+\.\d+)\.\S*/g;
const minor = (version) => version.match(/(\d+\.\d+)/)?.[1];

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
  .split('\n')
  .filter((f) => /\.(json|ya?ml|mjs|sh)$/.test(f));

const sdk = new Map();
const images = new Map();

for (const file of files) {
  const body = readFileSync(file, 'utf8');

  for (const [, tag] of body.matchAll(IMAGE_TAG)) {
    images.set(tag, (images.get(tag) ?? 0) + 1);
  }

  if (!file.endsWith('package.json')) continue;
  const pkg = JSON.parse(body);
  for (const field of ['dependencies', 'devDependencies']) {
    const range = pkg[field]?.spacetimedb;
    const version = range && minor(range);
    if (version) sdk.set(version, (sdk.get(version) ?? 0) + 1);
  }
}

const problems = [];
if (sdk.size === 0) problems.push('no `spacetimedb` dependency found');
if (images.size === 0)
  problems.push('no pinned `clockworklabs/spacetime:v…` tag found');
if (sdk.size > 1)
  problems.push(
    `SDK pinned at several versions: ${[...sdk.keys()].join(', ')}`,
  );
if (images.size > 1)
  problems.push(
    `image pinned at several tags: ${[...images.keys()].join(', ')}`,
  );

const [sdkVersion] = sdk.keys();
const [imageTag] = images.keys();
if (problems.length === 0 && sdkVersion !== imageTag)
  problems.push(
    `SDK is ${sdkVersion}.x but the image is pinned to v${imageTag}.x — ` +
      'bump the tag with the SDK, or publishing dies with `invalid bsatn ' +
      'module def`',
  );

if (problems.length > 0) {
  for (const problem of problems) {
    console.error(`ensure-spacetime-image-pin: ${problem}`);
  }
  process.exit(1);
}

console.error(
  `ensure-spacetime-image-pin: SDK ${sdkVersion}.x matches image v${imageTag}.x ` +
    `(${[...images.values()].reduce((a, b) => a + b, 0)} tag reference(s)).`,
);
