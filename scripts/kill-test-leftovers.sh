#!/usr/bin/env bash
# Clear what test runs leave behind: the lagcheck driver, the headless Chrome it starts, and the
# private test servers (PORT=18xxx) that smoke and lag runs spin up.
#
#   ./scripts/kill-test-leftovers.sh      list what is there, then kill it
#   ./scripts/kill-test-leftovers.sh -n   just list, kill nothing
#
# What it never touches: a real browser (lagcheck's Chrome is headless and runs from a
# `lagcheck-` profile, which is how it is told apart), any game server on its own port, and any
# test server outside the private 18xxx range — a process only counts as a test server when its
# environment says PORT=18…
set -u

dry=0
[ "${1:-}" = "-n" ] && dry=1

me=$$

# Every pid whose full command line matches, minus this script and its caller.
matching() {
  pgrep -f "$1" 2>/dev/null | grep -vw "$me" | grep -vw "$PPID" || true
}

# A test server: runs a game's server/src/index.ts, and its environment puts it on a private port.
test_servers() {
  local pid
  for pid in $(matching 'server/src/index\.ts'); do
    if tr '\0' '\n' < "/proc/$pid/environ" 2>/dev/null | grep -q '^PORT=18'; then
      echo "$pid"
    fi
  done
}

victims=$({
  matching 'scripts/(lagcheck|smoke)\.mjs'    # the test drivers
  matching 'user-data-dir=[^ ]*lagcheck-'     # the headless Chrome they started
  test_servers                                # the private test servers
} | sort -un)

if [ -z "$victims" ]; then
  echo "nothing to kill"
  exit 0
fi

for pid in $victims; do
  cmd=$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null)
  echo "kill $pid: ${cmd:0:120}"
  [ "$dry" = 1 ] || kill "$pid" 2>/dev/null
done

if [ "$dry" = 1 ]; then
  exit 0
fi

sleep 1
for pid in $victims; do
  if kill -0 "$pid" 2>/dev/null; then
    echo "still there, forcing: $pid"
    kill -9 "$pid" 2>/dev/null
  fi
done
echo "done"