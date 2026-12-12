# spec-archaeologist

**English** · [Español](README.md)

> You join a team. They hand you a system you don't know, with no specification and largely built by
> agents. The mission: migrate its frontend from React to Angular **without breaking anything**.

`spec-archaeologist` reduces the newcomer's **cognitive debt**. It works in **Claude Code** and
**GitHub Copilot** with the same skills, agents and hooks:

1. **Understand before touching.** A module map, a glossary, a catalogue of business rules with
   `file:line` evidence and a confidence level, UML diagrams traceable to those rules, and a quiz
   that measures how much you understand before and after.
2. **Migrate without breaking.** Before each module, which rules it touches; afterwards, a
   rule → React → Angular → test matrix, and hooks that block closing a module if a rule breaks.
3. **Measure the cost.** Tokens and USD per phase, subagent and model in Claude Code, and premium
   requests in Copilot, so the two can be compared.

## Installation

At the root of your project:

```bash
# Claude Code
npx spec-archaeologist init --tool claude --reference apps/web-react --output docs/archaeology --target apps/web-angular

# GitHub Copilot (CLI, VS Code or the app)
npx spec-archaeologist init --tool copilot --reference apps/web-react --output docs/archaeology --target apps/web-angular
```

- `--reference`: the original code, **read-only** (the hooks enforce it).
- `--output`: where the map, rules, UML and documents go.
- `--target`: where the migrated code will live.
- `--language`: language of the documents generated for people (`en` by default; `es` for Spanish).

Everything is stored in `.spec-archaeologist.json`. Options: `npx spec-archaeologist --help`.

> The package is not on npm yet. Until then: run `npm pack` in this repository and, in your project,
> `npx --package=<path>/spec-archaeologist-0.1.0.tgz spec-archaeologist init ...`.

In Claude Code it can also be installed as a plugin, without npm:

```
/plugin marketplace add mvergaracid/spec-archaeologist
/plugin install spec-archaeologist@spec-archaeologist
```

## Usage

Open your tool in the project and ask for the onboarding: `/onboarding` or *"I'm new to this project,
help me understand it before migrating it"*. You can go one module at a time: `/onboarding MODULES=tasks`.

Once the rules are verified, migrate a module: `/migrate tasks`. The workflow writes one test per rule
against the original, plans, implements and verifies the traceability matrix.

## How it works

| Piece | Model | Role |
|---|---|---|
| `cartographer` | Haiku | Module map and glossary |
| `archaeologist` | Sonnet | Explicit and implicit rules with evidence |
| `verifier` | Opus | Critical review of rules and of migrated modules |
| `diagrammer` | Sonnet | Mermaid UML (class, state, sequence), always with straight lines |
| `rule-tester` | Sonnet | One test per rule, written and run against the original first |
| `migration-planner` | Opus | Step-by-step migration plan, with every rule placed |
| `migration-implementer` | Haiku | Implements the plan's steps in the target |
| Hooks | — | Read-only reference, output and traceability validation, mandatory evidence, cost logging |

A rule only leaves the migration's scope (`out_of_scope`) with a recorded user decision; an agent can
propose it, not decide it.

To see how much has been spent so far (Claude Code): `npx spec-archaeologist costs`.

## Case study
[Atomic CRM](https://github.com/marmelab/atomic-crm) (MIT, React 19 + Supabase), migrated to Angular.
Why this case: [docs/02-eleccion-del-caso.html](docs/02-eleccion-del-caso.html) (in Spanish).

**Case-study repository:** [mvergaracid/atomic-crm-migration](https://github.com/mvergaracid/atomic-crm-migration) (branch `angular-migration`), with the migrated code, rules, tests, reports and cost metrics.

The case is worked on **the way any user would**: in a separate repository (Atomic CRM cloned at commit
`3db4d5b`) where the plugin was installed with `npx`:

```bash
git clone https://github.com/marmelab/atomic-crm atomic-crm-migration
cd atomic-crm-migration && git checkout -b angular-migration 3db4d5b
npx spec-archaeologist init --tool claude --reference src,supabase --output archaeology --target apps/angular --language es
HUSKY=0 npm install && npx supabase start && npx vite   # requires Docker
```

Each phase is measured with `scripts/measure.sh`, separating the **development** cost (testing and fixing
the plugin) from the **measurement** cost (the run that gets published).

## Development

```bash
npm test                          # hooks (Claude Code and Copilot), installer and costs
npm pack                          # package to try with npx in another repository
claude --plugin-dir ./plugin      # plugin without npm
```

## Documentation
It is in HTML, in Spanish: open [docs/index.html](docs/index.html) in a browser.

- [01 · Analysis: cognitive debt and agents](docs/01-analisis.html)
- [02 · Choosing the case](docs/02-eleccion-del-caso.html)
- [03 · Plan](docs/03-plan.html)
- [04 · Decision log](docs/04-bitacora.html)

## Status
v0.1: plugin, installer for Claude Code and Copilot, cost command and 23 automated tests.
Case-study results (details in the [decision log](docs/04-bitacora.html)):

| Module | Rules | Onboarding | Migration |
|---|---|---|---|
| tasks | 21 | done | 21/21 rules preserved |
| deals | 88 | done | 83/83 in-scope rules preserved (5 demo-mode rules out of scope by user decision) |
| contacts | 73 | done | pending |

The per-rule tests found a real bug in the original: when two contacts are merged, deals keep the deleted
contact (the Edge Function compares `bigint[]` values, which arrive as text, with a number).

**TODO:** a CLI that runs the onboarding on its own with the Claude Agent SDK, for CI.

## License
MIT. Atomic CRM is © Marmelab, MIT.
