#!/bin/sh
# Creates a minimal Linux tarball from tracked source only.
#
# Builds Marrow from source, then packages the binary with a manifest. The tarball
# is user-scoped: no system-wide mutation, no admin privilege, no automatic network
# call beyond `blood pkg fetch`.
#
# This script prepares the package; it is not a release. Signing, publisher identity
# and public distribution are maintainer decisions (D-019, decisions.md). Byte-
# identical reproducibility is not claimed.
#
# Usage: sh tools/package-linux.sh [output-dir]
# Environment: BLOOD (path to blood binary), BLOOD_CC (compiler, defaults to clang-19)
set -eu

blood="${BLOOD:-$HOME/.blood/bin/blood}"
[ -x "$blood" ] || blood=$(command -v blood) || {
    echo "FAIL: blood not found; set BLOOD to its path" >&2
    exit 1
}
cc="${BLOOD_CC:-clang-19}"
app=$(cd "$(dirname "$0")/.." && pwd)
out="${1:-$app/dist}"
arch="$(uname -m 2>/dev/null || echo "x86_64")"
pkg="marrow-linux-${arch}"

# Resolve the output directory to an absolute path so relative and absolute both work.
case "$out" in
    /*) ;;
    *)  out="$(pwd)/$out" ;;
esac

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

stagedir="$tmp/$pkg"
mkdir -p "$stagedir"

# Extract only tracked source via `git archive` — no untracked, private or build
# files can enter the package. One call for all build inputs, one for all runtime
# docs; both verified to contain their expected files before proceeding.
echo "== Extracting tracked source =="
git -C "$app" archive --format=tar HEAD \
    package.blood package.lock src examples skills \
    web/public/society-circular.pdf README.md docs \
    | tar x -C "$stagedir/"

# Verify the extracted source has what the build needs.
[ -f "$stagedir/package.blood" ] || { echo "FAIL: package.blood not extracted" >&2; exit 1; }
[ -d "$stagedir/src" ] || { echo "FAIL: src/ not extracted" >&2; exit 1; }

cd "$stagedir"

echo "== Fetching pinned dependencies =="
"$blood" pkg fetch >/dev/null 2>&1 || {
    echo "FAIL: blood pkg fetch — cannot prepare dependencies from package.lock" >&2
    exit 1
}

echo "== Building Marrow (${cc}, ${arch}) =="
BLOOD_CC="$cc" "$blood" build >/dev/null 2>&1 || {
    echo "FAIL: blood build with ${cc}" >&2
    exit 1
}

echo "== Verifying the binary =="
./marrow version >/dev/null 2>&1 || { echo "FAIL: marrow version exits non-zero" >&2; exit 1; }

# Strip source and build artifacts that do not belong in the package, but keep
# web/public/society-circular.pdf because seed-demo.sh copies it into the store.
rm -rf "$stagedir/src" "$stagedir/skills" \
       "$stagedir/.blood" "$stagedir/package.blood" "$stagedir/package.lock"

# Record the manifest.
commit=$(git -C "$app" rev-parse HEAD 2>/dev/null || echo "unknown")
version=$(./marrow version | head -1 | sed 's/^marrow //')
checksum=$(sha256sum marrow | cut -d' ' -f1)
blood_version=$("$blood" --version 2>&1 | head -1)

cat > "$stagedir/MANIFEST.txt" <<MANIFEST
Marrow Linux package (${arch})
==================================

version: $version
commit: $commit
architecture: $arch
compiler: $cc
blood: $blood_version
binary: marrow
binary checksum (sha-256): $checksum

Package membership (explicit, tracked-only):
  marrow                      — the native binary
  examples/                   — synthetic sample documents (made up, no real data)
  web/public/society-circular.pdf — sample PDF used by seed-demo.sh
  docs/                       — contribution documentation
  README.md                   — project readme
  MANIFEST.txt                — this file

Source integrity:
  Built from git-tracked source at the commit above, extracted via
  \`git archive\`. Untracked files in the working tree do not enter the
  package. Dependencies are pinned in package.lock and fetched by
  \`blood pkg fetch\`.

Reproducibility:
  A clean clone at the same commit plus the same toolchain reproduces
  the build. Byte-identical reproduction is NOT claimed: it depends on
  a reproducible-build environment this script does not provide.

Known limitations:
  - CLI-only: the desktop GUI is a no-op stub on Linux (no real window backend)
  - No API key included; all local features (list, review, export, forget)
    work without one
  - No signing: this is an unsigned local artifact, not a signed release
  - No system-wide installation: extract and run from any directory
  - Release qualification is a maintainer decision (D-019)

License:
  See the upstream repository for licensing. This package makes no licensing
  claim of its own.
MANIFEST

echo "== Creating tarball =="
mkdir -p "$out"
tarball="$out/$pkg.tar.gz"
cd "$tmp"
tar -czf "$tarball" "$pkg"
tar_checksum=$(sha256sum "$tarball" | cut -d' ' -f1)

echo ""
echo "== Package ready =="
echo "  tarball: $tarball"
echo "  tarball sha-256: $tar_checksum"
echo "  binary sha-256: $checksum"
echo "  version: $version ($arch)"
echo ""

# Extraction test: seed an isolated synthetic store, approve an item, and verify a
# real export succeeds. This proves the package works end-to-end, not just that the
# binary starts. Unlike the previous version, export failures are not ignored.
echo "== Extraction test =="
testdir="$tmp/extract-test"
mkdir -p "$testdir"
cd "$testdir"
tar xzf "$tarball"
cd "$pkg"

echo "  -- marrow version --"
./marrow version

echo "  -- seeding an isolated synthetic store --"
export HOME="$testdir/home"
mkdir -p "$HOME"
sh examples/seed-demo.sh >/dev/null 2>&1
export MARROW_HOME="$HOME/Marrow Demo"

echo "  -- marrow list --"
./marrow list 2>&1

echo "  -- marrow approve 3 --"
./marrow approve 3 >/dev/null 2>&1 || { echo "FAIL: marrow approve 3" >&2; exit 1; }

echo "  -- marrow export 3 json (real export, failure is fatal) --"
./marrow export 3 json > "$testdir/export.json" 2>/dev/null || {
    echo "FAIL: marrow export 3 json" >&2
    exit 1
}
# Verify the export is valid JSON with the expected structure.
python3 - "$testdir/export.json" <<'PY'
import json, sys
with open(sys.argv[1], "rb") as f:
    doc = json.loads(f.read().decode("utf-8"))
assert doc["schema"] == 2, f"schema is {doc['schema']}"
assert "provenance" in doc, "provenance must be present"
assert len(doc["actions"]) > 0, "must have actions"
print(f"  -- export verified: schema {doc['schema']}, {len(doc['actions'])} actions, provenance present --")
PY

echo "  -- marrow review 3 --"
./marrow review 3 >/dev/null 2>&1 || { echo "FAIL: marrow review 3" >&2; exit 1; }

echo ""
echo "== Extraction test passed =="
