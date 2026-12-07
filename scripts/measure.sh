#!/usr/bin/env bash
# Case-study tool (not part of the npm package).
# Runs one phase headless in the user's workspace and logs its cost.
#
# Usage:  scripts/measure.sh <workspace> <phase> <development|measurement> "<prompt>"
# E.g.:   scripts/measure.sh ../atomic-crm-migration onboarding-tasks development "/onboarding MODULES=tasks"
#
# - development: runs to test and fix the plugin (cost of building it).
# - measurement: the run that gets published (cost of using it).
# The result (USD, turns, duration) is appended to <metrics>/runs.jsonl in the workspace,
# and the hooks log tokens per agent to <metrics>/costs.jsonl with the same label.
#
# Subscription quota (optional): the weekly usage % shown in claude.ai → Settings → Usage, before and
# after the run. Given with SA_QUOTA_BEFORE / SA_QUOTA_AFTER, or asked for when run in a terminal.
# It shows how much of a plan each phase uses, next to the API-equivalent USD.
set -euo pipefail

workspace="${1:?Missing workspace}"
phase="${2:?Missing phase name}"
label="${3:?Missing label: development or measurement}"
prompt="${4:?Missing prompt}"
[[ "$label" == "development" || "$label" == "measurement" ]] || { echo "Label must be development or measurement" >&2; exit 1; }

# Resolved before cd: BASH_SOURCE may be relative to the caller's directory.
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[[ -f "$here/progress.mjs" ]] || { echo "Missing $here/progress.mjs" >&2; exit 1; }

cd "$workspace"
metrics="$(node -e 'try{console.log(require("./.spec-archaeologist.json").metrics||"metrics")}catch{console.log("metrics")}')"
mkdir -p "$metrics"

# Tools allowed without asking: reading, writing (the hooks protect the reference),
# subagents and read-only commands. Extend with SA_TOOLS (comma-separated).
# Passed as a single comma-separated argument: patterns such as "Bash(git log:*)" contain spaces.
allowed="Read,Grep,Glob,Write,Edit,Agent,Task,Bash(ls:*),Bash(find:*),Bash(grep:*),Bash(wc:*),Bash(cat:*),Bash(head:*),Bash(tail:*),Bash(git log:*),Bash(git show:*),Bash(git rev-parse:*),Bash(git ls-files:*),Bash(cp:*),Bash(mkdir:*),Bash(npx spec-archaeologist:*),Bash(npx --no-install spec-archaeologist:*)${SA_TOOLS:+,$SA_TOOLS}"

ask_quota() {
  local value=""
  if [[ -t 0 ]]; then read -r -p "$1 (weekly usage %, Enter to skip): " value; fi
  [[ "$value" =~ ^[0-9]+([.][0-9]+)?$ ]] && echo "$value" || echo ""
}
quota_before="${SA_QUOTA_BEFORE:-$(ask_quota "Quota before")}"

started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
# stream-json + progress.mjs: a live log in the terminal (stderr) and the final result on stdout.
# caffeinate (macOS): a headless run can last long; if the machine sleeps, the dev server dies and
# browser tests hang until their timeout while the agent keeps spending.
keep_awake=()
command -v caffeinate >/dev/null && keep_awake=(caffeinate -i)
result="$(SA_LABEL="$label" "${keep_awake[@]}" claude -p "$prompt" --output-format stream-json --verbose --permission-mode acceptEdits --allowedTools "$allowed" | node "$here/progress.mjs")"

quota_after="${SA_QUOTA_AFTER:-$(ask_quota "Quota after")}"

echo "$result" | node -e '
  let s = ""; process.stdin.on("data", d => s += d).on("end", () => {
    const r = JSON.parse(s);
    const [phase, label, date, before, after] = process.argv.slice(1);
    const quota = before && after ? { weekly_before: +before, weekly_after: +after, weekly_used: +(after - before).toFixed(2) } : null;
    process.stdout.write(JSON.stringify({ date, phase, label, quota, ...r }) + "\n");
  });' "$phase" "$label" "$started" "$quota_before" "$quota_after" >> "$metrics/runs.jsonl"

echo "$result" | node -e '
  let s = ""; process.stdin.on("data", d => s += d).on("end", () => {
    const r = JSON.parse(s);
    console.log(r.result);
    console.error(`\n[${process.argv[1]} · ${process.argv[2]}] USD ${r.total_cost_usd} · ${r.num_turns} turns · ${Math.round(r.duration_ms / 1000)} s`);
  });' "$phase" "$label"
