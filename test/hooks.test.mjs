// Hook tests with Claude Code (snake_case) and GitHub Copilot (camelCase) inputs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../plugin/hooks/scripts");

function project(config) {
  const dir = mkdtempSync(path.join(tmpdir(), "sa-hooks-"));
  if (config) writeFileSync(path.join(dir, ".spec-archaeologist.json"), JSON.stringify(config));
  return dir;
}

function run(script, input, dir, env = {}) {
  const r = spawnSync("node", [path.join(SCRIPTS, script)], {
    input: JSON.stringify(input),
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir, SA_RUNTIME: "", ...env },
    encoding: "utf8",
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

const COPILOT = { SA_RUNTIME: "copilot", SA_EVENT: "preToolUse" };

test("nothing is blocked when no reference is configured", () => {
  const dir = project();
  const r = run("protect-reference.mjs", { tool_name: "Edit", tool_input: { file_path: path.join(dir, "src/x.ts") } }, dir);
  assert.equal(r.code, 0);
});

test("Claude Code: blocks editing the reference code", () => {
  const dir = project({ reference: ["legacy"] });
  const r = run("protect-reference.mjs", { tool_name: "Edit", tool_input: { file_path: path.join(dir, "legacy/app/x.ts") } }, dir);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /read-only/);
});

test("Claude Code: allows writing outside the reference", () => {
  const dir = project({ reference: ["legacy"] });
  const r = run("protect-reference.mjs", { tool_name: "Write", tool_input: { file_path: path.join(dir, "archaeology/rules.json") } }, dir);
  assert.equal(r.code, 0);
});

test("the reference is set in .spec-archaeologist.json", () => {
  const dir = project({ reference: ["apps/web-react"] });
  const blocked = run("protect-reference.mjs", { tool_name: "Edit", tool_input: { file_path: "apps/web-react/src/a.tsx" } }, dir);
  const free = run("protect-reference.mjs", { tool_name: "Edit", tool_input: { file_path: "legacy/a.tsx" } }, dir);
  assert.equal(blocked.code, 2);
  assert.equal(free.code, 0);
});

test("Claude Code: blocks rm on the reference and allows reading or installing dependencies", () => {
  const dir = project({ reference: ["apps/web-react"] });
  const bash = (command) => run("protect-reference.mjs", { tool_name: "Bash", tool_input: { command } }, dir).code;
  assert.equal(bash("rm -rf apps/web-react/src"), 2);
  assert.equal(bash("echo x > apps/web-react/a.txt"), 2);
  assert.equal(bash("grep -rn status apps/web-react/src"), 0);
  assert.equal(bash("cd apps/web-react && npm install"), 0);
});

test("heredoc bodies that mention the reference are not treated as writes to it", () => {
  const dir = project({ reference: ["src"] });
  const bash = (command) => run("protect-reference.mjs", { tool_name: "Bash", tool_input: { command } }, dir).code;
  assert.equal(bash("cat > archaeology/glossary.html <<'EOF'\n<li><code>src/tasks/Task.tsx:42</code></li>\nEOF"), 0);
  assert.equal(bash("cat > src/tasks/x.ts <<'EOF'\nexport {}\nEOF"), 2);
});

test("Copilot: denies with permissionDecision on stdout (toolName/toolArgs)", () => {
  const dir = project({ reference: ["legacy"] });
  const r = run("protect-reference.mjs", { toolName: "edit", toolArgs: { path: "legacy/a.ts" } }, dir, COPILOT);
  assert.equal(r.code, 0);
  const out = JSON.parse(r.stdout);
  assert.equal(out.permissionDecision, "deny");
  assert.match(out.permissionDecisionReason, /read-only/);
});

test("Copilot: toolArgs as a JSON string and a shell command", () => {
  const dir = project({ reference: ["legacy"] });
  const r = run("protect-reference.mjs", { toolName: "bash", toolArgs: JSON.stringify({ command: "rm legacy/a.ts" }) }, dir, COPILOT);
  assert.equal(JSON.parse(r.stdout).permissionDecision, "deny");
});

test("Copilot: reads are allowed (no output)", () => {
  const dir = project({ reference: ["legacy"] });
  const r = run("protect-reference.mjs", { toolName: "view", toolArgs: { path: "legacy/a.ts" } }, dir, COPILOT);
  assert.equal(r.code, 0);
  assert.equal(r.stdout, "");
});

test("validate-outputs uses the configured output folder and rejects curves in Mermaid", () => {
  const dir = project({ output: "docs/archaeology" });
  mkdirSync(path.join(dir, "docs/archaeology/uml"), { recursive: true });
  const file = path.join(dir, "docs/archaeology/uml/states.mmd");
  writeFileSync(file, '%%{init: {"flowchart": {"curve": "basis"}}}%%\n%% rules: R-A-01\nstateDiagram-v2\n  A --> B\n');
  assert.equal(run("validate-outputs.mjs", { tool_name: "Write", tool_input: { file_path: file } }, dir).code, 2);
  writeFileSync(file, '%%{init: {"flowchart": {"curve": "linear"}}}%%\n%% rules: R-A-01\nstateDiagram-v2\n  A --> B\n');
  assert.equal(run("validate-outputs.mjs", { tool_name: "Write", tool_input: { file_path: file } }, dir).code, 0);
});

test("validate-outputs accepts a valid rule and rejects evidence without file:line", () => {
  const dir = project({ output: "out" });
  mkdirSync(path.join(dir, "out"), { recursive: true });
  const file = path.join(dir, "out/rules.json");
  const rule = { id: "R-TASKS-01", module: "tasks", statement: "A task is overdue after its due date.", kind: "explicit", evidence: ["src/tasks/Task.tsx:42"], confidence: 0.9, source: "ui" };
  writeFileSync(file, JSON.stringify({ system: "x", commit: "y", rules: [rule] }));
  assert.equal(run("validate-outputs.mjs", { tool_name: "Write", tool_input: { file_path: file } }, dir).code, 0);
  writeFileSync(file, JSON.stringify({ system: "x", commit: "y", rules: [{ ...rule, evidence: ["somewhere"] }] }));
  const r = run("validate-outputs.mjs", { tool_name: "Write", tool_input: { file_path: file } }, dir);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /file:line/);
});

