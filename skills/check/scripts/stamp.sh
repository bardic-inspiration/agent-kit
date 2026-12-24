#!/usr/bin/env bash
# Compatibility entry point for linked skills and existing installs.
exec node "$(dirname "${BASH_SOURCE[0]}")/stamp.mjs"
