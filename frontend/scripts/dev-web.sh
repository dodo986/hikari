#!/usr/bin/env bash
# Demo daemon plus the Vite dev server. Never touches the real library.
set -euo pipefail
here="$(cd "$(dirname "$0")/../.." && pwd)"

export HIKARI_DEV_RUNTIME="${HIKARI_DEV_RUNTIME:-/tmp/hikari-dev}"
mkdir -p "$HIKARI_DEV_RUNTIME/config" "$HIKARI_DEV_RUNTIME/data" "$HIKARI_DEV_RUNTIME/cache" "$HIKARI_DEV_RUNTIME/state"
export XDG_RUNTIME_DIR="$HIKARI_DEV_RUNTIME"
export XDG_CONFIG_HOME="$HIKARI_DEV_RUNTIME/config"
export XDG_DATA_HOME="$HIKARI_DEV_RUNTIME/data"
export XDG_CACHE_HOME="$HIKARI_DEV_RUNTIME/cache"
export XDG_STATE_HOME="$HIKARI_DEV_RUNTIME/state"

(cd "$here" && go build -o "$HIKARI_DEV_RUNTIME/hikarid" ./cmd/hikarid)
"$HIKARI_DEV_RUNTIME/hikarid" --demo -v &
daemon_pid=$!
trap 'kill $daemon_pid 2>/dev/null || true' EXIT

cd "$here/frontend/web"
exec npm run dev
