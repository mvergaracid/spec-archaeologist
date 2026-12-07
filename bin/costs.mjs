// npx spec-archaeologist costs: summarizes the tokens and cost logged in <metrics>/.
//   - costs.jsonl: what the hooks log (tokens per agent and model, Claude Code only).
//   - runs.jsonl: headless runs (cost reported by Claude Code), if any.
// Prices come from plugin/pricing.json and can be overridden with <metrics>/pricing.json.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

function readJsonl(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .flatMap((l) => {
      try {
        return [JSON.parse(l)];
      } catch {
        return [];
      }
    });
}

function readJson(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

// Price of a model: the longest key contained in the id (claude-opus-5-5 before claude-opus-5).
function priceOf(pricing, model) {
  const key = Object.keys(pricing)
    .filter((k) => !k.startsWith("_") && model.includes(k))
    .sort((a, b) => b.length - a.length)[0];
  return key ? pricing[key] : null;
}

export function computeCosts({ cwd, pluginDir }) {
  const config = { metrics: "metrics", ...readJson(path.join(cwd, ".spec-archaeologist.json")) };
  const dir = path.join(cwd, config.metrics);
  const pricing = { ...readJson(path.join(pluginDir, "pricing.json")), ...readJson(path.join(dir, "pricing.json")) };

  // The Stop hook logs the cumulative main transcript on every turn: keep the last entry per session.
  // Subagents are logged once each when they finish.
  const lastStop = new Map();
  const subagents = [];
  for (const r of readJsonl(path.join(dir, "costs.jsonl"))) {
    if (/^(agent)?stop$/i.test(r.event || "")) lastStop.set(r.session, r);
    else subagents.push(r);
  }

  const rows = new Map();
  for (const r of [...lastStop.values(), ...subagents]) {
    for (const [model, u] of Object.entries(r.by_model || {})) {
      const key = `${r.label || "unlabeled"}|${r.agent}|${model}`;
      const row = rows.get(key) || { label: r.label || "unlabeled", agent: r.agent, model, input: 0, output: 0, cache_write: 0, cache_read: 0, usd: 0, unpriced: false };
      for (const k of ["input", "output", "cache_write", "cache_read"]) row[k] += u[k] || 0;
      rows.set(key, row);
    }
  }
  for (const row of rows.values()) {
    const p = priceOf(pricing, row.model);
    if (!p) row.unpriced = true;
    else row.usd = (row.input * p.input + row.output * p.output + row.cache_write * p.cache_write + row.cache_read * p.cache_read) / 1e6;
  }

  return { dir, rows: [...rows.values()], runs: readJsonl(path.join(dir, "runs.jsonl")) };
}

export function showCosts(opts) {
  const { dir, rows, runs } = computeCosts(opts);
  if (!rows.length && !runs.length) {
    console.log(`No costs logged in ${path.relative(opts.cwd, dir) || "."}/ yet.`);
    console.log("In Claude Code they are logged automatically when each agent finishes. In Copilot, check the premium requests in your GitHub account.");
    return;
  }
  if (rows.length) {
    console.log("Tokens and cost by label, agent and model (logged by the hooks)\n");
    console.table(
      rows.map((r) => ({
        label: r.label,
        agent: r.agent,
        model: r.model,
        input: r.input,
        output: r.output,
        "cache write": r.cache_write,
        "cache read": r.cache_read,
        usd: r.unpriced ? "no price" : r.usd.toFixed(4),
      })),
    );
    const byLabel = {};
    for (const r of rows) byLabel[r.label] = (byLabel[r.label] || 0) + r.usd;
    for (const [label, usd] of Object.entries(byLabel)) console.log(`  Total ${label}: USD ${usd.toFixed(4)}`);
  }
  if (runs.length) {
    console.log("\nHeadless runs (cost reported by Claude Code)\n");
    console.table(
      runs.map((r) => ({
        date: (r.date || "").slice(0, 16),
        label: r.label,
        phase: r.phase,
        usd: r.total_cost_usd,
        turns: r.num_turns ?? "",
        minutes: Math.round((r.duration_ms || 0) / 6000) / 10,
        "weekly %": r.quota ? `${r.quota.weekly_before} → ${r.quota.weekly_after} (+${r.quota.weekly_used})` : "",
        "usd per 1%": r.quota && r.quota.weekly_used > 0 ? (r.total_cost_usd / r.quota.weekly_used).toFixed(2) + (r.quota.note ? " *" : "") : "",
      })),
    );
  }
  if (runs.some((r) => r.quota?.note)) console.log("* Approximate quota: see the note in runs.jsonl.");
  console.log("\nPrices: plugin/pricing.json in the package; to change them, create pricing.json in the metrics folder.");
}
