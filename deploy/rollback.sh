#!/usr/bin/env bash

set -Eeuo pipefail

readonly script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly previous_release="$script_dir/.previous-release"

if [[ ! -f $previous_release ]]; then
  echo "No previous release has been recorded" >&2
  exit 1
fi

readonly image_tag="$(tr -d '[:space:]' < "$previous_release")"
if [[ ! $image_tag =~ ^[0-9a-f]{40}$ ]]; then
  echo "Recorded previous release is invalid: $image_tag" >&2
  exit 1
fi

exec "$script_dir/deploy.sh" "$image_tag"
