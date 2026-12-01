#!/bin/sh
# Open a pull request for the current branch, wait for every check to finish,
# and merge only if all of them passed.
#
#   scripts/ship-pr.sh "Title" "Body"     open (or reuse) a PR, then ship it
#   scripts/ship-pr.sh                    ship the PR this branch already has
#   scripts/ship-pr.sh "" "" 1800         same, with a longer wait
#
# The point is the wait. An earlier version polled a fixed number of times and
# then merged if nothing had failed yet, which merged a PR with a check still
# running. "Not failed" is not "passed".
#
# Merges with a merge commit, not a squash, so the individual commits land on
# master instead of being collapsed into one.
set -eu

TITLE="${1:-}"
BODY="${2:-}"
MAX_WAIT="${3:-900}"

if [ -n "$TITLE" ]; then
  gh pr create --title "$TITLE" --body "$BODY" --base master >/dev/null 2>&1 \
    || echo "pr exists, reusing it"
fi

PR="$(gh pr view --json number -q .number)"
REPO="$(gh repo view --json nameWithOwner -q .nameWithOwner)"
SHA="$(git rev-parse HEAD)"
echo "shipping PR #$PR ($REPO @ ${SHA}) - waiting up to ${MAX_WAIT}s"

# Poll the check runs for the head commit rather than `gh pr checks`, because
# GitHub's job-level status field lags behind its own steps: a job whose every
# step has concluded can still report in_progress for minutes. Counting steps
# is both faster and more honest than trusting that field.
waited=0
while [ "$waited" -lt "$MAX_WAIT" ]; do
  runs="$(gh api "repos/$REPO/commits/$SHA/check-runs" --paginate \
    --jq '.check_runs[] | "\(.status)\t\(.conclusion // "-")\t\(.name)"' 2>/dev/null || true)"

  if [ -z "$runs" ]; then
    echo "  no checks reported yet (${waited}s)"
  else
    unfinished="$(printf '%s\n' "$runs" | grep -cv '^completed' || true)"
    [ "$unfinished" -eq 0 ] && break
    echo "  $unfinished check(s) still running (${waited}s)"
  fi

  sleep 20
  waited=$((waited + 20))
done

echo
printf '%s\n' "$runs" | awk -F'\t' '{printf "  %-10s %-10s %s\n", $1, $2, $3}'
echo

if [ -z "${runs:-}" ]; then
  echo ">>> no checks ever reported - NOT merging"
  exit 1
fi

if printf '%s\n' "$runs" | grep -qv '^completed'; then
  echo ">>> checks still unfinished after ${MAX_WAIT}s - NOT merging"
  exit 1
fi

# Anything that is not an outright success blocks: failure, cancelled, timed
# out, action_required, stale. Only `neutral` and `skipped` are allowed through,
# because a skipped job is a job that correctly decided it had nothing to do.
bad="$(printf '%s\n' "$runs" | awk -F'\t' '$2 != "success" && $2 != "neutral" && $2 != "skipped"' || true)"
if [ -n "$bad" ]; then
  echo ">>> these checks did not pass - NOT merging:"
  printf '%s\n' "$bad" | awk -F'\t' '{printf "      %s (%s)\n", $3, $2}'
  exit 1
fi

echo "all checks passed - merging #$PR"
gh pr merge "$PR" --merge --delete-branch
git checkout -q master
git pull -q
echo "merged: $(git log --oneline -1)"
