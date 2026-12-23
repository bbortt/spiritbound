#!/usr/bin/env bash
# Builds everything a host needs to run spiritbound into dist/:
#
#   dist/client/                  static site, database URI baked in
#   dist/module/bundle.js         the module to publish
#   dist/bin/spacetimedb-cli      publishes the module
#   dist/bin/spacetimedb-standalone  the server itself
#   dist/README.md                how to run it (docs/DEPLOY.md)
#
# Usage:
#   VITE_DB_URI=wss://play.example.com pnpm run build:release
#   SKIP_CLI=1 VITE_DB_URI=... pnpm run build:release   # artifacts only
#
# See docs/DEPLOY.md.

set -euo pipefail

cd "$(dirname "$0")/.."
OUT="${OUT:-dist}"

if [ -z "${VITE_DB_URI:-}" ]; then
  echo "build-release: set VITE_DB_URI to the websocket URI players connect to," >&2
  echo "               e.g. VITE_DB_URI=wss://play.example.com (see docs/DEPLOY.md)." >&2
  echo "               A build that silently kept ws://localhost:3000 would ship" >&2
  echo "               a client only its build machine can use." >&2
  exit 1
fi
export VITE_DB_URI
export VITE_DB_NAME="${VITE_DB_NAME:-spiritbound}"

# OUT is wiped, and the documented host layout puts the database and the
# identity keys one directory above the release — so refuse to wipe anything
# this script did not create. Without the guard, OUT=/srv/spiritbound would
# delete data/ and secrets/ before the build even starts.
MARKER=".spiritbound-release"
if [ -e "$OUT" ] && [ ! -e "$OUT/$MARKER" ]; then
  echo "build-release: $OUT exists and was not built by this script." >&2
  echo "               Remove it yourself, or point OUT somewhere else." >&2
  exit 1
fi

rm -rf "$OUT"
mkdir -p "$OUT/module" "$OUT/bin"
touch "$OUT/$MARKER"
# Absolute from here on: vite runs with client/ as its root, and an OUT the
# caller gave as an absolute path would otherwise land under client/.
OUT="$(cd "$OUT" && pwd)"

# Maps are generated output, not tracked, and the client renders nothing
# without them. Regenerated every time — it takes about four seconds, and the
# generator takes options, so an existing directory is no evidence that it
# matches this world spec.
echo "build-release: generating maps"
node tools/mapgen/index.ts

echo "build-release: building client for $VITE_DB_URI (database $VITE_DB_NAME)"
pnpm -C client exec tsc
pnpm -C client exec vite build --outDir "$OUT/client" --emptyOutDir

echo "build-release: bundling module"
pnpm run spacetime:bundle
cp spacetimedb/dist/bundle.js "$OUT/module/bundle.js"

# The CLI and the server ship together, and their version has to match the SDK
# this bundle was built with — a module built by a newer SDK is rejected as
# `invalid bsatn module def`. Read the installed version rather than a declared
# one: spacetimedb/package.json carries a patch range, and the image-pin check
# only compares major.minor, so a declared version can be a patch adrift from
# what esbuild just bundled.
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
    tar -xz -C "$OUT/bin"
  chmod +x "$OUT/bin/spacetimedb-cli" "$OUT/bin/spacetimedb-standalone"
fi

cp docs/DEPLOY.md "$OUT/README.md"

echo
echo "build-release: done"
du -sh "$OUT"/* | sed 's/^/  /'
echo
echo "Next: follow $OUT/README.md — start the server, publish $OUT/module/bundle.js,"
echo "      serve $OUT/client/ behind TLS at $VITE_DB_URI's host."
