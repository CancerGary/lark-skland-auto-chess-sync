#!/bin/sh
set -eu
umask 077

PROJECT_DIR=$(CDPATH= cd "$(dirname "$0")" && pwd -P)
export VOLTA_HOME="${VOLTA_HOME:-$HOME/.volta}"
export PATH="$VOLTA_HOME/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:${PATH:-/usr/bin:/bin}"
NODE_BIN=${NODE_BIN:-$(command -v node || true)}
if [ -z "$NODE_BIN" ]; then
  printf 'Node.js 22+ not found; set NODE_BIN to its absolute path.\n' >&2
  exit 1
fi
if [ -z "${LOG_DIR:-}" ]; then
  case "$(uname -s)" in
    Darwin) LOG_DIR="$HOME/Library/Logs/lark-skland-auto-chess-sync" ;;
    *) LOG_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/lark-skland-auto-chess-sync" ;;
  esac
fi

mkdir -p "$LOG_DIR"
LOG_FILE="$LOG_DIR/sync.log"
if [ -f "$LOG_FILE" ] && [ "$(wc -c < "$LOG_FILE")" -ge 1048576 ]; then
  mv -f "$LOG_FILE" "$LOG_FILE.1"
fi
exec >> "$LOG_FILE" 2>&1
printf '\n[%s] Sync started\n' "$(date '+%Y-%m-%d %H:%M:%S %z')"
cd "$PROJECT_DIR"
if "$NODE_BIN" "$PROJECT_DIR/sync.mjs" "$@"; then
  printf '[%s] Sync succeeded\n' "$(date '+%Y-%m-%d %H:%M:%S %z')"
else
  result=$?
  printf '[%s] Sync failed (exit %s)\n' "$(date '+%Y-%m-%d %H:%M:%S %z')" "$result"
  exit "$result"
fi
