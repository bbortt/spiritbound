#!/usr/bin/env node
// Fails if any reference to the Keycloak image is unpinned, or if two
// references disagree.
//
// Sibling of `ensure-spacetime-image-pin.mjs`, but the invariant is a
// different one. There is no SDK to agree with here; what matters is that the
// reference is reproducible at all. Quay republishes a patch tag as rebuilds
// land beside it — `26.8.4` has been `26.8.4-0`, `-1` and `-2` in turn — so a
// tag-only pin silently changes the bytes you deploy, and `:latest` changes
// the major. The login server is the one service where "whatever was current
// that morning" is not an acceptable answer, because its issuer URL and its
// signing keys are what every player's identity is computed from.
//
// Two references exist by design: the builder stage and the runtime stage of
// `deploy/keycloak/Dockerfile` must be the same image, or `kc.sh build`
// augments one version and `kc.sh start --optimized` runs another.

import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// A tag is required for a match. Prose naming the image without one — this
// file's own comments included — is a mention, not a pin, and failing on it
// would mean the check could never describe what it checks.
const IMAGE =
  /quay\.io\/keycloak\/keycloak:([^\s"'@]+)(?:@(sha256:[0-9a-f]{64}))?/g;

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
  .split('\n')
  .filter(
    (f) => f && /(^|\/)Dockerfile|\.(json|ya?ml|mjs|sh|service)$/.test(f),
  );

const problems = [];
const pins = new Map();
let references = 0;

for (const file of files) {
  for (const [match, tag, digest] of readFileSync(file, 'utf8').matchAll(
    IMAGE,
  )) {
    references += 1;

    if (tag === 'latest') {
      problems.push(`${file}: \`:latest\` is pinned to nothing`);
      continue;
    }
    if (!digest) {
      problems.push(
        `${file}: \`${match}\` is not pinned by digest — a tag alone still moves`,
      );
      continue;
    }

    const pin = `${tag}@${digest}`;
    pins.set(pin, (pins.get(pin) ?? 0) + 1);
  }
}

if (references === 0) {
  problems.push('no `quay.io/keycloak/keycloak` reference found at all');
}
if (pins.size > 1) {
  problems.push(
    `image pinned several ways: ${[...pins.keys()].join(', ')} — the builder ` +
      'and runtime stages must be the same image, or `kc.sh build` augments ' +
      'one version and `--optimized` starts another',
  );
}

if (problems.length > 0) {
  for (const problem of problems) {
    console.error(`ensure-keycloak-image-pin: ${problem}`);
  }
  process.exit(1);
}

const [pin] = pins.keys();
console.error(
  `ensure-keycloak-image-pin: Keycloak pinned to ${pin} ` +
    `(${references} reference(s)).`,
);
