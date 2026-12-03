#!/usr/bin/env bash
# Smoke-check a built site: fetch its index page, then every local script,
# stylesheet and icon it links, and fail if any of them is not served.
# Catches asset paths that break under a GitHub Pages project URL.
#
# Only meaningful when the site is served under a subpath (like
# /scribblecade/), as CI does: at a server root, absolute asset paths pass too.
#
# Usage: scripts/check-site.sh <site-url> [attempts]
#   site-url: the site's directory URL, not a file such as index.html.
#   attempts: how many times to try the index page (default 1); a fresh
#   Pages deployment can take a moment to go live.
set -euo pipefail

base="${1:?usage: scripts/check-site.sh <site-url> [attempts]}"
base="${base%/}/"
attempts="${2:-1}"
origin="$(printf '%s' "$base" | sed -E 's#^(https?://[^/]+).*#\1#')"

html=""
for ((i = 1; i <= attempts; i++)); do
  # The query string skips a cached index page from an earlier deployment.
  if html="$(curl --fail --silent --show-error --location --max-time 30 \
    "$base?v=${GITHUB_SHA:-local}")"; then
    break
  fi
  html=""
  if ((i < attempts)); then sleep 10; fi
done
if [ -z "$html" ]; then
  echo "Could not load $base" >&2
  exit 1
fi
echo "OK  $base"

# Local src/href values: skip absolute URLs, data URIs and fragments.
mapfile -t refs < <(
  printf '%s' "$html" |
    grep -oE '(src|href)="[^"]+"' |
    sed -E 's/^(src|href)="(.*)"$/\2/' |
    grep -vE '^([a-z]+:|//|#)' || true
)
if [ "${#refs[@]}" -eq 0 ]; then
  echo "No local assets found in $base" >&2
  exit 1
fi

status=0
for ref in "${refs[@]}"; do
  case "$ref" in
    /*) url="$origin$ref" ;;
    ./*) url="$base${ref#./}" ;;
    *) url="$base$ref" ;;
  esac
  if curl --fail --silent --max-time 30 --output /dev/null "$url"; then
    echo "OK  $url"
  else
    echo "BAD $url (from $ref)" >&2
    status=1
  fi
done
exit "$status"
