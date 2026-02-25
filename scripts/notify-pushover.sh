#!/usr/bin/env bash
set -euo pipefail

# Send a notification via Pushover API.
# Requires PUSHOVER_API_TOKEN and PUSHOVER_USER_KEY environment variables.

if [ -z "${PUSHOVER_API_TOKEN:-}" ] || [ -z "${PUSHOVER_USER_KEY:-}" ]; then
  echo "Error: PUSHOVER_API_TOKEN and PUSHOVER_USER_KEY must be set" >&2
  exit 1
fi

MESSAGE="${1:?Usage: notify-pushover.sh <message>}"

curl --max-time 10 -s \
  --form-string "token=${PUSHOVER_API_TOKEN}" \
  --form-string "user=${PUSHOVER_USER_KEY}" \
  --form-string "message=${MESSAGE}" \
  https://api.pushover.net/1/messages.json
