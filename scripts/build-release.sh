#!/usr/bin/env bash
# Builds everything a host needs to run spiritbound into dist/:
#
#   dist/client/                     static site, database URI baked in
#   dist/module/bundle.js            the module to publish
#   dist/bin/spacetimedb-cli         publishes the module
#   dist/bin/spacetimedb-standalone  the server itself
#   dist/README.md                   how to run it (docs/DEPLOY.md)
#
# Usage:
#   VITE_DB_URI=wss://play.example.com pnpm run build:release
#   SKIP_CLI=1 VITE_DB_URI=... pnpm run build:release   # no binaries
#
# See docs/DEPLOY.md.

set -euo pipefail

cd "$(dirname "$0")/.."
OUT="${OUT:-dist}"
MARKER=".spiritbound-release"

case "${VITE_DB_URI:-}" in
ws://* | wss://*) ;;
"")
  echo "build-release: set VITE_DB_URI to the websocket URI players connect to," >&2
  echo "               e.g. VITE_DB_URI=wss://play.example.com (see docs/DEPLOY.md)." >&2
  echo "               A build that silently kept ws://localhost:3000 would ship" >&2
  echo "               a client only its build machine can use." >&2
  exit 1
  ;;
*)
  echo "build-release: VITE_DB_URI must start with ws:// or wss://, got '$VITE_DB_URI'." >&2
  echo "               The SDK builds a websocket URL from it; an http:// or bare" >&2
  echo "               host bakes in cleanly and fails for every player at connect." >&2
  exit 1
  ;;
esac
export VITE_DB_URI
export VITE_DB_NAME="${VITE_DB_NAME:-spiritbound}"

# OUT is replaced wholesale, and the documented host layout keeps the database
# and the identity keys near the release — so refuse to delete anything this
# script did not create. Without the guard, OUT=/srv/spiritbound would take
# data/ and secrets/ with it.
if [ -e "$OUT" ] && [ ! -e "$OUT/$MARKER" ]; then
  echo "build-release: $OUT exists and was not built by this script." >&2
  echo "               Remove it yourself, or point OUT somewhere else." >&2
  exit 1
fi

# Build into a staging directory and move it into place at the end, so a failed
# build never leaves a half-populated $OUT for someone to rsync onto a host.
STAGE="$OUT.partial"
rm -rf "$STAGE"
mkdir -p "$STAGE/module" "$STAGE/bin"
STAGE="$(cd "$STAGE" && pwd)"

# Maps are generated output, not tracked, and the client renders nothing
# without them. Regenerated every time — it takes about four seconds, and the
# generator takes options, so an existing directory is no evidence that it
# matches this world spec.
echo "build-release: generating maps"
node tools/mapgen/index.ts

echo "build-release: building client for $VITE_DB_URI (database $VITE_DB_NAME)"
pnpm -C client exec tsc
pnpm -C client exec vite build --outDir "$STAGE/client" --emptyOutDir

echo "build-release: bundling module"
pnpm run spacetime:bundle
cp spacetimedb/dist/bundle.js "$STAGE/module/bundle.js"

# The CLI and the server ship together, and their version has to match the SDK
# this bundle was built with — a module built by a newer SDK is rejected as
# `invalid bsatn module def`. Read the installed version rather than a declared
# one: the module resolves its SDK from the root install, `spacetimedb/` asks
# for a patch range, and the image-pin check only compares major.minor.
if [ "${SKIP_CLI:-}" != "1" ]; then
  version="$(node -p "require('./node_modules/spacetimedb/package.json').version")"
  case "$(uname -m)" in
  aarch64 | arm64) target=aarch64-unknown-linux-gnu ;;
  x86_64) target=x86_64-unknown-linux-gnu ;;
  *)
    echo "build-release: no SpacetimeDB release for $(uname -m);" >&2
    echo "               rerun with SKIP_CLI=1 and supply the binaries yourself." >&2
    exit 1
    ;;
  esac
  echo "build-release: fetching spacetime v$version for $target"
  curl -fsSL "https://github.com/clockworklabs/SpacetimeDB/releases/download/v$version/spacetime-$target.tar.gz" |
    tar -xz -C "$STAGE/bin"
  chmod +x "$STAGE/bin/spacetimedb-cli" "$STAGE/bin/spacetimedb-standalone"
fi

cp docs/DEPLOY.md "$STAGE/README.md"
touch "$STAGE/$MARKER"

rm -rf "$OUT"
mv "$STAGE" "$OUT"

echo
echo "build-release: done"
du -sh "$OUT"/* | sed 's/^/  /'
echo
echo "Next: follow $OUT/README.md — start the server, publish $OUT/module/bundle.js,"
echo "      serve $OUT/client/ behind TLS at $VITE_DB_URI's host."
