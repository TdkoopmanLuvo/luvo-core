#!/bin/zsh
# Start the local luvo-core demo (offline, local Ollama). Stop with Ctrl+C.
cd "$(dirname "$0")/.." || exit 1
[ -d node_modules ] || npm ci
( sleep 6; open "http://127.0.0.1:${LC_PORT:-4789}" ) &
exec npm run demo
