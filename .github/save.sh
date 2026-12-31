#!/usr/bin/env bash
# Commit the given files and republish the map, but only if something changed.
#   .github/save.sh "message" file...
set -euo pipefail
msg="$1"; shift
git config user.name "trip-bot"
git config user.email "trip-bot@users.noreply.github.com"
git add -- "$@"
if git diff --cached --quiet; then
  echo "Nothing new: no commit, no republish."
  exit 0
fi
git commit -q -m "$msg $(date +%F)"
for i in 1 2 3; do                       # someone may have pushed while the job ran
  if git pull -q --rebase --autostash origin main && git push -q origin HEAD:main; then
    gh workflow run pages.yml --ref main  # pushes made by a workflow don't start other workflows
    exit 0
  fi
  git rebase --abort 2>/dev/null || true
  sleep $((i * 5))
done
echo "Couldn't push the new data." >&2
exit 1
