#!/usr/bin/env bash

set -Eeuo pipefail

readonly script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly compose_file="$script_dir/docker-compose.yml"
readonly deploy_env="$script_dir/deploy.env"
readonly production_env="$script_dir/production.env"
readonly release_env="$script_dir/.release.env"
readonly current_release="$script_dir/.current-release"
readonly previous_release="$script_dir/.previous-release"

if [[ $# -ne 1 || ! $1 =~ ^[0-9a-f]{40}$ ]]; then
  echo "Usage: $0 <40-character-git-commit-sha>" >&2
  exit 2
fi

readonly image_tag="$1"

for required_file in \
  "$compose_file" \
  "$deploy_env" \
  "$production_env" \
  "$script_dir/mongodb-init-replica-set.js"
do
  if [[ ! -f $required_file ]]; then
    echo "Required deployment file is missing: $required_file" >&2
    exit 1
  fi
done

if grep -q '=replace-with-' "$production_env"; then
  echo "production.env still contains placeholder secrets" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$deploy_env"
set +a

: "${GOSOME_IMAGE:?GOSOME_IMAGE is required in deploy.env}"
: "${GOSOME_BIND_ADDRESS:?GOSOME_BIND_ADDRESS is required in deploy.env}"
: "${GOSOME_HTTP_PORT:?GOSOME_HTTP_PORT is required in deploy.env}"

if ! sudo docker image inspect "$GOSOME_IMAGE:$image_tag" > /dev/null; then
  echo "Release image is missing: $GOSOME_IMAGE:$image_tag" >&2
  exit 1
fi

if [[ ! $GOSOME_HTTP_PORT =~ ^[0-9]+$ ]] ||
  ((GOSOME_HTTP_PORT < 1 || GOSOME_HTTP_PORT > 65535))
then
  echo "GOSOME_HTTP_PORT must be an integer between 1 and 65535" >&2
  exit 1
fi

if [[ -f $current_release ]]; then
  current_tag="$(tr -d '[:space:]' < "$current_release")"
  if [[ $current_tag =~ ^[0-9a-f]{40}$ && $current_tag != "$image_tag" ]]; then
    printf '%s\n' "$current_tag" > "$previous_release"
  fi
fi

umask 077
release_env_tmp="$(mktemp "$script_dir/.release.env.XXXXXX")"
trap 'rm -f "$release_env_tmp"' EXIT
sed '/^GOSOME_IMAGE_TAG=/d' "$deploy_env" > "$release_env_tmp"
printf 'GOSOME_IMAGE_TAG=%s\n' "$image_tag" >> "$release_env_tmp"
mv "$release_env_tmp" "$release_env"
trap - EXIT

compose=(
  sudo docker compose
  --env-file "$release_env"
  --file "$compose_file"
)

"${compose[@]}" up --detach --remove-orphans

# curl cannot reliably use 0.0.0.0 as a destination; probe loopback instead.
health_host="$GOSOME_BIND_ADDRESS"
if [[ $health_host == "0.0.0.0" || $health_host == "::" || $health_host == "[::]" ]]; then
  health_host="127.0.0.1"
fi
readonly health_url="http://${health_host}:${GOSOME_HTTP_PORT}/login"
for attempt in {1..36}; do
  if curl --fail --silent --show-error --output /dev/null "$health_url"; then
    printf '%s\n' "$image_tag" > "$current_release"
    echo "Deployment is healthy: $image_tag"
    exit 0
  fi
  if ((attempt < 36)); then
    sleep 5
  fi
done

echo "Deployment health check failed: $health_url" >&2
"${compose[@]}" ps >&2
exit 1
