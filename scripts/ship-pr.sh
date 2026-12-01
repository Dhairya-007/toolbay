#!/bin/sh
# Open a PR for the current branch, wait for every check to finish, and merge
# only if all of them pass.
#
# The point is the wait: an earlier attempt polled a fixed number of times and
# then merged anyway if nothing had failed yet, which merged a PR with a check
# still running. "Not failed" is not the same as "passed".
set -eu

TITLE="$1"
BODY="$2"
MAX_WAIT="${3:-900}"

gh pr create --title "$TITLE" --body "$BODY" --base master >/dev/null 2>&1 || echo "pr exists, reusing"

waited=0
while [ "$waited" -lt "$MAX_WAIT" ]; do
  out="$(gh pr checks 2>&1 || true)"
  if ! printf '%s' "$out" | grep -q 'pending\|no checks reported'; then
    break
  fi
  sleep 20
  waited=$((waited + 20))
done

printf '%s\n' "$out"

if printf '%s' "$out" | grep -q 'pending'; then
  echo ">>> still pending after ${MAX_WAIT}s - NOT merging"
  exit 1
fi
if printf '%s' "$out" | grep -q 'fail'; then
  echo ">>> checks failed - NOT merging"
  exit 1
fi

gh pr merge --squash --delete-branch
git checkout -q master
git pull -q
echo "merged: $(git log --oneline -1)"
