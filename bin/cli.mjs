#!/usr/bin/env node
// spec-archaeologist: installs the skills, agents and hooks in each tool's format.
//   npx spec-archaeologist init --tool claude|copilot [options]
//   npx spec-archaeologist costs
// One source (plugin/) and two destinations: .claude/ for Claude Code and .github/ for GitHub Copilot.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { showCosts } from "./costs.mjs";

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN = path.join(PACKAGE_ROOT, "plugin");
const VERSION = JSON.parse(readFileSync(path.join(PACKAGE_ROOT, "package.json"), "utf8")).version;
const CONFIG_FILE = ".spec-archaeologist.json";
const HOOKS_DIR = ".spec-archaeologist/hooks";
// Files this package installed, so --force never overwrites a file of the user's repository
// that happens to share a name (an agent called "planner", a skill called "migrate").
const MANIFEST = ".spec-archaeologist/installed.json";

const HELP = `spec-archaeologist ${VERSION}

Usage:
  npx spec-archaeologist init --tool <claude|copilot> [options]   Install into the current repository
  npx spec-archaeologist costs                                     Logged tokens and USD (Claude Code)

init options:
  --tool <claude|copilot>    Target tool (required).
  --reference <paths>        Original code, read-only. Comma-separated, for example src,supabase.
                             If omitted, onboarding will ask (until then nothing is protected).
  --output <path>            Folder for the map, rules, UML and documents. Default: archaeology
  --target <path>            Folder for the migrated code. Default: not set
  --metrics <path>           Folder for the token log. Default: metrics
  --language <code>          Language of the documents for people, such as en or es. Default: en
  --models <a=b,...>         Copilot only: model for each tier, for example
                             haiku="Claude Haiku X",sonnet="Claude Sonnet X",opus="Claude Opus X".
                             If omitted, the agents use Copilot's default model.
  --force                    Overwrite existing plugin files (to update). Never overwrites
                             .spec-archaeologist.json.
  --dry-run                  Show what would be done without writing anything.
  -h, --help                 This help.
  -v, --version              Version.

Alternative in Claude Code, without npm:
  /plugin marketplace add mvergaracid/spec-archaeologist
  /plugin install spec-archaeologist@spec-archaeologist
`;

// ── arguments ─────────────────────────────────────────────────────────────────
function parseArgs(argv) {
  const options = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") options.help = true;
    else if (a === "-v" || a === "--version") options.version = true;
    else if (a === "--force") options.force = true;
    else if (a === "--dry-run") options.dryRun = true;
    else if (a.startsWith("--")) {
      const [key, inline] = a.slice(2).split("=", 2);
      options[key] = inline ?? argv[++i];
    } else options._.push(a);
  }
  return options;
}

// ── writing with a report ─────────────────────────────────────────────────────
const report = [];
let options;
let manifest = null; // Set of paths from a previous install, or null before the first one.
const installed = new Set();

function loadManifest() {
  const file = path.join(process.cwd(), MANIFEST);
  if (!existsSync(file)) return null;
  try {
    return new Set(JSON.parse(readFileSync(file, "utf8")).files || []);
  } catch {
    return null;
  }
}

function trackedByGit(rel) {
  const r = spawnSync("git", ["ls-files", "--error-unmatch", "--", rel], { cwd: process.cwd(), stdio: "ignore" });
  return r.status === 0;
}

// Ours: listed by a previous install; before the first manifest, any file git does not track.
function ours(rel) {
  return manifest ? manifest.has(rel) : !trackedByGit(rel);
}

function write(dest, content) {
  const rel = path.relative(process.cwd(), dest);
  if (existsSync(dest)) {
    if (!ours(rel)) {
      report.push(["skipped (not installed by us)", rel]);
      return;
    }
    installed.add(rel);
    if (!options.force) {
      report.push(["skipped (exists)", rel]);
      return;
    }
  }
  installed.add(rel);
  report.push([existsSync(dest) ? "overwritten" : "created", rel]);
  if (options.dryRun) return;
  mkdirSync(path.dirname(dest), { recursive: true });
  writeFileSync(dest, content);
}

function saveManifest() {
  if (options.dryRun) return;
  const files = [...new Set([...(manifest || []), ...installed])].sort();
  const file = path.join(process.cwd(), MANIFEST);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ version: VERSION, files }, null, 2) + "\n");
}

