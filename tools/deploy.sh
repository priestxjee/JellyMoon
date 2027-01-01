#!/bin/sh
# Baut das Spiel und legt es auf den Zweig gh-pages (GitHub Pages)
set -e
cd "$(dirname "$0")/.."
npx tsc --noEmit && npx vite build --base=./
touch dist/.nojekyll
export GIT_INDEX_FILE="$PWD/.git/index-pages"; rm -f "$GIT_INDEX_FILE"
git --work-tree=dist add -Af .
c=$(git commit-tree "$(git write-tree)" -m "Spiel veröffentlichen")
git push -f origin "$c:refs/heads/gh-pages"
