# AGENTS.md

Instructions for any coding agent (Claude Code, GitHub Copilot or other) working in this repository.

## What this repository is
The source of `spec-archaeologist`: an npm package that installs skills, agents and hooks so a newly
arrived engineer can understand a system without a specification and migrate it without breaking its
business rules, in Claude Code or GitHub Copilot. Full context in `docs/` (HTML, in Spanish).

## Layout
- `plugin/`: single source of agents, skills, hooks and default pricing. It is also the Claude Code
  plugin (`plugin/.claude-plugin/plugin.json`).
- `bin/cli.mjs`: `npx spec-archaeologist init --tool claude|copilot` and `npx spec-archaeologist costs`.
- `test/`: tests for hooks, installer and costs (`npm test`).
- `scripts/measure.sh`: case-study tool; not published to npm.
- `docs/`: analysis, case choice, plan and decision log, in HTML.

The case study (Atomic CRM) **does not live here**: it is in a separate workspace,
`../atomic-crm-migration`, where the plugin was installed with `npx` like any user would.

## Rules
1. **All code is in English**: identifiers, comments, file names, configuration keys, JSON fields,
   enum values, agent and skill names and their instructions, CLI messages and tests.
2. The package must work in any repository: nothing in `plugin/` may assume paths, stack or data from
   Atomic CRM. Paths come from `.spec-archaeologist.json`.
3. Every business rule carries `file:line` evidence; no evidence, no rule. The format is in
   `plugin/skills/extract-rules/rules.schema.json`.
4. The same hooks serve Claude Code and Copilot: every change goes through the adapter
   `plugin/hooks/scripts/lib.mjs` and is tested with inputs from both tools in `test/`.
5. **Documents for people are HTML**: `docs/` uses `docs/style.css` and generated outputs use
   `plugin/skills/onboarding/style.css`. Generated documents are written in the `language` set in
   `.spec-archaeologist.json`. What machines read is JSON or Mermaid. The only Markdown is `README.md`.
6. Mermaid diagrams use straight lines (`flowchart.curve` set to `linear` or `step`), never curves.
7. Run `npm test` before considering a change done.