test("validate-outputs: traceability requires a test to mark a rule preserved and known rule IDs", () => {
  const dir = project({ output: "out" });
  mkdirSync(path.join(dir, "out"), { recursive: true });
  writeFileSync(path.join(dir, "out/rules.json"), JSON.stringify({ system: "x", commit: "y", rules: [{ id: "R-TASKS-01" }] }));
  const file = path.join(dir, "out/traceability.json");
  const check = (rules) => {
    writeFileSync(file, JSON.stringify({ rules }));
    return run("validate-outputs.mjs", { tool_name: "Write", tool_input: { file_path: file } }, dir);
  };
  const ok = { id: "R-TASKS-01", module: "tasks", original: ["src/a.tsx:1"], migrated: ["app/a.ts:3"], test: "t.spec.ts › R-TASKS-01", status: "preserved" };
  assert.equal(check([ok]).code, 0);
  const noTest = check([{ ...ok, test: null }]);
  assert.equal(noTest.code, 2);
  assert.match(noTest.stderr, /without a test/);
  assert.match(check([{ ...ok, id: "R-TASKS-99" }]).stderr, /not in rules.json/);
  assert.equal(check([{ ...ok, status: "untested", test: null }]).code, 2);
  assert.equal(check([{ ...ok, status: "untested", test: null, reason: "No e2e setup yet" }]).code, 0);
  assert.equal(check([{ ...ok, migrated: [], reason: "Enforced by a database trigger" }]).code, 0);
  const scoped = { ...ok, status: "out_of_scope", migrated: [], reason: "Demo mode is not part of the target stack" };
  const noDecision = check([scoped]);
  assert.equal(noDecision.code, 2);
  assert.match(noDecision.stderr, /user decision/);
  assert.equal(check([{ ...scoped, decision: { by: "agent", date: "2026-12-11" } }]).code, 2);
  assert.equal(check([{ ...scoped, decision: { by: "user", date: "2026-12-11" } }]).code, 0);
  assert.equal(check([{ ...scoped, reason: undefined, decision: { by: "user", date: "2026-12-11" } }]).code, 2);
});

test("validate-outputs: plan steps need instructions, a known status and catalog rules (Copilot input)", () => {
  const dir = project({ output: "out" });
  mkdirSync(path.join(dir, "out/migration/tasks"), { recursive: true });
  writeFileSync(path.join(dir, "out/rules.json"), JSON.stringify({ system: "x", commit: "y", rules: [{ id: "R-TASKS-01" }] }));
  const file = path.join(dir, "out/migration/tasks/plan.json");
  const check = (steps) => {
    writeFileSync(file, JSON.stringify({ module: "tasks", steps }));
    return run("validate-outputs.mjs", { toolName: "edit", toolArgs: { path: file } }, dir, { SA_RUNTIME: "copilot", SA_EVENT: "postToolUse" });
  };
  const step = { id: 1, title: "Skeleton", files: [], rules: [], instructions: "Create the app.", check: "npm run build", status: "pending" };
  assert.equal(check([step, { ...step, id: 2, rules: ["R-TASKS-01"] }]).code, 0);
  assert.match(check([{ ...step, rules: ["R-DEALS-01"] }]).stderr, /not in rules.json/);
  assert.match(check([{ ...step, status: "blocked" }]).stderr, /without a 'reason'/);
});

test("require-evidence blocks rules without evidence and honors stop_hook_active", () => {
  const dir = project({ output: "out" });
  mkdirSync(path.join(dir, "out"), { recursive: true });
  writeFileSync(path.join(dir, "out/rules.json"), JSON.stringify({ system: "x", commit: "y", rules: [{ id: "R-A-01", evidence: [] }] }));
  assert.equal(run("require-evidence.mjs", {}, dir).code, 2);
  assert.equal(run("require-evidence.mjs", { stop_hook_active: true }, dir).code, 0);
});