function copyFolder(src, dest) {
  for (const name of readdirSync(src)) {
    const s = path.join(src, name);
    const d = path.join(dest, name);
    if (statSync(s).isDirectory()) copyFolder(s, d);
    else write(d, readFileSync(s));
  }
}

// ── agent frontmatter ─────────────────────────────────────────────────────────
function splitFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { fields: {}, body: text };
  const fields = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) fields[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { fields, body: m[2] };
}

// Claude Code tools → Copilot agent tool aliases.
const COPILOT_TOOLS = { Read: "read", Grep: "search", Glob: "search", Bash: "execute", Write: "edit", Edit: "edit", MultiEdit: "edit", WebFetch: "web", WebSearch: "web" };

function agentForCopilot(text, models) {
  const { fields, body } = splitFrontmatter(text);
  const tools = [...new Set((fields.tools || "").split(",").map((t) => COPILOT_TOOLS[t.trim()]).filter(Boolean))];
  const tier = fields.model;
  const model = tier && models[tier];
  const lines = [
    "---",
    `name: ${fields.name}`,
    `description: ${JSON.stringify(fields.description || "")}`,
    `tools: [${tools.map((t) => `'${t}'`).join(", ")}]`,
  ];
  if (model) lines.push(`model: ${JSON.stringify(model)}`);
  lines.push("---", "");
  const note = tier && !model ? `> Recommended model tier: **${tier}**. Set it with \`--models ${tier}=...\` when installing.\n\n` : "";
  return lines.join("\n") + note + body;
}

// ── hooks ─────────────────────────────────────────────────────────────────────
const HOOKS = [
  { script: "protect-reference.mjs", claude: "PreToolUse", matcher: "Edit|Write|MultiEdit|NotebookEdit|Bash", copilot: "preToolUse" },
  { script: "validate-outputs.mjs", claude: "PostToolUse", matcher: "Edit|Write|MultiEdit", copilot: "postToolUse" },
  { script: "require-evidence.mjs", claude: "Stop", copilot: "agentStop" },
  { script: "log-costs.mjs", claude: "Stop", copilot: null },
  { script: "log-costs.mjs", claude: "SubagentStop", copilot: null },
];

function claudeHooks(dest) {
  let settings = {};
  if (existsSync(dest)) {
    try {
      settings = JSON.parse(readFileSync(dest, "utf8"));
    } catch {
      throw new Error(`${path.relative(process.cwd(), dest)} is not valid JSON; fix it before installing.`);
    }
  }
  settings.hooks ??= {};
  let added = 0;
  for (const h of HOOKS) {
    const command = `node "$CLAUDE_PROJECT_DIR/${HOOKS_DIR}/${h.script}"`;
    const list = (settings.hooks[h.claude] ??= []);
    const present = list.some((g) => (g.hooks || []).some((x) => x.command === command));
    if (present) continue;
    const group = { hooks: [{ type: "command", command }] };
    if (h.matcher) group.matcher = h.matcher;
    list.push(group);
    added++;
  }
  const rel = path.relative(process.cwd(), dest);
  if (added === 0) {
    report.push(["unchanged (hooks present)", rel]);
    return;
  }
  report.push([existsSync(dest) ? `updated (+${added} hooks)` : "created", rel]);
  if (options.dryRun) return;
  mkdirSync(path.dirname(dest), { recursive: true });
  writeFileSync(dest, JSON.stringify(settings, null, 2) + "\n");
}

function copilotHooks() {
  const hooks = {};
  for (const h of HOOKS.filter((x) => x.copilot)) {
    const command = `node ${HOOKS_DIR}/${h.script}`;
    (hooks[h.copilot] ??= []).push({
      type: "command",
      bash: command,
      powershell: command,
      cwd: ".",
      env: { SA_RUNTIME: "copilot", SA_EVENT: h.copilot },
      timeoutSec: 30,
    });
  }
  return JSON.stringify({ version: 1, hooks }, null, 2) + "\n";
}

