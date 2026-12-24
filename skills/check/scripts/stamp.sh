#!/usr/bin/env bash
# Print a short fingerprint of the kit this script belongs to: its manifest, agents, hooks, scripts and skills.
# Two copies with the same content print the same stamp, wherever they are installed.
set -euo pipefail
export LC_ALL=C

cd "$(dirname "${BASH_SOURCE[0]}")/../../.."

if command -v sha256sum >/dev/null; then hash() { sha256sum; }; else hash() { shasum -a 256; }; fi

stamp=$(
  find .claude-plugin/plugin.json agents hooks scripts skills -type f ! -name .DS_Store | sort | while IFS= read -r file; do
    printf '%s\n' "$file"
    tr -d '\r' <"$file"
  done | hash | cut -c1-8
)

echo "agent-kit loaded, stamp $stamp"
