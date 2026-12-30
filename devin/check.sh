#!/bin/bash
# Formats, lints and type-checks every file that differs from the latest T3 Code snapshot commit.
# Pass file names to limit it.
set -eu
. "$(dirname "${BASH_SOURCE[0]}")/env.sh"
cd "$DEVIN_REPO"
if [ $# -gt 0 ]; then FILES=("$@"); else
  BASE="$(git log -1 --format=%H --grep='^T3 Code snapshot at')"
  FILES=(); while IFS= read -r f; do [ -f "$f" ] && FILES+=("$f"); done < <({ git diff --name-only "$BASE"; git ls-files -o --exclude-standard; } | grep -E '\.(ts|tsx|css|html)$')
fi
[ "${FIX:-1}" = 1 ] && vp fmt "${FILES[@]}"
effect-tsgo vp check "${FILES[@]}"
