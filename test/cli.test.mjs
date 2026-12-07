// Installer tests: npx spec-archaeologist init --tool claude|copilot, and the costs command.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../bin/cli.mjs");

const init = (dir, ...args) => spawnSync("node", [CLI, "init", ...args], { cwd: dir, encoding: "utf8" });
const fresh = () => mkdtempSync(path.join(tmpdir(), "sa-cli-"));
const read = (dir, f) => readFileSync(path.join(dir, f), "utf8");

test("without --tool it fails and shows help", () => {
  const r = init(fresh());
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--tool claude or --tool copilot/);
});

test("Claude Code: skills, agents, scripts, config and hooks in settings.json", () => {
  const dir = fresh();
  const r = init(dir, "--tool", "claude", "--reference", "apps/web-react", "--output", "docs/archaeology", "--target", "apps/web-angular", "--language", "es");
  assert.equal(r.status, 0, r.stderr);
  for (const f of [
    ".claude/skills/onboarding/SKILL.md",
    ".claude/skills/onboarding/style.css",
    ".claude/skills/extract-rules/rules.schema.json",
    ".claude/agents/verifier.md",
    ".claude/agents/migration-planner.md",
    ".claude/agents/migration-implementer.md",
    ".claude/agents/rule-tester.md",
    ".claude/skills/migrate/SKILL.md",
    ".spec-archaeologist/hooks/lib.mjs",
    ".spec-archaeologist/hooks/protect-reference.mjs",
  ]) assert.ok(existsSync(path.join(dir, f)), f);
  const config = JSON.parse(read(dir, ".spec-archaeologist.json"));
  assert.deepEqual(config.reference, ["apps/web-react"]);
  assert.equal(config.output, "docs/archaeology");
  assert.equal(config.language, "es");
  const settings = JSON.parse(read(dir, ".claude/settings.json"));
  assert.equal(settings.hooks.PreToolUse[0].matcher, "Edit|Write|MultiEdit|NotebookEdit|Bash");
  assert.match(settings.hooks.PreToolUse[0].hooks[0].command, /\$CLAUDE_PROJECT_DIR\/\.spec-archaeologist\/hooks\/protect-reference\.mjs/);
  assert.equal(settings.hooks.Stop.length, 2);
});

test("Claude Code: keeps existing settings and does not duplicate hooks on reinstall", () => {
  const dir = fresh();
  mkdirSync(path.join(dir, ".claude"));
  writeFileSync(path.join(dir, ".claude/settings.json"), JSON.stringify({ permissions: { allow: ["Bash(npm test)"] } }));
  init(dir, "--tool", "claude");
  init(dir, "--tool", "claude");
  const settings = JSON.parse(read(dir, ".claude/settings.json"));
  assert.deepEqual(settings.permissions.allow, ["Bash(npm test)"]);
  assert.equal(settings.hooks.PreToolUse.length, 1);
  assert.equal(settings.hooks.SubagentStop.length, 1);
});

test("Copilot: skills in .github/skills, .agent.md agents and version 1 hooks", () => {
  const dir = fresh();
  const r = init(dir, "--tool", "copilot", "--models", "opus=Opus Model,haiku=Haiku Model");
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(path.join(dir, ".github/skills/generate-uml/SKILL.md")));
  const verifier = read(dir, ".github/agents/verifier.agent.md");
  assert.match(verifier, /^---\nname: verifier\n/);
  assert.match(verifier, /tools: \['read', 'search', 'execute', 'edit'\]/);
  assert.match(verifier, /model: "Opus Model"/);
  const implementer = read(dir, ".github/agents/migration-implementer.agent.md");
  assert.match(implementer, /model: "Haiku Model"/);
  assert.ok(existsSync(path.join(dir, ".github/skills/migrate/SKILL.md")));
  const archaeologist = read(dir, ".github/agents/archaeologist.agent.md");
  assert.doesNotMatch(archaeologist, /^model:/m);
  assert.match(archaeologist, /Recommended model tier: \*\*sonnet\*\*/);
  const hooks = JSON.parse(read(dir, ".github/hooks/spec-archaeologist.json"));
  assert.equal(hooks.version, 1);
  assert.deepEqual(Object.keys(hooks.hooks).sort(), ["agentStop", "postToolUse", "preToolUse"]);
  assert.equal(hooks.hooks.preToolUse[0].env.SA_RUNTIME, "copilot");
  assert.equal(hooks.hooks.preToolUse[0].env.SA_EVENT, "preToolUse");
  assert.ok(!existsSync(path.join(dir, ".claude")));
});

