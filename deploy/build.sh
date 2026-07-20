#!/usr/bin/env bash

set -Eeuo pipefail

readonly script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly deploy_root="$(dirname "$script_dir")"
readonly deploy_env="$script_dir/deploy.env"

if [[ $# -ne 1 || ! $1 =~ ^[0-9a-f]{40}$ ]]; then
  echo "Usage: $0 <40-character-git-commit-sha>" >&2
  exit 2
fi

readonly image_tag="$1"
readonly source_dir="$deploy_root/releases/$image_tag/source"

if [[ ! -f $deploy_env ]]; then
  echo "Required deployment file is missing: $deploy_env" >&2
  exit 1
fi

if [[ ! -f $source_dir/server-ce/Dockerfile ]]; then
  echo "Release source is missing: $source_dir" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$deploy_env"
set +a

: "${GOSOME_IMAGE:?GOSOME_IMAGE is required in deploy.env}"

sudo docker buildx build \
  --file "$source_dir/server-ce/Dockerfile" \
  --label "org.opencontainers.image.revision=$image_tag" \
  --load \
  --tag "$GOSOME_IMAGE:$image_tag" \
  "$source_dir"
