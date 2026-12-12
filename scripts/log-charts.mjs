#!/usr/bin/env node
// Case-study tool (not part of the npm package).
// Regenerates the "Resultados en gráficos" section of docs/04-bitacora.html from the workspace data:
// metrics/runs.jsonl, archaeology/rules.json and archaeology/questionnaire-after-<module>.json.
//
// Usage: node scripts/log-charts.mjs ../atomic-crm-migration
import { readFileSync, writeFileSync } from "node:fs";
const ws = process.argv[2] ?? "../atomic-crm-migration";
const log = new URL("../docs/04-bitacora.html", import.meta.url);
const runs = readFileSync(`${ws}/metrics/runs.jsonl`, "utf8").trim().split("\n").map(JSON.parse);
const rules = JSON.parse(readFileSync(`${ws}/archaeology/rules.json`, "utf8")).rules;
const modules = ["tasks", "deals", "contacts"];
const sum = f => +runs.filter(f).reduce((a, r) => a + r.total_cost_usd, 0).toFixed(2);
const cost = Object.fromEntries(modules.map(m => [m, {
  onboarding: sum(r => r.phase.startsWith(`onboarding-${m}`)),
  migration: sum(r => r.phase.startsWith(`migration-${m}`)) || null,
}]));
const nRules = Object.fromEntries(modules.map(m => [m, rules.filter(r => r.module === m).length]));
const verif = Object.fromEntries(modules.map(m => [m, {
  confirmed: rules.filter(r => r.module === m && r.verification === "confirmed").length,
  adjusted: rules.filter(r => r.module === m && r.verification === "adjusted").length,
}]));
const quiz = Object.fromEntries(modules.map(m => [m, JSON.parse(readFileSync(`${ws}/archaeology/questionnaire-after-${m}.json`, "utf8")).summary]));

// Light-mode colors, used if docs/style.css has not loaded (e.g. an old cached copy).
const FALLBACK = { 1: "#257de0", 2: "#f47230", ok: "#1a7f37", warn: "#d4a72c", err: "#cf222e", none: "#c4c9cf" };
const fmt = (v, d = 2) => v.toLocaleString("es-CL", { minimumFractionDigits: d, maximumFractionDigits: d });
const usd = v => `USD ${fmt(v)}`;
const W = 640, LABEL = 92, RIGHT = 120, PLOT = W - LABEL - RIGHT;

// Grouped horizontal bars: two series per module.
function grouped(id, title, desc, data, series, valueFmt) {
  const max = Math.max(...modules.flatMap(m => series.map(s => data[m][s.key] ?? 0)));
  const barH = 20, gap = 2, groupGap = 24, top = 8;
  const groupH = series.length * barH + (series.length - 1) * gap;
  const H = top + modules.length * groupH + (modules.length - 1) * groupGap + 28;
  const x = v => (v / max) * PLOT;
  let g = "";
  modules.forEach((m, i) => {
    const y0 = top + i * (groupH + groupGap);
    g += `<text class="cat" x="${LABEL - 10}" y="${y0 + groupH / 2}" text-anchor="end" dominant-baseline="central">${m}</text>`;
    series.forEach((s, j) => {
      const v = data[m][s.key], y = y0 + j * (barH + gap);
      if (v == null) {
        g += `<text class="note" x="${LABEL + 6}" y="${y + barH / 2}" dominant-baseline="central">${s.label}: pendiente</text>`;
        return;
      }
      const w = Math.max(x(v), 2);
      g += `<g class="mark"><title>${m} · ${s.label}: ${valueFmt(v)}</title>` +
        `<rect x="${LABEL}" y="${y - 3}" width="${PLOT + RIGHT}" height="${barH + 6}" class="hit" fill="transparent"/>` +
        `<path d="M${LABEL},${y} h${w - 4} a4,4 0 0 1 4,4 v${barH - 8} a4,4 0 0 1 -4,4 h${-(w - 4)} z" style="fill:var(--viz-${s.slot}, ${FALLBACK[s.slot]})"/>` +
        `<text class="val" x="${LABEL + w + 6}" y="${y + barH / 2}" dominant-baseline="central">${valueFmt(v)}</text></g>`;
    });
  });
  const axisY = H - 18;
  g += `<line class="axis" x1="${LABEL}" x2="${LABEL}" y1="0" y2="${axisY}"/>`;
  return figure(id, title, desc, `<svg viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="${id}-t"><title id="${id}-t">${title}</title>${g}</svg>`,
    legend(series));
}

// 100 % stacked horizontal bars with counts in the segments.
function stacked(id, title, desc, data, parts, extra) {
  const barH = 28, gapY = 16, top = 8;
  const H = top + modules.length * (barH + gapY) + 4;
  let g = "";
  modules.forEach((m, i) => {
    const y = top + i * (barH + gapY);
    const total = parts.reduce((a, p) => a + (data[m][p.key] ?? 0), 0);
    g += `<text class="cat" x="${LABEL - 10}" y="${y + barH / 2}" text-anchor="end" dominant-baseline="central">${m}</text>`;
    let x0 = LABEL;
    const segs = parts.filter(p => data[m][p.key]);
    segs.forEach((p, k) => {
      const v = data[m][p.key], w = (v / total) * PLOT;
      const last = k === segs.length - 1;
      const pw = last ? w : w - 2; // 2px surface gap between segments
      const d = last
        ? `M${x0},${y} h${pw - 4} a4,4 0 0 1 4,4 v${barH - 8} a4,4 0 0 1 -4,4 h${-(pw - 4)} z`
        : `M${x0},${y} h${pw} v${barH} h${-pw} z`;
      g += `<g class="mark"><title>${m} · ${p.label}: ${v} de ${total} (${Math.round(v / total * 100)} %)</title>` +
        `<path d="${d}" style="fill:var(--viz-${p.slot}, ${FALLBACK[p.slot]})"/>` +
        (w > 26 ? `<text class="in ${p.ink || ""}" x="${x0 + pw / 2}" y="${y + barH / 2}" text-anchor="middle" dominant-baseline="central">${v}</text>` : "") + `</g>`;
      x0 += w;
    });
    if (extra) g += `<text class="val" x="${LABEL + PLOT + 8}" y="${y + barH / 2}" dominant-baseline="central">${extra(m)}</text>`;
  });
  return figure(id, title, desc, `<svg viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="${id}-t"><title id="${id}-t">${title}</title>${g}</svg>`, legend(parts));
}