test("does not overwrite without --force and --dry-run writes nothing", () => {
  const dir = fresh();
  writeFileSync(path.join(dir, ".spec-archaeologist.json"), '{"reference":["mine"]}');
  const r = init(dir, "--tool", "copilot");
  assert.match(r.stdout, /kept \(user configuration\)\s+\.spec-archaeologist\.json/);
  assert.equal(read(dir, ".spec-archaeologist.json"), '{"reference":["mine"]}');
  const dry = fresh();
  init(dry, "--tool", "claude", "--dry-run");
  assert.ok(!existsSync(path.join(dry, ".claude")));
});

test("--force updates plugin files but keeps the user configuration and reports it", () => {
  const dir = fresh();
  init(dir, "--tool", "claude", "--reference", "src", "--language", "es");
  const skill = path.join(dir, ".claude/skills/onboarding/SKILL.md");
  writeFileSync(skill, "old");
  const again = init(dir, "--tool", "claude", "--reference", "other");
  assert.match(again.stdout, /Run again with --force/);
  assert.equal(readFileSync(skill, "utf8"), "old");
  const r = init(dir, "--tool", "claude", "--force", "--reference", "other");
  assert.equal(r.status, 0, r.stderr);
  assert.notEqual(readFileSync(skill, "utf8"), "old");
  const config = JSON.parse(read(dir, ".spec-archaeologist.json"));
  assert.deepEqual(config.reference, ["src"]);
  assert.equal(config.language, "es");
  assert.match(r.stdout, /Reference code \(read-only\): src\b/);
  assert.match(r.stdout, /Language: es/);
});

test("--force never overwrites a file of the repository that shares a name with a plugin file", () => {
  const dir = fresh();
  // A repository with its own agent called like one of ours, tracked by git.
  mkdirSync(path.join(dir, ".claude/agents"), { recursive: true });
  const own = path.join(dir, ".claude/agents/verifier.md");
  writeFileSync(own, "the repository's own verifier");
  spawnSync("git", ["init", "-q"], { cwd: dir });
  spawnSync("git", ["add", "."], { cwd: dir });
  const first = init(dir, "--tool", "claude", "--force");
  assert.equal(first.status, 0, first.stderr);
  assert.equal(readFileSync(own, "utf8"), "the repository's own verifier");
  assert.match(first.stdout, /skipped \(not installed by us\)\s+\.claude\/agents\/verifier\.md/);
  // Files installed by us are recorded and updated by later --force runs.
  const manifest = JSON.parse(read(dir, ".spec-archaeologist/installed.json"));
  assert.ok(manifest.files.includes(".claude/skills/migrate/SKILL.md"));
  assert.ok(!manifest.files.includes(".claude/agents/verifier.md"));
  const again = init(dir, "--tool", "claude", "--force");
  assert.match(again.stdout, /overwritten\s+\.claude\/skills\/migrate\/SKILL\.md/);
  assert.equal(readFileSync(own, "utf8"), "the repository's own verifier");
});

test("without --reference it warns that nothing is protected and uses the defaults", () => {
  const dir = fresh();
  const r = init(dir, "--tool", "claude");
  assert.match(r.stdout, /no --reference given/);
  const config = JSON.parse(read(dir, ".spec-archaeologist.json"));
  assert.deepEqual(config.reference, []);
  assert.equal(config.output, "archaeology");
  assert.equal(config.language, "en");
});

test("costs: sums tokens by label and prices them with the package pricing", () => {
  const dir = fresh();
  mkdirSync(path.join(dir, "metrics"));
  const entry = (event, agent, label, model, output) =>
    JSON.stringify({ event, session: "s1", agent, label, by_model: { [model]: { input: 0, output, cache_write: 0, cache_read: 0 } } });
  writeFileSync(
    path.join(dir, "metrics/costs.jsonl"),
    [
      entry("SubagentStop", "verifier", "development", "claude-opus-5-5", 1_000_000),
      entry("Stop", "main", "development", "claude-opus-5-5", 10),
      entry("Stop", "main", "development", "claude-opus-5-5", 500_000),
    ].join("\n") + "\n",
  );
  const r = spawnSync("node", [CLI, "costs"], { cwd: dir, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  // verifier: 1M output × 20 = 20 USD; main: last entry only, 0.5M × 20 = 10 USD.
  assert.match(r.stdout, /Total development: USD 30\.0000/);
});
