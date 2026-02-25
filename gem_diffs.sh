#!/usr/bin/env bash
set -euo pipefail

if [ $# -ne 2 ]; then
  echo "Usage: $0 <commit_hash_1> <commit_hash_2>"
  exit 1
fi

COMMIT_1="$1"
COMMIT_2="$2"

# Check for modified or untracked files
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Error: Working tree has modified or untracked files. Please commit or stash changes first."
  exit 1
fi

# Fetch latest commits
echo "Fetching latest commits..."
git fetch --all --quiet

# Print commit titles
echo ""
echo "Commit 1: $(git log --format='%s' -1 "$COMMIT_1")"
echo "Commit 2: $(git log --format='%s' -1 "$COMMIT_2")"
echo ""

gemini -y -i "I need a very thorough and thoughtful comparison of two competing git commits of the same feature: $COMMIT_1 and $COMMIT_2 take your time and think hard. You may copy files and diff them as needed. I need an in-depth analysis of feature completeness, diverging implementations, good architectural patterns, best typescript practices. Write a detailed report followed by a summary"

rm -f ./*-a.ts ./*-b.ts diff_*
