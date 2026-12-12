#!/usr/bin/env bash
# Case-study tool (not part of the npm package).
# Starts or stops everything a migration run needs in the workspace, in one command:
#   Supabase local (its own Docker containers, via the Supabase CLI), the edge functions watcher,
#   the original React app (Vite, :5173) and the migrated Angular app (ng serve, :4200).
#
# Usage:  scripts/stack.sh <workspace> up|down|status|logs [piece]
# E.g.:   scripts/stack.sh ../atomic-crm-migration up
#
# Background pieces write logs and pids to $TMPDIR/spec-archaeologist-stack/<workspace-name>/,
# so nothing is written inside the workspace.
set -euo pipefail

NODE_BIN="${SA_NODE_BIN:-$HOME/.nvm/versions/node/v24.23.0/bin}"
export PATH="$NODE_BIN:$PATH"

[[ $# -ge 2 ]] || { sed -n '7,8p' "$0" | sed 's/^# //'; exit 2; }
workspace_arg="$1"
workspace="$(cd "$1" && pwd)"
action="$2"
state="${TMPDIR:-/tmp}/spec-archaeologist-stack/$(basename "$workspace")"
mkdir -p "$state"

# name | directory (relative to the workspace) | command | port to wait for (empty: none)
pieces=(
  "functions|.|npx supabase functions serve|"
  "react|.|npm run dev|5173"
  "angular|apps/angular|npm start|4200"
)

port_busy() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }
running() { [[ -f "$state/$1.pid" ]] && kill -0 "$(cat "$state/$1.pid")" 2>/dev/null; }

wait_port() { # name port
  local i
  for ((i = 0; i < 120; i++)); do
    port_busy "$2" && { echo "  $1 listening on :$2"; return 0; }
    running "$1" || { echo "  $1 exited; last lines of its log:"; tail -n 20 "$state/$1.log"; return 1; }
    sleep 1
  done
  echo "  $1 did not open :$2 within 120 s (log: $state/$1.log)"; return 1
}

up() {
  docker info >/dev/null 2>&1 || { echo "Docker is not running: open Docker Desktop first."; exit 1; }
  local entry name dir cmd port
  for entry in "${pieces[@]}"; do
    IFS='|' read -r name dir cmd port <<<"$entry"
    if [[ -n "$port" ]] && port_busy "$port" && ! running "$name"; then
      echo "Port $port ($name) is taken by another process:"
      lsof -nP -iTCP:"$port" -sTCP:LISTEN | tail -n +2
      echo "Stop it (e.g. docker ps, to find another project's container) and retry."; exit 1
    fi
  done

  echo "Supabase local..."
  (cd "$workspace" && npx supabase start >/dev/null) && echo "  Supabase up (API :54321, Studio :54323)"

  for entry in "${pieces[@]}"; do
    IFS='|' read -r name dir cmd port <<<"$entry"
    if running "$name"; then echo "$name already running (pid $(cat "$state/$name.pid"))"; continue; fi
    echo "$name..."
    # Own process group, so down can stop the command and its children together.
    (cd "$workspace/$dir" && nohup perl -e 'setpgrp; exec @ARGV' bash -c "$cmd" >"$state/$name.log" 2>&1 & echo $! >"$state/$name.pid")
    if [[ -n "$port" ]]; then wait_port "$name" "$port"; else sleep 3; running "$name" && echo "  $name started"; fi
  done
  echo "Stack up. Logs: scripts/stack.sh $workspace_arg logs <functions|react|angular>"
}

down() {
  local entry name pid
  for entry in "${pieces[@]}"; do
    IFS='|' read -r name _ <<<"$entry"
    if running "$name"; then
      pid="$(cat "$state/$name.pid")"
      kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
      echo "$name stopped"
    fi
    rm -f "$state/$name.pid"
  done
  (cd "$workspace" && npx supabase stop >/dev/null 2>&1) && echo "Supabase stopped" || echo "Supabase was not running"
}

status() {
  local entry name port s
  if (cd "$workspace" && npx supabase status >/dev/null 2>&1); then echo "supabase   up"; else echo "supabase   down"; fi
  for entry in "${pieces[@]}"; do
    IFS='|' read -r name _ _ port <<<"$entry"
    if running "$name"; then s="up (pid $(cat "$state/$name.pid"))"; else s="down"; fi
    [[ -n "$port" ]] && { port_busy "$port" && s="$s, :$port open" || s="$s, :$port closed"; }
    printf '%-10s %s\n' "$name" "$s"
  done
}

case "$action" in
  up) up ;;
  down) down ;;
  status) status ;;
  logs) tail -n 50 -f "$state/${3:?which piece: functions, react or angular}.log" ;;
  *) echo "Unknown action: $action (up, down, status, logs)"; exit 2 ;;
esac