// ── init ──────────────────────────────────────────────────────────────────────
function init() {
  const tool = options.tool;
  if (!["claude", "copilot"].includes(tool)) {
    console.error("Missing --tool claude or --tool copilot.\n");
    console.error(HELP);
    process.exit(1);
  }
  const cwd = process.cwd();
  manifest = loadManifest();
  const models = Object.fromEntries(
    String(options.models || "")
      .split(",")
      .map((p) => p.split("=").map((s) => s.trim().replace(/^"|"$/g, "")))
      .filter(([k, v]) => k && v),
  );

  // 1. Project configuration.
  // An existing configuration belongs to the user: kept even with --force, so re-running init updates the plugin only.
  const configPath = path.join(cwd, CONFIG_FILE);
  let config;
  if (existsSync(configPath)) {
    config = JSON.parse(readFileSync(configPath, "utf8"));
    report.push(["kept (user configuration)", path.relative(process.cwd(), configPath)]);
  } else {
    config = {
      reference: String(options.reference || "").split(",").map((s) => s.trim()).filter(Boolean),
      output: options.output || "archaeology",
      target: options.target || null,
      metrics: options.metrics || "metrics",
      language: options.language || "en",
    };
    write(configPath, JSON.stringify(config, null, 2) + "\n");
  }

  // 2. Hook scripts, shared by both tools.
  copyFolder(path.join(PLUGIN, "hooks", "scripts"), path.join(cwd, HOOKS_DIR));

  // 3. Skills (same SKILL.md format in both), agents and hook registration.
  const agents = readdirSync(path.join(PLUGIN, "agents")).filter((f) => f.endsWith(".md"));
  if (tool === "claude") {
    copyFolder(path.join(PLUGIN, "skills"), path.join(cwd, ".claude", "skills"));
    for (const a of agents) write(path.join(cwd, ".claude", "agents", a), readFileSync(path.join(PLUGIN, "agents", a)));
    claudeHooks(path.join(cwd, ".claude", "settings.json"));
  } else {
    copyFolder(path.join(PLUGIN, "skills"), path.join(cwd, ".github", "skills"));
    for (const a of agents) {
      const text = readFileSync(path.join(PLUGIN, "agents", a), "utf8");
      write(path.join(cwd, ".github", "agents", a.replace(/\.md$/, ".agent.md")), agentForCopilot(text, models));
    }
    write(path.join(cwd, ".github", "hooks", "spec-archaeologist.json"), copilotHooks());
  }
  saveManifest();

  // Report.
  console.log(`spec-archaeologist ${VERSION} · install for ${tool === "claude" ? "Claude Code" : "GitHub Copilot"}${options.dryRun ? " (dry run)" : ""}\n`);
  for (const [status, file] of report) console.log(`  ${status.padEnd(30)} ${file}`);
  if (report.some(([status]) => status === "skipped (not installed by us)")) {
    console.log(`\nSome files already belong to this repository and were left untouched, even with --force.`);
  }
  if (report.some(([status]) => status === "skipped (exists)")) {
    console.log(`\nSome files already existed and were not updated. Run again with --force to update them.`);
  }
  console.log(
    config.reference.length
      ? `\nReference code (read-only): ${config.reference.join(", ")}`
      : `\nWarning: no --reference given. Nothing is protected until onboarding sets it.`,
  );
  console.log(`Output: ${config.output}${config.target ? ` · Migration target: ${config.target}` : ""} · Language: ${config.language}`);
  console.log(
    tool === "claude"
      ? `\nNext step: open Claude Code in this folder and ask for "/onboarding" or "help me understand this system".`
      : `\nNext step: open Copilot (CLI, VS Code or the app) in this folder and ask it to "use the onboarding skill".` +
          (Object.keys(models).length ? "" : `\nNote: the agents use Copilot's default model. To set a model per agent, reinstall with --models.`),
  );
}

// ── main ──────────────────────────────────────────────────────────────────────
options = parseArgs(process.argv.slice(2));
const command = options._[0];
if (options.version) console.log(VERSION);
else if (options.help || !command) console.log(HELP);
else if (command === "costs") showCosts({ cwd: process.cwd(), pluginDir: PLUGIN });
else if (command === "init") {
  try {
    init();
  } catch (e) {
    console.error(`Error: ${e.message}`);
    process.exit(1);
  }
} else {
  console.error(`Unknown command: ${command}\n`);
  console.error(HELP);
  process.exit(1);
}
