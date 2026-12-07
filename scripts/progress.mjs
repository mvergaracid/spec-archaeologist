// Case-study tool: turns Claude Code's stream-json output into a live, one-line-per-step log.
// Progress goes to stderr (the terminal); the final "result" event goes to stdout as JSON,
// so callers can capture it exactly like --output-format json.
//
//   claude -p "..." --output-format stream-json --verbose | node scripts/progress.mjs
import readline from "node:readline";

const start = Date.now();
const agentByToolUse = new Map(); // Agent/Task tool_use id → subagent type
const elapsed = () => {
  const s = Math.round((Date.now() - start) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const short = (text, n = 90) => {
  const one = String(text ?? "").replace(/\s+/g, " ").trim();
  return one.length > n ? one.slice(0, n - 1) + "…" : one;
};
const log = (who, what) => process.stderr.write(`[${elapsed()}] ${who.padEnd(14)} ${what}\n`);

function describeTool({ name, input = {} }) {
  if (name === "Agent" || name === "Task") return `▶ starts ${input.subagent_type || "subagent"}: ${short(input.description, 60)}`;
  if (name === "Skill") return `◆ skill ${input.skill}`;
  if (name === "Bash") return `$ ${short(input.command)}`;
  if (name === "Read") return `read ${short(input.file_path, 80)}`;
  if (name === "Write" || name === "Edit") return `${name.toLowerCase()} ${short(input.file_path, 80)}`;
  if (name === "Grep") return `grep ${short(input.pattern, 50)} ${input.path ? "in " + short(input.path, 40) : ""}`;
  if (name === "Glob") return `glob ${short(input.pattern, 70)}`;
  return `${name} ${short(JSON.stringify(input), 70)}`;
}

let result = null;
for await (const line of readline.createInterface({ input: process.stdin })) {
  let ev;
  try {
    ev = JSON.parse(line);
  } catch {
    continue;
  }
  const who = ev.parent_tool_use_id ? agentByToolUse.get(ev.parent_tool_use_id) || "subagent" : "main";
  if (ev.type === "system" && ev.subtype === "init") log("main", `session ${ev.session_id} · model ${ev.model}`);
  if (ev.type === "assistant") {
    for (const block of ev.message?.content || []) {
      if (block.type === "tool_use") {
        if (block.name === "Agent" || block.name === "Task") agentByToolUse.set(block.id, block.input?.subagent_type || "subagent");
        log(who, describeTool(block));
      } else if (block.type === "text" && block.text.trim()) log(who, `“${short(block.text, 100)}”`);
    }
  }
  if (ev.type === "user") {
    for (const block of ev.message?.content || []) {
      if (block.type === "tool_result" && agentByToolUse.has(block.tool_use_id)) log(who, `■ ${agentByToolUse.get(block.tool_use_id)} finished`);
      else if (block.type === "tool_result" && block.is_error) log(who, `✗ ${short(typeof block.content === "string" ? block.content : JSON.stringify(block.content), 100)}`);
    }
  }
  if (ev.type === "result") {
    result = ev;
    log("main", `done · ${ev.subtype} · USD ${ev.total_cost_usd} · ${ev.num_turns} turns`);
  }
}
if (result) process.stdout.write(JSON.stringify(result) + "\n");
else {
  process.stderr.write("No result event received.\n");
  process.exit(1);
}
