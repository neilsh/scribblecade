#!/usr/bin/env bash
# Smoke-check a built site: fetch its index page, then every local script,
# stylesheet and icon it links, and fail if any of them is not served.
# Catches asset paths that break under a GitHub Pages project URL.
#
# Usage: scripts/check-site.sh <site-url> [attempts]
#   attempts: how many times to try the index page (default 1); a fresh
#   Pages deployment can take a moment to go live.
set -euo pipefail

base="${1:?usage: scripts/check-site.sh <site-url> [attempts]}"
base="${base%/}/"
attempts="${2:-1}"
origin="$(printf '%s' "$base" | sed -E 's#^(https?://[^/]+).*#\1#')"

html=""
for ((i = 1; i <= attempts; i++)); do
  if html="$(curl --fail --silent --show-error --location "$base")"; then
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
  if curl --fail --silent --output /dev/null "$url"; then
    echo "OK  $url"
  else
    echo "BAD $url (from $ref)" >&2
    status=1
  fi
done
exit "$status"