const legend = items => `<ul class="viz-legend">${items.map(s => `<li><span class="swatch" style="background:var(--viz-${s.slot}, ${FALLBACK[s.slot]})"></span>${s.label}</li>`).join("")}</ul>`;
const figure = (id, title, desc, svg, leg) => `<figure class="viz" id="${id}"><figcaption><strong>${title}</strong><span>${desc}</span></figcaption>${leg}${svg}</figure>`;

const stages = [{ key: "onboarding", label: "Onboarding", slot: "1" }, { key: "migration", label: "Migración", slot: "2" }];
const perRule = Object.fromEntries(modules.map(m => [m, {
  onboarding: +(cost[m].onboarding / nRules[m]).toFixed(2),
  migration: cost[m].migration ? +(cost[m].migration / nRules[m]).toFixed(2) : null,
}]));

const charts = [
  grouped("viz-cost", "Costo por módulo y etapa",
    "USD equivalentes de API, según <code>metrics/runs.jsonl</code>. No incluye las sesiones cortadas a mano (unos USD 0,69 más en deals).",
    cost, stages, usd),
  grouped("viz-per-rule", "Costo por regla",
    "Costo de cada etapa dividido por las reglas del módulo. La migración bajó de USD 1,00 a 0,28 por regla de tasks a deals: el entorno ya estaba resuelto.",
    perRule, stages, usd),
  stacked("viz-verification", "Reglas confirmadas y ajustadas por el verificador",
    "Cuántas reglas del arqueólogo (Sonnet) confirmó tal cual el verificador (Opus) y cuántas tuvo que corregir.",
    verif, [{ key: "confirmed", label: "Confirmadas", slot: "1", ink: "on-dark" }, { key: "adjusted", label: "Ajustadas", slot: "2" }],
    m => `${nRules[m]} reglas`),
  stacked("viz-quiz", "Comprensión del recién llegado (cuestionario final)",
    "Las 10 respuestas del cuestionario final de cada módulo, corregidas contra las reglas verificadas. A la derecha: respuestas «bastante seguro» que fueron del todo correctas.",
    quiz, [
      { key: "correct", label: "Correcta", slot: "ok", ink: "on-dark" },
      { key: "partial", label: "Parcial", slot: "warn" },
      { key: "incorrect", label: "Incorrecta", slot: "err", ink: "on-dark" },
      { key: "no_answer", label: "Sin respuesta", slot: "none" }],
    m => `${quiz[m].fairly_sure_and_correct} / ${quiz[m].fairly_sure} seguras`),
];

const row = cells => `<tr>${cells.map((c, i) => i ? `<td class="num">${c}</td>` : `<td>${c}</td>`).join("")}</tr>`;
const table = `<details class="viz-table"><summary>Ver los datos en tabla</summary><div class="table"><table>
<thead><tr><th>Módulo</th><th class="num">Reglas</th><th class="num">Onboarding (USD)</th><th class="num">Migración (USD)</th><th class="num">Confirmadas</th><th class="num">Ajustadas</th><th class="num">Correctas</th><th class="num">Parciales</th><th class="num">Incorrectas</th><th class="num">Sin respuesta</th><th class="num">Seguras y correctas</th></tr></thead><tbody>
${modules.map(m => row([m, nRules[m], fmt(cost[m].onboarding), cost[m].migration ? fmt(cost[m].migration) : "pendiente", verif[m].confirmed, verif[m].adjusted, quiz[m].correct, quiz[m].partial, quiz[m].incorrect, quiz[m].no_answer ?? 0, `${quiz[m].fairly_sure_and_correct} / ${quiz[m].fairly_sure}`])).join("\n")}
</tbody></table></div></details>`;

const section = `  <h2 id="resultados">Resultados en gráficos</h2>
  <p>Datos al ${new Date().toISOString().slice(0, 10)}, generados desde el espacio de trabajo del caso (<code>metrics/runs.jsonl</code>, <code>archaeology/rules.json</code> y <code>questionnaire-after-*.json</code>). Pasa el cursor sobre una barra para ver su valor.</p>
  <div class="viz-grid">
${charts.join("\n")}
  </div>
${table}
`;
const html = readFileSync(log, "utf8");
const start = html.indexOf('  <h2 id="resultados">');
const end = html.indexOf("</details>\n", start) + "</details>\n".length;
if (start < 0 || end < start) throw new Error("Section «Resultados en gráficos» not found in 04-bitacora.html");
writeFileSync(log, html.slice(0, start) + section + html.slice(end));
console.log("Updated", log.pathname);
