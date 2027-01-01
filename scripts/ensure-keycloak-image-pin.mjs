#!/usr/bin/env node
// Fails if any reference to the Keycloak image is unpinned, or if two
// references disagree.
//
// Sibling of `ensure-spacetime-image-pin.mjs`, but the invariant is a
// different one. There is no SDK to agree with here; what matters is that the
// reference is reproducible at all. Quay republishes a patch tag as rebuilds
// land beside it — 26.8.4 has been -0, -1 and -2 in turn — so a tag-only pin
// silently changes the bytes you deploy, and `latest` changes the major. The
// login server is the one service where "whatever was current that morning" is
// not an acceptable answer, because its issuer URL and its signing keys are
// what every player's identity is computed from.
//
// Two references exist by design: the builder stage and the runtime stage of
// `deploy/keycloak/Dockerfile` must be the same image, or `kc.sh build`
// augments one version and `kc.sh start --optimized` runs another. The digest
// is repeated on both `FROM` lines rather than hoisted into an `ARG` so that
// Dependabot can see and bump it, which is precisely why it needs checking.
//
// `FROM` lines are held to a stricter rule than anything else. An earlier
// version of this script matched only `image:tag`, so that prose could name
// the image without failing its own check — and that let the least pinned
// form of all through: a bare `FROM quay.io/keycloak/keycloak`, with no tag,
// was not a reference at all as far as the regex was concerned. One stage
// could have silently become `latest` while the script printed success.

import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const IMAGE = 'quay.io/keycloak/keycloak';
const DOCKERFILE = 'deploy/keycloak/Dockerfile';

// Anywhere: a *tagged* reference. Prose naming the image without a tag is a
// mention, not a pin, and failing on it would stop this file describing what
// it checks.
const TAGGED = new RegExp(
  `${IMAGE.replace(/[./]/g, '\\$&')}:([^\\s"'@]+)(?:@(sha256:[0-9a-f]{64}))?`,
  'g',
);

// In a Dockerfile `FROM`: any reference at all, tag or no tag. This is the
// rule that catches the bare form.
const FROM_LINE = new RegExp(
  `^\\s*FROM\\s+(${IMAGE.replace(/[./]/g, '\\$&')}[^\\s]*)`,
  'gim',
);

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
  .split('\n')
  .filter(
    (f) => f && /(^|\/)Dockerfile|\.(json|ya?ml|mjs|sh|service)$/.test(f),
  );

const problems = [];
const pins = new Map();
let references = 0;
let fromStages = 0;

const record = (file, reference) => {
  const [, tag] = reference.match(/:([^\s"'@]+?)(?:@|$)/) ?? [];
  const [, digest] = reference.match(/@(sha256:[0-9a-f]{64})/) ?? [];

  if (!tag && !digest) {
    problems.push(
      `${file}: \`${reference}\` has neither tag nor digest — that is ` +
        '`latest` with extra steps',
    );
    return;
  }
  if (tag === 'latest') {
    problems.push(`${file}: \`:latest\` is pinned to nothing`);
    return;
  }
  if (!digest) {
    problems.push(
      `${file}: \`${reference}\` is not pinned by digest — a tag alone still moves`,
    );
    return;
  }
  if (!tag) {
    problems.push(
      `${file}: \`${reference}\` has a digest but no version tag — keep both, ` +
        'or nobody reading it can tell which Keycloak this is',
    );
    return;
  }
  pins.set(`${tag}@${digest}`, (pins.get(`${tag}@${digest}`) ?? 0) + 1);
};

for (const file of files) {
  const body = readFileSync(file, 'utf8');
  const isDockerfile = /(^|\/)Dockerfile[^/]*$/.test(file);

  if (isDockerfile) {
    for (const [, reference] of body.matchAll(FROM_LINE)) {
      references += 1;
      fromStages += 1;
      record(file, reference);
    }
    continue;
  }

  for (const [reference] of body.matchAll(TAGGED)) {
    references += 1;
    record(file, reference);
  }
}

if (references === 0) {
  problems.push(`no \`${IMAGE}\` reference found at all`);
}
if (fromStages !== 2) {
  problems.push(
    `${DOCKERFILE} should build from exactly 2 stages, found ${fromStages} — ` +
      'the builder stage runs `kc.sh build` and the runtime stage starts ' +
      '`--optimized`, and both must be the same image',
  );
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
    `(${references} reference(s), ${fromStages} build stage(s)).`,
);
