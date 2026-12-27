#!/usr/bin/env bash
# Builds each of Adrian's games (adriangames/*). They are not in the npm workspace, so that nothing
# in there can upset the rest; for the same reason one that does not build is only a warning here.
# Run by `npm run build` at the top of the repo, after base and the games.
cd "$(dirname "$0")/../adriangames" 2>/dev/null || exit 0

for dir in */; do
  [ -f "$dir/package.json" ] || continue
  (
    cd "$dir" || exit 1
    # a library of the game's own
    if [ -f package-lock.json ] && [ ! -d node_modules ]; then npm ci --no-audit --no-fund || exit 1; fi
    npm run build
  ) || echo "WARNING: adriangames/${dir%/} did not build; the rest did not need it" >&2
done
exit 0
