#!/usr/bin/env bash
# Vendor Matt Pocock's skills (MIT) into .claude/skills so they load in every
# Claude Code session, including cloud sessions, which don't load plugins a
# repo declares. Copies exactly the skills the upstream plugin ships.
#
# Usage: scripts/sync-mattpocock-skills.sh [git-ref]   (default: main)
set -euo pipefail

ref="${1:-main}"
repo_root="$(cd "$(dirname "$0")/.." && pwd)"
dest="$repo_root/.claude/skills"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

git clone --quiet https://github.com/mattpocock/skills "$tmp/upstream"
git -C "$tmp/upstream" checkout --quiet "$ref"
commit="$(git -C "$tmp/upstream" rev-parse HEAD)"
version="$(node -p "require('$tmp/upstream/.claude-plugin/plugin.json').version")"

# Remove previously vendored skills (listed in the manifest), keep any others.
if [[ -f "$dest/MATTPOCOCK-SKILLS.txt" ]]; then
  while read -r name; do
    # Only plain skill-folder names; never ".", "..", or paths.
    if [[ "$name" =~ ^[A-Za-z0-9_-][A-Za-z0-9._-]*$ && "$name" != *..* ]]; then
      rm -rf "${dest:?}/$name"
    fi
  done < "$dest/MATTPOCOCK-SKILLS.txt"
fi
mkdir -p "$dest"

node -p "require('$tmp/upstream/.claude-plugin/plugin.json').skills.join('\n')" |
  while read -r path; do
    cp -R "$tmp/upstream/$path" "$dest/"
    rm -rf "$dest/$(basename "$path")/agents" # Codex metadata, not used here
    basename "$path"
  done | sort > "$dest/MATTPOCOCK-SKILLS.txt"

cp "$tmp/upstream/LICENSE" "$dest/MATTPOCOCK-SKILLS-LICENSE"
cat > "$dest/MATTPOCOCK-SKILLS.md" <<NOTE
# Vendored: Matt Pocock's skills

The skills listed in \`MATTPOCOCK-SKILLS.txt\` are copied from
https://github.com/mattpocock/skills (plugin version $version, commit
\`$commit\`), under the MIT license in \`MATTPOCOCK-SKILLS-LICENSE\`. They are unchanged
except that each skill's \`agents/\` folder (Codex metadata) is left out.

Don't edit them here. To update, run \`scripts/sync-mattpocock-skills.sh\`.
NOTE

echo "Vendored $(wc -l < "$dest/MATTPOCOCK-SKILLS.txt") skills from $commit"
